// Flat shapes with straight sides and round corners, for blocks that a diagonal street cuts into two parts.
// Points are [x, z] pairs in the order from +x to +z, which is clockwise seen from above. No dents.

// The part of a shape where x * nx + z * nz is at least k.
export function clip(points, nx, nz, k) {
  const out = [];
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    const [a, b] = [p[0] * nx + p[1] * nz - k, q[0] * nx + q[1] * nz - k];
    if (a >= 0) out.push(p);
    if ((a > 0 && b < 0) || (a < 0 && b > 0)) out.push([p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)]);
  });
  return out;
}

export function boxOf(points) {
  const [xs, zs] = [points.map((p) => p[0]), points.map((p) => p[1])];
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 };
}

// The same shape, smaller by a distance on all sides.
export function shrink(points, by) {
  const n = points.length;
  const lines = points.map((p, i) => {
    const q = points[(i + 1) % n];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const [nx, nz] = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];                   // to the outside
    return [nx, nz, p[0] * nx + p[1] * nz - by];
  });
  return lines.map(([bx, bz, k], i) => {
    const [ax, az, j] = lines[(i + n - 1) % n];
    const cross = ax * bz - az * bx;
    return [(j * bz - k * az) / cross, (k * ax - j * bx) / cross];
  });
}

// Prepares a shape with round corners. radius: a function that gets the angle of a corner
export function roundShape(points, radius) {
  const n = points.length;
  const middle = [points.reduce((s, p) => s + p[0], 0) / n, points.reduce((s, p) => s + p[1], 0) / n];
  const corners = points.map((p, i) => {
    const [a, b] = [points[(i + n - 1) % n], points[(i + 1) % n]];
    const way = (from) => { const l = Math.hypot(p[0] - from[0], p[1] - from[1]); return [(p[0] - from[0]) / l, (p[1] - from[1]) / l]; };
    const [u, v] = [way(a), way(b)];                                                    // both point to the corner
    const angle = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])));
    const r = radius(angle);
    const back = r / Math.tan(angle / 2);
    // Middle of the round corner: back along one side, then to the inside.
    const center = [p[0] - u[0] * back - u[1] * r, p[1] - u[1] * back + u[0] * r];
    return { x: center[0], z: center[1], r, u, v, start: Math.atan2(-u[0], u[1]), turn: Math.PI - angle };
  });
  const sides = points.map((p, i) => {
    const q = points[(i + 1) % n];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const [nx, nz] = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
    return [nx, nz, p[0] * nx + p[1] * nz];
  });
  return { points, middle, corners, sides };
}

// Distance to the outline, negative inside.
export function shapeDistance({ corners, sides }, x, z) {
  for (let i = 0; i < corners.length; i++) {
    const c = corners[i];
    const [dx, dz] = [x - c.x, z - c.z];
    if (dx * c.u[0] + dz * c.u[1] > 0 && dx * c.v[0] + dz * c.v[1] > 0) return Math.hypot(dx, dz) - c.r;
  }
  let far = -Infinity;
  for (let i = 0; i < sides.length; i++) far = Math.max(far, x * sides[i][0] + z * sides[i][1] - sides[i][2]);
  return far;
}

export function shapeOutline({ corners }, inset, steps = 8) {
  return corners.flatMap(({ x, z, r, start, turn }) => Array.from({ length: steps + 1 }, (_, i) => {
    const a = start + (turn * i) / steps;
    return [x + Math.cos(a) * (r - inset), z + Math.sin(a) * (r - inset)];
  }));
}

// The parts of a line that are farther than `free` from a longer line through (x, z) with the direction (dx, dz).
export function clipLine(from, to, { x, z, dx, dz }, free) {
  const side = (p) => (p[0] - x) * -dz + (p[1] - z) * dx;
  const [a, b] = [side(from), side(to)];
  const at = (v) => { const t = (v - a) / (b - a); return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]; };
  const parts = [];
  for (const s of [-1, 1]) {
    const [p, q] = [a * s >= free, b * s >= free];
    if (!p && !q) continue;
    parts.push([p ? from : at(free * s), q ? to : at(free * s)]);
  }
  return parts.filter(([p, q]) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 1.5);
}
