import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { TYPES, paintsOf, PAINTS } from '../../src/data/cars.js';
import { city } from '../../src/data/city.js';
import { forwardSpeed, stepCar } from '../../src/sim/car.js';
import { stepCrashes } from '../../src/sim/crash.js';
import { carType } from '../../src/sim/types.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createCar, createInput, createState } from '../../src/state.js';

const dt = config.step;
const world = createWorld(city);
const open = createWorld({ solids: [], blocks: [], roads: [] });
const input = (more = {}) => ({ ...createInput(), cars: 8, types: 4, ...more });
const others = (state) => state.cars.filter((c) => c.on && c.role === 'traffic');

describe('car types', () => {
  test('there are ten types, each with its numbers and paints', () => {
    assert.equal(TYPES.length, 10);
    assert.deepEqual([...TYPES].sort(), Object.keys(config.carTypes).sort());
    for (const type of TYPES) {
      const t = carType(type);
      assert.ok(paintsOf(type).length > 2 && paintsOf(type).every((i) => PAINTS[i]), type);
      assert.ok(Math.abs(t.circles[0] - t.radius - (t.middle - t.length / 2)) < 1e-9, type);
      assert.ok(Math.abs(t.circles.at(-1) + t.radius - (t.middle + t.length / 2)) < 1e-9, type);
      for (let i = 1; i < t.circles.length; i++) assert.ok(t.circles[i] - t.circles[i - 1] < t.radius * 1.5, `${type} has a gap`);
    }
  });

  test('every type drives differently, and every one reaches its top speed', () => {
    const seen = new Set();
    for (const type of TYPES) {
      const car = createCar({ x: 0, z: 0, heading: 0 }, type);
      let time = 0;
      while (forwardSpeed(car) < carType(type).topSpeed - 1 && time < 9) { stepCar(car, { steer: 0, gas: true }, open, dt); time += dt; }
      assert.ok(time < 5, `${type}: ${time}`);
      seen.add(`${time.toFixed(1)} ${carType(type).topSpeed} ${carType(type).gripFast}`);
    }
    assert.equal(seen.size, TYPES.length);
  });

  test('no type goes through a wall or gets stuck in it', () => {
    const wall = createWorld({ solids: [{ x: 0, z: 30, w: 80, d: 1, angle: 0 }], blocks: [], roads: [] });
    for (const type of TYPES) {
      for (const angle of [0, 0.4, 1, -0.7]) {
        const car = createCar({ x: 0, z: 0, heading: angle }, type);
        car.vx = Math.sin(angle) * 30;
        car.vz = Math.cos(angle) * 30;
        for (let i = 0; i < 180; i++) { stepCar(car, { steer: 0, gas: true }, wall, dt); if (Math.abs(car.x) < 39) assert.ok(car.z < 30, `${type} at ${angle}`); }
      }
    }
  });
});

describe('cars push each other', () => {
  const crash = (a, b, speed) => {
    const state = { cars: [createCar({ x: 0, z: 0, heading: 0 }, a), createCar({ x: 0.4, z: 9, heading: 0 }, b)] };
    state.cars[0].vz = speed;
    for (let i = 0; i < 90; i++) { for (const c of state.cars) stepCar(c, { steer: 0 }, open, dt); stepCrashes(state); }
    return state.cars;
  };
  test('a hit moves both cars, and they never stay inside each other', () => {
    for (const speed of [8, 14, 30]) {
      const [a, b] = crash('sports', 'sedan', speed);
      assert.ok(b.vz > 0.1 || b.z > 9.5, `${speed}`);
      assert.ok(a.z < b.z, 'not driven through');
      const before = [a.x, a.z, b.x, b.z];
      stepCrashes({ cars: [a, b] });
      assert.ok(Math.hypot(a.x - before[0], a.z - before[1]) < 0.02);
      assert.ok(Number.isFinite(a.heading + b.heading));
    }
  });
  test('a truck moves less than a small car', () => {
    const [, truck] = crash('hatch', 'truck', 15);
    const [, small] = crash('truck', 'hatch', 15);
    assert.ok(small.z - 9 > (truck.z - 9) * 2, `${small.z}, ${truck.z}`);
  });
  test('a car in the air flies over another one', () => {
    const cars = [createCar({ x: 0, z: 0, heading: 0 }), createCar({ x: 0, z: 1, heading: 0 }, 'sedan')];
    cars[0].y = 2;
    stepCrashes({ cars });
    assert.equal(cars[1].z, 1);
  });
});

describe('traffic', () => {
  test('without cars allowed nothing comes, and there are never too many cars or types', () => {
    const none = createState(city);
    for (let i = 0; i < 600; i++) stepWorld(none, createInput(), world, dt);
    assert.equal(none.cars.filter((c) => !c.golden).length, 1);          // the golden car of the secrets is always there
    for (const [cars, types] of [[5, 4], [8, 6]]) {
      const state = createState(city);
      let most = 0;
      let kinds = 0;
      const all = new Set();
      for (let i = 0; i < 60 * 150; i++) {
        stepWorld(state, input({ cars, types }), world, dt);
        most = Math.max(most, others(state).length);
        const now = new Set([...state.traffic.types, ...state.cars.filter((c) => c.on).map((c) => c.type)]);
        kinds = Math.max(kinds, now.size);
        now.forEach((t) => all.add(t));
      }
      assert.equal(most, cars);
      assert.equal(kinds, types);
      assert.ok(all.size >= types + 1, `only ${all.size} types in 150 seconds`);
      assert.ok(state.cars.length <= cars + 4);
    }
  });

  test('cars stay on the right side of the road, keep moving and do not crash, for 4 minutes', () => {
    for (const seed of [7, 99, 5000]) {
      const state = createState(city);
      state.seed = seed;
      Object.assign(state.cars[0], { x: 40, z: -8.7 });              // at the curb, out of the way
      let steps = 0;
      let still = 0;
      let worst = 0;
      for (let i = 0; i < 60 * 240; i++) {
        stepWorld(state, input(), world, dt);
        for (const car of others(state)) {
          steps++;
          assert.ok(world.groundHeight(car.x, car.z) < 0.1, `on the sidewalk at ${car.x}, ${car.z}`);
          assert.ok(car.shock <= 0, `crash at ${car.x}, ${car.z}`);
          if (Math.hypot(car.vx, car.vz) < 0.3) still++;
          worst = Math.max(worst, car.lost);
          const e = world.roads.edges[car.edge];
          const s = (car.x - e.x) * e.dx + (car.z - e.z) * e.dz;
          if (s > 22 && s < e.length - 16) assert.ok((car.x - e.x) * -e.dz + (car.z - e.z) * e.dx > 0.4, `wrong side at ${car.x}, ${car.z}`);
        }
      }
      assert.ok(still / steps < 0.25, `${still / steps}`);
      assert.ok(worst < 12, `stuck for ${worst} s`);
    }
  });

  test('new cars do not appear in front of the player', () => {
    const state = createState(city);
    let known = new Set();
    for (let i = 0; i < 60 * 120; i++) {
      const { rescues } = state.cars[0];
      stepWorld(state, input({ gas: i % 300 < 200 }), world, dt);
      const [player] = state.cars;
      // A rescued car is suddenly somewhere else, maybe closer to a new car.
      if (player.rescues > rescues) { known = new Set(others(state)); continue; }
      for (const car of others(state)) {
        if (known.has(car) || state.time < 1.1) continue;
        const d = Math.hypot(car.x - player.x, car.z - player.z);
        assert.ok(d > 44, `${d}`);
      }
      known = new Set(others(state));
    }
  });

  test('the streets around the player are full, also far from the middle and while driving fast', () => {
    for (const [x, z] of [[0, 0], [-city.size, 300], [city.size, -city.size], [360, 360]]) {
      const state = createState({ ...city, smash: [] });
      const [car] = state.cars;
      Object.assign(car, { x, z });
      let [cars, people, steps] = [0, 0, 0];
      let way = -1;
      for (let i = 0; i < 60 * 60; i++) {
        // Up and down a street at 25 m/s.
        if (Math.abs(car.z + (way * 25) / 60) > city.size) way = -way;
        Object.assign(car, { x: x - 5.4 * way, z: car.z + (way * 25) / 60, heading: way > 0 ? 0 : Math.PI, vx: 0, vz: way * 25 });
        stepWorld(state, input({ cars: 5, people: 6 }), world, dt);
        if (i < 600) continue;
        steps++;
        cars += others(state).length;
        people += state.people.filter((p) => p.on).length;
      }
      assert.ok(cars / steps > 3.2, `${(cars / steps).toFixed(1)} cars at ${x}, ${z}`);
      assert.ok(people / steps > 2.5, `${(people / steps).toFixed(1)} people at ${x}, ${z}`);
    }
  });

  test('cars stop for somebody on foot, and drive around a car that stands in the lane', () => {
    const state = createState(city);
    const [player] = state.players;
    Object.assign(state.cars[0], { x: 100, z: 100 });
    Object.assign(player, { driving: false, x: 60, z: -5.4, view: 0 });
    let closest = Infinity;
    for (let i = 0; i < 60 * 90; i++) {
      stepWorld(state, input(), world, dt);
      Object.assign(player, { x: 60, z: -5.4 });
      for (const car of others(state)) closest = Math.min(closest, Math.hypot(car.x - 60, car.z + 5.4));
    }
    assert.ok(closest > 1.4 && closest < 30, `${closest}`);
    const blocked = createState(city);
    Object.assign(blocked.cars[0], { x: 60, z: -5.4, heading: -Math.PI / 2 });
    let worst = 0;
    for (let i = 0; i < 60 * 180; i++) { stepWorld(blocked, input(), world, dt); for (const car of others(blocked)) worst = Math.max(worst, car.lost); }
    assert.ok(worst < 16, `waited ${worst} s`);
    assert.ok(Math.hypot(blocked.cars[0].x - 60, blocked.cars[0].z + 5.4) < 0.5, 'nobody pushed the player');
  });

  test('the player can take any car, and only the last two cars that he left stay', () => {
    const state = createState(city);
    const [player] = state.players;
    const controls = input();
    const taken = new Set();
    for (let round = 0; round < 12; round++) {
      for (let i = 0; i < 60 * 3; i++) stepWorld(state, controls, world, dt);
      controls.actions++;
      for (let i = 0; i < 60 * 2; i++) stepWorld(state, controls, world, dt);
      assert.equal(player.driving, false);
      for (let i = 0; i < 600 && !others(state).length; i++) stepWorld(state, controls, world, dt);
      const next = others(state)[round % others(state).length];
      Object.assign(next, { vx: 0, vz: 0 });
      Object.assign(player, { x: next.x + Math.cos(next.heading) * 1.5, z: next.z - Math.sin(next.heading) * 1.5, y: next.y, vx: 0, vz: 0 });
      stepWorld(state, controls, world, dt);
      controls.actions++;
      for (let i = 0; i < 5; i++) stepWorld(state, controls, world, dt);
      assert.equal(player.driving, true, `round ${round}, the car is at ${next.x.toFixed(0)}, ${next.y.toFixed(1)}, ${next.z.toFixed(0)}`);
      assert.equal(state.cars[player.car].role, 'player');
      assert.ok(state.cars[player.car].on);
      taken.add(state.cars[player.car].type);
      assert.ok(state.cars.filter((c) => c.on && c.role === 'player').length === 1);
    }
    for (let i = 0; i < 60 * 5; i++) stepWorld(state, controls, world, dt);
    assert.ok(state.cars.filter((c) => c.on && c.role === 'parked' && !c.golden).length <= 3);
    assert.ok(taken.size >= 3);
  });

  test('wild driving through traffic breaks nothing', () => {
    const state = createState(city);
    let seed = 21;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const controls = input();
    for (let i = 0; i < 60 * 240; i++) {
      if (i % 40 === 0) Object.assign(controls, { steer: rnd() * 2 - 1, gas: rnd() < 0.8, brake: rnd() < 0.15 });
      stepWorld(state, controls, world, dt);
      for (const car of state.cars) {
        if (!car.on) continue;
        assert.ok(Number.isFinite(car.x + car.y + car.z + car.heading));
        assert.ok(!world.inBuilding(car.x, car.z, 0), `${car.type} in a building`);
        assert.ok(Math.hypot(car.vx, car.vz) < 45);
      }
    }
  });
});
