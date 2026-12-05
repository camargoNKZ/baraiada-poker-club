import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawSeats } from '@/lib/seat-draw';

const rnd = (max: number) => Math.floor(Math.random() * max);
test('fixados na mesa 1 e mesas equilibradas', () => {
  for (const n of [2, 5, 9, 10, 17, 19, 27]) {
    const others = Array.from({ length: n }, (_, i) => `p${i}`);
    const seats = drawSeats(['master', 'pedro'], others, 9, rnd);
    assert.equal(seats.length, n + 2);
    assert.equal(seats.find((s) => s.item === 'master')?.table, 1);
    assert.equal(seats.find((s) => s.item === 'pedro')?.table, 1);
    const sizes = Object.values(seats.reduce<Record<number, number>>((acc, s) => ({ ...acc, [s.table]: (acc[s.table] ?? 0) + 1 }), {}));
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `n=${n} tamanhos ${sizes}`);
    assert.ok(Math.max(...sizes) <= 9);
  }
});
test('sem jogadores, sem mesas', () => assert.deepEqual(drawSeats([], [], 9, rnd), []));

test('fixados na mesa escolhida', () => {
  const others = Array.from({ length: 20 }, (_, i) => `p${i}`);
  for (const ft of [1, 2, 3]) {
    const seats = drawSeats(['master', 'pedro'], others, 9, rnd, ft);
    assert.equal(seats.find((s) => s.item === 'master')?.table, ft);
    assert.equal(seats.find((s) => s.item === 'pedro')?.table, ft);
    const sizes = [1, 2, 3].map((t) => seats.filter((s) => s.table === t).length);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `mesa ${ft}: ${sizes}`);
  }
  assert.equal(drawSeats(['m'], ['a', 'b'], 9, rnd, 5)[0].table, 1, 'mesa inexistente cai na última');
});

test('quem está em "fora da MC" fica junto e fora da mesa dos fixados', () => {
  const others = Array.from({ length: 19 }, (_, i) => `p${i}`);
  for (let run = 0; run < 200; run++) {
    const ft = 1 + (run % 3);
    const seats = drawSeats(['master', 'pedro'], others, 9, rnd, ft, ['p0', 'p1']);
    for (const name of ['p0', 'p1']) assert.notEqual(seats.find((s) => s.item === name)?.table, ft);
    assert.equal(seats.find((s) => s.item === 'p0')?.table, seats.find((s) => s.item === 'p1')?.table, 'fora da MC ficam juntos');
    assert.equal(seats.find((s) => s.item === 'master')?.table, ft);
    const sizes = [1, 2, 3].map((t) => seats.filter((s) => s.table === t).length);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1);
  }
});
