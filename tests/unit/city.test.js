import assert from 'node:assert/strict';
import test from 'node:test';
import { config } from '../../src/config.js';
import { city } from '../../src/data/city.js';
import { findDeepest } from '../../src/sim/collision.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createInput, createState } from '../../src/state.js';

const world = createWorld(city);

test('the car starts on the road and touches nothing', () => {
  const { x, z, heading } = city.spawn;
  for (const at of config.car.circles) {
    assert.ok(!findDeepest(world.grid, x + Math.sin(heading) * at, z + Math.cos(heading) * at, config.car.radius, {}));
  }
  assert.equal(world.groundHeight(x, z), 0);
  assert.equal(world.groundHeight(30, -30), config.world.curb);
});

test('wild driving never leaves the corner and never ends inside a wall', () => {
  let seed = 3;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let run = 0; run < 12; run++) {
    const state = createState(city);
    const input = createInput();
    const car = state.cars[0];
    let moved = 0;
    for (let i = 0; i < 60 * 60; i++) {
      if (i % 40 === 0) {
        input.steer = rnd() * 2 - 1;
        input.gas = rnd() < 0.8;
        input.brake = !input.gas && rnd() < 0.8;
      }
      stepWorld(state, input, world, config.step);
      moved += Math.hypot(car.vx, car.vz) * config.step;
      assert.ok(car.x > -72 && car.x < 69 && Math.abs(car.z) < 73, `left the corner at ${car.x.toFixed(1)}, ${car.z.toFixed(1)}`);
      for (const b of city.buildings) {
        assert.ok(Math.abs(car.x - b.x) > b.w / 2 || Math.abs(car.z - b.z) > b.d / 2, 'inside a building');
      }
    }
    assert.ok(moved > 100, `stuck after ${moved.toFixed(0)} m in run ${run}`);
  }
});
