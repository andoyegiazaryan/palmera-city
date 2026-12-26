import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { city } from '../../src/data/city.js';
import { place } from '../../src/data/place.js';
import { findDeepest } from '../../src/sim/collision.js';
import { createWorld, rampHeight, stepWorld } from '../../src/sim/world.js';
import { createInput, createState } from '../../src/state.js';

const world = createWorld(city);
const free = (x, z, heading) => config.car.circles.every((at) => !findDeepest(world.grid, x + Math.sin(heading) * at, z + Math.cos(heading) * at, config.car.radius, {}));

test('the car starts on the road and touches nothing', () => {
  assert.ok(free(city.spawn.x, city.spawn.z, city.spawn.heading));
  assert.equal(world.groundHeight(city.spawn.x, city.spawn.z), 0);
  assert.equal(world.groundHeight(30, -30), config.world.curb);
});

test('all roads are free, so a rescued car never lands in something', () => {
  for (const { from, to } of city.roads) {
    for (let i = 0; i <= 60; i++) {
      const [x, z] = [from[0] + ((to[0] - from[0]) * i) / 60, from[1] + ((to[1] - from[1]) * i) / 60];
      const spot = world.nearestRoad(x, z, i);
      assert.ok(free(spot.x, spot.z, spot.heading), `${spot.x}, ${spot.z}`);
    }
  }
});

test('nothing stands in a building or on top of a ramp', () => {
  const things = [...city.palms, ...city.trees, ...city.lamps].map(([x, z]) => ({ what: 'plant or lamp', x, z }))
    .concat(city.props.map((p) => ({ what: p.model, ...p })), city.smash.map((s) => ({ what: s.kind, ...s })), city.pools.map((p) => ({ what: 'pool', ...p })));
  const bad = [];
  for (const t of things) {
    if (world.inBuilding(t.x, t.z, 0.2)) bad.push(`${t.what} in a building at ${t.x.toFixed(1)}, ${t.z.toFixed(1)}`);
    if (city.ramps.some((r) => rampHeight(r, t.x, t.z) >= 0)) bad.push(`${t.what} on a ramp at ${t.x.toFixed(1)}, ${t.z.toFixed(1)}`);
  }
  for (const [i, a] of city.buildings.entries()) {
    for (const b of city.buildings.slice(i + 1)) {
      if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.z - b.z) < (a.d + b.d) / 2) bad.push(`buildings overlap at ${a.x}, ${a.z} and ${b.x}, ${b.z}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('every ramp has a free run-up and throws the car into the air', () => {
  for (const ramp of city.ramps) {
    const state = createState({ ...city, smash: [] });
    const car = state.cars[0];
    const back = ramp.d / 2 + 10;
    Object.assign(car, { x: ramp.x - Math.sin(ramp.angle) * back, z: ramp.z - Math.cos(ramp.angle) * back, heading: ramp.angle });
    car.vx = Math.sin(ramp.angle) * 15;
    car.vz = Math.cos(ramp.angle) * 15;
    let highest = 0;
    for (let i = 0; i < 180; i++) {
      stepWorld(state, { ...createInput(), gas: true }, world, config.step);
      highest = Math.max(highest, car.y);
    }
    assert.ok(highest > ramp.h, `ramp at ${ramp.x}, ${ramp.z}: ${highest.toFixed(2)} m`);
  }
});

test('wild driving never leaves the city and never ends inside a building', () => {
  let seed = 3;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let run = 0; run < 12; run++) {
    const state = createState(city);
    const input = createInput();
    const car = state.cars[0];
    let moved = 0;
    let still = 0;
    for (let i = 0; i < 60 * 60; i++) {
      if (i % 40 === 0) {
        input.steer = rnd() * 2 - 1;
        input.gas = rnd() < 0.8;
        input.brake = !input.gas && rnd() < 0.8;
      }
      stepWorld(state, input, world, config.step);
      const speed = Math.hypot(car.vx, car.vz);
      moved += speed * config.step;
      still = input.gas && speed < 0.4 ? still + config.step : 0;
      assert.ok(still < 3.2, 'the rescue did not work');
      assert.ok(car.x > -136 && car.x < 131 && Math.abs(car.z) < 131, `left the city at ${car.x.toFixed(1)}, ${car.z.toFixed(1)}`);
      assert.ok(!world.inBuilding(car.x, car.z, 0), 'inside a building');
    }
    assert.ok(moved > 200, `only ${moved.toFixed(0)} m in run ${run}`);
  }
});

test('a design gives the same block wherever it stands', () => {
  const designs = {
    a: {
      block: { w: 100, d: 100, corner: 5 }, ground: { x0: -60, z0: -60, x1: 60, z1: 60 }, look: 3,
      buildings: [{ style: 'plaster', x: 10, z: -20, w: 10, d: 12, floors: 2 }], walls: [{ from: [0, 0], to: [10, 0], height: 1 }],
      palms: [[-40, 5, 1, 2]], smash: [{ kind: 'cone', x: 0, z: 30 }, { kind: 'cone', x: 0, z: 55 }],
    },
  };
  const two = place({ spawn: city.spawn, roads: [], designs, layout: [{ id: 'one', design: 'a', x: 0, z: 0 }, { id: 'two', design: 'a', x: 120, z: 240 }] });
  const [one, other] = two.pieces;
  assert.deepEqual([other.buildings[0].x, other.buildings[0].z, other.buildings[0].look], [130, 220, one.buildings[0].look]);
  assert.deepEqual(other.walls[0], { from: [120, 240], to: [130, 240], height: 1 });
  assert.deepEqual(other.palms[0], [80, 245, 1, 2]);
  assert.deepEqual(two.smash.map((s) => s.y), [config.world.curb, 0, config.world.curb, 0]);
  assert.equal(two.solids.length, one.solids.length * 2);
  assert.deepEqual(designs.a.buildings[0].x, 10, 'the design itself is not changed');
  const state = createState(two);
  assert.deepEqual(state.smashGroups.map((g) => [g.piece, g.from, g.to]), [['one', 0, 2], ['two', 2, 4]]);
});

test('no two pieces of ground overlap, and every road lies on one', () => {
  for (const { from, to } of city.roads) {
    for (let t = 0.02; t < 1; t += 0.02) {
      const [x, z] = [from[0] + (to[0] - from[0]) * t + 1, from[1] + (to[1] - from[1]) * t + 1];
      const under = city.pieces.filter(({ ground: g }) => x > g.x0 && x < g.x1 && z > g.z0 && z < g.z1);
      assert.equal(under.length, 1, `${x}, ${z}: ${under.map((p) => p.id)}`);
    }
  }
});

test('nothing solid stands on a road', () => {
  for (const { from, to } of city.roads) {
    for (let i = 0; i <= 240; i++) {
      const [x, z] = [from[0] + ((to[0] - from[0]) * i) / 240, from[1] + ((to[1] - from[1]) * i) / 240];
      assert.ok(!findDeepest(world.grid, x, z, 5, {}), `${x}, ${z}`);
    }
  }
});

test('grass is grass, but not on its paths', () => {
  assert.equal(world.onGrass(-30, 30), true);
  assert.equal(world.onGrass(-60, 30), false);
  assert.equal(world.onGrass(0, 0), false);
});
