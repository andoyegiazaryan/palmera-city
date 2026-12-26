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
    group.add(mesh);
  };

  const road = new MeshBuilder();
  road.floor(-62.5, -106, 106, 106, 0, 2.7);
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
  for (const g of city.grass) {
    grass.floor(g.x - g.w / 2, g.z - g.d / 2, g.x + g.w / 2, g.z + g.d / 2, curb + 0.03, 3.4, [0.5, 0.68, 0.36]);
  }
  add(grass, materials.grass);

  add(roadWear(city), materials.decal, { order: 1 });
  add(roadPaint(city), materials.paint, { order: 2 });
  return group;
}

// Lane lines, crossings and stop lines, painted along each road.
function roadPaint(city) {
  const b = new MeshBuilder();
  const S = 3.1;
  const y = 0.012;
  const strip = (road, side, from, to, width, color) => {
    const vertical = road.from[0] === road.to[0];
    const c = vertical ? road.from[0] : road.from[1];
    if (vertical) b.floor(c + side - width / 2, from, c + side + width / 2, to, y, S, color);
    else b.floor(from, c + side - width / 2, to, c + side + width / 2, y, S, color);
  };
  for (const road of city.roads) {
    const vertical = road.from[0] === road.to[0];
    const at = vertical ? 1 : 0;
    const [start, end] = [road.from[at], road.to[at]];
    // Openings where another road crosses.
    const cuts = city.roads.filter((o) => o !== road && (o.from[0] === o.to[0]) !== vertical)
      .map((o) => (vertical ? o.from[1] : o.from[0]))
      .filter((c) => c > start - 5 && c < end + 5);
    const crossesHere = (v) => cuts.some((c) => Math.abs(v - c) < 11.6) && !(road.from[0] === -56 && vertical && Math.abs(v) >= 6.4);
    let from = null;
    for (let v = start; v <= end + 0.01; v += 0.2) {
      const open = v < end && !crossesHere(v);
      if (open && from === null) from = v;
      if (!open && from !== null) {
        strip(road, -0.16, from, v, 0.12, YELLOW);
        strip(road, 0.16, from, v, 0.12, YELLOW);
        strip(road, -road.width / 2 + 0.55, from, v, 0.11, WHITE);
        strip(road, road.width / 2 - 0.55, from, v, 0.11, WHITE);
        from = null;
      }
    }
  }
  for (const c of city.crossings) {
    for (let i = -5; i <= 5; i++) {
      const o = i * 1.02;
      if (c.angle) b.floor(c.x + o - 0.26, c.z - 1.5, c.x + o + 0.26, c.z + 1.5, y, S, WHITE);
      else b.floor(c.x - 1.5, c.z + o - 0.26, c.x + 1.5, c.z + o + 0.26, y, S, WHITE);
    }
  }
  // Stop lines, on the side that drives towards the crossing.
  b.floor(11.3, -5.45, 11.75, -0.3, y, S, WHITE);
  b.floor(-11.75, 0.3, -11.3, 5.45, y, S, WHITE);
  b.floor(-5.45, -11.75, -0.3, -11.3, y, S, WHITE);
  b.floor(0.3, 11.3, 5.45, 11.75, y, S, WHITE);
  return b;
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
  const y = curb + 0.008;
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
