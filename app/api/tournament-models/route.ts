import { FORBIDDEN_MESSAGE, getAdminUser } from '@/lib/admin-auth';
import { logAction } from '@/lib/audit';
import { errorResponse } from '@/lib/db-errors';
import { getSupabase } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

async function requireAdmin() {
  const staff = await getAdminUser();
  if (!staff) return { error: Response.json({ error: 'Acesso não autorizado.' }, { status: 401 }) };
  if (!staff.can.admin) return { error: Response.json({ error: FORBIDDEN_MESSAGE }, { status: 403 }) };
  return { staff };
}

async function list() {
  const { data, error } = await getSupabase().from('tournament_models').select('id, name, config, created_at').order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((m) => ({ id: Number(m.id), name: m.name as string, config: m.config as Record<string, unknown>, createdAt: Number(m.created_at) }));
}

// Modelos de torneio salvos (configuração completa: valores, premiação, fichas e estrutura de blinds).
export async function GET() {
  try {
    const auth = await requireAdmin(); if (auth.error) return auth.error;
    return Response.json({ models: await list() });
  } catch (error) { return errorResponse(error, 'Erro ao carregar os modelos.'); }
}

// Salva o torneio em andamento como modelo.
export async function POST(request: Request) {
  try {
    const auth = await requireAdmin(); if (auth.error) return auth.error;
    const body = await request.json().catch(() => ({})) as { name?: string };
    const db = getSupabase();
    const t = await db.from('tournaments').select('*').eq('status', 'active').maybeSingle();
    if (t.error) throw t.error;
    if (!t.data) return Response.json({ error: 'Nenhum torneio em andamento.' }, { status: 400 });
    const r = t.data;
    const name = String(body.name ?? '').trim().slice(0, 80) || String(r.name);
    const config = {
      name: r.name, type: r.type, maxBuyins: r.max_buyins, entryValue: r.entry_value, reentryValue: r.reentry_value, addonValue: r.addon_value,
      bonusValue: r.bonus_value, timeChip: r.time_chip, topSpenderChips: r.top_spender_chips, payoutPercentages: r.payout_percentages,
      rakeEnabled: r.rake_enabled, rakePercent: r.rake_percent, pixKey: r.pix_key, prizeBonus: r.prize_bonus, prizeBonusNote: r.prize_bonus_note,
      startingStack: r.starting_stack, addonChips: r.addon_chips, reentryChips: r.reentry_chips, bonusChips: r.bonus_chips, levels: r.blind_levels,
    };
    const saved = await db.from('tournament_models').insert({ name, config }); if (saved.error) throw saved.error;
    await logAction(db, { actor: auth.staff!, tournamentId: Number(r.id), action: 'saveTournamentModel', summary: `Salvou o modelo de torneio "${name}"` });
    return Response.json({ models: await list() });
  } catch (error) { return errorResponse(error, 'Erro ao salvar o modelo.'); }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAdmin(); if (auth.error) return auth.error;
    const id = Number(new URL(request.url).searchParams.get('id'));
    const db = getSupabase();
    const removed = await db.from('tournament_models').delete().eq('id', id); if (removed.error) throw removed.error;
    await logAction(db, { actor: auth.staff!, tournamentId: null, action: 'deleteTournamentModel', summary: `Apagou um modelo de torneio` });
    return Response.json({ models: await list() });
  } catch (error) { return errorResponse(error, 'Erro ao apagar o modelo.'); }
}
