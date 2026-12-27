// Where people walk: around every block, and over the streets at the crossings.
// Points are the corners of the sidewalks, and the ends of crosswalks. A way leads from one point to another.
import { shrink } from '../data/shape.js';
import { MOUTH, diagonalsAt } from '../data/streets.js';

const INSET = 3.2;                           // from the curb, in the middle of the zebra crossings
const STEP = 0.5;
const ROOM = 0.35;
const LONGEST = 1.2;                         // small things on the way are walked around, longer ones close it

export function createPaths(blocks, pushWalker, roads = []) {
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
  const crosswalks = wideCrosswalks(roads);
  for (const b of blocks) {
    if (b.w < 60 || b.d < 60) continue;
    const loop = b.shape ? shrink(b.shape.points, INSET) : [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([sx, sz]) => [b.x + sx * (b.w / 2 - INSET), b.z + sz * (b.d / 2 - INSET)]);
    const first = points.length;
    const numbers = [];
    loop.forEach(([x, z], i) => {
      numbers.push(points.push({ x, z, block: first, out: [] }) - 1);
      // Ends of crosswalks between this corner and the next one, in their order.
      const next = loop[(i + 1) % loop.length];
      const length = Math.hypot(next[0] - x, next[1] - z);
      const [dx, dz] = [(next[0] - x) / length, (next[1] - z) / length];
      const between = [];
      for (const c of crosswalks) {
        for (const end of c.ends) {
          const s = (end.x - x) * dx + (end.z - z) * dz;
          if (Math.abs((end.x - x) * dz - (end.z - z) * dx) > 0.5 || s < -1.5 || s > length + 1.5) continue;
          if (s < 1.5) end.number ??= numbers.at(-1);
          else if (s > length - 1.5) end.late = [next[0], next[1]];
          else between.push([s, end]);
        }
      }
      for (const [, end] of between.sort((p, q) => p[0] - q[0])) {
        end.number = points.push({ x: end.x, z: end.z, block: first, street: true, out: [] }) - 1;
        numbers.push(end.number);
      }
    });
    for (const c of crosswalks) for (const end of c.ends) if (end.late) end.number ??= numbers.find((i) => Math.hypot(points[i].x - end.late[0], points[i].z - end.late[1]) < 0.1);
    numbers.forEach((from, i) => {
      const to = numbers[(i + 1) % numbers.length];
      if (isFree(points[from], points[to], 0.14)) link(from, to, false);
    });
  }
  for (const { ends: [a, b] } of crosswalks) if (a.number !== undefined && b.number !== undefined && isFree(points[a.number], points[b.number], 0.14)) link(a.number, b.number, true);
  // Over the street to the next block: straight, never across the middle of a crossing.
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const [a, b] = [points[i], points[j]];
      if (a.street || b.street) continue;
      const dx = Math.abs(a.x - b.x);
      const dz = Math.abs(a.z - b.z);
      if (a.block !== b.block && Math.min(dx, dz) < 0.5 && Math.max(dx, dz) < 32 && isFree(a, b, 0.14)) link(i, j, true);
    }
  }
  return { points, ways };
}

// At crossings with a diagonal street the crosswalks are not at the corners. Returns both ends of each.
function wideCrosswalks(roads) {
  const list = [];
  const places = new Map();
  for (const r of roads.filter((r) => r.kind === 'diagonal')) {
    const steps = Math.round(Math.abs(r.to[0] - r.from[0]) / 120);
    for (let i = 0; i <= steps; i++) {
      const [x, z] = [r.from[0] + ((r.to[0] - r.from[0]) * i) / steps, r.from[1] + ((r.to[1] - r.from[1]) * i) / steps];
      places.set(`${x},${z}`, [x, z]);
    }
  }
  for (const [x, z] of places.values()) {
    const diagonals = diagonalsAt(roads, x, z);
    const arms = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => diagonals.some((d) => d[0] * dx + d[1] * dz > 0.5)).map((d) => [...d, 10]);
    for (const [dx, dz, half] of [...arms, ...diagonals.map((d) => [...d, 8])]) {
      const at = (side) => ({ x: x + dx * (MOUTH + INSET) - dz * side * (half + INSET), z: z + dz * (MOUTH + INSET) + dx * side * (half + INSET) });
      list.push({ ends: [at(-1), at(1)] });
    }
  }
  return list;
}
