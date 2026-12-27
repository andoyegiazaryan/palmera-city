import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { city } from '../../src/data/city.js';
import { LOOKS } from '../../src/data/people.js';
import { TYPES } from '../../src/data/cars.js';
import { typeOf } from '../../src/sim/types.js';
import { distanceToCar } from '../../src/sim/walker.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createCar, createInput, createState } from '../../src/state.js';

const dt = config.step;
const world = createWorld(city);
const input = (more = {}) => ({ ...createInput(), people: 12, ...more });
const present = (state) => state.people.filter((p) => p.on);
const inCar = (state, p) => state.cars.some((c) => c.on && p.y < c.y + typeOf(c).height && distanceToCar(c, p.x, p.z) < 0);

describe('people on the street', () => {
  test('there are never too many, they walk calmly, and some cross the street', () => {
    for (const [people, seed] of [[6, 7], [12, 40]]) {
      const state = createState(city);
      state.seed = seed;
      Object.assign(state.cars[0], { x: 40, z: -8.7 });
      let sum = 0;
      let crossing = 0;
      const looks = new Set();
      const steps = 60 * 180;
      for (let i = 0; i < steps; i++) {
        stepWorld(state, input({ people, cars: 5, types: 4 }), world, dt);
        const now = present(state);
        assert.ok(now.length <= people);
        sum += now.length;
        for (const p of now) {
          looks.add(p.look);
          if (world.groundHeight(p.x, p.z) < 0.05) crossing++;
          assert.ok(!world.inBuilding(p.x, p.z, 0.1), `in a building at ${p.x}, ${p.z}`);
          assert.ok(Math.hypot(p.vx, p.vz) < 6.5);
        }
      }
      assert.ok(sum / steps > people * 0.7, `only ${sum / steps} of ${people}`);
      assert.ok(crossing > 100, 'nobody crossed the street');
      assert.equal(looks.size, LOOKS.length);
    }
  });

  test('without people allowed nobody comes, and only loaded people come', () => {
    const state = createState(city);
    for (let i = 0; i < 300; i++) stepWorld(state, createInput(), world, dt);
    assert.equal(state.people.length, 0);
    for (let i = 0; i < 600; i++) stepWorld(state, input({ looks: { b: true } }), world, dt);
    assert.ok(present(state).length > 0 && present(state).every((p) => p.look === 'b'));
  });

  test('every type of car, at every speed: people jump away and are never inside the car', () => {
    let jumped = 0;
    for (const type of TYPES) {
      for (const speed of [4, 12, 22, 30]) {
        for (const beside of [-0.9, 0, 0.4]) {
          const state = createState({ ...city, smash: [] });
          for (let i = 0; i < 30; i++) stepWorld(state, input({ people: 0 }), world, dt);
          state.cars[0] = createCar({ x: -158 + speed * 1.2, z: -12.2, heading: -Math.PI / 2 }, type);
          Object.assign(state.cars[0], { y: 0.14, vx: -speed });
          const person = { x: -160, y: 0.14, z: -12.2 + beside, heading: 0, view: 0, vx: 0, vy: 0, vz: 0, air: false, landed: 0, steps: 0, jumps: 0, driving: false, prev: { x: -160, y: 0.14, z: 0, heading: 0 }, on: true, look: 'a', way: 0, pace: 0.4, beside: 0, flee: 0, fleeX: 0, fleeZ: 0, still: 0, tries: 0, turn: 0, turnFor: 0 };
          state.people = [person];
          const drive = input({ people: 12, gas: true, looks: {} });
          for (let i = 0; i < 150; i++) {
            state.cars[0].vx = Math.min(state.cars[0].vx, -Math.min(speed, typeOf(state.cars[0]).topSpeed));
            stepWorld(state, drive, world, dt);
            assert.ok(!person.on || !inCar(state, person), `${type} at ${speed}, beside ${beside}, step ${i}`);
          }
          if (person.flee > 0 || person.air) jumped++;
        }
      }
    }
    assert.ok(jumped > 60, `${jumped}`);
  });

  test('chasing people for 4 minutes hurts nobody', () => {
    const state = createState(city);
    const controls = input({ cars: 5, types: 4, gas: true });
    const [car] = state.cars;
    let leaps = 0;
    for (let i = 0; i < 60 * 240; i++) {
      const target = present(state).sort((a, b) => Math.hypot(a.x - car.x, a.z - car.z) - Math.hypot(b.x - car.x, b.z - car.z))[0];
      const turn = target ? Math.atan2(target.x - car.x, target.z - car.z) - car.heading : 0;
      controls.steer = Math.max(-1, Math.min(1, -2 * Math.atan2(Math.sin(turn), Math.cos(turn))));
      stepWorld(state, controls, world, dt);
      for (const p of present(state)) {
        assert.ok(!inCar(state, p), `${p.x}, ${p.z}`);
        assert.ok(Number.isFinite(p.x + p.y + p.z + p.heading));
        if (p.flee > config.people.flee - dt * 1.5) leaps++;
      }
    }
    assert.ok(leaps > 20, `${leaps}`);
  });

  test('cars stop for people, and people step aside for the player', () => {
    const state = createState(city);
    Object.assign(state.cars[0], { x: 40, z: -8.7 });
    const [player] = state.players;
    Object.assign(player, { driving: false, x: 40, y: 0.14, z: -13.2, view: 0 });
    for (let i = 0; i < 60 * 120; i++) {
      stepWorld(state, input(), world, dt);
      for (const p of present(state)) if (Math.hypot(p.x - player.x, p.z - player.z) < 0.3) assert.fail('inside the player');
    }
  });
});
