// Simple shapes for everything that is far away. One material without photo textures draws walls,
// roofs and ground. Its windows are painted by the shader, so a house needs about 20 triangles.
import * as THREE from 'three';
import { config } from '../config.js';
import { churchTower } from '../data/place.js';
import { shapeOutline } from '../data/shape.js';
import { CLEAR, writeFarLandmarks } from './landmarks.js';
import { MeshBuilder, Numbers, random } from './mesh.js';
import { doorLine, strip } from './ring.js';
import { sidesOf } from './sides.js';

const FLOOR = 3;
const { curb } = config.world;
// Average colors of the photo textures, so near and far look the same.
const ASPHALT = [0.095, 0.095, 0.095];
const SIDEWALK = [0.269, 0.236, 0.197];
const WALK = [0.66, 0.645, 0.61];      // with this color of the sidewalk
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
const OFFICE = 5;              // all glass
const RED = [0.25, 0.1, 0.06];
const PAVERS = [0.21, 0.15, 0.1];
const RAIL = [0.3, 0.31, 0.32];
const DOOR = [0.2, 0.26, 0.32];
// A little wider, higher and deeper than the real bay, or the two would flicker.
const farBay = (door, room) => ({ ...door, width: room.width + 0.2, height: room.height + 0.1, depth: room.depth + 0.3 });

export function createDistantMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  material.name = 'distant';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('void main() {', `attribute vec3 cell;
      varying vec2 vCell; varying float vKind; varying float vClear;
      void main() { vCell = cell.xy; vClear = step( ${(CLEAR - 0.5).toFixed(1)}, cell.z ); vKind = cell.z - vClear * ${CLEAR.toFixed(1)};`);
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `varying vec2 vCell; varying float vKind; varying float vClear;
      void main() { float glass = 0.0;`)
      // Landmarks can be seen from everywhere in the city.
      .replace('#include <fog_fragment>', `{
        float hazy = fogDensity * vFogDepth * mix( 1.0, 0.5, vClear );
        gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, 1.0 - exp( - hazy * hazy ) );
      }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if ( vKind > 0.5 ) {
          // half: half width of a window, low and high: its edges, as parts of one bay and one floor
          vec3 size = vKind < 1.5 ? vec3( 0.206, 0.317, 0.767 ) : vKind < 2.5 ? vec3( 0.3, 0.013, 0.75 ) : vKind < 3.5 ? vec3( 0.4, 0.117, 0.883 ) : vKind < 4.5 ? vec3( 0.31, 0.2, 0.88 ) : vec3( 0.5, 0.22, 0.985 );
          vec2 wide = max( fwidth( vCell ), 1e-4 );
          vec2 at = fract( vCell );
          float x = clamp( ( size.x - abs( at.x - 0.5 ) ) / wide.x + 0.5, 0.0, 1.0 );
          float y = clamp( ( at.y - size.y ) / wide.y + 0.5, 0.0, 1.0 ) * clamp( ( size.z - at.y ) / wide.y + 0.5, 0.0, 1.0 );
          // So far away that a window is smaller than a pixel: only the average is left.
          float blur = smoothstep( 0.35, 0.9, max( wide.x, wide.y ) );
          float room = fract( sin( dot( floor( vCell ), vec2( 12.99, 78.23 ) ) ) * 437.5 );
          if ( vKind > 4.5 ) {
            // A glass tower shines everywhere. Only the colors of panes, bands and thin ribs are different,
            // because dull lines between the panes would glitter in the sun. 0.027: half the width of a rib
            glass = 1.0;
            diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.155, 0.225, 0.262 ) * ( 0.94 + room * 0.14 ), mix( y, size.z - size.y, blur ) );
            float rib = clamp( ( 0.027 - 0.5 + abs( at.x - 0.5 ) ) / wide.x + 0.5, 0.0, min( 1.0, 0.054 / wide.x ) );
            diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.4, 0.41, 0.42 ), step( 1.0, vCell.y ) * mix( rib, 0.054, blur ) );
          } else {
            glass = mix( x * y, size.x * 2.0 * ( size.z - size.y ), blur );
            diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.2, 0.225, 0.24 ) * ( room < 0.25 ? 1.7 : 1.0 ), glass );
          }
          // Brick houses have wide dark window frames.
          if ( vKind > 3.5 && vKind < 4.5 ) { diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.055 ), glass * 0.75 ); glass *= 0.45; }
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix( roughnessFactor, vKind > 4.5 ? 0.06 : 0.12, glass );')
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

  // Flat shape without dents. points: [x, z] pairs, clockwise seen from above
  sheet(points, y, color) {
    const p = points.toReversed().map(([x, z]) => [x, y, z]);
    for (let i = 1; i + 1 < p.length; i += 2) this.face(p[0], p[i], p[i + 1], p[Math.min(i + 2, p.length - 1)], [0, 1, 0], color);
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
  // garage: its door and bay, when they could be in this house. They are left open, or a wall would stand across them.
  house(b, { inset = 0, rich = false, garage = null } = {}) {
    if (b.style === 'glass') { this.office(b, inset); return; }
    if (b.style === 'hall' || b.style === 'church') { this.shed(b, inset); return; }
    const brick = b.style === 'brick';
    const color = brick ? BRICK : b.wall === 'bricks' ? RED : scale(b.tint, PLASTER);
    const small = { ...b, w: b.w - inset * 2, d: b.d - inset * 2 };
    const height = b.floors * FLOOR;
    const flat = brick || b.roof === 'flat';
    const parapet = flat && !b.deck;
    const top = curb + height + (parapet ? 0.75 : 0) - inset;
    for (const [name, side] of Object.entries(sidesOf(small))) {
      const at = (u, y, out = 0) => [side.x + side.tx * u + side.nx * out, y, side.z + side.tz * u + side.nz * out];
      const n = [side.nx, 0, side.nz];
      const closed = b.detail && !b.detail.includes(name);
      const bays = brick ? Math.round(side.len / 3) : Math.max(2, Math.round(side.len / 3.5));
      const part = (a, c, y0, y1, kind) => this.face(at(a, y0), at(c, y0), at(c, y1), at(a, y1), n, color, closed ? PLAIN : kind, (bays * a) / side.len, (y0 - curb) / FLOOR, (bays * c) / side.len, (y1 - curb) / FLOOR);
      const door = garage && Math.abs((garage.x - side.x) * side.nx + (garage.z - side.z) * side.nz) < inset + 0.1
        ? (garage.x - side.x) * side.tx + (garage.z - side.z) * side.tz : -1;
      const holed = door > 0 && door < side.len;
      const wall = (y0, y1, kind) => {
        if (!holed) { part(0, side.len, y0, y1, kind); return; }
        const [a, c, high] = [door - garage.width / 2, door + garage.width / 2, curb + garage.height];
        part(0, a, y0, y1, kind);
        part(c, side.len, y0, y1, kind);
        part(a, c, Math.max(y0, high), y1, kind);
      };
      // Far away the opening looks like the closed door: a wall in its color at the back of the bay.
      if (holed) {
        const [a, c, y1, back] = [door - garage.width / 2, door + garage.width / 2, curb + garage.height, -(garage.depth - inset)];
        this.face(at(a, curb, back), at(c, curb, back), at(c, y1, back), at(a, y1, back), n, DOOR);
        this.face(at(a, curb), at(a, curb, back), at(a, y1, back), at(a, y1), [side.tx, 0, side.tz], DOOR);
        this.face(at(c, curb, back), at(c, curb), at(c, y1), at(c, y1, back), [-side.tx, 0, -side.tz], DOOR);
      }
      const usual = brick ? TALL : WINDOWS;
      // The dark edge at the top of a brick house.
      if (brick) this.face(at(0, top - 0.75, 0.12), at(side.len, top - 0.75, 0.12), at(side.len, top, 0.12), at(0, top, 0.12), n, DARK);
      if (!rich || closed) { wall(curb, top, usual); continue; }
      const balconies = b.balconies?.includes(name);
      const shops = b.shops?.includes(name);
      wall(curb, curb + FLOOR, shops ? SHOP : usual);
      if (b.floors > 1) wall(curb + FLOOR, curb + height, balconies ? DOORS : usual);
      if (parapet) wall(curb + height, top, PLAIN);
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
      this.flat(x0, z0, x1, z1, rich && !brick && parapet ? top - 0.7 : top, scale(CONCRETE, 0.53));
      if (!brick && !b.deck) this.block(b.x + b.w * 0.18, b.z - b.d * 0.15, 4.2 - inset, 3.4 - inset, curb + height, curb + height + 2.6 - inset, color);
    } else if (b.roof === 'gable') this.gable(b, curb + height - inset, { rise: 0.45, over: 0.5 - inset, color, roof: TILES, alongX: b.ridge ? b.ridge === 'x' : b.w >= b.d });
    else this.hip(b, curb + height - inset, 0.65 - inset);
  }

  office(b, inset) {
    const small = { ...b, w: b.w - inset * 2, d: b.d - inset * 2 };
    const top = curb + b.floors * FLOOR + 2 - inset;
    for (const side of Object.values(sidesOf(small))) {
      const at = (u, y) => [side.x + side.tx * u, y, side.z + side.tz * u];
      this.face(at(0, curb), at(side.len, curb), at(side.len, top), at(0, top), [side.nx, 0, side.nz], [0.1, 0.14, 0.16], OFFICE, 0, -0.5, Math.round(side.len / 3) * 2, (top - curb) / FLOOR - 0.5);
    }
    this.flat(b.x - small.w / 2, b.z - small.d / 2, b.x + small.w / 2, b.z + small.d / 2, top, scale(CONCRETE, 0.53));
    this.block(b.x, b.z, b.w * 0.4 - inset, b.d * 0.35 - inset, top, top + 2.6 - inset, scale(CONCRETE, 0.7));
  }

  // Warehouses and the church.
  shed(b, inset) {
    const church = b.style === 'church';
    const color = b.wall === 'bricks' ? RED : scale(b.tint, PLASTER);
    const height = b.floors * FLOOR;
    const small = { ...b, w: b.w - inset * 2, d: b.d - inset * 2 };
    for (const [name, side] of Object.entries(sidesOf(small))) {
      const at = (u, y, out = 0) => [side.x + side.tx * u + side.nx * out, y, side.z + side.tz * u + side.nz * out];
      const n = [side.nx, 0, side.nz];
      this.face(at(0, curb), at(side.len, curb), at(side.len, curb + height), at(0, curb + height), n, color);
      const gates = b.gates?.includes(name) ? Math.max(1, Math.round(side.len / 11)) : 0;
      for (let i = 0; i < gates; i++) {
        const c = ((i + 0.5) * side.len) / gates;
        this.face(at(c - 2.3, curb, 0.04), at(c + 2.3, curb, 0.04), at(c + 2.3, curb + 4.4, 0.04), at(c - 2.3, curb + 4.4, 0.04), n, scale(b.gateTint ?? [0.2, 0.3, 0.4], 0.85));
      }
      if (church && side.len > 14) {
        const count = Math.floor(side.len / 5);
        for (let i = 0; i < count; i++) {
          const c = ((i + 0.5) * side.len) / count;
          this.face(at(c - 0.65, curb + 2.4, 0.06), at(c + 0.65, curb + 2.4, 0.06), at(c + 0.65, curb + 6, 0.06), at(c - 0.65, curb + 6, 0.06), n, [0.12, 0.14, 0.17]);
        }
      } else if (!church && height > 6.2) {
        const y = curb + height - 1.5;
        this.face(at(1, y, 0.06), at(side.len - 1, y, 0.06), at(side.len - 1, y + 0.95, 0.06), at(1, y + 0.95, 0.06), n, color, SHOP, 0, 0.12, Math.floor(side.len / 2), 0.88);
      }
    }
    const alongX = church ? b.front === 'e' || b.front === 'w' : b.w >= b.d;
    this.gable(b, curb + height - inset, { rise: church ? 0.55 : 0.16, over: 0.45 - inset, color, roof: church ? TILES : scale(CONCRETE, b.wall === 'bricks' ? 0.43 : 0.64), alongX });
    if (!church) return;
    const t = churchTower(b);
    const high = curb + height + 11;
    this.block(t.x, t.z, t.w - inset * 2, t.d - inset * 2, curb, high - inset, color);
    for (const side of Object.values(sidesOf({ ...t, w: t.w - inset * 2, d: t.d - inset * 2 }))) {
      const at = (u, y) => [side.x + side.tx * u + side.nx * 0.05, y, side.z + side.tz * u + side.nz * 0.05];
      const m = side.len / 2;
      this.face(at(m - 0.85, high - 4.4), at(m + 0.85, high - 4.4), at(m + 0.85, high - 1.8), at(m - 0.85, high - 1.8), [side.nx, 0, side.nz], [0.12, 0.14, 0.17]);
      this.face(at(m - 1, high - 8.6), at(m + 1, high - 8.6), at(m + 1, high - 6.6), at(m - 1, high - 6.6), [side.nx, 0, side.nz], [0.43, 0.42, 0.39]);
    }
    const o = t.w / 2 + 0.4 - inset;
    const y = high - inset;
    const c = [[-o, o], [o, o], [o, -o], [-o, -o]].map(([x, z]) => [t.x + x, y, t.z + z]);
    const len = Math.hypot(o, 6);
    [[0, 1], [1, 0], [0, -1], [-1, 0]].forEach(([nx, nz], i) => this.face(c[i], c[(i + 1) % 4], [t.x, y + 6, t.z], [t.x, y + 6, t.z], [(nx * 6) / len, o / len, (nz * 6) / len], TILES));
  }

  // Roof with two slopes, the same shape as in render/special.js.
  gable(b, y, { rise, over, color, roof, alongX }) {
    const half = (alongX ? b.d : b.w) / 2;
    const len = (alongX ? b.w : b.d) / 2;
    const h = half * rise * 2;
    const drop = over * rise * 2;
    const at = (p, up, q) => (alongX ? [b.x + p, y + up, b.z + q] : [b.x + q, y + up, b.z - p]);
    const way = (p, up, q) => (alongX ? [p, up, q] : [q, up, -p]);
    const [e, f] = [len + over, half + over];
    const slope = Math.hypot(f, h + drop);
    const [k, m] = [f / slope, (h + drop) / slope];
    this.face(at(-e, -drop, f), at(e, -drop, f), at(e, h, 0), at(-e, h, 0), way(0, k, m), roof);
    this.face(at(e, -drop, -f), at(-e, -drop, -f), at(-e, h, 0), at(e, h, 0), way(0, k, -m), roof);
    const inside = len - 0.4 + Math.max(0, over);
    for (const d of [-1, 1]) {
      const [a, c] = d > 0 ? [half - 0.4, -half + 0.4] : [-half + 0.4, half - 0.4];
      this.face(at(inside * d, 0, a), at(inside * d, 0, c), at(inside * d, h - 0.4, 0), at(inside * d, h - 0.4, 0), way(d, 0, 0), color);
    }
  }

  block(x, z, w, d, y0, y1, color, kind = PLAIN, floors = 0) {
    for (const side of Object.values(sidesOf({ x, z, w, d }))) {
      const at = (u, y) => [side.x + side.tx * u, y, side.z + side.tz * u];
      this.face(at(0, y0), at(side.len, y0), at(side.len, y1), at(0, y1), [side.nx, 0, side.nz], color, kind, 0, 0, Math.round(side.len / 3.4), floors);
    }
    this.flat(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y1, scale(CONCRETE, 0.53));
  }

  crate(c, inset) {
    const [cos, sin] = [Math.cos(c.angle ?? 0), Math.sin(c.angle ?? 0)];
    const [w, d] = [3.03 - inset, 1.22 - inset];
    const y = curb + (c.level ?? 0) * 2.59;
    const at = (x, up, z) => [c.x + x * cos + z * sin, y + up, c.z - x * sin + z * cos];
    const color = scale(c.tint, PLASTER);
    const h = 2.59 - inset;
    for (const [x, z, p, q] of [[0, 1, [-w, d], [w, d]], [1, 0, [w, d], [w, -d]], [0, -1, [w, -d], [-w, -d]], [-1, 0, [-w, -d], [-w, d]]]) {
      this.face(at(p[0], 0, p[1]), at(q[0], 0, q[1]), at(q[0], h, q[1]), at(p[0], h, p[1]), [x * cos + z * sin, 0, -x * sin + z * cos], scale(color, 0.9));
    }
    this.face(at(-w, h, d), at(w, h, d), at(w, h, -d), at(-w, h, -d), [0, 1, 0], scale(color, 0.85));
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
export function buildMiddle(piece, height) {
  const b = middle;
  b.reset();
  for (const { from, to } of piece.rails) {
    // A guard rail is a thin band with two sides.
    const at = (p, y) => [p[0], height(...p) + y, p[1]];
    const l = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const n = [-(to[1] - from[1]) / l, 0, (to[0] - from[0]) / l];
    b.face(at(to, 0.42), at(from, 0.42), at(from, 0.75), at(to, 0.75), n, RAIL);
    b.face(at(from, 0.42), at(to, 0.42), at(to, 0.75), at(from, 0.75), [-n[0], 0, -n[2]], RAIL);
  }
  for (const house of piece.buildings) b.house(house, { rich: true });
  for (const w of piece.walls) b.bar(w.from, w.to, w.pier ? 1.7 : w.sea ? 0.3 : 0.24, w.pier ? -2.6 : curb, curb + w.height + 0.08, scale([0.92, 0.88, 0.8], PLASTER * 0.9));
  for (const p of piece.pools) {
    b.block(p.x, p.z, p.w + 0.8, p.d + 0.8, curb, curb + 0.42, scale(CONCRETE, 0.8));
    b.flat(p.x - p.w / 2, p.z - p.d / 2, p.x + p.w / 2, p.z + p.d / 2, curb + 0.44, [0.03, 0.34, 0.43]);
  }
  for (const c of piece.containers) b.crate(c, 0);
  for (const f of piece.fountains) {
    b.block(f.x, f.z, f.r * 1.7, f.r * 1.7, curb, curb + 0.6, scale(CONCRETE, 0.85));
    b.block(f.x, f.z, f.r * 0.7, f.r * 0.7, curb, curb + 2.1, scale(CONCRETE, 0.85));
  }
  for (const r of piece.ramps) {
    const [cos, sin] = [Math.cos(r.angle), Math.sin(r.angle)];
    const at = (across, along, y) => [r.x + cos * across + sin * along, curb + 0.02 + y, r.z - sin * across + cos * along];
    const [w, d, h] = [r.w / 2, r.d / 2, r.h];
    const skin = r.deck ? scale(CONCRETE, 0.8) : WOOD;
    b.face(at(-w, d, h), at(w, d, h), at(w, -d, 0), at(-w, -d, 0), [-sin * 0.18, 0.98, -cos * 0.18], skin);
    b.face(at(-w, d, 0), at(w, d, 0), at(w, d, h), at(-w, d, h), [sin, 0, cos], scale(skin, 0.7));
    b.face(at(w, d, 0), at(w, -d, 0), at(w, -d, 0), at(w, d, h), [cos, 0, -sin], scale(skin, 0.7));
    b.face(at(-w, -d, 0), at(-w, d, 0), at(-w, d, h), at(-w, -d, 0), [-cos, 0, sin], scale(skin, 0.7));
  }
  return b.empty ? null : b.build();
}

// The whole city and the skyline behind it. It is always there, and lies a little lower and further
// inside than the real blocks, so loaded blocks cover it. Four meshes, one for each quarter of the
// city, so the quarters behind the camera are not drawn.
export function buildFar(city) {
  const { size } = city;
  const quarters = [0, 1, 2, 3].map(() => new DistantBuilder());
  const quarterAt = (x, z) => quarters[(x > 0 ? 1 : 0) + (z > 0 ? 2 : 0)];
  const half = (size + 10) / 2;
  for (const x of [-half, half]) for (const z of [-half, half]) quarterAt(x, z).flat(x - half, z - half, x + half, z + half, -0.05, ASPHALT);
  for (const piece of city.pieces) {
    const b = quarterAt(piece.x, piece.z);
    const walk = SIDEWALK.map((v, k) => (v * piece.walk[k]) / WALK[k]);
    if (piece.track) {
      const { line, width, doors, paved, height } = piece.track;
      const paint = (color) => (p, q, r, s) => b.face(p, q, r, s, [0, 1, 0], color);
      strip(line, -width / 2, width / 2, -0.012, height, paint(ASPHALT));
      for (const part of paved) strip(part, -17.6, -width / 2, -0.012, height, paint(PAVERS.map((v, k) => v * [1.42, 1.62, 1.66][k])));
      for (const d of doors) if (d.length) strip(doorLine(d, width / 2, d.length), -d.half, d.half, -0.016, height, paint(ASPHALT));
    }
    for (const k of piece.blocks) if (k.shape) b.sheet(shapeOutline(k.shape, 0, 2), curb - 0.05, walk); else b.flat(k.x - k.w / 2, k.z - k.d / 2, k.x + k.w / 2, k.z + k.d / 2, curb - 0.05, walk);
    piece.areas.forEach((a, i) => {
      const [y, color] = [curb - 0.03 + i * 0.004, a.style === 'pavers' ? PAVERS.map((v, k) => v * (a.tint?.[k] ?? 1)) : { grass: GRASS, path: PATH }[a.style] ?? ASPHALT];
      if (a.points) b.sheet(a.points, y, color);
      else b.flat(a.x - a.w / 2, a.z - a.d / 2, a.x + a.w / 2, a.z + a.d / 2, y, color);
    });
    for (const house of piece.buildings) b.house(house, { inset: 0.4, garage: city.paintDoor && farBay(city.paintDoor, config.garage.room) });
    if (piece.landmarks.length) writeFarLandmarks(piece, (...corners) => b.face(...corners));
    for (const c of piece.containers) b.crate(c, 0.15);
    for (const w of piece.walls) b.bar(w.from, w.to, w.pier ? 1.4 : 0.1, w.pier ? -2.6 : 0, curb + w.height - 0.05, scale([0.92, 0.88, 0.8], PLASTER * 0.9));
  }
  addSkyline(quarterAt, city);
  const material = createDistantMaterial();
  const meshes = quarters.map((b) => {
    const mesh = new THREE.Mesh(b.build(), material);
    mesh.receiveShadow = true;
    return mesh;
  });
  return { meshes, material };
}

// Houses on the other side of the harbor, and towers in the haze.
function addSkyline(quarterAt, { size, harbor }) {
  const rnd = random(42);
  const tints = [[0.9, 0.87, 0.8], [0.8, 0.66, 0.54], [0.86, 0.8, 0.68], [0.76, 0.76, 0.76], [0.92, 0.9, 0.87]];
  const house = (x, z, w, d, floors) => {
    const b = quarterAt(x, z);
    b.block(x, z, w, d, 0, floors * 3.1, scale(tints[Math.floor(rnd() * tints.length)], PLASTER), floors > 14 && rnd() < 0.5 ? SHOP : WINDOWS, floors);
    b.block(x + w * 0.1, z, w * 0.3, d * 0.3, floors * 3.1, floors * 3.1 + 3, scale(tints[0], PLASTER * 0.8));
  };
  for (let at = -size * 0.55; at < size + 40; at += 24) house(at, harbor.other + 22 + rnd() * 16, 18, 16, 4 + Math.floor(rnd() * 9));
  for (let i = 0; i < 44; i++) {
    const a = -1.45 + (i / 43) * 2.9 + (rnd() - 0.5) * 0.05;
    const r = size * 1.42 + 70 + rnd() * 210;
    const [x, z] = [Math.cos(a) * r + 20, Math.sin(a) * r];
    // Not in the water.
    house(x, z > size && x < harbor.east + 40 ? harbor.other + 60 + rnd() * 150 : z, 18 + rnd() * 14, 18 + rnd() * 12, 9 + Math.floor(rnd() ** 2 * 30));
  }
}
