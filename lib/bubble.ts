import { clockFromRow } from '@/lib/blinds';
import { notifyUsers } from '@/lib/push';
import { getSupabase } from '@/lib/supabase-server';
import { bubbleSavesOf, netPrizePool, prizePool, prizeTable, type FinancialTransaction, type Tournament } from '@/lib/tournament';

type Db = ReturnType<typeof getSupabase>;
type Row = Record<string, unknown>;
const brl = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);

// Votação para "salvar" o próximo colocado (costume do home game):
// o admin propõe um valor; os jogadores em jogo votam pelo app, de forma anônima (só a contagem aparece).
// O resultado sai quando todos votam; só vale se TODOS aceitarem (o valor sai do prêmio de quem já está premiado).
export type BubbleProposal = { id: number; place: number; amount: number; status: string; voted: number; total: number; accepted?: number; myVote?: boolean | null; eligible?: boolean };

function tournamentLike(row: Row) {
  return { payoutPlaces: Number(row.payout_places), payoutPercentages: Array.isArray(row.payout_percentages) ? row.payout_percentages as number[] : [], bubbleSaves: Array.isArray(row.bubble_saves) ? row.bubble_saves : [], rakeEnabled: Boolean(row.rake_enabled), rakePercent: Number(row.rake_percent ?? 0), prizeBonus: Number(row.prize_bonus ?? 0), entryValue: Number(row.entry_value), reentryValue: Number(row.reentry_value), addonValue: Number(row.addon_value) } as unknown as Tournament;
}

async function currentPool(db: Db, row: Row) {
  const { data, error } = await db.from('financial_transactions').select('*').eq('tournament_id', row.id as number);
  if (error) throw error;
  const txs = (data ?? []).map((t) => ({ id: Number(t.id), playerId: Number(t.player_id), kind: t.kind, quantity: t.quantity, unitAmount: t.unit_amount, totalAmount: t.total_amount, paymentMethod: t.payment_method, note: t.note, createdAt: t.created_at, voidedAt: t.voided_at }) as FinancialTransaction);
  const t = tournamentLike(row);
  return netPrizePool(prizePool(t, [], txs), t);
}

// Confere se o salvo cabe (não pode ganhar mais que o último premiado) e devolve a próxima posição.
export async function checkSave(db: Db, row: Row, amount: number) {
  if (!(amount > 0) || amount % 500 !== 0) return { error: 'Informe um valor em reais terminado em 0 ou 5.' };
  const t = tournamentLike(row);
  const saves = bubbleSavesOf(t);
  const after = prizeTable(await currentPool(db, row), { ...t, bubbleSaves: [...saves, amount] });
  const lastPaid = after[after.length - saves.length - 2];
  if (lastPaid === undefined || amount > lastPaid) return { error: `O salvo não pode ganhar mais que o último premiado (${brl(lastPaid ?? 0)}).` };
  return { place: after.length, saves };
}

export async function openProposal(db: Db, tournamentId: number) {
  const { data, error } = await db.from('bubble_proposals').select('*').eq('tournament_id', tournamentId).order('id', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data as Row | null;
}

async function voteCounts(db: Db, proposalId: number) {
  const { data, error } = await db.from('bubble_votes').select('player_id, accept').eq('proposal_id', proposalId);
  if (error) throw error;
  return data ?? [];
}

// Resumo da última proposta (aberta ou resolvida há pouco) para a equipe e para o jogador.
export async function proposalView(db: Db, tournamentId: number, playerId?: number | null): Promise<BubbleProposal | null> {
  const p = await openProposal(db, tournamentId);
  if (!p) return null;
  // Resultado fica visível por 3 minutos depois de resolvido.
  if (p.status !== 'open' && Date.now() - Number(p.resolved_at ?? 0) > 3 * 60 * 1000) return null;
  const votes = await voteCounts(db, Number(p.id));
  const voters = (p.voter_ids as number[]).map(Number);
  const view: BubbleProposal = { id: Number(p.id), place: Number(p.place), amount: Number(p.amount), status: String(p.status), voted: votes.length, total: voters.length };
  // Quantos aceitaram só aparece depois do resultado (antes, revelaria o voto de quem já votou).
  if (p.status !== 'open') view.accepted = votes.filter((v) => v.accept).length;
  if (playerId) { view.eligible = voters.includes(playerId); view.myVote = votes.some((v) => Number(v.player_id) === playerId) ? true : null; }
  return view;
}

export async function propose(db: Db, row: Row, amount: number, createdBy: string) {
  if (clockFromRow(row).rebuyOpen) return { error: 'A votação da bolha só abre depois que as reentradas fecham.' };
  const existing = await openProposal(db, row.id as number);
  if (existing?.status === 'open') return { error: 'Já existe uma votação em andamento.' };
  const check = await checkSave(db, row, amount);
  if ('error' in check) return check;
  const players = await db.from('players').select('id, profile_id').eq('tournament_id', row.id as number).eq('status', 'active');
  if (players.error) throw players.error;
  const voters = (players.data ?? []).filter((p) => p.profile_id);
  if (voters.length < 2) return { error: 'Precisa de pelo menos 2 jogadores em jogo com acesso ao app para votar.' };
  const inserted = await db.from('bubble_proposals').insert({ tournament_id: row.id, place: check.place, amount, voter_ids: voters.map((p) => p.id), created_at: Date.now(), created_by: createdBy }).select('id').single();
  if (inserted.error) throw inserted.error;
  await notifyUsers(db, voters.map((p) => p.profile_id as string), { title: `🗳️ Salvar o ${check.place}º colocado?`, body: `Proposta: ${brl(amount)} para o ${check.place}º, saindo do prêmio. Vote no app — é anônimo.`, url: '/jogador', tag: 'baraiada-bolha' });
  const sem = (players.data ?? []).length - voters.length;
  return { place: check.place, withoutApp: sem };
}

export async function cancelProposal(db: Db, tournamentId: number) {
  const r = await db.from('bubble_proposals').update({ status: 'cancelled', resolved_at: Date.now() }).eq('tournament_id', tournamentId).eq('status', 'open').select('id');
  if (r.error) throw r.error;
  return Boolean(r.data?.length);
}

// Registra o voto; quando todos votaram, apura e (se unânime) aplica o salvo.
export async function castVote(db: Db, row: Row, playerId: number, accept: boolean) {
  const p = await openProposal(db, row.id as number);
  if (!p || p.status !== 'open') return { error: 'Não há votação aberta.' };
  const voters = (p.voter_ids as number[]).map(Number);
  if (!voters.includes(playerId)) return { error: 'Você não está entre os jogadores desta votação.' };
  const inserted = await db.from('bubble_votes').insert({ proposal_id: p.id, player_id: playerId, accept, created_at: Date.now() });
  if (inserted.error) return { error: inserted.error.code === '23505' ? 'Você já votou.' : inserted.error.message };
  const votes = await voteCounts(db, Number(p.id));
  if (votes.length < voters.length) return { resolved: false };
  const approved = votes.every((v) => v.accept);
  // Só uma apuração vale (se os dois últimos votos chegarem juntos).
  const claim = await db.from('bubble_proposals').update({ status: approved ? 'approved' : 'rejected', resolved_at: Date.now() }).eq('id', p.id as number).eq('status', 'open').select('id');
  if (claim.error) throw claim.error;
  if (!claim.data?.length) return { resolved: true };
  let applyError: string | null = null;
  if (approved) {
    const fresh = await db.from('tournaments').select('*').eq('id', row.id as number).single();
    const check = await checkSave(db, fresh.data as Row, Number(p.amount));
    if ('error' in check) { applyError = check.error ?? null; await db.from('bubble_proposals').update({ status: 'rejected' }).eq('id', p.id as number); }
    else { const up = await db.from('tournaments').update({ bubble_saves: [...check.saves, Number(p.amount)] }).eq('id', row.id as number); if (up.error) throw up.error; }
  }
  const players = await db.from('players').select('profile_id').in('id', voters);
  const ok = approved && !applyError;
  await notifyUsers(db, (players.data ?? []).map((x) => x.profile_id as string), { title: ok ? `✅ ${p.place}º colocado salvo` : `❌ ${p.place}º não foi salvo`, body: ok ? `Todos aceitaram: o ${p.place}º recebe ${brl(Number(p.amount))}.` : 'Nem todos aceitaram a proposta.', url: '/painel', tag: 'baraiada-bolha' });
  return { resolved: true, approved: ok, place: Number(p.place), amount: Number(p.amount) };
}
