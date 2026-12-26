// Where people walk: around every block, and over the streets at the crossings.
// Points are the corners of the sidewalks. A way leads from one point to another.
const INSET = 3.2;                           // from the curb, in the middle of the zebra crossings
const STEP = 0.5;
const ROOM = 0.35;
const LONGEST = 1.2;                         // small things on the way are walked around, longer ones close it

export function createPaths(blocks, pushWalker) {
  const points = [];
  const ways = [];
  const link = (a, b, street) => {
    for (const [from, to] of [[a, b], [b, a]]) points[from].out.push(ways.push({ from, to, street }) - 1);
  };
  const isFree = (a, b, feet) => {
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    let closed = 0;
    for (let d = 0; d <= length; d += STEP) {
      const hit = pushWalker(a.x + ((b.x - a.x) * d) / length, a.z + ((b.z - a.z) * d) / length, ROOM, feet);
      closed = hit ? closed + STEP : 0;
      if (closed > LONGEST) return false;
    }
    return true;
  };
  for (const b of blocks) {
    if (b.w < 60 || b.d < 60) continue;
    const first = points.length;
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
      points.push({ x: b.x + sx * (b.w / 2 - INSET), z: b.z + sz * (b.d / 2 - INSET), block: first, out: [] });
    }
    for (let i = 0; i < 4; i++) if (isFree(points[first + i], points[first + ((i + 1) % 4)], 0.14)) link(first + i, first + ((i + 1) % 4), false);
  }
  // Over the street to the next block: straight, never across the middle of a crossing.
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const [a, b] = [points[i], points[j]];
      const dx = Math.abs(a.x - b.x);
      const dz = Math.abs(a.z - b.z);
      if (a.block !== b.block && Math.min(dx, dz) < 0.5 && Math.max(dx, dz) < 32 && isFree(a, b, 0.14)) link(i, j, true);
    }
  }
  return { points, ways };
}
