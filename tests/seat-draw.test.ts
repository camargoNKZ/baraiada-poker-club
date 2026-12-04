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
