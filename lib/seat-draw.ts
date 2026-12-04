// Sorteio de mesas: os fixados vão para a mesa 1; os demais são embaralhados e completam as mesas
// de forma equilibrada (diferença máxima de 1 jogador entre mesas).
export function drawSeats<T>(fixed: T[], others: T[], perTable: number, random: (max: number) => number): { item: T; table: number }[] {
  const total = fixed.length + others.length;
  if (!total) return [];
  const tables = Math.max(1, Math.ceil(total / Math.max(2, perTable)));
  const base = Math.floor(total / tables), extra = total % tables;
  const capacity = Array.from({ length: tables }, (_, i) => base + (i < extra ? 1 : 0));
  // A mesa 1 nunca fica menor que o número de fixados.
  if (capacity[0] < fixed.length) { let need = fixed.length - capacity[0]; capacity[0] = fixed.length; for (let i = tables - 1; need > 0 && i > 0; i--) if (capacity[i] > 0) { capacity[i]--; need--; } }
  const pool = [...others];
  for (let i = pool.length - 1; i > 0; i--) { const j = random(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const result = fixed.map((item) => ({ item, table: 1 }));
  let table = 0; const used = capacity.map((_, i) => (i === 0 ? fixed.length : 0));
  for (const item of pool) { while (used[table] >= capacity[table]) table++; used[table]++; result.push({ item, table: table + 1 }); }
  return result;
}
