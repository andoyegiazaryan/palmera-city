// The parts of the garage that do not move, written into the meshes of its block, so they cost no draw calls:
// the frame around the door, a picture of a paint can above it, and the bay with its shelf of paints and tires.
import { GARAGE, PAINTS } from '../data/cars.js';

const STEEL = [0.16, 0.17, 0.18];
const DARK = [0.035, 0.037, 0.04];
const YELLOW = [0.8, 0.55, 0.02];
const BOARD = [0.82, 0.8, 0.74];
const TIN = [0.42, 0.44, 0.47];
const LAMP = [2.6, 2.5, 2.2];
const RUBBER = [0.022, 0.022, 0.024];

// at: a point of the house front: along it, up, and out (negative: into the house).
export function writeGarage({ at, side, door, skin, s, tint, out, ledge }) {
  const { u, width, height, depth } = door;
  const [a, c] = [u - width / 2, u + width / 2];
  const front = [side.nx, 0, side.nz];
  const along = [side.tx, 0, side.tz];
  const back = [-side.tx, 0, -side.tz];
  const uv = (w, h, tile) => [0, 0, w / tile, 0, w / tile, h / tile, 0, h / tile];
  // A flat shape on a plane parallel to the front, at this distance out. points: [u, y], counterclockwise
  const flat = (points, d, color) => out.frame.polygon(points.map(([x, y]) => at(x, y, d)), front, points.map(() => [0, 0]), color);
  const box = (u0, y0, u1, y1, d0, d1, color) => ledge(out.frame, u0, y0, u1, y1, d0, d1, color);

  // The bay: floor, ceiling and three walls, seen from inside. Darker to the back.
  out.concrete.quad(at(a, 0.012, 0), at(c, 0.012, 0), at(c, 0.012, -depth), at(a, 0.012, -depth), [0, 1, 0], uv(width, depth, 4), [0.75, 0.74, 0.72], [0.9, 0.9, 0.6, 0.6]);
  out.concrete.quad(at(a, height, -depth), at(c, height, -depth), at(c, height, 0), at(a, height, 0), [0, -1, 0], uv(width, depth, 4), [0.8, 0.8, 0.8], [0.5, 0.5, 0.8, 0.8]);
  const wall = (p, q, r, t, normal, w, shade) => skin.quad(p, q, r, t, normal, uv(w, height, s), tint, shade);
  wall(at(a, 0, -depth), at(c, 0, -depth), at(c, height, -depth), at(a, height, -depth), front, width, [0.6, 0.6, 0.75, 0.75]);
  wall(at(a, 0, 0), at(a, 0, -depth), at(a, height, -depth), at(a, height, 0), along, depth, [0.85, 0.55, 0.7, 1]);
  wall(at(c, 0, -depth), at(c, 0, 0), at(c, height, 0), at(c, height, -depth), back, depth, [0.55, 0.85, 1, 0.7]);
  // Two lamps under the ceiling.
  for (const d of [-2.2, -5.6]) {
    out.frame.quad(at(u - 1.5, height - 0.02, d - 0.2), at(u + 1.5, height - 0.02, d - 0.2), at(u + 1.5, height - 0.02, d), at(u - 1.5, height - 0.02, d), [0, -1, 0], uv(1, 1, 1), LAMP);
  }

  // Two shelves on the back wall with a can of every color of the garage.
  for (const y of [1.15, 1.85]) {
    ledge(out.wood, a + 0.45, y - 0.05, c - 0.45, y, -depth, -depth + 0.42, [0.8, 0.7, 0.55]);
    for (const x of [a + 0.5, c - 0.56]) box(x, y - 0.3, x + 0.06, y - 0.05, -depth, -depth + 0.3, STEEL);
  }
  GARAGE.forEach((paint, i) => {
    const color = PAINTS[paint];
    can(out.frame, at, side, a + 0.9 + (i % 4) * ((width - 1.8) / 3), i < 4 ? 1.15 : 1.85, -depth + 0.21, 0.15, 0.36, color);
  });
  // A stack of tires in one back corner, and two in the other.
  for (const [x, count] of [[a + 0.45, 3], [c - 0.45, 2]]) {
    for (let k = 0; k < count; k++) tire(out.concrete, at, side, x, 0.02 + k * 0.23, -depth + 0.85);
  }

  // Around the door: a steel frame, the box that holds the rolled door, and yellow and black corners.
  box(a - 0.14, 0, a, height + 0.3, -0.25, 0.07, STEEL);
  box(c, 0, c + 0.14, height + 0.3, -0.25, 0.07, STEEL);
  box(a - 0.14, height, c + 0.14, height + 0.3, -0.25, 0.16, STEEL);
  for (const [x0, x1] of [[a - 0.14, a], [c, c + 0.14]]) {
    for (let k = 0; k < 5; k++) flat([[x0, k * 0.2], [x1, k * 0.2], [x1, k * 0.2 + 0.2], [x0, k * 0.2 + 0.2]], 0.072, k % 2 ? DARK : YELLOW);
  }
  sign({ flat, box, u, y: height + 0.34 });
}

// A board with a painted can of paint: the picture of the garage, also on the maps.
function sign({ flat, box, u, y }) {
  const red = PAINTS[GARAGE[0]];
  const blue = PAINTS[GARAGE[4]];
  const yellow = PAINTS[GARAGE[2]];
  box(u - 0.62, y, u + 0.62, y + 0.86, 0, 0.05, DARK);
  flat([[u - 0.56, y + 0.06], [u + 0.56, y + 0.06], [u + 0.56, y + 0.8], [u - 0.56, y + 0.8]], 0.056, BOARD);
  // The handle, the can, its rim.
  const bow = Array.from({ length: 9 }, (_, i) => (Math.PI * i) / 8);
  for (let i = 0; i < 8; i++) {
    const [p, q] = [bow[i], bow[i + 1]];
    const ring = (angle, r) => [u - 0.08 + Math.cos(angle) * r, y + 0.47 + Math.sin(angle) * r * 0.9];
    flat([ring(p, 0.27), ring(p, 0.3), ring(q, 0.3), ring(q, 0.27)], 0.06, DARK);
  }
  flat([[u - 0.34, y + 0.14], [u + 0.18, y + 0.14], [u + 0.18, y + 0.5], [u - 0.34, y + 0.5]], 0.061, TIN);
  flat([[u - 0.37, y + 0.48], [u + 0.21, y + 0.48], [u + 0.21, y + 0.54], [u - 0.37, y + 0.54]], 0.064, DARK);
  // Paint runs over the rim, down the side, and a splash beside the can.
  flat([[u - 0.34, y + 0.45], [u + 0.18, y + 0.45], [u + 0.18, y + 0.54], [u - 0.34, y + 0.54]], 0.067, red);
  const drop = (x, yy, r, color) => flat(Array.from({ length: 10 }, (_, i) => [x + Math.cos((i * Math.PI) / 5) * r, yy + Math.sin((i * Math.PI) / 5) * r]), 0.069, color);
  for (const [x, low] of [[-0.26, 0.31], [-0.11, 0.38], [0.03, 0.24]]) {
    flat([[u + x - 0.042, y + 0.46], [u + x, y + low - 0.04], [u + x + 0.042, y + 0.46]], 0.068, red);
    drop(u + x, y + low, 0.027, red);
  }
  drop(u + 0.38, y + 0.24, 0.1, blue);
  drop(u + 0.34, y + 0.52, 0.065, yellow);
  drop(u + 0.46, y + 0.65, 0.035, yellow);
}

// Round things: ten flat sides and a lid. x: along the front, d: out of it.
function round(builder, at, side, x, y0, y1, d, radius, color, lid = color) {
  const point = (i, y, r = radius) => at(x + Math.cos((i * Math.PI) / 5) * r, y, d + Math.sin((i * Math.PI) / 5) * r);
  for (let i = 0; i < 10; i++) {
    const angle = ((i + 0.5) * Math.PI) / 5;
    const normal = [side.tx * Math.cos(angle) + side.nx * Math.sin(angle), 0, side.tz * Math.cos(angle) + side.nz * Math.sin(angle)];
    builder.quad(point(i + 1, y0), point(i, y0), point(i, y1), point(i + 1, y1), normal, [0, 0, 1, 0, 1, 1, 0, 1], color);
  }
  const top = Array.from({ length: 10 }, (_, i) => point(9 - i, y1));
  builder.polygon(top, [0, 1, 0], top.map(() => [0, 0]), lid);
}

function can(builder, at, side, x, y, d, radius, height, color) {
  round(builder, at, side, x, y, y + height, d, radius, color, TIN);
  round(builder, at, side, x, y + height * 0.82, y + height * 0.9, d, radius * 1.04, TIN);
}

// A tire lying flat: its cross section [radius, height] turned around the middle. The hole shows the floor or the
// tire below, and every second piece of the tread is lighter.
const TIRE = [[0.21, 0.03], [0.27, 0], [0.34, 0], [0.38, 0.05], [0.38, 0.17], [0.34, 0.22], [0.27, 0.22], [0.21, 0.19], [0.21, 0.03]];

function tire(builder, at, side, x, y, d) {
  const sides = 20;
  const point = (i, [r, up]) => {
    const angle = (i * 2 * Math.PI) / sides;
    return at(x + Math.cos(angle) * r, y + up, d + Math.sin(angle) * r);
  };
  for (let k = 0; k + 1 < TIRE.length; k++) {
    const [p, q] = [TIRE[k], TIRE[k + 1]];
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const [out, up] = [(q[1] - p[1]) / length, (p[0] - q[0]) / length];
    for (let i = 0; i < sides; i++) {
      const angle = ((i + 0.5) * 2 * Math.PI) / sides;
      const [ox, od] = [Math.cos(angle) * out, Math.sin(angle) * out];
      const normal = [side.tx * ox + side.nx * od, up, side.tz * ox + side.nz * od];
      const tread = out > 0.9 && i % 2;
      builder.quad(point(i + 1, p), point(i, p), point(i, q), point(i + 1, q), normal, [0, 0, 1, 0, 1, 1, 0, 1], tread ? RUBBER.map((v) => v * 2.2) : RUBBER);
    }
  }
}
