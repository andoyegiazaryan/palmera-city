import * as THREE from 'three';

function forget() { this.array = null; }

// Drops the numbers in normal memory as soon as the graphics chip has its own copy.
export function lightweight(geometry) {
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  for (const attribute of [...Object.values(geometry.attributes), geometry.index]) attribute.onUpload(forget);
  return geometry;
}

// Collects quads and triangles for one merged mesh. Color holds the tint and the baked shade.
export class MeshBuilder {
  constructor({ alpha = false } = {}) {
    this.p = []; this.n = []; this.t = []; this.c = []; this.i = []; this.size = alpha ? 4 : 3;
  }

  // Corners counter-clockwise from outside. uv: one pair per corner. shade: one number per corner.
  quad(a, b, c, d, normal, uv, tint = [1, 1, 1], shade = [1, 1, 1, 1], alpha = [1, 1, 1, 1]) {
    const at = this.p.length / 3;
    this.p.push(...a, ...b, ...c, ...d);
    for (let k = 0; k < 4; k++) {
      this.n.push(normal[0], normal[1], normal[2]);
      this.c.push(tint[0] * shade[k], tint[1] * shade[k], tint[2] * shade[k]);
      if (this.size === 4) this.c.push(alpha[k]);
    }
    this.t.push(...uv);
    this.i.push(at, at + 1, at + 2, at, at + 2, at + 3);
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

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, this.size));
    g.setIndex(this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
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
