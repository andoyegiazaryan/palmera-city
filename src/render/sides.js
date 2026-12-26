// Sides of a house: start corner, direction along the wall, and normal.
export function sidesOf(b) {
  const [x0, x1, z0, z1] = [b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2];
  return {
    s: { x: x0, z: z1, tx: 1, tz: 0, nx: 0, nz: 1, len: b.w },
    e: { x: x1, z: z1, tx: 0, tz: -1, nx: 1, nz: 0, len: b.d },
    n: { x: x1, z: z0, tx: -1, tz: 0, nx: 0, nz: -1, len: b.w },
    w: { x: x0, z: z0, tx: 0, tz: 1, nx: -1, nz: 0, len: b.d },
  };
}
