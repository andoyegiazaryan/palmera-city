// The wheels and rear wings that he can buy for his own car, see src/data/tuning.js.
// node tools/build-parts.js        writes assets/models/parts-1.glb
//
// The wheels and the small spoiler come from the cars of Daniel Zhabotinsky (CC BY 4.0), see assets/LICENSES.md.
// The big wing is our own shape. Everything is drawn with the car pictures of tools/build-cars.js, so the places in
// them must stay the same there. The original files stay in .cache/ and are never committed.
import { copyPrimitive, finish, getBounds, io, newModel } from './lib/model.js';
import { CARS_DIR, insideTile, SOURCES } from './lib/cars.js';

const RADIUS = 0.385;                    // of the wheels of his car, see config.js
const SIZE = 2048;
const TIRE = [1024, 0, 1024];
const tile = (v, axis) => (TIRE[axis] + 1 + v * (TIRE[2] - 2)) / SIZE;
const SWATCH = { paint: 0, trim: 1 };
const swatch = (name) => [(1536 + SWATCH[name] * 64 + 32) / SIZE, (1536 + 32) / SIZE];
const POLICE = '.cache/action/police-car.glb';
// The wheels 1 to 4 that he can buy, each from one of the cars.
const WHEELS = [`${CARS_DIR}/${SOURCES.limo}.glb`, `${CARS_DIR}/${SOURCES.sedan}.glb`, POLICE, `${CARS_DIR}/${SOURCES.classic}.glb`];

const out = newModel();
const solid = out.createMaterial('solid');
const data = (type, array) => out.createAccessor().setType(type).setArray(array).setBuffer(out.getRoot().listBuffers()[0]);
const add = (name, prim) => out.getRoot().listScenes()[0].addChild(out.createNode(name).setMesh(out.createMesh(name).addPrimitive(prim)));

// From a file that looks along x to the game, where cars look along z and their left side is +x.
function turned(source) {
  const { min, max } = getBounds(source.getRoot().listScenes()[0]);
  const [cx, cz] = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2];
  const turn = [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, cz, 0, -cx, 1];
  return (m) => { const r = []; for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) r.push([0, 1, 2, 3].reduce((s, k) => s + turn[k * 4 + i] * m[c * 4 + k], 0)); return r; };
}
const boundsOf = (positions) => {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  positions.forEach((v, i) => { min[i % 3] = Math.min(min[i % 3], v); max[i % 3] = Math.max(max[i % 3], v); });
  return { min, max, middle: min.map((v, i) => (v + max[i]) / 2) };
};

// ---------- wheels: the front left one of each car, its middle at 0, scaled to the radius of his car
for (const [number, file] of WHEELS.entries()) {
  const source = await io.read(file);
  const times = turned(source);
  let front = null;
  for (const node of source.getRoot().listNodes().filter((n) => n.getMesh() && /Wh(ee|el)l|Whell/i.test(n.getName()))) {
    for (const prim of node.getMesh().listPrimitives()) {
      if (prim.getMaterial().getName() !== 'RB1c_Tire_1k') continue;
      const copy = copyPrimitive(out, prim, times(node.getWorldMatrix()), solid);
      const box = boundsOf(copy.getAttribute('POSITION').getArray());
      if (box.middle[0] > 0 && box.middle[2] > 0 && (!front || copy.getIndices().getCount() > front.copy.getIndices().getCount())) front = { copy, box };
    }
  }
  const { copy, box } = front;
  insideTile(copy);
  const scale = RADIUS / ((box.max[1] - box.min[1]) / 2);
  copy.getAttribute('POSITION').setArray(Float32Array.from(copy.getAttribute('POSITION').getArray(), (v, i) => (v - box.middle[i % 3]) * scale));
  copy.getAttribute('TEXCOORD_0').setArray(Float32Array.from(copy.getAttribute('TEXCOORD_0').getArray(), (v, i) => tile(v, i % 2)));
  const color = new Float32Array(copy.getAttribute('POSITION').getCount() * 4);
  for (let i = 0; i < color.length; i += 4) color.set([0, 1, 0, 1], i);
  copy.setAttribute('COLOR_0', data('VEC4', color));
  add(`wheel-${number + 1}`, copy);
}

// ---------- the rear deck of his car
const sports = await io.read('.cache/khronos/sports.glb');
const deckTris = [];
for (const node of sports.getRoot().listNodes().filter((n) => n.getMesh() && n.getName() === 'body')) {
  const m = node.getWorldMatrix();
  for (const prim of node.getMesh().listPrimitives()) {
    const p = prim.getAttribute('POSITION'), idx = prim.getIndices().getArray();
    const v = (i) => { const e = p.getElement(i, []); return [0, 1, 2].map((r) => m[r] * e[0] + m[4 + r] * e[1] + m[8 + r] * e[2] + m[12 + r]); };
    for (let t = 0; t < idx.length; t += 3) deckTris.push([v(idx[t]), v(idx[t + 1]), v(idx[t + 2])]);
  }
}
function deck(x, z) {
  let best = null;
  for (const [a, b, c] of deckTris) {
    const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(d) < 1e-12) continue;
    const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
    const w = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
    if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) continue;
    const y = u * a[1] + w * b[1] + (1 - u - w) * c[1];
    if (best === null || y > best) best = y;
  }
  return best;
}

// ---------- shapes of our own: every face is given as corners, painted or of the dark trim
function shape() {
  const position = [], normal = [], uv = [], color = [], index = [];
  const vertex = (p, n, name, painted) => {
    position.push(...p); normal.push(...n); uv.push(...swatch(name)); color.push(painted, 1, 0, 1);
    return position.length / 3 - 1;
  };
  const face = (points, name, out_) => {
    const [a, b, c] = points;
    const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const len = Math.hypot(...n) || 1;
    n = n.map((v) => v / len);
    const flip = out_ && n.reduce((s, v, i) => s + v * (a[i] - out_[i]), 0) < 0;
    if (flip) n = n.map((v) => -v);
    const at = points.map((p) => vertex(p, n, name, name === 'paint' ? 1 : 0));
    for (let i = 1; i + 1 < at.length; i++) index.push(at[0], at[flip ? i + 1 : i], at[flip ? i : i + 1]);
  };
  // A side view outline [z, y], with a thickness along x.
  const plate = (outline, x, thick, name) => {
    const middle = [x, outline.reduce((s, p) => s + p[1], 0) / outline.length, outline.reduce((s, p) => s + p[0], 0) / outline.length];
    for (const side of [-1, 1]) face(outline.map(([z, y]) => [x + side * thick / 2, y, z]), name, middle);
    outline.forEach(([z, y], i) => {
      const [z2, y2] = outline[(i + 1) % outline.length];
      face([[x - thick / 2, y, z], [x + thick / 2, y, z], [x + thick / 2, y2, z2], [x - thick / 2, y2, z2]], name, middle);
    });
  };
  // Cross sections [z, y] at places along x, joined smoothly along their outline.
  const sweep = (sections, name) => {
    const painted = name === 'paint' ? 1 : 0;
    const rings = sections.map(({ x, outline }) => outline);
    const n = rings[0].length;
    const normals = rings.map((ring) => ring.map((_, i) => {
      const [za, ya] = ring[(i + n - 1) % n], [zb, yb] = ring[(i + 1) % n];
      const v = [zb - za, yb - ya];
      const l = Math.hypot(...v) || 1;
      return [v[0] / l, v[1] / l];
    }));
    // Which way round the outline goes, to turn the normals outwards.
    const area = rings[0].reduce((s, [z, y], i) => { const [z2, y2] = rings[0][(i + 1) % n]; return s + z * y2 - z2 * y; }, 0);
    const turnOut = area > 0 ? 1 : -1;
    const at = sections.map(({ x, outline }, r) => outline.map(([z, y], i) => vertex([x, y, z], [0, -turnOut * normals[r][i][0], turnOut * normals[r][i][1]], name, painted)));
    for (let r = 0; r + 1 < at.length; r++) {
      for (let i = 0; i < n; i++) {
        const [a, b, c, d] = [at[r][i], at[r][(i + 1) % n], at[r + 1][(i + 1) % n], at[r + 1][i]];
        for (const t of [[a, b, c], [a, c, d]]) {
          const [p, q, s] = t.map((j) => [position[j * 3], position[j * 3 + 1], position[j * 3 + 2]]);
          const u = q.map((v, k) => v - p[k]), w = s.map((v, k) => v - p[k]);
          const g = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
          const facing = g.reduce((sum, v, k) => sum + v * normal[t[0] * 3 + k], 0);
          index.push(...(facing >= 0 ? t : [t[0], t[2], t[1]]));
        }
      }
    }
    for (const [r, x] of [[0, -1], [at.length - 1, 1]]) face(rings[r].map(([z, y]) => [sections[r].x, y, z]), name, [sections[r].x - x, rings[r][0][1], rings[r][0][0]]);
  };
  const prim = () => out.createPrimitive().setMaterial(solid).setIndices(data('SCALAR', new Uint32Array(index)))
    .setAttribute('POSITION', data('VEC3', new Float32Array(position))).setAttribute('NORMAL', data('VEC3', new Float32Array(normal)))
    .setAttribute('TEXCOORD_0', data('VEC2', new Float32Array(uv))).setAttribute('COLOR_0', data('VEC4', new Float32Array(color)));
  return { face, plate, sweep, prim };
}

// A NACA four digit profile turned over, for a wing that presses down. Leading edge at z = front, going back (-z).
function airfoil({ chord, thick = 0.12, camber = 0.05, angle = 9, z, y, points = 14 }) {
  const a = (angle * Math.PI) / 180;
  const half = (t) => 5 * thick * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1036 * t ** 4);
  const mean = (t) => { const p = 0.4; return t < p ? (camber / (p * p)) * (2 * p * t - t * t) : (camber / ((1 - p) ** 2)) * (1 - 2 * p + 2 * p * t - t * t); };
  const at = (t, side) => {
    const yy = -(mean(t) + side * half(t)) * chord;           // turned over
    const back = t * chord;
    return [z - (back * Math.cos(a) - yy * Math.sin(a)), y + back * Math.sin(a) + yy * Math.cos(a)];
  };
  const ts = Array.from({ length: points }, (_, i) => (1 - Math.cos((Math.PI * i) / (points - 1))) / 2);
  return [...ts.map((t) => at(t, 1)), ...ts.slice(1, -1).reverse().map((t) => at(t, -1))];
}

// ---------- the big wing
// Corners of a closed outline, rounded: each corner is cut twice.
function round(points, times = 2) {
  for (let k = 0; k < times; k++) {
    points = points.flatMap((p, i) => {
      const q = points[(i + 1) % points.length];
      return [0.25, 0.75].map((t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    });
  }
  return points;
}
// footZ: where the middle of the supports stands on the deck.
function wing(name, { span, chord, height, z, strutX, footZ, plateH, painted, plates }) {
  const s = shape();
  const y = deck(strutX, z - chord * 0.45) + height;
  const xs = [-span / 2, -span * 0.3, 0, span * 0.3, span / 2];
  s.sweep(xs.map((x) => ({ x, outline: airfoil({ chord, z, y, thick: 0.14 }) })), painted ? 'paint' : 'trim');
  const tail = z - chord, mid = z - chord * 0.5;
  for (const side of [-1, 1]) {
    // End plates: low at the front, swept up to the back, rounded.
    const h = plateH;
    s.plate(round([[z + 0.035, y - h * 0.12], [mid + 0.04, y + h * 0.3], [tail - 0.03, y + h * 0.62], [tail - 0.07, y + h * 0.5], [tail - 0.035, y - h * 0.3], [mid, y - h * 0.42], [z + 0.01, y - h * 0.34]]), side * (span / 2 + 0.007), 0.012, plates);
    // Supports: two blades that sweep back from the deck to under the wing, on small feet.
    const x = side * strutX;
    const low = (zz) => deck(x, zz) - 0.008;
    const foot = footZ;
    const top = y - chord * 0.07;
    const steps = 6;
    const front = [], back = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const bend = Math.sin((t * Math.PI) / 2);              // upright at the foot, leaning back towards the top
      const f = foot + 0.075 + (mid + 0.035 - foot - 0.075) * t * bend;
      const r = foot - 0.065 + (mid - 0.045 - foot + 0.065) * t * bend;
      front.push([f, low(foot + 0.075) + (top - low(foot + 0.075)) * t]);
      back.push([r, low(foot - 0.065) + (top - low(foot - 0.065)) * t]);
    }
    for (let i = 0; i < steps; i++) s.plate([front[i], front[i + 1], back[i + 1], back[i]], x, 0.018, 'trim');
    // The foot lies on the deck, which is curved here: piece by piece, a little sunk into it.
    const pieces = 8;
    const along = Array.from({ length: pieces + 1 }, (_, i) => foot - 0.09 + (0.19 * i) / pieces);
    const height = (i) => (i === 0 || i === pieces ? 0.012 : 0.024);
    for (let i = 0; i < pieces; i++) {
      const [z1, z2] = [along[i], along[i + 1]];
      s.plate([[z1, deck(x, z1) - 0.012], [z2, deck(x, z2) - 0.012], [z2, deck(x, z2) + height(i + 1)], [z1, deck(x, z1) + height(i)]], x, 0.044, 'trim');
    }
  }
  add(name, s.prim());
}

// ---------- wing 1, the small one: the spoiler of the police car, painted like his car. Its legs stand 42 cm from
// the middle: farther out there is a slot in the deck beside the rear window.
{
  const source = await io.read(POLICE);
  const node = source.getRoot().listNodes().find((n) => n.getMesh() && /Spoiler/.test(n.getName()));
  const copy = copyPrimitive(out, node.getMesh().listPrimitives()[0], turned(source)(node.getWorldMatrix()), solid);
  const p = copy.getAttribute('POSITION').getArray();
  const { min, middle } = boundsOf(p);
  const stand = deck(0.42, -1.7) - 0.02;
  const placed = Float32Array.from(p, (v, i) => (i % 3 === 0 ? (v - middle[0]) * 0.84 : i % 3 === 1 ? v - min[1] + stand : v - min[2] - 1.93));
  // The feet reach down to the deck.
  for (let i = 0; i < placed.length; i += 3) {
    if (placed[i + 1] > stand + 0.04) continue;
    const under = deck(placed[i], placed[i + 2]);
    if (under !== null) placed[i + 1] = Math.min(placed[i + 1], under - 0.008);
  }
  copy.getAttribute('POSITION').setArray(placed);
  const color = new Float32Array((p.length / 3) * 4), uv = new Float32Array((p.length / 3) * 2);
  for (let i = 0; i < p.length / 3; i++) { color.set([1, 1, 0, 1], i * 4); uv.set(swatch('paint'), i * 2); }
  copy.getAttribute('TEXCOORD_0').setArray(uv);
  copy.setAttribute('COLOR_0', data('VEC4', color));
  add('wing-1', copy);
}

// ---------- wing 2, the big one
wing('wing-2', { span: 1.56, chord: 0.31, height: 0.25, z: -1.66, strutX: 0.42, footZ: -1.75, plateH: 0.14, painted: true, plates: 'trim' });

await finish(out, 'assets/models/parts-1.glb');
