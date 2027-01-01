import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { city } from '../../src/data/city.js';
import { OWN_TYPES, PARTS } from '../../src/data/tuning.js';
import { forwardSpeed, stepCar } from '../../src/sim/car.js';
import { addChaos } from '../../src/sim/chaos.js';
import { hasRoom } from '../../src/sim/cheats.js';
import { canHave, createTuning, priceOfChoice } from '../../src/sim/tuning.js';
import { carType, chaseSpeed, giantType, typeOf } from '../../src/sim/types.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createCar, createInput, createState } from '../../src/state.js';

const dt = config.step;
const LEVELS = [0, 1, 2, 3];
const road = { from: [0, -2000], to: [0, 2000], width: 12 };
const empty = createWorld({ solids: [], blocks: [], roads: [road] });
const world = createWorld(city);

function car(engine = 0, tires = 0, giant = false) {
  const own = createCar({ x: 0, z: 0, heading: 0 });
  own.tune = { ...createTuning().on, engine, tires };
  own.giant = giant;
  return own;
}
function drive(own, input, seconds, each) {
  for (let i = 0; i < seconds / dt; i++) { stepCar(own, input, empty, dt); each?.(); }
}
const gas = { steer: 0, gas: true };

describe('prices and levels', () => {
  test('nothing bought is the car as it comes, and every part starts with its first choice', () => {
    const tuning = createTuning();
    for (const part of PARTS) assert.deepEqual([tuning.on[part], tuning.own[part], priceOfChoice(tuning, part, 0, true)], [0, 1, 0]);
    assert.equal(typeOf(car()), carType('sports'));
    assert.equal(typeOf(car(0, 0, true)), giantType('sports'));
  });

  test('the prices of the table, the levels one after the other', () => {
    const tuning = createTuning();
    const price = (part, choice) => priceOfChoice(tuning, part, choice, true);
    assert.deepEqual([price('color', 5), price('paint', 2), price('stripes', 1), price('tint', 2)], [50, 100, 75, 50]);
    assert.deepEqual([1, 2, 3].map((n) => price('engine', n)), [200, 400, 800]);
    assert.deepEqual([1, 2, 3].map((n) => price('tires', n)), [150, 300, 600]);
    assert.equal(priceOfChoice(tuning, 'color', 5, false), 0);             // the first new color is free
    assert.equal(priceOfChoice(tuning, 'paint', 1, false), 100);           // nothing else is
    for (const part of ['engine', 'tires']) {
      assert.deepEqual([0, 1, 2, 3].map((n) => canHave(createTuning(), part, n)), [true, true, false, false]);
    }
    assert.equal(canHave(tuning, 'paint', 3), true);
  });
});

describe('engine and tires', () => {
  test('every engine level is a little faster, and tires do not change that', () => {
    const top = LEVELS.map((engine) => {
      const own = car(engine);
      drive(own, gas, 12);
      return forwardSpeed(own);
    });
    assert.deepEqual(top.map((v) => Math.round(v)), [30, 32, 34, 36]);
    assert.equal(typeOf(car(3, 0)).topSpeed, typeOf(car(3, 3)).topSpeed);
  });

  test('he stops in about the same distance with every engine', () => {
    const stops = LEVELS.map((engine) => {
      const own = car(engine);
      drive(own, gas, 12);
      const from = own.z;
      drive(own, { steer: 0, stop: true }, 4);
      return own.z - from;
    });
    for (const distance of stops) assert.ok(Math.abs(distance - stops[0]) < stops[0] * 0.08, stops.join(' '));
  });

  test('below the speed of the car as it comes, a better engine does not change the steering', () => {
    const turn = (engine) => {
      const own = car(engine);
      own.vz = 25;
      const speed = typeOf(own);
      assert.equal(speed.corner, 30);
      stepCar(own, { steer: 1 }, empty, dt);
      drive(own, { steer: 1 }, 0.4);
      return own.heading;
    };
    assert.equal(turn(3), turn(0));
  });

  test('every tire level slides less in a fast turn, and light drift is still there', () => {
    const slip = LEVELS.map((tires) => {
      const own = car(0, tires);
      drive(own, gas, 8);
      let most = 0;
      drive(own, { steer: 1, gas: true }, 1.5, () => { most = Math.max(most, own.slip); });
      return most;
    });
    for (let i = 1; i < 4; i++) assert.ok(slip[i] < slip[i - 1], slip.join(' '));
    assert.ok(slip[3] > 1, `${slip[3]} m/s sideways with the best tires`);
  });

  test('the numbers of every level, also for the giant car', () => {
    for (const giant of [false, true]) {
      for (const engine of LEVELS) {
        for (const tires of LEVELS) {
          const type = typeOf(car(engine, tires, giant));
          const stock = giant ? giantType('sports') : carType('sports');
          const { tune } = config;
          assert.equal(type.topSpeed, stock.topSpeed * tune.engine.topSpeed[engine]);
          assert.equal(type.acceleration, stock.acceleration * tune.engine.acceleration[engine]);
          assert.equal(type.grip, stock.grip * tune.tires.grip[tires]);
          assert.equal(type.gripFast, stock.gripFast * tune.tires.gripFast[tires]);
          assert.ok(type.gripFast < type.grip);
          assert.equal(type.length, stock.length);
        }
      }
    }
    assert.deepEqual(OWN_TYPES, ['sports', 'suv', 'limo']);
    // No car of his, fully tuned, is faster than the sports car fully tuned: the city loads no faster than for it.
    const best = (type) => config.carTypes[type].topSpeed ?? config.car.topSpeed;
    for (const type of OWN_TYPES) assert.ok(best(type) * config.tune.engine.topSpeed.at(-1) <= 36 + 1e-9, type);
  });

  test('the police and the drones count a part of a faster engine, so they are never as fast as he is', () => {
    for (const engine of LEVELS) {
      const own = car(engine);
      const top = typeOf(own).topSpeed;
      assert.equal(chaseSpeed(own), 30 + (top - 30) * config.tune.police);
      for (const share of [...config.police.share, config.drones.share]) assert.ok(share * chaseSpeed(own) < top * 0.8, `${engine}`);
      assert.ok(config.police.share.at(-1) * chaseSpeed(own) < carType('police').topSpeed, 'the police car can do it');
    }
  });
});

describe('his own car comes back', () => {
  const spots = city.ownSpots;
  const HOME = spots[0];
  // He walks at this place, facing this way, and his car stands somewhere.
  function game(x = 120, z = 100, view = 0) {
    const state = createState(city);
    const y = world.groundHeight(x, z);
    Object.assign(state.players[0], { driving: false, x, y, z, view, heading: view });
    Object.assign(state.players[0].prev, { x, y, z, heading: view, view });
    return state;
  }
  const run = (state, seconds = 0.1) => { for (let i = 0; i < Math.ceil(seconds / dt); i++) stepWorld(state, createInput(), world, dt); };
  const at = (thing, spot) => Math.hypot(thing.x - spot.x, thing.z - spot.z) < 0.3;
  const leave = (state, x, z) => {
    const own = state.cars[0];
    Object.assign(own, { x, z, y: world.groundHeight(x, z), heading: 0, role: 'parked' });
    Object.assign(own.prev, { x, z, y: own.y, heading: 0 });
    return own;
  };

  test('the places beside the garage are free, on the sidewalk, and not in front of the door', () => {
    const door = city.paintDoor;
    for (const spot of spots) {
      assert.ok(hasRoom(world, carType('sports'), spot.x, spot.z, spot.heading), `${spot.z}`);
      assert.ok(Math.abs(spot.z - door.z) > config.garage.reach.along + carType('sports').length / 2);
      assert.ok(spot.x + carType('sports').half < -10, 'not on the road');
    }
  });

  test('left far away and out of sight, it stands beside the garage, as it was bought', () => {
    const state = game();
    const own = leave(state, -200, -200);
    Object.assign(state.tuning.on, { color: 3, paint: 2, engine: 2 });
    own.paint = 14;
    run(state);
    assert.ok(at(own, HOME), `${own.x} ${own.z}`);
    assert.deepEqual([own.on, own.role, own.paint, own.tune, own.ghost], [true, 'parked', 14, state.tuning.on, false]);
  });

  test('it stays when it is near him, or when he is near its place', () => {
    for (const [x, z, carX, carZ] of [[-200, -100, -200, -200], [-13, 100, -200, -200]]) {
      const state = game(x, z);
      const own = leave(state, carX, carZ);
      if (z === 100) Object.assign(state.players[0], { x: HOME.x, z: HOME.z + 10 });
      run(state);
      assert.ok(!at(own, HOME), `${x} ${z}`);
    }
  });

  test('with another car on the first place it takes the second one', () => {
    const state = game();
    const other = Object.assign(createCar(HOME, 'sedan', 1), { role: 'parked', own: false });
    state.cars.push(other);
    const own = leave(state, -200, -200);
    run(state);
    assert.ok(at(own, spots[1]), `${own.x} ${own.z}`);
  });

  test('the traffic never takes it away, however many parked cars there are', () => {
    const state = game();
    const own = leave(state, 130, 100);
    for (let i = 0; i < 6; i++) state.cars.push(Object.assign(createCar({ x: -300 - i * 8, z: -300, heading: 0 }, 'sedan', 1), { role: 'parked', since: i + 1 }));
    run(state, 8);
    assert.equal(own.on, true);
    assert.ok(state.cars.filter((c) => c.on && c.role === 'parked' && !c.own && !c.golden).length <= config.traffic.parked);
  });

  test('caught beside it in another car: the police take him home, and his own car goes to its place', () => {
    const state = game();
    state.cars.push(createCar({ x: 100, z: 5.4, heading: 0 }, 'sedan', 1));
    const slot = state.cars.length - 1;
    Object.assign(state.players[0], { driving: true, car: slot, x: 100, z: 5.4 });
    const own = leave(state, city.garage.x, city.garage.z + 4);
    addChaos(state, config.chaos.stars[0]);
    Object.assign(state.chaos, { held: true, caughtAt: state.time - config.police.caught.hold });
    run(state, dt);
    assert.equal(state.chaos.homes, 1);
    assert.equal(own.on, true);
    assert.ok(at(own, HOME), `${own.x} ${own.z}`);
    assert.ok(at(state.cars[slot], city.garage));
  });
});
