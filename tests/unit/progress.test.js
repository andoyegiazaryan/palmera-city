import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { GARAGE } from '../../src/data/cars.js';
import { city } from '../../src/data/city.js';
import { createProgressStore } from '../../src/progressStore.js';
import { mergeProgress, readProgress, VERSION } from '../../src/sim/progress.js';
import { createState } from '../../src/state.js';

const start = { newer: false, coins: 0, color: null, freeColorUsed: false, secrets: [false, false, false], firstFight: false };
const full = { v: VERSION, coins: 250, color: 3, freeColorUsed: true, secrets: [true, false, true], firstFight: true };

// A storage and a clock made of nothing. Several windows can share one storage.
function shelf(value = null) {
  const s = { value: JSON.stringify(value), writes: 0, tries: 0, broken: false, full: false };
  if (value === null) s.value = null;
  return s;
}
function open(s) {
  const state = createState(city);
  const timers = [];
  const store = createProgressStore(state, {
    read: () => { if (s.broken) return null; try { return s.value === null ? null : JSON.parse(s.value); } catch { return null; } },
    write: (v) => { s.tries++; if (s.broken || s.full) return false; s.writes++; s.value = JSON.stringify(v); return true; },
    later: (run, ms) => { const t = { run, ms, on: true }; timers.push(t); return t; },
    cancel: (t) => { t.on = false; },
  });
  store.restore();
  // Time passes: every timer that still waits runs.
  const later = () => { for (const t of timers.splice(0)) if (t.on) t.run(); };
  const saved = () => JSON.parse(s.value);
  return { state, store, timers, later, saved };
}

describe('reading a save', () => {
  test('a good save comes back as it was', () => {
    assert.deepEqual(readProgress(full), { newer: false, coins: 250, color: 3, freeColorUsed: true, secrets: [true, false, true], firstFight: true });
  });

  test('nothing, and things that are not a save, give the start', () => {
    for (const saved of [null, undefined, 0, 'x', true, [], [1, 2], {}]) assert.deepEqual(readProgress(saved), start, JSON.stringify(saved));
  });

  test('each value is checked alone', () => {
    const bad = {
      coins: [-1, 1.5, NaN, Infinity, 1e300, config.coins.most + 1, '250', null, {}, []],
      color: [-1, 1.5, NaN, 1e9, '3', true, {}],
      freeColorUsed: [1, 'true', {}, null],
      firstFight: [1, 'true', {}, null],
      secrets: ['111', 7, {}, null],
    };
    const good = readProgress(full);
    for (const [key, values] of Object.entries(bad)) {
      for (const value of [...values, undefined]) assert.deepEqual(readProgress({ ...full, [key]: value }), { ...good, [key]: start[key] }, `${key} ${String(value)}`);
    }
    assert.deepEqual(readProgress({ ...full, secrets: [1, true] }).secrets, [false, true, false]);
  });

  test('a later version is known as such', () => {
    assert.equal(readProgress({ v: VERSION + 1, coins: 9 }).newer, true);
    assert.equal(readProgress({ v: 'x' }).newer, false);
  });
});

describe('keeping it', () => {
  test('coins and the first fight come back at the next start', () => {
    const s = shelf();
    const game = open(s);
    game.state.coins = 42;
    game.state.fight.lost = 1;
    game.store.changed();
    game.later();
    assert.deepEqual(game.saved(), { v: VERSION, coins: 42, color: null, freeColorUsed: false, secrets: [false, false, false], firstFight: true });
    const next = open(s);
    assert.equal(next.state.coins, 42);
    assert.equal(next.state.fight.before, true);
  });

  test('many coins are one write, after about 2 seconds', () => {
    const s = shelf();
    const game = open(s);
    for (let i = 0; i < 50; i++) { game.state.coins++; game.store.changed(); }
    assert.equal(s.writes, 0);
    assert.deepEqual(game.timers.map((t) => t.ms), [config.coins.saveAfter * 1000]);
    game.later();
    assert.equal(s.writes, 1);
    assert.equal(game.saved().coins, 50);
    game.store.changed();
    assert.equal(game.timers.length, 0);                 // nothing new, nothing to write
  });

  test('written at once when the game goes away, and the timer is not needed any more', () => {
    const s = shelf();
    const game = open(s);
    game.state.coins = 7;
    game.store.changed();
    game.store.write();
    assert.equal(game.saved().coins, 7);
    game.later();
    assert.equal(s.writes, 1);
  });

  test('a start where nothing happens writes nothing', () => {
    const s = shelf();
    open(s).store.write();
    assert.equal(s.value, null);
    const kept = shelf(full);
    open(kept).store.write();
    assert.equal(kept.writes, 0);
  });

  test('what has its place already is not lost', () => {
    const s = shelf(full);
    const game = open(s);
    game.state.coins += 5;
    game.store.write();
    assert.deepEqual(game.saved(), { ...full, coins: 255 });
  });

  test('a broken save starts from nothing and is made good again', () => {
    const s = shelf();
    s.value = '{"v":1,"coins":';
    const game = open(s);
    assert.equal(game.state.coins, 0);
    game.state.coins = 3;
    game.store.write();
    assert.equal(game.saved().coins, 3);
  });

  test('a save of a later version is read, but never written over', () => {
    const later = { v: VERSION + 1, coins: 90, firstFight: false, pets: ['cat'] };
    const s = shelf(later);
    const game = open(s);
    assert.equal(game.state.coins, 90);
    game.state.coins += 10;
    game.state.fight.won = 1;
    game.store.changed();
    game.later();
    game.store.write();
    assert.equal(s.writes, 0);
    assert.deepEqual(game.saved(), later);
  });

  test('without storage the game keeps its coins, and writes them when it works again', () => {
    const s = shelf({ ...full, coins: 100 });
    const game = open(s);
    s.full = true;
    game.state.coins += 4;
    game.store.write();
    game.state.coins += 1;
    game.store.write();
    assert.equal(game.state.coins, 105);
    s.full = false;
    game.store.write();
    assert.equal(game.saved().coins, 105);
    const blocked = shelf();
    blocked.broken = true;
    const other = open(blocked);
    other.state.coins = 9;
    other.store.changed();
    other.later();
    assert.equal(other.state.coins, 9);
  });

  test('two windows: what each one earns or loses is added up', () => {
    const s = shelf({ ...full, coins: 100 });
    const a = open(s);
    const b = open(s);
    a.state.coins += 30;
    b.state.coins += 5;
    a.store.write();
    b.store.write();
    assert.equal(a.saved().coins, 135);
    assert.equal(b.state.coins, 135);
    a.store.write();                                      // the first one hears of it
    assert.equal(a.state.coins, 135);
    a.state.coins -= 14;
    b.state.coins += 1;
    a.store.write();
    b.store.write();
    a.store.write();
    assert.deepEqual([a.state.coins, b.state.coins, a.saved().coins], [122, 122, 122]);
    const writes = s.writes;
    a.store.write();
    b.store.write();
    assert.equal(s.writes, writes);                       // no writing back and forth
  });

  test('two windows: the first fight stays over, whichever writes last', () => {
    const s = shelf();
    const a = open(s);
    const b = open(s);
    a.state.fight.won = 1;
    a.store.write();
    b.state.coins = 2;
    b.store.write();
    assert.equal(b.saved().firstFight, true);
    assert.equal(b.state.fight.before, true);
  });

  test('coins never go below none, also over two windows', () => {
    assert.equal(mergeProgress({ v: VERSION, coins: 1 }, { coins: 90, synced: 100, firstFight: false }).coins, 0);
    assert.equal(mergeProgress({ v: VERSION, coins: config.coins.most }, { coins: 5, synced: 0, firstFight: false }).coins, config.coins.most);
  });
});

describe('the color of his car', () => {
  test('a save from before the garage keeps its coins and has no color yet', () => {
    const s = shelf({ v: 1, coins: 37, color: null, freeColorUsed: false, secrets: [false, false, false], firstFight: true });
    const game = open(s);
    assert.deepEqual([game.state.coins, game.state.color, game.state.freeColorUsed, game.state.cars[0].paint], [37, null, false, 0]);
    game.store.write();
    assert.equal(s.writes, 0);
  });

  test('a bought color is written at once, and his first car has it at the next start', () => {
    const s = shelf({ ...full, color: null, freeColorUsed: false });
    const game = open(s);
    game.state.coins -= 50;
    Object.assign(game.state, { color: 5, freeColorUsed: true });
    game.store.changed();
    assert.equal(s.writes, 1);
    assert.deepEqual([game.saved().coins, game.saved().color, game.saved().freeColorUsed], [200, 5, true]);
    const next = open(s);
    assert.deepEqual([next.state.color, next.state.cars[0].paint, next.state.coins], [5, GARAGE[5], 200]);
  });

  test('a color that does not exist gives the first car its own, and is left in the save', () => {
    for (const color of [8, 99, -1, 2.5, 'red']) {
      const s = shelf({ ...full, color });
      const game = open(s);
      assert.deepEqual([game.state.color, game.state.cars[0].paint], [null, 0], String(color));
      game.state.coins++;
      game.store.write();
      assert.equal(game.saved().coins, 251);
    }
  });

  test('two windows: the coins of both purchases are taken, and the last color stays', () => {
    const s = shelf({ ...full, coins: 200, color: 1 });
    const a = open(s);
    const b = open(s);
    a.state.coins -= 50;
    a.state.color = 2;
    a.store.changed();
    b.state.coins -= 50;
    b.state.color = 3;
    b.store.changed();
    assert.deepEqual([b.saved().coins, b.saved().color], [100, 3]);
    a.state.coins += 1;
    a.store.write();                                      // the first one painted earlier: it takes the later color
    assert.deepEqual([a.saved().coins, a.saved().color], [101, 3]);
  });

  test('without storage the color is kept for now, and written when it works', () => {
    const s = shelf(full);
    const game = open(s);
    s.full = true;
    game.state.color = 6;
    game.store.write();
    assert.equal(game.state.color, 6);
    s.full = false;
    game.store.write();
    assert.equal(game.saved().color, 6);
  });

  test('when the phone refuses, a new color is not written again in every picture, only with the timer', () => {
    const s = shelf(full);
    const w = open(s);
    s.full = true;
    w.state.color = 5;
    for (let i = 0; i < 100; i++) w.store.changed();
    assert.equal(s.tries, 1);
    assert.equal(w.timers.filter((t) => t.on).length, 1);
    w.later();
    assert.equal(s.tries, 2);
    for (let i = 0; i < 100; i++) w.store.changed();
    assert.equal(s.tries, 2);
    s.full = false;
    w.later();
    assert.deepEqual([s.tries, w.saved().color], [3, 5]);
    for (let i = 0; i < 100; i++) w.store.changed();
    assert.equal(s.tries, 3);
  });

  test('a newer save is not asked about in every picture either', () => {
    const s = shelf({ v: VERSION + 1, coins: 7 });
    const w = open(s);
    w.state.color = 5;
    for (let i = 0; i < 100; i++) w.store.changed();
    assert.equal(w.timers.length, 1);
    assert.equal(s.writes, 0);
  });
});
