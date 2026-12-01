import webpush from 'web-push';
import { clockFromRow } from '@/lib/blinds';
import { getSupabase } from '@/lib/supabase-server';

type Db = ReturnType<typeof getSupabase>;

// Avisa quem abriu o painel nas últimas 12 horas.
const RECENT_MS = 12 * 60 * 60 * 1000;
const n = (value: number) => value.toLocaleString('pt-BR');

// Chaves das notificações (VAPID): geradas pelo próprio servidor na primeira vez e guardadas em app_secrets.
// Assim a chave privada nunca sai do servidor nem precisa ser copiada para variáveis de ambiente.
export async function vapidKeys(db: Db) {
  const read = async () => {
    const { data, error } = await db.from('app_secrets').select('name, value').in('name', ['vapid_public', 'vapid_private']);
    if (error) throw error;
    const map = new Map((data ?? []).map((r) => [r.name as string, r.value as string]));
    return map.get('vapid_public') && map.get('vapid_private') ? { publicKey: map.get('vapid_public')!, privateKey: map.get('vapid_private')! } : null;
  };
  const existing = await read();
  if (existing) return existing;
  const generated = webpush.generateVAPIDKeys();
  const now = Date.now();
  // Se dois pedidos gerarem ao mesmo tempo, fica o primeiro gravado.
  await db.from('app_secrets').upsert([{ name: 'vapid_public', value: generated.publicKey, created_at: now }, { name: 'vapid_private', value: generated.privateKey, created_at: now }], { onConflict: 'name', ignoreDuplicates: true });
  return (await read()) ?? generated;
}

export async function cronSecret(db: Db) {
  const { data, error } = await db.from('app_secrets').select('value').eq('name', 'cron_secret').maybeSingle();
  if (error) throw error;
  return (data?.value as string | undefined) ?? null;
}

async function configure(db: Db) {
  const keys = await vapidKeys(db);
  webpush.setVapidDetails('https://baraiada-poker-club.vercel.app', keys.publicKey, keys.privateKey);
}

// Texto da notificação para o nível que acabou de começar.
export function levelMessage(row: Record<string, unknown>) {
  const clock = clockFromRow(row);
  const level = clock.level;
  const levels = Array.isArray(row.blind_levels) ? (row.blind_levels as { kind: string }[]) : [];
  if (level.kind === 'break') {
    const first = levels.findIndex((l) => l.kind === 'break') === clock.index;
    return { title: `☕ Intervalo · ${level.durationMinutes} min`, body: first ? 'Último momento para entrada, reentrada e add-on.' : `Próximo nível: ${clock.next ? `${n(clock.next.smallBlind)}/${n(clock.next.bigBlind)}` : '—'}`, index: clock.index };
  }
  const ante = level.ante ? ` · ante ${n(level.ante)}` : '';
  return { title: `♠️ Nível ${clock.levelNumber}: ${n(level.smallBlind)}/${n(level.bigBlind)}${ante}`, body: `Os blinds subiram. ${level.durationMinutes} min neste nível.`, index: clock.index };
}

// Chamado a cada poucos segundos pelo agendador: se o nível mudou desde o último aviso, notifica.
const levelsCount = (row: Record<string, unknown>) => Array.isArray(row.blind_levels) ? row.blind_levels.length : 1;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
// O agendador chama a cada 10 s. Se a troca de nível cai antes da próxima chamada, espera até o segundo exato
// e avisa na hora (sem os até 10 s de atraso). Se duas chamadas esperarem a mesma troca, só uma envia.
const EARLY_WINDOW_S = 11;

export async function notifyLevelChange(db: Db) {
  let t = await db.from('tournaments').select('*').eq('status', 'active').maybeSingle();
  if (t.error) throw t.error;
  if (!t.data) return { sent: 0, reason: 'sem torneio ativo' };
  const before = clockFromRow(t.data as Record<string, unknown>);
  if (before.running && before.remaining <= EARLY_WINDOW_S && before.index < levelsCount(t.data as Record<string, unknown>) - 1 && t.data.push_notified_index === before.index) {
    const target = Date.now() + before.remaining * 1000;
    await sleep(Math.max(0, target - Date.now()) + 400);
    t = await db.from('tournaments').select('*').eq('status', 'active').maybeSingle();
    if (t.error) throw t.error;
    if (!t.data) return { sent: 0, reason: 'sem torneio ativo' };
  }
  const row = t.data as Record<string, unknown>;
  const clock = clockFromRow(row);
  // Lembrete 1 hora antes do horário marcado (uma vez), para todos com avisos ligados.
  const startsAt = Number(row.starts_at ?? 0);
  if (startsAt && !row.start_reminded && !row.timer_started_at && Date.now() >= startsAt - 60 * 60 * 1000 && Date.now() < startsAt + 60 * 60 * 1000) {
    const claimed = await db.from('tournaments').update({ start_reminded: true }).eq('id', row.id as number).eq('start_reminded', false).select('id');
    if (claimed.data?.length) {
      const people = await db.from('push_subscriptions').select('user_id').not('user_id', 'is', null);
      const time = new Date(startsAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
      const sent = await notifyUsers(db, (people.data ?? []).map((p) => p.user_id as string), { title: `♠️ ${row.name} começa às ${time}`, body: 'Falta 1 hora! Faça sua inscrição pelo app.', url: '/jogador', tag: 'baraiada-inicio' });
      return { sent, reason: 'lembrete de início' };
    }
  }
  const notified = row.push_notified_index as number | null;
  if (notified === clock.index) return { sent: 0, reason: 'sem mudança' };

  // Marca o nível como avisado antes de enviar (evita aviso duplicado se duas chamadas coincidirem).
  const claim = notified === null
    ? await db.from('tournaments').update({ push_notified_index: clock.index }).eq('id', row.id as number).is('push_notified_index', null).select('id')
    : await db.from('tournaments').update({ push_notified_index: clock.index }).eq('id', row.id as number).eq('push_notified_index', notified).select('id');
  if (claim.error) throw claim.error;
  if (!claim.data?.length) return { sent: 0, reason: 'já avisado' };
  // Primeira leitura do torneio (ou relógio ainda não ligado): só registra o nível.
  if (notified === null || !row.timer_started_at) return { sent: 0, reason: 'nível registrado' };

  await configure(db);
  const message = levelMessage(row);
  const subs = await db.from('push_subscriptions').select('endpoint, p256dh, auth').gt('painel_seen_at', Date.now() - RECENT_MS);
  if (subs.error) throw subs.error;
  const payload = JSON.stringify({ title: message.title, body: message.body, tag: 'baraiada-nivel', url: '/painel' });
  const results = await Promise.all((subs.data ?? []).map((s) => sendTo(db, s, payload)));
  return { sent: results.filter(Boolean).length, reason: message.title };
}

// Envia para um aparelho e registra o resultado (para diagnóstico). Inscrição expirada é apagada.
export async function sendTo(db: Db, s: { endpoint: string; p256dh: string; auth: string }, payload: string) {
  try {
    const response = await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 300, urgency: 'high' });
    await db.from('push_subscriptions').update({ last_sent_at: Date.now(), last_status: response.statusCode, last_error: '' }).eq('endpoint', s.endpoint);
    return true;
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode ?? 0;
    const body = String((error as { body?: string }).body ?? (error as Error).message ?? '').slice(0, 300);
    if (status === 404 || status === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
    else await db.from('push_subscriptions').update({ last_sent_at: Date.now(), last_status: status, last_error: body }).eq('endpoint', s.endpoint);
    return false;
  }
}

// Notificação de teste para um aparelho (botão "Testar aviso" no painel).
export async function sendTest(db: Db, endpoint: string) {
  const sub = await db.from('push_subscriptions').select('endpoint, p256dh, auth').eq('endpoint', endpoint).maybeSingle();
  if (sub.error) throw sub.error;
  if (!sub.data) return false;
  await configure(db);
  return sendTo(db, sub.data, JSON.stringify({ title: '♠️ Teste do Baraiada', body: 'Se você está vendo isto, os avisos de nível estão funcionando.', tag: 'baraiada-teste', url: '/painel' }));
}

// --- Avisos por pessoa (solicitações e pagamentos) ---------------------------
type Notice = { title: string; body: string; url: string; tag?: string };

// Envia para todos os aparelhos das pessoas informadas. Nunca derruba a ação que chamou (só registra no envio).
export async function notifyUsers(db: Db, userIds: (string | null | undefined)[], notice: Notice) {
  try {
    const ids = Array.from(new Set(userIds.filter((id): id is string => Boolean(id))));
    if (!ids.length) return 0;
    const subs = await db.from('push_subscriptions').select('endpoint, p256dh, auth').in('user_id', ids);
    if (subs.error || !subs.data?.length) return 0;
    await configure(db);
    const payload = JSON.stringify({ title: notice.title, body: notice.body, url: notice.url, tag: notice.tag ?? `baraiada-${Date.now()}` });
    const results = await Promise.all(subs.data.map((s) => sendTo(db, s, payload)));
    return results.filter(Boolean).length;
  } catch { return 0; }
}

// Quem aprova solicitações e pagamentos: administradores e o Financeiro do torneio ativo.
export async function notifyFinanceTeam(db: Db, notice: Notice) {
  try {
    const [admins, tournament] = await Promise.all([
      db.from('admin_profiles').select('user_id'),
      db.from('tournaments').select('id').eq('status', 'active').maybeSingle(),
    ]);
    const staff = tournament.data ? await db.from('tournament_staff').select('user_id').eq('tournament_id', tournament.data.id).eq('role', 'financeiro') : { data: [] };
    return notifyUsers(db, [...(admins.data ?? []), ...(staff.data ?? [])].map((r) => r.user_id as string), notice);
  } catch { return 0; }
}
