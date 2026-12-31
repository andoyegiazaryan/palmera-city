import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { GARAGE, PAINTS, paintsOf, TYPES } from '../../src/data/cars.js';
import { GOLDEN } from '../../src/data/secrets.js';
import { CHOICES, PARTS } from '../../src/data/tuning.js';
import { city } from '../../src/data/city.js';
import { addChaos } from '../../src/sim/chaos.js';
import { inGarage, priceOf } from '../../src/sim/garage.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createCar, createInput, createState } from '../../src/state.js';

const dt = config.step;
const world = createWorld(city);
const c = config.garage;
const door = city.paintDoor;
const inside = door.x - c.inside;
const N = 0;
const S = Math.PI;

// His car stands at this place, all else is empty.
function at(x = -8.7, z = 60, heading = S, coins = 0) {
  const state = createState({ spawn: { x, z, heading }, smash: [] });
  const car = state.cars[0];
  car.y = car.prev.y = world.groundHeight(x, z);
  state.coins = coins;
  return { state, input: createInput() };
}
function run(game, seconds, each) {
  for (let i = 0; i < Math.ceil(seconds / dt); i++) { stepWorld(game.state, game.input, world, dt); each?.(); }
}
// Runs until the garage is in this phase.
function until(game, phase, each) {
  for (let i = 0; i < 20 / dt; i++) {
    if (game.state.garage.phase === phase) return;
    stepWorld(game.state, game.input, world, dt);
    each?.();
  }
  assert.fail(`the garage is ${game.state.garage.phase}, not ${phase}`);
}
function enter(game) {
  run(game, 0.2);
  assert.equal(game.state.garage.ready, true);
  game.input.actions++;
  run(game, dt);
  assert.equal(game.state.garage.phase, 'open');
  until(game, 'choose');
}
const tap = (game, pick) => { game.input.pick = pick; game.input.picks++; run(game, dt); };
const check = (game) => { game.input.buys++; run(game, dt); };
const cross = (game) => { game.input.leaves++; run(game, dt); };
const open = (game, part) => { game.input.part = PARTS.indexOf(part); game.input.parts++; run(game, dt); };
const tone = (game, color) => { game.input.tone = color; game.input.tones++; run(game, dt); };
const prices = c.prices;
const car0 = (game) => game.state.cars[0];
const sum = (list) => list.reduce((a, b) => a + b, 0);
const owned = (game, part) => game.state.tuning.own[part];

describe('the garage', () => {
  test('sixteen colors, and the other cars keep theirs', () => {
    assert.equal(new Set(GARAGE).size, 16);
    assert.equal(CHOICES.color, GARAGE.length);
    assert.deepEqual(GARAGE.slice(0, 8), [0, 12, 13, 14, 15, 16, 17, 4]);      // saved games count on it
    assert.ok(GARAGE.every((paint) => PAINTS[paint] && paint !== GOLDEN.paint));
    for (const type of TYPES) assert.ok(paintsOf(type).every((paint) => paint < 12), type);
    assert.equal(GARAGE[0], createCar(city.spawn).paint);          // his first car is the red one
  });

  test('the door is on a house front, and the bay behind it is in that house', () => {
    const house = city.buildings.find((b) => Math.abs(b.x + b.w / 2 - door.x) < 0.01 && Math.abs(b.z - door.z) < b.d / 2);
    assert.ok(house);
    assert.ok(c.room.depth < house.w && c.room.width < house.d - 2);
    assert.ok(world.inBuilding(inside, door.z, 0.1));              // solid, as before
  });

  test('where the police put him, the paint can is there', () => {
    const { state, input } = at(world.garage.x, world.garage.z, world.garage.heading);
    run({ state, input }, 0.2);
    assert.equal(state.garage.ready, true);
  });

  test('no paint can: driving, too far, beside the door, on foot, or with police stars', () => {
    for (const [x, z, how] of [[-4, 61, 'far'], [-10, 67, 'beside'], [-18, 40, 'away']]) {
      const game = at(x, z);
      run(game, 0.2);
      assert.equal(game.state.garage.ready, false, how);
    }
    const moving = at();
    moving.state.cars[0].vz = -6;
    run(moving, dt);
    assert.equal(moving.state.garage.ready, false);
    const wanted = at();
    addChaos(wanted.state, config.chaos.stars[0]);
    run(wanted, dt);
    assert.equal(wanted.state.garage.ready, false);
    wanted.input.actions++;
    run(wanted, 0.1);
    assert.equal(wanted.state.garage.phase, 'off');                // the button gets him out, as anywhere
  });

  // From the curb in every direction, and from closer to the door.
  for (const [x, z] of [[-8.7, 60], [-8.7, 63.5], [-8.7, 58], [-11, 61], [-13, 59.5]]) {
    for (const heading of [N, S, Math.PI / 2, -Math.PI / 2, 0.8, -2.4]) {
      test(`in and out from ${x}, ${z}, pointing ${heading.toFixed(1)}`, () => {
        const game = at(x, z, heading);
        if (world.pushWalker(x, z, 0.6, 0.15)) return;
        const car = game.state.cars[0];
        const seen = { atDoor: 0, jump: 0 };
        let last = { x: car.x, z: car.z };
        const look = () => {
          // Through the door, not through the wall beside it.
          if (Math.abs(car.x - door.x) < 0.4) seen.atDoor = Math.max(seen.atDoor, Math.abs(car.z - door.z));
          seen.jump = Math.max(seen.jump, Math.hypot(car.x - last.x, car.z - last.z));
          last = { x: car.x, z: car.z };
        };
        run(game, 0.1);
        if (!game.state.garage.ready) return;                      // not standing at the door from here
        const [fromX, fromZ] = [car.x, car.z];                     // the walls may have moved him a little
        last = { x: fromX, z: fromZ };
        game.input.actions++;
        run(game, dt);
        until(game, 'choose', look);
        assert.ok(Math.hypot(car.x - inside, car.z - door.z) < 0.01, `${car.x} ${car.z}`);
        assert.ok(Math.abs(Math.sin(car.heading + Math.PI / 2)) < 0.01, `${car.heading}`);      // straight in the bay
        cross(game);
        until(game, 'off', look);
        assert.ok(Math.hypot(car.x - fromX, car.z - fromZ) < 0.05, `back where it stood: ${car.x} ${car.z}`);
        assert.ok(seen.atDoor < (c.room.width - 2.1) / 2, `${seen.atDoor} m from the middle of the door`);
        assert.ok(seen.jump < 0.4, `${seen.jump} m in one step`);
        assert.equal(car.ghost, false);
        // And it drives: away from the door, forwards or backwards.
        game.input[game.state.garage.way > 0 ? 'brake' : 'gas'] = true;
        run(game, 1);
        assert.ok(Math.hypot(car.x - fromX, car.z - fromZ) > 1);
      });
    }
  }

  test('the door opens before the car moves, and closes after it is out', () => {
    const game = at();
    run(game, 0.2);
    game.input.actions++;
    const car = game.state.cars[0];
    until(game, 'in', () => assert.deepEqual([car.x, car.z], [-8.7, 60]));
    assert.equal(game.state.garage.door, 1);
    until(game, 'choose');
    cross(game);
    until(game, 'close');
    assert.equal(game.state.garage.door, 1);
    until(game, 'off');
    assert.equal(game.state.garage.door, 0);
  });

  test('a touched circle paints the car, the cross takes it back and costs nothing', () => {
    const game = at(-8.7, 60, S, 80);
    enter(game);
    tap(game, 4);
    assert.equal(game.state.cars[0].paint, GARAGE[4]);
    tap(game, 2);
    assert.equal(game.state.cars[0].paint, GARAGE[2]);
    cross(game);
    assert.equal(car0(game).paint, GARAGE[0]);
    assert.deepEqual([game.state.coins, owned(game, 'color'), game.state.freeColorUsed], [80, 1, false]);
  });

  test('the first color is free, the next one costs 50, taken once, and the check then leaves', () => {
    const game = at(-8.7, 60, S, 80);
    enter(game);
    tap(game, 3);
    assert.equal(priceOf(game.state), 0);
    check(game);
    assert.deepEqual([game.state.coins, game.state.tuning.on.color, game.state.freeColorUsed, car0(game).paint], [80, 3, true, GARAGE[3]]);
    assert.equal(game.state.garage.phase, 'choose');               // he stays for more
    tap(game, 9);
    assert.equal(priceOf(game.state), prices.color);
    check(game);
    assert.deepEqual([game.state.coins, game.state.tuning.on.color, game.state.garage.bought], [30, 9, 2]);
    check(game);                                                   // nothing new: out
    assert.equal(game.state.garage.phase, 'out');
    until(game, 'off');
    run(game, 1);
    assert.equal(game.state.coins, 30);
    assert.equal(car0(game).paint, GARAGE[9]);
  });

  test('too few coins: nothing happens, the coin shakes, and he can still leave', () => {
    const game = at(-8.7, 60, S, 49);
    game.state.freeColorUsed = true;
    enter(game);
    tap(game, 1);
    check(game);
    check(game);
    assert.deepEqual([game.state.garage.phase, game.state.garage.refused, game.state.coins, owned(game, 'color')], ['choose', 2, 49, 1]);
    cross(game);
    until(game, 'off');
    assert.equal(car0(game).paint, GARAGE[0]);
  });

  test('what he has bought is his: back and forth for free', () => {
    const game = at(-8.7, 60, S, 50);
    game.state.freeColorUsed = true;
    enter(game);
    tap(game, 4);
    check(game);
    assert.equal(game.state.coins, 0);
    for (const pick of [0, 4, 0, 4]) {
      tap(game, pick);
      assert.equal(priceOf(game.state), 0, String(pick));
      check(game);
      assert.deepEqual([game.state.garage.phase, game.state.tuning.on.color, game.state.coins], ['choose', pick, 0]);
    }
  });

  test('the color that is on the car already costs nothing, and the free one is kept', () => {
    const game = at();
    enter(game);
    tap(game, 0);
    assert.equal(priceOf(game.state), 0);
    check(game);
    assert.deepEqual([game.state.garage.phase, game.state.freeColorUsed, game.state.coins], ['out', false, 0]);
  });

  test('the check before a circle only leaves, and taps made earlier are not used', () => {
    const game = at(-8.7, 60, S, 80);
    game.input.picks = game.input.buys = game.input.leaves = game.input.parts = game.input.tones = 3;
    enter(game);
    run(game, 0.2);
    assert.equal(game.state.garage.phase, 'choose');
    assert.deepEqual([game.state.garage.pick, game.state.garage.part], [-1, 0]);
    check(game);
    assert.equal(game.state.garage.phase, 'out');
    assert.equal(game.state.coins, 80);
  });

  test('every part has its price, and levels are bought one after the other', () => {
    const game = at(-8.7, 60, S, 5000);
    enter(game);
    const buys = (part, pick, price) => {
      open(game, part);
      tap(game, pick);
      assert.equal(priceOf(game.state), price, `${part} ${pick}`);
      const coins = game.state.coins;
      check(game);
      assert.deepEqual([game.state.coins, game.state.tuning.on[part]], [coins - price, pick], `${part} ${pick}`);
      assert.equal(game.state.garage.phase, 'choose');
    };
    buys('paint', 1, prices.paint);
    buys('paint', 3, prices.paint);
    buys('stripes', 2, prices.stripes);
    buys('tint', 2, prices.tint);
    for (const part of ['engine', 'tires']) {
      open(game, part);
      for (const early of [2, 3]) {
        const refused = game.state.garage.refused;
        tap(game, early);
        assert.deepEqual([game.state.garage.pick, game.state.garage.refused, game.state.garage.draft[part]], [-1, refused + 1, 0]);
      }
      for (let level = 1; level <= 3; level++) buys(part, level, prices[part][level - 1]);
      // Back to a lower one, and up again, for free.
      buys(part, 1, 0);
      buys(part, 0, 0);
      buys(part, 3, 0);
    }
    buys('paint', 0, 0);
    buys('paint', 1, 0);
    assert.equal(game.state.tuning.bought.length, 10);
    assert.equal(game.state.coins, 5000 - 2 * prices.paint - prices.stripes - prices.tint - sum(prices.engine) - sum(prices.tires));
  });

  test('stripes: one color for any shape at no price, and a color alone puts one stripe on', () => {
    const game = at(-8.7, 60, S, 75);
    enter(game);
    open(game, 'stripes');
    tone(game, 3);
    const { draft } = game.state.garage;
    assert.deepEqual([draft.stripes, draft.stripeColor, priceOf(game.state)], [1, 3, prices.stripes]);
    check(game);
    assert.deepEqual([game.state.tuning.on.stripes, game.state.tuning.on.stripeColor, game.state.coins], [1, 3, 0]);
    tone(game, 1);
    assert.equal(priceOf(game.state), 0);
    check(game);
    assert.deepEqual([game.state.tuning.on.stripeColor, game.state.garage.phase, game.state.coins], [1, 'choose', 0]);
  });

  test('wheels, wing and horn: their prices, tried, bought, changed back for free', () => {
    const game = at(-8.7, 60, S, 500);
    enter(game);
    const car = car0(game);
    for (const [part, choice, price] of [['wheels', 3, 150], ['wing', 2, 150], ['horn', 4, 50]]) {
      open(game, part);
      tap(game, choice);
      assert.deepEqual([car.tune[part], priceOf(game.state)], [choice, price], part);
      const before = game.state.coins;
      check(game);
      assert.deepEqual([game.state.coins, game.state.tuning.on[part], owned(game, part)], [before - price, choice, 1 | (1 << choice)], part);
      tap(game, 0);
      check(game);
      tap(game, choice);
      assert.equal(priceOf(game.state), 0, part);
      check(game);
      assert.deepEqual([game.state.coins, game.state.tuning.on[part]], [before - price, choice], part);
    }
    // Tried and not bought: the cross gives back what was there.
    open(game, 'wheels');
    tap(game, 1);
    open(game, 'wing');
    tap(game, 1);
    assert.deepEqual([car.tune.wheels, car.tune.wing], [3, 1]);
    cross(game);
    assert.deepEqual([car.tune.wheels, car.tune.wing, car.tune.horn, game.state.coins], [3, 2, 4, 150]);
  });

  test('every touch of a horn is counted, so it is heard again', () => {
    const game = at();
    enter(game);
    open(game, 'horn');
    tap(game, 2);
    tap(game, 2);
    tap(game, 0);
    tap(game, 9);                                                  // no such horn
    assert.equal(game.state.garage.honks, 3);
    open(game, 'wheels');
    tap(game, 2);
    assert.equal(game.state.garage.honks, 3);
  });

  test('the car shows a choice at once, and only what was bought stays on it', () => {
    const game = at(-8.7, 60, S, 100);
    enter(game);
    const car = car0(game);
    open(game, 'paint');
    tap(game, 2);
    assert.equal(car.tune.paint, 2);
    open(game, 'tint');                                            // not bought: gone again
    assert.equal(car.tune.paint, 0);
    tap(game, 1);
    assert.equal(car.tune.tint, 1);
    cross(game);
    assert.equal(car.tune, game.state.tuning.on);
    assert.deepEqual([car.tune.paint, car.tune.tint, game.state.coins], [0, 0, 100]);
  });

  test('another car gets a color only, as before, and drives out at once', () => {
    const game = at();
    Object.assign(car0(game), { x: 200, z: 200 });
    game.state.freeColorUsed = true;
    game.state.coins = 60;
    game.state.cars.push(Object.assign(createCar({ x: -8.7, z: 60, heading: S }, 'pickup', 1), { y: 0.15 }));
    game.state.players[0].car = 1;
    enter(game);
    open(game, 'engine');
    assert.equal(game.state.garage.part, 0);
    tap(game, 12);
    assert.equal(priceOf(game.state), prices.color);
    check(game);
    assert.deepEqual([game.state.cars[1].paint, game.state.coins, game.state.garage.phase], [GARAGE[12], 10, 'out']);
    assert.equal(game.state.cars[1].tune, null);
    assert.deepEqual([owned(game, 'color'), car0(game).paint], [1, GARAGE[0]]);      // his own car keeps its color
  });

  test('the first free color is one for the whole game, on whichever car he uses it', () => {
    const other = () => Object.assign(createCar({ x: -8.7, z: 60, heading: S }, 'pickup', 1), { y: 0.15 });
    // On another car first: then his own car pays.
    const game = at();
    Object.assign(car0(game), { x: 200, z: 200 });
    game.state.coins = 60;
    game.state.cars.push(other());
    game.state.players[0].car = 1;
    enter(game);
    tap(game, 2);
    check(game);
    until(game, 'off');
    assert.deepEqual([game.state.coins, game.state.freeColorUsed, owned(game, 'color')], [60, true, 1]);
    game.state.cars[1].on = false;
    Object.assign(car0(game), { x: -8.7, y: 0.15, z: 60, heading: S });
    game.state.players[0].car = 0;
    enter(game);
    tap(game, 3);
    assert.equal(priceOf(game.state), prices.color);
    // And the other way round.
    const back = at(-8.7, 60, S, 60);
    enter(back);
    tap(back, 3);
    check(back);
    check(back);
    until(back, 'off');
    Object.assign(car0(back), { x: 200, z: 200 });
    back.state.cars.push(other());
    back.state.players[0].car = 1;
    enter(back);
    tap(back, 2);
    assert.equal(priceOf(back.state), prices.color);
  });

  test('a car that has the color already is left as it is', () => {
    const game = at();
    Object.assign(car0(game), { x: 200, z: 200 });
    game.state.cars.push(Object.assign(createCar({ x: -8.7, z: 60, heading: S }, 'pickup', GARAGE[2]), { y: 0.15 }));
    game.state.players[0].car = 1;
    enter(game);
    tap(game, 2);
    assert.equal(priceOf(game.state), 0);
    check(game);
    assert.deepEqual([game.state.freeColorUsed, game.state.garage.phase], [false, 'out']);
  });

  test('police stars while he chooses: the car comes out in its old color', () => {
    const game = at(-8.7, 60, S, 80);
    enter(game);
    tap(game, 5);
    addChaos(game.state, config.chaos.stars[0]);
    run(game, dt);
    assert.equal(game.state.garage.phase, 'out');
    assert.equal(game.state.cars[0].paint, GARAGE[0]);
    assert.equal(game.state.coins, 80);
  });

  test('nothing pushes the car while the garage moves it, and the buttons do nothing', () => {
    const game = at();
    enter(game);
    const car = game.state.cars[0];
    const other = Object.assign(createCar(city.spawn, 'sedan', 1), { role: 'parked', x: car.x + 1, z: car.z, y: car.y });
    game.state.cars.push(other);
    const [x, z] = [car.x, car.z];
    Object.assign(game.input, { gas: true, steer: 1 });
    game.input.actions++;
    run(game, 1);
    assert.deepEqual([car.x, car.z], [x, z]);
    Object.assign(game.input, { gas: false, steer: 0 });
    cross(game);
    until(game, 'off');
    run(game, 0.5);
    assert.equal(game.state.players[0].driving, true);              // the tap inside did not get him out later
  });

  test('caught while he is in there: the police take him home, the door closes, nothing is taken twice', () => {
    for (const when of ['open', 'in', 'choose', 'out']) {
      const game = at(-8.7, 58.5, N, 80);
      game.state.freeColorUsed = true;
      if (when === 'choose' || when === 'out') { enter(game); tap(game, 4); }
      else { run(game, 0.2); game.input.actions++; run(game, dt); }
      if (when === 'out') { check(game); check(game); }
      if (when === 'in') until(game, 'in');
      assert.equal(game.state.garage.phase, when);
      const { chaos, garage } = game.state;
      const car = game.state.cars[0];
      const coins = game.state.coins;
      const paint = car.paint;
      Object.assign(chaos, { held: true, caughtAt: game.state.time });
      run(game, dt);
      assert.equal(garage.phase, 'close', when);
      assert.equal(car.ghost, false);
      assert.equal(car.paint, when === 'choose' ? garage.old : paint);      // a color not bought is not kept
      run(game, config.police.caught.hold + c.open + 0.5);
      assert.equal(chaos.homes, 1);
      assert.equal(garage.phase, 'off');
      assert.equal(game.state.coins, coins);
      assert.ok(Math.hypot(car.x - city.garage.x, car.z - city.garage.z) < 0.5, `${when}: ${car.x} ${car.z}`);
      assert.equal(garage.ready, true);                                     // he can go in again
      game.input.gas = true;
      const z = car.z;
      run(game, 1);
      assert.ok(Math.abs(car.z - z) > 1, 'he drives');
    }
  });
});
