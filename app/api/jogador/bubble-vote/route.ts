import { getAdminUser } from '@/lib/admin-auth';
import { logAction } from '@/lib/audit';
import { castVote } from '@/lib/bubble';
import { errorResponse } from '@/lib/db-errors';
import { getPlayerProfile } from '@/lib/player-auth';
import { notifyTournamentChange } from '@/lib/realtime';
import { getSupabase } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

// Voto anônimo na votação da bolha (jogador ou equipe que está jogando).
export async function POST(request: Request) {
  try {
    const profile = (await getPlayerProfile()) ?? (await getAdminUser());
    if (!profile) return Response.json({ error: 'Acesso não autorizado.' }, { status: 401 });
    const { accept } = await request.json() as { accept?: boolean };
    const db = getSupabase();
    const t = await db.from('tournaments').select('*').eq('status', 'active').maybeSingle();
    if (t.error) throw t.error;
    if (!t.data) return Response.json({ error: 'Não há torneio ativo.' }, { status: 400 });
    const player = await db.from('players').select('id').eq('tournament_id', t.data.id).eq('profile_id', profile.id).maybeSingle();
    if (!player.data) return Response.json({ error: 'Você não está neste torneio.' }, { status: 400 });
    const result = await castVote(db, t.data, Number(player.data.id), Boolean(accept));
    if ('error' in result) return Response.json({ error: result.error }, { status: 400 });
    // O histórico registra só que alguém votou (sem o voto), e o resultado quando sai.
    if (result.resolved && 'approved' in result) await logAction(db, { actor: null, tournamentId: t.data.id, action: 'bubbleResult', summary: result.approved ? `Votação da bolha aprovada: ${result.place}º colocado salvo com R$ ${(Number(result.amount) / 100).toFixed(2).replace('.', ',')}` : `Votação da bolha: ${result.place}º colocado não foi salvo` });
    await notifyTournamentChange();
    return Response.json({ ok: true });
  } catch (error) { return errorResponse(error, 'Erro ao registrar o voto.'); }
}
