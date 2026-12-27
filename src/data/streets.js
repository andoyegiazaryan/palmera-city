// Crossings with a diagonal street are wider. The crosswalks and stop lines of the streets next to it stand
// farther back, where both sidewalks are wide enough.
export const MOUTH = 27;

// The directions in which diagonal streets leave a place.
export function diagonalsAt(roads, x, z) {
  const list = [];
  for (const r of roads) {
    if (r.kind !== 'diagonal') continue;
    const l = Math.hypot(r.to[0] - r.from[0], r.to[1] - r.from[1]);
    const [dx, dz] = [(r.to[0] - r.from[0]) / l, (r.to[1] - r.from[1]) / l];
    const s = (x - r.from[0]) * dx + (z - r.from[1]) * dz;
    if (s < -1 || s > l + 1 || Math.abs((x - r.from[0]) * dz - (z - r.from[1]) * dx) > 1) continue;
    if (s < l - 1) list.push([dx, dz]);
    if (s > 1) list.push([-dx, -dz]);
  }
  return list;
}

// How far a crossing reaches into the street that leaves it in the direction (dx, dz).
export const reachOf = (diagonals, dx, dz, half) => (diagonals.some((d) => d[0] * dx + d[1] * dz > 0.5) ? MOUTH : half);
