import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../../src/config.js';
import { city } from '../../src/data/city.js';
import { distanceTo } from '../../src/data/terrain.js';
import { stepCar } from '../../src/sim/car.js';
import { findDeepest } from '../../src/sim/collision.js';
import { stepCrashes } from '../../src/sim/crash.js';
import { driveTraffic } from '../../src/sim/traffic.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createCar, createInput, createState } from '../../src/state.js';

const dt = config.step;
const world = createWorld(city);
const { points, length, width } = city.ring;
const { nodes, edges } = world.roads;
const ring = edges.filter((e) => e.kind === 'ring');
// The nearest point of the ring, and how far it is.
const nearest = (x, z) => points.reduce((best, p, i) => { const d = Math.hypot(p.x - x, p.z - z); return d < best.d ? { d, i } : best; }, { d: Infinity, i: 0 });

test('the ring road is about 4.5 km long, without sharp curves', () => {
  assert.ok(length > 4300 && length < 4700, `${length}`);
  assert.ok(Math.max(...points.map((p) => p.bend)) < 1 / 45);
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < 3, `gap at ${p.x}, ${p.z}`);
  });
});

test('ten streets and a winding lane lead to it, and no road ends anywhere', () => {
  const meets = nodes.filter((n) => n.out.length > 2 && n.out.some((i) => edges[i].kind === 'ring'));
  assert.equal(meets.length, 11);
  assert.equal(meets.filter((n) => n.out.some((i) => edges[i].kind === 'lane')).length, 1);
  for (const n of nodes) assert.ok(n.out.length >= 2, `${n.x}, ${n.z}`);
  for (const e of edges) assert.ok(e.next.length, `${e.x}, ${e.z}`);
  // From one place on the ring every road can be reached.
  const seen = new Set([edges.indexOf(ring[0])]);
  for (const i of seen) for (const { edge } of edges[i].next) seen.add(edge);
  assert.equal(seen.size, edges.length);
});

test('no piece for cars is short, and the last part before a crossing is straight', () => {
  for (const e of ring) {
    assert.ok(e.length >= 20, `${e.length}`);
    const corner = Math.abs(nodes[e.to].x) > city.size + 20 && Math.abs(nodes[e.to].z) > city.size + 20;       // where the lane begins
    if (!e.joint) assert.ok(e.length >= (corner ? 29 : 44), `${e.length} before a crossing`);
  }
});

test('nothing stands on the ring road or on the streets to it', () => {
  for (const p of points) assert.ok(!findDeepest(world.grid, p.x, p.z, width / 2 + 0.5, {}), `${p.x}, ${p.z}`);
});

test('nobody gets out of the world: rails and walls are closed all around', () => {
  for (let i = 0; i < points.length; i += 9) {
    const p = points[i];
    if (p.x < city.shore + 30 && Math.abs(p.z) < city.size) continue;               // the beach is open
    const state = createState({ ...city, smash: [] });
    const [player] = state.players;
    const angle = Math.atan2(-p.rx, -p.rz) + ((i % 5) - 2) * 0.25;
    Object.assign(player, { driving: false, x: p.x, z: p.z, view: angle, heading: angle });
    const input = { ...createInput(), moveY: 1 };
    for (let k = 0; k < 60 * 6; k++) { input.jumps++; player.rest = 0; stepWorld(state, input, world, dt); }
    const { d, i: at } = nearest(player.x, player.z);
    const q = points[at];
    const out = (player.x - q.x) * -q.rx + (player.z - q.z) * -q.rz;
    assert.ok(d < 60 && out < 18, `${out.toFixed(1)} m outside at ${player.x.toFixed(0)}, ${player.z.toFixed(0)}`);
  }
});

test('a fast driver laps the ring in both directions without touching anything', () => {
  for (const way of [1, -1]) {
    const state = createState({ ...city, smash: [] });
    const [car] = state.cars;
    const n = points.length;
    const lane = 4 * way;
    const goal = (i) => { const p = points[((i % n) + n) % n]; return [p.x + p.rx * lane, p.z + p.rz * lane]; };
    let at = 40;
    [car.x, car.z] = goal(at);
    car.heading = Math.atan2(goal(at + way)[0] - car.x, goal(at + way)[1] - car.z);
    const from = at;
    let hits = 0;
    let highest = 0;
    while (Math.abs(at - from) < n && state.time < 220) {
      while (Math.hypot(goal(at)[0] - car.x, goal(at)[1] - car.z) < 16) at += way;
      const [x, z] = goal(at);
      const turn = Math.atan2(x - car.x, z - car.z) - car.heading;
      const steer = Math.max(-1, Math.min(1, -Math.atan2(Math.sin(turn), Math.cos(turn)) * 5));
      stepWorld(state, { ...createInput(), gas: true, steer }, world, dt);
      hits = Math.max(hits, car.hit);
      highest = Math.max(highest, car.y);
      assert.ok(!car.air && Math.abs(car.y - world.groundHeight(car.x, car.z)) < 0.05, 'the wheels stay on the road');
      assert.ok(nearest(car.x, car.z).d < width / 2, `off the road at ${car.x.toFixed(0)}, ${car.z.toFixed(0)}`);
    }
    assert.ok(state.time > 120 && state.time < 200, `${state.time} s`);
    assert.ok(highest > 9, `${highest} m`);
    assert.equal(hits, 0);
    assert.equal(car.rescues, 0);
  }
});

test('traffic drives on the ring for 5 minutes, and nobody gets stuck', () => {
  const state = createState({ ...city, smash: [], secrets: null });      // only the traffic, no golden car
  Object.assign(state.cars[0], { x: 40, z: -8.7 });
  const types = ['sedan', 'limo', 'van', 'truck', 'hatch'];
  const list = edges.map((e, i) => i).filter((i) => edges[i].kind === 'ring' && edges[i].length > 20);
  for (let k = 0; k < 40; k++) {
    const edge = list[Math.floor((k * list.length) / 40)];
    const e = edges[edge];
    const car = createCar(world.roads.point(e, e.length * 0.4, e.lane, {}), types[k % 5]);
    Object.assign(car, { role: 'traffic', edge, next: 0, lane: e.lane, pace: 10, vx: e.dx * 7, vz: e.dz * 7 });
    state.cars.push(car);
  }
  const still = state.cars.map(() => 0);
  let [sum, count] = [0, 0];
  for (let t = 0; t < 300; t += dt) {
    state.time += dt;
    for (let i = 1; i < state.cars.length; i++) stepCar(state.cars[i], driveTraffic(state, i, world, dt), world, dt);
    stepCrashes(state);
    for (let i = 1; i < state.cars.length; i++) {
      const c = state.cars[i];
      const e = edges[c.edge];
      const v = Math.hypot(c.vx, c.vz);
      still[i] = v < 0.3 ? still[i] + dt : 0;
      assert.ok(still[i] < 25, `${c.type} stands at ${c.x.toFixed(0)}, ${c.z.toFixed(0)}`);
      if (e.kind !== 'ring') continue;
      sum += v; count++;
      const side = (c.x - e.x) * -e.dz + (c.z - e.z) * e.dx;
      const s = (c.x - e.x) * e.dx + (c.z - e.z) * e.dz;
      const turning = nodes[e.from].out.length > 2 && s < 24;
      if (world.hill(c.x, c.z) > 0.01) assert.ok(Math.abs(c.y - world.groundHeight(c.x, c.z)) < 0.05, `${c.type} ${c.y} not on the ground ${world.groundHeight(c.x, c.z)} at ${c.x}, ${c.z}, ${t} s`);
      if (e.joint && !turning) assert.ok(side > 0.5 && side < 8.5, `${c.type} leaves its half of the road at ${c.x.toFixed(0)}, ${c.z.toFixed(0)}: ${side.toFixed(1)}`);
    }
  }
  assert.ok(sum / count > 7.5, `${sum / count} m/s`);
  assert.ok(state.cars.every((c) => c.rescues === 0));
});

test('next to the ring road is grass, on it is asphalt', () => {
  assert.equal(world.onGrass(0, -city.size - 80), false, 'the street to the ring');
  assert.equal(world.onGrass(60, -city.size - 60), true);
  for (let i = 0; i < points.length; i += 20) assert.equal(world.onGrass(points[i].x, points[i].z), false, `${points[i].x}, ${points[i].z}`);
});

test('the slopes are gentle, and the road never leans to the side', () => {
  const { height, lane } = city;
  const check = (line, most, lean, half) => line.forEach((p, i) => {
    const q = line[i + 1];
    if (!q) return;
    const slope = Math.abs(height(q.x, q.z) - height(p.x, p.z)) / Math.hypot(q.x - p.x, q.z - p.z);
    assert.ok(slope < most, `${(slope * 100).toFixed(1)}% at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
    const side = Math.abs(height(p.x + p.rx * half, p.z + p.rz * half) - height(p.x - p.rx * half, p.z - p.rz * half)) / (half * 2);
    assert.ok(side < lean, `leans ${(side * 100).toFixed(1)}% at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
  });
  check(points, 0.08, 0.01, 8);
  check(lane.points, 0.1, 0.07, 5);
  for (const v of [-360, 0, 360]) {
    const street = Array.from({ length: 50 }, (_, i) => 490 + i * 2);
    check(street.map((d) => ({ x: v, z: -d, rx: 1, rz: 0 })), 0.1, 0.02, 9);
    check(street.map((d) => ({ x: d, z: v, rx: 0, rz: 1 })), 0.1, 0.02, 9);
  }
});

test('the ground has no steps, the city and the coast are flat', () => {
  const { height, limits } = city;
  assert.ok(city.pieces.flatMap((p) => p.buildings).filter((b) => b.x > city.shore).every((b) => distanceTo(city.flats, b.x, b.z) === 0), 'houses stand on flat ground');
  for (let x = limits.x0; x < limits.x1; x += 5) {
    for (let z = limits.z0; z < limits.z1; z += 5) {
      const h = height(x, z);
      if (Math.abs(z - 535) < 10 && Math.abs(x) < 135) continue;                      // the bridge
      if (distanceTo(city.flats, x, z) === 0 || x < city.shore || z > 545 || (x < -500 && z > -480)) assert.ok(h < 0.05, `${h} at ${x}, ${z}`);
      assert.ok(h >= 0 && Math.abs(height(x + 0.5, z) - h) < 0.3 && Math.abs(height(x, z + 0.5) - h) < 0.3, `step at ${x}, ${z}`);
    }
  }
});

test('a car that is stuck on the hill comes back on the road, not under it', () => {
  const p = points.reduce((a, b) => (city.height(a.x, a.z) > city.height(b.x, b.z) ? a : b));
  const spot = world.nearestRoad(p.x + p.rx * 14, p.z + p.rz * 14, 0);
  assert.ok(spot.y > 9 && Math.abs(spot.y - world.groundHeight(spot.x, spot.z)) < 1e-6);
});
