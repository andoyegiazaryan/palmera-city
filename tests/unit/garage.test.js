import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { GARAGE, PAINTS, paintsOf, TYPES } from '../../src/data/cars.js';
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

describe('the garage', () => {
  test('eight colors, and the other cars keep theirs', () => {
    assert.equal(new Set(GARAGE).size, 8);
    assert.ok(GARAGE.every((paint) => PAINTS[paint]));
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
    assert.equal(game.state.cars[0].paint, GARAGE[0]);
    assert.deepEqual([game.state.coins, game.state.color, game.state.freeColorUsed], [80, null, false]);
  });

  test('the first color is free, the next one costs 50, taken once', () => {
    const game = at(-8.7, 60, S, 80);
    enter(game);
    tap(game, 3);
    assert.equal(priceOf(game.state), 0);
    check(game);
    assert.deepEqual([game.state.coins, game.state.color, game.state.freeColorUsed, game.state.cars[0].paint], [80, 3, true, GARAGE[3]]);
    until(game, 'off');
    enter(game);
    tap(game, 6);
    assert.equal(priceOf(game.state), c.price);
    game.input.buys += 3;                                          // tapped three times
    run(game, dt);
    check(game);
    assert.deepEqual([game.state.coins, game.state.color, game.state.garage.bought], [30, 6, 2]);
    until(game, 'off');
    run(game, 1);
    assert.equal(game.state.coins, 30);
    assert.equal(game.state.cars[0].paint, GARAGE[6]);
  });

  test('too few coins: nothing happens, the coin shakes, and he can still leave', () => {
    const game = at(-8.7, 60, S, 49);
    game.state.freeColorUsed = true;
    enter(game);
    tap(game, 1);
    check(game);
    assert.deepEqual([game.state.garage.phase, game.state.garage.refused, game.state.coins, game.state.color], ['choose', 1, 49, null]);
    cross(game);
    until(game, 'off');
    assert.equal(game.state.cars[0].paint, GARAGE[0]);
  });

  test('the color that is on the car already costs nothing, and the free one is kept', () => {
    const game = at();
    enter(game);
    tap(game, 0);
    assert.equal(priceOf(game.state), 0);
    check(game);
    assert.deepEqual([game.state.garage.phase, game.state.freeColorUsed, game.state.color, game.state.coins], ['out', false, null, 0]);
  });

  test('the check before a circle does nothing, and taps made earlier are not used', () => {
    const game = at(-8.7, 60, S, 80);
    game.input.picks = game.input.buys = game.input.leaves = 3;
    enter(game);
    check(game);
    assert.equal(game.state.garage.phase, 'choose');
    assert.equal(game.state.garage.pick, -1);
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

  test('a traffic car can be painted too', () => {
    const game = at();
    Object.assign(game.state.cars[0], { x: 200, z: 200 });
    game.state.cars.push(Object.assign(createCar({ x: -8.7, z: 60, heading: S }, 'pickup', 1), { y: 0.15 }));
    game.state.players[0].car = 1;
    enter(game);
    tap(game, 2);
    check(game);
    assert.deepEqual([game.state.cars[1].paint, game.state.color, inGarage(game.state)], [GARAGE[2], 2, true]);
  });

  test('caught while he is in there: the police take him home, the door closes, nothing is taken twice', () => {
    for (const when of ['open', 'in', 'choose', 'out']) {
      const game = at(-8.7, 58.5, N, 80);
      game.state.freeColorUsed = true;
      if (when === 'choose' || when === 'out') { enter(game); tap(game, 4); }
      else { run(game, 0.2); game.input.actions++; run(game, dt); }
      if (when === 'out') check(game);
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
