import { type BlindLevel, defaultGeneratorOptions, generateStructure } from '@/lib/blinds';
import type { Permissions } from '@/lib/admin-auth';

export type Tournament = {
  id: number; name: string; type: string; maxBuyins: number | null; startingStack: number | null; addonChips: number | null; entryValue: number; reentryValue: number;
  addonValue: number; payoutPlaces: number; levelMinutes: number; smallBlind: number;
  bigBlind: number; ante: number; timerStartedAt: number | null; timerPausedSeconds: number; updatedAt: number;
  blindLevels: BlindLevel[]; alertAudioPath: string;
  payoutPercentages: number[]; // % do prêmio por posição; vazio = divisão padrão
  rakeEnabled: boolean; rakePercent: number; // rake descontado do total antes da premiação
  pixKey: string; // chave Pix que recebe os pagamentos do torneio
  bubbleSaves?: number[];
  prizeBonus?: number; prizeBonusNote?: string;
  reentryChips?: number | null; bonusValue?: number; bonusChips?: number | null; timeChip?: number | null; topSpenderChips?: number | null; topSpenderPlayerIds?: number[]; topSpenderDeliveredAt?: number | null; // stack da reentrada; bônus buy-in (valor e fichas)
  startsAt?: number | null; raffleWinner?: string; raffleAt?: number | null; raffleItem?: string; pauseRequest?: { by: string; reason: string; at: number } | null; seatDrawAt?: number | null; lastEliminationAudio?: string | null; raffleResults?: { item: string; winner: string; playerId: number; at: number }[]; // data/hora do evento; sorteio do bônus // incremento na premiação (ex.: fundo anual), somado depois do rake // valores fixos dos colocados "salvos" além da premiação (4º, 5º...), em centavos
  status: 'active' | 'finished'; finishedAt: number | null; currentLevel: number;
  lastEliminationName: string; lastEliminationAt: number | null; lastEliminationMessage: string;
};

export const RANKING_POINTS = [10, 7, 5, 3, 1];

export function pointsForPosition(position: number) {
  return RANKING_POINTS[position - 1] ?? 0;
}

export type Player = {
  id: number; name: string; nickname: string; phone: string; email: string; document: string; notes: string; status: string; entries: number; reentries: number;
  addons: number; chips: number; tableNo: string; eliminatedAt: number | null; createdAt: number; selfEliminated: boolean; farewellMessage: string;
  bonusBuys?: number; drawOrder?: number | null; // ordem no sorteio de mesas (posição na mesa)
};

export type FinancialTransaction = {
  chipsDeliveredAt?: number | null;
  timeChip?: number; // fichas de time chip ganhas nesta entrada
  id: number; playerId: number; kind: string; quantity: number; unitAmount: number;
  totalAmount: number; paymentMethod: string; note: string; createdAt: number; voidedAt: number | null;
};

// Configuração sugerida para o próximo torneio (formulário "Começar novo torneio").
export type TournamentTemplate = { name: string; type: string; maxBuyins: number | null; startingStack: number | null; addonChips: number | null; entryValue: number; reentryValue: number; addonValue: number; payoutPercentages: number[]; rakeEnabled: boolean; rakePercent: number; pixKey: string; blindLevels: BlindLevel[] };

export type TournamentState = { tournament: Tournament | null; players: Player[]; transactions: FinancialTransaction[]; serverNow: number; needsNewTournament: boolean; permissions: Permissions | null; isMaster?: boolean; template?: TournamentTemplate | null ; bubble?: import('@/lib/bubble').BubbleProposal | null };

export const defaultTournament: Tournament = {
  id: 1, name: 'Main Event — Clube Paulista', type: 'Reentrada ilimitada', maxBuyins: null, startingStack: null, addonChips: null,
  entryValue: 50000, reentryValue: 50000, addonValue: 30000, payoutPlaces: 5,
  levelMinutes: 20, smallBlind: 1000, bigBlind: 2000, ante: 2000,
  timerStartedAt: null, timerPausedSeconds: 20 * 60, updatedAt: Date.now(),
  status: 'active', finishedAt: null, currentLevel: 0,
  lastEliminationName: '', lastEliminationAt: null, lastEliminationMessage: '',
  payoutPercentages: [], rakeEnabled: false, rakePercent: 0, pixKey: '', blindLevels: generateStructure(defaultGeneratorOptions), alertAudioPath: 'blind-alert-4bb4b357-141c-4962-8eff-15ad9a484c4a.ogg',
};

export function prizePool(tournament: Tournament, players: Player[], transactions?: FinancialTransaction[]) {
  if (transactions) return transactions.filter((item) => !item.voidedAt && ['entry', 'reentry', 'addon', 'bonus'].includes(item.kind)).reduce((sum, item) => sum + item.totalAmount, 0);
  return players.reduce((total, player) => total + player.entries * tournament.entryValue + player.reentries * tournament.reentryValue + player.addons * tournament.addonValue + (player.bonusBuys ?? 0) * (tournament.bonusValue ?? 0), 0);
}

// Rake: percentual do total arrecadado, arredondado para o múltiplo de R$ 5 mais próximo.
export function rakeAmount(gross: number, tournament: Pick<Tournament, 'rakeEnabled' | 'rakePercent'>) {
  if (!tournament.rakeEnabled || !(Number(tournament.rakePercent) > 0)) return 0;
  const raw = (Math.max(0, gross) * Number(tournament.rakePercent)) / 100;
  return Math.min(Math.max(0, gross), Math.round(raw / PRIZE_STEP_CENTS) * PRIZE_STEP_CENTS);
}

// Premiação a dividir: total arrecadado menos o rake (se ligado), mais o incremento (que não paga rake).
export function netPrizePool(gross: number, tournament: Pick<Tournament, 'rakeEnabled' | 'rakePercent'> & { prizeBonus?: number }) {
  return Math.max(0, gross) - rakeAmount(gross, tournament) + Math.max(0, Math.round(Number(tournament.prizeBonus) || 0));
}

export function playerAccounting(playerId: number, transactions: FinancialTransaction[]) {
  const current = transactions.filter((item) => item.playerId === playerId && !item.voidedAt);
  const charged = current.filter((item) => item.totalAmount > 0).reduce((sum, item) => sum + item.totalAmount, 0);
  const paid = Math.abs(current.filter((item) => item.kind === 'payment').reduce((sum, item) => sum + item.totalAmount, 0));
  return { charged, paid, balance: charged - paid };
}

// Prêmios sempre em reais inteiros terminados em 0 ou 5: distribuímos blocos de R$ 5.
export const PRIZE_STEP_CENTS = 500;

// Reparte o total em blocos de R$ 5 proporcionalmente aos pesos (método do maior resto).
// Os blocos que sobram vão para as maiores frações; no empate, para a melhor posição.
// Se o total não for múltiplo de R$ 5, a diferença (menos de R$ 5) fica com o 1º lugar.
function distribute(total: number, weights: number[]) {
  const sumWeights = weights.reduce((sum, value) => sum + value, 0) || 1;
  const blocks = Math.floor(Math.max(0, total) / PRIZE_STEP_CENTS);
  const exact = weights.map((weight) => (blocks * weight) / sumWeights);
  const base = exact.map((value) => Math.floor(value + 1e-9));
  let remaining = blocks - base.reduce((sum, value) => sum + value, 0);
  const order = exact.map((value, index) => ({ index, fraction: value - Math.floor(value + 1e-9) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const { index } of order) { if (remaining <= 0) break; base[index] += 1; remaining -= 1; }
  const values = base.map((count) => count * PRIZE_STEP_CENTS);
  values[0] += Math.max(0, total) - values.reduce((sum, value) => sum + value, 0);
  return values;
}

function defaultWeights(places: number) {
  const safePlaces = Math.max(1, Math.min(20, Math.floor(places) || 1));
  return Array.from({ length: safePlaces }, (_, index) => safePlaces - index);
}

// Divisão padrão: pesos decrescentes (3 lugares = 50% / 33,33% / 16,67%).
export function defaultPercentages(places: number) {
  const safePlaces = Math.max(1, Math.min(20, Math.floor(places) || 1));
  const weight = (safePlaces * (safePlaces + 1)) / 2;
  const values = Array.from({ length: safePlaces }, (_, index) => Math.round(((safePlaces - index) / weight) * 10000) / 100);
  values[0] = Math.round((values[0] + 100 - values.reduce((sum, value) => sum + value, 0)) * 100) / 100;
  return values;
}

export function percentagesTotal(percentages: number[]) {
  return Math.round(percentages.reduce((sum, value) => sum + (Number(value) || 0), 0) * 100) / 100;
}

// Percentuais válidos: de 1 a 20 posições, cada um entre 0 e 100, somando 100.
export function validPercentages(percentages: unknown): percentages is number[] {
  return Array.isArray(percentages) && percentages.length >= 1 && percentages.length <= 20
    && percentages.every((value) => typeof value === 'number' && value >= 0 && value <= 100)
    && Math.abs(percentagesTotal(percentages) - 100) < 0.01;
}

// Percentuais em uso no torneio (configurados pelo admin ou a divisão padrão).
export function payoutPercentagesOf(tournament: Pick<Tournament, 'payoutPlaces' | 'payoutPercentages'>) {
  return validPercentages(tournament.payoutPercentages) ? tournament.payoutPercentages : defaultPercentages(tournament.payoutPlaces);
}

// Valor de cada posição em centavos, sempre em múltiplos de R$ 5 (ver distribute).
export function payouts(total: number, tournament: Pick<Tournament, 'payoutPlaces' | 'payoutPercentages'>) {
  const weights = validPercentages(tournament.payoutPercentages) ? tournament.payoutPercentages : defaultWeights(tournament.payoutPlaces);
  return distribute(total, weights);
}

export function remainingSeconds(tournament: Tournament, now = Date.now()) {
  if (!tournament.timerStartedAt) return tournament.timerPausedSeconds;
  return Math.max(0, tournament.timerPausedSeconds - Math.floor((now - tournament.timerStartedAt) / 1000));
}

export function money(cents: number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
}

// Colocados "salvos" (costume do home game): cada um recebe um valor fixo, que sai do prêmio total.
// Os lugares originais dividem o restante pelos mesmos percentuais (cada um contribui na proporção do que ganharia).
export function bubbleSavesOf(tournament: { bubbleSaves?: unknown }) {
  return Array.isArray(tournament.bubbleSaves) ? tournament.bubbleSaves.map((v) => Math.max(0, Math.round(Number(v) || 0))).filter((v) => v > 0) : [];
}

// Valor de cada posição, incluindo os salvos no fim da lista.
export function prizeTable(total: number, tournament: Pick<Tournament, 'payoutPlaces' | 'payoutPercentages'> & { bubbleSaves?: unknown }) {
  const saves = bubbleSavesOf(tournament);
  const reserved = Math.min(Math.max(0, total), saves.reduce((sum, v) => sum + v, 0));
  return [...payouts(Math.max(0, total) - reserved, tournament), ...saves];
}
