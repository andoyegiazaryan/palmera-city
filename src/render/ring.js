// The ring road: surface, lines, guard rails, and the streets that lead to it. Curves are drawn as
// strips along the line of the road. A place beside the line: positive is on the right, towards the city.
const WHITE = [0.74, 0.73, 0.69];
const YELLOW = [0.78, 0.47, 0.05];
const UP = [0, 1, 0];
const PAINT = 3.1;              // size of the paint photo
const LINE = 0.012;             // the lines lie a little above the road

// Calls draw for every part of a strip between two distances from the middle line. y: above the ground
export function strip(line, side0, side1, y, height, draw) {
  const spot = (p, side) => {
    const [x, z] = [p.x + p.rx * side, p.z + p.rz * side];
    return [x, height(x, z) + y, z];
  };
  let [a0, a1] = [spot(line[0], side0), spot(line[0], side1)];
  for (let i = 1; i < line.length; i++) {
    const [b0, b1] = [spot(line[i], side0), spot(line[i], side1)];
    draw(a0, a1, b1, b0);
    [a0, a1] = [b0, b1];
  }
}

// The street that comes from the city as a line, between two distances from the middle of the ring.
export function doorLine(d, from, to) {
  const count = d.open ? Math.ceil((to - from) / 6) : 1;
  return Array.from({ length: count + 1 }, (_, i) => {
    const at = from + ((to - from) * i) / count;
    return { x: d.x + d.dx * at, z: d.z + d.dz * at, rx: -d.dz, rz: d.dx, s: at };
  });
}

const flat = (builder, scale, tint, shade, alpha) => (a, b, c, d) => builder.quad(a, b, c, d, UP, [a, b, c, d].flatMap((p) => [p[0] / scale, -p[2] / scale]), tint, shade, alpha);

// The point s meters along the ring.
function along(line, s) {
  let i = 1;
  while (i < line.length - 1 && line[i].s < s) i++;
  const [a, b] = [line[i - 1], line[i]];
  const t = (s - a.s) / (b.s - a.s || 1);
  const mix = (key) => a[key] + (b[key] - a[key]) * t;
  return { x: mix('x'), z: mix('z'), rx: mix('rx'), rz: mix('rz'), s };
}

// The part of the line between two places, without the places in holes: [from, to] pairs.
function open(line, holes) {
  const parts = [];
  let from = line[0].s;
  const end = line.at(-1).s;
  for (const [a, b] of [...holes.filter(([a, b]) => b > from && a < end).sort((p, q) => p[0] - q[0]), [end, end]]) {
    if (a > from + 0.1) parts.push([along(line, from), ...line.filter((p) => p.s > from + 0.1 && p.s < a - 0.1), along(line, a)]);
    from = Math.max(from, b);
  }
  return parts;
}

// Corner where a street opens to the ring: a triangle with a hollow long side.
const ROUND = 9;
function corners(d, half, height, draw) {
  for (const side of [-1, 1]) {
    const at = (forward, out) => {
      const [x, z] = [d.x + d.dx * forward - d.dz * out * side, d.z + d.dz * forward + d.dx * out * side];
      return [x, height(x, z), z];
    };
    const arc = Array.from({ length: 7 }, (_, i) => {
      const a = (i / 6) * (Math.PI / 2);
      return at(half + ROUND - Math.cos(a) * ROUND, d.half + ROUND - Math.sin(a) * ROUND);
    });
    draw([at(half, d.half), ...(side > 0 ? arc : arc.reverse())]);
  }
}

// Yellow lines in the middle and, on wide roads, white dashes between the lanes.
function writeLanes(part, half, height, b) {
  for (const s of [-0.16, 0.16]) strip(part, s - 0.06, s + 0.06, LINE, height, flat(b, PAINT, YELLOW));
  if (half < 7) return;
  for (const s of [-3.6, 3.6]) {
    for (let v = part[0].s + 2; v + 3 <= part.at(-1).s; v += 7.5) strip([along(part, v), along(part, v + 3)], s - 0.06, s + 0.06, LINE, height, flat(b, PAINT, WHITE));
  }
}

// Crosswalk at one place of the road.
function writeZebra(p, half, height, b) {
  const bars = Math.floor((half - 0.8) / 1.02);
  const bar = [-1.5, 1.5].map((v) => ({ ...p, x: p.x + p.rz * v, z: p.z - p.rx * v }));
  for (let i = -bars; i <= bars; i++) strip(bar, i * 1.02 - 0.26, i * 1.02 + 0.26, LINE, height, flat(b, PAINT, WHITE));
}

// Lines on the part of a diagonal street inside one block. mouth: how far the crossings reach into it
const level = () => 0;
export function writeDiagonal({ diagonal: { x, z, dx, dz } }, mouth, b) {
  const half = 8;
  const at = (s) => ({ x: x + dx * s, z: z + dz * s, rx: -dz, rz: dx, s });
  const end = 60 * Math.SQRT2 - mouth;
  writeLanes([at(5.6 - end), at(end - 5.6)], half, level, b);
  for (const way of [-1, 1]) {
    writeZebra(at(way * (end - 3.2)), half, level, b);
    // Stop line in the lanes that drive towards the crossing.
    const [near, far] = way > 0 ? [0.3, half - 0.6] : [0.6 - half, -0.3];
    strip([at(way * (end - 5.5) - 0.22), at(way * (end - 5.5) + 0.22)], near, far, LINE, level, flat(b, PAINT, WHITE));
  }
}

export function writeDiagonalWear({ diagonal: { x, z, dx, dz } }, b) {
  const end = 60 * Math.SQRT2;
  writeWear([-end, end].map((s) => ({ x: x + dx * s, z: z + dz * s, rx: -dz, rz: dx, s })), 16, level, b, 22.5);
}

// Surface and lines, which can be seen from far away.
export function writeRing({ track }, out) {
  const { line, width, doors, zebras, height, mouth } = track;
  const half = width / 2;
  const cover = (part, side0, side1, y, draw) => strip(part, side0, side1, y, height, draw);
  const asphalt = flat(out.asphalt, 2.7);
  const polygon = (points) => out.asphalt.polygon(points, UP, points.map((p) => [p[0] / 2.7, -p[2] / 2.7]));
  cover(line, -half, half, 0, asphalt);
  for (const pair of track.paved) cover(pair, -17.6, -half, 0, flat(out.pavers, 2.4, [1.42, 1.62, 1.66]));
  for (const d of doors) {
    if (d.open) corners(d, half, height, polygon);
    // The lane is an own piece. It still bends a little where it ends, so the road goes on under it.
    if (!d.length) { cover(doorLine(d, half, half + ROUND + 2), -d.half, d.half, 0, asphalt); continue; }
    cover(doorLine(d, half, d.length), -d.half, d.half, 0, asphalt);
    // The blocks beside it have round corners, and there the road shows.
    const wide = d.open ? [[d.length - 6, d.length]] : [[d.length - 6, d.length], [half, half + 6]];
    for (const [a, b] of wide) for (const s of [-1, 1]) cover(doorLine(d, a, b), s > 0 ? d.half : -d.half - 5, s > 0 ? d.half + 5 : -d.half, 0, asphalt);
  }
  // A lane begins in the corner of two streets, and gets narrower from there.
  if (mouth) {
    const p = along(line, mouth);
    const c = { x: line[0].x - line[0].rz * line[0].s, z: line[0].z + line[0].rx * line[0].s };
    const side = (s) => [p.x + p.rx * s, height(p.x + p.rx * s, p.z + p.rz * s), p.z + p.rz * s];
    polygon([[c.x, 0, c.z - 10], [c.x + 10, 0, c.z], side(half), side(-half)]);
  }

  const paint = (color) => flat(out.paint, PAINT, color);
  const crossings = [...doors.map((d) => [d.s - 13, d.s + 13]), ...zebras.map((s) => [s - 5.4, s + 5.4])];
  if (mouth) crossings.push([0, 16], [line.at(-1).s - 7, line.at(-1).s]);
  for (const part of open(line, crossings)) {
    writeLanes(part, half, height, out.paint);
  }
  // Lines at the edges. The one on the city side stops where streets come in.
  const edge = half - 0.45;
  const gaps = mouth ? [[0, mouth], [line.at(-1).s - ROUND, line.at(-1).s]] : [];
  for (const part of open(line, gaps)) cover(part, -edge - 0.08, -edge + 0.08, LINE, paint(WHITE));
  for (const part of open(line, [...gaps, ...doors.map((d) => [d.s - d.half - 7, d.s + d.half + 7])])) cover(part, edge - 0.08, edge + 0.08, LINE, paint(WHITE));
  for (const s of zebras) writeZebra(along(line, s), half, height, out.paint);
  for (const d of doors) {
    const mark = (a, b, l, r, color) => cover(doorLine(d, a, b), l, r, LINE, paint(color));
    mark(half + 1.6, half + 2.04, -d.half + 0.6, -0.3, WHITE);
    if (!d.length) continue;
    const [from, to] = [half + 5, d.length - 5.6];
    for (const s of [-0.16, 0.16]) mark(from, to, s - 0.06, s + 0.06, YELLOW);
    for (const s of [-3.6, 3.6]) for (let v = from + 1; v + 3 <= to; v += 7.5) mark(v, v + 3, s - 0.06, s + 0.06, WHITE);
    for (const s of [-d.half + 0.45, d.half - 0.45]) mark(from + 5, to, s - 0.08, s + 0.08, WHITE);
  }
}

// Dark tracks of tires and dirt at the edges, for close by.
export const writeRingWear = ({ track }, b) => writeWear(track.line, track.width, track.height, b);

// curb: the dirt at the edges begins so far from both ends
function writeWear(line, width, height, b, curb = 0) {
  const edges = curb ? [along(line, line[0].s + curb), along(line, line.at(-1).s - curb)] : line;
  const band = (middle, reach, dark, y) => {
    for (const s of [-1, 1]) {
      const alpha = s > 0 ? [dark, 0, 0, dark] : [0, dark, dark, 0];
      strip(Math.abs(middle) === width / 2 ? edges : line, middle + (s > 0 ? 0 : -reach), middle + (s > 0 ? reach : 0), y, height, flat(b, 2.5, [0.25, 0.25, 0.25], [1, 1, 1, 1], alpha));
    }
  };
  for (const s of [-1, 1]) {
    for (const way of width > 14 ? [1.1, 2.7, 4.6, 6.2] : [2, 3.7]) band(s * way, 0.45, 0.28, 0.004);
    band((s * width) / 2, 0.9, 0.5, 0.005);
  }
}

// Guard rail: a folded steel band on posts. Its front looks to the road.
const FOLDS = [[0.42, 0], [0.47, 0.07], [0.55, 0.07], [0.585, 0.02], [0.62, 0.07], [0.7, 0.07], [0.75, 0]];
const STEEL = [0.5, 0.52, 0.53];
const POST = [0.36, 0.38, 0.39];
export function writeRails(piece, height, b) {
  for (const { from, to } of piece.rails) {
    const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
    const length = Math.hypot(dx, dz);
    // The road is on the right of the rail.
    const [nx, nz] = [-dz / length, dx / length];
    const [low, high] = [height(...from), height(...to)];
    const at = (p, y, out) => [p[0] + nx * out, y + (p === from ? low : high), p[1] + nz * out];
    for (let i = 1; i < FOLDS.length; i++) {
      const [[y0, o0], [y1, o1]] = [FOLDS[i - 1], FOLDS[i]];
      const l = Math.hypot(y1 - y0, o1 - o0);
      const k = 0.72 + 0.28 * ((y1 - y0) / l + (o0 - o1) / l);
      b.quad(at(to, y0, o0), at(from, y0, o0), at(from, y1, o1), at(to, y1, o1), [(nx * (y1 - y0)) / l, (o0 - o1) / l, (nz * (y1 - y0)) / l], [0, 0, 1, 0, 1, 1, 0, 1], STEEL.map((v) => v * k));
    }
    b.quad(at(from, 0.42, -0.01), at(to, 0.42, -0.01), at(to, 0.75, -0.01), at(from, 0.75, -0.01), [-nx, 0, -nz], [0, 0, 1, 0, 1, 1, 0, 1], POST);
    const count = Math.max(1, Math.round(length / 4));
    for (let i = 0; i < count; i++) {
      const t = i / count;
      b.box(from[0] + dx * t - nx * 0.09, low + (high - low) * t - 0.1, from[1] + dz * t - nz * 0.09, 0.1, 0.78, 0.13, -Math.atan2(dz, dx), 1, POST, 0.7);
    }
  }
}
