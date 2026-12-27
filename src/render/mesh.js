import * as THREE from 'three';

// Outline of a mesh. Faster than the general version of Three.js, which reads every point several times.
function measure(geometry) {
  const { array } = geometry.attributes.position;
  let [x0, y0, z0, x1, y1, z1] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < array.length; i += 3) {
    const x = array[i];
    const y = array[i + 1];
    const z = array[i + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  geometry.boundingBox = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
}

function forget() { this.array = null; }

// Drops the numbers in normal memory as soon as the graphics chip has its own copy.
export function lightweight(geometry) {
  measure(geometry);
  geometry.userData.bytes = 0;
  for (const attribute of [...Object.values(geometry.attributes), geometry.index]) {
    geometry.userData.bytes += attribute.array.byteLength;
    attribute.onUpload(forget);
  }
  return geometry;
}

// Directions and colors need only one byte per number, which saves a third of the memory.
function* bytes(numbers, count, size, signed) {
  const array = signed ? new Int8Array(count * 4) : new Uint8Array(count * 4).fill(255);
  const top = signed ? 127 : 255;
  const half = signed ? 0 : 0.5;                 // small rounding errors of directions cannot be seen
  for (let start = 0; start < count; start += PART) {
    const end = Math.min(count, start + PART);
    let from = start * size;
    for (let i = start * 4; i < end * 4; i += 4) for (let k = 0; k < size; k++) array[i + k] = numbers[from++] * top + half;
    yield;
  }
  return new THREE.BufferAttribute(array, 4, true);
}
const PART = 12000;              // points per step
// Runs all steps at once.
export function finish(steps) {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}
export const packNormals = (numbers) => bytes(numbers, numbers.length / 3, 3, true);     // in steps

// A list of numbers that keeps its memory when it is emptied. Building blocks all the time would
// otherwise leave a lot of garbage, and cleaning that up makes the picture stop for a moment.
export class Numbers {
  constructor(Type = Float32Array) { this.array = new Type(1024); this.length = 0; }

  // Makes room for more numbers. Returns the array and moves the end.
  grow(count) {
    if (this.length + count > this.array.length) {
      const bigger = new this.array.constructor(Math.max(this.array.length * 2, this.length + count));
      bigger.set(this.array.subarray(0, this.length));
      this.array = bigger;
    }
    this.length += count;
    return this.array;
  }

  copy() { return this.array.slice(0, this.length); }
}

const UP = [0, 1, 0];
const WHITE = [1, 1, 1];
const EVEN = [1, 1, 1, 1];

// Collects quads and triangles for one merged mesh. Color holds the tint and the baked shade.
export class MeshBuilder {
  constructor({ alpha = false } = {}) {
    this.p = new Numbers(); this.n = new Numbers(); this.t = new Numbers(); this.c = new Numbers(); this.i = new Numbers(Uint32Array);
    this.size = alpha ? 4 : 3;
    this.bright = false;
  }

  get empty() { return this.i.length === 0; }

  reset() {
    this.p.length = this.n.length = this.t.length = this.c.length = this.i.length = 0;
    this.bright = false;
  }

  // One corner. Returns its number.
  corner(x, y, z, normal, u, v, r, g, b, a = 1) {
    let at = this.p.length;
    const number = at / 3;
    const p = this.p.grow(3);
    p[at] = x; p[at + 1] = y; p[at + 2] = z;
    const n = this.n.grow(3);
    n[at] = normal[0]; n[at + 1] = normal[1]; n[at + 2] = normal[2];
    at = this.t.length;
    const t = this.t.grow(2);
    t[at] = u; t[at + 1] = v;
    at = this.c.length;
    const c = this.c.grow(this.size);
    c[at] = r; c[at + 1] = g; c[at + 2] = b;
    if (this.size === 4) c[at + 3] = a;
    if (r > 1 || g > 1 || b > 1) this.bright = true;       // too bright for one byte
    return number;
  }

  triangle(a, b, c) {
    const at = this.i.length;
    const i = this.i.grow(3);
    i[at] = a; i[at + 1] = b; i[at + 2] = c;
  }

  // Corners counter-clockwise from outside. uv: one pair per corner. shade: one number per corner.
  quad(a, b, c, d, normal, uv, tint = WHITE, shade = EVEN, alpha = EVEN) {
    const at = this.corner(a[0], a[1], a[2], normal, uv[0], uv[1], tint[0] * shade[0], tint[1] * shade[0], tint[2] * shade[0], alpha[0]);
    this.corner(b[0], b[1], b[2], normal, uv[2], uv[3], tint[0] * shade[1], tint[1] * shade[1], tint[2] * shade[1], alpha[1]);
    this.corner(c[0], c[1], c[2], normal, uv[4], uv[5], tint[0] * shade[2], tint[1] * shade[2], tint[2] * shade[2], alpha[2]);
    this.corner(d[0], d[1], d[2], normal, uv[6], uv[7], tint[0] * shade[3], tint[1] * shade[3], tint[2] * shade[3], alpha[3]);
    this.triangle(at, at + 1, at + 2);
    this.triangle(at, at + 2, at + 3);
  }

  // Any flat shape without dents. uvs: one pair per corner
  polygon(points, normal, uvs, tint = WHITE) {
    let first = 0;
    points.forEach((p, k) => {
      const at = this.corner(p[0], p[1], p[2], normal, uvs[k][0], uvs[k][1], tint[0], tint[1], tint[2]);
      if (k === 0) first = at;
      if (k > 1) this.triangle(first, at - 1, at);
    });
  }

  // Flat shape on the ground without dents. points: [x, z] pairs, clockwise seen from above
  sheet(points, y, scale, tint) {
    const list = points.toReversed();
    this.polygon(list.map(([x, z]) => [x, y, z]), UP, list.map(([x, z]) => [x / scale, -z / scale]), tint);
  }

  // Flat shape around a middle. points: [x, z] pairs. scale: meters per texture tile
  fan(x, z, points, y, scale, tint) {
    const at = this.corner(x, y, z, UP, x / scale, -z / scale, tint[0], tint[1], tint[2]);
    for (const [px, pz] of points) this.corner(px, y, pz, UP, px / scale, -pz / scale, tint[0], tint[1], tint[2]);
    for (let k = 0; k < points.length; k++) this.triangle(at, at + 1 + ((k + 1) % points.length), at + 1 + k);
  }

  // Flat rectangle on the ground. scale: meters per texture tile.
  floor(x0, z0, x1, z1, y, scale, tint, shade, alpha) {
    this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0],
      [x0 / scale, -z1 / scale, x1 / scale, -z1 / scale, x1 / scale, -z0 / scale, x0 / scale, -z0 / scale], tint, shade, alpha);
  }

  // Box turned around y, without its bottom. shadeLow darkens the lower edge.
  box(x, y, z, w, h, d, angle, scale, tint, shadeLow = 1, top = true) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const at = (lx, ly, lz) => [x + lx * cos + lz * sin, y + ly, z - lx * sin + lz * cos];
    const side = (nx, nz, len, px, pz) => {
      const tx = nz;
      const tz = -nx;
      const a = at(px - (tx * len) / 2, 0, pz - (tz * len) / 2);
      const b = at(px + (tx * len) / 2, 0, pz + (tz * len) / 2);
      this.quad(a, b, [b[0], y + h, b[2]], [a[0], y + h, a[2]], [nx * cos + nz * sin, 0, -nx * sin + nz * cos],
        [0, y / scale, len / scale, y / scale, len / scale, (y + h) / scale, 0, (y + h) / scale], tint, [shadeLow, shadeLow, 1, 1]);
    };
    side(0, 1, w, 0, d / 2); side(0, -1, w, 0, -d / 2); side(1, 0, d, w / 2, 0); side(-1, 0, d, -w / 2, 0);
    if (top) {
      this.quad(at(-w / 2, h, d / 2), at(w / 2, h, d / 2), at(w / 2, h, -d / 2), at(-w / 2, h, -d / 2), [0, 1, 0],
        [0, 0, w / scale, 0, w / scale, d / scale, 0, d / scale], tint);
    }
  }

  build() { return finish(this.steps()); }

  // The same in small steps, for building while driving.
  * steps() {
    const count = this.p.length / 3;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p.copy(), 3));
    g.setAttribute('normal', yield* bytes(this.n.array, count, 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(this.t.copy(), 2));
    g.setAttribute('color', this.bright ? new THREE.BufferAttribute(this.c.copy(), this.size) : yield* bytes(this.c.array, count, this.size, false));
    g.setIndex(new THREE.BufferAttribute(count > 65535 ? this.i.copy() : new Uint16Array(this.i.array.subarray(0, this.i.length)), 1));
    yield;
    return lightweight(g);
  }
}

// Fixed random numbers, so every phone sees the same city.
export function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
