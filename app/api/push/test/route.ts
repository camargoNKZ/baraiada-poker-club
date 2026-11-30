import { errorResponse } from '@/lib/db-errors';
import { sendTest } from '@/lib/push';
import { getSupabase } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

// "Testar aviso": manda uma notificação agora para o próprio aparelho.
export async function POST(request: Request) {
  try {
    const { endpoint } = await request.json() as { endpoint?: string };
    if (!endpoint) return Response.json({ error: 'Ative os avisos antes de testar.' }, { status: 400 });
    const ok = await sendTest(getSupabase(), String(endpoint));
    return ok ? Response.json({ ok: true }) : Response.json({ error: 'Não foi possível enviar. Desligue e ligue os avisos de novo.' }, { status: 400 });
  } catch (error) { return errorResponse(error, 'Erro ao enviar o teste.'); }
}
