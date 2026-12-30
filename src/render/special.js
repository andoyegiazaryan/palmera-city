// Buildings that are not normal houses: glass offices, warehouses, the church. Also containers and
// fountains. Everything is written into the builders of the shared photo materials.
import { config } from '../config.js';
import { churchTower } from '../data/place.js';
import { random } from './mesh.js';
import { sidesOf } from './sides.js';

const BASE = config.world.curb;
const FLOOR = 3;
const TRIM = [0.8, 0.775, 0.73];
const FRAME = [0.05, 0.052, 0.055];
const ROOF = [0.55, 0.53, 0.5];

// Helpers for one side of a building: at(along, up, out), and flat boxes that stand out from the wall.
function wallTools(side) {
  const at = (u, y, out = 0) => [side.x + side.tx * u + side.nx * out, y, side.z + side.tz * u + side.nz * out];
  const n = [side.nx, 0, side.nz];
  const panel = (b, u0, y0, u1, y1, out, s, tint, shade) => b.quad(at(u0, y0, out), at(u1, y0, out), at(u1, y1, out), at(u0, y1, out), n,
    [u0 / s, y0 / s, u1 / s, y0 / s, u1 / s, y1 / s, u0 / s, y1 / s], tint, shade);
  const box = (b, u0, y0, u1, y1, from, to, tint, under = 0.5) => {
    panel(b, u0, y0, u1, y1, to, 2, tint);
    const [w, h, d] = [(u1 - u0) / 2, (y1 - y0) / 2, (to - from) / 2];
    b.quad(at(u0, y1, to), at(u1, y1, to), at(u1, y1, from), at(u0, y1, from), [0, 1, 0], [0, 0, w, 0, w, d, 0, d], tint);
    b.quad(at(u0, y0, from), at(u1, y0, from), at(u1, y0, to), at(u0, y0, to), [0, -1, 0], [0, 0, w, 0, w, d, 0, d], tint, [under, under, under, under]);
    b.quad(at(u1, y0, to), at(u1, y0, from), at(u1, y1, from), at(u1, y1, to), [side.tx, 0, side.tz], [0, 0, d, 0, d, h, 0, h], tint);
    b.quad(at(u0, y0, from), at(u0, y0, to), at(u0, y1, to), at(u0, y1, from), [-side.tx, 0, -side.tz], [0, 0, d, 0, d, h, 0, h], tint);
  };
  return { at, n, panel, box };
}

// Office tower: glass between thin metal ribs, stone columns on the ground floor.
export function glassTower(b, out) {
  const rnd = random(b.look * 31 + 7);
  const height = b.floors * FLOOR + 1.5;
  const top = BASE + height;
  const lobby = BASE + 4.5;
  for (const side of Object.values(sidesOf(b))) {
    const { at, panel, box } = wallTools(side);
    const bays = Math.round(side.len / 3);
    const bay = side.len / bays;
    // Set back ground floor with columns.
    panel(out.glass, 0.6, BASE, side.len - 0.6, lobby, -0.6, 1, [0.15, 0.18, 0.2], [1, 1, 0.5, 0.5]);
    out.concrete.quad(at(0, lobby, -0.6), at(side.len, lobby, -0.6), at(side.len, lobby, 0), at(0, lobby, 0), [0, -1, 0], [0, 0, side.len / 2, 0, side.len / 2, 0.3, 0, 0.3], TRIM, [0.35, 0.35, 0.6, 0.6]);
    for (let i = 0; i <= bays; i += 2) {
      const u = Math.min(side.len - 0.6, Math.max(0, i * bay - 0.3));
      box(out.concrete, u, BASE, u + 0.6, lobby, -0.6, 0.02, TRIM);
    }
    for (let y = lobby, f = 0; y < top - 0.1; y += FLOOR, f++) {
      const high = Math.min(top, y + FLOOR);
      panel(out.glass, 0, y, side.len, y + 0.7, 0, 1, [0.1, 0.14, 0.16]);
      for (let i = 0; i < bays; i++) {
        const k = rnd() < 0.16 ? 1.5 : 0.92 + rnd() * 0.16;
        if (high > y + 0.75) panel(out.glass, i * bay, y + 0.7, (i + 1) * bay, high, 0, 1, [0.17 * k, 0.245 * k, 0.285 * k]);
      }
      box(out.frame, 0, y - 0.06, side.len, y + 0.06, 0, 0.09, FRAME);
    }
    for (let i = 0; i <= bays * 2; i++) {
      const u = Math.min(side.len - 0.04, Math.max(0.04, (i * bay) / 2));
      const p = 0.035;
      panel(out.frame, u - p, lobby, u + p, top, 0.13, 1, [0.3, 0.31, 0.32]);
      // The ribs are only drawn close by. Behind them is a flat line that stays.
      panel(out.concrete, u - p, lobby, u + p, top, 0.02, 2, [0.73, 0.75, 0.78]);
      for (const s of [-1, 1]) {
        out.frame.quad(at(u + s * p, lobby, s > 0 ? 0.13 : 0), at(u + s * p, lobby, s > 0 ? 0 : 0.13), at(u + s * p, top, s > 0 ? 0 : 0.13), at(u + s * p, top, s > 0 ? 0.13 : 0), [side.tx * s, 0, side.tz * s], [0, 0, 1, 0, 1, 1, 0, 1], [0.2, 0.205, 0.21]);
      }
    }
    box(out.concrete, -0.1, top, side.len + 0.1, top + 0.5, -0.4, 0.14, TRIM);
  }
  out.concrete.floor(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2, top + 0.02, 4, ROOF);
  out.concrete.box(b.x, top, b.z, b.w * 0.4, 3, b.d * 0.35, 0, 3, [0.7, 0.69, 0.66], 0.6);
}

// Roof with two slopes. The ridge runs along the longer side, or as told.
export function gableRoof(b, y, out, { rise = 0.42, over = 0.5, cover = 'tiles', walls = 'plaster', tint = undefined, wallTint = b.tint, alongX = b.w >= b.d, scale = 2.6 } = {}) {
  const half = (alongX ? b.d : b.w) / 2;
  const len = (alongX ? b.w : b.d) / 2;
  const h = half * rise * 2;
  const drop = over * rise * 2;
  // p along the ridge, q across it
  const at = (p, up, q) => (alongX ? [b.x + p, y + up, b.z + q] : [b.x + q, y + up, b.z - p]);
  const way = (p, up, q) => (alongX ? [p, up, q] : [q, up, -p]);
  const slope = Math.hypot(half + over, h + drop);
  const [k, m] = [(half + over) / slope, (h + drop) / slope];
  const [w, s] = [(2 * (len + over)) / scale, slope / scale];
  const e = len + over;
  const f = half + over;
  out[cover].quad(at(-e, -drop, f), at(e, -drop, f), at(e, h, 0), at(-e, h, 0), way(0, k, m), [0, 0, w, 0, w, s, 0, s], tint);
  out[cover].quad(at(e, -drop, -f), at(-e, -drop, -f), at(-e, h, 0), at(e, h, 0), way(0, k, -m), [0, 0, w, 0, w, s, 0, s], tint);
  // Dark underside, edges, and the walls below the slopes.
  const dark = [0.4, 0.4, 0.4, 0.4];
  const t = 0.16;
  out.concrete.quad(at(-e, h - t, 0), at(e, h - t, 0), at(e, -drop - t, f), at(-e, -drop - t, f), way(0, -k, -m), [0, 0, w, 0, w, s, 0, s], TRIM, dark);
  out.concrete.quad(at(-e, -drop - t, -f), at(e, -drop - t, -f), at(e, h - t, 0), at(-e, h - t, 0), way(0, -k, m), [0, 0, w, 0, w, s, 0, s], TRIM, dark);
  const white = [0.72, 0.71, 0.68];
  const flat = [0, 0, 1, 0, 1, 1, 0, 1];
  out.frame.quad(at(-e, -drop - t, f), at(e, -drop - t, f), at(e, -drop, f), at(-e, -drop, f), way(0, 0, 1), flat, white);
  out.frame.quad(at(e, -drop - t, -f), at(-e, -drop - t, -f), at(-e, -drop, -f), at(e, -drop, -f), way(0, 0, -1), flat, white);
  for (const d of [-1, 1]) {
    const [l, r] = d > 0 ? [f, -f] : [-f, f];
    out.frame.quad(at(e * d, -drop - t, l), at(e * d, h - t, 0), at(e * d, h, 0), at(e * d, -drop, l), way(d, 0, 0), flat, white);
    out.frame.quad(at(e * d, h - t, 0), at(e * d, -drop - t, r), at(e * d, -drop, r), at(e * d, h, 0), way(d, 0, 0), flat, white);
    const [a, c] = d > 0 ? [half, -half] : [-half, half];
    out[walls].quad(at(len * d, 0, a), at(len * d, 0, c), at(len * d, h, 0), at(len * d, h, 0), way(d, 0, 0), [0, 0, (half * 2) / 3, 0, half / 3, h / 3, half / 3, h / 3], wallTint);
  }
  return h;
}

// Warehouse: walls of ribbed sheet metal or brick, large gates, a strip of windows under the roof.
export function hall(b, out) {
  const height = b.floors * FLOOR;
  const metal = b.wall !== 'bricks';
  const skin = metal ? 'plaster' : 'bricks';
  const s = metal ? 3.2 : 1.5;
  for (const [name, side] of Object.entries(sidesOf(b))) {
    const { at, panel, box } = wallTools(side);
    const gates = b.gates?.includes(name) ? Math.max(1, Math.round(side.len / 11)) : 0;
    const [gw, gh] = [4.6, 4.4];
    const cuts = Array.from({ length: gates }, (_, i) => ((i + 0.5) * side.len) / gates - gw / 2);
    const piece = (u0, y0, u1, y1, shade) => {
      if (!metal) { panel(out.bricks, u0, y0, u1, y1, 0, s, b.tint, shade); return; }
      // Ribs: narrow raised strips, one every 60 cm.
      panel(out.plaster, u0, y0, u1, y1, 0, s, b.tint, shade);
      for (let u = Math.ceil(u0 / 0.6) * 0.6; u + 0.2 <= u1; u += 0.6) {
        panel(out.plaster, u, y0, u + 0.2, y1, 0.05, s, b.tint, shade);
        const dark = shade.map((v) => v * 0.62);
        out.plaster.quad(at(u, y0, 0), at(u, y0, 0.05), at(u, y1, 0.05), at(u, y1, 0), [-side.tx, 0, -side.tz], [0, 0, 0.02, 0, 0.02, 1, 0, 1], b.tint, dark);
        out.plaster.quad(at(u + 0.2, y0, 0.05), at(u + 0.2, y0, 0), at(u + 0.2, y1, 0), at(u + 0.2, y1, 0.05), [side.tx, 0, side.tz], [0, 0, 0.02, 0, 0.02, 1, 0, 1], b.tint, dark);
      }
    };
    let u = 0;
    for (const c of cuts) {
      piece(u, BASE, c, BASE + gh, [0.55, 0.55, 1, 1]);
      // Rolling gate, 20 cm inside the wall.
      const d = -0.2;
      const paint = b.gateTint ?? [0.2, 0.3, 0.4];
      for (let y = 0; y < gh; y += 0.4) {
        out.frame.quad(at(c, BASE + y, d), at(c + gw, BASE + y, d), at(c + gw, BASE + y + 0.3, d + 0.03), at(c, BASE + y + 0.3, d + 0.03), [side.nx, 0.1, side.nz], [0, 0, 1, 0, 1, 1, 0, 1], paint);
        out.frame.quad(at(c, BASE + y + 0.3, d + 0.03), at(c + gw, BASE + y + 0.3, d + 0.03), at(c + gw, BASE + y + 0.4, d), at(c, BASE + y + 0.4, d), [side.nx * 0.7, 0.7, side.nz * 0.7], [0, 0, 1, 0, 1, 1, 0, 1], paint, [0.6, 0.6, 0.45, 0.45]);
      }
      out.concrete.quad(at(c, BASE, 0), at(c, BASE, d), at(c, BASE + gh, d), at(c, BASE + gh, 0), [side.tx, 0, side.tz], [0, 0, 0.1, 0, 0.1, 2, 0, 2], TRIM, [0.6, 0.4, 0.4, 0.6]);
      out.concrete.quad(at(c + gw, BASE, d), at(c + gw, BASE, 0), at(c + gw, BASE + gh, 0), at(c + gw, BASE + gh, d), [-side.tx, 0, -side.tz], [0, 0, 0.1, 0, 0.1, 2, 0, 2], TRIM, [0.4, 0.6, 0.6, 0.4]);
      box(out.concrete, c - 0.2, BASE + gh, c + gw + 0.2, BASE + gh + 0.3, d, 0.1, TRIM);
      u = c + gw;
    }
    piece(u, BASE, side.len, BASE + gh, [0.55, 0.55, 1, 1]);
    piece(0, BASE + gh, side.len, BASE + height, [1, 1, 0.75, 0.75]);
    // Windows high up.
    if (height > gh + 1.8) {
      const count = Math.floor(side.len / 4);
      for (let i = 0; i < count; i++) {
        const m = ((i + 0.5) * side.len) / count;
        const y = BASE + height - 1.5;
        box(out.frame, m - 1.25, y - 0.06, m + 1.25, y + 1.0, 0, 0.09, [0.12, 0.125, 0.13]);
        for (const o of [-0.6, 0.6]) panel(out.glass, m + o - 0.52, y + 0.03, m + o + 0.52, y + 0.91, 0.1, 1, [0.22, 0.25, 0.26]);
      }
    }
  }
  const top = BASE + height;
  gableRoof(b, top, out, { rise: 0.16, over: 0.45, cover: 'concrete', walls: skin, tint: metal ? [0.62, 0.64, 0.66] : [0.45, 0.42, 0.4], scale: 4 });
}

// White church with a clock tower. The front looks along +z of the side 's', the tower stands at the front.
export function church(b, out) {
  const front = b.front ?? 's';
  const sides = sidesOf(b);
  const height = b.floors * FLOOR;
  const alongX = front === 'e' || front === 'w';
  const arch = (tools, u, y, w, h, out0, builder, tint, uv = 1) => {
    // A rectangle with a half circle on top.
    const { at, n } = tools;
    const points = [[u - w / 2, y], [u + w / 2, y]];
    for (let i = 0; i <= 8; i++) points.push([u + Math.cos((i / 8) * Math.PI) * (w / 2), y + h + Math.sin((i / 8) * Math.PI) * (w / 2)]);
    builder.polygon(points.map(([a, c]) => at(a, c, out0)), n, points.map(([a, c]) => [a / uv, c / uv]), tint);
  };
  const window = (tools, u, y, w, h) => {
    arch(tools, u, y - 0.16, w + 0.36, h + 0.16, 0.05, out.concrete, TRIM, 2);
    arch(tools, u, y, w, h, 0.07, out.glass, [0.14, 0.17, 0.21]);
    const { panel } = tools;
    panel(out.frame, u - 0.03, y, u + 0.03, y + h + w / 2, 0.09, 1, FRAME);
    for (let k = 1; k * 0.8 < h; k++) panel(out.frame, u - w / 2, y + k * 0.8 - 0.02, u + w / 2, y + k * 0.8 + 0.02, 0.09, 1, FRAME);
  };
  for (const [name, side] of Object.entries(sides)) {
    const tools = wallTools(side);
    tools.panel(out.plaster, 0, BASE, side.len, BASE + height, 0, 3.2, b.tint, [0.6, 0.6, 1, 1]);
    tools.box(out.concrete, 0, BASE, side.len, BASE + 0.7, 0, 0.12, TRIM);
    tools.box(out.concrete, 0, BASE + height - 0.35, side.len, BASE + height - 0.1, 0, 0.18, TRIM);
    const long = alongX ? name === 's' || name === 'n' : name === 'e' || name === 'w';
    if (!long) continue;
    const count = Math.floor(side.len / 5);
    for (let i = 0; i < count; i++) {
      const u = ((i + 0.5) * side.len) / count;
      window(tools, u, BASE + 2.4, 1.3, 3.2);
      if (i > 0) tools.box(out.plaster, (i * side.len) / count - 0.35, BASE, (i * side.len) / count + 0.35, BASE + height - 1.2, 0, 0.55, b.tint);
    }
  }
  gableRoof(b, BASE + height, out, { rise: 0.55, over: 0.5, alongX });
  // Tower in front of the nave.
  const t = churchTower(b);
  const high = height + 11;
  for (const [name, side] of Object.entries(sidesOf(t))) {
    const tools = wallTools(side);
    const mid = side.len / 2;
    tools.panel(out.plaster, 0, BASE, side.len, BASE + high, 0, 3.2, b.tint, [0.6, 0.6, 1, 1]);
    for (const y of [0, height, high - 5.4, high - 0.3]) tools.box(out.concrete, -0.12, BASE + y, side.len + 0.12, BASE + y + (y ? 0.32 : 0.7), 0, 0.16, TRIM);
    // Bell openings, and a clock without numbers below them.
    window(tools, mid, BASE + high - 4.4, 1.7, 2);
    const y = BASE + height + 3.4;
    const ring = (r, o, builder, tint) => {
      const points = Array.from({ length: 20 }, (_, i) => [mid + Math.cos((i / 20) * Math.PI * 2) * r, y + Math.sin((i / 20) * Math.PI * 2) * r]);
      builder.polygon(points.map(([a, c]) => tools.at(a, c, o)), tools.n, points.map(([a, c]) => [a / 2, c / 2]), tint);
    };
    ring(1.35, 0.06, out.concrete, [0.6, 0.57, 0.52]);
    ring(1.15, 0.08, out.concrete, [0.98, 0.97, 0.94]);
    for (const [angle, len] of [[1.1, 0.95], [2.5, 0.65]]) {
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const p = (d, w) => tools.at(mid + c * d - s * w, y + s * d + c * w, 0.1);
      out.frame.quad(p(0, -0.05), p(len, -0.03), p(len, 0.03), p(0, 0.05), tools.n, [0, 0, 1, 0, 1, 1, 0, 1], FRAME);
    }
    if (name === front) {
      arch(tools, mid, BASE, 2.7, 2.7, 0.1, out.concrete, TRIM, 2);
      arch(tools, mid, BASE, 2.1, 2.6, 0.13, out.wood, [0.55, 0.36, 0.22], 1.6);
      tools.panel(out.frame, mid - 0.02, BASE, mid + 0.02, BASE + 3.6, 0.15, 1, FRAME);
    }
  }
  const y = BASE + high;
  const o = t.w / 2 + 0.4;
  const peak = [t.x, y + 6, t.z];
  const c = [[-o, o], [o, o], [o, -o], [-o, -o]].map(([x, z]) => [t.x + x, y, t.z + z]);
  const len = Math.hypot(o, 6);
  for (let i = 0; i < 4; i++) {
    const n = [[0, 1], [1, 0], [0, -1], [-1, 0]][i];
    out.tiles.quad(c[i], c[(i + 1) % 4], peak, peak, [(n[0] * 6) / len, o / len, (n[1] * 6) / len], [0, 0, (o * 2) / 2.6, 0, o / 2.6, len / 2.6, o / 2.6, len / 2.6]);
  }
  out.frame.box(t.x, y + 5.9, t.z, 0.12, 1.3, 0.12, 0, 1, [0.5, 0.4, 0.15]);
}

// Shipping container, 6 m long along local x, with real folds in its walls.
export const CONTAINER = { w: 6.06, d: 2.44, h: 2.59 };
export function container(c, out) {
  const { w, d, h } = CONTAINER;
  const y = BASE + (c.level ?? 0) * h;
  const [cos, sin] = [Math.cos(c.angle ?? 0), Math.sin(c.angle ?? 0)];
  const at = (x, up, z) => [c.x + x * cos + z * sin, y + up, c.z - x * sin + z * cos];
  const way = (x, up, z) => [x * cos + z * sin, up, -x * sin + z * cos];
  const { tint } = c;
  const edge = tint.map((v) => v * 0.75);
  const b = out.plaster;
  const low = c.level ? 0.8 : 0.55;
  const uv = (u, len) => [u / 3, 0, (u + len) / 3, 0, (u + len) / 3, h / 3, u / 3, h / 3];
  for (const s of [-1, 1]) {
    // The side that looks into the tunnel of the secret is dark, see data/secrets.js.
    const face = c.inner === s ? tint.map((v) => v * 0.45) : tint;
    const rim = c.inner === s ? edge.map((v) => v * 0.45) : edge;
    // Long sides: folds like in a real container.
    const step = 0.28;
    const n = Math.floor((w - 0.3) / step);
    for (let i = 0; i < n; i++) {
      const x0 = -w / 2 + 0.15 + (i * (w - 0.3)) / n;
      const x1 = x0 + (w - 0.3) / n;
      const [i0, i1, m0, m1] = [d / 2, d / 2 - 0.045, x0 + (x1 - x0) * 0.4, x0 + (x1 - x0) * 0.5];
      const strip = (a, za, e, ze) => {
        const len = Math.hypot(e - a, ze - za);
        const normal = way(-(ze - za) / len, 0, ((e - a) / len) * s);
        const [p, q, zp, zq] = s > 0 ? [a, e, za, ze] : [e, a, ze, za];
        b.quad(at(p, 0.1, zp * s), at(q, 0.1, zq * s), at(q, h - 0.1, zq * s), at(p, h - 0.1, zp * s), normal, uv(a + 4, e - a), face, [low, low, 1, 1]);
      };
      strip(x0, i0, m0, i0);
      strip(m0, i0, m1, i1);
      strip(m1, i1, x1 - 0.028, i1);
      strip(x1 - 0.028, i1, x1, i0);
    }
    // Ends. One of them has doors with bars.
    const e = (w / 2) * s;
    const [l, r] = s > 0 ? [d / 2, -d / 2] : [-d / 2, d / 2];
    b.quad(at(e, 0, l), at(e, 0, r), at(e, h, r), at(e, h, l), way(s, 0, 0), uv(1, d), tint, [low, low, 1, 1]);
    for (const z of s > 0 ? [-0.85, -0.35, 0.35, 0.85] : [-0.8, -0.4, 0, 0.4, 0.8]) {
      const o = e + 0.04 * s;
      const p = s > 0 ? 0.03 : 0.09;
      out.frame.quad(at(o, 0.1, z + p * s), at(o, 0.1, z - p * s), at(o, h - 0.1, z - p * s), at(o, h - 0.1, z + p * s), way(s, 0, 0), [0, 0, 1, 0, 1, 1, 0, 1], s > 0 ? [0.5, 0.5, 0.5] : edge);
    }
    // Frame along the edges.
    for (const [y0, y1] of [[0, 0.14], [h - 0.12, h]]) {
      const [p, q] = s > 0 ? [-w / 2, w / 2] : [w / 2, -w / 2];
      b.quad(at(p, y0, (d / 2 + 0.01) * s), at(q, y0, (d / 2 + 0.01) * s), at(q, y1, (d / 2 + 0.01) * s), at(p, y1, (d / 2 + 0.01) * s), way(0, 0, s), [0, 0, 2, 0, 2, 0.05, 0, 0.05], rim);
    }
    for (const x of [-w / 2 + 0.08, w / 2 - 0.08]) {
      b.quad(at(x - 0.08 * s, 0, (d / 2 + 0.01) * s), at(x + 0.08 * s, 0, (d / 2 + 0.01) * s), at(x + 0.08 * s, h, (d / 2 + 0.01) * s), at(x - 0.08 * s, h, (d / 2 + 0.01) * s), way(0, 0, s), [0, 0, 0.05, 0, 0.05, 1, 0, 1], rim);
    }
  }
  b.quad(at(-w / 2, h, d / 2), at(w / 2, h, d / 2), at(w / 2, h, -d / 2), at(-w / 2, h, -d / 2), [0, 1, 0], [0, 0, 2, 0, 2, 0.8, 0, 0.8], tint.map((v) => v * 0.85));
}

// Round stone fountain with two bowls.
export function fountain(f, out) {
  const n = 28;
  const turn = (profile, tint) => {
    for (let k = 0; k + 1 < profile.length; k++) {
      const [[r0, y0], [r1, y1]] = [profile[k], profile[k + 1]];
      const len = Math.hypot(r1 - r0, y1 - y0) || 1;
      const [nr, ny] = [(y1 - y0) / len, -(r1 - r0) / len];
      for (let i = 0; i < n; i++) {
        const [a, c] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
        const m = (a + c) / 2;
        const p = (r, y, g) => [f.x + Math.sin(g) * r, BASE + y, f.z + Math.cos(g) * r];
        const s = 1.6;
        out.concrete.quad(p(r0, y0, a), p(r0, y0, c), p(r1, y1, c), p(r1, y1, a), [Math.sin(m) * nr, ny, Math.cos(m) * nr],
          [(a * r0) / s, y0 / s, (c * r0) / s, y0 / s, (c * r1) / s, (y1 + r0 - r1) / s, (a * r1) / s, (y1 + r0 - r1) / s], tint, y0 < 0.05 ? [0.55, 0.55, 1, 1] : undefined);
      }
    }
  };
  const water = (r, y) => {
    const points = Array.from({ length: n }, (_, i) => [f.x + Math.sin((i / n) * Math.PI * 2) * r, f.z + Math.cos((i / n) * Math.PI * 2) * r]).reverse();
    out.pool.fan(f.x, f.z, points, BASE + y, 2.2, [1, 1, 1]);
  };
  const { r } = f;
  turn([[r, 0], [r, 0.62], [r + 0.12, 0.66], [r + 0.12, 0.78], [r - 0.42, 0.78], [r - 0.42, 0.3]], [0.86, 0.83, 0.77]);
  water(r - 0.42, 0.55);
  turn([[0.55, 0.3], [0.4, 1.1], [0.35, 1.7], [r * 0.42, 2.0], [r * 0.45, 2.12], [r * 0.4, 2.14], [r * 0.36, 2.02]], [0.86, 0.83, 0.77]);
  water(r * 0.37, 2.08);
  turn([[0.3, 2.0], [0.22, 2.7], [r * 0.2, 2.95], [r * 0.22, 3.05], [r * 0.18, 3.06], [0.12, 3.0], [0.1, 3.4], [0, 3.55]], [0.86, 0.83, 0.77]);
}
