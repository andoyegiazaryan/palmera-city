import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { CHEATS } from '../../src/data/cheats.js';
import { city } from '../../src/data/city.js';
import { codeLength, dial, hasRoom, penned } from '../../src/sim/cheats.js';
import { findDeepest } from '../../src/sim/collision.js';
import { addChaos } from '../../src/sim/chaos.js';
import { createThief } from '../../src/sim/thief.js';
import { carType, giantType, typeOf } from '../../src/sim/types.js';
import { distanceToCar } from '../../src/sim/walker.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createCar, createInput, createState, createWalker } from '../../src/state.js';

const dt = config.step;
const real = createWorld(city);
// The same ground with nothing on it but what a test puts there.
const only = (...solids) => createWorld({ ...city, solids });
const wall = (x, z, w, d, rise) => ({ x, z, w, d, angle: 0, rise });
// Four walls around a square. rise: how high they are
const pen = (x, z, half, rise) => [wall(x, z - half, half * 2, 0.25, rise), wall(x, z + half, half * 2, 0.25, rise), wall(x - half, z, 0.25, half * 2, rise), wall(x + half, z, 0.25, half * 2, rise)];
const N = 0, E = Math.PI / 2;

function game(world = real, { x = 0, z = 0, heading = N, smash = [] } = {}) {
  const state = createState({ spawn: { x, z, heading }, smash });
  const car = state.cars[0];
  car.y = car.prev.y = world.groundHeight(x, z);
  return { state, input: createInput(), world, car, player: state.players[0] };
}
function onFoot(g, x = g.car.x + 4, z = g.car.z, view = N) {
  const y = g.world.groundHeight(x, z);
  Object.assign(g.player, { driving: false, x, z, y, view, heading: view, rest: 99 });
  Object.assign(g.player.prev, { x, z, y, view, heading: view });
}
function run(g, seconds, each) {
  for (let i = 0; i < Math.ceil(seconds / dt); i++) { stepWorld(g.state, g.input, g.world, dt); each?.(i * dt); }
}
function until(g, check, seconds = 30) {
  for (let i = 0; i < seconds / dt; i++) {
    if (check()) return;
    stepWorld(g.state, g.input, g.world, dt);
  }
  assert.fail('it did not happen');
}
const press = (g) => { g.input.actions++; run(g, dt); };
// How deep the bumpers of the car are in solid things.
function inside(g, car = g.car) {
  if (car.ghost) return 0;                                  // in the garage it is meant to be in the house
  const type = typeOf(car);
  const out = { nx: 0, nz: 0, depth: 0 };
  let worst = 0;
  for (const at of type.circles) {
    const x = car.x + Math.sin(car.heading) * at;
    const z = car.z + Math.cos(car.heading) * at;
    if (findDeepest(g.world.grid, x, z, type.radius, out, Math.max(car.y, g.world.groundHeight(x, z)), car.hop ? car.y : -1)) worst = Math.max(worst, out.depth);
  }
  return worst;
}
// Stars and police that drive.
function chase(g, stars) {
  addChaos(g.state, config.chaos.stars[stars - 1]);
  g.input.police = config.police.cars[stars - 1];
  g.input.policeDrones = config.police.drones[stars - 1];
}

describe('the codes', () => {
  test('each code switches its effect on and off, and a wrong one does nothing', () => {
    const { state } = game();
    assert.deepEqual(Object.values(CHEATS).sort(), ['calm', 'giant', 'jump']);
    assert.equal(dial(state, '1111'), 'jump');
    assert.equal(dial(state, '2222'), 'giant');
    assert.deepEqual([state.cheats.jump, state.cheats.giant], [true, true]);
    assert.equal(dial(state, '1111'), 'jump');
    assert.equal(dial(state, '2222'), 'giant');
    assert.deepEqual([state.cheats.jump, state.cheats.giant], [false, false]);
    for (const code of ['', '1', '111', '11111', '1234', '0000', 'toString']) assert.equal(dial(state, code), null, code);
    assert.deepEqual([state.cheats.jump, state.cheats.giant], [false, false]);
    assert.equal(codeLength(), 4);
  });

  test('a new line in the list is a new code', () => {
    const { state } = game();
    CHEATS['9512'] = 'giant';
    try {
      assert.equal(dial(state, '9512'), 'giant');
      assert.equal(state.cheats.giant, true);
    } finally { delete CHEATS['9512']; }
  });

  test('at the start nothing is on', () => {
    const { state, car } = game();
    assert.deepEqual([state.cheats.jump, state.cheats.giant, car.giant, car.hop], [false, false, false, false]);
  });

  test('3333 takes the stars and the points, the police leave, and nothing is paid', () => {
    const g = game(real, { x: -8.7, z: 60, heading: Math.PI });
    g.state.coins = 40;
    chase(g, 5);
    until(g, () => g.state.police.units.filter((u) => u.on).length >= 2 && g.state.police.drones.some((d) => d.on), 60);
    g.state.smashed += 8;                                    // knocked over a moment before: it brings no star back
    assert.equal(dial(g.state, '3333'), 'calm');
    assert.deepEqual([g.state.chaos.stars, g.state.chaos.points], [0, 0]);
    const coins = g.state.coins;
    run(g, 1);
    assert.equal(g.state.chaos.stars, 0);
    g.input.police = g.input.policeDrones = 0;
    run(g, 60);
    assert.equal(g.state.police.units.filter((u) => u.on).length, 0);
    assert.equal(g.state.police.drones.filter((d) => d.on).length, 0);
    assert.ok(g.state.coins - coins <= 8, 'nothing for getting away');
  });
});

describe('super jump', () => {
  const height = (g, seconds = 2.5) => {
    const from = g.player.driving ? g.car.y : g.player.y;
    let top = 0;
    run(g, seconds, () => { top = Math.max(top, (g.player.driving ? g.car.y : g.player.y) - from); });
    return top;
  };

  test('on foot he jumps about 6 m, and 1.2 m without the code', () => {
    const g = game(only());
    onFoot(g);
    g.input.jumps++;
    assert.ok(Math.abs(height(g) - 1.2) < 0.2);
    dial(g.state, '1111');
    g.input.jumps++;
    const top = height(g);
    assert.ok(top > 5.4 && top < 6.3, `${top}`);
    assert.equal(g.player.air, false);
  });

  test('over a high wall with the code, not without, and never over a house', () => {
    const along = (solid, code) => {
      const g = game(only(solid));
      onFoot(g, 0, -4);
      if (code) dial(g.state, '1111');
      g.input.moveY = 1;
      g.input.jumps++;
      run(g, 2.5);
      return g.player.z;
    };
    assert.ok(along(wall(0, 0, 12, 0.25, 1.84)) < 0);
    assert.ok(along(wall(0, 0, 12, 0.25, 1.84), true) > 1);
    assert.ok(along({ x: 0, z: 2, w: 12, d: 4, angle: 0, tall: true }, true) < 0, 'a house');
  });

  test('a driving car jumps about 4 m with the get-out button and lands on its wheels', () => {
    const g = game(only(), { x: 0, z: -40 });
    dial(g.state, '1111');
    g.input.gas = true;
    until(g, () => g.car.vz > 12);
    assert.equal(g.state.cheats.hop, true);
    press(g);
    assert.equal(g.car.air, true);
    assert.equal(g.player.leaving, false);
    press(g);                                                  // in the air it does nothing
    const top = height(g, 1.6);
    assert.ok(top > 3.4 && top < 4.3, `${top}`);
    assert.deepEqual([g.car.air, g.car.hop, g.car.y], [false, false, g.world.groundHeight(g.car.x, g.car.z)]);
    assert.equal(g.player.driving, true);
  });

  test('a standing car has the get-out button as always', () => {
    const g = game();
    dial(g.state, '1111');
    run(g, 0.5);
    assert.equal(g.state.cheats.hop, false);
    press(g);
    run(g, 1);
    assert.equal(g.player.driving, false);
    assert.equal(g.car.air, false);
  });

  test('the car clears a wall and a hedge, and houses and lamps stop it', () => {
    const drive = (solid) => {
      const g = game(only(solid), { x: 0, z: -30 });
      dial(g.state, '1111');
      g.input.gas = true;
      until(g, () => g.car.z > -12);
      press(g);
      run(g, 2);
      return g.car.z;
    };
    assert.ok(drive(wall(0, 0, 12, 0.25, 1.84)) > 8, 'a wall');
    assert.ok(drive(wall(0, 0, 12, 0.8, 1.49)) > 8, 'a hedge');
    assert.ok(drive({ x: 0, z: 2, w: 12, d: 4, angle: 0, tall: true }) < 0, 'a house');
    assert.ok(drive({ x: 0, z: 0, r: 0.3 }) < 1, 'a lamp');
  });

  test('a ramp does not take it over walls', () => {
    const g = game(only(wall(0, 0, 12, 0.25, 1.84)), { x: 0, z: -10 });
    Object.assign(g.car, { air: true, y: 3, vy: 1, vz: 20 });
    run(g, 1.5);
    assert.ok(g.car.z < 0);
  });

  test('switched off in a walled yard, he and his car are put on a road', () => {
    for (const walking of [true, false]) {
      const g = game(only(...pen(-60, -60, 8, 1.84)), { x: -60, z: -60 });
      if (walking) onFoot(g, -57, -60);
      dial(g.state, '1111');
      run(g, 0.2);
      dial(g.state, '1111');
      run(g, 0.2);
      for (const thing of walking ? [g.player, g.car] : [g.car]) {
        assert.ok(Math.hypot(thing.x + 60, thing.z + 60) > 8, `${walking} ${thing.x} ${thing.z}`);
        assert.ok(g.world.nearestRoad(thing.x, thing.z, 0).distance < 7);
      }
      assert.equal(g.state.cheats.check, false);
    }
  });

  test('in a yard with low walls, or with a way out, nobody is moved', () => {
    for (const solids of [pen(-60, -60, 8, 1.04), pen(-60, -60, 8, 1.84).slice(1)]) {
      const g = game(only(...solids), { x: 200, z: 200 });
      onFoot(g, -60, -60);
      dial(g.state, '1111'); run(g, 0.1); dial(g.state, '1111'); run(g, 0.1);
      assert.deepEqual([g.player.x, g.player.z], [-60, -60]);
    }
  });

  test('switched off in the air, he is looked after when he has landed', () => {
    const g = game(only(...pen(-60, -60, 8, 1.84)), { x: 200, z: 200 });
    onFoot(g, -60, -60);
    dial(g.state, '1111');
    g.input.jumps++;
    run(g, 0.3);
    dial(g.state, '1111');
    run(g, 0.1);
    assert.equal(g.state.cheats.check, true);
    run(g, 2);
    assert.ok(Math.hypot(g.player.x + 60, g.player.z + 60) > 8);
  });

  test('switched on again before he lands, he stays where he is', () => {
    const g = game(only(...pen(-60, -60, 8, 1.84)), { x: 200, z: 200 });
    onFoot(g, -60, -60);
    dial(g.state, '1111');
    g.input.jumps++;
    run(g, 0.3);
    dial(g.state, '1111');
    dial(g.state, '1111');
    run(g, 2);
    assert.deepEqual([g.player.x, g.player.z], [-60, -60]);
  });

  test('the walled yards of the city: from the streets nobody counts as locked in', () => {
    for (const [x, z] of [[0, 0], [-8.7, 60], [city.spawn.x, city.spawn.z], [120, 120], [-240, 200]]) assert.equal(penned(real, x, z, 0.3, 0.7), false, `${x} ${z}`);
  });
});

describe('the giant car', () => {
  const big = (g) => { dial(g.state, '2222'); run(g, 0.7); };

  test('twice the size, a truck a little less, and it steers as before', () => {
    for (const name of Object.keys(config.carTypes)) {
      const [small, giant] = [carType(name), giantType(name)];
      assert.ok(giant.size <= 2 && giant.height <= config.cheats.giant.tall + 1e-9, name);
      assert.equal(giant.length, small.length * giant.size);
      assert.equal(giant.wheelbase, small.wheelbase);
      assert.equal(giant.topSpeed, small.topSpeed);
      assert.ok(giant.mass > small.mass * 2);
    }
    assert.equal(giantType('sports').size, 2);
    assert.ok(Math.abs(giantType('truck').size - 1.62) < 0.02);
    const g = game(only());
    big(g);
    assert.deepEqual([g.car.giant, g.car.grow, typeOf(g.car).half], [true, 1, carType('sports').half * 2]);
    assert.equal(g.state.cheats.grown, 1);
    dial(g.state, '2222');
    run(g, 0.7);
    assert.deepEqual([g.car.giant, g.car.grow, g.state.cheats.shrunk], [false, 0, 1]);
  });

  test('next to a wall it first moves away, from an alley to the road', () => {
    const beside = game(only(wall(2, 0, 0.3, 30, 9)), { x: 0, z: 0 });
    big(beside);
    assert.equal(beside.car.giant, true);
    assert.equal(inside(beside), 0);
    assert.ok(beside.car.x < 0 && beside.car.x > -2, `${beside.car.x}`);
    const alley = game(only(wall(-1.6, -60, 0.3, 60, 9), wall(1.6, -60, 0.3, 60, 9)), { x: 0, z: -60 });
    big(alley);
    assert.equal(alley.car.giant, true);
    assert.equal(inside(alley), 0);
    assert.ok(alley.world.nearestRoad(alley.car.x, alley.car.z, 0).distance < 7);
  });

  test('driven for minutes against the houses of the city it never ends inside a wall', () => {
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (const [type, x, z] of [['sports', -8.7, 60], ['truck', 120.7, -60], ['van', -240, 184]]) {
      const g = game(real, { x, z });
      g.car.type = type;
      big(g);
      let worst = 0;
      let next = 0;
      run(g, 90, (t) => {
        if (t >= next) { next = t + 0.6 + random() * 2; Object.assign(g.input, { steer: random() * 2 - 1, gas: random() < 0.85, brake: random() < 0.1 }); }
        worst = Math.max(worst, inside(g));
      });
      assert.ok(worst < 0.5, `${type}: ${worst.toFixed(2)} m into something`);
      assert.ok(!g.world.inBuilding(g.car.x, g.car.z, 0), `${type} is in a house`);
    }
  });

  test('it is small in the garage and grows again outside, also when the code came in there', () => {
    for (const first of [true, false]) {
      const g = game(real, { x: -8.7, z: 58.5 });
      if (first) big(g);
      run(g, 0.2);
      assert.equal(g.state.garage.ready, true);
      press(g);
      assert.equal(g.car.giant, false);
      until(g, () => g.state.garage.phase === 'choose');
      if (!first) dial(g.state, '2222');
      run(g, 1);
      assert.deepEqual([g.car.giant, g.car.grow], [false, 0]);
      g.input.leaves++;
      until(g, () => g.state.garage.phase === 'off');
      run(g, 0.7);
      assert.deepEqual([g.car.giant, g.car.grow], [true, 1]);
      assert.equal(inside(g), 0);
    }
  });

  test('at the garage door, where the space is tight, it grows next to it without touching anything', () => {
    const g = game(real, { x: -13.8, z: 61 });              // close to the house front
    big(g);
    assert.equal(g.car.giant, true);
    assert.equal(inside(g), 0);
  });

  test('caught, it is at the garage with room around it', () => {
    const g = game(real, { x: 120.7, z: -60 });
    big(g);
    Object.assign(g.state.chaos, { held: true, caughtAt: g.state.time });
    until(g, () => g.state.chaos.homes === 1);
    run(g, 0.7);
    assert.deepEqual([g.car.giant, g.car.grow], [true, 1]);
    assert.equal(inside(g), 0);
    assert.ok(Math.hypot(g.car.x - city.garage.x, g.car.z - city.garage.z) < 12);
  });

  test('the police still catch it', () => {
    const g = game(only(), { x: 0, z: 0 });
    big(g);
    const police = createCar({ x: 0, z: 0, heading: N }, 'police', 4);
    police.role = 'police';
    g.state.cars.push(police);
    Object.assign(g.state.chaos, { stars: 1, points: 10, since: g.state.time });
    Object.assign(g.state.police.units[0], { on: true, slot: 1 });
    // Its bumper 2 m from the giant's side.
    const x = giantType('sports').half + carType('police').half + 2;
    const hold = () => { Object.assign(police, { x, z: 0, vx: 0, vz: 0, heading: N }); };
    hold();
    run(g, config.police.caught.time + 0.5, hold);
    assert.equal(g.state.chaos.held || g.state.chaos.homes === 1, true);
  });

  test('people jump away from it in time', () => {
    const g = game(only(), { x: 0, z: -40 });
    big(g);
    const people = [-1.8, 0, 1.8].map((x) => ({ ...createWalker(x, g.world.groundHeight(x, 0), 0, E), on: true, look: 'a', way: 0, pace: 0, beside: 0, flee: 0, fleeX: 0, fleeZ: 0, still: 99, tries: 0, turn: 0, turnFor: 0 }));
    g.state.people.push(...people);
    g.input.people = 3;
    g.state.crowd.wait = 99;
    g.input.gas = true;
    let nearest = Infinity;
    run(g, 6, () => { for (const p of people) if (p.y < g.car.y + typeOf(g.car).height) nearest = Math.min(nearest, distanceToCar(g.car, p.x, p.z)); });
    assert.ok(g.car.z > 10, `${g.car.z}`);
    assert.ok(nearest > 0, `${nearest}`);
  });

  test('he gets out beside it, it stays big, and only the car that he takes is big', () => {
    const g = game(real, { x: -8.7, z: 30 });
    big(g);
    press(g);
    run(g, 1);
    assert.equal(g.player.driving, false);
    assert.ok(distanceToCar(g.car, g.player.x, g.player.z) > 0.2);
    assert.equal(g.car.giant, true);
    const other = createCar({ x: -8.7, z: 50, heading: N }, 'pickup', 1);
    Object.assign(other, { role: 'parked', y: g.world.groundHeight(-8.7, 50) });
    g.state.cars.push(other);
    onFoot(g, -8.7 - carType('pickup').half - 1, 50);
    run(g, 0.2);
    press(g);
    run(g, 0.7);
    assert.equal(g.player.car, 1);
    assert.deepEqual([g.car.giant, other.giant, g.car.grow, other.grow], [false, true, 0, 1]);
  });

  test('small things fly farther to the side of it', () => {
    const hit = (giant) => {
      const cone = { kind: 'cone', x: 1.8, z: 0, piece: 0 };
      const g = game(only(), { x: 0, z: -20, smash: [cone] });
      if (giant) big(g);
      g.input.gas = true;
      run(g, 3);
      return g.state.smashed;
    };
    assert.deepEqual([hit(false), hit(true)], [0, 1]);
  });
});

describe('all three together', () => {
  for (let mix = 0; mix < 8; mix++) {
    const [jump, giant, calm] = [mix & 1, mix & 2, mix & 4].map(Boolean);
    test(`jump ${jump}, giant ${giant}, calm ${calm}: a minute in the car and on foot, with stars and a thief`, () => {
      const g = game(real, { x: -8.7, z: 60, heading: Math.PI });
      if (jump) dial(g.state, '1111');
      if (giant) dial(g.state, '2222');
      chase(g, 5);
      if (calm) dial(g.state, '3333');
      let seed = 11 + mix;
      const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
      let next = 0;
      let worst = 0;
      const play = (t) => {
        if (t >= next) {
          next = t + 0.5 + random() * 1.5;
          Object.assign(g.input, { steer: random() * 2 - 1, gas: random() < 0.85, moveY: random() < 0.8 ? 1 : 0, moveX: random() - 0.5 });
          if (random() < 0.4) { if (g.player.driving) g.input.actions++; else g.input.jumps++; }
        }
        worst = Math.max(worst, inside(g));
      };
      // In the car. Without super jump the button would get him out, so it is only tried with it.
      const driving = (t) => { const before = g.input.actions; play(t); if (!jump) g.input.actions = before; };
      run(g, 30, driving);
      assert.ok(worst < 0.6, `${worst.toFixed(2)} m into something`);
      // Then on foot, next to a thief.
      g.input.gas = false;
      Object.assign(g.car, { vx: 0, vz: 0, air: false, hop: false });
      onFoot(g, -8.7, 30);
      g.state.fight.thieves.push(createThief(-8.7, 40, g.world.groundHeight(-8.7, 40), Math.PI));
      next = 0;
      run(g, 30, play);
      for (const v of [g.car.x, g.car.y, g.car.z, g.player.x, g.player.y, g.player.z]) assert.ok(Number.isFinite(v));
      assert.ok(!g.world.pushWalker(g.player.x, g.player.z, 0.1, g.player.y) || g.player.air, 'he is in no wall');
      // Everything off again: all is as before.
      if (jump) dial(g.state, '1111');
      if (giant) dial(g.state, '2222');
      run(g, 3);
      assert.deepEqual([g.state.cheats.jump, g.state.cheats.giant, g.state.cheats.hop, g.car.giant], [false, false, false, false]);
      assert.ok(g.state.cars.every((c) => !c.giant && c.grow === 0));
    });
  }
});
