import { randomInt } from 'node:crypto';
import { notifyUsers } from '@/lib/push';
import { drawSeats } from '@/lib/seat-draw';
import { cancelProposal, propose, proposalView } from '@/lib/bubble';
import { loadNextSetup } from '@/lib/next-setup';
import { normalizeMaxBuyins, normalizeType } from '@/lib/tournament-type';
import { notifyTournamentChange } from '@/lib/realtime';
import { actorLabel, brl, KIND_LABEL, logAction, playerName } from '@/lib/audit';
import { balancesFor } from '@/lib/uploads';
import { FORBIDDEN_MESSAGE, getAdminUser, type Permissions } from '@/lib/admin-auth';
import { clampIndex, clockAt, levelsOf, purchaseBlockedReason, sanitizeStructure } from '@/lib/blinds';
import { getSupabase } from '@/lib/supabase-server';
import { errorResponse, throwIfError } from '@/lib/db-errors';
import { bubbleSavesOf, defaultTournament, netPrizePool, payoutPercentagesOf, pointsForPosition, prizePool, prizeTable, rakeAmount, validPercentages } from '@/lib/tournament';

export const dynamic = 'force-dynamic';

type Row = Record<string, any>;
// Quantidade de fichas válida (inteiro positivo) ou null.
const chipCount = (value: unknown) => { const n = Math.round(Number(value)); return n > 0 && n <= 100_000_000 ? n : null; };
type Db = ReturnType<typeof getSupabase>;

function tournamentFromRow(row: Row) {
  return { id: row.id, name: row.name, type: row.type, maxBuyins: row.max_buyins ?? null, startingStack: row.starting_stack ?? null, addonChips: row.addon_chips ?? null, bubbleSaves: Array.isArray(row.bubble_saves) ? row.bubble_saves : [], prizeBonus: Number(row.prize_bonus ?? 0), prizeBonusNote: row.prize_bonus_note ?? '', reentryChips: row.reentry_chips ?? null, bonusValue: Number(row.bonus_value ?? 0), bonusChips: row.bonus_chips ?? null, timeChip: row.time_chip ?? null, topSpenderChips: row.top_spender_chips ?? null, topSpenderPlayerIds: Array.isArray(row.top_spender_player_ids) ? row.top_spender_player_ids.map(Number) : [], topSpenderDeliveredAt: row.top_spender_delivered_at ?? null, startsAt: row.starts_at ?? null, raffleWinner: row.raffle_winner ?? '', raffleItem: row.raffle_item ?? '', raffleResults: Array.isArray(row.raffle_results) ? row.raffle_results : [], raffleAt: row.raffle_at ?? null, pauseRequest: row.pause_request ?? null, seatDrawAt: row.seat_draw_at ?? null, entryValue: row.entry_value, reentryValue: row.reentry_value, addonValue: row.addon_value, payoutPlaces: row.payout_places, levelMinutes: row.level_minutes, smallBlind: row.small_blind, bigBlind: row.big_blind, ante: row.ante, timerStartedAt: row.timer_started_at, timerPausedSeconds: row.timer_paused_seconds, blindLevels: Array.isArray(row.blind_levels) ? row.blind_levels : [], payoutPercentages: Array.isArray(row.payout_percentages) ? row.payout_percentages.map(Number) : [], rakeEnabled: Boolean(row.rake_enabled), rakePercent: Number(row.rake_percent ?? 0), pixKey: row.pix_key ?? '', alertAudioPath: row.alert_audio_path ?? '', updatedAt: row.updated_at, status: row.status, finishedAt: row.finished_at, currentLevel: row.current_level ?? 0, lastEliminationName: row.last_elimination_name ?? '', lastEliminationAt: row.last_elimination_at ?? null, lastEliminationMessage: row.last_elimination_message ?? '', lastEliminationAudio: row.last_elimination_audio ? `${process.env.SUPABASE_URL}/storage/v1/object/public/farewell-audio/${row.last_elimination_audio}` : null };
}

function tournamentToRow(row: typeof defaultTournament) {
  return { blind_levels: row.blindLevels, alert_audio_path: row.alertAudioPath, payout_percentages: row.payoutPercentages, rake_enabled: row.rakeEnabled, rake_percent: row.rakePercent, pix_key: row.pixKey, name: row.name, type: row.type, max_buyins: row.maxBuyins, starting_stack: row.startingStack, addon_chips: row.addonChips, entry_value: row.entryValue, reentry_value: row.reentryValue, addon_value: row.addonValue, payout_places: row.payoutPlaces, level_minutes: row.levelMinutes, small_blind: row.smallBlind, big_blind: row.bigBlind, ante: row.ante, timer_started_at: row.timerStartedAt, timer_paused_seconds: row.timerPausedSeconds, updated_at: row.updatedAt };
}

function playerFromRow(row: Row) {
  return { id: Number(row.id), name: row.name, nickname: row.nickname, phone: row.phone, email: row.email, document: row.document, notes: row.notes, status: row.status, entries: row.entries, reentries: row.reentries, addons: row.addons, chips: row.chips, tableNo: row.table_no, eliminatedAt: row.eliminated_at, createdAt: row.created_at, selfEliminated: Boolean(row.self_eliminated), farewellMessage: row.farewell_message ?? '', bonusBuys: Number(row.bonus_buys ?? 0), drawOrder: row.draw_order ?? null };
}

function transactionFromRow(row: Row) {
  return { id: Number(row.id), playerId: Number(row.player_id), kind: row.kind, quantity: row.quantity, unitAmount: row.unit_amount, totalAmount: row.total_amount, paymentMethod: row.payment_method, note: row.note, createdAt: row.created_at, voidedAt: row.voided_at, chipsDeliveredAt: row.chips_delivered_at ?? null, timeChip: Number(row.time_chip ?? 0) };
}

// O que cada ação exige: admin (configuração), floor (dealer) ou finance (financeiro).
const ACTION_PERMISSION: Record<string, keyof Permissions> = {
  newTournament: 'admin', updateTournament: 'admin', saveChips: 'admin', bubblePropose: 'admin', bubbleCancel: 'admin', raffle: 'admin', raffleRemove: 'admin', timer: 'admin', dismissPauseRequest: 'admin', seatDraw: 'admin', seatHide: 'admin', deliverChips: 'finance', deliverTopSpender: 'finance', removeBubbleSave: 'admin', saveBlindStructure: 'admin', finishTournament: 'admin',
  addPlayer: 'floor', eliminate: 'floor', updatePlayer: 'floor', requestPause: 'floor',
  addTransaction: 'finance', voidTransaction: 'finance',
};

// Congela o relógio no instante atual: grava nível e tempo restante calculados.
function clockSnapshot(current: ReturnType<typeof tournamentFromRow>, now: number) {
  const clock = clockAt(current, now);
  return { index: clock.index, remaining: clock.remaining, running: clock.running, levels: levelsOf(current) };
}

// Copia a configuração (valores e estrutura de blinds) do último torneio para o próximo.
async function lastTournamentTemplate(db: Db) {
  const last = await db.from('tournaments').select('*').eq('external', false).order('id', { ascending: false }).limit(1).maybeSingle();
  if (last.error) throw last.error;
  if (!last.data) return tournamentToRow({ ...defaultTournament, updatedAt: Date.now() });
  const row = last.data;
  const levels = levelsOf(tournamentFromRow(row));
  return { name: row.name, type: row.type, max_buyins: row.max_buyins ?? null, starting_stack: row.starting_stack ?? null, addon_chips: row.addon_chips ?? null, entry_value: row.entry_value, reentry_value: row.reentry_value, addon_value: row.addon_value, payout_places: row.payout_places, payout_percentages: row.payout_percentages ?? [], rake_enabled: Boolean(row.rake_enabled), rake_percent: Number(row.rake_percent ?? 0), pix_key: row.pix_key ?? '', level_minutes: row.level_minutes, small_blind: row.small_blind, big_blind: row.big_blind, ante: row.ante, blind_levels: row.blind_levels ?? [], alert_audio_path: row.alert_audio_path ?? '', purchase_options: row.purchase_options, timer_started_at: null, timer_paused_seconds: levels[0].durationMinutes * 60, current_level: 0, updated_at: Date.now() };
}

async function loadActiveTournamentRow(db: Db) {
  const activeResult = await db.from('tournaments').select('*').eq('status', 'active').maybeSingle();
  if (activeResult.error) throw activeResult.error;
  // Nunca cria torneio sozinho: um novo só nasce pelo "Começar novo torneio", já configurado.
  return activeResult.data ?? null;
}

// Configuração sugerida para o próximo torneio (a do último, ou o padrão), usada no formulário de início.
async function nextTournamentTemplate(db: Db) {
  const last = await db.from('tournaments').select('*').eq('external', false).order('id', { ascending: false }).limit(1).maybeSingle();
  if (last.error) throw last.error;
  const t = last.data ? tournamentFromRow(last.data) : { ...defaultTournament };
  return { name: '', type: t.type, maxBuyins: t.maxBuyins ?? null, startingStack: t.startingStack ?? null, addonChips: t.addonChips ?? null, entryValue: t.entryValue, reentryValue: t.reentryValue, addonValue: t.addonValue, payoutPercentages: payoutPercentagesOf(t), rakeEnabled: t.rakeEnabled, rakePercent: t.rakePercent, pixKey: t.pixKey, blindLevels: levelsOf(t) };
}

async function loadState(privateData = false) {
  const db = getSupabase();
  const tournamentRow = await loadActiveTournamentRow(db);
  if (!tournamentRow) return { tournament: null, players: [], transactions: [], serverNow: Date.now(), needsNewTournament: true, template: privateData ? await nextTournamentTemplate(db) : null };

  const tournament = tournamentFromRow(tournamentRow);
  const playerResult = await db.from('players').select('*').eq('tournament_id', tournament.id).order('created_at', { ascending: true });
  if (playerResult.error) throw playerResult.error;
  const transactionResult = await db.from('financial_transactions').select('*').eq('tournament_id', tournament.id).order('created_at', { ascending: false });
  if (transactionResult.error) throw transactionResult.error;

  const players = (playerResult.data ?? []).map(playerFromRow).map((player) => privateData ? player : { ...player, phone: '', email: '', document: '', notes: '' });
  const transactions = (transactionResult.data ?? []).map(transactionFromRow).map((item) => privateData ? item : { ...item, paymentMethod: '', note: '' });
  // Votação da bolha (só para a equipe: contagem de votos, sem revelar quem votou o quê).
  const bubble = privateData && tournament ? await proposalView(db, Number(tournament.id)) : null;
  return { tournament, players, transactions, serverNow: Date.now(), needsNewTournament: false, bubble };
}

export async function GET() {
  try {
    const staff = await getAdminUser();
    return Response.json({ ...(await loadState(Boolean(staff))), permissions: staff?.can ?? null, isMaster: Boolean(staff?.isMaster) });
  } catch (error) { return errorResponse(error, 'Erro ao carregar dados.'); }
}

export async function POST(request: Request) {
  try {
    const staff = await getAdminUser();
    if (!staff) return Response.json({ error: 'Acesso não autorizado.' }, { status: 401 });
    const db = getSupabase();
    const body = await request.json() as Record<string, unknown>;
    const action = String(body.action ?? '');
    const needed = ACTION_PERMISSION[action];
    if (!needed) return Response.json({ error: 'Ação desconhecida.' }, { status: 400 });
    if (!staff.can[needed]) return Response.json({ error: FORBIDDEN_MESSAGE }, { status: 403 });
    if ((action === 'seatDraw' || action === 'seatHide') && !staff.isMaster) return Response.json({ error: 'Só o admin master faz o sorteio de mesas.' }, { status: 403 });
    // Cada ação bem-sucedida define `audit` para entrar no histórico.
    let audit: { tournamentId: number | null; action: string; summary: string; details?: Record<string, unknown> } | null = null;
    const respond = async () => {
      if (audit) await logAction(db, { actor: staff, ...audit });
      await notifyTournamentChange();
      return Response.json({ ...(await loadState(true)), permissions: staff.can, isMaster: staff.isMaster });
    };

    if (action === 'newTournament') {
      const existing = await db.from('tournaments').select('id').eq('status', 'active').maybeSingle();
      if (existing.error) throw existing.error;
      if (existing.data) return Response.json({ error: 'Já existe um torneio em andamento. Encerre-o antes de iniciar um novo.' }, { status: 400 });
      // O torneio nasce já configurado pelo formulário de início (nome obrigatório).
      const name = String(body.name ?? '').trim().slice(0, 80);
      if (!name) return Response.json({ error: 'Informe o nome do torneio.' }, { status: 400 });
      const cents = (value: unknown) => Math.max(0, Math.round(Number(value) || 0));
      // Estrutura, stack e add-on vêm da preparação feita na aba Controle (ou do último torneio).
      const setup = await loadNextSetup(db);
      const sentLevels = sanitizeStructure(body.levels);
      const levels = sentLevels.some((item) => item.kind === 'level') ? sentLevels : setup.blindLevels;
      if (!levels.some((item) => item.kind === 'level')) return Response.json({ error: 'Monte a estrutura de blinds com pelo menos um nível.' }, { status: 400 });
      const percentages = Array.isArray(body.payoutPercentages) ? body.payoutPercentages.map((value) => Math.round(Number(value) * 100) / 100) : [];
      if (!validPercentages(percentages)) return Response.json({ error: 'Os percentuais da premiação precisam somar 100% (de 1 a 20 posições).' }, { status: 400 });
      const rakeEnabled = Boolean(body.rakeEnabled);
      const rakePercent = Math.max(0, Math.min(50, Math.round(Number(body.rakePercent) * 100) / 100 || 0));
      if (rakeEnabled && !(rakePercent > 0)) return Response.json({ error: 'Informe o percentual do rake (maior que 0 e até 50%).' }, { status: 400 });
      const first = levels.find((item) => item.kind === 'level')!;
      const created = await db.from('tournaments').insert({
        ...(await lastTournamentTemplate(db)),
        name, type: normalizeType(body.type), max_buyins: normalizeMaxBuyins(normalizeType(body.type), body.maxBuyins),
        // Stack e add-on escolhidos no formulário (senão, ficam os do último torneio).
        starting_stack: chipCount(body.startingStack) ?? setup.startingStack,
        addon_chips: chipCount(body.addonChips) ?? setup.addonChips,
        entry_value: cents(body.entryValue), reentry_value: cents(body.reentryValue), addon_value: cents(body.addonValue),
        payout_places: percentages.length, payout_percentages: percentages,
        rake_enabled: rakeEnabled, rake_percent: rakeEnabled ? rakePercent : 0,
        pix_key: String(body.pixKey ?? '').trim().slice(0, 140),
        prize_bonus: Math.max(0, Math.round(Number(body.prizeBonus) || 0)), prize_bonus_note: String(body.prizeBonusNote ?? '').trim().slice(0, 80),
        bonus_value: Math.max(0, Math.round(Number(body.bonusValue) || 0)), time_chip: chipCount(body.timeChip), top_spender_chips: chipCount(body.topSpenderChips), starts_at: Number(body.startsAt) > 0 ? Math.round(Number(body.startsAt)) : null,
        reentry_chips: chipCount(body.reentryChips) ?? setup.reentryChips, bonus_chips: chipCount(body.bonusChips) ?? setup.bonusChips,
        blind_levels: levels, current_level: 0, timer_started_at: null, timer_paused_seconds: levels[0].durationMinutes * 60,
        level_minutes: first.durationMinutes, small_blind: first.smallBlind, big_blind: first.bigBlind, ante: first.ante,
        updated_at: Date.now(), status: 'active',
      }).select('id, name').single();
      if (created.error) throw created.error;
      audit = { tournamentId: created.data.id, action: 'newTournament', summary: `Iniciou o torneio “${created.data.name}”` };
      return respond();
    }

    const activeRow = await loadActiveTournamentRow(db);
    if (!activeRow) return Response.json({ error: 'Nenhum torneio ativo. Inicie um novo torneio.' }, { status: 400 });
    const current = tournamentFromRow(activeRow);

    if (action === 'updateTournament') {
      const newType = normalizeType(body.type || current.type);
      const values = { top_spender_chips: body.topSpenderChips === undefined ? (current.topSpenderChips ?? null) : chipCount(body.topSpenderChips), time_chip: body.timeChip === undefined ? (current.timeChip ?? null) : chipCount(body.timeChip), bonus_value: body.bonusValue === undefined ? Number(current.bonusValue ?? 0) : Math.max(0, Math.round(Number(body.bonusValue) || 0)), starts_at: body.startsAt === undefined ? (current.startsAt ?? null) : (Number(body.startsAt) > 0 ? Math.round(Number(body.startsAt)) : null), start_reminded: body.startsAt !== undefined && Number(body.startsAt) !== Number(current.startsAt ?? 0) ? false : undefined, prize_bonus: body.prizeBonus === undefined ? Number(current.prizeBonus ?? 0) : Math.max(0, Math.round(Number(body.prizeBonus) || 0)), prize_bonus_note: body.prizeBonusNote === undefined ? String(current.prizeBonusNote ?? '') : String(body.prizeBonusNote).trim().slice(0, 80), name: String(body.name || current.name), type: newType, max_buyins: normalizeMaxBuyins(newType, body.maxBuyins ?? current.maxBuyins), entry_value: Math.max(0, Math.round(Number(body.entryValue) || 0)), reentry_value: Math.max(0, Math.round(Number(body.reentryValue) || 0)), addon_value: Math.max(0, Math.round(Number(body.addonValue) || 0)), payout_places: Math.max(1, Math.min(20, Number(body.payoutPlaces) || 1)), payout_percentages: [] as number[], pix_key: String(body.pixKey ?? '').trim().slice(0, 140), rake_enabled: Boolean(body.rakeEnabled), rake_percent: Math.max(0, Math.min(50, Math.round(Number(body.rakePercent) * 100) / 100 || 0)), updated_at: Date.now() };
      if (values.rake_enabled && !(values.rake_percent > 0)) return Response.json({ error: 'Informe o percentual do rake (maior que 0 e até 50%).' }, { status: 400 });
      // Percentuais por posição: precisam somar 100%. Lista vazia = divisão padrão.
      if (Array.isArray(body.payoutPercentages) && body.payoutPercentages.length) {
        const percentages = body.payoutPercentages.map((value) => Math.round(Number(value) * 100) / 100);
        if (!validPercentages(percentages)) return Response.json({ error: 'Os percentuais da premiação precisam somar 100% (de 1 a 20 posições).' }, { status: 400 });
        values.payout_percentages = percentages;
        values.payout_places = percentages.length;
      }
      const result = await db.from('tournaments').update(values).eq('id', current.id); if (result.error) throw result.error;
      audit = { tournamentId: current.id, action: 'updateTournament', summary: `Alterou a configuração do torneio: ${values.type}${values.prize_bonus ? `, incremento ${brl(values.prize_bonus)}${values.prize_bonus_note ? ` (${values.prize_bonus_note})` : ''}` : ''}${values.max_buyins ? ` (limite ${values.max_buyins})` : ''}, entrada ${brl(values.entry_value)}, reentrada ${brl(values.reentry_value)}, add-on ${brl(values.addon_value)}, ${values.payout_places} lugares premiados${values.payout_percentages.length ? ` (${values.payout_percentages.join(' / ')}%)` : ' (divisão padrão)'}, ${values.rake_enabled ? `rake de ${values.rake_percent}%` : 'sem rake'}`, details: { before: { entryValue: current.entryValue, reentryValue: current.reentryValue, addonValue: current.addonValue, payoutPlaces: current.payoutPlaces, payoutPercentages: current.payoutPercentages }, after: values } };
    } else if (action === 'removeBubbleSave') {
      // "Salvar" o próximo colocado com um valor fixo (sai do prêmio total) ou desfazer o último salvo.
      const saves = bubbleSavesOf(current);
      {
        if (!saves.length) return Response.json({ error: 'Não há colocado salvo para desfazer.' }, { status: 400 });
        const removed = saves.pop()!;
        const result = await db.from('tournaments').update({ bubble_saves: saves }).eq('id', current.id); if (result.error) throw result.error;
        audit = { tournamentId: current.id, action: 'removeBubbleSave', summary: `Desfez o salvo do ${payoutPercentagesOf(current).length + saves.length + 1}º lugar (${brl(removed)})` };
      }
    } else if (action === 'deliverTopSpender') {
      const delivered = body.delivered !== false;
      const ids = delivered ? (Array.isArray(body.playerIds) ? body.playerIds.map(Number).filter((n) => n > 0) : []) : [];
      if (delivered && !ids.length) return Response.json({ error: 'Nenhum jogador para o prêmio.' }, { status: 400 });
      const result = await db.from('tournaments').update({ top_spender_player_ids: ids, top_spender_delivered_at: delivered ? Date.now() : null }).eq('id', current.id); if (result.error) throw result.error;
      const names = (await Promise.all(ids.map((id) => playerName(db, id)))).join(', ');
      audit = { tournamentId: current.id, action: delivered ? 'deliverTopSpender' : 'undeliverTopSpender', summary: delivered ? `Entregou o prêmio do maior investimento (${(current.topSpenderChips ?? 0).toLocaleString('pt-BR')} fichas) para ${names}` : 'Desfez a entrega do prêmio do maior investimento' };
    } else if (action === 'deliverChips') {
      // Entrega de fichas: marca (ou desmarca) que as fichas da compra foram entregues ao jogador.
      const id = Number(body.transactionId);
      const delivered = body.delivered !== false;
      const tx = await db.from('financial_transactions').select('id, player_id, kind').eq('id', id).eq('tournament_id', current.id).is('voided_at', null).maybeSingle();
      if (tx.error) throw tx.error;
      if (!tx.data || tx.data.kind === 'payment') return Response.json({ error: 'Compra não encontrada.' }, { status: 400 });
      const result = await db.from('financial_transactions').update({ chips_delivered_at: delivered ? Date.now() : null, chips_delivered_by: delivered ? staff!.id : null }).eq('id', id); if (result.error) throw result.error;
      audit = { tournamentId: current.id, action: delivered ? 'deliverChips' : 'undeliverChips', summary: `${delivered ? 'Entregou' : 'Desfez a entrega de'} fichas (${KIND_LABEL[tx.data.kind] ?? tx.data.kind}) de ${await playerName(db, Number(tx.data.player_id))}` };
    } else if (action === 'raffle') {
      // Sorteio do brinde: só entre quem comprou o bônus buy-in (qualquer status). Sorteio com gerador criptográfico.
      const eligible = await db.from('players').select('id, name, nickname, profile_id').eq('tournament_id', current.id).gt('bonus_buys', 0);
      if (eligible.error) throw eligible.error;
      const previous = Array.isArray(activeRow.raffle_results) ? (activeRow.raffle_results as { item: string; winner: string; playerId: number; at: number }[]) : [];
      const item = String(body.item ?? '').trim().slice(0, 60) || `Brinde ${previous.length + 1}`;
      // Quem já ganhou um item não concorre aos próximos (salvo se o admin permitir repetir).
      const won = new Set(previous.map((r) => Number(r.playerId)));
      const list = (eligible.data ?? []).filter((p) => body.allowRepeat === true || !won.has(Number(p.id)));
      if (!(eligible.data ?? []).length) return Response.json({ error: 'Ninguém comprou o bônus buy-in ainda: não há participantes para o sorteio.' }, { status: 400 });
      if (!list.length) return Response.json({ error: 'Todos os participantes já ganharam um item. Marque "pode ganhar de novo" para sortear entre todos.' }, { status: 400 });
      const picked = list[randomInt(list.length)];
      // Apelido no lugar do nome (o nome só se não houver apelido).
      const winner = { ...picked, name: String(picked.nickname || picked.name) };
      const at = Date.now();
      const results = [...previous, { item, winner: String(winner.name), playerId: Number(winner.id), at }];
      const result = await db.from('tournaments').update({ raffle_winner: winner.name, raffle_item: item, raffle_at: at, raffle_results: results }).eq('id', current.id); if (result.error) throw result.error;
      audit = { tournamentId: current.id, action: 'raffle', summary: `Sorteio de "${item}" entre ${list.length} ${list.length === 1 ? 'participante' : 'participantes'} (bônus buy-in): ${winner.name}` };
      await notifyUsers(db, (eligible.data ?? []).map((p) => p.profile_id as string), { title: `🎁 Sorteio: ${item}`, body: `${winner.name} ganhou ${item}!`, url: '/painel', tag: 'baraiada-sorteio' });
    } else if (action === 'raffleRemove') {
      const previous = Array.isArray(activeRow.raffle_results) ? (activeRow.raffle_results as { item: string; winner: string; playerId: number; at: number }[]) : [];
      const index = Math.round(Number(body.index));
      const removed = previous[index];
      if (!removed) return Response.json({ error: 'Sorteio não encontrado.' }, { status: 400 });
      const results = previous.filter((_, i) => i !== index);
      const last = results.at(-1);
      const result = await db.from('tournaments').update({ raffle_results: results, raffle_winner: last?.winner ?? '', raffle_item: last?.item ?? '', raffle_at: last?.at ?? null }).eq('id', current.id); if (result.error) throw result.error;
      audit = { tournamentId: current.id, action: 'raffleRemove', summary: `Desfez o sorteio de "${removed.item}" (${removed.winner})` };
    } else if (action === 'bubblePropose') {
      // O admin propõe um valor; os jogadores em jogo votam de forma anônima pelo app.
      const amount = Math.round(Number(body.amount) || 0);
      const result = await propose(db, activeRow, amount, staff!.id);
      if ('error' in result) return Response.json({ error: result.error }, { status: 400 });
      audit = { tournamentId: current.id, action: 'bubblePropose', summary: `Abriu votação para salvar o ${result.place}º colocado com ${brl(amount)}` };
    } else if (action === 'bubbleCancel') {
      if (!(await cancelProposal(db, current.id))) return Response.json({ error: 'Não há votação aberta.' }, { status: 400 });
      audit = { tournamentId: current.id, action: 'bubbleCancel', summary: 'Cancelou a votação da bolha' };
    } else if (action === 'saveChips') {
      // Stack inicial e fichas do add-on do torneio (aba Configuração → Fichas).
      const values = { starting_stack: chipCount(body.startingStack), addon_chips: chipCount(body.addonChips), reentry_chips: chipCount(body.reentryChips), bonus_chips: chipCount(body.bonusChips) };
      const result = await db.from('tournaments').update(values).eq('id', current.id); if (result.error) throw result.error;
      audit = { tournamentId: current.id, action: 'saveChips', summary: `Definiu as fichas: stack inicial ${values.starting_stack?.toLocaleString('pt-BR') ?? '—'}, reentrada ${values.reentry_chips?.toLocaleString('pt-BR') ?? 'igual ao stack'}, add-on ${values.addon_chips?.toLocaleString('pt-BR') ?? '—'}, bônus ${values.bonus_chips?.toLocaleString('pt-BR') ?? '—'}` };
    } else if (action === 'saveBlindStructure') {
      const levels = sanitizeStructure(body.levels);
      if (!levels.some((item) => item.kind === 'level')) return Response.json({ error: 'A estrutura precisa ter pelo menos um nível de jogo.' }, { status: 400 });
      const now = Date.now();
      const snap = clockSnapshot(current, now);
      const index = clampIndex(snap.index, levels);
      // Com o relógio parado, o nível atual recomeça com a nova duração; rodando, mantém o tempo que falta.
      const remaining = snap.running && index === snap.index ? Math.min(snap.remaining, levels[index].durationMinutes * 60) : levels[index].durationMinutes * 60;
      const first = levels.find((item) => item.kind === 'level')!;
      const result = await db.from('tournaments').update({ blind_levels: levels, current_level: index, timer_paused_seconds: remaining, timer_started_at: snap.running ? now : null, level_minutes: first.durationMinutes, small_blind: first.smallBlind, big_blind: first.bigBlind, ante: first.ante, updated_at: now }).eq('id', current.id);
      if (result.error) throw result.error;
      audit = { tournamentId: current.id, action: 'saveBlindStructure', summary: `Salvou a estrutura de blinds: ${levels.filter((l) => l.kind === 'level').length} níveis e ${levels.filter((l) => l.kind === 'break').length} intervalos, começando em ${first.smallBlind}/${first.bigBlind}`, details: { levels } };
    } else if (action === 'addPlayer') {
      const name = String(body.name ?? '').trim();
      if (!name) return Response.json({ error: 'Informe o nome do jogador.' }, { status: 400 });
      const result = await db.from('players').insert({ tournament_id: current.id, name, nickname: String(body.nickname ?? '').trim(), phone: String(body.phone ?? '').trim(), email: String(body.email ?? '').trim(), document: String(body.document ?? '').trim(), notes: String(body.notes ?? '').trim(), status: 'registered', entries: 0, reentries: 0, addons: 0, chips: Math.max(0, Number(body.chips) || 0), table_no: String(body.tableNo ?? ''), eliminated_at: null, created_at: Date.now() }); if (result.error) throw result.error;
      audit = { tournamentId: current.id, action: 'addPlayer', summary: `Cadastrou o jogador ${name}` };
    } else if (action === 'addTransaction') {
      const playerId = Number(body.playerId), kind = String(body.kind), quantity = Math.max(1, Math.floor(Number(body.quantity) || 1)), amount = Math.max(0, Math.round(Number(body.amount) || 0));
      const blocked = purchaseBlockedReason(clockAt(current), kind);
      if (blocked) return Response.json({ error: blocked }, { status: 400 });
      // Ninguém lança compra ou pagamento para si mesmo: a equipe pede pelo Meu Jogo e outra pessoa aprova.
      const owner = await db.from('players').select('profile_id').eq('id', playerId).maybeSingle();
      if (owner.data?.profile_id && owner.data.profile_id === staff!.id && !staff!.isMaster) return Response.json({ error: 'Você não pode lançar valores para você mesmo. Peça pelo Meu Jogo; outra pessoa do Financeiro aprova.' }, { status: 403 });
      const total = kind === 'payment' ? -amount : amount * quantity;
      // Validação, gravação do lançamento e atualização do contador acontecem numa única transação no banco.
      const { error } = await db.rpc('record_purchase', { p_tournament_id: current.id, p_player_id: playerId, p_kind: kind, p_quantity: quantity, p_unit_amount: amount, p_total_amount: total, p_payment_method: String(body.paymentMethod ?? ''), p_note: String(body.note ?? '') });
      throwIfError(error);
      const who = await playerName(db, playerId);
      const method = String(body.paymentMethod ?? '');
      audit = { tournamentId: current.id, action: 'addTransaction', summary: kind === 'payment' ? `Registrou pagamento de ${brl(amount)} de ${who}${method ? ` (${method})` : ''}` : `Lançou ${KIND_LABEL[kind] ?? kind}${quantity > 1 ? ` ×${quantity}` : ''} (${brl(total)}) para ${who}`, details: { playerId, kind, quantity, amount, total, paymentMethod: method, note: String(body.note ?? '') } };
    } else if (action === 'voidTransaction') {
      const transactionId = Number(body.transactionId);
      const { error } = await db.rpc('void_transaction', { p_tournament_id: current.id, p_transaction_id: transactionId });
      throwIfError(error);
      const tx = await db.from('financial_transactions').select('player_id, kind, quantity, total_amount').eq('id', transactionId).maybeSingle();
      const who = tx.data ? await playerName(db, Number(tx.data.player_id)) : 'jogador';
      audit = { tournamentId: current.id, action: 'voidTransaction', summary: `Estornou ${KIND_LABEL[tx.data?.kind] ?? 'lançamento'}${tx.data && tx.data.quantity > 1 ? ` ×${tx.data.quantity}` : ''} (${brl(Math.abs(Number(tx.data?.total_amount ?? 0)))}) de ${who}`, details: { transactionId, ...(tx.data ?? {}) } };
    } else if (action === 'eliminate') {
      const active = Boolean(body.active);
      const values: Row = { status: active ? 'active' : 'eliminated', eliminated_at: active ? null : Date.now() };
      if (active) { values.self_eliminated = false; values.farewell_message = ''; values.farewell_audio = null; }
      const result = await db.from('players').update(values).eq('id', Number(body.playerId)).eq('tournament_id', current.id); if (result.error) throw result.error;
      const who = await playerName(db, Number(body.playerId));
      audit = { tournamentId: current.id, action: active ? 'reactivatePlayer' : 'eliminatePlayer', summary: active ? `Reativou ${who}` : `Eliminou ${who}`, details: { playerId: Number(body.playerId) } };
    } else if (action === 'updatePlayer') {
      const result = await db.from('players').update({ chips: Math.max(0, Number(body.chips) || 0), table_no: String(body.tableNo ?? '') }).eq('id', Number(body.playerId)).eq('tournament_id', current.id); if (result.error) throw result.error;
      audit = { tournamentId: current.id, action: 'updatePlayer', summary: `Mudou a mesa de ${await playerName(db, Number(body.playerId))} para ${String(body.tableNo ?? '') || 'sem mesa'}` };
    } else if (action === 'timer') {
      // toggle: liga/pausa · next/prev: muda de nível · restart: recomeça o nível atual.
      const command = String(body.command);
      const now = Date.now();
      const snap = clockSnapshot(current, now);
      let index = snap.index, remaining = snap.remaining, running = snap.running;
      if (command === 'toggle') running = !running;
      else if (command === 'next' || command === 'prev') { index = clampIndex(index + (command === 'next' ? 1 : -1), snap.levels); remaining = snap.levels[index].durationMinutes * 60; }
      else if (command === 'restart') remaining = snap.levels[index].durationMinutes * 60;
      else return Response.json({ error: 'Comando de relógio inválido.' }, { status: 400 });
      // Qualquer comando do admin no relógio atende (e limpa) o pedido de pausa do dealer.
      const result = await db.from('tournaments').update({ current_level: index, timer_paused_seconds: remaining, timer_started_at: running ? now : null, updated_at: now, pause_request: null }).eq('id', current.id); if (result.error) throw result.error;
      const target = snap.levels[index];
      const levelText = target.kind === 'break' ? 'intervalo' : `nível ${snap.levels.slice(0, index + 1).filter((l) => l.kind === 'level').length} (${target.smallBlind}/${target.bigBlind})`;
      const commandText: Record<string, string> = { toggle: running ? 'Iniciou o relógio' : 'Pausou o relógio', next: 'Avançou para o', prev: 'Voltou para o', restart: 'Recomeçou o' };
      audit = { tournamentId: current.id, action: `timer.${command}`, summary: command === 'toggle' ? `${commandText.toggle} no ${levelText}` : `${commandText[command]} ${levelText}` };
    } else if (action === 'requestPause') {
      const reason = String(body.reason ?? '').trim().slice(0, 200);
      if (!reason) return Response.json({ error: 'Informe o motivo da pausa.' }, { status: 400 });
      const by = actorLabel(staff);
      const result = await db.from('tournaments').update({ pause_request: { by, reason, at: Date.now() } }).eq('id', current.id); if (result.error) throw result.error;
      audit = { tournamentId: current.id, action: 'requestPause', summary: `Solicitou pausa do relógio: ${reason}` };
      const admins = await db.from('admin_profiles').select('user_id');
      await notifyUsers(db, (admins.data ?? []).map((r) => r.user_id as string), { title: '⏸️ Pedido de pausa', body: `${by}: ${reason}`, url: '/controle', tag: 'baraiada-pausa' });
    } else if (action === 'dismissPauseRequest') {
      const result = await db.from('tournaments').update({ pause_request: null }).eq('id', current.id); if (result.error) throw result.error;
      audit = { tournamentId: current.id, action: 'dismissPauseRequest', summary: 'Dispensou o pedido de pausa sem pausar' };
    } else if (action === 'seatDraw') {
      // Admin master e Pedro Chiarotto sempre na mesa escolhida (a mais confortável); o resto é sorteado entre os jogadores não eliminados.
      const perTable = Math.min(10, Math.max(2, Math.round(Number(body.perTable) || 9)));
      const [playersRes, masters, pedro] = await Promise.all([
        db.from('players').select('id, name, profile_id, status').eq('tournament_id', current.id).neq('status', 'eliminated'),
        db.from('admin_profiles').select('user_id').eq('is_master', true),
        db.from('player_profiles').select('user_id').ilike('name', 'pedro chiarotto'),
      ]);
      if (playersRes.error) throw playersRes.error;
      const fixedIds = new Set([...(masters.data ?? []), ...(pedro.data ?? [])].map((r) => r.user_id as string));
      // Também reconhece pelo nome quem foi cadastrado no torneio sem vincular a conta.
      const fixedNamesRes = fixedIds.size ? await db.from('player_profiles').select('name').in('user_id', Array.from(fixedIds)) : { data: [] };
      const fixedNames = new Set([...(fixedNamesRes.data ?? []).map((r) => String(r.name).trim().toLowerCase()), 'pedro chiarotto']);
      const isFixed = (p: { profile_id: string | null; name: string }) => (p.profile_id ? fixedIds.has(p.profile_id) : false) || fixedNames.has(String(p.name).trim().toLowerCase());
      const list = playersRes.data ?? [];
      // Quem o master marcou para não cair na mesa dele (MC).
      const avoidIds = new Set((Array.isArray(body.avoidIds) ? body.avoidIds : []).map(Number));
      if (!list.length) return Response.json({ error: 'Nenhum jogador registrado para sortear.' }, { status: 400 });
      const seats = drawSeats(list.filter(isFixed), list.filter((p) => !isFixed(p)), perTable, (max) => randomInt(max), Math.round(Number(body.fixedTable) || 1), list.filter((p) => !isFixed(p) && avoidIds.has(Number(p.id))));
      // Ordem de saída sorteada para todos (inclusive a mesa 1): é a ordem da animação e a posição de cada um na mesa.
      for (let i = seats.length - 1; i > 0; i--) { const j = randomInt(i + 1); [seats[i], seats[j]] = [seats[j], seats[i]]; }
      const reset = await db.from('players').update({ draw_order: null }).eq('tournament_id', current.id); if (reset.error) throw reset.error;
      for (const [order, seat] of seats.entries()) { const r = await db.from('players').update({ table_no: String(seat.table), draw_order: order + 1 }).eq('id', seat.item.id); if (r.error) throw r.error; }
      const result = await db.from('tournaments').update({ seat_draw_at: Date.now() }).eq('id', current.id); if (result.error) throw result.error;
      audit = { tournamentId: current.id, action: 'seatDraw', summary: `Sorteou as mesas: ${seats.length} jogadores em ${Math.max(...seats.map((x) => x.table))} mesas` };
    } else if (action === 'seatHide') {
      const result = await db.from('tournaments').update({ seat_draw_at: null }).eq('id', current.id); if (result.error) throw result.error;
      audit = { tournamentId: current.id, action: 'seatHide', summary: 'Tirou a lista de mesas do painel' };
    } else if (action === 'finishTournament') {
      const playersResult = await db.from('players').select('*').eq('tournament_id', current.id); if (playersResult.error) throw playersResult.error;
      const players = playersResult.data ?? [];
      // Nunca há devedores entre torneios: só encerra com todo mundo quitado e nenhum pagamento a confirmar.
      const balances = await balancesFor(db, current.id);
      const debtors = players.filter((p) => (balances.get(Number(p.id)) ?? 0) > 0);
      if (debtors.length) return Response.json({ error: `Não é possível encerrar: ${debtors.length === 1 ? 'há 1 jogador' : `há ${debtors.length} jogadores`} com saldo a pagar (${debtors.slice(0, 5).map((p) => `${p.name}: ${brl(balances.get(Number(p.id)) ?? 0)}`).join(', ')}${debtors.length > 5 ? '…' : ''}). Registre os pagamentos antes de encerrar.` }, { status: 400 });
      const pendingClaims = await db.from('payment_claims').select('id', { count: 'exact', head: true }).eq('tournament_id', current.id).eq('status', 'pending');
      if (pendingClaims.error) throw pendingClaims.error;
      if ((pendingClaims.count ?? 0) > 0) return Response.json({ error: 'Não é possível encerrar: há pagamentos informados aguardando confirmação em Solicitações.' }, { status: 400 });
      const standing = players.filter((p) => p.status === 'active');
      // A ordem de quem ainda está vivo vem confirmada pelo admin (1º, 2º, ...).
      // Sem ela, só dá para encerrar se sobrou no máximo um jogador.
      const order = Array.isArray(body.order) ? body.order.map(Number) : [];
      if (standing.length > 1) {
        const standingIds = new Set(standing.map((p) => Number(p.id)));
        const valid = order.length === standing.length && new Set(order).size === order.length && order.every((id) => standingIds.has(id));
        if (!valid) return Response.json({ error: 'Confirme a classificação final de todos os jogadores que ainda estão no torneio.' }, { status: 400 });
      }
      const orderIndex = new Map(order.map((id, index) => [id, index]));
      const eliminated = players.filter((p) => p.status !== 'active').sort((a, b) => (Number(b.eliminated_at) || 0) - (Number(a.eliminated_at) || 0));
      const ranked = [...standing.sort((a, b) => (orderIndex.get(Number(a.id)) ?? 0) - (orderIndex.get(Number(b.id)) ?? 0)), ...eliminated];
      // Prêmio = o que foi efetivamente lançado (já com descontos e sem estornos), igual ao que a tela mostra.
      const txResult = await db.from('financial_transactions').select('*').eq('tournament_id', current.id); if (txResult.error) throw txResult.error;
      // Prêmio = total arrecadado menos o rake (se ligado).
      const gross = prizePool(current, [], (txResult.data ?? []).map(transactionFromRow));
      const rake = rakeAmount(gross, current);
      const pool = gross - rake + Math.max(0, Number(current.prizeBonus) || 0);
      const prizeList = prizeTable(pool, current);
      // Acordo de divisão: os que sobraram (todos premiados) combinam quanto cada um leva, sem precisar ser igual.
      // A soma tem que fechar com o prêmio dessas posições; a classificação (pontos do ranking) segue a ordem confirmada.
      let deal: Map<number, number> | null = null;
      if (body.deal && typeof body.deal === 'object' && standing.length > 1) {
        const entries = Object.entries(body.deal as Record<string, unknown>).map(([id, v]) => [Number(id), Math.round(Number(v))] as const);
        const ids = new Set(standing.map((p) => Number(p.id)));
        if (entries.length !== standing.length || entries.some(([id, v]) => !ids.has(id) || !(v >= 0))) return Response.json({ error: 'Informe o valor do acordo para cada jogador que ainda está no torneio.' }, { status: 400 });
        if (standing.length > prizeList.length) return Response.json({ error: 'Acordo só quando todos os jogadores restantes estão na premiação.' }, { status: 400 });
        const expected = prizeList.slice(0, standing.length).reduce((sum, v) => sum + v, 0);
        const total = entries.reduce((sum, [, v]) => sum + v, 0);
        if (total !== expected) return Response.json({ error: `A soma do acordo (${brl(total)}) precisa ser igual ao prêmio dessas posições (${brl(expected)}).` }, { status: 400 });
        deal = new Map(entries);
      }
      const resultsRows = ranked.map((p, index) => {
        const eligible = p.status === 'active' || Boolean(p.self_eliminated);
        const prize = deal && deal.has(Number(p.id)) ? deal.get(Number(p.id))! : (prizeList[index] ?? 0);
        return { player_id: p.id, player_name: p.name, position: index + 1, points: eligible ? pointsForPosition(index + 1) : 0, prize_amount: prize };
      });
      // Fecha o torneio e grava os resultados juntos; um segundo clique é recusado pelo banco.
      const { error } = await db.rpc('finish_tournament', { p_tournament_id: current.id, p_results: resultsRows });
      throwIfError(error);
      audit = { tournamentId: current.id, action: 'finishTournament', summary: `Encerrou o torneio “${current.name}”: campeão ${resultsRows[0]?.player_name ?? '—'}, prêmio total ${brl(pool)}${rake ? ` (rake de ${brl(rake)} descontado)` : ''}${deal ? ` · acordo de divisão entre ${deal.size}: ${resultsRows.slice(0, deal.size).map((r) => `${r.player_name} ${brl(r.prize_amount)}`).join(', ')}` : ''}`, details: { results: resultsRows, gross, rake, pool, deal: deal ? Object.fromEntries(deal) : null } };
    }

    return respond();
  } catch (error) { return errorResponse(error, 'Erro ao salvar dados.'); }
}
