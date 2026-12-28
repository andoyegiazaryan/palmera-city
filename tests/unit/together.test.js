// The codes of the phone and the pizza together: one button, one delivery, a giant car at the shop, at the garage
// and at the people who wait.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { city } from '../../src/data/city.js';
import { DELIVERIES } from '../../src/data/missions.js';
import { dial } from '../../src/sim/cheats.js';
import { addChaos } from '../../src/sim/chaos.js';
import { findDeepest } from '../../src/sim/collision.js';
import { giantType, typeOf } from '../../src/sim/types.js';
import { distanceToCar } from '../../src/sim/walker.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createInput, createState } from '../../src/state.js';

const dt = config.step;
const real = createWorld(city);
const open = createWorld({ ...city, solids: [] });
const shop = city.pizza;
const EAST = Math.PI / 2;
const pay = config.mission.coins;

function game(world = real, { x = shop.stop.x, z = shop.stop.z, heading = EAST, type } = {}) {
  const state = createState({ spawn: { x, z, heading }, smash: [] });
  const car = state.cars[0];
  if (type) car.type = type;
  car.y = car.prev.y = world.groundHeight(x, z);
  state.coins = 100;
  return { state, input: createInput(), world, car, player: state.players[0], mission: state.mission };
}
function run(g, seconds, each) {
  for (let i = 0; i < Math.round(seconds / dt); i++) { stepWorld(g.state, g.input, g.world, dt); if (each?.() === false) return; }
}
function until(g, check, seconds = 30, each) {
  for (let i = 0; i < seconds / dt; i++) {
    if (check()) return;
    each?.();
    stepWorld(g.state, g.input, g.world, dt);
  }
  assert.fail('it did not happen');
}
const press = (g) => { g.input.actions++; run(g, dt); };
// He takes a pizza at the shop.
function begin(g) {
  run(g, 0.2);
  assert.equal(g.mission.ready, true);
  press(g);
  assert.equal(g.mission.phase, 'on');
}
// Puts a car or him somewhere, standing still on the ground.
function put(g, body, x, z, heading = body.heading) {
  Object.assign(body, { x, z, y: g.world.groundHeight(x, z), heading, vx: 0, vz: 0, vy: 0, air: false });
  Object.assign(body.prev, { x, z, y: body.y, heading });
}
function onFoot(g, x, z) {
  Object.assign(g.player, { driving: false, leaving: false });
  put(g, g.player, x, z, 0);
}
const place = (g) => DELIVERIES[g.mission.goal];
// The road beside a place where a pizza goes: the lane on its side of the street. From the other lane it is too far.
function lane(spot) {
  return real.nearestRoad(spot.x + Math.sin(spot.heading) * 4, spot.z + Math.cos(spot.heading) * 4, spot.heading - Math.PI / 2);
}
// How deep the bumpers of his car are in solid things.
function inside(g) {
  if (g.car.ghost) return 0;
  const type = typeOf(g.car);
  const out = { nx: 0, nz: 0, depth: 0 };
  let worst = 0;
  for (const at of type.circles) {
    const x = g.car.x + Math.sin(g.car.heading) * at;
    const z = g.car.z + Math.cos(g.car.heading) * at;
    if (findDeepest(g.world.grid, x, z, type.radius, out, Math.max(g.car.y, g.world.groundHeight(x, z)), g.car.hop ? g.car.y : -1)) worst = Math.max(worst, out.depth);
  }
  return worst;
}
// What the third button shows while he drives, and what a tap then did.
const shows = (g) => (g.state.garage.ready ? 'paint' : g.mission.ready ? 'pizza' : g.state.cheats.hop ? 'jump' : 'out');
function did(g, before) {
  if (before.phase === 'off' && g.state.garage.phase !== 'off') return 'paint';
  if (before.mission === 'off' && g.mission.phase === 'on') return 'pizza';
  if (!before.air && g.car.air && g.car.hop) return 'jump';
  return g.player.leaving || !g.player.driving ? 'out' : 'nothing';
}

describe('one button for the garage, the pizza, the jump and getting out', () => {
  test('with super jump on, a car that rolls up to the shop shows the pizza, and a tap takes it', () => {
    const g = game(real, { x: shop.stop.x - 40 });
    dial(g.state, '1111');
    const roll = () => { g.input.gas = g.car.vx < 6; };
    until(g, () => g.state.cheats.hop, 30, roll);
    assert.equal(shows(g), 'jump');
    until(g, () => g.car.x > shop.stop.x - 6, 30, roll);
    Object.assign(g.input, { gas: false, brake: true });
    until(g, () => g.mission.ready);
    assert.ok(Math.hypot(g.car.vx, g.car.vz) > 0, 'still rolling');
    assert.equal(g.state.cheats.hop, false);
    press(g);
    assert.deepEqual([g.mission.phase, g.car.air, g.player.leaving], ['on', false, false]);
  });

  test('driving around the shop and the garage, every tap does what the button showed', () => {
    let seed = 5;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const seen = {};
    for (const at of [{ x: shop.stop.x, z: shop.stop.z, heading: EAST }, { x: -8.7, z: 58, heading: 0 }]) {
      for (let round = 0; round < 250; round++) {
        const g = game(real, at);
        dial(g.state, '1111');
        put(g, g.car, at.x + (random() - 0.5) * 6, at.z + (random() - 0.5) * 6, at.heading);
        const speed = random() * 7;
        g.car.vx = Math.sin(at.heading) * speed;
        g.car.vz = Math.cos(at.heading) * speed;
        g.input.gas = random() < 0.4;
        g.input.brake = !g.input.gas && random() < 0.6;
        run(g, random() * 1.2);
        if (!g.player.driving || g.car.air) continue;
        const shown = shows(g);
        const before = { phase: g.state.garage.phase, mission: g.mission.phase, air: g.car.air };
        press(g);
        // Getting out waits until the car is slow; until then he is "leaving".
        assert.equal(did(g, before), shown, `round ${round} at ${at.x}: speed ${Math.hypot(g.car.vx, g.car.vz).toFixed(2)}`);
        seen[shown] = (seen[shown] ?? 0) + 1;
      }
    }
    for (const kind of ['paint', 'pizza', 'jump', 'out']) assert.ok(seen[kind] > 5, `${kind}: ${JSON.stringify(seen)}`);
  });

  test('on foot beside a giant car it is get in, a few steps away the pizza', () => {
    const g = game();
    dial(g.state, '2222');
    run(g, 0.7);
    put(g, g.car, shop.stop.x, shop.stop.z);
    const half = giantType('sports').half;
    onFoot(g, shop.stop.x, shop.stop.z - half - 0.6);
    run(g, 0.2);
    assert.deepEqual([g.player.action, g.mission.ready], ['enter', false]);
    onFoot(g, shop.stop.x - 4, shop.door.z + 1);
    run(g, 0.2);
    assert.deepEqual([g.player.action, g.mission.ready], [null, true]);
    press(g);
    assert.equal(g.mission.phase, 'on');
  });
});

describe('the codes during a delivery', () => {
  for (let mix = 0; mix < 8; mix++) {
    const [jump, giant, calm] = [mix & 1, mix & 2, mix & 4].map(Boolean);
    for (const walking of [false, true]) {
      test(`jump ${jump}, giant ${giant}, calm ${calm}, ${walking ? 'on foot' : 'in the car'}: paid once, and only on the ground`, () => {
        const g = game();
        if (giant) dial(g.state, '2222');
        begin(g);
        if (jump) dial(g.state, '1111');
        if (calm) { addChaos(g.state, config.chaos.stars[4]); dial(g.state, '3333'); assert.equal(g.state.chaos.stars, 0); }
        const spot = place(g);
        const body = walking ? g.player : g.car;
        if (walking) onFoot(g, spot.x + 30, spot.z);
        const road = lane(spot);
        const [x, z] = walking ? [spot.x + 1.5, spot.z] : [road.x, road.z];
        put(g, body, x, z, walking ? 0 : road.heading);
        // He comes in from above, as at the end of a jump.
        Object.assign(body, { y: g.world.groundHeight(x, z) + 2.5, vy: 2, air: true });
        if (!walking) body.hop = jump;
        run(g, 0.2);
        assert.deepEqual([g.mission.delivered, body.air], [0, true], 'not in the air');
        until(g, () => g.mission.delivered === 1);
        assert.equal(body.air, false);
        assert.deepEqual([g.mission.phase, g.mission.result, g.state.coins], ['off', 'done', 100 + pay]);
        run(g, 3);
        assert.deepEqual([g.mission.delivered, g.state.coins], [1, 100 + pay]);
      });
    }
  }

  test('3333 while the police chase him: the delivery goes on, and nothing is paid for it', () => {
    const g = game();
    begin(g);
    addChaos(g.state, config.chaos.stars[4]);
    g.input.police = config.police.cars[4];
    put(g, g.car, 40, -5);
    run(g, 8);
    const left = g.mission.left;
    dial(g.state, '3333');
    run(g, 2);
    assert.deepEqual([g.mission.phase, g.state.chaos.stars, g.state.coins], ['on', 0, 100]);
    assert.ok(Math.abs(left - g.mission.left - 2) < 0.1, 'the time goes on');
  });

  test('caught in a giant car: the delivery ends, and the car is at the garage with room around it', () => {
    const g = game();
    dial(g.state, '2222');
    begin(g);
    put(g, g.car, 40, -5);
    Object.assign(g.state.chaos, { held: true, caughtAt: g.state.time });
    until(g, () => g.state.chaos.homes === 1);
    run(g, 0.7);
    assert.deepEqual([g.mission.phase, g.mission.result, g.mission.delivered], ['off', 'caught', 0]);
    assert.equal(g.state.coins, 100);                 // nothing for the delivery
    assert.deepEqual([g.car.giant, g.car.grow], [true, 1]);
    assert.equal(inside(g), 0);
    assert.ok(g.state.people.every((p) => !p.waiting));
  });

  test('into the garage with the pizza and a giant car: the time stands, the car is small, then big again', () => {
    const g = game();
    dial(g.state, '2222');
    begin(g);
    put(g, g.car, -8.7, 58.5, 0);
    run(g, 0.3);
    assert.equal(g.state.garage.ready, true);
    assert.equal(g.mission.ready, false);
    press(g);
    until(g, () => g.state.garage.phase === 'choose');
    assert.deepEqual([g.car.giant, g.car.grow], [false, 0]);
    const left = g.mission.left;
    run(g, 5);
    assert.equal(g.mission.left, left);
    g.input.leaves++;
    until(g, () => g.state.garage.phase === 'off');
    run(g, 0.7);
    assert.deepEqual([g.car.giant, g.car.grow, g.mission.phase], [true, 1, 'on']);
    assert.equal(inside(g), 0);
  });

  test('jump switched off behind a wall: he is put on a road and can still deliver', () => {
    const wall = (x, z, w, d) => ({ x, z, w, d, angle: 0, rise: 1.84 });
    const pen = [wall(-60, -68, 16, 0.25), wall(-60, -52, 16, 0.25), wall(-68, -60, 0.25, 16), wall(-52, -60, 0.25, 16)];
    for (const walking of [false, true]) {
      const g = game(createWorld({ ...city, solids: pen }));
      begin(g);
      dial(g.state, '1111');
      const body = walking ? g.player : g.car;
      if (walking) onFoot(g, -60, -60);
      put(g, body, -60, -60, 0);
      run(g, 0.2);
      dial(g.state, '1111');
      run(g, 0.3);
      assert.ok(Math.hypot(body.x + 60, body.z + 60) > 8, `${walking}: ${body.x} ${body.z}`);
      assert.equal(g.mission.phase, 'on');
      const road = lane(place(g));
      put(g, body, walking ? place(g).x : road.x, walking ? place(g).z : road.z, 0);
      run(g, 0.2);
      assert.deepEqual([g.mission.delivered, g.state.coins], [1, 100 + pay]);
    }
  });
});

describe('the giant car and the one who waits', () => {
  for (const type of ['sports', 'truck']) {
    test(`a giant ${type} drives up to each of the six places, delivers, and drives on`, () => {
      for (const [number, spot] of DELIVERIES.entries()) {
        const g = game(real, { type });
        dial(g.state, '2222');
        begin(g);
        g.mission.goal = number;
        Object.assign(g.mission.person, { x: spot.x, z: spot.z, home: { ...spot } });
        Object.assign(g.mission.person.prev, { x: spot.x, z: spot.z });
        const road = lane(spot);
        const [sin, cos] = [Math.sin(road.heading), Math.cos(road.heading)];
        put(g, g.car, road.x - sin * 30, road.z - cos * 30, road.heading);
        run(g, 0.1);
        const name = `place ${number}`;
        assert.equal(g.car.giant, true, name);
        const person = g.state.people.find((p) => p.waiting);
        let worst = 0;
        let nearest = Infinity;
        until(g, () => g.mission.delivered === 1, 30, () => {
          const ahead = (spot.x - g.car.x) * sin + (spot.z - g.car.z) * cos;
          const speed = Math.hypot(g.car.vx, g.car.vz);
          Object.assign(g.input, { gas: ahead > 4 && speed < (ahead > 20 ? 9 : 3), brake: ahead <= 4 && speed > 0.5 });
          worst = Math.max(worst, inside(g));
          nearest = Math.min(nearest, distanceToCar(g.car, person.x, person.z));
        });
        assert.ok(worst < 0.5 && nearest > 0, `${name}: ${worst} in a wall, ${nearest} from the person`);
        assert.equal(g.state.coins, 100 + pay, name);
        const from = { x: g.car.x, z: g.car.z };
        Object.assign(g.input, { gas: true, brake: false });
        run(g, 3);
        assert.ok(Math.hypot(g.car.x - from.x, g.car.z - from.z) > 8, `${name}: it is stuck`);
      }
    });
  }

  test('he jumps out of the way of a giant car that rushes at him, and goes back to his place', () => {
    for (const type of ['sports', 'truck']) {
      for (const [number, spot] of DELIVERIES.entries()) {
        const g = game(open, { type });
        dial(g.state, '2222');
        begin(g);
        g.mission.goal = number;
        const person = g.mission.person;
        Object.assign(person, { x: spot.x, z: spot.z, home: { ...spot } });
        Object.assign(person.prev, { x: spot.x, z: spot.z });
        // Along the sidewalk, straight at him, fast.
        const heading = spot.heading + Math.PI / 2;
        const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
        put(g, g.car, spot.x - sin * 45, spot.z - cos * 45, heading);
        g.car.vx = sin * 14;
        g.car.vz = cos * 14;
        g.input.gas = true;
        let nearest = Infinity;
        run(g, 5, () => { if (person.y < g.car.y + typeOf(g.car).height) nearest = Math.min(nearest, distanceToCar(g.car, person.x, person.z)); });
        const name = `${type}, place ${number}`;
        assert.ok(nearest > 0, `${name}: hit, ${nearest}`);
        assert.deepEqual([g.mission.phase, person.waiting], ['on', true], name);
        g.input.gas = false;
        put(g, g.car, 0, 0);
        run(g, 12);
        assert.ok(Math.hypot(person.x - spot.x, person.z - spot.z) < 0.6, `${name}: he is ${Math.hypot(person.x - spot.x, person.z - spot.z).toFixed(1)} m from his place`);
      }
    }
  });
});
