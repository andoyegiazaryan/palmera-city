// Cars that drive around by themselves. They use the same car rules as the player, only the
// steering and the pedals come from here.
import { config } from '../config.js';
import { TYPES, paintsOf } from '../data/cars.js';
import { bodyOf, createCar } from '../state.js';
import { random } from './random.js';
import { point } from './roads.js';
import { hidden } from './sight.js';
import { typeOf } from './types.js';

const pedals = { steer: 0, gas: 0, brake: 0, stop: 0 };
const spot = { x: 0, z: 0, heading: 0 };
const any = (state, list) => list[Math.floor(random(state) * list.length)];

// Adds and removes cars, and changes the types that can come. limits: from input, set by the quality level
export function stepTraffic(state, input, world, dt) {
  const c = config.traffic;
  const { traffic } = state;
  chooseTypes(state, input, dt);
  traffic.wait -= dt;
  if (traffic.wait > 0) return;
  traffic.wait = c.every;
  const { x, z } = bodyOf(state, state.players[0]);
  let count = 0;
  let parked = 0;
  let oldest = null;
  for (let i = 0; i < state.cars.length; i++) {
    const car = state.cars[i];
    if (!car.on) continue;
    const d = Math.hypot(car.x - x, car.z - z);
    if (car.role === 'parked' && !car.golden && !car.own) {
      parked++;
      if (!oldest || car.since < oldest.since) oldest = car;
      continue;
    }
    if (car.role !== 'traffic') continue;
    const away = d > c.far + 25 || ((d > c.leave || car.lost > c.giveUp) && hidden(state, world, car.x, car.z));
    if (away || (count >= input.cars && hidden(state, world, car.x, car.z))) car.on = false;
    else count++;
  }
  if (parked > c.parked && hidden(state, world, oldest.x, oldest.z)) oldest.on = false;
  if (count >= input.cars) return;
  findNear(world, x, z);
  // At the start all cars come at once.
  for (let i = 0; i < (state.time < 1 ? 60 : 8) && count < input.cars; i++) if (appear(state, input, world, x, z)) count++;
}

// The lanes where a new car could come, so a big city does not have emptier streets than a small one.
const near = [];
function findNear(world, x, z) {
  const { edges } = world.roads;
  const reach = config.traffic.far + 15;
  near.length = 0;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const s = Math.max(0, Math.min(e.length, (x - e.x) * e.dx + (z - e.z) * e.dz));
    if (Math.hypot(e.x + e.dx * s - x, e.z + e.dz * s - z) < reach) near.push(i);
  }
}

// Only some types are loaded at the same time. A type that nobody drives can be changed for another one.
function chooseTypes(state, input, dt) {
  const { traffic } = state;
  if (!input.cars) return;
  traffic.change -= dt;
  const used = (type) => state.cars.some((car) => car.on && car.type === type);
  const { types } = traffic;
  if (traffic.change <= 0) {
    traffic.change = config.traffic.newType;
    const free = types.findIndex((type) => !used(type));
    if (free >= 0) { traffic.last = types[free]; types.splice(free, 1); }
  }
  const total = () => TYPES.filter((type) => types.includes(type) || used(type)).length;
  for (let i = 0; i < 30 && total() < input.types; i++) {
    const type = any(state, TYPES);
    if (!types.includes(type) && type !== traffic.last) types.push(type);
  }
  while (types.length > 1 && total() > input.types && types.some((type) => !used(type))) types.splice(types.findIndex((type) => !used(type)), 1);
}

function appear(state, input, world, x, z) {
  const c = config.traffic;
  const { edges } = world.roads;
  if (!near.length) return false;
  const number = near[Math.floor(random(state) * near.length)];
  const e = edges[number];
  // Not on a crossing. On the short edges of a curve everywhere.
  const s = e.length > e.enter + e.leave + 24 ? e.leave + 8 + random(state) * (e.length - e.enter - e.leave - 24) : (0.2 + random(state) * 0.6) * e.length;
  const { x: px, z: pz, heading } = point(e, s, e.lane, spot);
  const d = Math.hypot(px - x, pz - z);
  if (state.time < 1 ? d < 28 || d > c.leave : d < c.appear[0] || d > c.far + 15) return false;
  if (state.time >= 1 && d < c.far && (d > c.appear[1] || !hidden(state, world, px, pz))) return false;
  let same = 0;
  for (const car of state.cars) {
    if (!car.on) continue;
    if (Math.hypot(car.x - px, car.z - pz) < 16) return false;
    if (car.role === 'traffic' && car.edge === number) same++;
  }
  if (same > 1) return false;
  const ready = state.traffic.types.filter((type) => !input.models || input.models[type]);
  if (!ready.length) return false;
  // Types that already drive around come less often.
  let type = any(state, ready);
  if (state.cars.some((car) => car.on && car.type === type)) type = any(state, ready);
  let slot = state.cars.findIndex((car) => !car.on && !car.own && !state.players.some((p) => state.cars[p.car] === car));
  if (slot < 0) slot = state.cars.push(null) - 1;
  const car = createCar({ x: px, z: pz, heading }, type, any(state, paintsOf(type)));
  car.y = car.prev.y = world.groundHeight(px, pz);
  const pace = c.speed * (1 + (random(state) * 2 - 1) * c.vary);
  Object.assign(car, { role: 'traffic', edge: number, next: choose(state, e), lane: e.lane, pace, vx: e.dx * pace * 0.7, vz: e.dz * pace * 0.7 });
  state.cars[slot] = car;
  return true;
}

const choose = (state, edge) => (edge.next.length ? Math.floor(random(state) * edge.next.length) : -1);

// Steering and pedals for one car. The same object is used again for the next one.
export function driveTraffic(state, index, world, dt) {
  const c = config.traffic;
  const car = state.cars[index];
  const type = typeOf(car);
  const { edges } = world.roads;
  Object.assign(pedals, { steer: 0, gas: 0, brake: 0, stop: 0 });
  const speed = car.vx * Math.sin(car.heading) + car.vz * Math.cos(car.heading);
  if (car.shock > 0) {
    car.shock -= dt;
    pedals.stop = 0.25;
    if (car.shock <= 0) findWay(state, car, world);
    return pedals;
  }
  let e = edges[car.edge];
  let way = e.next[car.next];
  let s = (car.x - e.x) * e.dx + (car.z - e.z) * e.dz;
  if (way) {
    const n = edges[way.edge];
    const along = (car.x - n.x) * n.dx + (car.z - n.z) * n.dz;
    if (s > way.at + 1 || (s > way.at - 9 && along > way.begin + 2)) {
      car.edge = way.edge;
      e = n;
      s = along;
      car.next = choose(state, e);
      way = e.next[car.next];
    }
  }

  // The lane: normally next to the curb. Around something that stands there, on the inner lane.
  car.passing = Math.max(0, car.passing - dt);
  const passing = car.passing > 0 && way && (e.joint || s < way.at - 16);
  const lane = passing ? e.inner : e.lane;
  car.lane += Math.max(-3 * dt, Math.min(3 * dt, lane - car.lane));

  const look = c.look[0] + Math.max(0, speed) * c.look[1];
  place(edges, e, way, s + look, car.passing > 0 ? lane : car.lane);
  const tx = spot.x - car.x;
  const tz = spot.z - car.z;
  const far = Math.hypot(tx, tz) || 1;
  // A negative side is to the right.
  const side = (tx * Math.cos(car.heading) - tz * Math.sin(car.heading)) / far;
  const front = (tx * Math.sin(car.heading) + tz * Math.cos(car.heading)) / far;
  const bend = front < 0 ? Math.sign(side) : side;
  const wanted = Math.atan((-2 * bend * type.wheelbase) / Math.max(3, far));
  const fast = Math.min(1, Math.abs(speed) / type.topSpeed);
  const most = type.steerSlow + (type.steerFast - type.steerSlow) * Math.sqrt(fast);
  pedals.steer = Math.max(-1, Math.min(1, wanted / most));

  // As fast as the next turn, the crossing and the things ahead allow.
  let pace = car.pace;
  if (Math.abs(side) > 0.35) pace = Math.min(pace, c.turnSpeed);
  if (way && !way.straight) pace = Math.min(pace, Math.sqrt(c.turnSpeed ** 2 + 2 * c.slowdown * Math.max(0, way.at - 7 - s)));
  const stopAt = e.length - e.enter - 6 - type.length / 2;
  const room = roomAhead(state, car, type, tx / far, tz / far);
  if (!mayCross(state, index, car, world, e, s, stopAt, room < 12 && behind)) pace = Math.min(pace, Math.sqrt(2 * c.slowdown * Math.max(0, stopAt - s)));
  const free = pace;
  if (room < c.sight) pace = Math.min(pace, Math.sqrt(2 * c.slowdown * 1.3 * Math.max(0, room - (behind || car.passing > 0 ? c.gap : c.standoff))));

  // Something stands in the way: pass it. Nothing is there but the car does not move: go back a little.
  const waiting = pace < 0.4 && free > 2;
  car.waiting = waiting ? car.waiting + dt : 0;
  if (car.waiting > (behind ? c.giveUp : c.patience) && car.passing <= 0) { car.passing = c.passing; car.waiting = 0; }
  const caught = Math.abs(speed) < 0.4 && pace > 1;
  car.caught = caught ? car.caught + dt : Math.max(0, car.caught - dt);
  // Waiting behind other cars is normal, so it counts less.
  car.lost = waiting || caught || car.reverse > 0 ? car.lost + dt * (waiting && behind ? 0.4 : 1) : Math.max(0, car.lost - dt * 0.5);
  if (car.caught > c.stuck) { car.reverse = c.back; car.caught = 0; }
  if (car.reverse > 0) {
    car.reverse -= dt;
    pedals.steer = -pedals.steer;
    pedals.brake = 0.5;
    return pedals;
  }
  if (speed < pace - 0.2) pedals.gas = Math.min(1, 0.25 + (pace - speed) * 0.12) * (6 / type.acceleration);
  else if (speed > pace + 0.3 || pace < 0.3) pedals.stop = Math.min(1, 0.12 + (speed - pace) * 0.14);
  return pedals;
}

// A point on the way, measured along the edge and then along the next one.
function place(edges, e, way, at, lane) {
  let d = at;
  const was = e;
  if (way && at > way.at) {
    d = way.begin + at - way.at;
    e = edges[way.edge];
    if (!was.joint) lane = e.lane;
  }
  point(e, d, lane, spot);
}

// One car at a time on a crossing, and the one that came first goes first. state.traffic.crossings: which car has it, or -1
function mayCross(state, index, car, world, e, s, stopAt, blocked) {
  const { crossings } = state.traffic;
  const { nodes } = world.roads;
  if (car.cross >= 0 && car.cross !== e.to && s > e.leave + 4) letGo(state, index, car);
  if (nodes[e.to].out.length < 3) return true;
  if (s < stopAt - 12) { car.came = 0; return true; }
  const owner = crossings[e.to] ?? -1;
  if (owner === index) return true;
  const other = state.cars[owner];
  if (owner >= 0 && other?.on && other.role === 'traffic' && other.cross === e.to) return s > stopAt + 3;
  if (blocked) return s > stopAt + 3;
  if (!car.came) car.came = state.time;
  for (let i = 0; i < state.cars.length; i++) {
    const c = state.cars[i];
    if (i !== index && c.on && c.role === 'traffic' && c.came > 0 && c.came < car.came && world.roads.edges[c.edge].to === e.to) return s > stopAt + 3;
  }
  car.came = 0;
  crossings[e.to] = index;
  car.cross = e.to;
  return true;
}

function letGo(state, index, car) {
  if (state.traffic.crossings[car.cross] === index) state.traffic.crossings[car.cross] = -1;
  car.cross = -1;
}

// Free meters in front of the bumper, towards the next point of the way.
// behind: true when another traffic car is the nearest thing, so it is better to wait than to pass.
let behind = false;
function roomAhead(state, car, type, dx, dz) {
  const { sight } = config.traffic;
  let room = sight;
  behind = false;
  const nose = type.middle + type.length / 2;
  const check = (x, z, radius, traffic) => {
    const along = (x - car.x) * dx + (z - car.z) * dz;
    if (along <= 0 || along > sight + nose) return;
    if (Math.abs((x - car.x) * dz - (z - car.z) * dx) > type.half + radius + 0.25) return;
    if (along - radius - nose >= room) return;
    room = along - radius - nose;
    behind = traffic;
  };
  for (let i = 0; i < state.cars.length; i++) {
    const other = state.cars[i];
    if (other === car || !other.on || Math.abs(other.x - car.x) > sight + 8 || Math.abs(other.z - car.z) > sight + 8) continue;
    const t = typeOf(other);
    for (let k = 0; k < t.circles.length; k++) check(other.x + Math.sin(other.heading) * t.circles[k], other.z + Math.cos(other.heading) * t.circles[k], t.radius, other.role === 'traffic');
  }
  for (let i = 0; i < state.players.length; i++) if (!state.players[i].driving) check(state.players[i].x, state.players[i].z, 0.7, false);
  for (let i = 0; i < state.people.length; i++) if (state.people[i].on) check(state.people[i].x, state.people[i].z, 0.45, false);
  return room;
}

// After a hit: the lane that is nearest and fits the direction.
function findWay(state, car, world) {
  const { edges } = world.roads;
  let best = Infinity;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const s = (car.x - e.x) * e.dx + (car.z - e.z) * e.dz;
    const beside = Math.abs((car.x - e.x) * -e.dz + (car.z - e.z) * e.dx - e.lane);
    const turned = 1 - (Math.sin(car.heading) * e.dx + Math.cos(car.heading) * e.dz);
    const cost = beside + Math.max(0, 6 - s, s - e.length + 12) + turned * 7;
    if (cost >= best) continue;
    best = cost;
    car.edge = i;
  }
  car.next = choose(state, edges[car.edge]);
  car.came = 0;
  car.lane = edges[car.edge].lane;
}
