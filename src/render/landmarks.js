// The landmarks: tallest tower, stadium, bridge and pier. Every one has two versions. The fine one is built
// from the photo materials and only shown close by. The simple one belongs to the far city, is always there,
// and lies a little inside the fine one. It is seen through less haze, so the player finds his way.
import { config } from '../config.js';
import { BRIDGE, PIER, STADIUM, TOWER, bridgeHeight, stadiumLine, towerPlan, wallsOf } from '../data/landmarks.js';
import { random } from './mesh.js';

const BASE = config.world.curb;
const FLOOR = 3;
const STONE = [0.8, 0.775, 0.73];
const PALE = [0.95, 0.94, 0.9];
const METAL = [0.42, 0.43, 0.44];
const DARK = [0.06, 0.065, 0.07];
const SEATS = [[0.13, 0.3, 0.5], [0.13, 0.3, 0.5], [0.9, 0.89, 0.85]];

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// Draws the same shapes in the fine or in the simple version. put(part, a, b, c, d, normal, sizes, tint, shade)
function createPen(put) {
  const pen = {
    // Corners counter-clockwise from outside.
    face(part, a, b, c, d, tint, shade) {
      const [u, v] = [minus(b, a), minus(d, a)];
      put(part, a, b, c, d, unit(cross(u, Math.hypot(...v) > 1e-6 ? v : minus(c, a))), [Math.hypot(...u), Math.hypot(...v)], tint, shade);
    },
    // Beam with four sides from one place to another. wide, high: its size. flat: no ends
    beam(part, from, to, wide, high, tint, ends = false) {
      const way = unit(minus(to, from));
      const right = unit(cross(way, Math.abs(way[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]));
      const up = cross(right, way);
      const at = (p, s, t) => p.map((v, k) => v + (right[k] * s * wide + up[k] * t * high) / 2);
      for (const [s0, t0, s1, t1] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) pen.face(part, at(from, s0, t0), at(from, s1, t1), at(to, s1, t1), at(to, s0, t0), tint);
      if (ends) {
        pen.face(part, at(from, -1, -1), at(from, 1, -1), at(from, 1, 1), at(from, -1, 1), tint);
        pen.face(part, at(to, 1, -1), at(to, -1, -1), at(to, -1, 1), at(to, 1, 1), tint);
      }
    },
    // Round or tapered post.
    post(part, x, z, r0, r1, y0, y1, tint, sides = 8) {
      const at = (i, r, y) => { const a = -(i / sides) * Math.PI * 2; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; };
      for (let i = 0; i < sides; i++) pen.face(part, at(i, r0, y0), at(i + 1, r0, y0), at(i + 1, r1, y1), at(i, r1, y1), tint);
    },
    // Flat shape. points: [x, z] pairs, counter-clockwise seen from above. up: false looks down
    sheet(part, points, y, tint, up = true) {
      const p = (up ? points : points.toReversed()).map(([x, z]) => [x, y, z]);
      for (let i = 1; i + 1 < p.length; i += 2) pen.face(part, p[0], p[i], p[i + 1], p[Math.min(i + 2, p.length - 1)], tint);
    },
  };
  return pen;
}

const SCALE = { concrete: 3, plaster: 3.2, wood: 1.6, glass: 1, frame: 1, pavers: 2.4 };
const LOOK = { concrete: 0.45, plaster: 0.6, wood: 0.13, glass: 1, frame: 1, pavers: 0.16 };       // average brightness of the photos
const EVEN = [1, 1, 1, 1];

export function writeLandmarks(piece, out) {
  const pen = createPen((part, a, b, c, d, n, [w, h], tint, shade = EVEN) => {
    const s = SCALE[part];
    out[part].quad(a, b, c, d, n, [0, 0, w / s, 0, w / s, h / s, 0, h / s], tint, shade);
  });
  for (const l of piece.landmarks) draw[l.kind](l, pen, 0, out);
}

// face: writes one quad of the far city. Every kind gets 8 more, which means: seen through less haze.
export const CLEAR = 8;
export function writeFarLandmarks(piece, face) {
  const pen = createPen((part, a, b, c, d, n, size, tint, shade = EVEN) => {
    const k = LOOK[part] * ((shade[0] + shade[2]) / 2);
    face(a, b, c, d, n, tint.map((v) => v * k), CLEAR);
  });
  pen.windows = (a, b, c, d, n, color, kind, u, v0, v1) => face(a, b, c, d, n, color, CLEAR + kind, 0, v0, u, v1);
  for (const l of piece.landmarks) draw[l.kind](l, pen, 0.35, null);
}

const draw = {
  // in: how far inside the simple version lies, 0 for the fine one
  tower(l, pen, inside, out) {
    const rnd = random(4711);
    const walls = (half) => wallsOf(towerPlan(half - inside).map(([x, z]) => [l.x + x, l.z + z]));
    const lobby = BASE + TOWER.tiers[0].from * FLOOR;
    for (const { half, from, to } of TOWER.tiers) {
      const [y0, y1] = [BASE + from * FLOOR, BASE + to * FLOOR - inside];
      for (const w of walls(half)) {
        const at = (u, y, o = 0) => [w.x + w.tx * u + w.nx * o, y, w.z + w.tz * u + w.nz * o];
        const n = [w.nx, 0, w.nz];
        const bays = Math.max(1, Math.round(w.len / 3));
        if (!out) { pen.windows(at(0, y0), at(w.len, y0), at(w.len, y1), at(0, y1), n, [0.1, 0.14, 0.16], 5, bays, 0, to - from); continue; }
        const bay = w.len / bays;
        for (let f = from; f < to; f++) {
          const y = BASE + f * FLOOR;
          pen.face('glass', at(0, y), at(w.len, y), at(w.len, y + 0.7), at(0, y + 0.7), [0.1, 0.14, 0.16]);
          for (let i = 0; i < bays; i++) {
            const k = rnd() < 0.12 ? 1.45 : 0.92 + rnd() * 0.16;
            pen.face('glass', at(i * bay, y + 0.7), at((i + 1) * bay, y + 0.7), at((i + 1) * bay, y + FLOOR), at(i * bay, y + FLOOR), [0.155 * k, 0.225 * k, 0.262 * k]);
          }
        }
        // Tall thin fins from the bottom to the top.
        for (let i = 0; i <= bays; i++) {
          const u = Math.min(w.len - 0.08, Math.max(0.08, i * bay));
          pen.face('frame', at(u - 0.08, y0, 0.42), at(u + 0.08, y0, 0.42), at(u + 0.08, y1, 0.42), at(u - 0.08, y1, 0.42), [0.62, 0.63, 0.63]);
          pen.face('frame', at(u + 0.08, y0, 0.42), at(u + 0.08, y0), at(u + 0.08, y1), at(u + 0.08, y1, 0.42), [0.5, 0.51, 0.52]);
          pen.face('frame', at(u - 0.08, y0), at(u - 0.08, y0, 0.42), at(u - 0.08, y1, 0.42), at(u - 0.08, y1), [0.5, 0.51, 0.52]);
          pen.face('concrete', at(u - 0.05, y0, 0.03), at(u + 0.05, y0, 0.03), at(u + 0.05, y1, 0.03), at(u - 0.05, y1, 0.03), PALE);
        }
      }
      // Edge of the roof on every step.
      const plan = (h) => towerPlan(h).map(([x, z]) => [l.x + x, l.z + z]);
      pen.sheet('concrete', plan(half + (out ? 0.5 : -inside)), y1 + (out ? 1.1 : 0.7), STONE);
      if (out) for (const w of wallsOf(plan(half + 0.5))) pen.face('concrete', [w.x, y1 - 0.2, w.z], [w.x + w.tx * w.len, y1 - 0.2, w.z + w.tz * w.len], [w.x + w.tx * w.len, y1 + 1.1, w.z + w.tz * w.len], [w.x, y1 + 1.1, w.z], STONE);
    }
    // High entrance hall behind columns.
    const first = TOWER.tiers[0].half;
    for (const w of walls(first - 2)) {
      const at = (u, y) => [w.x + w.tx * u, y, w.z + w.tz * u];
      pen.face('glass', at(0, BASE), at(w.len, BASE), at(w.len, lobby), at(0, lobby), [0.16, 0.19, 0.2], [1, 1, 0.55, 0.55]);
      const bars = out ? Math.round(w.len / 2) : 0;
      for (let i = 0; i <= bars && out; i++) pen.beam('frame', at((i / bars) * w.len, BASE), at((i / bars) * w.len, lobby), 0.12, 0.16, METAL);
      if (out) pen.beam('frame', at(0, BASE + 4.4), at(w.len, BASE + 4.4), 0.2, 0.3, METAL);
    }
    for (const w of walls(first - 0.6)) {
      const count = Math.max(1, Math.round(w.len / 7));
      for (let i = 0; i < count; i++) pen.post('concrete', w.x + (w.tx * w.len * i) / count, w.z + (w.tz * w.len * i) / count, 0.62 - inside, 0.62 - inside, BASE, lobby, PALE, out ? 12 : 4);
    }
    pen.sheet('concrete', towerPlan(first).map(([x, z]) => [l.x + x, l.z + z]), lobby, STONE, false);
    // Crown of blades around a core, and the mast.
    const last = TOWER.tiers.at(-1);
    const roof = BASE + last.to * FLOOR;
    pen.post('plaster', l.x, l.z, 7.2 - inside, 6.4 - inside, roof, roof + TOWER.crown * 0.7, PALE, 8);
    pen.sheet('concrete', Array.from({ length: 8 }, (_, i) => [l.x + Math.cos(-(i / 8) * Math.PI * 2) * (6.4 - inside), l.z + Math.sin(-(i / 8) * Math.PI * 2) * (6.4 - inside)]), roof + TOWER.crown * 0.7, STONE);
    for (const w of walls(last.half - 0.5)) {
      const count = Math.max(1, Math.round(w.len / (out ? 2.4 : 4.8)));
      for (let i = 0; i < count; i++) {
        const u = ((i + 0.5) / count) * w.len;
        const [x, z] = [w.x + w.tx * u, w.z + w.tz * u];
        const high = roof + TOWER.crown * (w.len > 8 ? 1 : 0.82);
        pen.beam('plaster', [x, roof, z], [x - w.nx * 1.6, high, z - w.nz * 1.6], 0.45, 0.45, PALE, true);
      }
    }
    for (const [y, r] of [[0.45, 0.72], [0.8, 1.28]]) {
      const ring = towerPlan(last.half - 0.5 - r).map(([x, z]) => [l.x + x, roof + TOWER.crown * y, l.z + z]);
      ring.forEach((p, i) => pen.beam('plaster', p, ring[(i + 1) % ring.length], 0.4, 0.5, PALE));
    }
    const foot = roof + TOWER.crown * 0.7;
    pen.post('frame', l.x, l.z, 1.1 - inside, 0.65 - inside * 0.6, foot, foot + TOWER.mast * 0.5, [0.7, 0.71, 0.72], out ? 8 : 4);
    pen.post('frame', l.x, l.z, 0.45, 0.12, foot + TOWER.mast * 0.5, foot + TOWER.mast, [0.62, 0.12, 0.08], out ? 8 : 4);
  },

  stadium(l, pen, inside, out) {
    const { depth, rows, wall: high, gate, gateHeight, half, masts } = STADIUM;
    const line = stadiumLine();
    const spot = (p, o, y) => [l.x + p.x + p.nx * o, y, l.z + p.z + p.nz * o];
    const [first, back] = [1, depth - 3.6];
    const step = (back - first) / rows;
    const rise = 0.6;
    const seat = (k) => BASE + 1.15 + k * rise - inside;
    const [edge, eaves] = [4.6, high + 1.4];                     // the roof: from its front edge to above the outer wall
    const roofAt = (o) => eaves + ((depth + 0.8 - o) / (depth + 0.8 - edge)) * 2.4;
    line.forEach((p, i) => {
      const q = line[(i + 1) % line.length];
      // Rings of quads. A face that looks to the pitch needs its corners in the other order.
      const outer = (part, o, y0, y1, tint, shade) => pen.face(part, spot(p, o, y0), spot(q, o, y0), spot(q, o, y1), spot(p, o, y1), tint, shade);
      const inner = (part, o, y0, y1, tint, shade) => pen.face(part, spot(q, o, y0), spot(p, o, y0), spot(p, o, y1), spot(q, o, y1), tint, shade);
      const top = (part, o0, y0, o1, y1, tint, shade) => pen.face(part, spot(p, o1, y1), spot(q, o1, y1), spot(q, o0, y0), spot(p, o0, y0), tint, shade);
      const under = (part, o0, y0, o1, y1, tint, shade) => pen.face(part, spot(p, o0, y0), spot(q, o0, y0), spot(q, o1, y1), spot(p, o1, y1), tint, shade);
      const tint = SEATS[Math.floor(i / 3) % 3];
      const open = p.gate ? Math.ceil((gateHeight + 0.5 - 1.15) / rise) : 0;           // over a gate the stands begin higher
      if (!p.gate) { inner('plaster', inside, BASE, seat(0) + 0.35, PALE); top('concrete', inside, seat(0) + 0.35, inside + 0.3, seat(0) + 0.35, STONE); }
      else inner('plaster', first + open * step, BASE + gateHeight, seat(open) + 0.5, PALE);
      if (out) {
        for (let k = open; k < rows; k++) {
          const o = first + k * step;
          inner('concrete', o, seat(k) - rise, seat(k), STONE, [0.55, 0.55, 0.8, 0.8]);
          top('concrete', o, seat(k), o + step, seat(k), STONE);
          // The backs of the seats
          inner('plaster', o + step * 0.55, seat(k), seat(k) + 0.42, tint, [0.6, 0.6, 1, 1]);
          top('plaster', o + step * 0.2, seat(k) + 0.2, o + step * 0.55, seat(k) + 0.2, tint);
        }
      } else top('plaster', first + open * step, seat(open), back, seat(rows - 1), tint.map((v, c) => v * 0.7 + STONE[c] * 0.2));
      top('concrete', back, seat(rows - 1), depth - 0.6, seat(rows - 1), STONE);
      inner('plaster', depth - 0.9 + inside, seat(rows - 1), high, PALE, [0.6, 0.6, 0.8, 0.8]);
      // Outside: two floors of dark openings between columns.
      const o = depth - inside;
      const low = p.gate ? BASE + gateHeight : BASE;
      if (out) {
        const between = (t, y) => { const [a, b] = [spot(p, o - 0.4, y), spot(q, o - 0.4, y)]; return a.map((v, k) => v + (b[k] - v) * t); };
        if (!p.gate) {
          // Glass doors below, open galleries with railings above.
          outer('concrete', o, BASE, BASE + 0.3, STONE, [0.5, 0.5, 0.8, 0.8]);
          outer('glass', o - 0.5, BASE + 0.3, BASE + 4.6, [0.17, 0.22, 0.24], [0.8, 0.8, 0.5, 0.5]);
          for (const t of [0.25, 0.5, 0.75]) pen.beam('frame', between(t, BASE + 0.3), between(t, BASE + 4.6), 0.12, 0.12, PALE);
          pen.beam('frame', between(0, BASE + 3), between(1, BASE + 3), 0.14, 0.14, PALE);
        }
        for (const y of [6.4, 6.75, 7.1]) pen.beam('frame', between(0, BASE + y), between(1, BASE + y), 0.06, 0.06, PALE);
        outer('concrete', o, BASE + (p.gate ? gateHeight : 4.6), BASE + 6, STONE);
        under('concrete', o - 0.5, BASE + 4.6, o, BASE + 4.6, STONE, [0.4, 0.4, 0.4, 0.4]);
        outer('frame', o - 0.7, BASE + 6, BASE + 9.8, DARK, [1, 1, 0.5, 0.5]);
        outer('plaster', o, BASE + 9.8, high, PALE);
        outer('plaster', o + 0.05, BASE + 10.6, BASE + 11.6, SEATS[0]);
        pen.beam('concrete', spot(p, o - 0.1, BASE), spot(p, o - 0.1, high), 0.7, 0.9, PALE);
        pen.beam('frame', spot(p, depth - 0.7, high - 0.4), spot(p, edge + 0.6, roofAt(edge + 0.6) - 0.75), 0.28, 0.5, PALE);
        pen.beam('frame', spot(p, depth - 1, high - 2.4), spot(p, depth - 6, roofAt(depth - 6) - 0.8), 0.22, 0.22, PALE);
      } else {
        if (!p.gate) pen.windows(spot(p, o, low), spot(q, o, low), spot(q, o, BASE + 5), spot(p, o, BASE + 5), [p.nx, 0, p.nz], STONE.map((v) => v * 0.45), 3, 2, 0, 1);
        outer('concrete', o, BASE + 5, BASE + 6, STONE);
        outer('frame', o, BASE + 6, BASE + 9.8, DARK);
        outer('plaster', o, BASE + 9.8, high, PALE);
      }
      const thick = out ? 0.5 : 0.1;
      const y = (v) => roofAt(v) - (out ? 0 : 0.2);
      top('plaster', edge + inside, y(edge), depth + 0.8 - inside, y(depth + 0.8), PALE);
      under('plaster', edge + inside, y(edge) - thick, depth + 0.8 - inside, y(depth + 0.8) - thick, PALE, [0.62, 0.62, 0.5, 0.5]);
      if (out) { inner('plaster', edge, y(edge) - thick, y(edge), PALE); outer('plaster', depth + 0.8, y(depth + 0.8) - thick, y(depth + 0.8), PALE); }
      // The tunnel to the pitch.
      if (p.gate) {
        const from = first + open * step;
        under('concrete', 0.2, BASE + gateHeight, depth - inside, BASE + gateHeight, STONE, [0.45, 0.45, 0.45, 0.45]);
        top('concrete', 0.2, BASE + gateHeight + 0.3, from, BASE + gateHeight + 0.3, STONE);
        inner('concrete', 0.2, BASE + gateHeight, BASE + gateHeight + 0.3, STONE);
      }
    });
    for (const sx of [1, -1]) {
      for (const sz of [1, -1]) {
        const z = l.z + sz * (gate + inside);
        const [a, b] = [l.x + sx * (half[0] + inside), l.x + sx * (half[0] + depth - inside)];
        const [p, q] = sx * sz > 0 ? [b, a] : [a, b];
        pen.face('concrete', [p, BASE, z], [q, BASE, z], [q, BASE + gateHeight, z], [p, BASE + gateHeight, z], STONE, [0.5, 0.5, 0.7, 0.7]);
      }
    }
    // Goals
    for (const s of out ? [-1, 1] : []) {
      const at = (deep, y, z) => [l.x + s * (45 + deep), BASE + y, l.z + z];
      for (const z of [-3.66, 3.66]) {
        pen.beam('frame', at(0, 0, z), at(0, 2.44, z), 0.12, 0.12, [0.95, 0.95, 0.95]);
        pen.beam('frame', at(0, 2.44, z), at(1, 2.44, z), 0.05, 0.05, METAL);
        pen.beam('frame', at(1, 2.44, z), at(2, 0, z), 0.05, 0.05, METAL);
      }
      pen.beam('frame', at(0, 2.44, -3.72), at(0, 2.44, 3.72), 0.12, 0.12, [0.95, 0.95, 0.95]);
    }
    // Four masts with lights that look to the pitch.
    for (const [x, z] of masts) {
      const top = BASE + 35;
      const [mx, mz] = [l.x + x, l.z + z];
      pen.post('frame', mx, mz, 0.75 - inside * 0.6, 0.4 - inside * 0.4, BASE, top, [0.66, 0.67, 0.68], out ? 10 : 4);
      const way = unit([-x, 0, -z]);
      const side = [-way[2], 0, way[0]];
      const at = (s, y, o) => [mx + side[0] * s + way[0] * o, top + y, mz + side[2] * s + way[2] * o];
      const lamp = (s0, y0, s1, y1, o, tint) => pen.face('frame', at(s0, y0, o - y0 * 0.16), at(s1, y0, o - y0 * 0.16), at(s1, y1, o - y1 * 0.16), at(s0, y1, o - y1 * 0.16), tint);
      lamp(4 - inside, -1.5, -4 + inside, 4, 0.6, [0.3, 0.31, 0.32]);
      lamp(-4 + inside, -1.5, 4 - inside, 4, 0.5, [0.24, 0.25, 0.26]);
      if (out) for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) lamp(-2.75 + c * 1.3, -1.1 + r * 1.28, -3.75 + c * 1.3, -0.1 + r * 1.28, 0.66, [1, 0.98, 0.9]);
    }
  },

  bridge(l, pen, inside, out) {
    const { half, foot, side, pylon, high, cables } = BRIDGE;
    const step = out ? 6 : 12;
    const edge = 9.3 - inside;
    const at = (x, y, z) => [l.x + x, bridgeHeight(x) + y, l.z + z];
    const low = (x, z) => [l.x + x, -0.3, l.z + z];
    const cuts = [];
    for (let x = -foot + 6; x < foot - 6; x += step) cuts.push(x);
    cuts.push(foot - 6, -half, half);
    cuts.sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i++) {
      const [a, b] = [cuts[i - 1], cuts[i]];
      if (b - a < 0.1) continue;
      const free = Math.abs(a + b) / 2 < half;                       // over the water
      for (const s of [-1, 1]) {
        const [p, q] = s > 0 ? [a, b] : [b, a];
        // Outside: a steel beam over the water, a stone wall on land.
        if (free) pen.face('plaster', at(p, -1.5, edge * s), at(q, -1.5, edge * s), at(q, 0.3, edge * s), at(p, 0.3, edge * s), [0.62, 0.64, 0.66], [0.6, 0.6, 1, 1]);
        else pen.face('concrete', low(p, edge * s), low(q, edge * s), at(q, 0.3, edge * s), at(p, 0.3, edge * s), STONE, [0.55, 0.55, 1, 1]);
        if (!out) continue;
        pen.face('concrete', at(p, 0.3, edge * s), at(q, 0.3, edge * s), at(q, 0.3, 8.75 * s), at(p, 0.3, 8.75 * s), STONE);
        pen.face('concrete', at(q, 0.01, 8.75 * s), at(p, 0.01, 8.75 * s), at(p, 0.3, 8.75 * s), at(q, 0.3, 8.75 * s), STONE, [0.6, 0.6, 1, 1]);
        pen.face('concrete', at(p, 0.01, 8.75 * s), at(q, 0.01, 8.75 * s), at(q, 0.01, 7.95 * s), at(p, 0.01, 7.95 * s), STONE);
      }
      if (free) {
        pen.face('concrete', at(a, -1.5, -edge), at(b, -1.5, -edge), at(b, -1.5, edge), at(a, -1.5, edge), STONE, [0.3, 0.3, 0.3, 0.3]);
        if (out) pen.beam('frame', at(a, -1.7, -edge), at(a, -1.7, edge), 0.4, 0.5, [0.4, 0.41, 0.42]);
      }
    }
    for (const s of [-1, 1]) {
      const x = l.x + s * (half + inside);
      const top = bridgeHeight(half) - 1;
      const [p, q] = [l.z + s * side, l.z - s * side];
      pen.face('concrete', [x, -3, s > 0 ? q : p], [x, -3, s > 0 ? p : q], [x, top, s > 0 ? p : q], [x, top, s > 0 ? q : p], STONE, [0.45, 0.45, 0.6, 0.6]);
      // Two legs that lean to each other, with beams between them.
      const px = l.x + s * pylon;
      const leg = (y) => 11.6 - ((y + 3) / (high + 3)) * 4.6;
      const size = 2.3 - inside * 2;
      for (const z of [-1, 1]) {
        pen.beam('plaster', [px, 1, l.z + z * leg(1)], [px, high, l.z + z * leg(high)], size, size + 0.7, PALE, true);
        const w = 2.6 - inside;
        for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
          const c = (u, y) => [px + nx * w + nz * u * w, y, l.z + z * leg(1) + nz * w - nx * u * w];
          pen.face('concrete', c(-1, -3), c(1, -3), c(1, 1.1), c(-1, 1.1), STONE, [0.4, 0.4, 1, 1]);
        }
        pen.face('concrete', [px - w, 1.1, l.z + z * leg(1) + w], [px + w, 1.1, l.z + z * leg(1) + w], [px + w, 1.1, l.z + z * leg(1) - w], [px - w, 1.1, l.z + z * leg(1) - w], STONE);
      }
      for (const [y, thick] of [[14, 2], [high - 9, 1.6], [high - 1, 1.6]]) pen.beam('plaster', [px, y, l.z - leg(y)], [px, y, l.z + leg(y)], 1.7 - inside * 2, thick - inside, PALE);
      // The cables, from high up on the legs to both sides of the road.
      for (let k = 0; k < cables; k++) {
        const y = high - 2.5 - k * 1.7;
        for (const z of [-1, 1]) {
          for (const way of [-1, 1]) {
            const reach = way * s < 0 ? 6 + ((cables - 1 - k) * 28) / (cables - 1) : 7 + ((cables - 1 - k) * 46) / (cables - 1);
            const x = s * pylon + way * reach;
            pen.beam('frame', [px, y, l.z + z * leg(y)], [l.x + x, bridgeHeight(x) + 0.3, l.z + z * 9.05], out ? 0.17 : 0.13, out ? 0.17 : 0.13, [0.86, 0.86, 0.84]);
          }
        }
      }
    }
  },

  pier(l, pen, inside, out) {
    const { length, half, head, y } = PIER;
    const end = length + head.length;
    const top = y - inside * 0.3;
    // Planks across the way. The deck is made of strips, so the photo of the wood lies the right way.
    const deck = (x0, x1, w) => {
      const step = out ? 6 : 200;
      for (let x = x0; x < x1 - 0.1; x += step) {
        const to = Math.min(x1, x + step);
        pen.face('wood', [l.x - to, top, l.z + w], [l.x - x, top, l.z + w], [l.x - x, top, l.z - w], [l.x - to, top, l.z - w], out ? [1.1, 1, 0.86] : [1.5, 1.35, 1.1]);
      }
    };
    deck(-0.4, length, half - inside);
    deck(length, end - inside, head.half - inside);
    const outline = [[0, half], [-length, half], [-length, head.half], [-end, head.half], [-end, -head.half], [-length, -head.half], [-length, -half], [0, -half]];
    for (let i = 1; i < outline.length; i++) {
      const [[ax, az], [bx, bz]] = [outline[i - 1], outline[i]];
      const len = Math.hypot(bx - ax, bz - az);
      const spot = (t, h) => [l.x + ax + (bx - ax) * t, h, l.z + az + (bz - az) * t];
      // The edge under the deck, seen from the beach.
      pen.face('wood', spot(1, y - 0.7), spot(0, y - 0.7), spot(0, y - 0.02), spot(1, y - 0.02), [0.8, 0.7, 0.58]);
      if (!out) { pen.face('wood', spot(1, y + 0.9), spot(0, y + 0.9), spot(0, y + 1.1), spot(1, y + 1.1), [3, 2.9, 2.7]); pen.face('wood', spot(0, y + 0.9), spot(1, y + 0.9), spot(1, y + 1.1), spot(0, y + 1.1), [3, 2.9, 2.7]); }
      const count = Math.max(1, Math.round(len / 2.6));
      for (let k = 0; k <= count && out; k++) pen.beam('frame', spot(k / count, y), spot(k / count, y + 1.12), 0.1, 0.1, PALE);
      for (const h of out ? [0.35, 0.65, 0.92] : []) pen.beam('frame', spot(0, y + h), spot(1, y + h), 0.05, 0.05, PALE);
      if (out) pen.beam('wood', spot(0, y + 1.14), spot(1, y + 1.14), 0.2, 0.08, [1.2, 1.05, 0.85]);
    }
    // Pillars in the sand and in the water.
    const pillar = (x, z) => pen.post('wood', l.x - x, l.z + z, 0.38 - inside * 0.4, 0.38 - inside * 0.4, -5, y - 0.1, [0.6, 0.54, 0.46], out ? 8 : 4);
    for (let x = 8; x < length; x += 9) {
      for (const z of [-half + 0.8, 0, half - 0.8]) pillar(x, z);
      if (out) pen.beam('wood', [l.x - x, y - 0.75, l.z - half], [l.x - x, y - 0.75, l.z + half], 0.35, 0.4, [0.6, 0.54, 0.46]);
    }
    for (let x = length + 2; x <= end; x += 11) for (const z of [-1, -0.33, 0.33, 1]) pillar(x, z * (head.half - 0.8));
  },
};
