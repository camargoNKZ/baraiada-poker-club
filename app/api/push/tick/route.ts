import { cronSecret, notifyLevelChange } from '@/lib/push';
import { getSupabase } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';
// Pode esperar até ~11 s pela troca de nível para avisar no segundo exato.
export const maxDuration = 30;

// Chamado pelo agendador do banco (pg_cron) a cada 10 segundos enquanto o relógio está rodando.
export async function POST(request: Request) {
  try {
    const db = getSupabase();
    const secret = await cronSecret(db);
    if (!secret || request.headers.get('x-cron-secret') !== secret) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
    return Response.json(await notifyLevelChange(db));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Erro ao notificar.' }, { status: 500 });
  }
}
