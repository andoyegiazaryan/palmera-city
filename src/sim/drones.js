// Drones. One comes for practice while nobody is chased: it flies around in front of the player and does nothing
// to him. With 3 stars and more, police drones follow him. They do not attack either, but while one is near, the
// police do not lose him. They fly over the roads where they cannot fly straight, never through a house.
import { config } from '../config.js';
import { bodyOf } from '../state.js';
import { choose } from './police.js';
import { random } from './random.js';
import { hidden } from './sight.js';
import { chaseSpeed, typeOf } from './types.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export const createDrone = (x, y, z) => ({
  kind: 'drone', police: false, on: true, x, y, z, vx: 0, vy: 0, vz: 0, heading: 0, spin: 0,
  hits: 0, shake: 0,
  down: 0,                                   // seconds since it was shut down
  leaving: false,                            // flying away, up and out of sight
  goalX: x, goalZ: z, change: 0, time: 0,
  prev: { x, y, z, heading: 0 },
});

// One of the few places for police drones. edge: the road it flies along.
export const createPoliceDrone = () => ({ ...createDrone(0, 0, 0), police: true, on: false, edge: 0 });

// input.drones: how many practice drones there should be
export function stepDrones(state, input, world, dt) {
  const { drones, flight } = state;
  const player = state.players[0];
  flight.wait = Math.max(0, flight.wait - dt);
  while (drones.length < input.drones) drones.push({ ...createDrone(0, 0, 0), on: false });
  const chased = state.chaos.stars > 0;
  for (let i = 0; i < drones.length; i++) {
    const d = drones[i];
    if (d.on) {
      // Police come: the practice drone flies away, so nobody mixes them up.
      if (chased && d.down === 0) d.leaving = true;
      step(state, d, world, dt);
      continue;
    }
    if (i < input.drones && flight.wait <= 0 && !player.driving && !chased) appear(state, i, world);
  }
}

// It comes down from the sky in front of the player.
function appear(state, i, world) {
  const c = config.drones;
  const player = state.players[0];
  const spot = place(state, player, world);
  if (!spot) return;
  state.drones[i] = createDrone(spot.x, player.y + c.from, spot.z);
}

const spot = { x: 0, z: 0 };
// A free place in front of the player, or null.
function place(state, player, world) {
  const c = config.drones;
  for (let n = 0; n < 8; n++) {
    const a = player.view + (random(state.flight) - 0.5) * 2 * c.spread;
    const far = c.near + random(state.flight) * (c.far - c.near);
    spot.x = player.x + Math.sin(a) * far;
    spot.z = player.z + Math.cos(a) * far;
    if (!world.inBuilding(spot.x, spot.z, c.room)) return spot;
  }
  return null;
}

function step(state, d, world, dt) {
  const c = config.drones;
  const p = d.prev;
  p.x = d.x; p.y = d.y; p.z = d.z; p.heading = d.heading;
  d.time += dt;
  d.shake = Math.max(0, d.shake - dt * 3);
  const ground = world.groundHeight(d.x, d.z);
  if (d.down > 0) { fall(state, d, ground, world, dt); return; }
  if (d.leaving) { leave(d, ground, dt); if (!d.on) state.flight.wait = 1; return; }

  const player = state.players[0];
  const body = bodyOf(state, player);
  const dx = body.x - d.x;
  const dz = body.z - d.z;
  if (Math.hypot(dx, dz) > c.lose) { d.on = false; state.flight.wait = 1; return; }
  d.change -= dt;
  if (d.change <= 0) {
    d.change = c.change[0] + random(state.flight) * (c.change[1] - c.change[0]);
    const next = player.driving ? null : place(state, player, world);
    if (next) { d.goalX = next.x; d.goalZ = next.z; }
  }
  const gx = d.goalX - d.x;
  const gz = d.goalZ - d.z;
  const far = Math.hypot(gx, gz);
  const speed = Math.min(c.speed, far * 1.2);
  const k = Math.min(1, c.response * dt);
  d.vx += ((far > 0.01 ? gx / far : 0) * speed - d.vx) * k;
  d.vz += ((far > 0.01 ? gz / far : 0) * speed - d.vz) * k;
  const wanted = ground + c.height + Math.sin(d.time * 1.7) * 0.35;
  d.vy += (Math.max(-c.sink, Math.min(c.sink, (wanted - d.y) * 1.6)) - d.vy) * k;
  move(d, world, dt);
  d.heading += wrap(Math.atan2(dx, dz) - d.heading) * Math.min(1, 3 * dt);
}

function move(d, world, dt) {
  const x = d.x + d.vx * dt;
  const z = d.z + d.vz * dt;
  if (world.inBuilding(x, z, config.drones.room * 0.8)) {
    d.vx *= -0.5;
    d.vz *= -0.5;
    d.goalX = d.x; d.goalZ = d.z;
    d.change = Math.min(d.change, 0.4);
  } else { d.x = x; d.z = z; }
  d.y += d.vy * dt;
}

// Covered in paint: it turns, falls down, lies there for a moment and is gone.
function fall(state, d, ground, world, dt) {
  const c = config.drones;
  d.down += dt;
  const floor = ground + c.lying;
  if (d.y > floor) {
    d.vy -= c.gravity * dt;
    d.vx *= 1 - dt; d.vz *= 1 - dt;
    move(d, world, dt);
    d.spin += 7 * dt;
    d.heading += 7 * dt;
    if (d.y <= floor) { d.y = floor; d.vx = d.vz = 0; d.vy = 0; d.shake = 1; }
  }
  if (d.down < c.stays) return;
  d.on = false;
  if (d.police) state.police.droneCalm = Math.max(0, config.police.replace - c.stays);
  else state.flight.wait = c.back;
}

// Up and away. It is gone when it is high above.
function leave(d, ground, dt) {
  const c = config.drones;
  d.vy += (c.leave - d.vy) * Math.min(1, 2 * dt);
  d.x += d.vx * dt;
  d.z += d.vz * dt;
  d.y += d.vy * dt;
  if (d.y - ground < c.gone) return;
  d.on = false;
  d.leaving = false;
}

// Returns how many of these hits counted.
export function hitDrone(d, strength) {
  if (d.down > 0 || d.leaving) return 0;
  const counted = Math.min(strength, config.drones.hits - d.hits);
  d.hits += strength;
  d.shake = 1;
  if (d.hits >= config.drones.hits) { d.down = 1e-6; d.vy = 1.5; }
  return counted;
}

// ---------- police drones

// input.policeDrones: how many may fly
export function stepPoliceDrones(state, input, world, dt) {
  const c = config.police;
  const { chaos, police } = state;
  const chased = chaos.stars > 0;
  const wanted = chased ? Math.min(input.policeDrones, c.drones[chaos.stars - 1]) : 0;
  let came = false;
  for (let i = 0; i < police.drones.length; i++) {
    const d = police.drones[i];
    if (d.on) {
      if (!chased && d.down === 0) d.leaving = true;
      fly(state, d, i, world, dt);
    } else if (!came && i < wanted && police.delay <= 0 && police.droneCalm <= 0 && chaos.away === 0 && police.wait === c.every) {
      // Like the cars: out of view, not while he is escaping, one at a time.
      came = send(state, d, world);
    }
    if (d.on && d.down === 0 && !d.leaving) state.marks.push(d);
  }
}

// It starts over a road, out of view and far enough away.
function send(state, d, world) {
  const c = config.police;
  const { edges } = world.roads;
  const player = state.players[0];
  const body = bodyOf(state, player);
  const facing = player.driving ? body.heading + player.look : player.view;
  for (let n = 0; n < c.tries && edges.length; n++) {
    const number = Math.floor(random(state.police) * edges.length);
    const e = edges[number];
    const s = random(state.police) * e.length;
    const x = e.x + e.dx * s - e.dz * e.inner;
    const z = e.z + e.dz * s + e.dx * e.inner;
    const far = Math.hypot(x - body.x, z - body.z);
    if (far < c.appear[0] || far > c.appear[1]) continue;
    // Better ahead of him: a drone is slower than a car, so from behind it would never come near.
    if (n < c.tries / 2 && (x - body.x) * Math.sin(facing) + (z - body.z) * Math.cos(facing) < far * 0.3) continue;
    if (world.inBuilding(x, z, config.drones.room) || !hidden(state, world, x, z, 1)) continue;
    const y = world.groundHeight(x, z) + config.drones.chase;
    d.on = true;
    d.leaving = false;
    d.down = d.hits = d.shake = d.spin = d.time = d.vx = d.vy = d.vz = 0;
    d.edge = number;
    d.x = d.prev.x = x;
    d.y = d.prev.y = y;
    d.z = d.prev.z = z;
    d.heading = d.prev.heading = Math.atan2(body.x - x, body.z - z);
    return true;
  }
  return false;
}
const goal = { x: 0, z: 0 };
function fly(state, d, i, world, dt) {
  const c = config.drones;
  const p = d.prev;
  p.x = d.x; p.y = d.y; p.z = d.z; p.heading = d.heading;
  d.time += dt;
  d.shake = Math.max(0, d.shake - dt * 3);
  const ground = world.groundHeight(d.x, d.z);
  if (d.down > 0) { fall(state, d, ground, world, dt); return; }
  if (d.leaving) { leave(d, ground, dt); return; }

  const player = state.players[0];
  const body = bodyOf(state, player);
  const dx = body.x - d.x;
  const dz = body.z - d.z;
  const far = Math.hypot(dx, dz);
  // Left far behind: another one may come, ahead of him.
  if (far > config.police.stray[Math.max(0, state.chaos.stars - 1)] && hidden(state, world, d.x, d.z, 1)) { d.on = false; return; }
  // Each one has its own side of him, so they do not fly into one another.
  const around = (i * Math.PI * 2) / config.police.drones.at(-1) + (player.driving ? body.heading : player.view);
  const sx = body.x + Math.sin(around) * c.ring;
  const sz = body.z + Math.cos(around) * c.ring;
  if (far < c.see && !state.hideout && straight(world, d.x, d.z, sx, sz)) { goal.x = sx; goal.z = sz; }
  else along(state, d, world);

  const gx = goal.x - d.x;
  const gz = goal.z - d.z;
  const to = Math.hypot(gx, gz) || 1;
  const top = player.driving ? c.share * chaseSpeed(body) : c.foot;
  const speed = Math.min(top, to * 1.5);
  const k = Math.min(1, c.turn * dt);
  d.vx += ((gx / to) * speed - d.vx) * k;
  d.vz += ((gz / to) * speed - d.vz) * k;
  // Never faster than it may, also while it turns.
  const now = Math.hypot(d.vx, d.vz);
  if (now > top) { d.vx *= top / now; d.vz *= top / now; }
  let x = d.x + d.vx * dt;
  let z = d.z + d.vz * dt;
  // A house or a landmark in the way: along its wall, or back to the road.
  if (world.inBuilding(x, z, c.room)) {
    if (!world.inBuilding(x, d.z, c.room)) z = d.z;
    else if (!world.inBuilding(d.x, z, c.room)) x = d.x;
    else { x = d.x; z = d.z; d.vx *= -0.3; d.vz *= -0.3; }
  }
  d.x = x;
  d.z = z;
  const wanted = world.groundHeight(d.x, d.z) + c.chase + Math.sin(d.time * 1.7 + i * 2) * 0.35;
  d.vy += (Math.max(-c.sink, Math.min(c.sink, (wanted - d.y) * 1.6)) - d.vy) * k;
  d.y += d.vy * dt;
  d.heading += wrap(Math.atan2(dx, dz) - d.heading) * Math.min(1, 3 * dt);
}

// No house on the straight way.
function straight(world, x0, z0, x1, z1) {
  const steps = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 2);
  for (let i = 1; i <= steps; i++) if (world.inBuilding(x0 + ((x1 - x0) * i) / steps, z0 + ((z1 - z0) * i) / steps, config.drones.room)) return false;
  return true;
}

// Writes into goal the next point of the road that leads to where the player was seen.
function along(state, d, world) {
  const { edges } = world.roads;
  const { map } = state.police;
  let e = edges[d.edge];
  let s = (d.x - e.x) * e.dx + (d.z - e.z) * e.dz;
  const beside = Math.abs((d.x - e.x) * -e.dz + (d.z - e.z) * e.dx);
  // Off its road, after it flew straight at him: the nearest one.
  if (beside > e.half + 8 || s < -10 || s > e.length + 10) {
    let best = Infinity;
    for (let i = 0; i < edges.length; i++) {
      const o = edges[i];
      const at = Math.max(0, Math.min(o.length, (d.x - o.x) * o.dx + (d.z - o.z) * o.dz));
      const gap = Math.hypot(o.x + o.dx * at - d.x, o.z + o.dz * at - d.z) + (map.dist[i] ?? 0) * 0.02;
      if (gap < best) { best = gap; d.edge = i; }
    }
    e = edges[d.edge];
    s = (d.x - e.x) * e.dx + (d.z - e.z) * e.dz;
  }
  if (s > e.length - 5) {
    const next = choose(map, edges, e);
    if (next >= 0) {
      d.edge = e.next[next].edge;
      e = edges[d.edge];
      s = (d.x - e.x) * e.dx + (d.z - e.z) * e.dz;
    }
  }
  const at = Math.max(0, Math.min(e.length, s + 10));
  goal.x = e.x + e.dx * at - e.dz * e.inner;
  goal.z = e.z + e.dz * at + e.dx * e.inner;
}
