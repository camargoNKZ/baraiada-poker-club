import { getSupabase } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

// O service worker confirma que a notificação chegou ao aparelho (diagnóstico).
export async function POST(request: Request) {
  try {
    const { endpoint } = await request.json() as { endpoint?: string };
    if (endpoint) await getSupabase().from('push_subscriptions').update({ last_received_at: Date.now() }).eq('endpoint', String(endpoint));
  } catch { /* só diagnóstico */ }
  return Response.json({ ok: true });
}
