import assert from 'node:assert/strict';
import test from 'node:test';
import { config } from '../../src/config.js';
import { forwardSpeed, stepCar } from '../../src/sim/car.js';
import { pushOut } from '../../src/sim/collision.js';
import { advance, createWorld, stepWorld } from '../../src/sim/world.js';
import { createCar, createInput, createState } from '../../src/state.js';

const dt = config.step;
const road = { from: [0, -200], to: [0, 200], width: 12 };
const worldOf = (solids = [], more = {}) => createWorld({ solids, blocks: [], roads: [road], ...more });
const emptyState = (more = {}) => ({ time: 0, smashed: 0, smash: [], players: [{ car: 0 }], cars: [createCar(spawn)], ...more });
const spawn = { x: 0, z: 0, heading: 0 };
function drive(car, input, world, seconds, check) {
  for (let i = 0; i < seconds / dt; i++) { stepCar(car, input, world, dt); check?.(car); }
}

test('top speed in about 3 seconds, and never more', () => {
  const car = createCar(spawn);
  let time = 0;
  while (forwardSpeed(car) < 29 && time < 9) { stepCar(car, { steer: 0, gas: true }, worldOf(), dt); time += dt; }
  assert.ok(time > 2.4 && time < 3.6, `${time}`);
  drive(car, { steer: 0, gas: true }, worldOf(), 5);
  assert.ok(forwardSpeed(car) <= 30);
});

test('brake stops the car and then reverses it', () => {
  const car = createCar(spawn);
  drive(car, { steer: 0, gas: true }, worldOf(), 3);
  drive(car, { steer: 0, brake: true }, worldOf(), 5);
  assert.ok(Math.abs(forwardSpeed(car) + config.car.reverseSpeed) < 0.1);
});

test('steering right turns right, and is softer at high speed', () => {
  const slow = createCar(spawn);
  slow.vz = 5;
  drive(slow, { steer: 1 }, worldOf(), 0.5);
  assert.ok(slow.x < 0, 'right is -x when looking along +z');
  const radius = (speed) => {
    const car = createCar(spawn);
    car.vz = speed;
    drive(car, { steer: 1, gas: true }, worldOf(), 0.5);
    const before = car.heading;
    drive(car, { steer: 1, gas: true }, worldOf(), 0.2);
    return (Math.hypot(car.vx, car.vz) * 0.2) / Math.abs(car.heading - before);
  };
  assert.ok(radius(28) > radius(4) * 3);
});

test('never goes through a wall, at any angle, and never gets a broken position', () => {
  const wall = { x: 0, z: 30, w: 60, d: 2, angle: 0 };
  for (let degrees = -80; degrees <= 80; degrees += 10) {
    const car = createCar({ x: 0, z: 0, heading: (degrees * Math.PI) / 180 });
    car.vx = Math.sin(car.heading) * 30;
    car.vz = Math.cos(car.heading) * 30;
    drive(car, { steer: 0, gas: true }, worldOf([wall]), 4, (c) => {
      assert.ok(Number.isFinite(c.x + c.z + c.heading));
      if (Math.abs(c.x) < 29) assert.ok(c.z < 30, `through the wall at ${degrees}`);
    });
  }
});

test('slides along a wall instead of stopping dead', () => {
  const car = createCar({ x: 0, z: 0, heading: 0.35 });
  car.vx = Math.sin(0.35) * 20;
  car.vz = Math.cos(0.35) * 20;
  drive(car, { steer: 0, gas: true }, worldOf([{ x: 6, z: 100, w: 2, d: 300, angle: 0 }]), 2);
  assert.ok(car.vz > 15, `${car.vz}`);
});

test('pushes a circle out of turned boxes and round posts', () => {
  const out = {};
  assert.ok(pushOut({ x: 0, z: 0, w: 4, d: 4, angle: Math.PI / 4 }, 0, 3, 1, out));
  assert.ok(Math.abs(Math.hypot(out.nx, out.nz) - 1) < 1e-9);
  assert.ok(!pushOut({ x: 0, z: 0, w: 4, d: 1, angle: 0 }, 0, 3, 1, out));
  assert.ok(pushOut({ x: 0, z: 0, r: 0.3 }, 1, 0, 1, out));
  assert.equal(out.nx, 1);
});

test('at most 5 steps per frame, the rest of the time is dropped', () => {
  const state = emptyState();
  const left = advance(state, createInput(), worldOf(), 10);
  assert.ok(Math.abs(state.time - 5 * dt) < 1e-9);
  assert.ok(left < dt);
});

test('a ramp makes the car jump, and it lands on its wheels', () => {
  const ramp = { x: 0, z: 40, w: 6, d: 8, h: 1.4, angle: 0 };
  const world = worldOf([], { ramps: [ramp] });
  const car = createCar(spawn);
  let highest = 0;
  let flying = 0;
  drive(car, { steer: 0, gas: true }, world, 6, (c) => {
    highest = Math.max(highest, c.y);
    if (c.air) flying += dt;
    assert.ok(c.y >= 0);
  });
  assert.ok(highest > 1.5, `height ${highest}`);
  assert.ok(flying > 0.5 && flying < 2, `air time ${flying}`);
  assert.equal(car.air, false);
  assert.equal(car.y, 0);
});

test('stuck for 3 seconds with gas moves the car back to the road', () => {
  const box = [{ x: 30, z: 4, w: 12, d: 2, angle: 0 }, { x: 30, z: -4, w: 12, d: 2, angle: 0 }, { x: 26, z: 0, w: 2, d: 8, angle: 0 }, { x: 34, z: 0, w: 2, d: 8, angle: 0 }];
  const car = createCar({ x: 30, z: 0, heading: 0 });
  drive(car, { steer: 0, gas: true }, worldOf(box), 2);
  assert.equal(car.rescues, 0);
  drive(car, { steer: 0, gas: true }, worldOf(box), 3);
  assert.equal(car.rescues, 1);
  assert.ok(Math.abs(car.x) < 6);
  // Standing still without gas is not stuck.
  const parked = createCar(spawn);
  drive(parked, { steer: 0 }, worldOf(), 8);
  assert.equal(parked.rescues, 0);
});

const smashCity = { spawn, smash: [{ kind: 'cone', x: 0, z: 20 }, { kind: 'can', x: 0.5, z: 26 }] };

test('smashed things fly away, land, and return after 60 seconds out of view', () => {
  const state = createState(smashCity);
  const world = worldOf();
  const input = { ...createInput(), gas: true };
  for (let i = 0; i < 3 / dt; i++) stepWorld(state, input, world, dt);
  assert.equal(state.smashed, 2);
  const cone = state.smash[0];
  assert.ok(cone.z > 21 && cone.away >= 0);
  assert.ok(forwardSpeed(state.cars[0]) > 25, 'small things hardly slow the car');
  // Close by it stays broken, however long it takes.
  Object.assign(state.cars[0], { x: 20, z: 20, vx: 0, vz: 0 });
  input.gas = false;
  for (let i = 0; i < 65 / dt; i++) stepWorld(state, input, world, dt);
  assert.ok(cone.away > 60);
  assert.ok(cone.y >= 0 && cone.y < 0.5 && cone.vx === 0, 'lies still on the ground');
  Object.assign(state.cars[0], { x: 0, z: -150 });
  stepWorld(state, input, world, dt);
  assert.equal(cone.away, -1);
  assert.deepEqual([cone.x, cone.z, cone.tilt], [0, 20, 0]);
});

test('every smashable kind in the city has its numbers', async () => {
  const { city } = await import('../../src/data/city.js');
  for (const s of city.smash ?? []) assert.ok(config.smash.kinds[s.kind], s.kind);
});
