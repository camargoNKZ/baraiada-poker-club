import { errorResponse } from '@/lib/db-errors';
import { getSupabase } from '@/lib/supabase-server';
import { getSupabaseServerClient } from '@/lib/supabase-auth-server';

export const dynamic = 'force-dynamic';

type Body = { subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } }; context?: 'painel' | 'app' };

// O celular com o painel aberto se inscreve (e renova a cada poucos minutos) para receber os avisos de nível.
export async function POST(request: Request) {
  try {
    const body = await request.json() as Body;
    const endpoint = String(body.subscription?.endpoint ?? '');
    const p256dh = String(body.subscription?.keys?.p256dh ?? '');
    const auth = String(body.subscription?.keys?.auth ?? '');
    if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth || p256dh.length > 200 || auth.length > 100) return Response.json({ error: 'Inscrição inválida.' }, { status: 400 });
    const now = Date.now();
    const db = getSupabase();
    // Pessoa logada (se houver): recebe os avisos das próprias solicitações e pagamentos.
    const { data: { user } } = await (await getSupabaseServerClient()).auth.getUser();
    const existing = await db.from('push_subscriptions').select('painel_seen_at, user_id').eq('endpoint', endpoint).maybeSingle();
    // Só o painel aberto conta para os avisos de troca de nível.
    const painelSeen = body.context === 'app' ? Number(existing.data?.painel_seen_at ?? 0) : now;
    const saved = await db.from('push_subscriptions').upsert({ endpoint, p256dh, auth, user_agent: (request.headers.get('user-agent') ?? '').slice(0, 200), painel_seen_at: painelSeen, created_at: now, user_id: user?.id ?? existing.data?.user_id ?? null }, { onConflict: 'endpoint', ignoreDuplicates: false });
    if (saved.error) throw saved.error;
    return Response.json({ ok: true });
  } catch (error) { return errorResponse(error, 'Erro ao ativar os avisos.'); }
}

export async function DELETE(request: Request) {
  try {
    const body = await request.json() as { endpoint?: string };
    if (body.endpoint) await getSupabase().from('push_subscriptions').delete().eq('endpoint', String(body.endpoint));
    return Response.json({ ok: true });
  } catch (error) { return errorResponse(error, 'Erro ao desativar os avisos.'); }
}
