import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { GARAGE } from '../../src/data/cars.js';
import { city } from '../../src/data/city.js';
import { createProgressStore } from '../../src/progressStore.js';
import { mergeProgress, readProgress, VERSION } from '../../src/sim/progress.js';
import { createTuning } from '../../src/sim/tuning.js';
import { createState } from '../../src/state.js';

const stock = () => { const { on, own } = createTuning(); return { on, own }; };
// His other cars as they come.
const others = () => Object.fromEntries(['suv', 'limo'].map((type) => { const { on, own } = createTuning(type); return [type, { on, own }]; }));
const start = { newer: false, coins: 0, color: null, freeColorUsed: false, secrets: [false, false, false], firstFight: false, car: stock(), more: others(), homes: [], bed: null, last: ['sports'], pizza: false };
// His car with this color, red and that one his.
function painted(color) {
  const car = stock();
  car.on.color = color;
  car.own.color |= 1 << color;
  return car;
}
const full = { v: VERSION, coins: 250, color: 3, freeColorUsed: true, secrets: [true, false, true], firstFight: true, cars: { sports: painted(3) }, homes: [], bed: null };
const old = { v: 1, coins: 250, color: 3, freeColorUsed: true, secrets: [true, false, true], firstFight: true };
// What he does in the garage: pays and puts it on.
function bought(state, part, choice, price = 0) {
  state.coins -= price;
  state.tuning.own[part] |= 1 << choice;
  state.tuning.on[part] = choice;
  if (price) state.tuning.bought.push({ part, choice, price });
}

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
    assert.deepEqual(readProgress(full), { newer: false, coins: 250, color: 3, freeColorUsed: true, secrets: [true, false, true], firstFight: true, car: painted(3), more: others(), homes: [], bed: null, last: ['sports'], pizza: false });
  });

  test('a save of version 1 keeps coins, color, free color, secrets and first fight', () => {
    assert.deepEqual(readProgress(old), { newer: false, coins: 250, color: 3, freeColorUsed: true, secrets: [true, false, true], firstFight: true, car: painted(3), more: others(), homes: [], bed: null, last: ['sports'], pizza: false });
    const s = shelf(old);
    const game = open(s);
    assert.deepEqual([game.state.coins, game.state.cars[0].paint, game.state.freeColorUsed, game.state.fight.before], [250, GARAGE[3], true, true]);
    assert.equal(s.writes, 0);
    game.state.coins++;
    game.store.write();
    assert.deepEqual(game.saved(), { ...full, coins: 251 });
  });

  test('each value of his car is checked alone', () => {
    const car = { on: { color: 9, paint: 2, stripes: 3, stripeColor: 5, tint: 1, wheels: 4, wing: 2, horn: 5, engine: 2, tires: 3 }, own: { color: 513, paint: 5, stripes: 9, tint: 3, wheels: 17, wing: 5, horn: 33, engine: 7, tires: 15 } };
    const read = (saved) => readProgress({ ...full, cars: { sports: saved } }).car;
    assert.deepEqual(read(car), car);
    const counts = { color: 16, paint: 4, stripes: 4, tint: 3, wheels: 5, wing: 3, horn: 6, engine: 4, tires: 4 };
    for (const [part, count] of Object.entries(counts)) {
      for (const bad of [-1, count, 1.5, '1', null, {}]) {
        const { on, own } = read({ ...car, on: { ...car.on, [part]: bad } });
        assert.equal(on[part], part === 'color' && bad === null ? 3 : 0, `${part} ${String(bad)}`);
        assert.equal(own[part] & 1, 1);
        assert.deepEqual({ ...on, [part]: car.on[part] }, car.on);
      }
      for (const bad of [-1, 1.5, '3', null, {}]) {
        const { on, own } = read({ ...car, own: { ...car.own, [part]: bad } });
        assert.equal(on[part], car.on[part]);                        // what is on the car stays his
        assert.ok(own[part] & (1 << car.on[part]), part);
      }
      assert.equal(read({ ...car, own: { ...car.own, [part]: 2 ** 30 - 1 } }).own[part], 2 ** count - 1);
    }
    assert.equal(read({ ...car, on: { ...car.on, stripeColor: 8 } }).on.stripeColor, 0);
    // A level is only his with those below it.
    assert.equal(read({ on: {}, own: { engine: 8 } }).own.engine, 15);
    for (const bad of [undefined, null, 7, 'x', []]) assert.deepEqual(read(bad), painted(3), String(bad));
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
    const plain = { ...old };
    const good = readProgress(plain);
    for (const [key, values] of Object.entries(bad)) {
      const without = key === 'color' ? { car: stock() } : {};
      for (const value of [...values, undefined]) assert.deepEqual(readProgress({ ...plain, [key]: value }), { ...good, [key]: start[key], ...without }, `${key} ${String(value)}`);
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
    assert.deepEqual(game.saved(), { v: VERSION, coins: 42, color: null, freeColorUsed: false, secrets: [false, false, false], firstFight: true, cars: { sports: stock() }, homes: [], bed: null });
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

describe('his car', () => {
  test('a save from before the garage keeps its coins and has no color yet', () => {
    const s = shelf({ v: 1, coins: 37, color: null, freeColorUsed: false, secrets: [false, false, false], firstFight: true });
    const game = open(s);
    assert.deepEqual([game.state.coins, game.state.freeColorUsed, game.state.cars[0].paint], [37, false, 0]);
    assert.deepEqual([game.state.tuning.on, game.state.tuning.own], [stock().on, stock().own]);
    game.store.write();
    assert.equal(s.writes, 0);
  });

  test('what he buys is written at once, and is there at the next start', () => {
    const s = shelf({ ...full, coins: 2000, color: null, freeColorUsed: false, cars: undefined });
    const game = open(s);
    bought(game.state, 'color', 12, 50);
    bought(game.state, 'paint', 2, 100);
    bought(game.state, 'stripes', 3, 75);
    game.state.tuning.on.stripeColor = 6;
    bought(game.state, 'tint', 2, 50);
    bought(game.state, 'engine', 1, 200);
    bought(game.state, 'tires', 1, 150);
    game.state.freeColorUsed = true;
    game.store.changed();
    assert.equal(s.writes, 1);
    assert.equal(game.state.tuning.bought.length, 0);
    assert.deepEqual([game.saved().coins, game.saved().color], [1375, 12]);
    const next = open(s);
    assert.deepEqual(next.state.tuning.on, game.state.tuning.on);
    assert.deepEqual(next.state.tuning.own, game.state.tuning.own);
    assert.deepEqual([next.state.coins, next.state.cars[0].paint, next.state.cars[0].tune], [1375, GARAGE[12], next.state.tuning.on]);
  });

  test('an old window reads the color and leaves the save alone', () => {
    // Version 1 takes a later version as newer, and reads coins and the eight colors it knows.
    const s = shelf(full);
    const game = open(s);
    bought(game.state, 'color', 6);
    game.store.changed();
    assert.deepEqual([game.saved().v > 1, game.saved().color, game.saved().coins], [true, 6, 250]);
  });

  test('a color that does not exist gives his car its own', () => {
    for (const color of [16, 99, -1, 2.5, 'red']) {
      const s = shelf({ ...old, color });
      const game = open(s);
      assert.equal(game.state.cars[0].paint, 0, String(color));
      game.state.coins++;
      game.store.write();
      assert.equal(game.saved().coins, 251);
    }
  });

  test('cars of types that this game does not know stay in the save', () => {
    const later = { on: { color: 2 }, own: { color: 5 } };
    const s = shelf({ ...full, cars: { ...full.cars, van: later } });
    const game = open(s);
    bought(game.state, 'tint', 1, 50);
    game.store.changed();
    assert.deepEqual(game.saved().cars.van, later);
  });

  test('two windows: the coins of both purchases are taken, what both bought is his, and the last choice stays', () => {
    const s = shelf({ ...full, coins: 500 });
    const a = open(s);
    const b = open(s);
    bought(a.state, 'color', 2, 50);
    bought(a.state, 'paint', 1, 100);
    a.store.changed();
    bought(b.state, 'color', 5, 50);
    bought(b.state, 'tint', 1, 50);
    b.store.changed();
    assert.deepEqual([b.saved().coins, b.saved().color], [250, 5]);
    assert.deepEqual([b.state.tuning.on.paint, b.state.tuning.on.tint, b.state.tuning.own.color], [1, 1, 1 | 1 << 2 | 1 << 3 | 1 << 5]);
    a.state.coins += 1;
    a.store.write();                                      // the first one chose earlier: it takes the later color
    assert.deepEqual([a.saved().coins, a.saved().color, a.state.cars[0].paint], [251, 5, GARAGE[5]]);
    assert.deepEqual(a.state.tuning.on, b.state.tuning.on);
  });

  test('two windows: wheels, wing and horn are added up like the rest', () => {
    const s = shelf({ ...full, coins: 500 });
    const a = open(s);
    const b = open(s);
    bought(a.state, 'wheels', 2, 150);
    bought(a.state, 'horn', 4, 50);
    a.store.changed();
    bought(b.state, 'wing', 2, 150);
    b.store.changed();
    a.store.write();
    for (const window of [a, b]) {
      const { on, own } = window.state.tuning;
      assert.deepEqual([window.state.coins, on.wheels, on.wing, on.horn, own.wheels, own.wing, own.horn], [150, 2, 2, 4, 5, 5, 17]);
    }
  });

  test('two windows: the same thing bought twice is paid once', () => {
    const s = shelf({ ...full, coins: 500 });
    const a = open(s);
    const b = open(s);
    bought(a.state, 'engine', 1, 200);
    bought(b.state, 'engine', 1, 200);
    bought(b.state, 'tires', 1, 150);
    a.store.changed();
    b.store.changed();
    a.store.write();
    b.store.write();
    assert.deepEqual([a.state.coins, b.state.coins, a.saved().coins], [150, 150, 150]);
    assert.deepEqual([b.state.tuning.own.engine, b.state.tuning.own.tires], [3, 3]);
    assert.equal(a.state.tuning.bought.length + b.state.tuning.bought.length, 0);
  });

  test('without storage the choice is kept for now, paid once, and written when it works', () => {
    const s = shelf(full);
    const game = open(s);
    s.full = true;
    bought(game.state, 'paint', 3, 100);
    game.store.write();
    game.store.write();
    assert.deepEqual([game.state.coins, game.state.tuning.on.paint], [150, 3]);
    s.full = false;
    game.store.write();
    assert.deepEqual([game.saved().coins, game.saved().cars.sports.on.paint], [150, 3]);
    game.store.write();
    assert.equal(game.saved().coins, 150);
  });

  test('a storage that is gone later does not take his car back', () => {
    const s = shelf(full);
    const game = open(s);
    bought(game.state, 'paint', 1, 100);
    game.store.changed();
    s.broken = true;
    game.state.coins++;
    game.store.write();
    assert.deepEqual([game.state.tuning.on.paint, game.state.cars[0].paint, game.state.coins], [1, GARAGE[3], 151]);
  });

  test('while his car is in the garage, a save from another window does not repaint it', () => {
    const s = shelf(full);
    const a = open(s);
    const b = open(s);
    Object.assign(b.state.garage, { phase: 'choose', car: 0, mine: true });
    b.state.cars[0].paint = GARAGE[9];                   // what he is trying there
    bought(a.state, 'color', 2);
    a.store.changed();
    b.store.write();
    assert.equal(b.state.cars[0].paint, GARAGE[9]);
    assert.equal(b.state.tuning.on.color, 2);
  });

  test('when the phone refuses, a new choice is not written again in every picture, only with the timer', () => {
    const s = shelf(full);
    const w = open(s);
    s.full = true;
    bought(w.state, 'color', 5);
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
    bought(w.state, 'color', 5);
    for (let i = 0; i < 100; i++) w.store.changed();
    assert.equal(w.timers.length, 1);
    assert.equal(s.writes, 0);
  });
});
