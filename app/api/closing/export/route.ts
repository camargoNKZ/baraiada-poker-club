import { FORBIDDEN_MESSAGE, getAdminUser } from '@/lib/admin-auth';
import { loadClosing } from '@/lib/closing';
import { errorResponse } from '@/lib/db-errors';
import { getSupabase } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

const KIND: Record<string, string> = { entry: 'Entrada', reentry: 'Reentrada', addon: 'Add-on', bonus: 'Bônus buy-in', payment: 'Pagamento' };
const reais = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');
const date = (ms: number | null) => ms ? new Date(ms).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '';
const cell = (v: unknown) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

// Planilha do fechamento (CSV com ; e BOM, abre direto no Excel em português): resumo, lançamentos e prêmios.
export async function GET(request: Request) {
  try {
    const staff = await getAdminUser();
    if (!staff) return Response.json({ error: 'Acesso não autorizado.' }, { status: 401 });
    if (!staff.can.finance) return Response.json({ error: FORBIDDEN_MESSAGE }, { status: 403 });
    const id = Number(new URL(request.url).searchParams.get('torneio'));
    const db = getSupabase();
    const closing = await loadClosing(db, id);
    if (!closing) return Response.json({ error: 'Torneio não encontrado.' }, { status: 404 });
    const [txs, players] = await Promise.all([
      db.from('financial_transactions').select('player_id, kind, quantity, unit_amount, total_amount, payment_method, note, created_at, voided_at').eq('tournament_id', id).order('created_at', { ascending: true }),
      db.from('players').select('id, name, nickname').eq('tournament_id', id),
    ]);
    if (txs.error) throw txs.error;
    if (players.error) throw players.error;
    const who = new Map((players.data ?? []).map((p) => [Number(p.id), { name: String(p.name), nickname: String(p.nickname ?? '') }]));
    const s = closing.summary;
    const rows: unknown[][] = [
      [`Fechamento: ${closing.tournament.name}`], [],
      ['Resumo', 'Valor (R$)'],
      ['Arrecadado', reais(s.gross)], ['Rake', reais(s.rake)], ['Incremento na premiação', reais(s.bonus)], ['Premiação', reais(s.prizePool)],
      ['Recebido dos jogadores', reais(s.received)], ['A receber', reais(s.outstanding)], ['Prêmios pagos', reais(s.prizesPaid)], ['Prêmios a pagar', reais(s.prizesPending)],
      [], ['Compras por tipo', 'Quantidade', 'Cobrado (R$)', 'Desconto equipe (R$)'],
      ...closing.breakdown.map((b) => [KIND[b.kind] ?? b.kind, b.count, reais(b.amount), reais(b.discount)]),
      [], ['Lançamentos'], ['Data', 'Jogador', 'Apelido', 'Tipo', 'Quantidade', 'Valor cheio (R$)', 'Cobrado/pago (R$)', 'Forma de pagamento', 'Observação', 'Estornado em'],
      ...(txs.data ?? []).map((t) => { const p = who.get(Number(t.player_id)); return [date(t.created_at), p?.name ?? '', p?.nickname ?? '', KIND[t.kind] ?? t.kind, t.quantity, reais(Number(t.unit_amount) * Math.max(1, Number(t.quantity) || 1)), reais(Math.abs(Number(t.total_amount))), t.payment_method ?? '', t.note ?? '', date(t.voided_at)]; }),
      [], ['Prêmios'], ['Posição', 'Jogador', 'Pontos', 'Prêmio (R$)', 'Pago em', 'Forma'],
      ...closing.results.map((r) => [`${r.position}º`, r.playerName, r.points, reais(r.prize), date(r.paidAt), r.method]),
    ];
    const csv = '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n');
    const file = `fechamento-${closing.tournament.name.normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase()}-${id}.csv`;
    return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${file}"` } });
  } catch (error) { return errorResponse(error, 'Erro ao gerar a planilha.'); }
}
