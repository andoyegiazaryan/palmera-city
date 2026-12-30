import { config } from '../config.js';
import { typeOf } from './types.js';

const contact = { nx: 0, nz: 0 };

// Moves a player on foot. The joystick is relative to where the camera looks.
export function stepWalker(state, player, input, world, dt) {
  const c = config.walker;
  const push = Math.min(1, Math.hypot(input.moveX, input.moveY));
  const wade = world.waterDepth(player.x, player.z) > 0.05 ? c.wade : 1;
  const wanted = (push < 0.08 ? 0 : push >= c.runFrom ? c.run : c.walk * Math.min(1, 0.4 + push)) * wade;
  let wx = 0;
  let wz = 0;
  if (wanted > 0) {
    // Forward is (sin, cos) of the view, and right of it is (-cos, sin).
    const sin = Math.sin(player.view);
    const cos = Math.cos(player.view);
    wx = ((sin * input.moveY - cos * input.moveX) / push) * wanted;
    wz = ((cos * input.moveY + sin * input.moveX) / push) * wanted;
    const turn = Math.atan2(wx, wz) - player.heading;
    player.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, c.turnRate * dt);
  }
  const follow = Math.min(1, (player.air ? c.airResponse : c.response) * dt);
  player.vx += (wx - player.vx) * follow;
  player.vz += (wz - player.vz) * follow;

  if (input.jumps > player.jumps && !player.air) {
    // Only the player has the code for super jumps.
    const high = state.cheats.jump && state.players.includes(player);
    if (high) state.cheats.hops++;
    player.vy = high ? config.cheats.jump.foot : c.jump;
    player.air = true;
  }
  player.jumps = input.jumps;

  move(state, player, player.vx * dt, player.vz * dt, world);
  upAndDown(player, world, dt);
  if (!player.air) player.steps += Math.hypot(player.vx, player.vz) * dt;
  player.landed = Math.max(0, player.landed - dt * 3);
}

function move(state, player, dx, dz, world) {
  const c = config.walker;
  const [x, z] = [player.x, player.z];
  player.x += dx;
  player.z += dz;
  for (let pass = 0; pass < 5; pass++) {
    const hit = world.pushWalker(player.x, player.z, c.radius, player.y) ?? pushOfCars(state, player);
    if (!hit) break;
    player.x += hit.nx * hit.depth;
    player.z += hit.nz * hit.depth;
    const into = player.vx * hit.nx + player.vz * hit.nz;
    if (into < 0) { player.vx -= into * hit.nx; player.vz -= into * hit.nz; }
  }
  // Too narrow, or an edge that is too high: stay, or slide along it.
  if (standable(state, player.x, player.z, player.y, world)) return;
  const [nx, nz] = [player.x, player.z];
  if (standable(state, nx, z, player.y, world)) player.z = z;
  else if (standable(state, x, nz, player.y, world)) player.x = x;
  else { player.x = x; player.z = z; }
}

// Room for somebody with feet at this height, without a high step up.
function standable(state, x, z, feet, world) {
  const c = config.walker;
  return world.groundHeight(x, z, feet) - feet < c.step && !world.pushWalker(x, z, c.radius * 0.9, feet) && !insideCar(state, x, z, feet, c.radius * 0.9);
}

function upAndDown(player, world, dt) {
  const c = config.walker;
  const ground = world.groundHeight(player.x, player.z, player.y);
  if (!player.air && player.y - ground > c.step) { player.air = true; player.vy = 0; }
  if (!player.air) {
    player.y += (ground - player.y) * Math.min(1, 18 * dt);
    return;
  }
  player.vy -= c.gravity * dt;
  player.y += player.vy * dt;
  // A super jump in the tunnel ends at its roof.
  const most = world.ceiling(player.x, player.z) - c.height;
  if (player.y > most) { player.y = most; player.vy = Math.min(0, player.vy); }
  if (player.y > ground || player.vy > 0) return;
  player.landed = Math.min(1, -player.vy / 8);
  player.y = ground;
  player.vy = 0;
  player.air = false;
}

// Cars are some circles in a row, as in sim/car.js.
function circleOf(car, i) {
  const at = typeOf(car).circles[i];
  contact.x = car.x + Math.sin(car.heading) * at;
  contact.z = car.z + Math.cos(car.heading) * at;
  return contact;
}

// Distance from a point to the outline of a car.
export function distanceToCar(car, x, z) {
  let nearest = Infinity;
  const { circles, radius } = typeOf(car);
  for (let i = 0; i < circles.length; i++) {
    const p = circleOf(car, i);
    nearest = Math.min(nearest, Math.hypot(x - p.x, z - p.z) - radius);
  }
  return nearest;
}

const over = (car, feet) => !car.on || feet > car.y + typeOf(car).height || feet < car.y - 1.8;

function insideCar(state, x, z, feet, radius) {
  for (let i = 0; i < state.cars.length; i++) {
    if (!over(state.cars[i], feet) && distanceToCar(state.cars[i], x, z) < radius) return true;
  }
  return false;
}

const push = { nx: 0, nz: 0, depth: 0 };
function pushOfCars(state, player) {
  push.depth = 0;
  for (let i = 0; i < state.cars.length; i++) {
    const car = state.cars[i];
    if (over(car, player.y)) continue;
    const { circles, radius, reach } = typeOf(car);
    if (Math.abs(car.x - player.x) > reach + 1 || Math.abs(car.z - player.z) > reach + 1) continue;
    for (let k = 0; k < circles.length; k++) {
      const p = circleOf(car, k);
      const [dx, dz] = [player.x - p.x, player.z - p.z];
      const d = Math.hypot(dx, dz) || 1e-6;
      const depth = radius + config.walker.radius - d;
      if (depth > push.depth + 1e-4) Object.assign(push, { nx: dx / d, nz: dz / d, depth });
    }
  }
  return push.depth > 0 ? push : null;
}

// Where to stand after getting out: the left side, the right side, or the nearest free place around the car.
export function exitSpot(state, car, world) {
  const c = config.walker;
  const sin = Math.sin(car.heading);
  const cos = Math.cos(car.heading);
  const at = (side, along) => ({ x: car.x + cos * side + sin * along, z: car.z - sin * side + cos * along });
  const side = typeOf(car).radius + c.radius + 0.25;
  const free = (p) => {
    const ground = world.groundHeight(p.x, p.z, car.y);
    if (Math.abs(ground - car.y) > 2.2) return false;
    if (world.pushWalker(p.x, p.z, c.radius + 0.05, ground) || insideCar(state, p.x, p.z, ground, c.radius + 0.05)) return false;
    // Nobody gets out through a wall.
    const steps = Math.ceil(Math.hypot(p.x - car.x, p.z - car.z) / 0.2);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (world.pushWalker(car.x + (p.x - car.x) * t, car.z + (p.z - car.z) * t, 0.05, car.y)) return false;
    }
    return true;
  };
  for (const p of [at(side, 0.2), at(-side, 0.2)]) if (free(p)) return p;
  for (let r = side; r < 14; r += 0.4) {
    const count = Math.ceil(r * 8);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const p = at(Math.cos(a) * r, Math.sin(a) * r);
      if (free(p)) return p;
    }
  }
  return null;
}
