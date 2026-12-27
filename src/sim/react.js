// What people on the street do about paint and guns: they dance, duck or run away. Nothing else can happen to them.
// dance and duck are seconds that are left. sim/people.js asks standsStill(), render/mover.js shows it.
import { config } from '../config.js';

// Number of the person at this point, or -1. Only paint asks this; everything else flies past people.
export function personAt(state, x, y, z) {
  const c = config.react;
  for (let i = 0; i < state.people.length; i++) {
    const p = state.people[i];
    if (!p.on || y < p.y || y > p.y + c.tall) continue;
    if ((x - p.x) ** 2 + (z - p.z) ** 2 < c.wide ** 2) return i;
  }
  return -1;
}

export function painted(p) {
  p.dance = config.react.dance;
  p.duck = 0;
}

// A gun or a blast at this place. Half of the people duck, the others run away from it.
export function scare(state, x, z, world) {
  const c = config.react;
  for (let i = 0; i < state.people.length; i++) {
    const p = state.people[i];
    if (!p.on || p.air || p.flee > 0) continue;
    const dx = p.x - x;
    const dz = p.z - z;
    const d = Math.hypot(dx, dz);
    if (d > c.hear) continue;
    p.dance = 0;
    const runs = !(p.duck > 0) && p.beside < 0 && d > 0.01 && !world.pushWalker(p.x + (dx / d) * 2, p.z + (dz / d) * 2, 0.3, p.y + 0.4);
    if (!runs) { p.duck = c.duck; continue; }
    p.flee = config.people.flee;
    p.fleeX = dx / d;
    p.fleeZ = dz / d;
  }
}

// Counts the time. True while somebody dances or ducks.
export function standsStill(p, dt) {
  if (!(p.dance > 0) && !(p.duck > 0)) return false;
  p.dance = Math.max(0, (p.dance ?? 0) - dt);
  p.duck = Math.max(0, (p.duck ?? 0) - dt);
  return true;
}
