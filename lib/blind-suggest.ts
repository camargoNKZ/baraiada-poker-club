import type { BlindLevel } from '@/lib/blinds';
import { buildStack, DEFAULT_CHIPS, sanitizeChips } from '@/lib/chips';

// Sugestão de estrutura pela duração desejada, seguindo as práticas usuais de torneios (WSOP/WPT e guias de home game):
// - stack inicial em big blinds conforme a duração: turbo ~50, padrão ~100, deep ~125, main ~150;
// - níveis de 12 a 30 minutos, mais longos quanto maior o torneio;
// - intervalo a cada ~90 minutos de jogo;
// - aumento constante (geométrico) até o big blind final valer ~2,5% das fichas em jogo
//   (no heads-up, cada um fica com ~20 big blinds e o torneio se resolve);
// - big blind ante a partir do 4º nível;
// - 3 níveis extras no fim, caso o torneio passe do previsto.
export type SuggestInput = { hours: number; players: number; stack: number; rebuyFactor?: number; chips?: number[] };
export type Suggestion = {
  levels: BlindLevel[];
  levelMinutes: number; levelsPerBreak: number; breakMinutes: number;
  plannedLevels: number; startBlinds: string; endBlinds: string; increasePercent: number; totalChips: number;
  depthBB: number; depth: DepthRange; recommendedStack: number; chips: { value: number; count: number }[]; addon: { min: number; max: number };
};

export type DepthRange = { label: string; target: number; min: number; max: number };

// Profundidade recomendada do stack inicial (em big blinds) para cada duração.
export function recommendedDepth(hours: number): DepthRange {
  if (hours <= 2.5) return { label: 'turbo', target: 50, min: 40, max: 60 };
  if (hours <= 3.5) return { label: 'padrão', target: 100, min: 75, max: 100 };
  if (hours <= 4.5) return { label: 'deep', target: 125, min: 100, max: 150 };
  return { label: 'main event', target: 150, min: 150, max: 200 };
}

// Fichas do clube (configuráveis em Configuração → Fichas). O small blind mínimo é a menor ficha e o
// big blind é sempre múltiplo de 2× a menor ficha, para todo blind fechar com as fichas existentes.
const NICE_STEPS = [1, 1.2, 1.5, 1.6, 2, 2.4, 2.5, 3, 4, 5, 6, 8];
function bigLadder(chips: number[]) {
  const unit = 2 * (chips[0] ?? 100);
  const ladder: number[] = [];
  for (let scale = 1; scale <= 1e9; scale *= 10) for (const step of NICE_STEPS) { const v = Math.round(step * scale); if (v >= unit && v % unit === 0 && !ladder.includes(v)) ladder.push(v); }
  return ladder.sort((a, b) => a - b);
}
// Próximo big blind da escada: o mais próximo do alvo, sempre maior que o anterior.
function nextBig(target: number, previous: number, ladder: number[]) {
  const options = ladder.filter((v) => v > previous);
  if (!options.length) return previous * 2;
  return options.reduce((best, v) => Math.abs(v - target) < Math.abs(best - target) ? v : best, options[0]);
}

export const PRESETS = [
  { key: 'turbo', label: 'Turbo', hours: 2, detail: 'Níveis curtos, decisão rápida' },
  { key: 'regular', label: 'Padrão', hours: 3, detail: 'O mais comum em home games' },
  { key: 'deep', label: 'Deep', hours: 4, detail: 'Mais tempo de jogo por nível' },
  { key: 'main', label: 'Main Event', hours: 5, detail: 'Estrutura longa, mais técnica' },
] as const;

const ANTE_FROM_LEVEL = 4;
const EXTRA_LEVELS = 3;

export function suggestStructure(input: SuggestInput): Suggestion {
  const hours = Math.max(1, Math.min(12, Number(input.hours) || 3));
  const players = Math.max(2, Math.min(500, Math.round(Number(input.players)) || 10));
  const chips = sanitizeChips(input.chips?.length ? input.chips : DEFAULT_CHIPS);
  const ladder = bigLadder(chips);
  const START_BIGS = ladder.slice(0, 14);
  const stack = Math.max(chips[0] * 10, Math.round((Number(input.stack) || 20000) / chips[0]) * chips[0]);
  const rebuyFactor = Math.max(1, Number(input.rebuyFactor) || 1.5);
  const totalMinutes = hours * 60;

  // Duração do nível usual para cada tamanho de torneio.
  const levelMinutes = hours <= 2 ? 12 : hours <= 3 ? 15 : hours <= 5 ? 20 : hours <= 6 ? 25 : 30;
  const levelsPerBreak = Math.max(3, Math.min(6, Math.round(90 / levelMinutes)));
  const breakMinutes = hours <= 3 ? 10 : 15;

  // Quantos níveis cabem no tempo, descontando os intervalos.
  let plannedLevels = 1;
  while (true) {
    const next = plannedLevels + 1;
    const breaks = Math.floor((next - 1) / levelsPerBreak);
    if (next * levelMinutes + breaks * breakMinutes > totalMinutes) break;
    plannedLevels = next;
  }
  plannedLevels = Math.max(4, plannedLevels);

  const depth = recommendedDepth(hours);
  // Big blind inicial da escada de valores de mesa, dentro da faixa recomendada.
  const fits = START_BIGS.filter((v) => stack / v >= depth.min && stack / v <= depth.max);
  const pool = fits.length ? fits : START_BIGS;
  const startBig = pool.reduce((best, v) => Math.abs(stack / v - depth.target) < Math.abs(stack / best - depth.target) ? v : best, pool[0]);
  const totalChips = Math.round(players * stack * rebuyFactor);
  const endBig = Math.max(startBig * 4, totalChips / 40);
  const factor = Math.pow(endBig / startBig, 1 / Math.max(1, plannedLevels - 1));

  const levels: BlindLevel[] = [];
  let big = startBig;
  let breakCount = 0;
  const total = plannedLevels + EXTRA_LEVELS;
  for (let n = 1; n <= total; n += 1) {
    if (n > 1) big = nextBig(big * factor, big, ladder);
    const small = Math.round(big / 2);
    levels.push({ id: `nivel-${n}`, kind: 'level', smallBlind: small, bigBlind: big, ante: n >= ANTE_FROM_LEVEL ? big : 0, durationMinutes: levelMinutes });
    if (n % levelsPerBreak === 0 && n < total) {
      breakCount += 1;
      levels.push({ id: `intervalo-${breakCount}`, kind: 'break', smallBlind: 0, bigBlind: 0, ante: 0, durationMinutes: breakMinutes });
    }
  }
  const playLevels = levels.filter((l) => l.kind === 'level');
  const end = playLevels[plannedLevels - 1];
  return {
    levels, levelMinutes, levelsPerBreak, breakMinutes, plannedLevels,
    startBlinds: `${playLevels[0].smallBlind}/${playLevels[0].bigBlind}`, endBlinds: `${end.smallBlind}/${end.bigBlind}`,
    increasePercent: Math.round((factor - 1) * 100), totalChips,
    depthBB: Math.round(stack / startBig), depth,
    // Com o menor big blind possível (2× a menor ficha), o stack ideal é a profundidade × esse big blind.
    recommendedStack: Math.ceil((depth.target * ladder[0]) / 5000) * 5000, chips: buildStack(stack, chips).chips,
    addon: { min: Math.round(stack / 2), max: stack },
  };
}
