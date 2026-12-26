import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { city } from '../../src/data/city.js';
import { clear, enemies, findTarget, nextWeapon, solidAt } from '../../src/sim/combat.js';
import { createDrone } from '../../src/sim/drones.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createCar, createInput, createState, createWalker } from '../../src/state.js';

const dt = config.step;
const world = createWorld(city);
const c = config.combat;
const input = (more = {}) => ({ ...createInput(), ...more });

// On foot in the middle of a street, looking along +x.
function onFoot(x = 20, z = 0, view = Math.PI / 2) {
  const state = createState(city);
  Object.assign(state.cars[0], { x: 200, z: 0 });
  Object.assign(state.players[0], { driving: false, x, z, y: 0, view, heading: view, rest: 0 });
  Object.assign(state.players[0].prev, { x, y: 0, z, heading: view, view });
  return state;
}
function person(x, z, y = 0) {
  return { ...createWalker(x, y, z, 0), on: true, look: 'a', way: 0, pace: 0, beside: 0, flee: 0, fleeX: 0, fleeZ: 0, still: 0, tries: 0, turn: 0, turnFor: 0 };
}
function drone(state, x, z, y = 4) {
  state.drones.push(createDrone(x, y, z));
  return state.drones.at(-1);
}
const run = (state, how, seconds, each) => { for (let i = 0; i < seconds / dt; i++) { stepWorld(state, how, world, dt); each?.(i); } };
let seed = 5;
const next = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

describe('people are never a target', () => {
  test('with only people around, no weapon finds a target', () => {
    for (const weapon of Object.keys(c.weapons)) {
      for (let a = 0; a < 16; a++) {
        const state = onFoot(20, 0, (a * Math.PI) / 8);
        state.players[0].weapon = weapon;
        for (let i = 0; i < 12; i++) state.people.push(person(20 + Math.sin(i / 2) * (1 + i), Math.cos(i / 2) * (1 + i)));
        assert.equal(findTarget(state, state.players[0], world), -1);
      }
    }
  });

  test('a drone is chosen, also when a person is nearer and right in the line', () => {
    const state = onFoot();
    state.people.push(person(23, 0));
    const d = drone(state, 32, 0);
    assert.equal(enemies(state)[findTarget(state, state.players[0], world)], d);
  });

  test('the list of enemies never holds a person', () => {
    const state = onFoot();
    state.people.push(person(23, 0));
    drone(state, 30, 0);
    for (const e of enemies(state)) assert.ok(!state.people.includes(e) && !state.players.includes(e));
  });

  test('shots through people change nothing: the same game with and without shooting', () => {
    for (const weapon of Object.keys(c.weapons)) {
      for (let round = 0; round < 6; round++) {
        const make = () => {
          const state = onFoot();
          state.players[0].weapon = weapon;
          for (let i = 0; i < 8; i++) state.people.push(person(21.5 + i * 1.6, (i % 3) * 0.12 - 0.12));
          return state;
        };
        const [quiet, loud] = [make(), make()];
        quiet.seed = loud.seed = 100 + round;
        const more = { people: 12 };
        for (let i = 0; i < 60 * 6; i++) {
          stepWorld(quiet, input(more), world, dt);
          stepWorld(loud, input({ ...more, fire: true }), world, dt);
        }
        assert.ok(loud.combat.fired > 15, `${loud.combat.fired}`);
        assert.deepEqual(loud.people, quiet.people);
      }
    }
  });

  test('wild shooting in the city: no shot ever follows a person, and nobody on the street is touched', () => {
    const state = onFoot();
    const how = input({ people: 12, drones: 1, cars: 3, types: 3 });
    let shots = 0;
    for (let i = 0; i < 60 * 90; i++) {
      if (i % 40 === 0) Object.assign(how, { fire: next() < 0.8, moveX: next() * 2 - 1, moveY: next() * 2 - 1, turned: how.turned + (next() - 0.5) * 500 });
      stepWorld(state, how, world, dt);
      for (const s of state.combat.shots) {
        if (!s.on) continue;
        shots++;
        if (s.target >= 0) assert.ok(state.drones[s.target]);
      }
      for (const p of state.combat.splats) assert.ok(['wall', 'ground', 'car', 'drone', null].includes(p.on));
      for (const p of state.people) assert.ok(!('hits' in p) && !('down' in p));
    }
    assert.ok(shots > 1000, `${shots}`);
  });
});

describe('aiming', () => {
  test('only in front, only within 25 m, and never through a wall', () => {
    const state = onFoot();
    const [p] = state.players;
    const d = drone(state, 30, 0);
    assert.equal(findTarget(state, p, world), 0);
    p.view = -Math.PI / 2;
    assert.equal(findTarget(state, p, world), -1, 'behind the player');
    p.view = Math.PI / 2 + c.cone * 0.95;
    assert.equal(findTarget(state, p, world), 0, 'at the edge');
    p.view = Math.PI / 2;
    d.x = 20 + c.weapons.paint.range + 1;
    assert.equal(findTarget(state, p, world), -1, 'too far');
    // On the other side of a building.
    const b = city.buildings.find((one) => one.w < 18 && one.d > 8 && !solidAt(world, one.x - one.w / 2 - 2, 1.5, one.z) && !solidAt(world, one.x + one.w / 2 + 2, 4, one.z));
    Object.assign(p, { x: b.x - b.w / 2 - 2, z: b.z });
    Object.assign(d, { x: b.x + b.w / 2 + 2, z: b.z, y: 4 });
    assert.equal(clear(world, p.x, 1.5, p.z, d.x, d.y, d.z), false);
    assert.equal(findTarget(state, p, world), -1, 'behind a building');
  });

  test('the nearest one is chosen, and it does not jump between two', () => {
    const state = onFoot();
    const [p] = state.players;
    drone(state, 34, 2);
    drone(state, 28, -2);
    assert.equal(p.target = findTarget(state, p, world), 1);
    state.drones[0].x = 27;
    assert.equal(findTarget(state, p, world), 1, 'only a little nearer');
    state.drones[0].x = 23;
    assert.equal(findTarget(state, p, world), 0);
  });

  test('he turns to the target and shoots 5 times a second', () => {
    const state = onFoot(20, 0, Math.PI / 2);
    const [p] = state.players;
    p.heading = p.prev.heading = -Math.PI / 2;
    drone(state, 32, 6);
    state.drones[0].hits = -1000;
    run(state, input({ fire: true }), 3);
    const d = state.drones[0];
    assert.ok(Math.abs(Math.atan2(Math.sin(Math.atan2(d.x - p.x, d.z - p.z) - p.heading), Math.cos(Math.atan2(d.x - p.x, d.z - p.z) - p.heading))) < 0.12);
    assert.ok(p.shots >= 13 && p.shots <= 15, `${p.shots}`);
  });

  test('a tap that is shorter than a step still fires once, and nobody shoots in a car', () => {
    const state = onFoot();
    const how = input();
    run(state, how, 0.2);
    how.fires++;
    run(state, how, 1);
    assert.equal(state.players[0].shots, 1);
    state.players[0].driving = true;
    how.fires++;
    how.fire = true;
    run(state, how, 1);
    assert.equal(state.players[0].shots, 1);
    how.fire = false;
    state.players[0].driving = false;
    run(state, how, 1);
    assert.equal(state.players[0].shots, 1, 'a tap in the car is forgotten');
  });
});

describe('taking another weapon', () => {
  // Two more names, so the rules can be tested with any list of weapons.
  before(() => { for (const name of ['test-b', 'test-c']) c.weapons[name] = { ...c.weapons.paint }; });
  after(() => { for (const name of ['test-b', 'test-c']) delete c.weapons[name]; });
  const names = () => Object.keys(c.weapons);

  test('every tap takes the next one, and after the last one the first', () => {
    const state = onFoot();
    const how = input();
    const seen = [];
    for (let i = 0; i <= names().length; i++) {
      seen.push(state.players[0].weapon);
      how.swaps++;
      run(state, how, 0.1);
    }
    assert.deepEqual(seen, [...names(), names()[0]]);
  });

  test('a weapon that is not loaded yet is left out, and with only one nothing changes', () => {
    const first = names()[0];
    assert.equal(nextWeapon(first, { [first]: true, 'test-c': true }), 'test-c');
    assert.equal(nextWeapon('test-c', { [first]: true, 'test-c': true }), first);
    assert.equal(nextWeapon(first, { [first]: true }), first);
    assert.equal(nextWeapon(first, {}), first);
  });

  test('no shot comes right after it, then he goes on shooting', () => {
    const state = onFoot();
    const how = input({ fire: true });
    run(state, how, 1);
    how.swaps++;
    const { shots } = state.players[0];
    run(state, how, c.swapTime - 0.05);
    assert.equal(state.players[0].shots, shots);
    run(state, how, 0.5);
    assert.ok(state.players[0].shots > shots);
  });

  test('a tap in the car does nothing, also not later', () => {
    const state = onFoot();
    const [p] = state.players;
    p.driving = true;
    const { weapon } = p;
    const how = input({ swaps: 1 });
    run(state, how, 0.1);
    p.driving = false;
    run(state, how, 0.1);
    assert.equal(p.weapon, weapon);
  });
});

describe('shots', () => {
  test('a moving drone is hit while running, and shuts down after 4 hits', () => {
    let time = 0;
    let missed = 0;
    for (let round = 0; round < 12; round++) {
      const state = onFoot();
      state.flight.seed = 50 + round * 7;
      const how = input({ drones: 1 });
      run(state, how, 5);
      assert.ok(state.drones[0].on);
      Object.assign(how, { fire: true, moveX: Math.sin(round), moveY: Math.cos(round) });
      let t = 0;
      while (state.drones[0].down === 0 && t < 20) { stepWorld(state, how, world, dt); t += dt; }
      if (t >= 20) missed++;
      time += t;
      assert.ok(state.drones[0].hits <= config.drones.hits);
    }
    assert.ok(missed <= 1, `${missed} of 12 were never hit`);
    assert.ok(time / 12 < 6, `${time / 12} s on average`);
  });

  test('without a target the shot flies ahead and leaves paint on the ground', () => {
    const state = onFoot();
    run(state, input({ fires: 1 }), 2);
    const [p] = state.combat.splats;
    assert.equal(state.combat.painted, 1);
    assert.equal(p.on, 'ground');
    assert.ok(p.x > 32 && p.x < 65 && Math.abs(p.z) < 2, `${p.x}, ${p.z}`);
  });

  test('paint sticks to the outside of walls and to cars', () => {
    const b = city.buildings.find((one) => one.d > 10 && [1, 2, 3, 4].every((m) => !solidAt(world, one.x - one.w / 2 - m, 1.5, one.z)));
    const state = onFoot(b.x - b.w / 2 - 4, b.z);
    run(state, input({ fires: 1 }), 1);
    const [p] = state.combat.splats;
    assert.equal(p.on, 'wall');
    assert.ok(Math.abs(p.x - (b.x - b.w / 2)) < 0.06 && p.nx < -0.99, `${p.x}`);

    const street = onFoot();
    street.cars.push({ ...createCar({ x: 28, z: 0, heading: 0 }, 'van', 1), role: 'parked' });
    run(street, input({ fires: 1 }), 1);
    assert.equal(street.combat.splats[0].on, 'car');
    assert.equal(street.combat.splats[0].owner, street.cars.at(-1));
  });

  test('the lists never grow, and the oldest paint is replaced', () => {
    const state = onFoot();
    run(state, input({ fire: true }), 40);
    assert.ok(state.combat.painted > c.splats);
    assert.equal(state.combat.splats.length, c.splats);
    assert.equal(state.combat.shots.length, c.shots);
    assert.equal(state.combat.hits.length, 16);
  });
});

describe('the practice drone', () => {
  test('comes on foot, stays near, moves, never enters a building, and comes back after it was shut down', () => {
    const state = onFoot(55, -5);
    const how = input({ drones: 1 });
    let way = 0;
    let far = 0;
    run(state, how, 60, (i) => {
      const [d] = state.drones;
      if (!d.on) return;
      way += Math.hypot(d.x - d.prev.x, d.z - d.prev.z);
      if (i > 60 * 6) far = Math.max(far, Math.hypot(d.x - 55, d.z + 5));
      assert.ok(!world.inBuilding(d.x, d.z, 0.4), `${d.x}, ${d.z}`);
      assert.ok(d.y > world.groundHeight(d.x, d.z));
    });
    assert.ok(way > 60, `${way} m`);
    assert.ok(far < 22, `${far}`);
    const first = state.drones[0];
    first.hits = config.drones.hits - 1;
    Object.assign(how, { fire: true });
    run(state, how, 6);
    assert.ok(first.down > 0 && first.y < 1.2, `${first.down} ${first.y}`);
    how.fire = false;
    run(state, how, 12);
    assert.notEqual(state.drones[0], first);
    assert.ok(state.drones[0].on);
  });

  test('without drones the game is exactly as before', () => {
    const state = createState(city);
    run(state, input(), 3);
    assert.equal(state.drones.length, 0);
    assert.equal(state.combat.fired, 0);
  });
});
