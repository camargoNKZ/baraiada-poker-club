import { clockAt, levelsOf } from '@/lib/blinds';
import { playerAccounting, type FinancialTransaction, type Player, type Tournament } from '@/lib/tournament';

// Prêmio do maior investimento: quem mais gastou em compras (entradas, reentradas, add-on, bônus).
// Só é definido quando todos os jogadores com compras já pagaram tudo. Empate: todos os empatados ganham.
export function topSpender(players: Pick<Player, 'id'>[], transactions: FinancialTransaction[]) {
  const rows = players.map((p) => ({ id: p.id, ...playerAccounting(p.id, transactions) })).filter((r) => r.charged > 0);
  if (!rows.length) return null;
  const allPaid = rows.every((r) => r.balance <= 0);
  const max = Math.max(...rows.map((r) => r.charged));
  return { allPaid, amount: max, ids: rows.filter((r) => r.charged === max).map((r) => r.id) };
}

// Situação do prêmio agora: já liberado (chegou a um intervalo e todos pagaram) ou já entregue (vencedores fixos).
export function topSpenderState(t: Tournament, players: Pick<Player, 'id'>[], transactions: FinancialTransaction[], now = Date.now()) {
  if (!t.topSpenderChips) return null;
  if (t.topSpenderDeliveredAt && t.topSpenderPlayerIds?.length) return { ids: t.topSpenderPlayerIds, amount: 0, chips: t.topSpenderChips, delivered: true, ready: true };
  const clock = clockAt(t, now);
  const firstBreak = levelsOf(t).findIndex((l) => l.kind === 'break');
  const reachedBreak = firstBreak >= 0 && clock.index >= firstBreak;
  const top = topSpender(players, transactions);
  if (!top) return null;
  return { ids: top.ids, amount: top.amount, chips: t.topSpenderChips, delivered: false, ready: reachedBreak && top.allPaid };
}
