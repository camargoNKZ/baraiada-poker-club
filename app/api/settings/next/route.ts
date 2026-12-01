import { FORBIDDEN_MESSAGE, getAdminUser } from '@/lib/admin-auth';
import { logAction } from '@/lib/audit';
import { sanitizeStructure } from '@/lib/blinds';
import { errorResponse } from '@/lib/db-errors';
import { loadNextSetup } from '@/lib/next-setup';
import { getSupabase } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

// Preparação do próximo torneio (estrutura de blinds, stack e add-on), feita na aba Controle antes de criá-lo.
export async function GET() {
  try {
    const staff = await getAdminUser();
    if (!staff) return Response.json({ error: 'Acesso não autorizado.' }, { status: 401 });
    return Response.json(await loadNextSetup(getSupabase()));
  } catch (error) { return errorResponse(error, 'Erro ao carregar a preparação.'); }
}

export async function PUT(request: Request) {
  try {
    const staff = await getAdminUser();
    if (!staff) return Response.json({ error: 'Acesso não autorizado.' }, { status: 401 });
    if (!staff.can.admin) return Response.json({ error: FORBIDDEN_MESSAGE }, { status: 403 });
    const body = await request.json() as { blindLevels?: unknown; startingStack?: unknown; addonChips?: unknown; reentryChips?: unknown; bonusChips?: unknown };
    const db = getSupabase();
    const current = await loadNextSetup(db);
    const count = (value: unknown, fallback: number | null) => { if (value === undefined) return fallback; const n = Math.round(Number(value)); return n > 0 && n <= 100_000_000 ? n : null; };
    const next = {
      blindLevels: body.blindLevels === undefined ? current.blindLevels : sanitizeStructure(body.blindLevels),
      startingStack: count(body.startingStack, current.startingStack),
      addonChips: count(body.addonChips, current.addonChips),
      reentryChips: count(body.reentryChips, current.reentryChips),
      bonusChips: count(body.bonusChips, current.bonusChips),
    };
    if (body.blindLevels !== undefined && !next.blindLevels.some((l) => l.kind === 'level')) return Response.json({ error: 'A estrutura precisa ter pelo menos um nível.' }, { status: 400 });
    const saved = await db.from('club_settings').upsert({ key: 'next_tournament', value: next, updated_at: Date.now(), updated_by: staff.email }, { onConflict: 'key' });
    if (saved.error) throw saved.error;
    await logAction(db, { actor: staff, action: 'saveNextSetup', summary: `Preparou o próximo torneio: ${next.blindLevels.filter((l) => l.kind === 'level').length} níveis, stack ${next.startingStack?.toLocaleString('pt-BR') ?? '—'}, add-on ${next.addonChips?.toLocaleString('pt-BR') ?? '—'}` });
    return Response.json(next);
  } catch (error) { return errorResponse(error, 'Erro ao salvar a preparação.'); }
}
