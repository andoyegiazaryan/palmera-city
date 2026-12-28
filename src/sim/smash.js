import { config } from '../config.js';
import { bodyOf } from '../state.js';
import { typeOf } from './types.js';

// Small fixed variety, so the simulation stays repeatable.
const vary = (n) => { const s = Math.sin(n * 91.7) * 43758.5453; return s - Math.floor(s); };

const REACH = 7;             // nothing farther from the car can be hit, also not from a giant one

// Everything near a car or somebody on foot. touch: hit or nudge
function sweep(state, body, touch, dt) {
  const { smash: list, smashGroups: groups, loose } = state;
  const flying = loose.length;
  for (let g = 0; g < groups.length; g++) {
    const { from, to, x0, x1, z0, z1 } = groups[g];
    if (body.x < x0 - REACH || body.x > x1 + REACH || body.z < z0 - REACH || body.z > z1 + REACH) continue;
    for (let i = from; i < to; i++) if (list[i].away < 0) touch(state, body, i, dt);
  }
  for (let k = 0; k < flying; k++) touch(state, body, loose[k], dt);
}

export function stepSmash(state, world, dt) {
  const c = config.smash;
  const { smash: list, loose } = state;
  for (let p = 0; p < state.players.length; p++) {
    const player = state.players[p];
    const body = bodyOf(state, player);
    if (!body.ghost) sweep(state, body, player.driving ? hit : nudge, dt);      // not while the garage moves his car
  }

  // Other cars push things away too, but only the player's hits are counted. Police drive through everything.
  for (let i = 0; i < state.cars.length; i++) {
    const car = state.cars[i];
    if (!car.on || (car.role !== 'traffic' && car.role !== 'police')) continue;
    const { smashed } = state;
    if (car.role === 'police') sweep(state, car, hit, dt);
    else for (let k = 0; k < loose.length; k++) hit(state, car, loose[k], dt);
    state.smashed = smashed;
  }

  for (let k = loose.length - 1; k >= 0; k--) {
    const s = list[loose[k]];
    s.away += dt;
    fly(s, world, dt);
    if (s.away > c.returnTime && outOfView(state, s)) {
      Object.assign(s, s.home);
      s.tilt = s.roll = s.vx = s.vy = s.vz = s.spin = s.tumble = 0;
      s.away = -1;
      loose[k] = loose[loose.length - 1];
      loose.pop();
    }
  }
}

function hit(state, car, i, dt) {
  const c = config.smash;
  const s = state.smash[i];
  const dx = s.x - car.x;
  const dz = s.z - car.z;
  const type = typeOf(car);
  if (dx * dx + dz * dz > (type.reach + 1.5) ** 2) return;
  if (Math.abs(s.y - car.y) > 1.4) return;
  // The car as a box: along and across.
  const speed = Math.hypot(car.vx, car.vz);
  const sin = Math.sin(car.heading);
  const cos = Math.cos(car.heading);
  const along = dx * sin + dz * cos;
  const across = dx * cos - dz * sin;
  const kind = c.kinds[s.kind];
  const outA = Math.max(0, Math.abs(along - type.middle) - type.length / 2);
  const outB = Math.max(0, Math.abs(across) - type.half);
  if (outA * outA + outB * outB > kind.r * kind.r) return;
  if (speed < c.minSpeed) {
    // Slow: just push it aside.
    const d = Math.hypot(dx, dz) || 1;
    if (speed > 0.2) { s.x += (dx / d) * speed * dt; s.z += (dz / d) * speed * dt; pushAside(state, i); }
    return;
  }
  if (s.away >= 0 && Math.hypot(s.vx, s.vz) > speed * 0.7) return;     // already flying ahead
  if (s.away < 0) state.smashed++;
  const v = vary(i + state.smashed);
  const push = 1.05 + v * 0.35;
  loosen(state, i);
  s.away = 0;
  s.vx = car.vx * push + cos * across * speed * 0.16;
  s.vz = car.vz * push - sin * across * speed * 0.16;
  s.vy = kind.lift * (0.5 + 0.5 * Math.min(1, speed / 18)) * (0.8 + v * 0.5);
  s.spin = (v - 0.5) * 9;
  s.tumble = 3 + v * 6;
  topple(state, s);
  car.vx *= 1 - kind.mass;
  car.vz *= 1 - kind.mass;
  car.hit = Math.max(car.hit, Math.min(0.5, kind.mass * 14));
}

// A shot or a blast throws a thing away: dx, dz is the way it goes, strength is about 1.
export function knock(state, i, dx, dz, strength) {
  const s = state.smash[i];
  const kind = config.smash.kinds[s.kind];
  if (s.away < 0) state.smashed++;
  const v = vary(i + state.smashed);
  loosen(state, i);
  s.away = 0;
  // Light things fly farther.
  const speed = strength * (3 + kind.lift) * (0.85 + v * 0.3);
  s.vx = dx * speed;
  s.vz = dz * speed;
  s.vy = kind.lift * strength * (0.9 + v * 0.4);
  if (s.tilt === 0) s.y += kind.half;        // it starts to turn: off the ground, or it would stick to it
  s.spin = (v - 0.5) * 9;
  s.tumble = 3 + v * 6;
  topple(state, s);
}

// Somebody on foot: small things roll away from the feet, big ones stand in the way.
function nudge(state, player, i, dt) {
  const s = state.smash[i];
  const kind = config.smash.kinds[s.kind];
  if (kind.passable || s.y > player.y + 1.2 || player.y > s.y + kind.tall) return;
  const dx = s.x - player.x;
  const dz = s.z - player.z;
  const reach = config.walker.radius;
  if (dx * dx + dz * dz > 4) return;
  if (kind.solid && s.tilt === 0) {
    // A box around the thing, turned with it.
    const sin = Math.sin(s.angle);
    const cos = Math.cos(s.angle);
    const across = -dx * cos + dz * sin;
    const along = -dx * sin - dz * cos;
    const outX = kind.solid[0] / 2 + reach - Math.abs(across);
    const outZ = kind.solid[1] / 2 + reach - Math.abs(along);
    if (outX <= 0 || outZ <= 0) return;
    const moveX = outX < outZ ? Math.sign(across) * outX : 0;
    const moveZ = outX < outZ ? 0 : (Math.sign(along) || 1) * outZ;
    player.x += moveX * cos + moveZ * sin;
    player.z += -moveX * sin + moveZ * cos;
    return;
  }
  const d = Math.hypot(dx, dz) || 1;
  const depth = kind.r * 0.8 + reach - d;
  if (depth <= 0) return;
  s.x += (dx / d) * Math.min(depth, 4 * dt);
  s.z += (dz / d) * Math.min(depth, 4 * dt);
  pushAside(state, i);
}

function pushAside(state, i) {
  const s = state.smash[i];
  if (s.away >= 0) return;
  loosen(state, i);
  topple(state, s);
}

function loosen(state, i) {
  if (state.smash[i].away >= 0) return;
  state.smash[i].away = 0;
  state.loose.push(i);
}

// Things that stood on top of a smashed thing fall too.
function topple(state, below) {
  const { from, to } = state.smashGroups[below.group];
  for (let i = from; i < to; i++) {
    const s = state.smash[i];
    if (s.away >= 0 || s.y <= below.home.y + 0.1) continue;
    if (Math.abs(s.x - below.home.x) > 1.1 || Math.abs(s.z - below.home.z) > 1.1) continue;
    loosen(state, i);
    s.vx = below.vx * 0.35;
    s.vz = below.vz * 0.35;
    s.vy = 1.2;
    s.tumble = 3;
    s.spin = 2;
  }
}

function fly(s, world, dt) {
  const c = config.smash;
  const floor = world.groundHeight(s.x, s.z) + (s.tilt ? c.kinds[s.kind].half : 0);
  if (s.vx === 0 && s.vy === 0 && s.vz === 0 && s.y <= floor) return;
  s.vy -= c.gravity * dt;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  s.z += s.vz * dt;
  s.angle += s.spin * dt;
  s.tilt += s.tumble * dt;
  if (world.blocked(s.x, s.z)) {
    // Bounce back from walls.
    s.x -= s.vx * dt;
    s.z -= s.vz * dt;
    s.vx *= -0.35;
    s.vz *= -0.35;
  }
  if (s.y < floor) {
    s.y = floor;
    s.vy = s.vy < -1.5 ? -s.vy * 0.32 : 0;
    const keep = Math.exp(-5 * dt);
    s.vx *= 0.75 * keep;
    s.vz *= 0.75 * keep;
    s.spin *= 0.6;
    s.tumble *= 0.6;
    if (Math.hypot(s.vx, s.vz) < 0.25 && s.vy === 0) {
      // Comes to rest lying on its side.
      s.vx = s.vz = s.spin = s.tumble = 0;
      const quarter = Math.PI / 2;
      s.tilt = Math.max(1, Math.round(s.tilt / quarter)) * quarter;
    }
  }
}

// Both places must be hidden: where it lies now and where it will stand again.
function outOfView(state, s) {
  const far = config.smash.hiddenDistance;
  for (const player of state.players) {
    const car = bodyOf(state, player);
    const away = (x, z) => Math.hypot(x - car.x, z - car.z);
    if (away(s.x, s.z) < far || away(s.home.x, s.home.z) < far) return false;
  }
  return true;
}
