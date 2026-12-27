// The height of the ground outside the city. The ring road goes up and down on the hill sides. Between the
// city and the road the ground rises softly, and behind the road the hill goes on.
// Everything uses this one function: cars, people, roads, grass and trees.

const CELL = 4;                 // the heights are kept in a table with this distance between places
const SHOULDER = 12;            // flat to both sides of the middle of the road
const ENDS = 176;               // so far outside the road there are heights
const ease = (t) => { const v = Math.max(0, Math.min(1, t)); return v * v * (3 - 2 * v); };

// Distance to the nearest of some rectangles, 0 inside.
export function distanceTo(rects, x, z) {
  let best = Infinity;
  for (const r of rects) best = Math.min(best, Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1)));
  return best;
}

// The value of a line of [place, value] knots, without sharp corners: flat at every knot.
function between(knots, s) {
  if (s <= knots[0][0]) return knots[0][1];
  for (let i = 1; i < knots.length; i++) {
    const [[s0, a], [s1, b]] = [knots[i - 1], knots[i]];
    if (s <= s1) return a + ((b - a) * (1 - Math.cos((Math.PI * (s - s0)) / (s1 - s0)))) / 2;
  }
  return knots.at(-1)[1];
}

// points: the ring road. profile: its height as [way along the ring, height] knots. flats: rectangles where the
// ground stays at 0. hill: how high the land rises behind the road. from, to: part of the ring that has hills.
// low: rectangles that the hill keeps away from.
export function createTerrain({ points, profile, flats, hill, from, to, low }) {
  const part = points.filter((p) => p.s >= from && p.s <= to);
  const road = part.map((p) => between(profile, p.s));
  const rise = part.map((p) => between([[from, 0], [from + 200, 1], [to - 200, 1], [to, 0]], p.s));
  const STEP = 4;

  function exact(x, z) {
    const free = distanceTo(flats, x, z);
    if (free === 0) return 0;
    // The nearest place of the road, and an average of all others. The average has no jumps where two
    // parts of a curve are equally near.
    let near = 0;
    let least = Infinity;
    let [sum, roads, rises] = [0, 0, 0];
    for (let i = 0; i < part.length; i += STEP) {
      const dx = part[i].x - x;
      const dz = part[i].z - z;
      const d = dx * dx + dz * dz;
      if (d < least) { least = d; near = i; }
      const w = 1 / ((d + 9) * (d + 9));
      sum += w; roads += w * road[i]; rises += w * rise[i];
    }
    let distance = Infinity;
    let height = 0;
    let right = 0;
    for (let i = Math.max(0, near - STEP); i < Math.min(part.length - 1, near + STEP); i++) {
      const [a, b] = [part[i], part[i + 1]];
      const [dx, dz] = [b.x - a.x, b.z - a.z];
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
      const d = Math.hypot(a.x + dx * t - x, a.z + dz * t - z);
      if (d >= distance) continue;
      distance = d;
      height = road[i] + (road[i + 1] - road[i]) * t;
      right = (x - a.x) * -dz + (z - a.z) * dx;
    }
    if (distance > ENDS) return 0;
    const level = height + (roads / sum - height) * ease((distance - SHOULDER - 2) / 26);
    const beyond = Math.max(0, distance - SHOULDER);
    if (right > 0) return level * (1 - ease(beyond / (beyond + free)));
    const lumps = 0.72 + 0.16 * Math.sin(x / 31 + z / 47) + 0.12 * Math.sin(z / 23 - x / 61);
    const dry = 1 + (ease(distanceTo(low, x, z) / 80) - 1) * ease(beyond / 14);
    return (level + (rises / sum) * hill * lumps * ease((beyond - 5) / 110)) * dry;
  }

  const [xs, zs] = [part.map((p) => p.x), part.map((p) => p.z)];
  const edge = Math.ceil((ENDS + 8) / CELL) * CELL;
  const x0 = Math.floor(Math.min(...xs) / CELL) * CELL - edge;
  const z0 = Math.floor(Math.min(...zs) / CELL) * CELL - edge;
  const columns = Math.ceil((Math.max(...xs) + edge - x0) / CELL) + 1;
  const rows = Math.ceil((Math.max(...zs) + edge - z0) / CELL) + 1;
  const table = new Float32Array(columns * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) table[j * columns + i] = exact(x0 + i * CELL, z0 + j * CELL);

  const inner = flats[0];
  return (x, z) => {
    if (x > inner.x0 && x < inner.x1 && z > inner.z0 && z < inner.z1) return 0;
    const u = (x - x0) / CELL;
    const v = (z - z0) / CELL;
    const i = Math.floor(u);
    const j = Math.floor(v);
    if (i < 0 || j < 0 || i >= columns - 1 || j >= rows - 1) return 0;
    const at = j * columns + i;
    const [a, b] = [u - i, v - j];
    return (table[at] * (1 - a) + table[at + 1] * a) * (1 - b) + (table[at + columns] * (1 - a) + table[at + columns + 1] * a) * b;
  };
}
