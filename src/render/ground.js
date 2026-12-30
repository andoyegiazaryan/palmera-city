import { config } from '../config.js';
import { shapeOutline } from '../data/shape.js';
import { MOUTH, diagonalsAt, reachOf } from '../data/streets.js';
import { random } from './mesh.js';
import { writeDiagonal, writeDiagonalWear, writeRing, writeRingWear } from './ring.js';

const WHITE = [0.74, 0.73, 0.69];
const YELLOW = [0.78, 0.47, 0.05];
const CURB = 0.3;
const { curb } = config.world;

// Outline of a block with round corners, moved inwards by inset.
function outline(block, inset) {
  if (block.shape) return shapeOutline(block.shape, inset);
  const hw = block.w / 2 - inset;
  const hd = block.d / 2 - inset;
  const points = [];
  for (const [sx, sz, start] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) {
    const corner = block.corner[start] ?? block.corner;
    const r = Math.max(0.05, corner - inset);
    const steps = corner > 1 ? 8 : 1;
    for (let i = 0; i <= steps; i++) {
      const a = (start + i / steps) * (Math.PI / 2);
      points.push([block.x + sx * (hw - r) + Math.cos(a) * r, block.z + sz * (hd - r) + Math.sin(a) * r]);
    }
  }
  return points;
}

// The flat parts of one piece of the city, which can be seen from far away.
export function* writeGround(piece, streets, out) {
  const g0 = piece.ground;
  if (g0) out.asphalt.floor(g0.x0, g0.z0, g0.x1, g0.z1, 0, 2.7);
  if (piece.track) writeRing(piece, out);

  const walk = out.sidewalk;
  for (const block of piece.blocks) {
    const [x, z] = block.shape?.middle ?? [block.x, block.z];
    walk.fan(x, z, outline(block, CURB), curb, 3, piece.walk);
  }

  let paved = false;
  for (const g of piece.areas) {
    // points: the shape, when a diagonal street cuts the area
    const [x0, z0, x1, z1] = [g.x - g.w / 2, g.z - g.d / 2, g.x + g.w / 2, g.z + g.d / 2];
    const lay = (builder, y, scale, tint) => (g.points ? builder.sheet(g.points, curb + y, scale, tint) : builder.floor(x0, z0, x1, z1, curb + y, scale, tint));
    if (g.style === 'grass') lay(out.grass, g.mown ? 0.032 : paved ? 0.028 : 0.02, 3.4, g.mown ? [0.64, 0.84, 0.44] : [0.5, 0.68, 0.36]);
    else if (g.style === 'pavers') { paved = true; lay(out.pavers, 0.024, 2.4, g.tint ?? [1, 0.97, 0.92]); }
    else if (g.style === 'path') lay(out.sidewalk, 0.032, 3, [0.72, 0.69, 0.62]);
    else lay(out.asphalt, 0.02, 2.7, [0.86, 0.86, 0.87]);
  }
  yield;
  if (piece.diagonal) writeDiagonal(piece, MOUTH, out.paint);
  writePaint(piece, streets, out.paint);
}

// Details of the ground that are only seen from close by.
export function* writeGroundDetails(piece, streets, out) {
  for (const block of piece.blocks) writeCurb(block, out.concrete);
  writePools(piece, out);
  writeRamps(piece, out.wood, out.concrete);
  yield;
  if (piece.track) writeRingWear(piece, out.decal);
  if (piece.diagonal) writeDiagonalWear(piece, out.decal);
  writeWear(piece, streets, out.decal);
}

function writeCurb(block, curbs) {
  const outer = outline(block, 0);
  const inner = outline(block, CURB);
  let along = 0;
  for (let i = 0; i < outer.length; i++) {
    const j = (i + 1) % outer.length;
    const [a, b, c, d] = [outer[i], outer[j], inner[j], inner[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-4) continue;
    const n = [(b[1] - a[1]) / len, 0, -(b[0] - a[0]) / len];
    const u0 = along / 1.6;
    const u1 = (along + len) / 1.6;
    const tint = [0.72, 0.7, 0.66];
    curbs.quad([b[0], 0, b[1]], [a[0], 0, a[1]], [a[0], curb, a[1]], [b[0], curb, b[1]], n, [u1, 0, u0, 0, u0, 0.1, u1, 0.1], tint, [0.45, 0.45, 0.9, 0.9]);
    curbs.quad([b[0], curb, b[1]], [a[0], curb, a[1]], [d[0], curb, d[1]], [c[0], curb, c[1]], [0, 1, 0], [u1, 0.1, u0, 0.1, u0, 0.3, u1, 0.3], tint);
    along += len;
  }
}

// Places where two roads meet, with the directions that have a road.
function junctions(streets, roads) {
  const list = [];
  for (const h of streets.filter((r) => r.from[1] === r.to[1])) {
    for (const v of streets.filter((r) => r.from[0] === r.to[0])) {
      const [x, z] = [v.from[0], h.from[1]];
      if (x < h.from[0] || x > h.to[0] || z < v.from[1] || z > v.to[1]) continue;
      list.push({ x, z, e: x < h.to[0], w: x > h.from[0], s: z < v.to[1], n: z > v.from[1], width: h.width, diagonals: diagonalsAt(roads, x, z) });
    }
  }
  return list;
}

// Cuts the roads at their junctions. Every part belongs to the first piece that it touches.
export function splitStreets(city) {
  const streets = new Map(city.pieces.map((p) => [p.id, { sections: [], junctions: [] }]));
  const ownerOf = (x, z) => streets.get(city.pieces.find(({ ground: g }) => g && x >= g.x0 && x <= g.x1 && z >= g.z0 && z <= g.z1).id);
  const roads = city.roads.filter((r) => r.kind === 'street');
  const cross = junctions(roads, city.roads);
  for (const j of cross) ownerOf(j.x, j.z).junctions.push(j);
  for (const road of roads) {
    const vertical = road.from[0] === road.to[0];
    const c = vertical ? road.from[0] : road.from[1];
    const along = vertical ? 'z' : 'x';
    const cuts = cross.filter((j) => (vertical ? j.x : j.z) === c).filter((j) => j[along] >= road.from[vertical ? 1 : 0] && j[along] <= road.to[vertical ? 1 : 0])
      .sort((p, q) => p[along] - q[along]);
    const reach = (j, way) => reachOf(j.diagonals, vertical ? 0 : way, vertical ? way : 0, road.width / 2);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [from, to] = [cuts[i][along], cuts[i + 1][along]];
      const mid = (from + to) / 2;
      // free: how far the crossings at both ends reach into this part
      ownerOf(vertical ? c : mid, vertical ? mid : c).sections.push({ vertical, c, from, to, width: road.width, free: [reach(cuts[i], 1), reach(cuts[i + 1], -1)] });
    }
  }
  return streets;
}

// Lane lines, crossings and stop lines. Two lanes in each direction, and parking places along the curb.
const LANE = 3.6;
const PARK = 7.3;
function writePaint(piece, streets, b) {
  const S = 3.1;
  const y = 0.012;
  for (const { vertical, c, from: start, to: end, width, free } of streets.sections) {
    const h = width / 2;
    const mark = (side, from, to, thick, color) => {
      if (vertical) b.floor(c + side - thick / 2, from, c + side + thick / 2, to, y, S, color);
      else b.floor(from, c + side - thick / 2, to, c + side + thick / 2, y, S, color);
    };
    const [from, to] = [start + free[0] + 5.6, end - free[1] - 5.6];
    mark(-0.16, from, to, 0.12, YELLOW);
    mark(0.16, from, to, 0.12, YELLOW);
    for (const s of [-1, 1]) {
      for (let v = from; v + 3 <= to; v += 7.5) mark(s * LANE, v, v + 3, 0.12, WHITE);
      mark(s * PARK, from + 4, to - 4, 0.11, WHITE);
      const places = Math.floor((to - from - 8) / 6.2);
      for (let i = 0; i <= places; i++) {
        const v = from + 4 + ((to - from - 8) * i) / places;
        const [p, q] = [s * PARK, s * (h - 0.3)].sort((m, n) => m - n);
        if (vertical) b.floor(c + p, v - 0.055, c + q, v + 0.055, y, S, WHITE);
        else b.floor(v - 0.055, c + p, v + 0.055, c + q, y, S, WHITE);
      }
    }
  }
  for (const j of streets.junctions) {
    if (j.e + j.w + j.s + j.n < 3) continue;            // no crossing at the city's corners
    const h = j.width / 2;
    for (const [open, dx, dz] of [[j.e, 1, 0], [j.w, -1, 0], [j.s, 0, 1], [j.n, 0, -1]]) {
      if (!open) continue;
      const reach = reachOf(j.diagonals, dx, dz, h);
      const [x, z] = [j.x + dx * (reach + 3.2), j.z + dz * (reach + 3.2)];
      const bars = Math.floor((h - 0.9) / 1.02);
      for (let i = -bars; i <= bars; i++) {
        const o = i * 1.02;
        if (dz) b.floor(x + o - 0.26, z - 1.5, x + o + 0.26, z + 1.5, y, S, WHITE);
        else b.floor(x - 1.5, z + o - 0.26, x + 1.5, z + o + 0.26, y, S, WHITE);
      }
      // Stop line in the lanes that drive towards the crossing.
      const [near, far, line] = [0.3, PARK, reach + 5.5];
      if (dx) b.floor(j.x + dx * line - 0.22, j.z + (dx > 0 ? -far : near), j.x + dx * line + 0.22, j.z + (dx > 0 ? -near : far), y, S, WHITE);
      else b.floor(j.x + (dz > 0 ? near : -far), j.z + dz * line - 0.22, j.x + (dz > 0 ? far : -near), j.z + dz * line + 0.22, y, S, WHITE);
    }
  }
  if (piece.landmarks.some((l) => l.kind === 'stadium')) writePitch(piece, b);
  // Parking bays along the two long sides.
  for (const p of piece.areas) {
    if (p.style !== 'parking' || p.plain) continue;
    for (let z = p.z - p.d / 2 + 1.5; z < p.z + p.d / 2; z += 2.75) {
      b.floor(p.x - p.w / 2 + 0.2, z - 0.05, p.x - p.w / 2 + 5, z + 0.05, curb + 0.034, S, WHITE);
      b.floor(p.x + p.w / 2 - 5, z - 0.05, p.x + p.w / 2 - 0.2, z + 0.05, curb + 0.034, S, WHITE);
    }
    for (const x of [p.x - p.w * 0.16, p.x + p.w * 0.16]) {
      for (let z = p.z - p.d * 0.3; z < p.z + p.d * 0.3; z += 2.75) b.floor(x - 4.8, z - 0.05, x + 4.8, z + 0.05, curb + 0.034, S, WHITE);
      b.floor(x - 0.05, p.z - p.d * 0.3, x + 0.05, p.z + p.d * 0.3, curb + 0.034, S, WHITE);
    }
  }
}

// White lines of the football pitch.
function writePitch({ x, z }, b) {
  const y = curb + 0.036;
  const line = (x0, z0, x1, z1) => b.floor(x + Math.min(x0, x1) - 0.07, z + Math.min(z0, z1) - 0.07, x + Math.max(x0, x1) + 0.07, z + Math.max(z0, z1) + 0.07, y, 3.1, WHITE);
  const frame = (x0, z0, x1, z1) => { line(x0, z0, x1, z0); line(x0, z1, x1, z1); line(x0, z0, x0, z1); line(x1, z0, x1, z1); };
  frame(-45, -21, 45, 21);
  line(0, -21, 0, 21);
  for (const s of [-1, 1]) { frame(s * 45, -12, s * 32, 12); frame(s * 45, -6, s * 40, 6); b.floor(x + s * 36 - 0.2, z - 0.2, x + s * 36 + 0.2, z + 0.2, y, 3.1, WHITE); }
  for (let i = 0; i < 28; i++) {
    const at = (k, r) => { const a = (-k / 28) * Math.PI * 2; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; };
    b.quad(at(i, 7.07), at(i + 1, 7.07), at(i + 1, 6.93), at(i, 6.93), [0, 1, 0], [0, 0, 0.5, 0, 0.5, 0.05, 0, 0.05], WHITE);
  }
}

function writePools(piece, out) {
  const tint = [0.8, 0.77, 0.7];
  for (const p of piece.pools) {
    for (const [dx, dz, w, d] of [[0, 1, p.w + 0.8, 0.4], [0, -1, p.w + 0.8, 0.4], [1, 0, 0.4, p.d], [-1, 0, 0.4, p.d]]) {
      out.concrete.box(p.x + dx * (p.w / 2 + 0.2), curb, p.z + dz * (p.d / 2 + 0.2), w, 0.42, d, 0, 1.4, tint, 0.65);
    }
    out.pool.floor(p.x - p.w / 2, p.z - p.d / 2, p.x + p.w / 2, p.z + p.d / 2, curb + 0.3, 2.2);
  }
}

// The long concrete ramp to the roof of the secret: a solid wedge with yellow lines along its edges and arrows at
// its foot that show the way up.
function writeDeckRamp(r, b) {
  const [cos, sin] = [Math.cos(r.angle), Math.sin(r.angle)];
  const [w, d, h] = [r.w / 2, r.d / 2, r.h];
  const base = curb + 0.02;
  const rise = (along) => h * (along / r.d + 0.5);
  const at = (across, along, lift = 0) => [r.x + cos * across + sin * along, base + rise(along) + lift, r.z - sin * across + cos * along];
  const len = Math.hypot(r.d, h);
  const up = [(-sin * h) / len, r.d / len, (-cos * h) / len];
  b.quad(at(-w, d), at(w, d), at(w, -d), at(-w, -d), up, [len / 3, 0, len / 3, r.w / 3, 0, r.w / 3, 0, 0], [0.92, 0.9, 0.86]);
  for (const s of [-1, 1]) {
    const n = [cos * s, 0, -sin * s];
    const low = (along) => { const p = at(w * s, along); p[1] = base; return p; };
    const p = [low(-d), low(d), at(w * s, d), at(w * s, -d)];
    const uv = [0, 0, r.d / 3, 0, r.d / 3, h / 3, 0, 0];
    if (s < 0) b.quad(p[0], p[1], p[2], p[3], n, uv, [0.72, 0.7, 0.66], [0.55, 0.55, 1, 1]);
    else b.quad(p[1], p[0], p[3], p[2], n, [uv[2], uv[3], 0, 0, 0, 0, uv[4], uv[5]], [0.72, 0.7, 0.66], [0.55, 0.55, 1, 1]);
    // A curb along the edge, and the yellow line beside it.
    const [a, c] = [w * s, (w - 0.22) * s];
    const strip = (x0, x1, lift, tint) => b.quad(at(Math.min(x0, x1), d, lift), at(Math.max(x0, x1), d, lift), at(Math.max(x0, x1), -d, lift), at(Math.min(x0, x1), -d, lift), up, [0, 0, 8, 0, 8, 0.1, 0, 0.1], tint);
    strip(a, c, 0.014, [0.6, 0.58, 0.55]);
    strip((w - 0.34) * s, (w - 0.56) * s, 0.012, [1.7, 1.05, 0.12]);
  }
  // Arrows up the ramp.
  for (let k = 0; k < 3; k++) {
    const along = -d + 1.6 + k * 1.8;
    for (const s of [-1, 1]) {
      const half = [at(0, along + 0.9, 0.016), at(1.3 * s, along, 0.016), at(1.3 * s, along + 0.34, 0.016), at(0, along + 1.24, 0.016)];
      // The halves mirror each other, so the corners of one go round the other way: else it faces down, unseen.
      if (s > 0) half.reverse();
      b.quad(...half, up, [0, 0, 1, 0, 1, 0.2, 0, 0.2], [1.7, 1.05, 0.12]);
    }
  }
}

// Wooden jumps: planks on top, dark boards on the sides.
function writeRamps(piece, b, concrete) {
  for (const r of piece.ramps) {
    if (r.deck) { writeDeckRamp(r, concrete); continue; }
    const [cos, sin] = [Math.cos(r.angle), Math.sin(r.angle)];
    const base = curb + 0.02;
    const at = (across, along, y) => [r.x + cos * across + sin * along, base + y, r.z - sin * across + cos * along];
    const [w, d, h] = [r.w / 2, r.d / 2, r.h];
    const len = Math.hypot(r.d, h);
    const up = [(-sin * h) / len, r.d / len, (-cos * h) / len];
    b.quad(at(-w, d, h), at(w, d, h), at(w, -d, 0), at(-w, -d, 0), up, [len / 1.6, 0, len / 1.6, r.w / 1.6, 0, r.w / 1.6, 0, 0], [1.15, 1.02, 0.86]);
    b.quad(at(-w, d, 0), at(w, d, 0), at(w, d, h), at(-w, d, h), [sin, 0, cos], [0, 0, r.w / 1.6, 0, r.w / 1.6, h / 1.6, 0, h / 1.6], [0.8, 0.7, 0.58], [0.45, 0.45, 1, 1]);
    for (const s of [-1, 1]) {
      const n = [cos * s, 0, -sin * s];
      const p = [at(w * s, -d, 0), at(w * s, d, 0), at(w * s, d, h), at(w * s, -d, 0)];
      const uv = [0, 0, r.d / 1.6, 0, r.d / 1.6, h / 1.6, 0, 0];
      if (s < 0) b.quad(p[0], p[1], p[2], p[3], n, uv, [0.8, 0.7, 0.58], [0.5, 0.45, 1, 1]);
      else b.quad(p[1], p[0], p[3], p[2], n, [uv[2], uv[3], 0, 0, 0, 0, uv[4], uv[5]], [0.8, 0.7, 0.58], [0.45, 0.5, 1, 1]);
    }
    // Yellow edge at the top, so the end of the jump is easy to see.
    b.quad(at(-w, d, h + 0.012), at(w, d, h + 0.012), at(w, d - 0.35, h * (1 - 0.35 / r.d) + 0.012), at(-w, d - 0.35, h * (1 - 0.35 / r.d) + 0.012), up, [0, 0, 1, 0, 1, 0.1, 0, 0.1], [1.7, 1.05, 0.12]);
  }
}

// Repair patches, dark tyre tracks, dirt along the curbs and soft shade where walls meet the ground.
function writeWear(piece, streets, b) {
  const rnd = random(11 + piece.look);
  const soft = (x0, z0, x1, z1, y, tint, alpha) => b.floor(x0, z0, x1, z1, y, 2.5, tint, [1, 1, 1, 1], alpha);
  for (const { vertical, c, from: start, to: end, width } of streets.sections) {
    const band = (side, half, dark, y) => {
      for (const s of [-1, 1]) {
        const p = c + side;
        const q = c + side + s * half;
        const alphaV = s > 0 ? [dark, 0, 0, dark] : [0, dark, dark, 0];
        const alphaH = s > 0 ? [0, 0, dark, dark] : [dark, dark, 0, 0];
        if (vertical) soft(Math.min(p, q), start, Math.max(p, q), end, y, [0.25, 0.25, 0.25], alphaV);
        else soft(start, Math.min(p, q), end, Math.max(p, q), y, [0.25, 0.25, 0.25], alphaH);
      }
    };
    for (const s of [-1, 1]) {
      for (const track of [1.1, 2.8, 4.6, 6.3]) band(s * track, 0.45, 0.3, 0.004);
      band((s * width) / 2, 0.9, 0.55, 0.005);
    }
    for (let i = 0; i < Math.round((end - start) / 26); i++) {
      const v = start + rnd() * (end - start);
      const side = c + (rnd() - 0.5) * (width - 4);
      const w = 0.6 + rnd() * 1.6;
      const l = 1.5 + rnd() * 5;
      const shade = 0.42 + rnd() * 0.5;
      const alpha = [0.8, 0.8, 0.8, 0.8];
      if (vertical) soft(side - w / 2, v, side + w / 2, v + l, 0.007, [shade, shade, shade], alpha);
      else soft(v, side - w / 2, v + l, side + w / 2, 0.007, [shade, shade, shade], alpha);
    }
  }
  const y = curb + 0.045;
  const dark = 0.62;
  for (const h of piece.buildings) {
    const [x0, x1, z0, z1] = [h.x - h.w / 2, h.x + h.w / 2, h.z - h.d / 2, h.z + h.d / 2];
    const r = 1.1;
    const k = [0.1, 0.1, 0.1];
    soft(x0, z1, x1, z1 + r, y, k, [0, 0, dark, dark]);
    soft(x0, z0 - r, x1, z0, y, k, [dark, dark, 0, 0]);
    soft(x1, z0, x1 + r, z1, y, k, [dark, 0, 0, dark]);
    soft(x0 - r, z0, x0, z1, y, k, [0, dark, dark, 0]);
  }
}
