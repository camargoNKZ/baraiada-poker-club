// Fichas do clube: montar um stack com as fichas disponíveis e recomendar o add-on.
export const DEFAULT_CHIPS = [100, 500, 1000, 5000, 25000, 100000];

export function sanitizeChips(input: unknown) {
  const values = Array.isArray(input) ? input.map((v) => Math.round(Number(v))).filter((v) => v > 0 && v <= 10_000_000) : [];
  return Array.from(new Set(values)).sort((a, b) => a - b).slice(0, 12);
}

export type ChipCount = { value: number; count: number };

// Monta o stack com as fichas disponíveis: poucas fichas pequenas (troco dos blinds), a maior parte nas médias.
// Usa até 5 cores, só as que fazem sentido para o tamanho do stack. Se o stack não fecha com a menor ficha,
// devolve a sobra em `rest`.
export function buildStack(stack: number, chips: number[]) {
  const all = sanitizeChips(chips);
  const target = Math.max(0, Math.round(stack));
  if (!all.length || !target) return { chips: [] as ChipCount[], rest: target, total: 0 };
  const usable = all.filter((v) => v <= target / 4);
  const values = (usable.length ? usable : [all[0]]).slice(0, 5);
  const counts = values.map(() => 0);
  let rest = target;
  // Menores: umas 10 da menor (até 10% do stack) e 8 da segunda (até 25%).
  counts[0] = Math.min(10, Math.floor((target * 0.1) / values[0]));
  rest -= counts[0] * values[0];
  if (values.length > 1) { counts[1] = Math.min(8, Math.floor((target * 0.25) / values[1])); rest -= counts[1] * values[1]; }
  // Maiores: a maior leva até 60% do que sobra; as do meio completam.
  for (let i = values.length - 1; i >= 2; i -= 1) {
    const share = i === values.length - 1 && values.length > 3 ? 0.6 : 1;
    const n = Math.floor((rest * share) / values[i]);
    counts[i] += n; rest -= n * values[i];
  }
  for (let i = Math.min(values.length - 1, 1); i >= 0; i -= 1) { const n = Math.floor(rest / values[i]); counts[i] += n; rest -= n * values[i]; }
  const result = values.map((value, i) => ({ value, count: counts[i] })).filter((c) => c.count > 0);
  return { chips: result, rest, total: result.reduce((sum, c) => sum + c.count, 0) };
}

const NICE_PERCENTS = [25, 30, 40, 50, 60, 75, 100, 125, 150, 200];

// Add-on: a proporção "justa" é a mesma relação de preço (add-on ÷ buy-in), ou seja, o mesmo valor por ficha.
// É comum dar um bônus de até 50% no add-on para incentivar a compra. Recomenda o valor redondo dentro dessa faixa.
export function addonRecommendation(entryValue: number, addonValue: number, stack: number, chips: number[]) {
  if (!(entryValue > 0) || !(addonValue > 0) || !(stack > 0)) return null;
  const ratio = addonValue / entryValue;
  const fair = Math.round(ratio * 100);
  const max = Math.round(Math.min(ratio * 1.5, 3) * 100);
  const middle = Math.round(ratio * 1.25 * 100);
  const inside = NICE_PERCENTS.filter((p) => p >= fair && p <= max);
  const recommended = inside.length ? inside.reduce((best, p) => Math.abs(p - middle) < Math.abs(best - middle) ? p : best, inside[0]) : Math.round(middle / 5) * 5;
  return { ratioPercent: fair, minPercent: fair, maxPercent: max, recommendedPercent: recommended, recommendedChips: roundChips((stack * recommended) / 100, chips) };
}

// Arredonda fichas para um valor que feche com as fichas disponíveis (múltiplo da 2ª menor ficha, se houver).
export function roundChips(amount: number, chips: number[]) {
  const all = sanitizeChips(chips);
  const step = all[1] ?? all[0] ?? 100;
  return Math.max(step, Math.round(amount / step) * step);
}
