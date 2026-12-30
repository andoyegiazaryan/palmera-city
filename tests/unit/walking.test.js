import assert from 'node:assert/strict';
import test from 'node:test';
import { config } from '../../src/config.js';
import { city } from '../../src/data/city.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { distanceToCar } from '../../src/sim/walker.js';
import { createInput, createState } from '../../src/state.js';

const dt = config.step;
const world = createWorld(city);
const { radius } = config.walker;
const angles = [0, 0.4, 0.8, 1.2, Math.PI / 2, 2, 2.4, 2.8, Math.PI, 3.7, 4.4, 5.2, 5.9];

function run(state, input, seconds, check, where = world) {
  for (let i = 0; i < seconds / dt; i++) { stepWorld(state, input, where, dt); check?.(state.players[0]); }
}
// A game with the car at one place, standing still.
function parked(x, z, heading, source = city) {
  const state = createState(source);
  const y = world.groundHeight(x, z);
  Object.assign(state.cars[0], { x, y, z, heading });
  return state;
}
function walking(x, z, view = 0) {
  const state = createState(city);
  Object.assign(state.players[0], { driving: false, x, z, y: world.groundHeight(x, z), heading: view, view });
  return state;
}
const speed = (p) => Math.hypot(p.vx, p.vz);
const outside = (x, z) => x < city.limits.x0 || x > city.limits.x1 || z < city.limits.z0 || z > city.limits.z1;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

test('walks at 2 m/s, runs at 6 m/s, and goes where the thumb points', () => {
  const state = walking(20, 0, Math.PI / 2);                 // the camera looks along +x
  const [p] = state.players;
  const input = createInput();
  input.moveY = 0.6;
  run(state, input, 1);
  assert.ok(Math.abs(speed(p) - 2) < 0.05, `${speed(p)}`);
  assert.ok(p.vx > 1.9);
  input.moveY = 1;
  run(state, input, 1);
  assert.ok(Math.abs(speed(p) - 6) < 0.05, `${speed(p)}`);
  Object.assign(input, { moveX: 1, moveY: 0 });
  Object.assign(p, { view: 0, rest: 0 });
  run(state, input, 0.5);
  assert.ok(p.vx < -5, 'right is -x when looking along +z');
  Object.assign(input, { moveX: 0 });
  run(state, input, 1);
  assert.ok(speed(p) < 0.01);
});

test('jumps 1.2 m, once for every tap, and also for a tap shorter than a step', () => {
  const state = walking(20, 0);
  const [p] = state.players;
  const input = createInput();
  let highest = 0;
  input.jumps++;
  run(state, input, 3, () => { highest = Math.max(highest, p.y); });
  assert.ok(highest > 1.1 && highest < 1.3, `${highest}`);
  assert.equal(p.air, false);
  assert.equal(p.y, 0);
  input.jumps++;
  run(state, input, dt);
  assert.equal(p.air, true);
});

test('jumps over a garden wall, but not over the city wall or the sea wall', () => {
  const go = (x, z, view) => {
    const state = walking(x, z, view);
    const input = { ...createInput(), moveY: 1 };
    run(state, input, 6, () => { input.jumps++; });
    return state.players[0];
  };
  const low = city.walls.filter((w) => !w.sea && !w.pier && w.height < 1 && Math.hypot(w.to[0] - w.from[0], w.to[1] - w.from[1]) > 12);
  assert.ok(low.length > 3);
  const over = low.filter(({ from, to }) => {
    const [x, z] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    return from[0] === to[0] ? go(x + 3, z, -Math.PI / 2).x < x - 1 : go(x, z + 3, Math.PI).z < z - 1;
  });
  assert.ok(over.length > low.length / 2, `over ${over.length} of ${low.length} garden walls`);
  assert.ok(go(-200, city.harbor.quay - 6, 0).z < city.limits.z1, 'the harbor wall stops');
  assert.ok(go(city.shore + 7, -60, -Math.PI / 2).x > city.shore - 0.1, 'the sea wall stops');
});

test('the beach can be reached through the openings, and deep water stops the player', () => {
  for (const z of [-450, -210, -150, -90, 30, 90, 210, 390]) {
    const state = walking(city.shore + 6.6, z, -Math.PI / 2);
    const [p] = state.players;
    const input = { ...createInput(), moveY: 1 };
    run(state, input, 14);
    assert.ok(p.x < city.shore - 28 && p.x > city.limits.x0, `${p.x} at ${z}`);
    assert.ok(world.waterDepth(p.x) > 0.1 && world.waterDepth(p.x) < 0.5);
    assert.ok(Math.abs(p.y - world.groundHeight(p.x, p.z)) < 0.05);
    Object.assign(p, { view: Math.PI / 2, rest: 0 });
    run(state, input, 14);
    assert.ok(p.x > city.shore, `back again, ${p.x}`);
  }
});

test('nobody walks around the end of the beach', () => {
  for (const [z, view] of [[5 - city.size, Math.PI], [city.size - 5, 0]]) {
    for (const out of [5, 15, 25, 31]) {
      const x = city.shore - out;
      const state = walking(x, z, view);
      run(state, { ...createInput(), moveY: 1 }, 5, (p) => { state.players[0].rest = 0; void p; });
      assert.ok(Math.abs(state.players[0].z) < city.size, `${x}: ${state.players[0].z}`);
    }
  }
});

test('getting out works next to every side and corner of every building', () => {
  let count = 0;
  let painting = 0;
  let hungry = 0;
  for (const b of city.buildings) {
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      for (const heading of angles) {
        // As close to the wall as the car can get.
        const state = parked(b.x + sx * (b.w / 2 + 1.05), b.z + sz * (b.d / 2 + 1.05), heading, { ...city, smash: [] });
        run(state, createInput(), 0.5);
        const [car] = state.cars;
        if (outside(car.x, car.z) || world.pushWalker(car.x, car.z, 0.5, car.y)) continue;
        const where = `${b.x}, ${b.z}, side ${sx} ${sz}, heading ${heading}`;
        // At the garage door the button is the paint can, see sim/garage.js.
        if (state.garage.ready) {
          assert.ok(Math.abs(b.x + b.w / 2 - city.paintDoor.x) < 0.1 && sx === 1 && sz === 0, `a paint can away from the door: ${where}`);
          painting++;
          continue;
        }
        // At the pizza shop it is the pizza, see sim/mission.js.
        if (state.mission.ready) {
          assert.ok(Math.abs(car.x - city.pizza.door.x) < config.mission.shop.along && car.z > city.pizza.door.z, `a pizza away from the shop: ${where}`);
          hungry++;
          continue;
        }
        const input = { ...createInput(), actions: 1 };
        run(state, input, 0.2);
        const [p] = state.players;
        assert.equal(p.driving, false, where);
        assert.ok(!world.inBuilding(p.x, p.z, radius * 0.9, p.y), `in a building: ${where}`);   // on the roof is not in it
        assert.ok(!world.pushWalker(p.x, p.z, radius * 0.9, p.y), `in a wall: ${where}`);
        assert.ok(distanceToCar(car, p.x, p.z) > radius * 0.9, `in the car: ${where}`);
        assert.ok(Math.hypot(p.x - car.x, p.z - car.z) < 6, `too far: ${where}`);
        count++;
      }
    }
  }
  assert.ok(count > 3000, `${count}`);
  assert.ok(painting > 0 && hungry > 0);
});

test('getting out and in again works on every ramp', () => {
  for (const r of city.ramps) {
    for (const along of [-3, -1, 0, 1, 2.5]) {
      for (const turn of [0, Math.PI / 2, Math.PI]) {
        const state = parked(r.x + Math.sin(r.angle) * along, r.z + Math.cos(r.angle) * along, r.angle + turn, { ...city, smash: [] });
        const input = { ...createInput(), actions: 1 };
        run(state, input, 1.5);
        const [p] = state.players;
        const where = `ramp ${r.x}, ${r.z}, ${along}, ${turn}`;
        assert.equal(p.driving, false, where);
        assert.ok(Math.abs(p.y - world.groundHeight(p.x, p.z)) < 0.05, where);
        assert.equal(p.action, 'enter', where);
        input.actions++;
        run(state, input, 0.1);
        assert.equal(p.driving, true, where);
      }
    }
  }
});

test('nobody gets out through a wall, and a narrow place uses the nearest free spot', () => {
  const solids = [{ x: 1.5, z: 0, w: 0.3, d: 12, angle: 0 }, { x: -1.5, z: 0, w: 0.3, d: 12, angle: 0 }];
  const lane = { spawn: { x: 0, z: 0, heading: 0 }, smash: [], solids, blocks: [], roads: [] };
  const state = createState(lane);
  run(state, { ...createInput(), actions: 1 }, 0.5, null, createWorld(lane));
  const [p] = state.players;
  assert.equal(p.driving, false);
  assert.ok(Math.abs(p.x) < 1.2 && Math.abs(p.z) > 2 && Math.abs(p.z) < 4, `${p.x}, ${p.z}`);
});

test('a fast car brakes first, forwards and backwards', () => {
  for (const v of [30, -10]) {
    const state = createState({ ...city, smash: [] });
    const [car] = state.cars;
    Object.assign(car, { x: 100 * Math.sign(v), z: -2.9, heading: -Math.PI / 2, vx: -v });
    const [p] = state.players;
    run(state, { ...createInput(), gas: true, actions: 1 }, 2.5);
    assert.equal(p.driving, false, `${v}`);
    const { x } = car;
    run(state, { ...createInput(), gas: true, actions: 1 }, 1);
    assert.equal(car.x, x, 'the parked car stays where it is');
  }
});

test('the camera moves back 2 seconds after the last drag, on foot and in the car', () => {
  const state = walking(20, 0);
  const [p] = state.players;
  const input = createInput();
  input.turned = 200;
  run(state, input, 1.9);
  assert.ok(Math.abs(p.view + 200 * config.look.perPixel) < 1e-9);
  run(state, input, 2.5);
  assert.ok(Math.abs(wrap(p.view - p.heading)) < 0.05);
  const drive = createState(city);
  run(drive, { ...createInput(), turned: -150 }, 1.9);
  assert.ok(drive.players[0].look > 0.9);
  run(drive, { ...createInput(), turned: -150 }, 2.5);
  assert.ok(Math.abs(drive.players[0].look) < 0.05);
});

test('fences stop the player, small things roll away, and piles fall', () => {
  // The middle of a garden fence: two meters in front of it, and then straight towards it.
  const homes = city.pieces.find((p) => p.id === 'homes-1');
  const fence = homes.smash.filter((s) => s.kind === 'fence')[7];
  const [dx, dz] = [Math.sin(fence.angle), Math.cos(fence.angle)];
  const state = walking(fence.x - dx * 2, fence.z - dz * 2, fence.angle);
  const [p] = state.players;
  run(state, { ...createInput(), moveY: 1 }, 2);
  const gone = (p.x - fence.x) * dx + (p.z - fence.z) * dz;
  assert.ok(gone < -0.2 && gone > -0.8, `${gone}`);
  const place = { spawn: city.spawn, smash: [{ kind: 'box', x: 0, z: 2 }, { kind: 'box', x: 0, z: 2, y: 0.51 }], solids: [], blocks: [], roads: [] };
  const small = createState(place);
  Object.assign(small.players[0], { driving: false });
  run(small, { ...createInput(), moveY: 0.6 }, 3, null, createWorld(place));
  assert.ok(small.smash.every((s) => s.away >= 0));
  assert.ok(small.smash[1].y < 0.4, 'the upper box fell');
  assert.ok(small.players[0].z > 3);
});

test('wild walking never leaves the city, a building stays closed, and nobody gets stuck', () => {
  let seed = 5;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const [x, z] of [[40, -12], [-60, -40], [-60, 50], [58, 60], [-city.size - 12, 10], [118, -118], [34, -50], [95, 70], [-430, 430], [380, -400], [300, 420]]) {
    const state = walking(x, z, rnd() * 6);
    const [p] = state.players;
    const input = createInput();
    let far = 0;
    let last = { x: p.x, z: p.z };
    for (let i = 0; i < 90 / dt; i++) {
      if (i % 45 === 0) {
        const a = rnd() * 6.283;
        const push = rnd() < 0.7 ? 1 : 0.5;
        Object.assign(input, { moveX: Math.cos(a) * push, moveY: Math.sin(a) * push, turned: input.turned + (rnd() - 0.5) * 300 });
        if (rnd() < 0.5) input.jumps++;
      }
      stepWorld(state, input, world, dt);
      assert.ok(!world.inBuilding(p.x, p.z, 0), `inside a building at ${p.x}, ${p.z}`);
      assert.ok(!outside(p.x, p.z), `left the city at ${p.x}, ${p.z}`);
      assert.ok(Number.isFinite(p.x + p.y + p.z + p.heading + p.view));
      if (i % 900 === 899) { far += Math.hypot(p.x - last.x, p.z - last.z); last = { x: p.x, z: p.z }; }
    }
    assert.ok(far > 25, `moved only ${far.toFixed(1)} m from ${x}, ${z}`);
  }
});
