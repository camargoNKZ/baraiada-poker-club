// Tipos de torneio e suas regras de compra.
// - Freezeout: uma única entrada (sem reentrada e sem entrada dupla). Add-on continua permitido.
// - Reentrada limitada: limite total de entradas + reentradas por jogador (a dupla conta 2).
// - Reentrada ilimitada: sem limite (até o fim do 1º intervalo, como sempre).
// As mesmas regras são conferidas no banco (record_purchase), então ninguém passa do limite.
export const TOURNAMENT_TYPES = ['Freezeout', 'Reentrada limitada', 'Reentrada ilimitada'] as const;
export type TournamentType = (typeof TOURNAMENT_TYPES)[number];
export const DEFAULT_TYPE: TournamentType = 'Reentrada ilimitada';
export const DEFAULT_MAX_BUYINS = 3;

export function normalizeType(value: unknown): TournamentType {
  return TOURNAMENT_TYPES.includes(value as TournamentType) ? value as TournamentType : DEFAULT_TYPE;
}

export function normalizeMaxBuyins(type: TournamentType, value: unknown) {
  if (type !== 'Reentrada limitada') return null;
  return Math.max(2, Math.min(20, Math.round(Number(value)) || DEFAULT_MAX_BUYINS));
}

// Quantas entradas + reentradas o jogador ainda pode fazer (null = sem limite).
export function remainingBuyins(type: string, maxBuyins: number | null | undefined, entries: number, reentries: number) {
  if (type === 'Freezeout') return Math.max(0, 1 - entries - reentries);
  if (type === 'Reentrada limitada' && maxBuyins) return Math.max(0, maxBuyins - entries - reentries);
  return null;
}

export function allowsReentry(type: string) { return type !== 'Freezeout'; }

// Mensagem de bloqueio para uma compra (null = permitida).
export function buyinBlockedReason(type: string, maxBuyins: number | null | undefined, kind: string, quantity: number, entries: number, reentries: number) {
  if (kind !== 'entry' && kind !== 'reentry') return null;
  const qty = Math.max(1, quantity || 1);
  if (type === 'Freezeout' && (kind === 'reentry' || entries + qty > 1)) return 'No Freezeout cada jogador tem uma única entrada (sem reentrada).';
  const left = remainingBuyins(type, maxBuyins, entries, reentries);
  if (left !== null && qty > left) return left === 0 ? `Você já usou as ${maxBuyins} entradas + reentradas permitidas neste torneio.` : `Neste torneio restam ${left} ${left === 1 ? 'compra' : 'compras'} (limite de ${maxBuyins} entradas + reentradas).`;
  return null;
}

export function typeDescription(type: string, maxBuyins?: number | null) {
  if (type === 'Freezeout') return 'Entrada única, sem reentrada';
  if (type === 'Reentrada limitada') return `Até ${maxBuyins ?? DEFAULT_MAX_BUYINS} entradas + reentradas por jogador`;
  return 'Reentradas sem limite até o fim do 1º intervalo';
}
