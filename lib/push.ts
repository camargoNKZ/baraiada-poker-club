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
export async function notifyLevelChange(db: Db) {
  const t = await db.from('tournaments').select('*').eq('status', 'active').maybeSingle();
  if (t.error) throw t.error;
  if (!t.data) return { sent: 0, reason: 'sem torneio ativo' };
  const row = t.data as Record<string, unknown>;
  const clock = clockFromRow(row);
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
  let sent = 0;
  await Promise.all((subs.data ?? []).map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 120, urgency: 'high' });
      sent += 1;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
    }
  }));
  return { sent, reason: message.title };
}
