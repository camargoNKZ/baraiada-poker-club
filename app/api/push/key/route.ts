import { errorResponse } from '@/lib/db-errors';
import { vapidKeys } from '@/lib/push';
import { getSupabase } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

// Chave pública das notificações (o aparelho precisa dela para se inscrever).
export async function GET() {
  try {
    return Response.json({ publicKey: (await vapidKeys(getSupabase())).publicKey });
  } catch (error) { return errorResponse(error, 'Erro ao preparar os avisos.'); }
}
