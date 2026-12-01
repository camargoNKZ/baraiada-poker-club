import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultPercentages, netPrizePool, payouts, percentagesTotal, playerAccounting, pointsForPosition, prizePool, rakeAmount, validPercentages, type FinancialTransaction, type Tournament } from '@/lib/tournament';

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const tx = (over: Partial<FinancialTransaction>): FinancialTransaction => ({ id: 1, playerId: 1, kind: 'entry', quantity: 1, unitAmount: 5000, totalAmount: 5000, paymentMethod: '', note: '', createdAt: 1, voidedAt: null, ...over } as FinancialTransaction);

test('prêmios sempre em múltiplos de R$ 5 e somando o total', () => {
  for (const total of [10000, 22500, 31500, 99500, 123000]) {
    for (const places of [1, 2, 3, 4, 5, 7]) {
      const values = payouts(total, { payoutPlaces: places, payoutPercentages: [] });
      assert.equal(values.length, places);
      assert.equal(sum(values), total, `total ${total}, ${places} lugares`);
      for (const v of values) assert.equal(v % 500, 0, `${v} não é múltiplo de R$ 5`);
    }
  }
});

test('total que não é múltiplo de R$ 5: a sobra fica com o 1º lugar', () => {
  const values = payouts(10200, { payoutPlaces: 3, payoutPercentages: [] });
  assert.equal(sum(values), 10200);
  assert.equal(values[0] % 500, 200);
  for (const v of values.slice(1)) assert.equal(v % 500, 0);
});

test('prêmios em ordem decrescente na divisão padrão', () => {
  const values = payouts(50000, { payoutPlaces: 4, payoutPercentages: [] });
  for (let i = 1; i < values.length; i += 1) assert.ok(values[i - 1] >= values[i]);
});

test('percentuais configurados são respeitados', () => {
  assert.deepEqual(payouts(100000, { payoutPlaces: 3, payoutPercentages: [50, 30, 20] }), [50000, 30000, 20000]);
});

test('divisão padrão soma 100% e é válida', () => {
  for (let places = 1; places <= 20; places += 1) {
    const p = defaultPercentages(places);
    assert.equal(percentagesTotal(p), 100);
    assert.ok(validPercentages(p));
  }
  assert.equal(validPercentages([60, 30]), false);
  assert.equal(validPercentages('x'), false);
});

test('rake: desligado não cobra, ligado arredonda para R$ 5', () => {
  assert.equal(rakeAmount(100000, { rakeEnabled: false, rakePercent: 10 }), 0);
  assert.equal(rakeAmount(100000, { rakeEnabled: true, rakePercent: 10 }), 10000);
  assert.equal(rakeAmount(23000, { rakeEnabled: true, rakePercent: 10 }) % 500, 0);
  assert.equal(rakeAmount(23000, { rakeEnabled: true, rakePercent: 10 }), 2500); // R$ 23 → R$ 25
  assert.equal(rakeAmount(0, { rakeEnabled: true, rakePercent: 10 }), 0);
  assert.equal(netPrizePool(100000, { rakeEnabled: true, rakePercent: 10 }), 90000);
  assert.ok(rakeAmount(1000, { rakeEnabled: true, rakePercent: 50 }) <= 1000);
});

test('arrecadado ignora estornos e pagamentos', () => {
  const t = { entryValue: 5000, reentryValue: 5000, addonValue: 3000 } as Tournament;
  const list = [tx({}), tx({ id: 2, kind: 'reentry' }), tx({ id: 3, kind: 'addon', totalAmount: 3000 }), tx({ id: 4, voidedAt: 9 }), tx({ id: 5, kind: 'payment', totalAmount: -13000 })];
  assert.equal(prizePool(t, [], list), 13000);
});

test('saldo do jogador: cobrado − pago, sem estornos', () => {
  const list = [tx({}), tx({ id: 2, kind: 'reentry' }), tx({ id: 3, voidedAt: 5 }), tx({ id: 4, kind: 'payment', totalAmount: -5000 }), tx({ id: 5, playerId: 2 })];
  assert.deepEqual(playerAccounting(1, list), { charged: 10000, paid: 5000, balance: 5000 });
});

test('pontos do ranking por posição', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(pointsForPosition), [10, 7, 5, 3, 1, 0]);
});

import { buyinBlockedReason, remainingBuyins } from '@/lib/tournament-type';

test('regras por tipo de torneio', () => {
  assert.ok(buyinBlockedReason('Freezeout', null, 'reentry', 1, 1, 0));
  assert.ok(buyinBlockedReason('Freezeout', null, 'entry', 2, 0, 0));
  assert.equal(buyinBlockedReason('Freezeout', null, 'entry', 1, 0, 0), null);
  assert.equal(buyinBlockedReason('Freezeout', null, 'addon', 1, 1, 0), null);
  assert.equal(buyinBlockedReason('Reentrada limitada', 3, 'reentry', 2, 1, 0), null);
  assert.ok(buyinBlockedReason('Reentrada limitada', 3, 'reentry', 2, 1, 1));
  assert.equal(remainingBuyins('Reentrada limitada', 3, 1, 1), 1);
  assert.equal(remainingBuyins('Reentrada ilimitada', null, 1, 9), null);
  assert.equal(buyinBlockedReason('Reentrada ilimitada', null, 'reentry', 2, 1, 30), null);
});

import { addonRecommendation, buildStack } from '@/lib/chips';
import { supportDiscountFor } from '@/lib/dealer-discount';

test('montar stack com as fichas do clube fecha o valor exato', () => {
  const chips = [100, 500, 1000, 5000, 25000, 100000];
  for (const stack of [10000, 20000, 25000, 30000, 50000, 100000, 12300]) {
    const r = buildStack(stack, chips);
    assert.equal(r.chips.reduce((s, c) => s + c.value * c.count, 0) + r.rest, stack);
    assert.equal(r.rest, 0);
    assert.ok(r.total <= 60, `${stack}: ${r.total} fichas`);
  }
  assert.equal(buildStack(10050, chips).rest, 50);
});

test('recomendação de add-on pela proporção de preço', () => {
  const r = addonRecommendation(5000, 3000, 20000, [100, 500, 1000, 5000])!;
  assert.equal(r.minPercent, 60);
  assert.equal(r.maxPercent, 90);
  assert.ok(r.recommendedPercent >= 60 && r.recommendedPercent <= 90);
  assert.equal(r.recommendedChips % 500, 0);
  assert.equal(addonRecommendation(0, 3000, 20000, [100]), null);
});

test('desconto da equipe: ilimitada isenta a entrada e 50% do add-on', () => {
  assert.equal(supportDiscountFor('entry', 'Reentrada ilimitada', 5000), 5000);
  assert.equal(supportDiscountFor('addon', 'Reentrada ilimitada', 3000), 1500);
  assert.equal(supportDiscountFor('reentry', 'Reentrada ilimitada', 5000), 0);
  assert.equal(supportDiscountFor('entry', 'Freezeout', 5000), 1000);
});

import { prizeTable } from '@/lib/tournament';

test('salvar o 4º: valor fixo sai do prêmio e os pagos dividem o resto', () => {
  const base = { payoutPlaces: 3, payoutPercentages: [50, 30, 20] };
  assert.deepEqual(prizeTable(100000, base), [50000, 30000, 20000]);
  const saved = prizeTable(100000, { ...base, bubbleSaves: [5000] });
  assert.equal(saved.length, 4);
  assert.equal(saved[3], 5000);
  assert.equal(saved.reduce((a, b) => a + b, 0), 100000);
  assert.deepEqual(saved.slice(0, 3), [47500, 28500, 19000]);
  const two = prizeTable(100000, { ...base, bubbleSaves: [5000, 5000] });
  assert.equal(two.length, 5);
  assert.equal(two.reduce((a, b) => a + b, 0), 100000);
});

test('incremento na premiação soma depois do rake', () => {
  assert.equal(netPrizePool(100000, { rakeEnabled: true, rakePercent: 10, prizeBonus: 30000 }), 120000);
  assert.equal(netPrizePool(100000, { rakeEnabled: false, rakePercent: 0, prizeBonus: 0 }), 100000);
});

test('bônus buy-in entra no prêmio como as outras compras', () => {
  const t = { entryValue: 2000, reentryValue: 2500, addonValue: 8000, bonusValue: 1500 } as Tournament;
  const list = [tx({ totalAmount: 2000 }), tx({ id: 2, kind: 'bonus', totalAmount: 1500 }), tx({ id: 3, kind: 'reentry', totalAmount: 2500 })];
  assert.equal(prizePool(t, [], list), 6000);
});

import { topSpender } from '@/lib/top-spender';

test('maior investimento: quem mais comprou; só liberado quando todos pagaram', () => {
  const list = [tx({ totalAmount: 5000 }), tx({ id: 2, kind: 'reentry', totalAmount: 5000 }), tx({ id: 3, playerId: 2, totalAmount: 5000 }), tx({ id: 4, kind: 'payment', totalAmount: -10000 })];
  const r = topSpender([{ id: 1 }, { id: 2 }], list)!;
  assert.deepEqual(r.ids, [1]); assert.equal(r.amount, 10000); assert.equal(r.allPaid, false);
  const paid = topSpender([{ id: 1 }, { id: 2 }], [...list, tx({ id: 5, playerId: 2, kind: 'payment', totalAmount: -5000 })])!;
  assert.equal(paid.allPaid, true);
  const tie = topSpender([{ id: 1 }, { id: 2 }], [tx({}), tx({ id: 2, playerId: 2 })])!;
  assert.deepEqual(tie.ids, [1, 2]);
});
