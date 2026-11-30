import { FORBIDDEN_MESSAGE, getAdminUser } from '@/lib/admin-auth';
import { logAction } from '@/lib/audit';
import { DEFAULT_CHIPS, sanitizeChips } from '@/lib/chips';
import { errorResponse } from '@/lib/db-errors';
import { getSupabase } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

async function readChips() {
  const { data, error } = await getSupabase().from('club_settings').select('value').eq('key', 'chips').maybeSingle();
  if (error) throw error;
  const chips = sanitizeChips(data?.value);
  return chips.length ? chips : DEFAULT_CHIPS;
}

// Fichas disponíveis no clube (qualquer pessoa da equipe vê; só administrador altera).
export async function GET() {
  try {
    const staff = await getAdminUser();
    if (!staff) return Response.json({ error: 'Acesso não autorizado.' }, { status: 401 });
    return Response.json({ chips: await readChips() });
  } catch (error) { return errorResponse(error, 'Erro ao carregar as fichas.'); }
}

export async function PUT(request: Request) {
  try {
    const staff = await getAdminUser();
    if (!staff) return Response.json({ error: 'Acesso não autorizado.' }, { status: 401 });
    if (!staff.can.admin) return Response.json({ error: FORBIDDEN_MESSAGE }, { status: 403 });
    const body = await request.json() as { chips?: unknown };
    const chips = sanitizeChips(body.chips);
    if (chips.length < 2) return Response.json({ error: 'Informe pelo menos 2 valores de ficha.' }, { status: 400 });
    const db = getSupabase();
    const saved = await db.from('club_settings').upsert({ key: 'chips', value: chips, updated_at: Date.now(), updated_by: staff.email }, { onConflict: 'key' });
    if (saved.error) throw saved.error;
    await logAction(db, { actor: staff, action: 'saveChips', summary: `Atualizou as fichas do clube: ${chips.map((c) => c.toLocaleString('pt-BR')).join(', ')}` });
    return Response.json({ chips });
  } catch (error) { return errorResponse(error, 'Erro ao salvar as fichas.'); }
}
