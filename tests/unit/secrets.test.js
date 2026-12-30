// The three secrets: the golden car, the ramp to a roof and the tunnel. Each found once, nobody stuck or through a
// roof, also with the codes, the police, the pizza, the garage and old saves.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { GARAGE } from '../../src/data/cars.js';
import { city } from '../../src/data/city.js';
import { GOLDEN } from '../../src/data/secrets.js';
import { createProgressStore } from '../../src/progressStore.js';
import { writeBuildings } from '../../src/render/buildings.js';
import { writeGroundDetails } from '../../src/render/ground.js';
import { MeshBuilder } from '../../src/render/mesh.js';
import { addChaos } from '../../src/sim/chaos.js';
import { dial } from '../../src/sim/cheats.js';
import { findDeepest } from '../../src/sim/collision.js';
import { carType, giantType, typeOf } from '../../src/sim/types.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createCar, createInput, createState } from '../../src/state.js';

const dt = config.step;
const world = createWorld(city);
const { roof, tunnel, golden } = city.secrets;
const curb = config.world.curb;
const EAST = Math.PI / 2;
const WEST = -Math.PI / 2;
const NORTH = Math.PI;
const SOUTH = 0;
const foot = roof.ramp.x + roof.ramp.d / 2;          // the lower end of the ramp

// His car stands here, nothing else moves. Nothing to smash, so only the secrets give coins.
function game(x = 40, z = -5.4, heading = WEST, type) {
  const state = createState({ ...city, smash: [] });
  const car = state.cars[0];
  if (type) car.type = type;
  const g = { state, input: createInput(), car, player: state.players[0] };
  put(g, car, x, z, heading);
  return g;
}
function put(g, body, x, z, heading = body.heading, y = world.groundHeight(x, z)) {
  Object.assign(body, { x, y, z, heading, vx: 0, vz: 0, vy: 0, air: false });
  Object.assign(body.prev, { x, y, z, heading });
}
function onFoot(g, x, z, heading = 0, y = world.groundHeight(x, z)) {
  Object.assign(g.player, { driving: false, leaving: false, view: heading });
  put(g, g.player, x, z, heading, y);
  g.car.role = 'parked';
}
function run(g, seconds, each) {
  for (let i = 0; i < Math.round(seconds / dt); i++) { stepWorld(g.state, g.input, world, dt); if (each?.() === false) return; }
}
function until(g, check, seconds = 30, each) {
  for (let i = 0; i < seconds / dt; i++) {
    if (check()) return;
    each?.();
    stepWorld(g.state, g.input, world, dt);
  }
  assert.fail('it did not happen');
}
const press = (g) => { g.input.actions++; run(g, dt); };
// Walks towards a heading: the joystick is relative to the view, which is that way.
function walk(g, seconds, heading, each) {
  run(g, seconds, () => { Object.assign(g.player, { view: heading }); Object.assign(g.input, { moveY: 1 }); return each?.(); });
  g.input.moveY = 0;
}
// Drives with gas and steers towards a point.
function driveTo(g, x, z, { speed = 8, near = 2, seconds = 30, each } = {}) {
  const car = g.state.cars[g.player.car];
  until(g, () => Math.hypot(car.x - x, car.z - z) < near, seconds, () => {
    const turn = Math.atan2(x - car.x, z - car.z) - car.heading;
    const off = Math.atan2(Math.sin(turn), Math.cos(turn));
    const forward = car.vx * Math.sin(car.heading) + car.vz * Math.cos(car.heading);
    Object.assign(g.input, { steer: Math.max(-1, Math.min(1, -off * 2.5)), gas: forward < speed, brake: false });
    each?.();
  });
  Object.assign(g.input, { steer: 0, gas: false });
}
const stop = (g) => { const car = g.state.cars[g.player.car]; g.input.stop = true; until(g, () => Math.hypot(car.vx, car.vz) < 0.1 && !car.air); g.input.stop = false; };
const overRoof = (x, z) => Math.abs(x - roof.x) < roof.w / 2 && Math.abs(z - roof.z) < roof.d / 2;
// Inside the house with the roof: under it and in its walls. It must never happen.
const inHouse = (body) => overRoof(body.x, body.z) && body.y < roof.y - 0.5;
const out = { nx: 0, nz: 0, depth: 0 };
// How deep the bumpers of a car are in walls, at its height.
function deep(car) {
  const type = typeOf(car);
  let worst = 0;
  for (const at of type.circles) {
    const [x, z] = [car.x + Math.sin(car.heading) * at, car.z + Math.cos(car.heading) * at];
    if (findDeepest(world.grid, x, z, type.radius, out, world.wallHeight(car, x, z))) worst = Math.max(worst, out.depth);
  }
  return worst;
}

describe('finding the secrets', () => {
  test('the golden car: getting into it finds it, once, for 100 coins', () => {
    const g = game();
    const gold = g.state.cars[1];
    assert.equal(gold.golden, true);
    assert.equal(gold.paint, GOLDEN.paint);
    onFoot(g, golden.x, golden.z - 3.6, SOUTH);
    run(g, 0.5);
    assert.equal(g.player.action, 'enter');
    assert.deepEqual(g.state.secrets, [false, false, false]);
    press(g);
    assert.equal(g.player.car, 1);
    assert.deepEqual(g.state.secrets, [true, false, false]);
    assert.equal(g.state.coins, config.secrets.coins);
    // Out and in again: nothing more.
    press(g);
    until(g, () => !g.player.driving);
    press(g);
    assert.equal(g.player.driving, true);
    run(g, 1);
    assert.equal(g.state.coins, 100);
    assert.equal(g.state.found, 1);
  });

  test('the golden car can be driven out of its alley to the street', () => {
    const g = game();
    g.player.car = 1;
    const gold = g.state.cars[1];
    gold.role = 'player';
    g.car.role = 'parked';
    // Backwards is south here: it stands with its nose to the north end of the alley.
    driveTo(g, -56.5, 300, { speed: 4, near: 1.5 });
    driveTo(g, -61, 299.5, { speed: 4, near: 1.5 });
    driveTo(g, -110, 299.5, { speed: 8, near: 3 });
    assert.ok(gold.x < -105, `${gold.x}`);
    assert.equal(gold.rescues, 0);
  });

  test('the roof: up the ramp, a stop on top, and off the far edge onto the wheels', () => {
    const g = game(foot + 12, roof.z, WEST);
    let top = 0;
    driveTo(g, roof.x + 2, roof.z, { speed: 9, near: 2.5, each: () => { top = Math.max(top, g.car.y); assert.ok(!inHouse(g.car), `${g.car.x} ${g.car.y}`); } });
    stop(g);
    assert.ok(Math.abs(g.car.y - roof.y) < 0.02, `${g.car.y}`);
    assert.ok(top < roof.y + 0.2, `it flew up to ${top}`);
    assert.equal(g.state.hideout, 'roof');
    assert.deepEqual(g.state.secrets, [false, true, false]);
    assert.equal(g.state.coins, 100);
    // Off the west edge.
    let flew = false;
    driveTo(g, roof.x - 25, roof.z, { speed: 8, near: 3, each: () => { flew ||= g.car.air; assert.ok(!inHouse(g.car), `in the house at ${g.car.x} ${g.car.y}`); } });
    stop(g);
    assert.ok(flew);
    assert.ok(g.car.y < curb + 0.1, `${g.car.y}`);
    assert.equal(g.car.rescues, 0);
    assert.ok(deep(g.car) < 0.05);
    assert.equal(g.state.coins, 100);
  });

  test('driving off the sides of the roof, slowly and fast, never ends inside the house', () => {
    for (const heading of [NORTH, SOUTH, WEST]) {
      for (const speed of [1.5, 5, 14]) {
        const g = game(roof.x, roof.z, heading);
        put(g, g.car, roof.x, roof.z, heading, roof.y);
        const where = `heading ${heading.toFixed(1)}, ${speed} m/s`;
        for (let i = 0; i < 60 * 8; i++) {
          const forward = Math.hypot(g.car.vx, g.car.vz);
          g.input.gas = forward < speed && g.car.y > curb + 0.1;
          run(g, dt);
          assert.ok(!inHouse(g.car), `${where}: in the house at ${g.car.x.toFixed(1)} ${g.car.y.toFixed(1)} ${g.car.z.toFixed(1)}`);
          if (g.car.y < curb + 0.1) break;
        }
        assert.ok(g.car.y < curb + 0.1, `${where}: still up at ${g.car.y}`);
        g.input.gas = false;
        run(g, 1);
        assert.ok(deep(g.car) < 0.05, `${where}: ${deep(g.car)}`);
      }
    }
  });

  test('from below the house is a wall on every side, and so is the high side of the ramp', () => {
    const tries = [
      [roof.x - 20, roof.z, EAST], [roof.x, roof.z - 20, SOUTH], [roof.x, roof.z + 20, NORTH],
      ...[-9, -4, 0, 2, 5].flatMap((dx) => [[roof.ramp.x + dx, roof.z + 12, NORTH], [roof.ramp.x + dx, roof.z - 8, SOUTH]]),
    ];
    for (const [x, z, heading] of tries) {
      for (const type of ['sports', 'truck']) {
        const g = game(x, z, heading, type);
        g.input.gas = true;
        let high = 0;
        run(g, 3, () => { high = Math.max(high, g.car.y); assert.ok(!inHouse(g.car)); });
        // Only the low end of the ramp is open from the sides: there it is no higher than a jump of wood.
        assert.ok(high < 0.5, `${type} from ${x} ${z}: came up to ${high}`);
      }
    }
  });

  test('driving off a side of the ramp drops the car to the ground, outside the wall', () => {
    for (const dx of [-8, -3, 2, 7]) {
      for (const [heading, speed] of [[NORTH, 2], [SOUTH, 2], [NORTH, 10], [SOUTH, 10]]) {
        const x = roof.ramp.x + dx;
        const g = game(x, roof.z, heading);
        put(g, g.car, x, roof.z, heading, world.groundHeight(x, roof.z));
        const where = `at ${x}, heading ${heading.toFixed(1)}, ${speed} m/s`;
        const from = g.car.y;
        run(g, 6, () => { g.input.gas = Math.abs(g.car.vz) < speed && Math.abs(g.car.z - roof.z) < 6; assert.ok(!inHouse(g.car), where); assert.ok(g.car.y < from + 0.3, `${where}: up to ${g.car.y}`); });
        g.input.gas = false;
        assert.ok(g.car.y < curb + 0.1, `${where}: still at ${g.car.y}`);
        assert.ok(deep(g.car) < 0.05, `${where}: ${deep(g.car)}`);
        assert.equal(g.car.rescues, 0);
      }
    }
  });

  test('on foot the side of the ramp is a wall too', () => {
    for (const dx of [-9, -3, 3]) {
      const g = game();
      onFoot(g, roof.ramp.x + dx, roof.z + 6, NORTH);
      walk(g, 3, NORTH, () => { assert.ok(g.player.y < curb + 0.1, `${dx}: up to ${g.player.y}`); });
      assert.ok(g.player.z > roof.z + roof.ramp.w / 2, `${dx}: ${g.player.z}`);
    }
  });

  test('on foot: out of the car on the roof, around, and off the edge', () => {
    const g = game(roof.x, roof.z, WEST);
    put(g, g.car, roof.x, roof.z, WEST, roof.y);
    run(g, 0.5);
    press(g);
    until(g, () => !g.player.driving);
    assert.ok(Math.abs(g.player.y - roof.y) < 0.02, `${g.player.y}`);
    assert.ok(overRoof(g.player.x, g.player.z));
    for (const heading of [SOUTH, NORTH, WEST]) {
      onFoot(g, roof.x - 2, roof.z + 3, heading, roof.y);
      walk(g, 8, heading, () => { assert.ok(!inHouse(g.player), `in the house at ${g.player.x.toFixed(1)} ${g.player.y.toFixed(1)}`); });
      run(g, 1.5);
      assert.ok(g.player.y < curb + 0.1, `still up: ${g.player.y}`);
      assert.ok(!world.pushWalker(g.player.x, g.player.z, config.walker.radius * 0.8, g.player.y), 'in a wall');
    }
    // Down the ramp and up again.
    onFoot(g, roof.x, roof.z, EAST, roof.y);
    walk(g, 7, EAST, () => { assert.ok(!inHouse(g.player)); });
    assert.ok(g.player.x > foot - 2 && g.player.y < 1, `${g.player.x} ${g.player.y}`);
    walk(g, 7, WEST, () => { assert.ok(!inHouse(g.player)); });
    assert.ok(overRoof(g.player.x, g.player.z) && Math.abs(g.player.y - roof.y) < 0.02, `${g.player.x} ${g.player.y}`);
  });

  test('a super jump reaches the roof from the ground beside the house, a normal jump does not', () => {
    for (const code of [false, true]) {
      const g = game();
      g.state.cheats.jump = code;
      onFoot(g, roof.x - roof.w / 2 - 0.5, roof.z, EAST);
      g.input.jumps++;
      walk(g, 2.5, EAST, () => { assert.ok(!inHouse(g.player) || g.player.air); });
      assert.equal(g.state.secrets[1], code, `code ${code}: ${g.player.x.toFixed(1)} ${g.player.y.toFixed(1)}`);
      if (code) assert.ok(Math.abs(g.player.y - roof.y) < 0.02);
      else assert.ok(!overRoof(g.player.x, g.player.z));
    }
  });

  test('the tunnel: driving or walking to its middle finds it', () => {
    const g = game(tunnel.x1 + 13, tunnel.z, WEST);                // past the stack of the yard
    driveTo(g, tunnel.x1 - 3, tunnel.z, { speed: 6, near: 1.5 });
    assert.equal(g.state.hideout, 'tunnel');
    assert.equal(g.state.secrets[2], false);                 // only the way in
    driveTo(g, tunnel.x, tunnel.z, { speed: 6, near: 2 });
    assert.deepEqual(g.state.secrets, [false, false, true]);
    assert.equal(g.state.coins, 100);
    assert.equal(g.car.rescues, 0);

    const walking = game();
    onFoot(walking, tunnel.x0 + 2, tunnel.z, EAST);
    walk(walking, 3, EAST);
    assert.equal(walking.state.secrets[2], true);
  });

  test('a truck, and the giant cars, drive through the tunnel, and its walls hold', () => {
    for (const [type, giant] of [['truck', false], ['sports', true], ['truck', true], ['van', true]]) {
      const g = game(tunnel.x1 + 13, tunnel.z, WEST, type);
      g.state.cheats.giant = giant;
      run(g, 0.7);
      let worst = 0;
      driveTo(g, tunnel.x0 - 2, tunnel.z, { speed: 6, near: 3, each: () => {
        worst = Math.max(worst, deep(g.car));
        if (g.state.hideout === 'tunnel') assert.ok(g.car.y + typeOf(g.car).height < tunnel.ceil, `${type}: through the roof`);
      } });
      assert.equal(g.car.rescues, 0, `${type} ${giant}`);
      assert.ok(worst < 0.4, `${type}: ${worst} m into a wall`);
    }
    for (const heading of [NORTH, SOUTH]) {
      const g = game(tunnel.x, tunnel.z, heading);
      g.input.gas = true;
      run(g, 2, () => { assert.ok(g.car.z > tunnel.z0 && g.car.z < tunnel.z1, `through the wall: ${g.car.z}`); });
    }
  });

  test('a super jump in the tunnel stays under its roof, in the car and on foot', () => {
    const g = game(tunnel.x, tunnel.z, EAST);
    g.state.cheats.jump = true;
    g.input.gas = true;
    run(g, 0.6);
    press(g);                                             // the button shows "jump" while it drives
    assert.equal(g.car.air, true);
    run(g, 1.5, () => { assert.ok(g.car.y + typeOf(g.car).height <= tunnel.ceil, `${g.car.y}`); });
    const walking = game();
    walking.state.cheats.jump = true;
    onFoot(walking, tunnel.x, tunnel.z, EAST);
    walking.input.jumps++;
    run(walking, 2, () => { assert.ok(walking.player.y + config.walker.height <= tunnel.ceil + 0.01, `${walking.player.y}`); });
    assert.ok(walking.player.y < curb + 0.1);
  });
});

describe('with the codes', () => {
  // Turns the giant car on and off and drives away: never in a wall, never through the roof.
  function codes(g, where) {
    const y = g.car.y;
    for (const on of [true, false, true]) {
      dial(g.state, '2222');
      run(g, 1.2);
      assert.equal(g.car.giant, on, `${where}: giant ${on}`);
      assert.ok(deep(g.car) < 0.3, `${where}, giant ${on}: ${deep(g.car).toFixed(2)} m into a wall`);
      assert.ok(!inHouse(g.car), `${where}: in the house`);
      if (y > 2 && g.car.x < foot) assert.ok(g.car.y > 2, `${where}: fell through at ${g.car.x.toFixed(1)} ${g.car.y.toFixed(1)}`);
    }
  }

  test('the giant car turns on and off in the tunnel, on the roof and on the ramp', () => {
    for (const [heading, where] of [[EAST, 'along the tunnel'], [NORTH, 'across the tunnel'], [0.7, 'slanted in the tunnel']]) {
      for (const type of ['sports', 'truck']) {
        const g = game(tunnel.x, tunnel.z, heading, type);
        run(g, 0.2);
        codes(g, `${type} ${where}`);
      }
    }
    for (const [x, z, heading] of [[roof.x, roof.z, WEST], [roof.x, roof.z, NORTH], [roof.x + 5, roof.z + 8, SOUTH], [roof.x - 6, roof.z - 9, 0.8]]) {
      const g = game(x, z, heading);
      put(g, g.car, x, z, heading, roof.y);
      run(g, 0.3);
      codes(g, `roof ${x} ${z}`);
    }
    const g = game(roof.ramp.x, roof.z, WEST);
    run(g, 0.3);
    codes(g, 'ramp');
  });

  test('the giant car drives up the ramp, stands on the roof and drives down again', () => {
    for (const type of ['sports', 'truck', 'van']) {
      const g = game(foot + 14, roof.z, WEST, type);
      g.state.cheats.giant = true;
      run(g, 0.7);
      driveTo(g, roof.x + 1, roof.z, { speed: 8, near: 2.5, each: () => { assert.ok(!inHouse(g.car)); } });
      stop(g);
      assert.ok(Math.abs(g.car.y - roof.y) < 0.1, `${type}: ${g.car.y}`);
      g.input.brake = true;                               // backwards down the ramp
      until(g, () => g.car.x > foot + 3, 20, () => { assert.ok(!inHouse(g.car)); });
      g.input.brake = false;
      assert.ok(g.car.y < 0.5, `${g.car.y}`);
      assert.equal(g.car.rescues, 0);
    }
  });

  test('super jump switched off on the roof or in the tunnel moves nobody', () => {
    for (const [x, z, y] of [[roof.x, roof.z, roof.y], [roof.x - 5, roof.z + 8, roof.y], [tunnel.x, tunnel.z, curb]]) {
      for (const walking of [false, true]) {
        const g = game(x, z, WEST);
        g.state.cheats.jump = true;
        if (walking) { put(g, g.car, 40, -5.4, WEST); onFoot(g, x, z, 0, y); } else put(g, g.car, x, z, WEST, y);
        run(g, 0.3);
        dial(g.state, '1111');
        run(g, 0.5);
        const body = walking ? g.player : g.car;
        assert.ok(Math.hypot(body.x - x, body.z - z) < 1 && Math.abs(body.y - y) < 0.2, `${walking ? 'walking' : 'car'} at ${x} ${z}: moved to ${body.x.toFixed(1)} ${body.y.toFixed(1)} ${body.z.toFixed(1)}`);
      }
    }
  });

  test('a car that jumps by code from the ramp or the yard never ends inside the house', () => {
    for (const [x, speed] of [[foot + 6, 12], [roof.ramp.x + 4, 9], [roof.ramp.x - 4, 6], [roof.x + 2, 8]]) {
      const g = game(x, roof.z, WEST);
      if (x < foot) put(g, g.car, x, roof.z, WEST, world.groundHeight(x, roof.z, roof.y));
      g.state.cheats.jump = true;
      g.car.vx = -speed;
      g.input.gas = true;
      run(g, 0.1);
      press(g);
      run(g, 4, () => { g.input.gas = g.car.x > roof.x - 30; assert.ok(!inHouse(g.car), `from ${x}: ${g.car.x.toFixed(1)} ${g.car.y.toFixed(1)}`); });
      assert.equal(g.car.rescues, 0);
    }
  });
});

describe('with the police and the thief', () => {
  const police = { police: 3, policeDrones: 2 };
  for (const [name, x, z, y] of [['on the roof', roof.x, roof.z, roof.y], ['in the tunnel', tunnel.x, tunnel.z, curb]]) {
    for (const walking of [false, true]) {
      test(`five stars ${name}, ${walking ? 'on foot' : 'in the car'}: nobody catches him, and the stars go`, () => {
        const g = game(x, z, WEST);
        Object.assign(g.input, police);
        if (walking) { put(g, g.car, 40, -5.4, WEST); onFoot(g, x, z, 0, y); } else put(g, g.car, x, z, WEST, y);
        g.state.coins = 500;
        g.state.secrets = [true, true, true];              // no coins from the secrets here
        run(g, 0.1);
        addChaos(g.state, config.chaos.stars.at(-1));
        until(g, () => g.state.chaos.stars === 0, 60, () => { assert.equal(g.state.chaos.held, false); assert.equal(g.state.chaos.grip, 0); });
        assert.ok(g.state.coins >= 500);
        assert.equal(g.state.chaos.homes, 0);
      });
    }
  }

  test('caught in the golden car: it goes to its alley, and he sits in one of his color at the garage', () => {
    const g = game(100, -8, WEST);
    g.state.color = 3;
    g.player.car = 1;
    const gold = g.state.cars[1];
    gold.role = 'player';
    g.car.role = 'parked';
    put(g, gold, 200, -8, EAST);
    run(g, 0.2);
    g.state.coins = 200;
    addChaos(g.state, config.chaos.stars[0]);
    const slot = g.state.cars.push(createCar({ x: 203, z: -8, heading: 0 }, 'police')) - 1;
    g.state.cars[slot].role = 'police';
    Object.assign(g.state.police.units[0], { on: true, slot });
    g.input.police = 1;
    g.state.chaos.grip = config.police.caught.time;
    until(g, () => g.state.chaos.homes === 1, 10);
    assert.deepEqual([gold.x, gold.z, gold.role, gold.on], [golden.x, golden.z, 'parked', true]);
    const own = g.state.cars[g.player.car];
    assert.notEqual(own, gold);
    assert.equal(own.paint, GARAGE[3]);
    assert.equal(own.golden, undefined);
    assert.ok(Math.hypot(own.x - city.garage.x, own.z - city.garage.z) < 1);
    assert.equal(g.player.driving, true);
  });

  test('no thief comes up on the roof', () => {
    const g = game(40, -5.4, WEST);
    onFoot(g, roof.x, roof.z, 0, roof.y);
    g.input.thieves = 2;
    run(g, 200, () => { assert.ok(!g.state.fight.thieves.some((t) => t.on), 'a thief'); });
  });
});

describe('the golden car goes home', () => {
  function left(x, z) {
    const g = game(x, z, WEST);
    const gold = g.state.cars[1];
    put(g, gold, 80, -5.4, WEST);
    return { ...g, gold };
  }

  test('when he is far away and cannot see it', () => {
    const g = left(300, -5.4);
    g.car.heading = EAST;                                  // his back to it
    run(g, 0.1);
    assert.deepEqual([g.gold.x, g.gold.z, g.gold.heading], [golden.x, golden.z, golden.heading]);
  });

  test('not while he is near it, and not while he drives it', () => {
    const g = left(90, -5.4);
    run(g, 2);
    assert.ok(Math.abs(g.gold.x - 80) < 1);
    const driving = left(300, -5.4);
    driving.player.car = 1;
    driving.gold.role = 'player';
    run(driving, 2);
    assert.ok(Math.abs(driving.gold.x - 80) < 1);
  });

  test('not while he looks at it from far off', () => {
    const g = left(150, -5.4);
    g.car.heading = WEST;                                   // towards it, down the straight street
    run(g, 2);
    assert.ok(Math.abs(g.gold.x - 80) < 1, `${g.gold.x}`);
  });

  test('the traffic never removes it, also when he leaves many cars', () => {
    const g = game();
    for (let i = 0; i < 5; i++) {
      const other = createCar({ x: 600 + i * 8, z: 0, heading: 0 }, 'sedan');
      Object.assign(other, { role: 'parked', since: i + 1 });
      g.state.cars.push(other);
    }
    run(g, 10);
    assert.equal(g.state.cars[1].on, true);
    assert.equal(g.state.cars[1].golden, true);
  });
});

describe('garage and pizza', () => {
  test('the golden car cannot be painted: a sign, no door, no coins, and he can get out', () => {
    const door = city.paintDoor;
    const g = game();
    g.player.car = 1;
    const gold = g.state.cars[1];
    gold.role = 'player';
    g.car.role = 'parked';
    put(g, gold, door.x + 4, door.z, SOUTH);
    g.state.coins = 300;
    g.state.secrets = [true, true, true];
    run(g, 1);
    assert.equal(g.state.garage.ready, false);
    assert.equal(g.state.garage.gold, 1);                   // once, not in every step
    press(g);
    until(g, () => !g.player.driving);
    assert.equal(g.state.garage.phase, 'off');
    assert.equal(gold.paint, GOLDEN.paint);
    assert.equal(g.state.coins, 300);
  });

  test('a pizza is delivered in the golden car, after the tunnel and the roof, and pays once', () => {
    const g = game();
    g.player.car = 1;
    const gold = g.state.cars[1];
    gold.role = 'player';
    g.car.role = 'parked';
    g.state.secrets = [true, true, true];
    put(g, gold, city.pizza.stop.x, city.pizza.stop.z, EAST);
    run(g, 0.3);
    assert.equal(g.state.mission.ready, true);
    press(g);
    assert.equal(g.state.mission.phase, 'on');
    put(g, gold, tunnel.x, tunnel.z, EAST);
    run(g, 1);
    put(g, gold, roof.x, roof.z, EAST, roof.y);
    run(g, 1);
    assert.equal(g.state.mission.phase, 'on');
    assert.ok(Number.isFinite(g.state.mission.aim.x) && Number.isFinite(g.state.mission.aim.z));
    const person = g.state.mission.person ?? city.pizza.stop;
    const spot = world.nearestRoad(person.x, person.z, 0);
    put(g, gold, spot.x, spot.z, spot.heading);
    run(g, 1);
    if (g.state.mission.phase === 'on') {
      // The person is farther from the road than a car counts: he walks the last steps.
      press(g);
      until(g, () => !g.player.driving);
      onFoot(g, person.x + 1, person.z, 0);
      run(g, 0.5);
    }
    assert.equal(g.state.mission.result, 'done');
    assert.equal(g.state.coins, config.mission.coins);
  });
});

describe('how the ramp and the tunnel are drawn', () => {
  // A face is only drawn from the side that its corners turn to. It has to be the side that its direction names.
  function unseen({ p, n, i }) {
    let count = 0;
    let faces = 0;
    for (let k = 0; k < i.length; k += 3) {
      const [a, b, c] = [i.array[k] * 3, i.array[k + 1] * 3, i.array[k + 2] * 3];
      const u = [0, 1, 2].map((d) => p.array[b + d] - p.array[a + d]);
      const v = [0, 1, 2].map((d) => p.array[c + d] - p.array[a + d]);
      const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      if (Math.hypot(...face) < 1e-6) continue;           // the thin end of a side has no area
      faces++;
      if (face[0] * n.array[a] + face[1] * n.array[a + 1] + face[2] * n.array[a + 2] <= 0) count++;
    }
    return { faces, count };
  }

  test('every face of the ramp looks the way it should, the arrows too', () => {
    const piece = city.pieces.find((each) => each.ramps.some((r) => r.deck));
    const out = { concrete: new MeshBuilder(), wood: new MeshBuilder(), decal: new MeshBuilder({ alpha: true }) };
    const only = { ...piece, blocks: [], pools: [], track: null, diagonal: null, ramps: piece.ramps.filter((r) => r.deck) };
    for (const step of writeGroundDetails(only, { sections: [] }, out)) assert.equal(step, undefined);
    const { faces, count } = unseen(out.concrete);
    assert.ok(faces >= 20, `${faces}`);
    assert.equal(count, 0);
  });

  test('the ceiling and the lamps of the tunnel too', () => {
    const piece = city.pieces.find((each) => each.tunnel);
    const out = { plaster: new MeshBuilder(), concrete: new MeshBuilder(), glow: new MeshBuilder(), frames: [] };
    const only = { ...piece, buildings: [], containers: [], fountains: [], rails: [], landmarks: [], walls: [] };
    for (const step of writeBuildings(only, null, out, null, [], () => 0, null)) assert.equal(step, undefined);
    for (const [name, builder] of Object.entries({ ceiling: out.plaster, glass: out.glow })) {
      const { faces, count } = unseen(builder);
      assert.ok(faces >= 2, `${name}: ${faces}`);
      assert.equal(count, 0, name);
    }
  });
});

describe('saving', () => {
  function shelf(value = null) {
    return { value: value === null ? null : JSON.stringify(value) };
  }
  function openStore(s) {
    const state = createState(city);
    const store = createProgressStore(state, { read: () => (s.value === null ? null : JSON.parse(s.value)), write: (v) => { s.value = JSON.stringify(v); return true; }, later: (run) => ({ run }), cancel: () => {} });
    store.restore();
    return { state, store };
  }

  test('a found secret is written at once and is there after closing', () => {
    const s = shelf();
    const first = openStore(s);
    first.state.secrets[1] = true;
    first.state.coins = 100;
    first.store.changed();
    assert.deepEqual(JSON.parse(s.value).secrets, [false, true, false]);
    const again = openStore(s);
    assert.deepEqual(again.state.secrets, [false, true, false]);
    assert.equal(again.state.coins, 100);
  });

  test('two windows: a secret found in either one stays', () => {
    const s = shelf();
    const a = openStore(s);
    const b = openStore(s);
    a.state.secrets[0] = true;
    a.store.write();
    b.state.secrets[2] = true;
    b.store.write();
    assert.deepEqual(JSON.parse(s.value).secrets, [true, false, true]);
    assert.deepEqual(b.state.secrets, [true, false, true]);
  });

  test('saves of the earlier parts load with all they had', () => {
    const old = [
      { v: 1, coins: 340, firstFight: true },                                             // coins and saving
      { v: 1, coins: 90, color: 4, freeColorUsed: true, firstFight: false },              // the garage
      { v: 1, coins: 1200, color: 6, freeColorUsed: true, secrets: [false, false, false], firstFight: true },   // phone and pizza
    ];
    for (const saved of old) {
      const { state, store } = openStore(shelf(saved));
      assert.equal(state.coins, saved.coins);
      assert.equal(state.color, saved.color ?? null);
      assert.equal(state.freeColorUsed, saved.freeColorUsed === true);
      assert.equal(state.fight.before, saved.firstFight);
      assert.deepEqual(state.secrets, [false, false, false]);
      if (saved.color !== undefined) assert.equal(state.cars[0].paint, GARAGE[saved.color]);
      assert.equal(state.cars[1].paint, GOLDEN.paint);
      store.write();
    }
  });
});
