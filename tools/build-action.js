// Turns the models of step 3 (weapons, drone) into small game models without words, logos or red smears.
// node tools/build-action.js               all; reads .cache/action/, writes assets/models/
// node tools/build-action.js drone         only this one
// node tools/build-action.js all pictures  also writes the cleaned pictures to screenshots/, to check them
//
// The original files stay in .cache/ and are never committed.
import { mkdirSync } from 'node:fs';
import { compactPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { copyPrimitive, finish, getBounds, io, newModel, reduce, reduceHard, setTexture, sharp, triangles, weldPrimitive } from './lib/model.js';

const DIR = '.cache/action';
const SIZE = 1024;                           // all pictures are cleaned at this size
const [wanted = 'all', pictures] = process.argv.slice(2);

const raw = async (texture) => sharp(Buffer.from(texture.getImage())).resize(SIZE, SIZE).removeAlpha().raw().toBuffer();
const image = (data) => sharp(data, { raw: { width: SIZE, height: SIZE, channels: 3 } });

// Marks every pixel that a triangle uses, and one more around it.
function used(prims) {
  const mark = new Uint8Array(SIZE * SIZE);
  for (const prim of prims) {
    const uv = prim.getAttribute('TEXCOORD_0');
    const index = prim.getIndices();
    const at = (i) => uv.getElement(index.getScalar(i), []).map((v) => v * SIZE);
    for (let t = 0; t < index.getCount(); t += 3) {
      const [a, b, c] = [at(t), at(t + 1), at(t + 2)];
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(area) < 1e-9) continue;
      const low = (k) => Math.max(0, Math.floor(Math.min(a[k], b[k], c[k])));
      const high = (k) => Math.min(SIZE - 1, Math.ceil(Math.max(a[k], b[k], c[k])));
      for (let y = low(1); y <= high(1); y++) {
        for (let x = low(0); x <= high(0); x++) {
          const [px, py] = [x + 0.5, y + 0.5];
          const u = ((b[0] - px) * (c[1] - py) - (c[0] - px) * (b[1] - py)) / area;
          const v = ((c[0] - px) * (a[1] - py) - (a[0] - px) * (c[1] - py)) / area;
          if (u >= -0.02 && v >= -0.02 && 1 - u - v >= -0.02) mark[y * SIZE + x] = 1;
        }
      }
    }
  }
  return mark;
}

// Colors grow over the edge of their area, so smaller versions of the picture have no dark seams.
function spread(layers, mark, steps = 10) {
  let edge = mark;
  for (let n = 0; n < steps; n++) {
    const next = edge.slice();
    for (let y = 1; y < SIZE - 1; y++) {
      for (let x = 1; x < SIZE - 1; x++) {
        const i = y * SIZE + x;
        if (edge[i]) continue;
        const from = [i - 1, i + 1, i - SIZE, i + SIZE].find((k) => edge[k]);
        if (from === undefined) continue;
        for (const data of layers) for (let c = 0; c < 3; c++) data[i * 3 + c] = data[from * 3 + c];
        next[i] = 1;
      }
    }
    edge = next;
  }
}

// Bad pixels, and the blurred edge around them, get the colors of the good pixels next to them.
function repair(layers, all, bad, keep) {
  const good = new Uint8Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      let near = false;
      for (let b = Math.max(0, y - 2); b <= Math.min(SIZE - 1, y + 2) && !near; b++) for (let a = Math.max(0, x - 2); a <= Math.min(SIZE - 1, x + 2); a++) if (bad[b * SIZE + a]) { near = true; break; }
      const i = y * SIZE + x;
      good[i] = all[i] && (!near || keep(i)) ? 1 : 0;
    }
  }
  let left = [];
  for (let i = 0; i < SIZE * SIZE; i++) if (all[i] && !good[i]) left.push(i);
  while (left.length) {
    const done = [];
    for (const i of left) {
      const from = [i - 1, i + 1, i - SIZE, i + SIZE].filter((k) => good[k] && !keep(k));
      if (!from.length) continue;
      for (const data of layers) for (let c = 0; c < 3; c++) data[i * 3 + c] = from.reduce((s, k) => s + data[k * 3 + c], 0) / from.length;
      done.push(i);
    }
    if (!done.length) break;
    for (const i of done) good[i] = 1;
    left = left.filter((i) => !good[i]);
  }
  // Whole areas without one good pixel become plain gray metal.
  for (const i of left) { layers[0].fill(92, i * 3, i * 3 + 3); layers[1].set([255, 150, 0], i * 3); }
}

const primsOf = (doc) => doc.getRoot().listNodes().filter((n) => n.getMesh()).flatMap((n) => n.getMesh().listPrimitives().map((prim) => ({ prim, node: n, name: n.getName(), material: prim.getMaterial() })));
const inBox = (x, y, [x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
// Boxes were read from a picture of 1800 pixels.
const boxes = (list) => list.map((box) => box.map((v) => (v * SIZE) / 1800));

// Fills a box with the usual color around it.
function fill(data, box) {
  const [x0, y0, x1, y1] = box.map(Math.round);
  const around = [[], [], []];
  for (let y = y0 - 3; y <= y1 + 3; y++) for (let x = x0 - 3; x <= x1 + 3; x++) if (!inBox(x, y, [x0, y0, x1, y1])) for (let c = 0; c < 3; c++) around[c].push(data[(y * SIZE + x) * 3 + c]);
  const usual = around.map((list) => list.sort((a, b) => a - b)[list.length >> 1]);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) data.set(usual, (y * SIZE + x) * 3);
}

async function material(doc, name, { color, data, normal, glow }, size) {
  const m = doc.createMaterial(name).setMetallicFactor(1).setRoughnessFactor(1);
  const picture = async (kind, pixels, how, big = size) => setTexture(doc, `${name}-${kind}`, sharp(await image(pixels).resize(big, big, { kernel: 'lanczos3' }).png().toBuffer()), how, { quality: 180 });
  m.setBaseColorTexture(await picture('color', color, 'color'));
  m.setMetallicRoughnessTexture(await picture('data', data, 'data'));
  m.setNormalTexture(await picture('normal', normal, 'normal'));
  if (glow) m.setEmissiveTexture(await picture('glow', glow, 'color', size / 2)).setEmissiveFactor([1, 1, 1]);
  if (pictures) for (const [kind, pixels] of Object.entries({ color, normal })) await image(pixels).png().toFile(`screenshots/${name}-${kind}.png`);
  return m;
}

// All parts as one mesh. matrix: turns the source into meters, with +z in front.
// hard: may also merge corners where the picture has an edge. Fine for plain colors, not for drawings.
function join(doc, parts, m, matrix, keep, hard = true) {
  const mesh = doc.createMesh(m.getName());
  const buffer = doc.getRoot().listBuffers()[0];
  const lists = { POSITION: [], NORMAL: [], TEXCOORD_0: [] };
  const index = [];
  let offset = 0;
  for (const { prim, node } of parts) {
    const copy = copyPrimitive(doc, prim, times(matrix, node.getWorldMatrix()), m);
    weldPrimitive(copy);
    if (!hard && !dropSmall(copy, 0.042)) { copy.dispose(); continue; }
    const count = triangles(copy);
    const goal = Math.max(8, Math.round(count * keep(count)));
    if (goal < count && !hard) reduceDrawn(copy, goal, 0.016);
    if (goal < count && hard && count > 60) reduce(copy, goal, 0.012);
    if (hard && triangles(copy) > goal * 1.25) reduceHard(copy, goal, 0.16, ['Permissive']);
    for (const [name, list] of Object.entries(lists)) for (const v of copy.getAttribute(name).getArray()) list.push(v);
    for (const i of copy.getIndices().getArray()) index.push(i + offset);
    offset += copy.getAttribute('POSITION').getCount();
    copy.dispose();
  }
  const out = doc.createPrimitive().setMaterial(m).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(index)).setBuffer(buffer));
  for (const [name, list] of Object.entries(lists)) out.setAttribute(name, doc.createAccessor().setType(name === 'TEXCOORD_0' ? 'VEC2' : 'VEC3').setArray(new Float32Array(list)).setBuffer(buffer));
  doc.getRoot().listScenes()[0].addChild(doc.createNode(m.getName()).setMesh(mesh.addPrimitive(out)));
}
// Leaves out loose pieces that are smaller than this, such as screws. size in meters
function dropSmall(prim, size) {
  const p = prim.getAttribute('POSITION').getArray();
  const index = [...prim.getIndices().getArray()];
  const names = new Map();
  const parent = [];
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const spot = Array.from({ length: p.length / 3 }, (_, i) => {
    const key = [0, 1, 2].map((k) => Math.round(p[i * 3 + k] * 5000)).join();
    if (!names.has(key)) names.set(key, parent.push(parent.length) - 1);
    return names.get(key);
  });
  for (let t = 0; t < index.length; t += 3) for (const k of [1, 2]) parent[find(spot[index[t + k]])] = find(spot[index[t]]);
  const box = new Map();
  spot.forEach((s, i) => {
    const root = find(s);
    if (!box.has(root)) box.set(root, [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
    const b = box.get(root);
    for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], p[i * 3 + k]); b[k + 3] = Math.max(b[k + 3], p[i * 3 + k]); }
  });
  const big = (i) => { const b = box.get(find(spot[i])); return Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) >= size; };
  const keep = index.filter((_, k) => big(index[k - (k % 3)]));
  if (keep.length < 3) return false;
  prim.getIndices().setArray(new Uint32Array(keep));
  return true;
}

// Fewer triangles for things with drawings on them: corners may merge, but never where the picture has an edge.
function reduceDrawn(prim, target, error) {
  const p = prim.getAttribute('POSITION').getArray();
  const uv = prim.getAttribute('TEXCOORD_0').getArray();
  const first = new Map();
  const edge = new Set();
  const key = (i) => [0, 1, 2].map((k) => Math.round(p[i * 3 + k] * 20000)).join();
  const count = p.length / 3;
  for (let i = 0; i < count; i++) {
    const k = key(i);
    if (!first.has(k)) first.set(k, i);
    else if (Math.hypot(uv[i * 2] - uv[first.get(k) * 2], uv[i * 2 + 1] - uv[first.get(k) * 2 + 1]) > 0.0005) edge.add(k);
  }
  const lock = Uint8Array.from({ length: count }, (_, i) => (edge.has(key(i)) ? 2 : 0));        // 2: protect the edge
  const [index] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(prim.getIndices().getArray()), new Float32Array(p), 3, new Float32Array(uv), 2, [1.5, 1.5], lock, Math.floor(target) * 3, error, ['Permissive']);
  prim.getIndices().setArray(index);
  compactPrimitive(prim);
}

const times = (a, b) => Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + a[k * 4 + (i % 4)] * b[(i >> 2) * 4 + k], 0));
const scaled = (s, [x, y, z]) => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, -x * s, -y * s, -z * s, 1];

// ---------- paint blaster

// The face at the front stays. Everything else that was painted on is replaced by splashes.
const FACE = boxes([[312, 270, 508, 386], [278, 388, 472, 486], [0, 718, 197, 820], [716, 793, 890, 946], [228, 1256, 423, 1372]]);
const PAINTS = ['#00a8c6', '#e5007e', '#ff8a00', '#8bc400', '#ffd400', '#7a3fd0'];

// Paint splashes for the whole picture. The numbers only look random, so the result is always the same.
function splashes() {
  let seed = 11;
  const next = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let svg = '';
  for (let i = 0; i < 230; i++) {
    const [x, y, r] = [next() * SIZE, next() * SIZE, 8 + next() * 20];
    const color = PAINTS[Math.floor(next() * PAINTS.length)];
    const dot = (a, far, size) => `<circle fill="${color}" cx="${(x + Math.cos(a) * far).toFixed(1)}" cy="${(y + Math.sin(a) * far).toFixed(1)}" r="${size.toFixed(1)}"/>`;
    svg += dot(0, 0, r * 0.8);
    // Lumps around the edge, and some drops that flew farther.
    for (let k = 0; k < 9; k++) svg += dot(k * 0.7 + next() * 0.5, r * (0.55 + next() * 0.3), r * (0.22 + next() * 0.2));
    for (let k = 0; k < 6; k++) svg += dot(next() * 6.3, r * (1.15 + next() * 0.9), 0.8 + next() * r * 0.13);
  }
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">${svg}</svg>`)).ensureAlpha().raw().toBuffer();
}

async function buildPaint() {
  const source = await io.read(`${DIR}/paint.glb`);
  const parts = primsOf(source);
  // Nine materials share one layout, so their pictures fit into one.
  const [color, data, normal] = [Buffer.alloc(SIZE * SIZE * 3), Buffer.alloc(SIZE * SIZE * 3), Buffer.alloc(SIZE * SIZE * 3)];
  const all = new Uint8Array(SIZE * SIZE);
  for (const m of new Set(parts.map((p) => p.material))) {
    const mark = used(parts.filter((p) => p.material === m).map((p) => p.prim));
    const [c, d, n] = await Promise.all([m.getBaseColorTexture(), m.getMetallicRoughnessTexture(), m.getNormalTexture()].map(raw));
    for (let i = 0; i < SIZE * SIZE; i++) {
      if (!mark[i]) continue;
      all[i] = 1;
      for (let k = 0; k < 3; k++) { color[i * 3 + k] = c[i * 3 + k]; data[i * 3 + k] = d[i * 3 + k]; normal[i * 3 + k] = n[i * 3 + k]; }
    }
  }
  // The word on the black cover: the same pattern from a place without letters. Also in the relief.
  const word = [430, 1752, 566, 1773].map((v) => Math.round((v * SIZE) / 1800));
  for (const layer of [color, data, normal]) {
    for (let y = word[1]; y <= word[3]; y++) for (let x = word[0]; x <= word[2]; x++) for (let c = 0; c < 3; c++) layer[(y * SIZE + x) * 3 + c] = layer[(y * SIZE + x + 96) * 3 + c];
  }
  const chalk = boxes([[1466, 890, 1766, 936], [1514, 1535, 1766, 1562], [80, 78, 140, 128], [742, 286, 1048, 310]]);
  const smile = boxes([[1312, 1590, 1432, 1696]])[0];
  const face = (i) => FACE.some((box) => inBox(i % SIZE, Math.floor(i / SIZE), box));
  const bad = new Uint8Array(SIZE * SIZE);
  let red = 0;
  for (let i = 0; i < SIZE * SIZE; i++) {
    if (!all[i] || face(i)) continue;
    const [x, y] = [i % SIZE, Math.floor(i / SIZE)];
    const [r, g, b] = color.subarray(i * 3, i * 3 + 3);
    const smear = r - g > 7 && r < 165 && g < 100 && Math.abs(g - b) < 24;
    if (smear) red++;
    const blue = b - g > 14 && b - r > 14 && !(g > 60 && r < 50);          // but not the glass
    const pink = r - g > 24 && b - g > -70 && r > 90 && !(r > 170 && Math.abs(g - b) < 22);   // but not the red switch
    if (smear || blue || pink || inBox(x, y, smile) || (r > 118 && chalk.some((box) => inBox(x, y, box)))) bad[i] = 1;
  }
  console.log(`  ${red} pixels of red smears replaced`);
  repair([color, data], all, bad, face);

  const paint = await splashes();
  const soft = await image(Buffer.from(color)).blur(2.5).raw().toBuffer();
  for (let i = 0; i < SIZE * SIZE; i++) {
    if (!all[i] || face(i)) continue;
    let [r, g, b] = color.subarray(i * 3, i * 3 + 3);
    const yellow = g > 110 && b < 80;
    if (yellow) [r, g, b] = [Math.min(255, r * 1.3), Math.min(255, g * 1.2), b];
    // Splashes only on the gray and yellow body, not on black, metal and glass.
    const [sr, sg, sb] = soft.subarray(i * 3, i * 3 + 3);
    const cover = yellow || (Math.max(sr, sg, sb) - Math.min(sr, sg, sb) < 40 && sr > 66 && sr < 150) ? paint[i * 4 + 3] / 255 : 0;
    if (cover > 0) {
      [r, g, b] = [r, g, b].map((v, c) => v + (paint[i * 4 + c] - v) * cover);
      data[i * 3 + 1] += (85 - data[i * 3 + 1]) * cover;
      data[i * 3 + 2] *= 1 - cover;
    }
    color.set([r, g, b], i * 3);
  }
  spread([color, data, normal], all);
  const doc = newModel();
  const m = await material(doc, 'paint', { color, data, normal }, 512);
  const { min, max } = getBounds(source.getRoot().listScenes()[0]);
  // The face looks along +z. Zero is the middle of the tube.
  join(doc, parts, m, scaled(1.12 / (max[2] - min[2]), min.map((v, i) => (v + max[i]) / 2)), () => 0.36, false);
  await finish(doc, 'assets/models/gun-paint-1.glb');
}

// ---------- drone

async function buildDrone() {
  const source = await io.read(`${DIR}/drone.glb`);
  const parts = primsOf(source).filter((p) => !/^antennatwo|^antenna_low/.test(p.name) || !tall(p));
  const { material: m } = parts[0];
  const [color, data, normal, glow] = await Promise.all([m.getBaseColorTexture(), m.getMetallicRoughnessTexture(), m.getNormalTexture(), m.getEmissiveTexture()].map(raw));
  // Words and logos, in the colors and in the relief.
  for (const box of boxes([[52, 488, 98, 574], [44, 1056, 84, 1274], [1448, 268, 1566, 289], [320, 586, 352, 622], [1392, 1624, 1446, 1670]])) for (const layer of [color, data, normal]) fill(layer, box);
  spread([color, data, normal, glow], used(parts.map((p) => p.prim)));
  const doc = newModel();
  const out = await material(doc, 'drone', { color, data, normal, glow }, 512);
  const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const { node } of parts) { const b = getBounds(node); for (let k = 0; k < 3; k++) { bounds.min[k] = Math.min(bounds.min[k], b.min[k]); bounds.max[k] = Math.max(bounds.max[k], b.max[k]); } }
  const wide = Math.max(bounds.max[0] - bounds.min[0], bounds.max[2] - bounds.min[2]);
  join(doc, parts, out, scaled(1.05 / wide, bounds.min.map((v, k) => (v + bounds.max[k]) / 2)), (count) => (count > 300 ? 0.09 : count > 100 ? 0.15 : 0.28));
  await finish(doc, 'assets/models/drone-1.glb');
}
// The long antenna would be most of the drone's height.
function tall({ node }) {
  const { min, max } = getBounds(node);
  return max[1] - min[1] > 1;
}

if (pictures) mkdirSync('screenshots', { recursive: true });
for (const [name, build] of Object.entries({ paint: buildPaint, drone: buildDrone })) if (wanted === 'all' || wanted === name) await build();
