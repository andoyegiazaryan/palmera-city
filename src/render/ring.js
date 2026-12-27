// The ring road: surface, lines, guard rails, and the streets that lead to it. Curves are drawn as
// strips along the line of the road. A place beside the line: positive is on the right, towards the city.
const WHITE = [0.74, 0.73, 0.69];
const YELLOW = [0.78, 0.47, 0.05];
const UP = [0, 1, 0];
const HALF = 10;                // half the width of the streets that lead to the ring
const PAINT = 3.1;              // size of the paint photo
const LINE = 0.012;             // the lines lie a little above the road

const spot = (p, side, y) => [p.x + p.rx * side, y, p.z + p.rz * side];

// Calls draw for every part of a strip between two distances from the middle line.
export function strip(line, side0, side1, y, draw) {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    draw(spot(a, side0, y), spot(a, side1, y), spot(b, side1, y), spot(b, side0, y), a, b);
  }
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

// Rectangle on a street to the ring. from, to: meters from the middle of the ring towards the city.
// left, right: beside the middle line, seen in that direction.
function door(d, from, to, left, right, draw) {
  const xs = [d.x + d.dx * from - d.dz * left, d.x + d.dx * to - d.dz * right];
  const zs = [d.z + d.dz * from + d.dx * left, d.z + d.dz * to + d.dx * right];
  draw(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs));
}

// Corner where a street opens to the ring: a triangle with a hollow long side.
const ROUND = 9;
function corners(d, half, draw) {
  for (const side of [-1, 1]) {
    const at = (forward, out) => [d.x + d.dx * forward - d.dz * out * side, 0, d.z + d.dz * forward + d.dx * out * side];
    const arc = Array.from({ length: 7 }, (_, i) => {
      const a = (i / 6) * (Math.PI / 2);
      return at(half + ROUND - Math.cos(a) * ROUND, HALF + ROUND - Math.sin(a) * ROUND);
    });
    draw([at(half, HALF), ...(side > 0 ? arc : arc.reverse())]);
  }
}

// Surface and lines, which can be seen from far away.
export function writeRing({ track }, out) {
  const { line, width, doors, zebras } = track;
  const half = width / 2;
  strip(line, -half, half, 0, flat(out.asphalt, 2.7));
  for (const [a, b] of track.paved) strip([a, b], -17.6, -half, 0, flat(out.pavers, 2.4, [1.42, 1.62, 1.66]));
  for (const d of doors) {
    const road = (x0, z0, x1, z1) => out.asphalt.floor(x0, z0, x1, z1, 0, 2.7);
    door(d, half, d.length, -HALF, HALF, road);
    // The blocks beside it have round corners, and there the road shows.
    const wide = d.open ? [[d.length - 6, d.length]] : [[d.length - 6, d.length], [half, half + 6]];
    for (const [a, b] of wide) for (const [l, r] of [[-HALF - 5, -HALF], [HALF, HALF + 5]]) door(d, a, b, l, r, road);
    if (d.open) corners(d, half, (points) => out.asphalt.polygon(points, UP, points.map((p) => [p[0] / 2.7, -p[2] / 2.7])));
  }

  const paint = (color) => flat(out.paint, PAINT, color);
  const crossings = [...doors.map((d) => [d.s - 13, d.s + 13]), ...zebras.map((s) => [s - 5.4, s + 5.4])];
  for (const part of open(line, crossings)) {
    for (const s of [-0.16, 0.16]) strip(part, s - 0.06, s + 0.06, LINE, paint(YELLOW));
    for (const s of [-3.6, 3.6]) {
      for (let v = part[0].s + 2; v + 3 <= part.at(-1).s; v += 7.5) strip([along(part, v), along(part, v + 3)], s - 0.06, s + 0.06, LINE, paint(WHITE));
    }
  }
  // Lines at the edges. The one on the city side stops where streets come in.
  const edge = half - 0.45;
  strip(line, -edge - 0.08, -edge + 0.08, LINE, paint(WHITE));
  for (const part of open(line, doors.map((d) => [d.s - HALF - 7, d.s + HALF + 7]))) strip(part, edge - 0.08, edge + 0.08, LINE, paint(WHITE));
  for (const s of zebras) {
    const p = along(line, s);
    for (let i = -7; i <= 7; i++) {
      const bar = [-1.5, 1.5].map((v) => ({ ...p, x: p.x + p.rz * v, z: p.z - p.rx * v }));
      strip(bar, i * 1.02 - 0.26, i * 1.02 + 0.26, LINE, paint(WHITE));
    }
  }
  for (const d of doors) {
    const mark = (a, b, l, r, color) => door(d, a, b, l, r, (x0, z0, x1, z1) => out.paint.floor(x0, z0, x1, z1, LINE, PAINT, color));
    const [from, to] = [half + 5, d.length - 5.6];
    for (const s of [-0.16, 0.16]) mark(from, to, s - 0.06, s + 0.06, YELLOW);
    for (const s of [-3.6, 3.6]) for (let v = from + 1; v + 3 <= to; v += 7.5) mark(v, v + 3, s - 0.06, s + 0.06, WHITE);
    for (const s of [-HALF + 0.45, HALF - 0.45]) mark(from + 5, to, s - 0.08, s + 0.08, WHITE);
    mark(half + 1.6, half + 2.04, -HALF + 0.6, -0.3, WHITE);
  }
}

// Dark tracks of tires and dirt at the edges, for close by.
export function writeRingWear({ track }, b) {
  const { line, width } = track;
  const band = (middle, reach, dark, y) => {
    for (const s of [-1, 1]) {
      const alpha = s > 0 ? [dark, 0, 0, dark] : [0, dark, dark, 0];
      strip(line, middle + (s > 0 ? 0 : -reach), middle + (s > 0 ? reach : 0), y, flat(b, 2.5, [0.25, 0.25, 0.25], [1, 1, 1, 1], alpha));
    }
  };
  for (const s of [-1, 1]) {
    for (const way of [1.1, 2.7, 4.6, 6.2]) band(s * way, 0.45, 0.28, 0.004);
    band((s * width) / 2, 0.9, 0.5, 0.005);
  }
}

// Guard rail: a folded steel band on posts. Its front looks to the road.
const FOLDS = [[0.42, 0], [0.47, 0.07], [0.55, 0.07], [0.585, 0.02], [0.62, 0.07], [0.7, 0.07], [0.75, 0]];
const STEEL = [0.5, 0.52, 0.53];
const POST = [0.36, 0.38, 0.39];
export function writeRails(piece, b) {
  for (const { from, to } of piece.rails) {
    const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
    const length = Math.hypot(dx, dz);
    // The road goes clockwise around the city, so the way to it is on the right.
    const [nx, nz] = [-dz / length, dx / length];
    const at = (p, y, out) => [p[0] + nx * out, y, p[1] + nz * out];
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
      b.box(from[0] + dx * t - nx * 0.09, -0.1, from[1] + dz * t - nz * 0.09, 0.1, 0.78, 0.13, -Math.atan2(dz, dx), 1, POST, 0.7);
    }
  }
}
