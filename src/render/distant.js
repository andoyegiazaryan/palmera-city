// Simple shapes for everything that is far away. One material without photo textures draws walls,
// roofs and ground. Its windows are painted by the shader, so a house needs about 20 triangles.
import * as THREE from 'three';
import { config } from '../config.js';
import { sidesOf } from './buildings.js';
import { MeshBuilder, Numbers, random } from './mesh.js';

const FLOOR = 3;
const { curb } = config.world;
// Average colors of the photo textures, so near and far look the same.
const ASPHALT = [0.095, 0.095, 0.095];
const SIDEWALK = [0.269, 0.236, 0.197];
const PATH = [0.293, 0.253, 0.2];
const GRASS = [0.127, 0.149, 0.035];
const PLASTER = 0.6;
const CONCRETE = [0.46, 0.46, 0.418];
const BRICK = [0.29, 0.142, 0.083];
const TILES = [0.237, 0.106, 0.057];
const WOOD = [0.12, 0.11, 0.095];
const DARK = [0.03, 0.03, 0.03];
// What the shader paints on a wall.
const PLAIN = 0;
const WINDOWS = 1;
const DOORS = 2;               // glass doors to balconies
const SHOP = 3;
const TALL = 4;                // the larger windows of brick houses

export function createDistantMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  material.name = 'distant';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('void main() {', `attribute vec3 cell;
      varying vec2 vCell; varying float vKind;
      void main() { vCell = cell.xy; vKind = cell.z;`);
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `varying vec2 vCell; varying float vKind;
      void main() { float glass = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if ( vKind > 0.5 ) {
          // half: half width of a window, low and high: its edges, as parts of one bay and one floor
          vec3 size = vKind < 1.5 ? vec3( 0.206, 0.317, 0.767 ) : vKind < 2.5 ? vec3( 0.3, 0.013, 0.75 ) : vKind < 3.5 ? vec3( 0.4, 0.117, 0.883 ) : vec3( 0.31, 0.2, 0.88 );
          vec2 wide = max( fwidth( vCell ), 1e-4 );
          vec2 at = fract( vCell );
          float x = clamp( ( size.x - abs( at.x - 0.5 ) ) / wide.x + 0.5, 0.0, 1.0 );
          float y = clamp( ( at.y - size.y ) / wide.y + 0.5, 0.0, 1.0 ) * clamp( ( size.z - at.y ) / wide.y + 0.5, 0.0, 1.0 );
          // So far away that a window is smaller than a pixel: only the average is left.
          float blur = smoothstep( 0.35, 0.9, max( wide.x, wide.y ) );
          glass = mix( x * y, size.x * 2.0 * ( size.z - size.y ), blur );
          float room = fract( sin( dot( floor( vCell ), vec2( 12.99, 78.23 ) ) ) * 437.5 );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.2, 0.225, 0.24 ) * ( room < 0.25 ? 1.7 : 1.0 ), glass );
          // Brick houses have wide dark window frames.
          if ( vKind > 3.5 ) { diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.055 ), glass * 0.75 ); glass *= 0.45; }
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix( roughnessFactor, 0.12, glass );')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix( metalnessFactor, 0.9, glass );');
  };
  return material;
}

const NO_PHOTO = [0, 0, 0, 0, 0, 0, 0, 0];
const scale = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

class DistantBuilder extends MeshBuilder {
  constructor() { super(); this.cells = new Numbers(); }

  reset() { super.reset(); this.cells.length = 0; }

  // cell: bays from u0 to u1 and floors from v0 to v1
  face(a, b, c, d, normal, color, kind = PLAIN, u0 = 0, v0 = 0, u1 = 0, v1 = 0) {
    this.quad(a, b, c, d, normal, NO_PHOTO, color);
    let at = this.cells.length;
    const list = this.cells.grow(12);
    for (let k = 0; k < 4; k++) {
      list[at++] = k === 1 || k === 2 ? u1 : u0;
      list[at++] = k > 1 ? v1 : v0;
      list[at++] = kind;
    }
  }

  flat(x0, z0, x1, z1, y, color) {
    this.face([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], color);
  }

  // Box along the line from one point to another.
  bar(from, to, thick, y0, y1, color) {
    const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
    const len = Math.hypot(dx, dz) || 1;
    const [nx, nz] = [(-dz / len) * (thick / 2), (dx / len) * (thick / 2)];
    const at = (p, s, y) => [p[0] + nx * s, y, p[1] + nz * s];
    this.face(at(from, 1, y0), at(to, 1, y0), at(to, 1, y1), at(from, 1, y1), [nx / (thick / 2), 0, nz / (thick / 2)], color);
    this.face(at(to, -1, y0), at(from, -1, y0), at(from, -1, y1), at(to, -1, y1), [-nx / (thick / 2), 0, -nz / (thick / 2)], color);
    this.face(at(from, 1, y1), at(to, 1, y1), at(to, -1, y1), at(from, -1, y1), [0, 1, 0], color);
  }

  // inset: smaller than the real house, so it hides inside when both are there.
  // rich: with balconies and shops, for the middle distance
  house(b, { inset = 0, rich = false } = {}) {
    const brick = b.style === 'brick';
    const color = brick ? BRICK : scale(b.tint, PLASTER);
    const small = { ...b, w: b.w - inset * 2, d: b.d - inset * 2 };
    const height = b.floors * FLOOR;
    const flat = brick || b.roof === 'flat';
    const top = curb + height + (flat ? 0.75 : 0) - inset;
    for (const [name, side] of Object.entries(sidesOf(small))) {
      const at = (u, y, out = 0) => [side.x + side.tx * u + side.nx * out, y, side.z + side.tz * u + side.nz * out];
      const n = [side.nx, 0, side.nz];
      const closed = b.detail && !b.detail.includes(name);
      const bays = brick ? Math.round(side.len / 3) : Math.max(2, Math.round(side.len / 3.5));
      const wall = (y0, y1, kind) => this.face(at(0, y0), at(side.len, y0), at(side.len, y1), at(0, y1), n, color, closed ? PLAIN : kind, 0, (y0 - curb) / FLOOR, bays, (y1 - curb) / FLOOR);
      const usual = brick ? TALL : WINDOWS;
      // The dark edge at the top of a brick house.
      if (brick) this.face(at(0, top - 0.75, 0.12), at(side.len, top - 0.75, 0.12), at(side.len, top, 0.12), at(0, top, 0.12), n, DARK);
      if (!rich || closed) { wall(curb, top, usual); continue; }
      const balconies = b.balconies?.includes(name);
      const shops = b.shops?.includes(name);
      wall(curb, curb + FLOOR, shops ? SHOP : usual);
      if (b.floors > 1) wall(curb + FLOOR, curb + height, balconies ? DOORS : usual);
      if (flat) wall(curb + height, top, PLAIN);
      const bay = side.len / bays;
      for (let f = 1; balconies && f < b.floors; f++) {
        for (let i = 0; i < bays; i++) {
          if (bays > 4 && i % 3 === 2) continue;
          const [l, r, y] = [i * bay + 0.25, (i + 1) * bay - 0.25, curb + f * FLOOR];
          const high = b.solidRail ? 0.62 : 0;
          const slab = scale(CONCRETE, 0.78);
          this.face(at(l, y - 0.16, 1.25), at(r, y - 0.16, 1.25), at(r, y + high, 1.25), at(l, y + high, 1.25), n, b.solidRail ? color : slab);
          this.face(at(l, y - 0.16), at(r, y - 0.16), at(r, y - 0.16, 1.25), at(l, y - 0.16, 1.25), [0, -1, 0], scale(slab, 0.45));
          this.face(at(l, y, 1.25), at(r, y, 1.25), at(r, y), at(l, y), [0, 1, 0], slab);
          if (!b.solidRail) this.face(at(l, y + 0.97, 1.22), at(r, y + 0.97, 1.22), at(r, y + 1.03, 1.22), at(l, y + 1.03, 1.22), n, DARK);
        }
      }
      if (shops && b.awning) {
        const mix = b.awning.map((v, k) => ((v + [0.95, 0.92, 0.85][k]) / 2) * PLASTER);
        const y = curb + 2.72;
        this.face(at(0.3, y - 0.62, 1.35), at(side.len - 0.3, y - 0.62, 1.35), at(side.len - 0.3, y, 0.02), at(0.3, y, 0.02), [side.nx * 0.42, 0.91, side.nz * 0.42], mix);
        this.face(at(0.3, y - 0.82, 1.35), at(side.len - 0.3, y - 0.82, 1.35), at(side.len - 0.3, y - 0.62, 1.35), at(0.3, y - 0.62, 1.35), n, mix);
      }
    }
    const [x0, x1, z0, z1] = [b.x - small.w / 2, b.x + small.w / 2, b.z - small.d / 2, b.z + small.d / 2];
    if (flat) {
      this.flat(x0, z0, x1, z1, rich && !brick ? top - 0.7 : top, scale(CONCRETE, 0.53));
      if (!brick) this.block(b.x + b.w * 0.18, b.z - b.d * 0.15, 4.2 - inset, 3.4 - inset, curb + height, curb + height + 2.6 - inset, color);
    } else this.hip(b, curb + height - inset, 0.65 - inset);
  }

  block(x, z, w, d, y0, y1, color, kind = PLAIN, floors = 0) {
    for (const side of Object.values(sidesOf({ x, z, w, d }))) {
      const at = (u, y) => [side.x + side.tx * u, y, side.z + side.tz * u];
      this.face(at(0, y0), at(side.len, y0), at(side.len, y1), at(0, y1), [side.nx, 0, side.nz], color, kind, 0, 0, Math.round(side.len / 3.4), floors);
    }
    this.flat(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y1, scale(CONCRETE, 0.53));
  }

  // Tiled roof, the same shape as in render/buildings.js.
  hip(b, y, o) {
    const [hw, hd] = [b.w / 2 + o, b.d / 2 + o];
    const run = Math.min(hw, hd);
    const rise = run * 0.42;
    const ridge = Math.abs(hw - hd);
    const alongX = hw >= hd;
    const r1 = alongX ? [b.x - ridge, y + rise, b.z] : [b.x, y + rise, b.z - ridge];
    const r2 = alongX ? [b.x + ridge, y + rise, b.z] : [b.x, y + rise, b.z + ridge];
    const c = [[-hw, hd], [hw, hd], [hw, -hd], [-hw, -hd]].map(([x, z]) => [b.x + x, y, b.z + z]);
    const slope = Math.hypot(run, rise);
    const [k, m] = [run / slope, rise / slope];
    this.face(c[0], c[1], r2, alongX ? r1 : r2, [0, k, m], TILES);
    this.face(c[1], c[2], alongX ? r2 : r1, r2, [m, k, 0], TILES);
    this.face(c[2], c[3], r1, alongX ? r2 : r1, [0, k, -m], TILES);
    this.face(c[3], c[0], alongX ? r1 : r2, r1, [-m, k, 0], TILES);
  }

  build() {
    const cells = new THREE.BufferAttribute(this.cells.copy(), 3);
    const geometry = super.build();
    geometry.userData.bytes += cells.array.byteLength;
    geometry.setAttribute('cell', cells);
    cells.onUpload(function forget() { this.array = null; });
    return geometry;
  }
}

// One block in the middle distance: seen from about 60 to 180 m.
const middle = new DistantBuilder();
export function buildMiddle(piece) {
  const b = middle;
  b.reset();
  for (const house of piece.buildings) b.house(house, { rich: true });
  for (const w of piece.walls) b.bar(w.from, w.to, w.sea ? 0.3 : 0.24, curb, curb + w.height + 0.08, scale([0.92, 0.88, 0.8], PLASTER * 0.9));
  for (const p of piece.pools) {
    b.block(p.x, p.z, p.w + 0.8, p.d + 0.8, curb, curb + 0.42, scale(CONCRETE, 0.8));
    b.flat(p.x - p.w / 2, p.z - p.d / 2, p.x + p.w / 2, p.z + p.d / 2, curb + 0.44, [0.03, 0.34, 0.43]);
  }
  for (const r of piece.ramps) {
    const [cos, sin] = [Math.cos(r.angle), Math.sin(r.angle)];
    const at = (across, along, y) => [r.x + cos * across + sin * along, curb + 0.02 + y, r.z - sin * across + cos * along];
    const [w, d, h] = [r.w / 2, r.d / 2, r.h];
    b.face(at(-w, d, h), at(w, d, h), at(w, -d, 0), at(-w, -d, 0), [-sin * 0.18, 0.98, -cos * 0.18], WOOD);
    b.face(at(-w, d, 0), at(w, d, 0), at(w, d, h), at(-w, d, h), [sin, 0, cos], scale(WOOD, 0.7));
    b.face(at(w, d, 0), at(w, -d, 0), at(w, -d, 0), at(w, d, h), [cos, 0, -sin], scale(WOOD, 0.7));
    b.face(at(-w, -d, 0), at(-w, d, 0), at(-w, d, h), at(-w, -d, 0), [-cos, 0, sin], scale(WOOD, 0.7));
  }
  return b.empty ? null : b.build();
}

// The whole city and the skyline behind it as one mesh. It is always there, and lies a little lower
// and further inside than the real blocks, so loaded blocks cover it.
export function buildFar(city) {
  const b = new DistantBuilder();
  const { size } = city;
  b.flat(-size - 10, -size - 10, size + 10, size + 10, -0.05, ASPHALT);
  for (const piece of city.pieces) {
    for (const k of piece.blocks) b.flat(k.x - k.w / 2, k.z - k.d / 2, k.x + k.w / 2, k.z + k.d / 2, curb - 0.05, SIDEWALK);
    piece.areas.forEach((a, i) => {
      b.flat(a.x - a.w / 2, a.z - a.d / 2, a.x + a.w / 2, a.z + a.d / 2, curb - 0.03 + i * 0.004, { grass: GRASS, path: PATH }[a.style] ?? ASPHALT);
    });
    for (const house of piece.buildings) b.house(house, { inset: 0.4 });
    for (const w of piece.walls) b.bar(w.from, w.to, 0.1, 0, curb + w.height - 0.05, scale([0.92, 0.88, 0.8], PLASTER * 0.9));
  }
  addSkyline(b, size);
  const mesh = new THREE.Mesh(b.build(), createDistantMaterial());
  mesh.receiveShadow = true;
  return mesh;
}

// Houses behind the ring road, and towers in the haze.
function addSkyline(b, size) {
  const rnd = random(42);
  const tints = [[0.9, 0.87, 0.8], [0.8, 0.66, 0.54], [0.86, 0.8, 0.68], [0.76, 0.76, 0.76], [0.92, 0.9, 0.87]];
  const house = (x, z, w, d, floors) => {
    b.block(x, z, w, d, 0, floors * 3.1, scale(tints[Math.floor(rnd() * tints.length)], PLASTER), floors > 14 && rnd() < 0.5 ? SHOP : WINDOWS, floors);
    b.block(x + w * 0.1, z, w * 0.3, d * 0.3, floors * 3.1, floors * 3.1 + 3, scale(tints[0], PLASTER * 0.8));
  };
  const edge = size + 44;
  for (let at = -size + 2; at < size + 40; at += 21) {
    house(at, -edge - 12 - rnd() * 14, 18, 16, 5 + Math.floor(rnd() * 9));
    house(at, edge + 12 + rnd() * 14, 18, 16, 5 + Math.floor(rnd() * 8));
    house(edge + 14 + rnd() * 14, at - 28, 16, 18, 5 + Math.floor(rnd() * 9));
  }
  for (let i = 0; i < 44; i++) {
    const a = -1.45 + (i / 43) * 2.9 + (rnd() - 0.5) * 0.05;
    const r = size * 1.42 + 70 + rnd() * 210;
    house(Math.cos(a) * r + 20, Math.sin(a) * r, 18 + rnd() * 14, 18 + rnd() * 12, 9 + Math.floor(rnd() ** 2 * 30));
  }
}
