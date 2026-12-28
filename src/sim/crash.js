import { config } from '../config.js';
import { bumped } from './chaos.js';
import { typeOf } from './types.js';

// Cars push each other. The heavier one moves less.
export function stepCrashes(state) {
  const { cars } = state;
  for (let i = 0; i < cars.length; i++) {
    if (!cars[i].on || cars[i].ghost) continue;
    for (let j = i + 1; j < cars.length; j++) {
      if (cars[j].on && !cars[j].ghost) touch(state, cars[i], cars[j]);
    }
  }
}

function touch(state, a, b) {
  const [ta, tb] = [typeOf(a), typeOf(b)];
  const reach = ta.reach + tb.reach;
  if (Math.abs(a.x - b.x) > reach || Math.abs(a.z - b.z) > reach) return;
  if (a.y > b.y + tb.height * 0.8 || b.y > a.y + ta.height * 0.8) return;          // one flies over the other
  let depth = 0;
  let nx = 0;
  let nz = 0;
  let atA = 0;
  let atB = 0;
  const [sa, ca, sb, cb] = [Math.sin(a.heading), Math.cos(a.heading), Math.sin(b.heading), Math.cos(b.heading)];
  for (let i = 0; i < ta.circles.length; i++) {
    const x = a.x + sa * ta.circles[i];
    const z = a.z + ca * ta.circles[i];
    for (let j = 0; j < tb.circles.length; j++) {
      const dx = x - b.x - sb * tb.circles[j];
      const dz = z - b.z - cb * tb.circles[j];
      const d = Math.hypot(dx, dz);
      const deep = ta.radius + tb.radius - d;
      if (deep <= depth) continue;
      depth = deep;
      nx = d > 1e-6 ? dx / d : 1;
      nz = d > 1e-6 ? dz / d : 0;
      atA = ta.circles[i];
      atB = tb.circles[j];
    }
  }
  if (depth <= 0) return;
  const share = tb.mass / (ta.mass + tb.mass);                 // how much of it car a takes
  a.x += nx * depth * share;
  a.z += nz * depth * share;
  b.x -= nx * depth * (1 - share);
  b.z -= nz * depth * (1 - share);
  const into = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (into >= 0) return;
  bumped(state, a, b, -(a.vx * nx + a.vz * nz), b.vx * nx + b.vz * nz);
  const push = -into * (1 + config.car.bounce);
  a.vx += nx * push * share;
  a.vz += nz * push * share;
  b.vx -= nx * push * (1 - share);
  b.vz -= nz * push * (1 - share);
  a.heading += atA * (nx * ca - nz * sa) * push * share * config.car.spin * 0.1;
  b.heading -= atB * (nx * cb - nz * sb) * push * (1 - share) * config.car.spin * 0.1;
  const hard = Math.min(1, -into / 12);
  a.hit = Math.max(a.hit, hard);
  b.hit = Math.max(b.hit, hard);
  if (into < -1.5) a.shock = b.shock = config.traffic.shock;
}
