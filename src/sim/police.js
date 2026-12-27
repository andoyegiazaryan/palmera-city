// Police robot cars. They drive with the same car rules as the player, only the steering and the pedals come
// from here. Far away they follow the roads to the place where they saw the player last. Close by, with a free
// way, they drive straight at him. They never appear in view, and nobody can get into them.
import { config } from '../config.js';
import { bodyOf, createCar } from '../state.js';
import { findDeepest } from './collision.js';
import { random } from './random.js';
import { hidden } from './sight.js';
import { typeOf } from './types.js';

const pedals = { steer: 0, gas: 0, brake: 0, stop: 0 };
const spot = { x: 0, z: 0 };
const contact = { nx: 0, nz: 0, depth: 0 };
const clamp = (v) => Math.max(-1, Math.min(1, v));

// sees: the player can be seen now. arrived: waits where it wanted to go. road: car.edge fits where it is.
const createUnit = () => ({
  kind: 'police', on: false, down: 0, hits: 0, slot: -1, x: 0, y: 0, z: 0,
  sees: false, look: 0, arrived: false, quiet: 0, road: false,
  still: 0, reverse: 0, side: 1, waiting: 0, pass: 0, checked: 0, lost: false, from: { x: 0, z: 0 },
});

// goal: where the player was seen last. map: how far it is from there for every road. Own random numbers.
export const createPolice = () => ({
  units: Array.from({ length: config.police.count }, createUnit),
  wait: 0, delay: 0, stars: 0, reported: 0, plan: 0, seed: 41,
  goal: { x: 0, z: 0 },
  map: { edge: 0, s: 0, dist: [], queue: [] },
});

// input.police: how many cars may drive
export function stepPolice(state, input, world, dt) {
  const c = config.police;
  const { police, chaos } = state;
  const body = bodyOf(state, state.players[0]);
  const chase = chaos.stars > 0;
  if (chase && !police.stars) police.delay = c.delay[chaos.stars - 1];
  // The player got away: they drive off somewhere else.
  if (!chase && police.stars) leave(police, world, body);
  police.stars = chaos.stars;
  // Every new crime tells them where he is.
  if (chase && chaos.points > police.reported) report(police, body);
  police.reported = chaos.points;
  police.delay = Math.max(0, police.delay - dt);
  police.plan -= dt;
  if (police.plan <= 0) {
    police.plan = c.plan;
    mapOut(world, police);
  }
  police.wait -= dt;
  const act = police.wait <= 0;
  if (act) police.wait = c.every;
  for (let i = 0; i < police.units.length; i++) {
    const unit = police.units[i];
    if (unit.on) watch(state, unit, world, dt, act);
    else if (!chase) unit.hits = 0;
    // While the player is escaping, none comes and none comes again.
    else if (act && i < input.police && police.delay <= 0 && chaos.away === 0) appear(state, unit, world);
  }
}

// The points that weapons aim at, and the dots on the maps. Called after the cars have moved.
export function placePolice(state) {
  const { units } = state.police;
  state.marks.length = 0;
  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    if (!unit.on) continue;
    const car = state.cars[unit.slot];
    const { middle } = typeOf(car);
    unit.x = car.x + Math.sin(car.heading) * middle;
    unit.y = car.y + 0.9;
    unit.z = car.z + Math.cos(car.heading) * middle;
    state.marks.push(unit);
  }
}

function report(police, body) {
  police.goal.x = body.x;
  police.goal.z = body.z;
}

// Looks for the player, notices when it gets nowhere, and leaves when it may.
function watch(state, unit, world, dt, act) {
  const c = config.police;
  const { police, chaos } = state;
  const car = state.cars[unit.slot];
  if (!car?.on || car.role !== 'police') { unit.on = false; return; }
  const body = bodyOf(state, state.players[0]);
  const chase = chaos.stars > 0;
  unit.pass = Math.max(0, unit.pass - dt);
  unit.look -= dt;
  if (unit.look <= 0) {
    unit.look = c.look[Math.max(0, chaos.stars - 1)];
    unit.sees = chase && canSee(world, car, body);
    if (unit.sees) report(police, body);
  }
  // It waits where it saw him. When he is not there any more, it searches around. After an escape it drives on.
  unit.quiet = unit.arrived && !unit.sees && (!chase || Math.hypot(body.x - police.goal.x, body.z - police.goal.z) > 15) ? unit.quiet + dt : 0;
  if (unit.quiet > (chase ? 2 : 0)) {
    unit.quiet = 0;
    if (chase) search(police, world);
    else leave(police, world, body);
  }
  unit.checked += dt;
  if (unit.checked >= c.check) {
    unit.lost = !unit.arrived && Math.hypot(car.x - unit.from.x, car.z - unit.from.z) < c.moved;
    if (unit.lost) unit.road = false;
    unit.from.x = car.x;
    unit.from.z = car.z;
    unit.checked = 0;
  }
  if (!act) return;
  const far = Math.hypot(car.x - body.x, car.z - body.z);
  if (!chase) {
    if (far > c.far || (far > c.gone && hidden(state, world, car.x, car.z))) remove(unit, car);
    return;
  }
  if (!(unit.lost || far > c.far) || !hidden(state, world, car.x, car.z)) return;
  if (chaos.away === 0) appear(state, unit, world);
  else remove(unit, car);
}

function remove(unit, car) {
  car.on = false;
  unit.on = false;
}

// A crossing far from the player.
function leave(police, world, body) {
  const { nodes } = world.roads;
  for (let n = 0; n < 20 && nodes.length; n++) {
    const node = nodes[Math.floor(random(police) * nodes.length)];
    if (Math.hypot(node.x - body.x, node.z - body.z) < 160 && n < 19) continue;
    police.goal.x = node.x;
    police.goal.z = node.z;
    police.plan = 0;
    return;
  }
}

// A place on a road near the old one.
function search(police, world) {
  const { edges } = world.roads;
  for (let n = 0; n < 20; n++) {
    const e = edges[Math.floor(random(police) * edges.length)];
    const s = random(police) * e.length;
    const x = e.x + e.dx * s;
    const z = e.z + e.dz * s;
    const d = Math.hypot(x - police.goal.x, z - police.goal.z);
    if (d < 40 || d > 140) continue;
    police.goal.x = x;
    police.goal.z = z;
    police.plan = 0;
    return;
  }
}

// ---------- the road map

// For every edge the edges that lead into it. Made once for each road network.
const ways = new WeakMap();
function into(roads) {
  let list = ways.get(roads);
  if (!list) {
    list = roads.edges.map(() => []);
    for (let i = 0; i < roads.edges.length; i++) for (const way of roads.edges[i].next) list[way.edge].push(i);
    ways.set(roads, list);
  }
  return list;
}

// The road that is nearest to the goal, and from there for every edge how far it is when a car drives into it.
// Only along the turns that cars may take: beside a diagonal street some corners are too sharp.
function mapOut(world, police) {
  const { edges } = world.roads;
  const { map, goal } = police;
  if (!edges.length) return;
  let best = Infinity;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const s = Math.max(0, Math.min(e.length, (goal.x - e.x) * e.dx + (goal.z - e.z) * e.dz));
    const d = Math.hypot(e.x + e.dx * s - goal.x, e.z + e.dz * s - goal.z);
    if (d >= best) continue;
    best = d;
    map.edge = i;
    map.s = s;
  }
  const { dist, queue } = map;
  const from = into(world.roads);
  dist.length = edges.length;
  dist.fill(Infinity);
  queue.length = 0;
  // The goal is on a street that can be driven both ways.
  dist[map.edge] = map.s;
  queue.push(map.edge);
  const other = twin(world, edges[map.edge]);
  if (other >= 0) {
    dist[other] = edges[map.edge].length - map.s;
    queue.push(other);
  }
  for (let head = 0; head < queue.length; head++) {
    const next = queue[head];
    const list = from[next];
    for (let k = 0; k < list.length; k++) {
      const i = list[k];
      const d = edges[i].length + dist[next];
      if (d >= dist[i]) continue;
      dist[i] = d;
      queue.push(i);
    }
  }
}

const opposite = (a, b) => a.from === b.to && a.to === b.from;

// Where the goal is along this edge, or -1 when it is not on this street.
function goalOn(map, edges, number) {
  if (number === map.edge) return map.s;
  const e = edges[number];
  return opposite(e, edges[map.edge]) ? e.length - map.s : -1;
}

// The number of the shortest way at the end of an edge, in e.next, or -1.
function choose(map, edges, e) {
  let best = -1;
  let least = Infinity;
  for (let i = 0; i < e.next.length; i++) {
    const cost = map.dist[e.next[i].edge];
    if (cost >= least) continue;
    least = cost;
    best = i;
  }
  return best;
}

// Meters to the goal from this place on an edge, driving forward.
function ahead(map, edges, number, s) {
  const e = edges[number];
  const goal = goalOn(map, edges, number);
  if (goal >= 0 && goal >= s) return goal - s;
  const way = choose(map, edges, e);
  return way < 0 ? Infinity : e.length - s + map.dist[e.next[way].edge];
}

// The same road in the other direction.
function twin(world, e) {
  const { out } = world.roads.nodes[e.to];
  for (let i = 0; i < out.length; i++) if (world.roads.edges[out[i]].to === e.from) return out[i];
  return -1;
}

// ---------- appearing

function appear(state, unit, world) {
  const c = config.police;
  const { police } = state;
  const { edges } = world.roads;
  if (!edges.length) return false;
  const player = state.players[0];
  const body = bodyOf(state, player);
  const facing = player.driving ? body.heading + player.look : player.view;
  mapOut(world, police);
  for (let n = 0; n < c.tries; n++) {
    let number = Math.floor(random(police) * edges.length);
    let e = edges[number];
    const inner = e.length - leaveOf(e) - enterOf(e) - 8;
    let s = inner > 0 ? leaveOf(e) + 4 + random(police) * inner : e.length * random(police);
    // Looks towards the goal: every street can be driven both ways.
    const other = twin(world, e);
    if (other >= 0 && ahead(police.map, edges, other, e.length - s) < ahead(police.map, edges, number, s)) {
      number = other;
      e = edges[other];
      s = e.length - s;
    }
    const x = e.x + e.dx * s - e.dz * e.inner;
    const z = e.z + e.dz * s + e.dx * e.inner;
    const d = Math.hypot(x - body.x, z - body.z);
    if (d < c.appear[0] || d > c.appear[1]) continue;
    // Better from behind.
    if (n < c.tries / 2 && (x - body.x) * Math.sin(facing) + (z - body.z) * Math.cos(facing) > 0) continue;
    if (state.cars.some((car, i) => car.on && !(unit.on && i === unit.slot) && Math.hypot(car.x - x, car.z - z) < 10)) continue;
    if (state.players.some((p) => { const b = bodyOf(state, p); return Math.hypot(x - b.x, z - b.z) < c.appear[0]; }) || !hidden(state, world, x, z)) continue;

    // The old car goes, with the paint that sticks to it.
    if (unit.on) state.cars[unit.slot].on = false;
    let slot = unit.on ? unit.slot : state.cars.findIndex((car) => !car.on && !state.players.some((p) => state.cars[p.car] === car));
    if (slot < 0) slot = state.cars.push(null) - 1;
    const car = createCar({ x, z, heading: Math.atan2(e.dx, e.dz) }, 'police', c.paint);
    car.y = car.prev.y = world.groundHeight(x, z);
    Object.assign(car, { role: 'police', edge: number, next: choose(police.map, edges, e), lane: e.inner, vx: e.dx * 8, vz: e.dz * 8 });
    state.cars[slot] = car;
    Object.assign(unit, createUnit(), { on: true, slot, hits: unit.hits, road: true, look: c.look[Math.max(0, state.chaos.stars - 1)] });
    unit.from.x = x;
    unit.from.z = z;
    placePolice(state);
    return true;
  }
  return false;
}

// ---------- driving

// No building between them.
function canSee(world, car, body) {
  const dx = body.x - car.x;
  const dz = body.z - car.z;
  const d = Math.hypot(dx, dz);
  if (d > config.police.sight) return false;
  const steps = Math.ceil(d / 3);
  for (let i = 1; i < steps; i++) if (world.inBuilding(car.x + (dx * i) / steps, car.z + (dz * i) / steps, 0)) return false;
  return true;
}

// The car fits through from where it is towards a point, for this many meters.
function open(world, car, to, length) {
  const dx = to.x - car.x;
  const dz = to.z - car.z;
  const d = Math.hypot(dx, dz) || 1;
  const { half } = typeOf(car);
  for (let at = 1.5; at < length; at += 1) {
    const x = car.x + (dx / d) * at;
    const z = car.z + (dz / d) * at;
    if (findDeepest(world.grid, x, z, half, contact, world.groundHeight(x, z)) || world.waterDepth(x, z) > 0.2) return false;
  }
  return true;
}

// The road that is nearest and fits the direction.
function findWay(state, car, world) {
  const { edges } = world.roads;
  let best = Infinity;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const s = (car.x - e.x) * e.dx + (car.z - e.z) * e.dz;
    const beside = Math.abs((car.x - e.x) * -e.dz + (car.z - e.z) * e.dx - e.inner);
    const turned = 1 - (Math.sin(car.heading) * e.dx + Math.cos(car.heading) * e.dz);
    const cost = beside + Math.max(0, -s, s - e.length) + turned * 7;
    if (cost >= best) continue;
    best = cost;
    car.edge = i;
  }
  car.next = choose(state.police.map, edges, edges[car.edge]);
  car.lane = edges[car.edge].inner;
}

// A point on the way, measured along this edge and then along the next ones.
function place(map, edges, e, way, at, lane) {
  let d = at;
  for (let i = 0; i < 8 && way && d > way.at; i++) {
    d = way.begin + d - way.at;
    e = edges[way.edge];
    lane = e.inner;
    way = e.next[choose(map, edges, e)];
  }
  spot.x = e.x + e.dx * d - e.dz * lane;
  spot.z = e.z + e.dz * d + e.dx * lane;
}

// Follows the roads to the goal. Writes the point to steer at into spot, and returns how fast it wants to go.
function follow(state, unit, car, world, want, speed, dt) {
  const c = config.police;
  const { edges } = world.roads;
  const { map } = state.police;
  if (!unit.road) { findWay(state, car, world); unit.road = true; }
  let e = edges[car.edge];
  let s = (car.x - e.x) * e.dx + (car.z - e.z) * e.dz;
  // Pushed off its way.
  if (s < -12 || s > e.length + 12 || Math.abs((car.x - e.x) * -e.dz + (car.z - e.z) * e.dx) > e.half + 6) {
    findWay(state, car, world);
    e = edges[car.edge];
    s = (car.x - e.x) * e.dx + (car.z - e.z) * e.dz;
  }
  let way = e.next[car.next];
  if (way) {
    const n = edges[way.edge];
    const along = (car.x - n.x) * n.dx + (car.z - n.z) * n.dz;
    if (s > way.at + 1 || (s > way.at - 9 && along > way.begin + 2)) {
      car.edge = way.edge;
      e = n;
      s = along;
      car.next = choose(map, edges, e);
      way = e.next[car.next];
    }
  }
  // The shortest way can change while it drives, but not in the middle of a turn.
  if (!way || s < way.at - 10) {
    car.next = choose(map, edges, e);
    way = e.next[car.next];
  }
  // Turns around between crossings, when the way back is much shorter. A joint with two ways is not a crossing.
  const { nodes } = world.roads;
  if (s > (nodes[e.from].out.length > 2 ? leaveOf(e) + 4 : 0) && s < e.length - (nodes[e.to].out.length > 2 ? enterOf(e) + 12 : 0)) {
    const other = twin(world, e);
    if (other >= 0 && ahead(map, edges, other, e.length - s) + 25 < ahead(map, edges, car.edge, s)) {
      car.edge = other;
      e = edges[other];
      s = e.length - s;
      car.next = choose(map, edges, e);
      way = e.next[car.next];
    }
  }
  // The inner lane, past the traffic. Around something that stands there: one side, then the other.
  const lane = unit.pass > 0 ? (unit.side > 0 ? e.lane : -e.inner) : e.inner;
  car.lane += Math.max(-5 * dt, Math.min(5 * dt, lane - car.lane));

  let pace = want;
  let at = s + 3.5 + Math.max(0, speed) * 0.42;
  const goal = goalOn(map, edges, car.edge);
  if (goal >= 0 && goal > s - 4) {
    pace = Math.min(pace, Math.sqrt(2 * c.slowdown * Math.max(0, goal - s - 1)));
    unit.arrived = goal - s < 5;
    at = Math.min(at, Math.max(s + 3, goal));
  }
  place(map, edges, e, way, at, car.lane);
  if (way) {
    const n = edges[way.edge];
    if (Math.abs(e.dx * n.dz - e.dz * n.dx) > 0.35) pace = Math.min(pace, Math.sqrt(c.turnSpeed ** 2 + 2 * c.slowdown * Math.max(0, way.at - 7 - s)));
  }
  return pace;
}

// The pace that is still safe with what is in front: cars, and the player on foot. target: the player's car,
// when it drives straight at him, which has its own gap.
function behind(state, car, type, dx, dz, target, pace) {
  const c = config.police;
  const nose = type.middle + type.length / 2;
  let safe = pace;
  const check = (x, z, radius, going) => {
    const along = (x - car.x) * dx + (z - car.z) * dz;
    if (along <= 0 || along > 40) return;
    if (Math.abs((x - car.x) * dz - (z - car.z) * dx) > type.half + radius + 0.2) return;
    safe = Math.min(safe, Math.max(0, going) + Math.sqrt(2 * c.slowdown * Math.max(0, along - radius - nose - c.gap)));
  };
  for (let i = 0; i < state.cars.length; i++) {
    const other = state.cars[i];
    if (other === car || other === target || !other.on || Math.abs(other.x - car.x) > 48 || Math.abs(other.z - car.z) > 48) continue;
    const t = typeOf(other);
    const going = other.vx * dx + other.vz * dz;
    for (let k = 0; k < t.circles.length; k++) check(other.x + Math.sin(other.heading) * t.circles[k], other.z + Math.cos(other.heading) * t.circles[k], t.radius, going);
  }
  for (let i = 0; i < state.players.length; i++) if (!state.players[i].driving) check(state.players[i].x, state.players[i].z, 0.5, 0);
  return safe;
}

// How far the crossing at the start and at the end of an edge reaches into it. Wide crossings say it themselves.
const leaveOf = (e) => e.leave ?? e.half;
const enterOf = (e) => e.enter ?? e.half;

function unitOf(units, slot) {
  for (let i = 0; i < units.length; i++) if (units[i].on && units[i].slot === slot) return units[i];
  return null;
}

// Steering and pedals for one car. The same object is used again for the next one.
export function drivePolice(state, index, world, dt) {
  const c = config.police;
  const car = state.cars[index];
  Object.assign(pedals, { steer: 0, gas: 0, brake: 0, stop: 0 });
  const unit = unitOf(state.police.units, index);
  if (!unit) { pedals.stop = 1; return pedals; }
  const { chaos } = state;
  const player = state.players[0];
  const body = bodyOf(state, player);
  const chase = chaos.stars > 0;
  const type = typeOf(car);
  const speed = car.vx * Math.sin(car.heading) + car.vz * Math.cos(car.heading);
  let want = c.leave;
  if (chase) {
    want = c.share[chaos.stars - 1] * typeOf(state.cars[player.car]).topSpeed;
    if (!player.driving) want = Math.min(want, c.foot);
  }

  // Where to go: straight at the player when he is close and the way is free, else along the roads.
  const d = Math.hypot(body.x - car.x, body.z - car.z);
  const stopAt = type.length / 2 + (player.driving ? typeOf(body).length / 2 : config.walker.radius) + c.gap;
  unit.arrived = false;
  const straight = chase && unit.sees && !unit.lost && d < c.close && open(world, car, body, d - stopAt);
  let pace;
  if (straight) {
    unit.road = false;
    pace = Math.min(want, Math.sqrt(2 * c.slowdown * Math.max(0, d - stopAt)));
    unit.arrived = d < stopAt + 0.8;
    const aside = unit.pass > 0 ? unit.side * 3 : 0;
    spot.x = body.x + ((body.z - car.z) / (d || 1)) * aside;
    spot.z = body.z - ((body.x - car.x) / (d || 1)) * aside;
  } else pace = follow(state, unit, car, world, want, speed, dt);

  const tx = spot.x - car.x;
  const tz = spot.z - car.z;
  const far = Math.hypot(tx, tz) || 1;
  // A negative side is to the right.
  const side = (tx * Math.cos(car.heading) - tz * Math.sin(car.heading)) / far;
  const front = (tx * Math.sin(car.heading) + tz * Math.cos(car.heading)) / far;
  const bend = front < 0 ? Math.sign(side) || 1 : side;
  const wanted = Math.atan((-2 * bend * type.wheelbase) / Math.max(3, far));
  const fast = Math.min(1, Math.abs(speed) / type.topSpeed);
  const most = type.steerSlow + (type.steerFast - type.steerSlow) * Math.sqrt(fast);
  pedals.steer = clamp(wanted / most);
  if (Math.abs(side) > 0.35 || front < 0) pace = Math.min(pace, c.turnSpeed);

  // Something in front: it brakes, waits a moment, and then drives around.
  const free = pace;
  pace = behind(state, car, type, tx / far, tz / far, straight && player.driving ? body : null, pace);
  unit.waiting = !unit.arrived && free > 3 && pace < 1.5 ? unit.waiting + dt : 0;
  if (unit.waiting > c.patience) {
    unit.waiting = 0;
    unit.side = -unit.side;
    unit.pass = 3;
    unit.reverse = c.back * 0.7;
  }

  // Gas without moving: back a little and another way, before car.js would move it in plain view.
  const wants = !unit.arrived && pace > 1.5;
  if (wants && Math.abs(speed) < 0.7) unit.still += dt;
  else if (Math.abs(speed) > 2) unit.still = 0;
  if (unit.still > c.stuck) {
    unit.still = 0;
    unit.side = -unit.side;
    unit.reverse = c.back;
  }
  if (unit.reverse > 0) {
    unit.reverse -= dt;
    pedals.steer = unit.side > 0 ? -pedals.steer : unit.side;
    pedals.brake = 0.6;
    return pedals;
  }
  if (speed < pace - 0.2) pedals.gas = Math.min(1, 0.3 + (pace - speed) * 0.2);
  else if (speed > pace + 0.3 || pace < 0.3) pedals.stop = Math.min(1, 0.15 + Math.max(0, speed - pace) * 0.15);
  return pedals;
}
