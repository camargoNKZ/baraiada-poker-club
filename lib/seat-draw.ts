// Quantas mesas o sorteio vai usar para esse número de jogadores.
export function tableCount(total: number, perTable: number) {
  return total ? Math.max(1, Math.ceil(total / Math.max(2, perTable))) : 0;
}

// Sorteio de mesas: os fixados vão para a mesa escolhida (`fixedTable`, começando em 1); os demais são
// embaralhados e completam as mesas de forma equilibrada (diferença máxima de 1 jogador entre mesas).
// `avoid` nunca cai na mesa dos fixados e fica junto numa mesma mesa (se houver mais de uma mesa).
export function drawSeats<T>(fixed: T[], others: T[], perTable: number, random: (max: number) => number, fixedTable = 1, avoid: T[] = []): { item: T; table: number }[] {
  const avoidSet = new Set(avoid);
  const total = fixed.length + others.length;
  if (!total) return [];
  const tables = tableCount(total, perTable);
  const f = Math.min(tables, Math.max(1, Math.round(fixedTable))) - 1;
  const base = Math.floor(total / tables), extra = total % tables;
  const capacity = Array.from({ length: tables }, (_, i) => base + (i < extra ? 1 : 0));
  // A mesa dos fixados nunca fica menor que o número de fixados.
  if (capacity[f] < fixed.length) { let need = fixed.length - capacity[f]; capacity[f] = fixed.length; for (let i = tables - 1; need > 0 && i >= 0; i--) if (i !== f && capacity[i] > 0) { capacity[i]--; need--; } }
  const pool = [...others];
  for (let i = pool.length - 1; i > 0; i--) { const j = random(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const result = fixed.map((item) => ({ item, table: f + 1 }));
  const used = capacity.map((_, i) => (i === f ? fixed.length : 0));
  // Primeiro quem não pode na mesa dos fixados (só nas outras mesas); depois o resto, onde houver lugar.
  const restricted = tables > 1 ? pool.filter((item) => avoidSet.has(item)) : [];
  const free = pool.filter((item) => !restricted.includes(item));
  const place = (item: T, allowFixed: boolean) => {
    let table = capacity.findIndex((cap, i) => used[i] < cap && (allowFixed || i !== f));
    if (table < 0) table = capacity.findIndex((cap, i) => used[i] < cap); // sem lugar fora: não há como evitar
    used[table]++; result.push({ item, table: table + 1 });
  };
  // Restritos juntos numa mesma mesa (sorteada entre as outras); se não couberem, transbordam para a próxima.
  const otherTables = capacity.map((_, i) => i).filter((i) => i !== f);
  const target = otherTables.length ? otherTables[random(otherTables.length)] : -1;
  for (const item of restricted) {
    const order = [target, ...otherTables.filter((i) => i !== target)];
    const table = order.find((i) => i >= 0 && used[i] < capacity[i]);
    if (table === undefined) place(item, true); else { used[table]++; result.push({ item, table: table + 1 }); }
  }
  for (const item of free) place(item, true);
  return result;
}
