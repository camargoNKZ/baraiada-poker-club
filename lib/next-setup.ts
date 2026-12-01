import { type BlindLevel, levelsOf, sanitizeStructure } from '@/lib/blinds';
import { getSupabase } from '@/lib/supabase-server';
import { defaultTournament } from '@/lib/tournament';

type Db = ReturnType<typeof getSupabase>;
export type NextSetup = { blindLevels: BlindLevel[]; startingStack: number | null; addonChips: number | null; reentryChips: number | null; bonusChips: number | null };

// Preparação do próximo torneio. Sem nada salvo, parte do último torneio (ou do padrão).
export async function loadNextSetup(db: Db): Promise<NextSetup> {
  const [saved, last] = await Promise.all([
    db.from('club_settings').select('value').eq('key', 'next_tournament').maybeSingle(),
    db.from('tournaments').select('blind_levels, small_blind, big_blind, ante, level_minutes, starting_stack, addon_chips, reentry_chips, bonus_chips').eq('external', false).order('id', { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (saved.error) throw saved.error;
  if (last.error) throw last.error;
  const value = (saved.data?.value ?? {}) as Partial<NextSetup>;
  const lastLevels = last.data ? levelsOf({ blindLevels: Array.isArray(last.data.blind_levels) ? last.data.blind_levels : [], smallBlind: last.data.small_blind, bigBlind: last.data.big_blind, ante: last.data.ante, levelMinutes: last.data.level_minutes }) : defaultTournament.blindLevels;
  const savedLevels = sanitizeStructure(value.blindLevels);
  return {
    blindLevels: savedLevels.some((l) => l.kind === 'level') ? savedLevels : lastLevels,
    startingStack: value.startingStack ?? (last.data?.starting_stack as number | null) ?? null,
    addonChips: value.addonChips ?? (last.data?.addon_chips as number | null) ?? null,
    reentryChips: value.reentryChips ?? (last.data?.reentry_chips as number | null) ?? null,
    bonusChips: value.bonusChips ?? (last.data?.bonus_chips as number | null) ?? null,
  };
}
