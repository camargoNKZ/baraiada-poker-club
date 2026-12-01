import { getSupabase } from '@/lib/supabase-server';
import { rakeAmount } from '@/lib/tournament';
import { loadRanking } from '@/lib/ranking';
import { photoUrl, receiptUrl } from '@/lib/uploads';

type Db = ReturnType<typeof getSupabase>;

export type ClosingResult = { id: number; position: number; playerName: string; points: number; prize: number; paidAt: number | null; method: string; receiptUrl: string | null };
export type Closing = {
  tournament: { id: number; name: string; status: string; finishedAt: number | null; rakeEnabled: boolean; rakePercent: number; closedAt: number | null; closedBy: string; external: boolean };
  extras: { raffle: { item: string; winner: string }[]; topSpender: { names: string[]; chips: number } | null; ranking: { playerName: string; points: number }[]; rankingYear: number; players: number };
  breakdown: { kind: string; count: number; amount: number; discount: number }[];
  summary: { gross: number; rake: number; bonus: number; bonusNote: string; prizePool: number; received: number; outstanding: number; prizesPaid: number; prizesPending: number };
  results: ClosingResult[];
  photoUrl: string | null;
  missing: string[]; // o que falta para finalizar o fechamento
};

// Fechamento de um torneio: dinheiro arrecadado, rake, premiação, recebimentos e prêmios pagos.
export async function loadClosing(db: Db, tournamentId: number): Promise<Closing | null> {
  const t = await db.from('tournaments').select('id, name, status, finished_at, rake_enabled, rake_percent, top3_photo_path, closed_at, closed_by, external, external_gross, prize_bonus, prize_bonus_note, raffle_results, top_spender_chips, top_spender_player_ids').eq('id', tournamentId).maybeSingle();
  if (t.error) throw t.error;
  if (!t.data) return null;
  const [txs, results] = await Promise.all([
    db.from('financial_transactions').select('player_id, kind, quantity, unit_amount, total_amount, voided_at').eq('tournament_id', tournamentId),
    db.from('tournament_results').select('id, position, player_name, points, prize_amount, paid_at, payment_method, receipt_path').eq('tournament_id', tournamentId).order('position', { ascending: true }),
  ]);
  if (txs.error) throw txs.error;
  if (results.error) throw results.error;
  let gross = 0, received = 0;
  // Compras por tipo: quantidade, valor cobrado e desconto (equipe) = valor cheio − cobrado.
  const entrants = new Set<number>();
  const byKind = new Map<string, { kind: string; count: number; amount: number; discount: number }>();
  for (const tx of txs.data ?? []) {
    if (tx.voided_at) continue;
    if (tx.kind === 'entry') entrants.add(Number(tx.player_id));
    if (tx.kind !== 'payment') {
      const row = byKind.get(tx.kind) ?? { kind: tx.kind, count: 0, amount: 0, discount: 0 };
      const qty = Math.max(1, Number(tx.quantity) || 1);
      row.count += qty; row.amount += Number(tx.total_amount);
      row.discount += Math.max(0, Number(tx.unit_amount) * qty - Number(tx.total_amount));
      byKind.set(tx.kind, row);
    }
    if (tx.kind === 'payment') received += Math.abs(Number(tx.total_amount));
    else gross += Number(tx.total_amount);
  }
  // Torneio externo não tem lançamentos: usa o total arrecadado informado no registro (já recebido).
  if (t.data.external) { gross = Number(t.data.external_gross ?? 0); received = gross; }
  const rake = rakeAmount(gross, { rakeEnabled: Boolean(t.data.rake_enabled), rakePercent: Number(t.data.rake_percent ?? 0) });
  const bonus = t.data.external ? 0 : Math.max(0, Number(t.data.prize_bonus ?? 0)); // incremento (ex.: fundo anual)
  const rows = await Promise.all((results.data ?? []).map(async (r) => ({
    id: Number(r.id), position: r.position, playerName: r.player_name, points: r.points, prize: r.prize_amount,
    paidAt: r.paid_at ?? null, method: r.payment_method ?? '', receiptUrl: await receiptUrl(db, r.receipt_path),
  })));
  const prizesPaid = rows.filter((r) => r.prize > 0 && r.paidAt).reduce((sum, r) => sum + r.prize, 0);
  const prizesTotal = rows.reduce((sum, r) => sum + r.prize, 0);
  // Requisitos para finalizar: torneio encerrado, jogadores quitados, prêmios pagos e foto do top 3.
  const missing: string[] = [];
  if (t.data.status !== 'finished') missing.push('Encerrar o torneio');
  if (gross - received > 0) missing.push('Receber todos os pagamentos dos jogadores');
  const unpaid = rows.filter((r) => r.prize > 0 && !r.paidAt).length;
  if (unpaid) missing.push(`Pagar ${unpaid === 1 ? '1 prêmio' : `${unpaid} prêmios`}`);
  if (!t.data.top3_photo_path) missing.push('Anexar a foto do top 3');
  // Extras para o resumo do WhatsApp: sorteio, prêmio do maior investimento e top 5 do ranking do ano.
  const raffle = Array.isArray(t.data.raffle_results) ? (t.data.raffle_results as { item: string; winner: string }[]).map((r) => ({ item: String(r.item), winner: String(r.winner) })) : [];
  const topIds = Array.isArray(t.data.top_spender_player_ids) ? (t.data.top_spender_player_ids as number[]) : [];
  let topSpender: { names: string[]; chips: number } | null = null;
  if (topIds.length && t.data.top_spender_chips) {
    const ps = await db.from('players').select('name, nickname').in('id', topIds);
    topSpender = { names: (ps.data ?? []).map((p) => String(p.nickname || p.name)), chips: Number(t.data.top_spender_chips) };
  }
  const yearOf = (ms: number) => Number(new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 4));
  const rankingYear = yearOf(t.data.finished_at ?? Date.now());
  const ranked = await loadRanking(db, rankingYear).catch(() => null);
  const ranking = (ranked?.ranking ?? []).slice(0, 5).map((r: { playerName: string; points: number }) => ({ playerName: r.playerName, points: r.points }));
  let closedBy = '';
  if (t.data.closed_by) {
    const who = await db.from('player_profiles').select('name').eq('user_id', t.data.closed_by).maybeSingle();
    closedBy = (who.data?.name as string | undefined) ?? '';
  }
  return {
    tournament: { id: t.data.id, name: t.data.name, status: t.data.status, finishedAt: t.data.finished_at ?? null, rakeEnabled: Boolean(t.data.rake_enabled), rakePercent: Number(t.data.rake_percent ?? 0), closedAt: t.data.closed_at ?? null, closedBy, external: Boolean(t.data.external) },
    summary: { gross, rake, bonus, bonusNote: String(t.data.prize_bonus_note ?? ''), prizePool: gross - rake + bonus, received, outstanding: gross - received, prizesPaid, prizesPending: prizesTotal - prizesPaid },
    results: rows,
    extras: { raffle, topSpender, ranking, rankingYear, players: entrants.size },
    breakdown: ['entry', 'reentry', 'addon', 'bonus'].map((k) => byKind.get(k)).filter((r): r is { kind: string; count: number; amount: number; discount: number } => Boolean(r)),
    photoUrl: photoUrl(t.data.top3_photo_path),
    missing,
  };
}
