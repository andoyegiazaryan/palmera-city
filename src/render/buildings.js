import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { config } from '../config.js';
import { MeshBuilder, random } from './mesh.js';

const FLOOR = 3;
const BASE = config.world.curb;
const FRAME_DARK = [0.05, 0.052, 0.055];
const FRAME_WHITE = [0.72, 0.71, 0.68];
const TRIM = [0.8, 0.775, 0.73];

// Sides of a house: start corner, direction along the wall, and normal.
function sidesOf(b) {
  const [x0, x1, z0, z1] = [b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2];
  return {
    s: { x: x0, z: z1, tx: 1, tz: 0, nx: 0, nz: 1, len: b.w },
    e: { x: x1, z: z1, tx: 0, tz: -1, nx: 1, nz: 0, len: b.d },
    n: { x: x1, z: z0, tx: -1, tz: 0, nx: 0, nz: -1, len: b.w },
    w: { x: x0, z: z0, tx: 0, tz: 1, nx: -1, nz: 0, len: b.d },
  };
}

// Plaster houses are modeled from real wall openings: reveals, frames, sills, balconies and roofs.
function plasterHouse(b, index, out, extras) {
  const rnd = random(index * 977 + 5);
  const height = b.floors * FLOOR;
  const sides = sidesOf(b);
  const uvShift = rnd() * 7;
  for (const [name, side] of Object.entries(sides)) {
    const at = (u, y, depth = 0) => [side.x + side.tx * u + side.nx * depth, BASE + y, side.z + side.tz * u + side.nz * depth];
    const n = [side.nx, 0, side.nz];
    const wall = (u0, y0, u1, y1, shade, depth = 0) => {
      if (u1 - u0 < 0.005 || y1 - y0 < 0.005) return;
      const s = 3.2;
      out.plaster.quad(at(u0, y0, depth), at(u1, y0, depth), at(u1, y1, depth), at(u0, y1, depth), n,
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
      const q = (p1, p2, p3, p4, normal, shade) => out.plaster.quad(p1, p2, p3, p4, normal, [0, 0, 0.1, 0, 0.1, 0.6, 0, 0.6], b.tint, shade);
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
      wall(0, 0, side.len, height + (b.roof === 'flat' ? 0.75 : 0), [0.6, 0.6, 1, 1]);
      continue;
    }
    const bays = Math.max(2, Math.round(side.len / 3.5));
    const bay = side.len / bays;
    const hasShops = b.shops?.includes(name);
    const hasBalconies = b.balconies?.includes(name);
    const frame = index % 3 === 1 ? FRAME_WHITE : FRAME_DARK;
    for (let f = 0; f < b.floors; f++) {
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
    if (b.roof === 'flat') {
      wall(0, height, side.len, height + 0.75, [0.95, 0.95, 1, 1]);
      ledge(out.concrete, -0.05, height + 0.75, side.len + 0.05, height + 0.85, -0.3, 0.06, TRIM);
    }
  }
  const top = BASE + height;
  if (b.roof === 'flat') {
    out.concrete.floor(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2, top + 0.02, 4, [0.55, 0.53, 0.5]);
    out.plaster.box(b.x + b.w * 0.18, top, b.z - b.d * 0.15, 4.2, 2.6, 3.4, 0, 3, b.tint, 0.6);
    for (let k = 0; k < 3; k++) extras.push({ x: b.x - b.w * 0.28 + k * 1.4, y: top + 0.32, z: b.z + b.d * 0.1, angle: 0 });
  } else tiledRoof(b, top, out);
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

// The model files store small whole numbers. Merging needs normal floats.
function plainGeometry(source) {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const from = source.attributes[name];
    const array = new Float32Array(from.count * from.itemSize);
    for (let i = 0; i < from.count; i++) {
      for (let k = 0; k < from.itemSize; k++) array[i * from.itemSize + k] = from.getComponent(i, k);
    }
    g.setAttribute(name, new THREE.BufferAttribute(array, from.itemSize));
  }
  g.setIndex(source.index.clone());
  return g;
}

// Brick house from the modular apartment facade.
function brickHouse(b, model, out, plain, simple) {
  // Windows and doors have a second, simple version for far away.
  const place = (name, side, u, y) => {
    put(name, side, u, y, out);
    if (model.getObjectByName(`${name}_far`)) put(`${name}_far`, side, u, y, simple);
  };
  const put = (name, side, u, y, target) => {
    const source = model.getObjectByName(name);
    const m = new THREE.Matrix4().makeRotationY(Math.atan2(side.nx, side.nz));
    m.setPosition(side.x + side.tx * u, BASE + y, side.z + side.tz * u);
    source.traverse((child) => {
      if (!child.isMesh) return;
      const g = plainGeometry(child.geometry).applyMatrix4(m.clone().multiply(child.matrixWorld));
      if (!target.has(child.material)) target.set(child.material, []);
      target.get(child.material).push(g);
    });
  };
  for (const side of Object.values(sidesOf(b))) {
    const bays = Math.round(side.len / 3);
    for (let i = 0; i < bays; i++) {
      const door = i === Math.floor(bays / 2);
      const u = i * 3;
      place(door ? 'door_large' : i % 2 ? 'window_large' : 'window_small', side, u, 0);
      place(door ? 'dado_door_large' : 'dado', side, u, 0);
      for (let f = 1; f < b.floors; f++) {
        const last = f === b.floors - 1;
        place(last ? 'top_double' : i % 2 ? 'window_double' : 'window_small', side, u, f * 3);
        if (f === 1 || last) place('cornice', side, u, f * 3 - 0.1);
      }
      place('crown', side, u, b.floors * 3 - 0.15);
    }
  }
  const top = BASE + b.floors * 3;
  plain.concrete.floor(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2, top + 0.1, 4, [0.5, 0.49, 0.47]);
}

export function createBuildings(city, assets, materials) {
  const group = new THREE.Group();
  const aircons = [];
  const fine = [];
  const add = (geometry, material) => {
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, material);
    // Tiled roofs have a flat underside that already casts the same shadow.
    mesh.castShadow = ![materials.glass, materials.frame, materials.tiles].includes(material) && !/_objects|_trim_01/.test(material.name);
    mesh.receiveShadow = true;
    group.add(mesh);
    // Window frames and railings are too thin to see from far away.
    if (material === materials.frame) fine.push({ mesh });
    return mesh;
  };
  // Merged per area of 60 m: few draw calls, and areas behind the camera are skipped.
  const blocks = Map.groupBy(city.buildings.map((b, i) => [b, i]), ([b]) => (b.detail ? `${b.detail[0]}${(b.detail[0] === 'w' ? b.z : b.x) > 0}` : `${Math.floor(b.x / 60)},${Math.floor(b.z / 60)}`));

  let first = true;
  for (const list of blocks.values()) {
    const out = { plaster: new MeshBuilder(), concrete: new MeshBuilder(), frame: new MeshBuilder(), glass: new MeshBuilder(), tiles: new MeshBuilder() };
    const brick = new Map();
    const simple = new Map();
    for (const [b, i] of list) {
      if (b.style === 'brick') brickHouse(b, assets.models.facade, brick, out, simple);
      else plasterHouse(b, i, out, aircons);
    }
    if (first) streetWalls(city, out);
    first = false;
    for (const [name, builder] of Object.entries(out)) if (builder.i.length) add(builder.build(), materials[name]);
    for (const [material, geometries] of brick) {
      if (material.transparent) {
        Object.assign(material, { transparent: false, depthWrite: true, roughness: 0.06, metalness: 0.92, roughnessMap: null, metalnessMap: null, map: null });
        material.color.setRGB(0.2, 0.225, 0.24);
      }
      const mesh = add(mergeGeometries(geometries), material);
      if (simple.has(material) && material.name.endsWith('_objects')) fine.push({ mesh, far: add(mergeGeometries(simple.get(material)), material) });
    }
  }
  return {
    group, aircons,
    update(camera, distance) {
      for (const { mesh, far } of fine) {
        const { center, radius } = mesh.geometry.boundingSphere;
        mesh.visible = Math.hypot(center.x - camera.x, center.z - camera.z) < distance + radius;
        if (far) far.visible = !mesh.visible;
      }
    },
  };
}

// Garden walls and the sea wall.
function streetWalls(city, out) {
  for (const w of city.walls) {
    const [dx, dz] = [w.to[0] - w.from[0], w.to[1] - w.from[1]];
    const len = Math.hypot(dx, dz) + 0.22;
    const angle = -Math.atan2(dz, dx);
    const [x, z] = [(w.from[0] + w.to[0]) / 2, (w.from[1] + w.to[1]) / 2];
    out.plaster.box(x, BASE, z, len, w.height, 0.22, angle, 3, [0.92, 0.88, 0.8], 0.55);
    out.concrete.box(x, BASE + w.height, z, len + 0.08, 0.07, 0.32, angle, 2, TRIM);
  }
  const s = city.seaWall;
  out.plaster.box(s.x, BASE, (s.from + s.to) / 2, 0.3, 0.7, s.to - s.from, 0, 3, [0.95, 0.93, 0.88], 0.6);
  out.concrete.box(s.x, BASE + 0.7, (s.from + s.to) / 2, 0.5, 0.1, s.to - s.from, 0, 2, TRIM);
}
