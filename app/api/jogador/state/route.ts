import { proposalView } from '@/lib/bubble';
import { getPlayerProfile } from '@/lib/player-auth';
import { getSupabase } from '@/lib/supabase-server';
import { latestClaim, playerPrizes } from '@/lib/player-money';
import { clockFromRow } from '@/lib/blinds';
import { isSupportProfile, supportDiscountFor, supportRoleLabel } from '@/lib/dealer-discount';
import { playerAccounting, netPrizePool, prizePool } from '@/lib/tournament';

export const dynamic = 'force-dynamic';

type Row = Record<string, any>;

function tournamentFromRow(row: Row) {
  return { id: row.id, name: row.name, type: row.type, maxBuyins: (row.max_buyins as number | null) ?? null, startingStack: (row.starting_stack as number | null) ?? null, addonChips: (row.addon_chips as number | null) ?? null, reentryChips: (row.reentry_chips as number | null) ?? null, bonusValue: Number(row.bonus_value ?? 0), bonusChips: (row.bonus_chips as number | null) ?? null, startsAt: (row.starts_at as number | null) ?? null, entryValue: row.entry_value, reentryValue: row.reentry_value, addonValue: row.addon_value, payoutPlaces: row.payout_places, eliminationOpen: true, entryOpen: clockFromRow(row).entryOpen, rebuyOpen: clockFromRow(row).rebuyOpen, addonOpen: clockFromRow(row).addonOpen, pixKey: (row.pix_key as string) ?? '' };
}

function playerFromRow(row: Row) {
  return { id: Number(row.id), bonusBuys: Number(row.bonus_buys ?? 0), addonDeclined: Boolean(row.addon_declined), status: row.status, entries: row.entries, reentries: row.reentries, addons: row.addons, chips: row.chips, tableNo: row.table_no, selfEliminated: Boolean(row.self_eliminated), farewellMessage: row.farewell_message ?? '' };
}

function requestFromRow(row: Row) {
  return { id: Number(row.id), kind: row.kind, quantity: row.quantity, withBonus: Boolean(row.with_bonus), status: row.status, note: row.note, requestedAt: row.requested_at, resolvedAt: row.resolved_at };
}

const kindLabel: Record<string, string> = { entry: 'Entrada', reentry: 'Reentrada', addon: 'Add-on', bonus: 'Bônus buy-in', payment: 'Pagamento' };

function transactionFromRow(row: Row) {
  return { id: Number(row.id), playerId: Number(row.player_id), kind: row.kind, quantity: row.quantity, unitAmount: row.unit_amount, totalAmount: row.total_amount, paymentMethod: row.payment_method, note: row.note, createdAt: row.created_at, voidedAt: row.voided_at };
}

export async function GET() {
  try {
    const profile = await getPlayerProfile();
    if (!profile) return Response.json({ error: 'Acesso não autorizado.' }, { status: 401 });

    const db = getSupabase();
    const tournamentResult = await db.from('tournaments').select('id, name, type, prize_bonus, prize_bonus_note, reentry_chips, bonus_value, bonus_chips, starts_at, entry_value, reentry_value, addon_value, payout_places, current_level, blind_levels, timer_started_at, timer_paused_seconds, small_blind, big_blind, ante, level_minutes, rake_enabled, rake_percent, pix_key').eq('status', 'active').maybeSingle();
    if (tournamentResult.error) throw tournamentResult.error;
    const tournamentRow = tournamentResult.data;
    const [isSupport, roleLabel] = await Promise.all([isSupportProfile(db, profile.id), supportRoleLabel(db, profile.id)]);

    let player = null;
    let requests: ReturnType<typeof requestFromRow>[] = [];
    let accounting = { charged: 0, paid: 0, balance: 0 };
    let extract: ReturnType<typeof transactionFromRow>[] = [];
    let pool = 0;

    if (tournamentRow) {
      const playerResult = await db.from('players').select('id, status, entries, reentries, addons, bonus_buys, chips, table_no, self_eliminated, farewell_message, addon_declined').eq('tournament_id', tournamentRow.id).eq('profile_id', profile.id).maybeSingle();
      if (playerResult.error) throw playerResult.error;
      player = playerResult.data ? playerFromRow(playerResult.data) : null;

      const requestsResult = await db.from('player_requests').select('id, kind, quantity, status, note, requested_at, resolved_at').eq('tournament_id', tournamentRow.id).eq('profile_id', profile.id).order('requested_at', { ascending: false });
      if (requestsResult.error) throw requestsResult.error;
      requests = (requestsResult.data ?? []).map(requestFromRow);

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

    return Response.json({
      profile,
      roleLabel,
      tournament,
      player,
      requests,
      accounting,
      extract: extract.map((item) => ({ id: item.id, kind: kindLabel[item.kind] ?? item.kind, quantity: item.quantity, totalAmount: item.totalAmount, createdAt: item.createdAt })),
      pool,
      paymentClaim: await latestClaim(db, player?.id ?? null),
      prizes: await playerPrizes(db, profile.id),
      bubble: tournamentRow && player ? await proposalView(db, Number(tournamentRow.id), Number(player.id)) : null,
    });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Erro ao carregar dados.' }, { status: 500 });
  }
}
