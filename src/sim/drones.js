// Drones. For now one that comes for practice: it flies around in front of the player and does nothing to him.
import { config } from '../config.js';
import { bodyOf } from '../state.js';
import { random } from './random.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export const createDrone = (x, y, z) => ({
  on: true, x, y, z, vx: 0, vy: 0, vz: 0, heading: 0, spin: 0,
  hits: 0, shake: 0,
  down: 0,                                   // seconds since it was shut down
  goalX: x, goalZ: z, change: 0, time: 0,
  prev: { x, y, z, heading: 0 },
});

// input.drones: how many there should be
export function stepDrones(state, input, world, dt) {
  const { drones, flight } = state;
  const player = state.players[0];
  flight.wait = Math.max(0, flight.wait - dt);
  while (drones.length < input.drones) drones.push({ ...createDrone(0, 0, 0), on: false });
  for (let i = 0; i < drones.length; i++) {
    const d = drones[i];
    if (d.on) { step(state, d, world, dt); continue; }
    if (i < input.drones && flight.wait <= 0 && !player.driving) appear(state, i, world);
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
  state.flight.wait = c.back;
}

export function hitDrone(d, strength) {
  if (d.down > 0) return;
  d.hits += strength;
  d.shake = 1;
  if (d.hits >= config.drones.hits) { d.down = 1e-6; d.vy = 1.5; }
}
