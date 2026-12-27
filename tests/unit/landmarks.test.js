import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../../src/config.js';
import { city } from '../../src/data/city.js';
import { BRIDGE, PIER, STADIUM, bridgeHeight, onPier, stadiumLine, towerPlan, wallsOf } from '../../src/data/landmarks.js';
import { findDeepest } from '../../src/sim/collision.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createInput, createState } from '../../src/state.js';

const dt = config.step;
const world = createWorld(city);
const find = (kind) => city.landmarks.find((l) => l.kind === kind);
// Drives straight on for some seconds. Returns the car and the hardest hit.
function drive(x, z, heading, seconds, speed = 10, type = 'sports') {
  const state = createState({ ...city, smash: [] });
  const [car] = state.cars;
  Object.assign(car, { type, x, z, y: world.groundHeight(x, z), heading, vx: Math.sin(heading) * speed, vz: Math.cos(heading) * speed });
  let hit = 0;
  while (state.time < seconds) { stepWorld(state, { ...createInput(), gas: Math.hypot(car.vx, car.vz) < speed }, world, dt); hit = Math.max(hit, car.hit); }
  return { car, hit };
}

test('the landmarks exist once, and stand far from each other', () => {
  const kinds = city.landmarks.map((l) => l.kind);
  assert.deepEqual([...kinds].sort(), [...new Set(kinds)].sort());
  for (const kind of ['tower', 'stadium', 'bridge', 'pier']) assert.ok(kinds.includes(kind), kind);
  for (const a of city.landmarks) for (const b of city.landmarks) assert.ok(a === b || Math.hypot(a.x - b.x, a.z - b.z) > 300, `${a.kind} and ${b.kind}`);
});

test('shapes go around once, and their walls look to the outside', () => {
  for (const w of wallsOf(towerPlan(17))) assert.ok(w.x * w.nx + w.z * w.nz > 0);
  const line = stadiumLine();
  assert.equal(line.filter((p) => p.gate).length, 2);
  line.forEach((p, i) => {
    const q = line[(i + 1) % line.length];
    assert.ok(Math.abs(Math.hypot(p.nx, p.nz) - 1) < 1e-9);
    assert.ok(p.x * q.z - p.z * q.x < 0, `order at ${p.x}, ${p.z}`);
    assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > 0.5 && Math.hypot(p.x - q.x, p.z - q.z) < 12);
  });
});

test('nobody drives into the tower, and it hides behind nothing', () => {
  const { x, z } = find('tower');
  assert.ok(world.inBuilding(x, z, 0) && world.inBuilding(x + 16, z, 0) && !world.inBuilding(x + 16, z + 16, 0));
  for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0.7, 0.7]]) {
    const { car } = drive(x + dx * 27, z + dz * 27, Math.atan2(-dx, -dz), 3, 15);
    assert.ok(!world.inBuilding(car.x, car.z, 0));
  }
});

test('cars of every size drive through the stadium from one gate to the other', () => {
  const { x, z } = find('stadium');
  for (const type of ['sports', 'truck']) {
    const { car, hit } = drive(x + 85, z, -Math.PI / 2, 17, 10, type);
    assert.equal(hit, 0, type);
    assert.ok(car.x < x - STADIUM.half[0] - STADIUM.depth, `${type} only came to ${car.x - x}`);
  }
  // From the pitch nobody gets into the stands.
  for (let a = 0.3; a < 6.2; a += 0.35) {
    if (Math.abs(Math.sin(a)) > 0.97) continue;
    const { car } = drive(x, z, a, 7, 14);
    assert.ok(Math.abs(car.z - z) < 25 && (Math.abs(car.x - x) < 50 || Math.abs(car.z - z) < 5), `${car.x - x}, ${car.z - z}`);
  }
});

test('the bridge rises softly over the water, and nobody falls off', () => {
  const { z } = find('bridge');
  assert.equal(world.groundHeight(0, z), BRIDGE.top);
  assert.equal(bridgeHeight(BRIDGE.foot), 0);
  for (let x = -BRIDGE.foot; x < BRIDGE.foot; x++) assert.ok(Math.abs(bridgeHeight(x + 1) - bridgeHeight(x)) < 0.08);
  for (const side of [0.35, -0.35]) {
    for (const x of [-60, -20, 0, 20, 45]) {
      const { car } = drive(x, z, side > 0 ? 1.2 : 1.94, 4, 24);
      assert.ok(Math.abs(car.z - z) < 8.7, `${car.z - z} at ${car.x}`);
    }
  }
  for (const x of [-30, 0, 30]) {
    const state = createState({ ...city, smash: [] });
    const [p] = state.players;
    Object.assign(p, { driving: false, x, z, y: world.groundHeight(x, z), view: 0 });
    const input = { ...createInput(), moveY: 1 };
    for (let i = 0; i < 300; i++) { input.jumps++; p.rest = 0; stepWorld(state, input, world, dt); }
    assert.ok(p.z - z < 8.7 && p.y > 3, `${p.z - z}`);
  }
});

test('the pier can be reached by car, is dry and flat, and has a railing all around', () => {
  const { x, z } = find('pier');
  const { car, hit } = drive(x + 30, z, -Math.PI / 2, 11, 12);
  assert.ok(car.x < x - 80 && hit === 0, `${car.x - x}, ${hit}`);
  assert.ok(Math.abs(car.y - PIER.y) < 0.02);
  for (let d = 1; d < PIER.length + PIER.head.length - 1; d += 3) {
    assert.equal(world.groundHeight(x - d, z), PIER.y);
    assert.equal(world.waterDepth(x - d, z), 0);
    assert.equal(world.onBeach(x - d, z), false);
  }
  assert.ok(world.waterDepth(x - 30, z + 30) > 0.1 && world.waterDepth(x - 30) > 0.1, 'the beach beside it is as before');
  for (const [d, side] of [[20, 1], [60, -1], [100, 1], [120, -1]]) {
    for (const angle of [0, Math.PI]) {
      const { car } = drive(x - d, z + side * 3, angle, 2.5, 14);
      assert.ok(onPier(city.pier, car.x, car.z), `${car.x - x}, ${car.z - z}`);
    }
  }
  const end = drive(x - 100, z + 12, -Math.PI / 2, 4, 14).car;
  assert.ok(end.x > x - PIER.length - PIER.head.length && end.x > city.limits.x0);
});

test('nobody walks around the pier through the deep water', () => {
  const { x, z } = find('pier');
  for (const side of [1, -1]) {
    const state = createState({ ...city, smash: [] });
    const [p] = state.players;
    Object.assign(p, { driving: false, x: x - 28, z: z + side * 16, y: world.groundHeight(x - 28, z + side * 16), view: -Math.PI / 2 - side * 0.6 });
    for (let i = 0; i < 900; i++) { p.rest = 0; stepWorld(state, { ...createInput(), moveY: 1 }, world, dt); }
    assert.ok(p.x > x - 34 && Math.abs(p.z - z) > PIER.half, `${p.x - x}, ${p.z - z}`);
  }
});

test('the garage place is free and next to a street', () => {
  const { x, z, heading } = city.garage;
  for (let d = -3; d <= 3; d++) assert.ok(!findDeepest(world.grid, x + Math.sin(heading) * d, z + Math.cos(heading) * d, 1.2, {}));
  assert.equal(world.groundHeight(x, z), 0);
  assert.ok(world.nearestRoad(x, z, heading).distance < 10);
  assert.ok(Math.hypot(x, z) < 150);
});

test('five districts, each with its own sidewalks', () => {
  const colors = new Map();
  for (const p of city.pieces.filter((p) => p.ground && p.ground.x1 - p.ground.x0 >= 120 && p.ground.z1 - p.ground.z0 >= 120)) colors.set(p.walk.join(), (colors.get(p.walk.join()) ?? 0) + 1);
  assert.equal(colors.size, 5);
  for (const n of colors.values()) assert.ok(n >= 6);
});
