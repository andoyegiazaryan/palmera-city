import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../../src/config.js';
import { city } from '../../src/data/city.js';
import { clip, clipLine, roundShape, shapeDistance, shapeOutline, shrink } from '../../src/data/shape.js';
import { stepCar } from '../../src/sim/car.js';
import { stepCrashes } from '../../src/sim/crash.js';
import { driveTraffic } from '../../src/sim/traffic.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createCar, createInput, createState } from '../../src/state.js';

const dt = config.step;
const world = createWorld(city);
const { nodes, edges } = world.roads;
const cut = city.pieces.filter((p) => p.diagonal);
const square = [[50, 50], [-50, 50], [-50, -50], [50, -50]];

test('shapes can be cut, made smaller, and get round corners', () => {
  const k = Math.SQRT1_2;
  const half = clip(square, k, -k, 8);
  assert.equal(half.length, 3);
  for (const [x, z] of half) assert.ok((x - z) * k > 7.999);
  assert.equal(clip(square, k, -k, 80).length, 0);
  const shape = roundShape(half, () => 2.5);
  for (const [x, z] of shapeOutline(shape, 0)) assert.ok(Math.abs(shapeDistance(shape, x, z)) < 1e-6);
  for (const [x, z] of shapeOutline(shape, 0.3)) assert.ok(Math.abs(shapeDistance(shape, x, z) + 0.3) < 1e-6);
  for (const [x, z] of shrink(half, 3)) assert.ok(shapeDistance(shape, x, z) < -2.9);
  assert.ok(shapeDistance(shape, 0, 0) > 7.9 && shapeDistance(shape, 40, -40) < -9);
  const parts = clipLine([-20, 0], [20, 0], { x: 0, z: 0, dx: 0, dz: 1 }, 5);
  assert.deepEqual(parts.flat(2).map(Math.abs).sort((a, b) => a - b), [0, 0, 0, 0, 5, 5, 20, 20]);
});

test('three streets are not straight like the others, and there are at least two squares', () => {
  assert.equal(city.roads.filter((r) => r.kind === 'diagonal').length, 2);
  assert.ok(city.roads.some((r) => r.kind === 'lane'));
  assert.equal(cut.length, 6);
  assert.ok(cut.every((p) => p.blocks.length === 2));
  assert.ok(city.pieces.filter((p) => p.id.startsWith('square-')).length >= 2);
  assert.ok(city.pieces.some((p) => p.id.startsWith('park-') && !p.diagonal), 'one park is still whole');
});

test('nothing hangs over the diagonal streets, and everything on a cut block stands on it', () => {
  for (const p of cut) {
    const { x, z, dx, dz } = p.diagonal;
    const free = (px, pz) => Math.abs((px - x) * -dz + (pz - z) * dx) - 8;
    const things = [...p.trees, ...p.palms, ...p.lamps, ...p.props.map((o) => [o.x, o.z])];
    for (const [px, pz] of things) {
      assert.ok(free(px, pz) > 0.5, `${p.id}: in the way at ${px}, ${pz}`);
      assert.ok(p.blocks.some((b) => shapeDistance(b.shape, px, pz) < -0.4), `${p.id}: beside the block at ${px}, ${pz}`);
    }
    for (const s of p.smash) assert.ok(free(s.x, s.z) > 1, `${p.id}: ${s.kind}`);
    for (const c of p.containers) assert.ok(free(c.x, c.z) > 6);
    for (const b of p.buildings) for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) assert.ok(free(b.x + (sx * b.w) / 2, b.z + (sz * b.d) / 2) > 4.5, `${p.id}: house`);
    for (const c of p.containers.filter((c) => c.level)) assert.ok(p.containers.some((o) => (o.level ?? 0) === c.level - 1 && Math.hypot(o.x - c.x, o.z - c.z) < 1), 'a container floats');
  }
});

test('the road is flat in the middle of a cut block, and beside it are sidewalk and grass', () => {
  const p = cut.find((q) => q.id.startsWith('park-'));
  const { x, z, dx, dz } = p.diagonal;
  for (let s = -84; s <= 84; s += 3) for (const side of [-7.5, 0, 7.5]) assert.equal(world.groundHeight(x + dx * s - dz * side, z + dz * s + dx * side), 0, `${s}, ${side}`);
  for (const side of [-10, 10]) assert.equal(world.groundHeight(x - dz * side, z + dx * side), config.world.curb);
  assert.equal(world.onGrass(x + dx * 10 - dz * 4, z + dz * 10 + dx * 4), false);
  assert.equal(world.onGrass(x + dx * 14 - dz * 20, z + dz * 14 + dx * 20), true);
});

test('cars can go every way at the wide crossings, but not around the sharp corner', () => {
  const node = nodes.findIndex((n) => n.x === 240 && n.z === -240);
  assert.equal(nodes[node].out.length, 6);
  for (const e of edges.filter((e) => e.to === node)) {
    assert.ok(e.enter > 20, 'the stop line is farther back');
    assert.ok(e.next.length >= 3);
    for (const { edge } of e.next) assert.ok(e.dx * edges[edge].dx + e.dz * edges[edge].dz > -0.3);
  }
  const far = edges.find((e) => nodes[e.to].x === 0 && nodes[e.to].z === 0);
  assert.equal(far.enter, 10);
});

test('traffic drives through the wide crossings for 5 minutes, stays on the road, and nobody gets stuck', () => {
  const state = createState({ ...city, smash: [], secrets: null });      // only the traffic, no golden car
  Object.assign(state.cars[0], { x: 40, z: -8.7 });
  const types = ['sedan', 'limo', 'van', 'truck', 'hatch'];
  const near = (x, z) => [[240, -240], [360, -120], [360, 240], [240, 360]].some(([a, b]) => Math.hypot(a - x, b - z) < 150);
  const list = edges.map((e, i) => i).filter((i) => edges[i].kind === 'diagonal' || (edges[i].kind === 'street' && near(edges[i].x, edges[i].z)));
  for (let k = 0; k < 24; k++) {
    const edge = list[Math.floor((k * list.length) / 24)];
    const e = edges[edge];
    const car = createCar(world.roads.point(e, e.length * 0.45, e.lane, {}), types[k % 5]);
    Object.assign(car, { role: 'traffic', edge, next: 0, lane: e.lane, pace: 10, vx: e.dx * 7, vz: e.dz * 7 });
    state.cars.push(car);
  }
  const still = state.cars.map(() => 0);
  let turns = 0;
  for (let t = 0; t < 300; t += dt) {
    state.time += dt;
    for (let i = 1; i < state.cars.length; i++) {
      const before = state.cars[i].edge;
      stepCar(state.cars[i], driveTraffic(state, i, world, dt), world, dt);
      if (before !== state.cars[i].edge && (edges[before].kind === 'diagonal') !== (edges[state.cars[i].edge].kind === 'diagonal')) turns++;
    }
    stepCrashes(state);
    for (let i = 1; i < state.cars.length; i++) {
      const c = state.cars[i];
      still[i] = Math.hypot(c.vx, c.vz) < 0.3 ? still[i] + dt : 0;
      assert.ok(still[i] < 40, `${c.type} stands at ${c.x.toFixed(0)}, ${c.z.toFixed(0)}`);
      if (Math.max(Math.abs(c.x), Math.abs(c.z)) < 470) assert.ok(world.groundHeight(c.x, c.z) < 0.1, `${c.type} on the sidewalk at ${c.x.toFixed(1)}, ${c.z.toFixed(1)}`);
    }
  }
  assert.ok(turns > 8, `${turns}`);
  assert.ok(state.cars.every((c) => c.rescues === 0));
});

test('people can walk around both parts of a cut block and cross all six streets', () => {
  const { points, ways } = world.paths;
  const crossing = ways.filter((w) => w.street && Math.hypot(points[w.from].x - 240, points[w.from].z + 240) < 40);
  assert.equal(crossing.length / 2, 6);
  for (const w of ways) {
    const [a, b] = [points[w.from], points[w.to]];
    for (let t = 0; t <= 1; t += 0.1) {
      const height = world.groundHeight(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
      if (!w.street) assert.ok(height > 0.1, `off the sidewalk at ${a.x}, ${a.z}`);
    }
  }
  for (const p of points) assert.ok(p.out.length > 0, `nobody can leave ${p.x}, ${p.z}`);
});

test('a player drives the whole avenue at top speed without touching anything', () => {
  for (const { from, to } of city.roads.filter((r) => r.kind === 'diagonal')) {
    const state = createState({ ...city, smash: [] });
    const [car] = state.cars;
    const l = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const [dx, dz] = [(to[0] - from[0]) / l, (to[1] - from[1]) / l];
    Object.assign(car, { x: from[0] - dz * 4, z: from[1] + dx * 4, heading: Math.atan2(dx, dz), vx: dx * 30, vz: dz * 30 });
    let hits = 0;
    while (Math.hypot(car.x - from[0], car.z - from[1]) < l - 20 && state.time < 40) { stepWorld(state, { ...createInput(), gas: true }, world, dt); hits = Math.max(hits, car.hit); }
    assert.equal(hits, 0);
    assert.ok(state.time < 20, `${state.time}`);
  }
});
