import * as THREE from 'three';
import { config } from '../config.js';
import { writeGarage } from './garageHouse.js';
import { lightweight, packNormals, random } from './mesh.js';
import { writeLandmarks } from './landmarks.js';
import { writeRails } from './ring.js';
import { sidesOf } from './sides.js';
import { church, container, fountain, gableRoof, glassTower, hall } from './special.js';

const FLOOR = 3;
const BASE = config.world.curb;
const FRAME_DARK = [0.05, 0.052, 0.055];
const FRAME_WHITE = [0.72, 0.71, 0.68];
const TRIM = [0.8, 0.775, 0.73];

// Plaster houses are modeled from real wall openings: reveals, frames, sills, balconies and roofs.
// garage: the roller door with its bay, when it is on this house.
function plasterHouse(b, index, out, extras, garage) {
  const rnd = random(index * 977 + 5);
  const height = b.floors * FLOOR;
  // A roof to drive on has no wall around it and nothing on it, see data/secrets.js.
  const parapet = b.roof === 'flat' && !b.deck;
  const sides = sidesOf(b);
  const uvShift = rnd() * 7;
  // wall: 'bricks' for red brick, otherwise plaster.
  const skin = b.wall === 'bricks' ? out.bricks : out.plaster;
  const s = b.wall === 'bricks' ? 1.5 : 3.2;
  for (const [name, side] of Object.entries(sides)) {
    const at = (u, y, depth = 0) => [side.x + side.tx * u + side.nx * depth, BASE + y, side.z + side.tz * u + side.nz * depth];
    const n = [side.nx, 0, side.nz];
    const wall = (u0, y0, u1, y1, shade, depth = 0) => {
      if (u1 - u0 < 0.005 || y1 - y0 < 0.005) return;
      skin.quad(at(u0, y0, depth), at(u1, y0, depth), at(u1, y1, depth), at(u0, y1, depth), n,
        [uvShift + u0 / s, y0 / s, uvShift + u1 / s, y0 / s, uvShift + u1 / s, y1 / s, uvShift + u0 / s, y1 / s], b.tint, shade);
    };
    // Box on the wall: from u0 to u1, y0 to y1, standing out by depth.
    const ledge = (builder, u0, y0, u1, y1, d0, d1, tint, under = 0.5) => {
      const q = (p1, p2, p3, p4, normal, w, h, shade) => builder.quad(p1, p2, p3, p4, normal, [0, 0, w / 2, 0, w / 2, h / 2, 0, h / 2], tint, shade);
      const w = u1 - u0;
      q(at(u0, y0, d1), at(u1, y0, d1), at(u1, y1, d1), at(u0, y1, d1), n, w, y1 - y0);
      q(at(u0, y1, d1), at(u1, y1, d1), at(u1, y1, d0), at(u0, y1, d0), [0, 1, 0], w, d1 - d0);
      q(at(u0, y0, d0), at(u1, y0, d0), at(u1, y0, d1), at(u0, y0, d1), [0, -1, 0], w, d1 - d0, [under, under, under, under]);
      q(at(u1, y0, d1), at(u1, y0, d0), at(u1, y1, d0), at(u1, y1, d1), [side.tx, 0, side.tz], d1 - d0, y1 - y0);
      q(at(u0, y0, d0), at(u0, y0, d1), at(u0, y1, d1), at(u0, y1, d0), [-side.tx, 0, -side.tz], d1 - d0, y1 - y0);
    };
    // Window or door opening set into the wall.
    const opening = (u0, y0, u1, y1, bars, frame, shop) => {
      const depth = shop ? -0.3 : -0.2;
      const q = (p1, p2, p3, p4, normal, shade) => skin.quad(p1, p2, p3, p4, normal, [0, 0, 0.1, 0, 0.1, 0.6, 0, 0.6], b.tint, shade);
      q(at(u0, y0, 0), at(u0, y0, depth), at(u0, y1, depth), at(u0, y1, 0), [side.tx, 0, side.tz], [0.85, 0.5, 0.42, 0.75]);
      q(at(u1, y0, depth), at(u1, y0, 0), at(u1, y1, 0), at(u1, y1, depth), [-side.tx, 0, -side.tz], [0.5, 0.85, 0.75, 0.42]);
      q(at(u0, y1, depth), at(u1, y1, depth), at(u1, y1, 0), at(u0, y1, 0), [0, -1, 0], [0.35, 0.35, 0.6, 0.6]);
      q(at(u0, y0, 0), at(u1, y0, 0), at(u1, y0, depth), at(u0, y0, depth), [0, 1, 0], [0.95, 0.95, 0.6, 0.6]);
      // The room behind the glass: usually dark, sometimes a pale curtain.
      const curtain = !shop && rnd() < 0.4;
      const dark = [0.2, 0.225, 0.24];
      const base = curtain ? [0.5, 0.48, 0.43] : dark;
      const split = curtain ? u0 + (u1 - u0) * (0.3 + rnd() * 0.7) : u1;
      const pane = (a, c, tint) => {
        if (c - a > 0.02) out.glass.quad(at(a, y0, depth), at(c, y0, depth), at(c, y1, depth), at(a, y1, depth), n, [0, 0, 1, 0, 1, 1, 0, 1], tint, [1, 1, 0.55, 0.55]);
      };
      pane(u0, split, base);
      pane(split, u1, dark);
      const f = 0.055;
      // Only the front of a bar: its sides are 5 cm deep and cost four times as much.
      const bar = (a, ya, c, yc) => out.frame.quad(at(a, ya, depth + 0.04), at(c, ya, depth + 0.04), at(c, yc, depth + 0.04), at(a, yc, depth + 0.04), n, [0, 0, 1, 0, 1, 1, 0, 1], frame);
      bar(u0, y0, u0 + f, y1); bar(u1 - f, y0, u1, y1); bar(u0, y1 - f, u1, y1); bar(u0, y0, u1, y0 + f);
      for (let i = 1; i < bars; i++) { const m = u0 + ((u1 - u0) * i) / bars; bar(m - f / 2, y0, m + f / 2, y1); }
      if (shop) bar(u0, y1 - 0.62, u1, y1 - 0.56);
    };

    if (b.detail && !b.detail.includes(name)) {
      wall(0, 0, side.len, height + (parapet ? 0.75 : 0), [0.6, 0.6, 1, 1]);
      continue;
    }
    const bays = Math.max(2, Math.round(side.len / 3.5));
    const bay = side.len / bays;
    const hasShops = b.shops?.includes(name);
    const hasBalconies = b.balconies?.includes(name);
    const frame = index % 3 === 1 ? FRAME_WHITE : FRAME_DARK;
    // The garage takes the middle of the ground floor. Shops stay beside it.
    const door = garageOn(side, garage);
    if (door) {
      const half = door.width / 2;
      for (const [from, to] of [[0, door.u - half], [door.u + half, side.len]]) {
        const count = Math.max(1, Math.round((to - from) / 3.2));
        const bay = (to - from) / count;
        for (let i = 0; i < count; i++) {
          const u = from + i * bay;
          const [a, c] = [u + 0.35, u + bay - 0.35];
          wall(u, 0, u + bay, 0.35, [0.52, 0.52, 0.8, 0.8]);
          wall(u, 0.35, a, 2.65, [0.8, 0.8, 1, 1]);
          wall(c, 0.35, u + bay, 2.65, [0.8, 0.8, 1, 1]);
          wall(u, 2.65, u + bay, FLOOR, [1, 1, 1, 1]);
          opening(a, 0.35, c, 2.65, 2, frame, true);
          if (b.awning) awning(a - 0.1, c + 0.1, 2.72);
        }
      }
      wall(door.u - half, door.height, door.u + half, FLOOR, [1, 1, 1, 1]);
      writeGarage({ at, side, door, skin, s, tint: b.tint, out, ledge });
    }
    for (let f = door ? 1 : 0; f < b.floors; f++) {
      const y = f * FLOOR;
      const balconyAbove = hasBalconies && f + 1 < b.floors;
      const topShade = f === b.floors - 1 ? 0.68 : balconyAbove ? 0.62 : 1;
      const lowShade = f === 0 ? 0.52 : 1;
      for (let i = 0; i < bays; i++) {
        const u = i * bay;
        const mid = u + bay / 2;
        const shop = hasShops && f === 0;
        const door = hasBalconies && f > 0;
        const entrance = f === 0 && !shop && (name === 's' || name === 'n' || name === 'w') && i === Math.floor(bays / 2);
        const half = shop ? bay / 2 - 0.35 : door ? 1.05 : entrance ? 0.62 : 0.72;
        const y0 = y + (shop ? 0.35 : door || entrance ? 0.04 : 0.95);
        const y1 = y + (shop ? 2.65 : door ? 2.25 : entrance ? 2.14 : 2.3);
        const [a, c] = [mid - half, mid + half];
        const sill = f === 0 ? 0.8 : 1;
        wall(u, y, u + bay, y0, [lowShade, lowShade, sill, sill]);
        wall(u, y0, a, y1, [sill, sill, 1, 1]);
        wall(c, y0, u + bay, y1, [sill, sill, 1, 1]);
        wall(u, y1, u + bay, y + FLOOR, [1, 1, topShade, topShade]);
        opening(a, y0, c, y1, shop ? 3 : door ? 3 : entrance ? 1 : 2, frame, shop);
        if (!shop && !door && !entrance) ledge(out.concrete, a - 0.08, y0 - 0.07, c + 0.08, y0, 0, 0.09, TRIM);
        if (shop && b.awning) awning(a - 0.1, c + 0.1, y + 2.72);
      }
      if (hasBalconies && f > 0) {
        for (let i = 0; i < bays; i++) {
          if (bays > 4 && i % 3 === 2) continue;
          const [a, c] = [i * bay + 0.25, (i + 1) * bay - 0.25];
          const depth = 1.25;
          ledge(out.concrete, a, y - 0.16, c, y, 0, depth, TRIM, 0.42);
          if (b.solidRail) {
            ledge(out.plaster, a, y, c, y + 0.62, depth - 0.1, depth, b.tint, 0.8);
            railing(a, c, y + 0.62, depth, 0.42);
          } else railing(a, c, y, depth, 1.02);
        }
      }
      // A thin band between the floors.
      if (f > 0 && !hasBalconies) ledge(out.concrete, 0, y - 0.05, side.len, y + 0.05, 0, 0.045, TRIM);
    }
    function railing(a, c, y, depth, h) {
      const rail = [0.06, 0.062, 0.065];
      ledge(out.frame, a, y + h - 0.045, c, y + h, depth - 0.07, depth - 0.02, rail);
      ledge(out.frame, a, y + 0.06, c, y + 0.09, depth - 0.06, depth - 0.03, rail);
      const count = Math.round((c - a) / 0.14);
      for (let k = 0; k <= count; k++) {
        const u = a + ((c - a) * k) / count;
        const p = 0.009;
        out.frame.quad(at(u - p, y + 0.06, depth - 0.04), at(u + p, y + 0.06, depth - 0.04), at(u + p, y + h, depth - 0.04), at(u - p, y + h, depth - 0.04), n, [0, 0, 1, 0, 1, 1, 0, 1], rail);
      }
      for (const u of [a, c - 0.04]) ledge(out.frame, u, y + h - 0.045, u + 0.04, y + h, 0, depth - 0.05, rail);
    }
    function awning(a, c, y) {
      const stripes = Math.max(6, Math.round((c - a) / 0.28));
      const [reach, drop] = [1.35, 0.62];
      const up = Math.hypot(reach, drop);
      const normal = [(side.nx * drop) / up, reach / up, (side.nz * drop) / up];
      for (let k = 0; k < stripes; k++) {
        const u0 = a + ((c - a) * k) / stripes;
        const u1 = a + ((c - a) * (k + 1)) / stripes;
        const tint = k % 2 ? [0.95, 0.92, 0.85] : b.awning;
        const uv = [0, 0, 0.1, 0, 0.1, 0.5, 0, 0.5];
        out.plaster.quad(at(u0, y - drop, reach), at(u1, y - drop, reach), at(u1, y, 0.02), at(u0, y, 0.02), normal, uv, tint);
        out.plaster.quad(at(u0, y, 0.01), at(u1, y, 0.01), at(u1, y - drop, reach - 0.01), at(u0, y - drop, reach - 0.01), normal.map((v) => -v), uv, tint, [0.4, 0.4, 0.6, 0.6]);
        out.plaster.quad(at(u0, y - drop - 0.2, reach), at(u1, y - drop - 0.2, reach), at(u1, y - drop, reach), at(u0, y - drop, reach), n, uv, tint, [0.9, 0.9, 1, 1]);
      }
    }
    // Air conditioners between the windows, as on real houses.
    if (!hasBalconies && b.floors > 1 && !(hasShops && b.floors < 2)) {
      for (let i = 1; i < bays; i++) {
        if (rnd() < 0.45) {
          const p = at(i * bay, FLOOR * (1 + Math.floor(rnd() * (b.floors - 1))) + 0.5, 0.24);
          extras.push({ x: p[0], y: p[1], z: p[2], angle: Math.atan2(side.nx, side.nz) });
        }
      }
    }
    if (parapet) {
      wall(0, height, side.len, height + 0.75, [0.95, 0.95, 1, 1]);
      ledge(out.concrete, -0.05, height + 0.75, side.len + 0.05, height + 0.85, -0.3, 0.06, TRIM);
    } else if (b.deck) ledge(out.concrete, -0.05, height - 0.12, side.len + 0.05, height + 0.02, -0.02, 0.08, TRIM);
  }
  const top = BASE + height;
  if (b.roof === 'flat') {
    out.concrete.floor(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2, top + 0.02, 4, [0.55, 0.53, 0.5]);
    if (!b.deck) {
      out.plaster.box(b.x + b.w * 0.18, top, b.z - b.d * 0.15, 4.2, 2.6, 3.4, 0, 3, b.tint, 0.6);
      for (let k = 0; k < 3; k++) extras.push({ x: b.x - b.w * 0.28 + k * 1.4, y: top + 0.32, z: b.z + b.d * 0.1, angle: 0 });
    }
  } else if (b.roof === 'gable') gableRoof(b, top, out, { rise: 0.45, walls: b.wall === 'bricks' ? 'bricks' : 'plaster', alongX: b.ridge ? b.ridge === 'x' : b.w >= b.d });
  else tiledRoof(b, top, out);
}

// Where the garage door is on this side of a house, or nothing. u: its middle, along the side
function garageOn(side, garage) {
  if (!garage) return null;
  const [dx, dz] = [garage.x - side.x, garage.z - side.z];
  const u = dx * side.tx + dz * side.tz;
  return Math.abs(dx * side.nx + dz * side.nz) < 0.1 && u > 0 && u < side.len ? { ...garage, u } : null;
}

// Hip roof with an overhang.
function tiledRoof(b, y, out) {
  const o = 0.65;
  const [hw, hd] = [b.w / 2 + o, b.d / 2 + o];
  const rise = Math.min(hw, hd) * 0.42;
  const ridge = Math.abs(hw - hd);
  const alongX = hw >= hd;
  const r1 = alongX ? [b.x - ridge, y + rise, b.z] : [b.x, y + rise, b.z - ridge];
  const r2 = alongX ? [b.x + ridge, y + rise, b.z] : [b.x, y + rise, b.z + ridge];
  const c = [[-hw, hd], [hw, hd], [hw, -hd], [-hw, -hd]].map(([x, z]) => [b.x + x, y, b.z + z]);
  const run = Math.min(hw, hd);
  const slope = Math.hypot(run, rise);
  const face = (p, q, t2, t1, normal) => {
    const len = Math.hypot(q[0] - p[0], q[2] - p[2]);
    const topLen = Math.hypot(t2[0] - t1[0], t2[2] - t1[2]);
    const s = 2.6;
    const inset = (len - topLen) / 2;
    out.tiles.quad(p, q, t2, t1, normal, [0, 0, len / s, 0, (len - inset) / s, slope / s, inset / s, slope / s]);
  };
  const k = run / slope;
  const m = rise / slope;
  face(c[0], c[1], alongX ? r2 : r2, alongX ? r1 : r2, [0, k, m]);
  face(c[1], c[2], alongX ? r2 : r1, alongX ? r2 : r2, [m, k, 0]);
  face(c[2], c[3], alongX ? r1 : r1, alongX ? r2 : r1, [0, k, -m]);
  face(c[3], c[0], alongX ? r1 : r2, alongX ? r1 : r1, [-m, k, 0]);
  const dark = [0.42, 0.42, 0.42, 0.42];
  out.concrete.quad(c[3], c[2], c[1], c[0], [0, -1, 0], [0, 0, 4, 0, 4, 4, 0, 4], TRIM, dark);
  for (let i = 0; i < 4; i++) {
    const [p, q] = [c[i], c[(i + 1) % 4]];
    const n = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]][i];
    out.frame.quad([p[0], y - 0.12, p[2]], [q[0], y - 0.12, q[2]], [q[0], y + 0.02, q[2]], [p[0], y + 0.02, p[2]], n, [0, 0, 1, 0, 1, 1, 0, 1], FRAME_WHITE);
  }
}

// The apartment facade, cut into parts with plain numbers: { name: [{ material, position, normal, uv, index }] }
export function readFacade(model) {
  const parts = {};
  for (const node of model.children) {
    const list = parts[node.name] = [];
    node.traverse((child) => {
      if (!child.isMesh) return;
      const { material } = child;
      if (material.transparent) {
        Object.assign(material, { transparent: false, depthWrite: true, roughness: 0.06, metalness: 0.92, roughnessMap: null, metalnessMap: null, map: null });
        material.color.setRGB(0.2, 0.225, 0.24);
      }
      list.push({ material, ...plainNumbers(child) });
    });
  }
  return parts;
}

// The model files store small whole numbers. Copying parts needs normal ones.
function plainNumbers(child) {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const from = child.geometry.attributes[name];
    const array = new Float32Array(from.count * from.itemSize);
    for (let i = 0; i < from.count; i++) {
      for (let k = 0; k < from.itemSize; k++) array[i * from.itemSize + k] = from.getComponent(i, k);
    }
    g.setAttribute(name, new THREE.BufferAttribute(array, from.itemSize));
  }
  g.applyMatrix4(child.matrixWorld);
  return { position: g.attributes.position.array, normal: g.attributes.normal.array, uv: g.attributes.uv.array, index: child.geometry.index.array };
}

// Many copies of facade parts in one mesh.
class PartBuilder {
  constructor() { this.copies = []; this.points = 0; this.corners = 0; }

  put(part, side, u, y) {
    this.copies.push({ part, sin: side.nx, cos: side.nz, x: side.x + side.tx * u, y: BASE + y, z: side.z + side.tz * u });
    this.points += part.position.length / 3;
    this.corners += part.index.length;
  }

  * build() {
    const position = new Float32Array(this.points * 3);
    const normal = new Float32Array(this.points * 3);
    const uv = new Float32Array(this.points * 2);
    const index = this.points > 65535 ? new Uint32Array(this.corners) : new Uint16Array(this.corners);
    let at = 0;
    let corner = 0;
    let work = 0;
    for (const { part: p, sin, cos, x, y, z } of this.copies) {
      const count = p.position.length / 3;
      for (let i = 0; i < count; i++) {
        const [k, t] = [i * 3, (at + i) * 3];
        position[t] = cos * p.position[k] + sin * p.position[k + 2] + x;
        position[t + 1] = p.position[k + 1] + y;
        position[t + 2] = cos * p.position[k + 2] - sin * p.position[k] + z;
        normal[t] = cos * p.normal[k] + sin * p.normal[k + 2];
        normal[t + 1] = p.normal[k + 1];
        normal[t + 2] = cos * p.normal[k + 2] - sin * p.normal[k];
      }
      uv.set(p.uv, at * 2);
      for (let i = 0; i < p.index.length; i++) index[corner++] = p.index[i] + at;
      at += count;
      work += count;
      if (work > 6000) { work = 0; yield; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('normal', yield* packNormals(normal));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    return lightweight(g);
  }
}

// Brick house from the modular apartment facade. Its windows have many small parts. They are kept
// per side, because the sides that look away from the camera are not drawn.
function brickHouse(b, facade, out, bricks) {
  const windows = { x: b.x, z: b.z, reach: Math.hypot(b.w, b.d) / 2, sides: [], far: new PartBuilder(), material: null };
  for (const side of Object.values(sidesOf(b))) {
    const near = new PartBuilder();
    windows.sides.push({ x: side.x, z: side.z, nx: side.nx, nz: side.nz, near });
    const put = (name, u, y) => {
      const simple = facade[`${name}_far`]?.find((p) => p.material.name.endsWith('_objects'));
      for (const part of facade[name]) {
        if (simple && part.material === simple.material) {
          windows.material = part.material;
          near.put(part, side, u, y);
          windows.far.put(simple, side, u, y);
          continue;
        }
        if (!bricks.walls.has(part.material)) bricks.walls.set(part.material, new PartBuilder());
        bricks.walls.get(part.material).put(part, side, u, y);
      }
    };
    const bays = Math.round(side.len / 3);
    for (let i = 0; i < bays; i++) {
      const door = i === Math.floor(bays / 2);
      const u = i * 3;
      put(door ? 'door_large' : i % 2 ? 'window_large' : 'window_small', u, 0);
      put(door ? 'dado_door_large' : 'dado', u, 0);
      for (let f = 1; f < b.floors; f++) {
        const last = f === b.floors - 1;
        put(last ? 'top_double' : i % 2 ? 'window_double' : 'window_small', u, f * 3);
        if (f === 1 || last) put('cornice', u, f * 3 - 0.1);
      }
      put('crown', u, b.floors * 3 - 0.15);
    }
  }
  bricks.windows.push(windows);
  const top = BASE + b.floors * 3;
  out.concrete.floor(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2, top + 0.1, 4, [0.5, 0.49, 0.47]);
}

// The tunnel of the secret is made of containers. Inside: a dark ceiling under them and lamps in the middle.
function writeTunnel({ x0, x1, z0, z1, ceil, z }, out) {
  const y = ceil - 0.02;
  out.plaster.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, -1, 0], [0, 0, (x1 - x0) / 3, 0, (x1 - x0) / 3, (z1 - z0) / 3, 0, (z1 - z0) / 3], [0.16, 0.16, 0.17]);
  for (let x = x0 + 3; x < x1; x += 6) {
    out.concrete.box(x, y - 0.09, z, 1.5, 0.09, 0.42, 0, 1.5, [0.2, 0.2, 0.21]);
    const [a, b] = [z - 0.16, z + 0.16];
    out.glow.quad([x - 0.66, y - 0.095, a], [x + 0.66, y - 0.095, a], [x + 0.66, y - 0.095, b], [x - 0.66, y - 0.095, b], [0, -1, 0], [0, 0, 1, 0, 1, 1, 0, 1], [3.2, 2.6, 1.7]);
  }
}

// Writes the houses and walls of one piece of the city into the builders of its materials.
// bricks: { walls: Map of PartBuilders, windows: [] }. aircons: places for the air conditioners.
// Frames and railings are kept per quarter, because they are only drawn close to the camera.
// height: of the ground outside the city, for guard rails
// garage: {x, z, width, depth, height}, the door and the bay behind it
export function* writeBuildings(piece, facade, out, bricks, aircons, height, garage) {
  for (const b of piece.buildings) {
    const frame = out.frames[(b.x > piece.x ? 1 : 0) + (b.z > piece.z ? 2 : 0)];
    if (b.style === 'brick') brickHouse(b, facade, out, bricks);
    else if (b.style === 'glass') glassTower(b, { ...out, frame });
    else if (b.style === 'hall') hall(b, { ...out, frame });
    else if (b.style === 'church') church(b, { ...out, frame });
    else plasterHouse(b, b.look, { ...out, frame }, aircons, garage);
    yield;
  }
  for (const c of piece.containers) {
    container(c, { ...out, frame: out.frames[(c.x > piece.x ? 1 : 0) + (c.z > piece.z ? 2 : 0)] });
    yield;
  }
  for (const f of piece.fountains) fountain(f, out);
  writeRails(piece, height, out.frames[0]);
  if (piece.tunnel) writeTunnel(piece.tunnel, out);
  if (piece.landmarks.length) writeLandmarks(piece, { ...out, frame: out.frames[1] });
  for (const w of piece.walls) {
    const [dx, dz] = [w.to[0] - w.from[0], w.to[1] - w.from[1]];
    const len = Math.hypot(dx, dz) + 0.22;
    const angle = -Math.atan2(dz, dx);
    const [x, z] = [(w.from[0] + w.to[0]) / 2, (w.from[1] + w.to[1]) / 2];
    if (w.pier) {
      // Stone pier that goes down into the water.
      out.concrete.box(x, -2.6, z, len + 0.8, 2.6 + BASE + w.height, 1.6, angle, 2.4, [0.62, 0.6, 0.55], 0.5);
      out.concrete.box(x, BASE + w.height, z, len + 1, 0.16, 1.8, angle, 2, TRIM);
      continue;
    }
    out.plaster.box(x, BASE, z, len, w.height, w.sea ? 0.3 : 0.22, angle, 3, w.sea ? [0.95, 0.93, 0.88] : [0.92, 0.88, 0.8], w.sea ? 0.6 : 0.55);
    out.concrete.box(x, BASE + w.height, z, len + 0.08, w.sea ? 0.1 : 0.07, w.sea ? 0.5 : 0.32, angle, 2, TRIM);
  }
}
