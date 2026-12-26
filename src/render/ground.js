import * as THREE from 'three';
import { config } from '../config.js';
import { MeshBuilder, random } from './mesh.js';

const WHITE = [0.74, 0.73, 0.69];
const YELLOW = [0.78, 0.47, 0.05];
const CURB = 0.3;
const { curb } = config.world;

// Outline of a block with round corners, moved inwards by inset.
function outline(block, inset) {
  const r = Math.max(0.05, block.corner - inset);
  const hw = block.w / 2 - inset;
  const hd = block.d / 2 - inset;
  const steps = block.corner > 1 ? 8 : 1;
  const points = [];
  for (const [sx, sz, start] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) {
    for (let i = 0; i <= steps; i++) {
      const a = (start + i / steps) * (Math.PI / 2);
      points.push([block.x + sx * (hw - r) + Math.cos(a) * r, block.z + sz * (hd - r) + Math.sin(a) * r]);
    }
  }
  return points;
}

export function createGround(city, materials) {
  const group = new THREE.Group();
  const add = (builder, material, { receive = true, order = 0 } = {}) => {
    const mesh = new THREE.Mesh(builder.build(), material);
    mesh.receiveShadow = receive;
    mesh.renderOrder = order;
    mesh.castShadow = material === materials.wood;
    group.add(mesh);
  };

  const road = new MeshBuilder();
  const g0 = city.ground;
  road.floor(g0.x0 - 1, g0.z0 - 1, g0.x1 + 1, g0.z1 + 1, 0, 2.7);
  add(road, materials.asphalt);

  const walk = new MeshBuilder();
  const curbs = new MeshBuilder();
  for (const block of city.blocks) {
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
    // Sidewalk surface: a fan around the center.
    const at = walk.p.length / 3;
    const push = (x, z) => { walk.p.push(x, curb, z); walk.n.push(0, 1, 0); walk.t.push(x / 3, -z / 3); walk.c.push(0.66, 0.645, 0.61); };
    push(block.x, block.z);
    inner.forEach(([x, z]) => push(x, z));
    for (let i = 0; i < inner.length; i++) walk.i.push(at, at + 1 + ((i + 1) % inner.length), at + 1 + i);
  }
  add(walk, materials.sidewalk);
  add(curbs, materials.concrete);

  const grass = new MeshBuilder();
  const paths = new MeshBuilder();
  const parking = new MeshBuilder();
  for (const g of city.areas) {
    const [x0, z0, x1, z1] = [g.x - g.w / 2, g.z - g.d / 2, g.x + g.w / 2, g.z + g.d / 2];
    if (g.style === 'grass') grass.floor(x0, z0, x1, z1, curb + 0.02, 3.4, [0.5, 0.68, 0.36]);
    else if (g.style === 'path') paths.floor(x0, z0, x1, z1, curb + 0.032, 3, [0.72, 0.69, 0.62]);
    else parking.floor(x0, z0, x1, z1, curb + 0.02, 2.7, [0.86, 0.86, 0.87]);
  }
  add(grass, materials.grass);
  add(paths, materials.sidewalk);
  add(parking, materials.asphalt);
  addWater(city, materials, add);
  addRamps(city, materials, add);

  add(roadWear(city), materials.decal, { order: 1 });
  add(roadPaint(city), materials.paint, { order: 2 });
  return group;
}

// Places where two roads meet, with the directions that have a road.
export function junctions(roads) {
  const list = [];
  for (const h of roads.filter((r) => r.from[1] === r.to[1])) {
    for (const v of roads.filter((r) => r.from[0] === r.to[0])) {
      const [x, z] = [v.from[0], h.from[1]];
      if (x < h.from[0] || x > h.to[0] || z < v.from[1] || z > v.to[1]) continue;
      list.push({ x, z, e: x < h.to[0], w: x > h.from[0], s: z < v.to[1], n: z > v.from[1] });
    }
  }
  return list;
}

// Lane lines, crossings and stop lines.
function roadPaint(city) {
  const b = new MeshBuilder();
  const S = 3.1;
  const y = 0.012;
  const cross = junctions(city.roads);
  for (const road of city.roads) {
    const vertical = road.from[0] === road.to[0];
    const c = vertical ? road.from[0] : road.from[1];
    const cuts = cross.filter((j) => (vertical ? j.x : j.z) === c).map((j) => (vertical ? j.z : j.x)).sort((p, q) => p - q);
    const strip = (side, from, to, width, color) => {
      if (vertical) b.floor(c + side - width / 2, from, c + side + width / 2, to, y, S, color);
      else b.floor(from, c + side - width / 2, to, c + side + width / 2, y, S, color);
    };
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [from, to] = [cuts[i] + 11.6, cuts[i + 1] - 11.6];
      strip(-0.16, from, to, 0.12, YELLOW);
      strip(0.16, from, to, 0.12, YELLOW);
      strip(-road.width / 2 + 0.55, from, to, 0.11, WHITE);
      strip(road.width / 2 - 0.55, from, to, 0.11, WHITE);
    }
  }
  for (const j of cross) {
    if (j.e + j.w + j.s + j.n < 3) continue;            // no crossing at the city's corners
    for (const [open, dx, dz] of [[j.e, 1, 0], [j.w, -1, 0], [j.s, 0, 1], [j.n, 0, -1]]) {
      if (!open) continue;
      const [x, z] = [j.x + dx * 9.2, j.z + dz * 9.2];
      for (let i = -5; i <= 5; i++) {
        const o = i * 1.02;
        if (dz) b.floor(x + o - 0.26, z - 1.5, x + o + 0.26, z + 1.5, y, S, WHITE);
        else b.floor(x - 1.5, z + o - 0.26, x + 1.5, z + o + 0.26, y, S, WHITE);
      }
      // Stop line in the lane that drives towards the crossing.
      if (dx) b.floor(j.x + dx * 11.52 - 0.22, j.z + (dx > 0 ? -5.45 : 0.3), j.x + dx * 11.52 + 0.22, j.z + (dx > 0 ? -0.3 : 5.45), y, S, WHITE);
      else b.floor(j.x + (dz > 0 ? 0.3 : -5.45), j.z + dz * 11.52 - 0.22, j.x + (dz > 0 ? 5.45 : -0.3), j.z + dz * 11.52 + 0.22, y, S, WHITE);
    }
  }
  // Parking bays along the two long sides.
  for (const p of city.areas) {
    if (p.style !== 'parking') continue;
    for (let z = p.z - p.d / 2 + 1.5; z < p.z + p.d / 2; z += 2.75) {
      b.floor(p.x - p.w / 2 + 0.2, z - 0.05, p.x - p.w / 2 + 5, z + 0.05, curb + 0.034, S, WHITE);
      b.floor(p.x + p.w / 2 - 5, z - 0.05, p.x + p.w / 2 - 0.2, z + 0.05, curb + 0.034, S, WHITE);
    }
    for (const x of [p.x - p.w * 0.16, p.x + p.w * 0.16]) {
      for (let z = p.z - p.d * 0.3; z < p.z + p.d * 0.3; z += 2.75) b.floor(x - 4.8, z - 0.05, x + 4.8, z + 0.05, curb + 0.034, S, WHITE);
      b.floor(x - 0.05, p.z - p.d * 0.3, x + 0.05, p.z + p.d * 0.3, curb + 0.034, S, WHITE);
    }
  }
  return b;
}

function addWater(city, materials, add) {
  const rim = new MeshBuilder();
  const water = new MeshBuilder();
  const tint = [0.8, 0.77, 0.7];
  for (const p of city.pools) {
    for (const [dx, dz, w, d] of [[0, 1, p.w + 0.8, 0.4], [0, -1, p.w + 0.8, 0.4], [1, 0, 0.4, p.d], [-1, 0, 0.4, p.d]]) {
      rim.box(p.x + dx * (p.w / 2 + 0.2), curb, p.z + dz * (p.d / 2 + 0.2), w, 0.42, d, 0, 1.4, tint, 0.65);
    }
    water.floor(p.x - p.w / 2, p.z - p.d / 2, p.x + p.w / 2, p.z + p.d / 2, curb + 0.3, 2.2);
  }
  add(rim, materials.concrete);
  add(water, materials.pool);
}

// Wooden jumps: planks on top, dark boards on the sides.
function addRamps(city, materials, add) {
  const b = new MeshBuilder();
  for (const r of city.ramps) {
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
  add(b, materials.wood);
}

// Repair patches, dark tyre tracks, dirt along the curbs and soft shade where walls meet the ground.
function roadWear(city) {
  const b = new MeshBuilder({ alpha: true });
  const rnd = random(11);
  const soft = (x0, z0, x1, z1, y, tint, alpha) => b.floor(x0, z0, x1, z1, y, 2.5, tint, [1, 1, 1, 1], alpha);
  for (const road of city.roads) {
    const vertical = road.from[0] === road.to[0];
    const at = vertical ? 1 : 0;
    const c = vertical ? road.from[0] : road.from[1];
    const [start, end] = [road.from[at], road.to[at]];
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
    for (const lane of [-1, 1]) {
      band(lane * 2.1, 0.45, 0.32, 0.004);
      band(lane * 3.8, 0.45, 0.32, 0.004);
      band(lane * 6, 0.9, 0.55, 0.005);
    }
    for (let i = 0; i < 9; i++) {
      const v = start + rnd() * (end - start);
      const side = c + (rnd() - 0.5) * 9;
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
  for (const h of city.buildings) {
    const [x0, x1, z0, z1] = [h.x - h.w / 2, h.x + h.w / 2, h.z - h.d / 2, h.z + h.d / 2];
    const r = 1.1;
    const k = [0.1, 0.1, 0.1];
    soft(x0, z1, x1, z1 + r, y, k, [0, 0, dark, dark]);
    soft(x0, z0 - r, x1, z0, y, k, [dark, dark, 0, 0]);
    soft(x1, z0, x1 + r, z1, y, k, [dark, 0, 0, dark]);
    soft(x0 - r, z0, x0, z1, y, k, [0, dark, dark, 0]);
  }
  return b;
}
