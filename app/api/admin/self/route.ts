import { notifyFinanceTeam } from '@/lib/push';
import { buyinBlockedReason } from '@/lib/tournament-type';
import { proposalView } from '@/lib/bubble';
import { brl, KIND_LABEL, logAction, playerName, profileName } from '@/lib/audit';
import { notifyTournamentChange } from '@/lib/realtime';
import { getAdminUser } from '@/lib/admin-auth';
import { getSupabase } from '@/lib/supabase-server';
import { latestClaim, playerPrizes } from '@/lib/player-money';
import { clockFromRow, purchaseBlockedReason } from '@/lib/blinds';
import { errorResponse, throwIfError } from '@/lib/db-errors';
import { isSupportProfile, supportDiscountFor, supportRoleLabel } from '@/lib/dealer-discount';
import { playerAccounting, netPrizePool, prizePool } from '@/lib/tournament';

export const dynamic = 'force-dynamic';

type Row = Record<string, any>;
type Db = ReturnType<typeof getSupabase>;

function tournamentFromRow(row: Row) {
  return { id: row.id, name: row.name, type: row.type, startingStack: row.starting_stack ?? null, addonChips: row.addon_chips ?? null, reentryChips: (row.reentry_chips as number | null) ?? null, bonusValue: Number(row.bonus_value ?? 0), bonusChips: (row.bonus_chips as number | null) ?? null, startsAt: (row.starts_at as number | null) ?? null, entryValue: row.entry_value, reentryValue: row.reentry_value, addonValue: row.addon_value, payoutPlaces: row.payout_places, eliminationOpen: clockFromRow(row).pastFirstBreak, entryOpen: clockFromRow(row).entryOpen, rebuyOpen: clockFromRow(row).rebuyOpen, addonOpen: clockFromRow(row).addonOpen, pixKey: (row.pix_key as string) ?? '' };
}

function playerFromRow(row: Row) {
  return { id: Number(row.id), bonusBuys: Number(row.bonus_buys ?? 0), addonDeclined: Boolean(row.addon_declined), status: row.status, entries: row.entries, reentries: row.reentries, addons: row.addons, chips: row.chips, tableNo: row.table_no, selfEliminated: Boolean(row.self_eliminated), farewellMessage: row.farewell_message ?? '' };
}

const kindLabel: Record<string, string> = { entry: 'Entrada', reentry: 'Reentrada', addon: 'Add-on', bonus: 'Bônus buy-in', payment: 'Pagamento' };

function transactionFromRow(row: Row) {
  return { id: Number(row.id), playerId: Number(row.player_id), kind: row.kind, quantity: row.quantity, unitAmount: row.unit_amount, totalAmount: row.total_amount, paymentMethod: row.payment_method, note: row.note, createdAt: row.created_at, voidedAt: row.voided_at };
}

async function ensurePlayerProfile(db: Db, admin: { id: string; name: string; nickname: string; phone: string; email: string }) {
  const existing = await db.from('player_profiles').select('user_id').eq('user_id', admin.id).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data) return true;
  if (!admin.nickname.trim() || !admin.phone.trim()) return false;
  const inserted = await db.from('player_profiles').insert({ user_id: admin.id, name: admin.name, nickname: admin.nickname, phone: admin.phone, email: admin.email, document: '', role: 'player', created_at: Date.now() });
  if (inserted.error) throw inserted.error;
  return true;
}

async function buildSelfState(db: Db, admin: { id: string; name: string; nickname: string; phone: string; email: string }) {
  const tournamentResult = await db.from('tournaments').select('id, name, type, prize_bonus, prize_bonus_note, reentry_chips, bonus_value, bonus_chips, starts_at, entry_value, reentry_value, addon_value, payout_places, current_level, blind_levels, timer_started_at, timer_paused_seconds, small_blind, big_blind, ante, level_minutes, rake_enabled, rake_percent, pix_key').eq('status', 'active').maybeSingle();
  if (tournamentResult.error) throw tournamentResult.error;
  const tournamentRow = tournamentResult.data;
  const [isSupport, roleLabel] = await Promise.all([isSupportProfile(db, admin.id), supportRoleLabel(db, admin.id)]);

  let player = null;
  let accounting = { charged: 0, paid: 0, balance: 0 };
  let extract: ReturnType<typeof transactionFromRow>[] = [];
  let pool = 0;

  if (tournamentRow) {
    const playerResult = await db.from('players').select('id, status, entries, reentries, addons, bonus_buys, chips, table_no, self_eliminated, farewell_message, addon_declined').eq('tournament_id', tournamentRow.id).eq('profile_id', admin.id).maybeSingle();
    if (playerResult.error) throw playerResult.error;
    player = playerResult.data ? playerFromRow(playerResult.data) : null;

    const transactionsResult = await db.from('financial_transactions').select('*').eq('tournament_id', tournamentRow.id);
    if (transactionsResult.error) throw transactionsResult.error;
    const allTransactions = (transactionsResult.data ?? []).map(transactionFromRow);
    // Premiação já sem o rake (se ligado), igual ao painel da sala.
      pool = netPrizePool(prizePool(tournamentFromRow(tournamentRow) as any, [], allTransactions), { prizeBonus: Number(tournamentRow.prize_bonus ?? 0), rakeEnabled: Boolean(tournamentRow.rake_enabled), rakePercent: Number(tournamentRow.rake_percent ?? 0) });

    if (player) {
      accounting = playerAccounting(player.id, allTransactions);
      extract = allTransactions.filter((item) => item.playerId === player!.id && !item.voidedAt).sort((a, b) => b.createdAt - a.createdAt);
    }
  }

  const tournament = tournamentRow ? { ...tournamentFromRow(tournamentRow), entryDoubleValue: Number(tournamentRow.entry_value) * 2 } : null;
  if (tournament && isSupport) {
    tournament.entryDoubleValue = Math.max(0, tournament.entryValue * 2 - supportDiscountFor('entry', tournament.type, tournament.entryValue));
    tournament.entryValue = Math.max(0, tournament.entryValue - supportDiscountFor('entry', tournament.type, tournament.entryValue));
    tournament.addonValue = Math.max(0, tournament.addonValue - supportDiscountFor('addon', tournament.type, tournament.addonValue));
  }

  // Pedidos da própria pessoa (a equipe também passa pela aprovação do Financeiro).
  const myRequests = tournamentRow ? await db.from('player_requests').select('id, kind, quantity, with_bonus, status, requested_at').eq('tournament_id', tournamentRow.id).eq('profile_id', admin.id).order('requested_at', { ascending: false }).limit(20) : { data: [] };
  const requests = (myRequests.data ?? []).map((r) => ({ id: Number(r.id), kind: r.kind as string, quantity: Number(r.quantity), withBonus: Boolean(r.with_bonus), status: r.status as string, requestedAt: Number(r.requested_at) }));
  const bubble = tournamentRow && player ? await proposalView(db, Number(tournamentRow.id), Number(player.id)) : null;
  return { requests, bubble,
    profile: { name: admin.name, nickname: admin.nickname, phone: admin.phone, email: admin.email },
    roleLabel,
    tournament,
    player,
    accounting,
    extract: extract.map((item) => ({ id: item.id, kind: kindLabel[item.kind] ?? item.kind, quantity: item.quantity, totalAmount: item.totalAmount, createdAt: item.createdAt })),
    pool,
    paymentClaim: await latestClaim(db, player?.id ?? null),
    prizes: await playerPrizes(db, admin.id),
  };
}

export async function GET() {
  try {
    const admin = await getAdminUser();
    if (!admin) return Response.json({ error: 'Acesso não autorizado.' }, { status: 401 });
    const db = getSupabase();
    const linked = await ensurePlayerProfile(db, admin);
    if (!linked) return Response.json({ needsProfile: true, admin: { name: admin.name, nickname: admin.nickname, phone: admin.phone, email: admin.email } });
    return Response.json({ needsProfile: false, ...(await buildSelfState(db, admin)) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Erro ao carregar dados.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const admin = await getAdminUser();
    if (!admin) return Response.json({ error: 'Acesso não autorizado.' }, { status: 401 });
    const db = getSupabase();
    const body = await request.json() as Record<string, unknown>;
    const action = String(body.action ?? '');

    if (action === 'link') {
      const nickname = String(body.nickname ?? '').trim();
      const phone = String(body.phone ?? '').trim();
      if (!nickname || !phone) return Response.json({ error: 'Informe apelido e telefone.' }, { status: 400 });

      const conflict = await db.from('player_profiles').select('user_id').eq('phone', phone).neq('user_id', admin.id).maybeSingle();
      if (conflict.error) throw conflict.error;
      if (conflict.data) return Response.json({ error: 'Já existe um cadastro de jogador com esse telefone.' }, { status: 400 });

      const updatedAdmin = await db.from('admin_profiles').update({ nickname, phone }).eq('user_id', admin.id);
      if (updatedAdmin.error) throw updatedAdmin.error;

      const existing = await db.from('player_profiles').select('user_id').eq('user_id', admin.id).maybeSingle();
      if (existing.error) throw existing.error;
      if (!existing.data) {
        const inserted = await db.from('player_profiles').insert({ user_id: admin.id, name: admin.name, nickname, phone, email: admin.email, document: '', role: 'player', created_at: Date.now() });
        if (inserted.error) throw inserted.error;
      } else {
        const updated = await db.from('player_profiles').update({ nickname, phone }).eq('user_id', admin.id);
        if (updated.error) throw updated.error;
      }

      return Response.json({ needsProfile: false, ...(await buildSelfState(db, { ...admin, nickname, phone })) });
    }

    const linked = await ensurePlayerProfile(db, admin);
    if (!linked) return Response.json({ error: 'Vincule seu cadastro de jogador antes de lançar valores.' }, { status: 400 });

    if (action === 'declineAddon') {
      const tournamentResult = await db.from('tournaments').select('*').eq('status', 'active').maybeSingle();
      if (tournamentResult.error) throw tournamentResult.error;
      const tournament = tournamentResult.data;
      if (!tournament) return Response.json({ error: 'Não há torneio ativo no momento.' }, { status: 400 });
      const updated = await db.from('players').update({ addon_declined: true }).eq('tournament_id', tournament.id).eq('profile_id', admin.id).eq('addons', 0);
      if (updated.error) throw updated.error;
      await logAction(db, { actor: admin, tournamentId: tournament.id, action: 'declineAddon', summary: 'Respondeu que não vai fazer o add-on' });
      await notifyTournamentChange();
      return Response.json({ needsProfile: false, ...(await buildSelfState(db, admin)) });
    }

    if (action === 'eliminate') {
      const message = String(body.message ?? '').trim().slice(0, 240);
      const audioRaw = String(body.audioPath ?? '');
      const audio = audioRaw && audioRaw.startsWith(`${admin.id}/`) && !audioRaw.includes('..') ? audioRaw : null;
      const tournamentResult = await db.from('tournaments').select('*').eq('status', 'active').maybeSingle();
      if (tournamentResult.error) throw tournamentResult.error;
      const tournament = tournamentResult.data;
      if (!tournament) return Response.json({ error: 'Não há torneio ativo no momento.' }, { status: 400 });
      if (!clockFromRow(tournament).pastFirstBreak) return Response.json({ error: 'A eliminação só pode ser reportada após o primeiro intervalo do torneio.' }, { status: 400 });

      const playerResult = await db.from('players').select('id, status, entries').eq('tournament_id', tournament.id).eq('profile_id', admin.id).maybeSingle();
      if (playerResult.error) throw playerResult.error;
      const player = playerResult.data;
      if (!player || Number(player.entries) < 1) return Response.json({ error: 'Lance sua entrada antes de reportar eliminação.' }, { status: 400 });
      if (player.status === 'eliminated') return Response.json({ error: 'Você já está marcado como eliminado.' }, { status: 400 });

      const updated = await db.from('players').update({ status: 'eliminated', eliminated_at: Date.now(), self_eliminated: true, farewell_message: message, farewell_audio: audio }).eq('id', player.id);
      if (updated.error) throw updated.error;
      const tournamentUpdated = await db.from('tournaments').update({ last_elimination_name: admin.name, last_elimination_at: Date.now(), last_elimination_message: message, last_elimination_audio: audio }).eq('id', tournament.id);
      if (tournamentUpdated.error) throw tournamentUpdated.error;

      await logAction(db, { actor: admin, tournamentId: tournament.id, action: 'selfEliminate', summary: `Reportou a própria eliminação${message ? `: “${message}”` : ''}${audio ? ' (com áudio)' : ''}` });
      await notifyTournamentChange(); return Response.json({ needsProfile: false, ...(await buildSelfState(db, admin)) });
    }

    if (action === 'launch') {
      const kind = String(body.kind ?? '');
      const quantity = Math.max(1, Math.min(2, Math.floor(Number(body.quantity) || 1)));
      if (!['entry', 'reentry', 'addon', 'bonus'].includes(kind)) return Response.json({ error: 'Lançamento inválido.' }, { status: 400 });

      const tournamentResult = await db.from('tournaments').select('*').eq('status', 'active').maybeSingle();
      if (tournamentResult.error) throw tournamentResult.error;
      const tournament = tournamentResult.data;
      if (!tournament) return Response.json({ error: 'Não há torneio ativo no momento.' }, { status: 400 });
      const blocked = purchaseBlockedReason(clockFromRow(tournament), kind);
      if (blocked) return Response.json({ error: blocked }, { status: 400 });

      let playerResult = await db.from('players').select('*').eq('tournament_id', tournament.id).eq('profile_id', admin.id).maybeSingle();
      if (playerResult.error) throw playerResult.error;
      let player = playerResult.data;

      if (!player) {
        if (kind !== 'entry') return Response.json({ error: 'Lance a primeira entrada antes de reentradas ou add-ons.' }, { status: 400 });
        const inserted = await db.from('players').insert({
          tournament_id: tournament.id, profile_id: admin.id, name: admin.name, nickname: admin.nickname,
          phone: admin.phone, email: admin.email, document: '', notes: '', status: 'registered',
          entries: 0, reentries: 0, addons: 0, chips: 0, table_no: '', eliminated_at: null, created_at: Date.now(),
        }).select('*').single();
        if (inserted.error) throw inserted.error;
        player = inserted.data;
      }

      // Equipe também passa pela aprovação do Financeiro: em vez de lançar, cria a solicitação (como o jogador).
      if (kind === 'addon' && Number(player.addons) >= 1) return Response.json({ error: 'Você já lançou o add-on deste torneio.' }, { status: 400 });
      if (Number(player.addons) >= 1) return Response.json({ error: 'Você já fez o add-on: não há mais compras neste torneio.' }, { status: 400 });
      if ((kind === 'reentry' || kind === 'addon' || kind === 'bonus') && Number(player.entries) < 1) return Response.json({ error: 'Sua entrada precisa ser aprovada antes.' }, { status: 400 });
      if (kind === 'bonus') return Response.json({ error: 'O bônus buy-in só pode ser comprado junto com a entrada (marque o checkbox ao pedir a entrada).' }, { status: 400 });
      const typeBlocked = buyinBlockedReason(tournament.type, tournament.max_buyins, kind, quantity, Number(player.entries), Number(player.reentries));
      if (typeBlocked) return Response.json({ error: typeBlocked }, { status: 400 });
      const dup = await db.from('player_requests').select('id').eq('tournament_id', tournament.id).eq('profile_id', admin.id).eq('kind', kind).eq('status', 'pending').limit(1).maybeSingle();
      if (dup.data) return Response.json({ error: 'Você já tem uma solicitação desse tipo aguardando aprovação.' }, { status: 400 });
      const withBonus = kind === 'entry' && Boolean(body.withBonus) && Number(tournament.bonus_value) > 0;
      // Administrador master (organização do torneio): autoaprovação, lança direto sem passar pelo Financeiro.
      if (admin.isMaster) {
        const amountMap: Record<string, number> = { entry: tournament.entry_value, reentry: tournament.reentry_value, addon: tournament.addon_value };
        const amount = amountMap[kind];
        const discount = (await isSupportProfile(db, admin.id)) ? supportDiscountFor(kind, String(tournament.type), amount) : 0;
        const launched = await db.rpc('record_purchase', { p_tournament_id: tournament.id, p_player_id: player.id, p_kind: kind, p_quantity: quantity, p_unit_amount: amount, p_total_amount: Math.max(0, amount * quantity - discount), p_note: discount > 0 ? 'Desconto de apoio/dealer aplicado' : '' });
        throwIfError(launched.error);
        if (withBonus) {
          const bonus = await db.rpc('record_purchase', { p_tournament_id: tournament.id, p_player_id: player.id, p_kind: 'bonus', p_quantity: 1, p_unit_amount: tournament.bonus_value, p_total_amount: tournament.bonus_value, p_note: 'Bônus buy-in (marcado na inscrição)' });
          throwIfError(bonus.error);
        }
        await logAction(db, { actor: admin, tournamentId: tournament.id, action: 'selfLaunch', summary: `Lançou para si ${(KIND_LABEL[kind] ?? kind).toLowerCase()}${quantity > 1 ? ' dupla' : ''}${withBonus ? ' + bônus' : ''}` });
        await notifyTournamentChange(); return Response.json({ needsProfile: false, ...(await buildSelfState(db, admin)) });
      }
      const inserted = await db.from('player_requests').insert({ tournament_id: tournament.id, profile_id: admin.id, player_id: player.id, kind, quantity: kind === 'addon' || kind === 'bonus' ? 1 : quantity, with_bonus: withBonus, note: '', status: 'pending', requested_at: Date.now() });
      if (inserted.error) throw inserted.error;
      await logAction(db, { actor: admin, tournamentId: tournament.id, action: 'createRequest', summary: `Pediu ${(KIND_LABEL[kind] ?? kind).toLowerCase()}${quantity > 1 && kind !== 'addon' && kind !== 'bonus' ? ' dupla' : ''}${withBonus ? ' + bônus' : ''} (equipe, aguardando o Financeiro)` });
      await notifyFinanceTeam(db, { title: '🙋 Nova solicitação', body: `${admin.nickname || admin.name}: ${(KIND_LABEL[kind] ?? kind).toLowerCase()}${withBonus ? ' + bônus' : ''}`, url: '/controle/financeiro', tag: 'baraiada-solicitacao' });
      await notifyTournamentChange(); return Response.json({ needsProfile: false, ...(await buildSelfState(db, admin)) });
    }

    return Response.json({ error: 'Ação desconhecida.' }, { status: 400 });
  } catch (error) {
    return errorResponse(error, 'Erro ao salvar dados.');
  }
}
