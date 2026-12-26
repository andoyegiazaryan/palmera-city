import assert from 'node:assert/strict';
import test from 'node:test';
import { config } from '../../src/config.js';
import { forwardSpeed, stepCar } from '../../src/sim/car.js';
import { createGrid, pushOut } from '../../src/sim/collision.js';
import { advance } from '../../src/sim/world.js';
import { createCar, createInput } from '../../src/state.js';

const dt = config.step;
const worldOf = (solids = []) => ({ grid: createGrid(solids, 10), groundHeight: () => 0 });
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
  const state = { time: 0, players: [{ car: 0 }], cars: [createCar(spawn)] };
  const left = advance(state, createInput(), worldOf(), 10);
  assert.ok(Math.abs(state.time - 5 * dt) < 1e-9);
  assert.ok(left < dt);
});
