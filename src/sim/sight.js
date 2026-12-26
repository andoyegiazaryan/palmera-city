import { bodyOf } from '../state.js';

// True when the player cannot see this place: it is behind him, or behind a building.
export function hidden(state, world, x, z, size = 3) {
  for (let p = 0; p < state.players.length; p++) {
    const player = state.players[p];
    const body = bodyOf(state, player);
    const facing = player.driving ? body.heading + player.look : player.view;
    // The camera stands some meters behind.
    const ex = body.x - Math.sin(facing) * 7;
    const ez = body.z - Math.cos(facing) * 7;
    const dx = x - ex;
    const dz = z - ez;
    const d = Math.hypot(dx, dz) || 1;
    if (d > 20 && dx * Math.sin(facing) + dz * Math.cos(facing) < d * 0.45) continue;
    // Both ends must be behind walls.
    for (let s = -1; s <= 1; s += 2) if (!covered(world, ex, ez, x + (dz / d) * s * size, z - (dx / d) * s * size)) return false;
  }
  return true;
}

function covered(world, x0, z0, x1, z1) {
  const steps = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 3);
  for (let i = 1; i < steps; i++) if (world.inBuilding(x0 + ((x1 - x0) * i) / steps, z0 + ((z1 - z0) * i) / steps, 0)) return true;
  return false;
}
