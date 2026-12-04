import { errorResponse } from '@/lib/db-errors';
import { getPlayerProfile } from '@/lib/player-auth';
import { getSupabase } from '@/lib/supabase-server';
import { AUDIO_BUCKET, fileFrom, uploadFile } from '@/lib/uploads';

export const dynamic = 'force-dynamic';

// Envia o áudio de despedida antes de confirmar a eliminação; devolve o caminho para o pedido de eliminação.
export async function POST(request: Request) {
  try {
    const profile = await getPlayerProfile();
    if (!profile) return Response.json({ error: 'Acesso não autorizado.' }, { status: 401 });
    const audio = fileFrom(await request.formData(), 'audio');
    if (!audio) return Response.json({ error: 'Grave o áudio antes de enviar.' }, { status: 400 });
    const path = await uploadFile(getSupabase(), AUDIO_BUCKET, profile.id, audio, 'audio');
    return Response.json({ path });
  } catch (error) { return errorResponse(error, 'Erro ao enviar o áudio.'); }
}
