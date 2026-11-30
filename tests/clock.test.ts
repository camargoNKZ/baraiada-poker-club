import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type BlindLevel, clockAt, purchaseBlockedReason } from '@/lib/blinds';

const lvl = (id: string, minutes = 20): BlindLevel => ({ id, kind: 'level', smallBlind: 100, bigBlind: 200, ante: 0, durationMinutes: minutes });
const brk = (id: string, minutes = 10): BlindLevel => ({ id, kind: 'break', smallBlind: 0, bigBlind: 0, ante: 0, durationMinutes: minutes });
const structure = [lvl('1'), lvl('2'), brk('b1'), lvl('3'), brk('b2'), lvl('4')];
const START = 1_000_000;
const at = (minutes: number, levels = structure) => clockAt({ blindLevels: levels, currentLevel: 0, timerStartedAt: START, timerPausedSeconds: levels[0].durationMinutes * 60, smallBlind: 0, bigBlind: 0, ante: 0, levelMinutes: 20 }, START + minutes * 60_000);

test('o relógio avança sozinho de nível', () => {
  assert.equal(at(5).index, 0);
  assert.equal(at(25).index, 1);
  assert.equal(at(25).remaining, 15 * 60);
  assert.equal(at(45).level.kind, 'break');
  assert.equal(at(55).index, 3);
  assert.equal(at(55).levelNumber, 3); // intervalo não conta como nível
});

test('relógio pausado não anda', () => {
  const c = clockAt({ blindLevels: structure, currentLevel: 1, timerStartedAt: null, timerPausedSeconds: 300, smallBlind: 0, bigBlind: 0, ante: 0, levelMinutes: 20 }, START + 99 * 3600_000);
  assert.equal(c.index, 1); assert.equal(c.remaining, 300); assert.equal(c.running, false);
});

test('entrada e rebuy abertos até o fim do 1º intervalo', () => {
  for (const m of [0, 30, 45]) { assert.ok(at(m).entryOpen, `entrada aos ${m} min`); assert.ok(at(m).rebuyOpen, `rebuy aos ${m} min`); }
  assert.equal(at(51).entryOpen, false);
  assert.equal(at(51).rebuyOpen, false);
});

test('add-on só durante o 1º intervalo', () => {
  assert.equal(at(30).addonOpen, false);
  assert.equal(at(45).addonOpen, true);
  assert.equal(at(51).addonOpen, false);
  assert.equal(at(75).addonOpen, false); // 2º intervalo não reabre
});

test('mensagens de bloqueio de compra', () => {
  assert.equal(purchaseBlockedReason(at(30), 'reentry'), null);
  assert.ok(purchaseBlockedReason(at(30), 'addon'));
  assert.ok(purchaseBlockedReason(at(51), 'entry'));
  assert.ok(purchaseBlockedReason(at(51), 'reentry'));
  assert.equal(purchaseBlockedReason(at(45), 'addon'), null);
});

test('estrutura sem intervalo não trava compras', () => {
  const noBreak = [lvl('1'), lvl('2')];
  const c = at(30, noBreak);
  assert.ok(c.entryOpen && c.rebuyOpen && c.addonOpen);
});

test('tempo até o intervalo', () => {
  assert.equal(at(10).secondsToBreak, 30 * 60);
  assert.equal(at(45).secondsToBreak, null);
});

import { PRESETS, suggestStructure } from '@/lib/blind-suggest';

test('sugestão por duração cabe no tempo e sobe sempre', () => {
  for (const { hours } of PRESETS) {
    for (const players of [6, 12, 30]) {
      const s = suggestStructure({ hours, players, stack: 20000 });
      const planned: typeof s.levels = [];
      let count = 0;
      for (const l of s.levels) { if (l.kind === 'level') count += 1; if (count > s.plannedLevels) break; planned.push(l); }
      const minutes = planned.reduce((sum, l) => sum + l.durationMinutes, 0);
      assert.ok(minutes <= hours * 60, `${hours}h/${players}: ${minutes} min`);
      assert.ok(minutes >= hours * 60 * 0.75, `${hours}h/${players}: só ${minutes} min`);
      const bigs = s.levels.filter((l) => l.kind === 'level').map((l) => l.bigBlind);
      for (let i = 1; i < bigs.length; i += 1) assert.ok(bigs[i] > bigs[i - 1]);
      assert.ok(s.levels.some((l) => l.kind === 'break'), 'tem intervalo');
      const first = s.levels.find((l) => l.kind === 'level')!;
      assert.equal(first.smallBlind * 2, first.bigBlind);
    }
  }
});

import { recommendedDepth } from '@/lib/blind-suggest';
import { buildStack } from '@/lib/chips';

test('stack inicial dentro da faixa recomendada e fichas somando o stack', () => {
  for (const hours of [2, 3, 4, 5, 6]) {
    for (const stack of [10000, 20000, 25000, 30000]) {
      const s = suggestStructure({ hours, players: 12, stack });
      const range = recommendedDepth(hours);
      if (stack >= s.recommendedStack) assert.ok(s.depthBB >= range.min * 0.8 && s.depthBB <= range.max * 1.35, `${hours}h ${stack}: ${s.depthBB} BB`);
      assert.equal(s.chips.reduce((sum, c) => sum + c.value * c.count, 0), stack, `${hours}h ${stack}`);
      assert.ok(s.chips.length >= 2 && s.chips.length <= 4);
    }
  }
  assert.deepEqual(buildStack(20000, [100, 500, 1000, 5000, 25000, 100000]).chips.map((c) => c.value), [100, 500, 1000, 5000]);
  // Com fichas de 25, o small blind pode começar em 25.
  assert.equal(suggestStructure({ hours: 5, players: 12, stack: 20000, chips: [25, 100, 500, 1000] }).levels[0].smallBlind % 25, 0);
  for (const hours of [2, 3, 4, 5, 6]) for (const l of suggestStructure({ hours, players: 20, stack: 20000 }).levels) if (l.kind === 'level') {
    assert.equal(l.smallBlind % 100, 0, `small ${l.smallBlind}`); assert.equal(l.bigBlind % 100, 0); assert.equal(l.ante % 100, 0);
  }
});

import { levelMessage } from '@/lib/push';

test('texto da notificação de nível e de intervalo', () => {
  const row = { blind_levels: structure, current_level: 0, timer_started_at: START, timer_paused_seconds: 20 * 60, small_blind: 0, big_blind: 0, ante: 0, level_minutes: 20 };
  const realNow = Date.now;
  try {
    Date.now = () => START + 25 * 60_000;
    assert.match(levelMessage(row).title, /Nível 2: 100\/200/);
    Date.now = () => START + 45 * 60_000;
    const brk = levelMessage(row);
    assert.match(brk.title, /Intervalo · 10 min/);
    assert.match(brk.body, /add-on/);
  } finally { Date.now = realNow; }
});

import { generateByRanges } from '@/lib/blinds';

test('estrutura por faixas de aumento', () => {
  const levels = generateByRanges({ startSmall: 500, ranges: [{ untilLevel: 10, increment: 500 }, { untilLevel: 20, increment: 5000 }], levelMinutes: 20, levelsPerBreak: 4, breakMinutes: 15, anteFromLevel: 4 });
  const play = levels.filter((l) => l.kind === 'level');
  assert.equal(play.length, 20);
  assert.equal(play[0].smallBlind, 500);
  assert.equal(play[9].smallBlind, 5000);   // nível 10: 500 + 9×500
  assert.equal(play[10].smallBlind, 10000); // nível 11: +5.000
  assert.equal(play[19].smallBlind, 55000); // nível 20
  assert.equal(play[19].bigBlind, 110000);
  assert.equal(play[2].ante, 0);
  assert.equal(play[3].ante, play[3].bigBlind);
  assert.equal(levels.filter((l) => l.kind === 'break').length, 4);
});
