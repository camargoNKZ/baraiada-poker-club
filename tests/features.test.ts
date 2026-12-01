import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultTournament, type FinancialTransaction, type Tournament } from '@/lib/tournament';
import { levelsOf } from '@/lib/blinds';
import { topSpender, topSpenderState } from '@/lib/top-spender';
import { announcementText, resultText } from '@/lib/whatsapp';

let n = 0;
const tx = (playerId: number, kind: string, totalAmount: number, over: Partial<FinancialTransaction> = {}): FinancialTransaction => ({ id: ++n, playerId, kind, quantity: 1, unitAmount: Math.abs(totalAmount), totalAmount, paymentMethod: 'pix', note: '', createdAt: n, voidedAt: null, ...over });
const players = [{ id: 1 }, { id: 2 }, { id: 3 }];
const buys = [tx(1, 'entry', 1000), tx(1, 'bonus', 1500), tx(2, 'entry', 1000), tx(2, 'reentry', 1000), tx(2, 'addon', 5000), tx(3, 'entry', 1000)];
const pays = [tx(1, 'payment', -2500), tx(2, 'payment', -7000), tx(3, 'payment', -1000)];

test('top spender: maior gasto, só liberado quando todos pagaram', () => {
  assert.deepEqual(topSpender(players, buys), { allPaid: false, amount: 7000, ids: [2] });
  assert.equal(topSpender(players, [...buys, ...pays])?.allPaid, true);
  assert.deepEqual(topSpender(players, [tx(1, 'entry', 1000), tx(2, 'entry', 1000)])?.ids, [1, 2]);
});

test('top spender: anuncia só no intervalo, com todos pagos', () => {
  const brk = levelsOf(defaultTournament).findIndex((l) => l.kind === 'break');
  assert.ok(brk > 0, 'estrutura padrão tem intervalo');
  const base: Tournament = { ...defaultTournament, topSpenderChips: 10000, timerStartedAt: null } as Tournament;
  assert.equal(topSpenderState({ ...base, currentLevel: 0 }, players, [...buys, ...pays])?.ready, false);
  assert.equal(topSpenderState({ ...base, currentLevel: brk }, players, buys)?.ready, false);
  const s = topSpenderState({ ...base, currentLevel: brk }, players, [...buys, ...pays]);
  assert.equal(s?.ready, true); assert.deepEqual(s?.ids, [2]); assert.equal(s?.chips, 10000);
  assert.equal(topSpenderState({ ...base, topSpenderChips: 0 } as Tournament, players, buys), null);
});

test('WhatsApp: divulgação com time chip e resumo final completo', () => {
  const a = announcementText({ name: 'X', entryValue: 1000, reentryValue: 1000, addonValue: 5000, timeChip: 5000, startingStack: 30000 }, 'https://h');
  assert.match(a, /Time chip: \+5\.000 fichas/);
  const r = resultText({ name: 'X', finishedAt: null }, [{ position: 1, playerName: 'Ana', prize: 10000 }, { position: 2, playerName: 'Bia', prize: 5000 }], 'https://h',
    { raffle: [{ item: 'Camisa', winner: 'bob' }, { item: 'Boné', winner: 'cid' }], topSpender: { names: ['Bia'], chips: 10000 }, ranking: [{ playerName: 'Ana', points: 30 }], rankingYear: 2026, prizePool: 15000, players: 3 });
  for (const re of [/🥇 Ana — R\$\s?100,00/, /3 jogadores/, /Maior investimento: Bia \(\+10\.000 fichas\)/, /• Camisa: bob/, /• Boné: cid/, /\n📊 \*Ranking 2026\*/]) assert.match(r, re);
});
