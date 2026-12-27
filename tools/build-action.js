// Turns the models of step 3 (weapons, drone, police car) into small game models without words, logos or red smears.
// node tools/build-action.js               all; reads .cache/action/, writes assets/models/
// node tools/build-action.js drone         only this one: paint, zapper, thumper, drone or police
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

// size: of the colors. relief and shine: sizes of the other two pictures
async function material(doc, name, { color, data, normal, glow }, size, relief = size, shine = relief) {
  const m = doc.createMaterial(name).setMetallicFactor(1).setRoughnessFactor(1);
  const picture = async (kind, pixels, how, big = size) => setTexture(doc, `${name}-${kind}`, sharp(await image(pixels).resize(big, big, { kernel: 'lanczos3' }).png().toBuffer()), how, { quality: 180 });
  m.setBaseColorTexture(await picture('color', color, 'color'));
  m.setMetallicRoughnessTexture(await picture('data', data, 'data', shine));
  m.setNormalTexture(await picture('normal', normal, 'normal', relief));
  if (glow) m.setEmissiveTexture(await picture('glow', glow, 'color', 256)).setEmissiveFactor([1, 1, 1]);
  if (pictures) for (const [kind, pixels] of Object.entries({ color, data, normal })) await image(pixels).png().toFile(`screenshots/${name}-${kind}.png`);
  return m;
}

// All parts as one mesh. matrix: turns the source into meters, with +z in front.
// hard: may also merge corners where the picture has an edge. Fine for plain colors, not for drawings.
// rough: how far a shape with drawings may change, as a share of its size.
function join(doc, parts, m, matrix, keep, hard = true, rough = 0.016) {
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
    if (goal < count && !hard) reduceDrawn(copy, goal, rough);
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
const dropSmall = (prim, size) => keepPieces(prim, null, (low, high) => Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]) >= size);

// Keeps only the loose pieces that are wanted, by their box. node: measure where it stands, not how it is stored
function keepPieces(prim, node, wanted) {
  const position = prim.getAttribute('POSITION');
  const w = node?.getWorldMatrix() ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const p = Array.from({ length: position.getCount() }, (_, i) => { const [x, y, z] = position.getElement(i, []); return [0, 1, 2].map((k) => w[k] * x + w[k + 4] * y + w[k + 8] * z + w[k + 12]); });
  const index = [...prim.getIndices().getArray()];
  const names = new Map();
  const parent = [];
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const spot = p.map((v) => {
    const key = v.map((a) => Math.round(a * 5000)).join();
    if (!names.has(key)) names.set(key, parent.push(parent.length) - 1);
    return names.get(key);
  });
  for (let t = 0; t < index.length; t += 3) for (const k of [1, 2]) parent[find(spot[index[t + k]])] = find(spot[index[t]]);
  const box = new Map();
  spot.forEach((s, i) => {
    const root = find(s);
    if (!box.has(root)) box.set(root, [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]);
    const [low, high] = box.get(root);
    for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k], p[i][k]); high[k] = Math.max(high[k], p[i][k]); }
  });
  const keep = index.filter((_, k) => wanted(...box.get(find(spot[index[k - (k % 3)]]))));
  if (keep.length < 3) return false;
  prim.getIndices().setArray(new Uint32Array(keep));
  return true;
}

// Leaves out the triangles that cannot be seen from any side, such as the inside of a barrel. It looks at all parts
// together, from 42 directions, and draws the number of every triangle into a small picture.
function dropHidden(parts, size = 900, least = 5) {
  const tris = parts.flatMap(({ prim, node }, part) => {
    const position = prim.getAttribute('POSITION');
    const w = node.getWorldMatrix();
    const at = (i) => { const [x, y, z] = position.getElement(prim.getIndices().getScalar(i), []); return [0, 1, 2].map((k) => w[k] * x + w[k + 4] * y + w[k + 8] * z + w[k + 12]); };
    return Array.from({ length: triangles(prim) }, (_, t) => ({ part, t, p: [at(t * 3), at(t * 3 + 1), at(t * 3 + 2)], seen: 0 }));
  });
  const all = tris.flatMap(({ p }) => p);
  const [low, high] = [Math.min, Math.max].map((best) => [0, 1, 2].map((k) => all.reduce((v, q) => best(v, q[k]), all[0][k])));
  const middle = low.map((v, k) => (v + high[k]) / 2);
  const scale = (size - 4) / Math.hypot(...low.map((v, k) => high[k] - v));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let n = 0; n < 42; n++) {
    const up = 1 - (2 * n + 1) / 42;
    const flat = Math.sqrt(1 - up * up);
    const to = [Math.cos(n * 2.39996) * flat, up, Math.sin(n * 2.39996) * flat];
    const right = [to[2] / flat, 0, -to[0] / flat];
    const above = [to[1] * right[2], to[2] * right[0] - to[0] * right[2], -to[1] * right[0]];
    const depth = new Float32Array(size * size).fill(-Infinity);
    const owner = new Int32Array(size * size).fill(-1);
    tris.forEach(({ p }, number) => {
      const [a, b, c] = p.map((q) => { const v = q.map((x, k) => x - middle[k]); return [dot(v, right) * scale + size / 2, dot(v, above) * scale + size / 2, dot(v, to)]; });
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(area) < 1e-6) return;
      for (let y = Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5); y + 0.5 <= Math.max(a[1], b[1], c[1]); y++) {
        for (let x = Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5); x + 0.5 <= Math.max(a[0], b[0], c[0]); x++) {
          const u = ((b[0] - x - 0.5) * (c[1] - y - 0.5) - (c[0] - x - 0.5) * (b[1] - y - 0.5)) / area;
          const v = ((c[0] - x - 0.5) * (a[1] - y - 0.5) - (a[0] - x - 0.5) * (c[1] - y - 0.5)) / area;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const z = u * a[2] + v * b[2] + (1 - u - v) * c[2];
          const i = y * size + x;
          // Only the front of a triangle is drawn in the game, but its back still hides what is behind it.
          if (z > depth[i]) { depth[i] = z; owner[i] = area > 0 ? number : -1; }
        }
      }
    });
    for (const number of owner) if (number >= 0) tris[number].seen++;
  }
  console.log(`  ${tris.filter((one) => one.seen < least).length} of ${tris.length} triangles cannot be seen`);
  parts.forEach(({ prim }, part) => {
    const old = prim.getIndices().getArray();
    prim.getIndices().setArray(new Uint32Array(tris.filter((one) => one.part === part && one.seen >= least).flatMap(({ t }) => [old[t * 3], old[t * 3 + 1], old[t * 3 + 2]])));
  });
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

// ---------- the two guns

const mapsOf = (m, ...kinds) => Promise.all(kinds.map((kind) => (m[`get${kind}Texture`]() ? raw(m[`get${kind}Texture`]()) : null)));

// Four materials become one: every picture gets a quarter of the new one.
const QUARTERS = { MainBody: [0, 0], Handle: [1, 0], Inter: [0, 1], Scope: [1, 1] };
// Labels with words, per material: x, y, x, y in pixels of 1024
const LABELS = { MainBody: [[495, 861, 524, 899], [506, 738, 523, 783]], Handle: [[78, 253, 172, 294]] };

async function buildZapper() {
  const source = await io.read(`${DIR}/zapper.glb`);
  const parts = primsOf(source);
  // A second magazine floats next to the gun.
  for (const { prim, node } of parts) keepPieces(prim, node, (low) => low[0] < 0.35);
  dropHidden(parts);
  const maps = Object.fromEntries(['color', 'data', 'normal', 'glow'].map((kind) => [kind, Buffer.alloc(SIZE * SIZE * 3)]));
  const half = SIZE / 2;
  for (const m of new Set(parts.map((p) => p.material))) {
    const mine = parts.filter((p) => p.material === m);
    const [color, data, normal, shade, light] = await mapsOf(m, 'BaseColor', 'MetallicRoughness', 'Normal', 'Occlusion', 'Emissive');
    for (const box of LABELS[m.getName()] ?? []) for (const layer of [color, data, light]) if (layer) fill(layer, box);
    // The soft shadows between the parts are painted into the colors.
    for (let i = 0; i < color.length; i++) color[i] *= 0.7 + (0.3 * shade[i - (i % 3)]) / 255;
    const glow = light ?? Buffer.alloc(color.length);
    spread([color, data, normal, glow], used(mine.map((p) => p.prim)), 16);
    const [left, top] = QUARTERS[m.getName()].map((v) => v * half);
    for (const [kind, pixels] of Object.entries({ color, data, normal, glow })) {
      const small = await image(pixels).resize(half, half, { kernel: 'lanczos3' }).raw().toBuffer();
      for (let y = 0; y < half; y++) small.copy(maps[kind], ((top + y) * SIZE + left) * 3, y * half * 3, (y + 1) * half * 3);
    }
    for (const { prim } of mine) {
      const uv = prim.getAttribute('TEXCOORD_0').clone();
      uv.setArray(uv.getArray().map((v, i) => (Math.min(1, Math.max(0, v)) * half + [left, top][i % 2]) / SIZE));
      prim.setAttribute('TEXCOORD_0', uv);
    }
  }
  const doc = newModel();
  const m = await material(doc, 'zapper', maps, 1024, 1024, 512);
  // Zero is the middle of the gun, at the height of its body. It is 0.94 m long.
  join(doc, parts, m, scaled(0.94 / 4.63, [0, 0.45, 0.03]), () => 0.5, false, 0.012);
  await finish(doc, 'assets/models/gun-zapper-1.glb');
}

async function buildThumper() {
  const source = await io.read(`${DIR}/thumper.glb`);
  const parts = primsOf(source);
  const { material: m } = parts[0];
  const [color, data, normal] = await mapsOf(m, 'BaseColor', 'MetallicRoughness', 'Normal');
  // Letters that were pressed into the metal: a number, a word, and the cut edge of another word.
  for (const box of [[66, 42, 82, 103], [218, 879, 232, 917], [412, 27, 421, 84]]) for (const layer of [color, data, normal]) fill(layer, box);
  spread([color, data, normal], used(parts.map((p) => p.prim)), 4);
  // The thin rear sight and other tiny pieces would only flicker.
  for (const { prim, node } of parts) keepPieces(prim, node, (low, high) => !(low[1] > 1.1 && low[2] > -0.5 && high[2] < 0.5) && Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]) > 0.75);
  dropHidden(parts);
  const doc = newModel();
  const out = await material(doc, 'thumper', { color, data, normal }, 1024, 512);
  // 1.14 m long, zero is the middle.
  join(doc, parts, out, scaled(1.14 / 19.06, [0, 0.1, 1.71]), (count) => 2600 / count, false, 0.045);
  await finish(doc, 'assets/models/gun-thumper-1.glb');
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

// ---------- police car

// It is drawn like the other cars, with their picture (tools/build-cars.js), so these places must stay the same there.
// Its own pictures are not used, so every word, number, flag, badge and the film quote are gone. No plates.
const ATLAS = 2048;
const LIGHTS = [0, 0, 1024];
const TIRE = [1024, 0, 1024];
const SWATCH = { paint: 0, trim: 1, glass: 3 };
const swatch = (name) => [(1536 + SWATCH[name] * 64 + 32) / ATLAS, (1536 + 32) / ATLAS];
const tile = ([x, y, size]) => (v, axis) => ([x, y][axis] + 1 + v * (size - 2)) / ATLAS;
// Value of the lamp in a corner: the game lets them flash, see render/policeView.js.
const LAMP = { red: 0.5, blue: 1 };
const BLUE_UP = 64 / 1024;

// A copy with places in the car picture and with the color the car shader reads: red: painted, green: open to the sky, blue: lamp.
// place: from a place in its own picture to one in the car picture, or one place for all
function dressed(doc, prim, matrix, material, place, painted, shade, lamp = 0) {
  const out = copyPrimitive(doc, prim, matrix, material);
  const count = out.getAttribute('POSITION').getCount();
  const buffer = doc.getRoot().listBuffers()[0];
  const own = out.getAttribute('TEXCOORD_0').getArray();
  const uv = new Float32Array(count * 2);
  const color = new Float32Array(count * 4);
  const normal = out.getAttribute('NORMAL').getArray();
  for (let i = 0; i < count; i++) {
    uv.set(Array.isArray(place) ? place : [place(own[i * 2], 0), place(own[i * 2 + 1], 1)], i * 2);
    color.set([painted, shade ?? (normal[i * 3 + 1] < -0.5 ? 0.35 : 1), lamp, 1], i * 4);
  }
  out.getAttribute('TEXCOORD_0').setArray(uv);
  out.setAttribute('COLOR_0', doc.createAccessor().setType('VEC4').setArray(color).setBuffer(buffer));
  return out;
}

// Splits a primitive by a name for every triangle. Returns { name: primitive }.
function split(doc, prim, nameOf) {
  const lists = {};
  const index = prim.getIndices().getArray();
  for (let t = 0; t < index.length; t += 3) (lists[nameOf([index[t], index[t + 1], index[t + 2]])] ??= []).push(index[t], index[t + 1], index[t + 2]);
  return Object.fromEntries(Object.entries(lists).map(([name, list]) => {
    const part = doc.createPrimitive().setMaterial(prim.getMaterial()).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(list)).setBuffer(prim.getAttribute('POSITION').getBuffer()));
    for (const semantic of prim.listSemantics()) part.setAttribute(semantic, prim.getAttribute(semantic).clone());
    compactPrimitive(part);
    return [name, part];
  }));
}

// The color of the own picture at the middle of a triangle, and a few places around it.
function colorsOf(prim, pixels, corners) {
  const uv = prim.getAttribute('TEXCOORD_0');
  const [a, b, c] = corners.map((i) => uv.getElement(i, []));
  return [[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4], [3, 3, 0.2], [0.2, 3, 3], [3, 0.2, 3]].map((w) => {
    const sum = w[0] + w[1] + w[2];
    const [x, y] = [0, 1].map((k) => Math.min(SIZE - 1, Math.max(0, Math.floor(((a[k] * w[0] + b[k] * w[1] + c[k] * w[2]) / sum) * SIZE))));
    return [...pixels.subarray((y * SIZE + x) * 3, (y * SIZE + x) * 3 + 3)];
  });
}

function together(doc, prims, material) {
  const buffer = doc.getRoot().listBuffers()[0];
  const out = doc.createPrimitive().setMaterial(material);
  for (const [semantic, type] of [['POSITION', 'VEC3'], ['NORMAL', 'VEC3'], ['TEXCOORD_0', 'VEC2'], ['COLOR_0', 'VEC4']]) {
    out.setAttribute(semantic, doc.createAccessor().setType(type).setArray(Float32Array.from(prims.flatMap((p) => [...p.getAttribute(semantic).getArray()]))).setBuffer(buffer));
  }
  let offset = 0;
  const index = [];
  for (const p of prims) {
    for (const i of p.getIndices().getArray()) index.push(i + offset);
    offset += p.getAttribute('POSITION').getCount();
  }
  return out.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(index)).setBuffer(buffer));
}
const count = (list) => list.reduce((sum, p) => sum + triangles(p), 0);

// Fewer triangles, as long as the shape stays about the same.
function fewer(prim, target, error) {
  if (triangles(prim) <= target) return prim;
  weldPrimitive(prim);
  const [index] = MeshoptSimplifier.simplify(new Uint32Array(prim.getIndices().getArray()), prim.getAttribute('POSITION').getArray(), 3, Math.max(4, Math.floor(target)) * 3, error, ['Permissive']);
  prim.getIndices().setArray(index);
  compactPrimitive(prim);
  return prim;
}

async function buildPolice() {
  const source = await io.read(`${DIR}/police-car.glb`);
  const all = primsOf(source);
  const named = (pattern) => all.filter((p) => pattern.test(p.name));
  const { min, max } = getBounds(source.getRoot().listScenes()[0]);
  const [cx, cz] = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2];
  // The file looks along x. In the game, cars look along z and their left side is +x.
  const turn = [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, cz, 0, -cx, 1];
  const placed = (node) => times(turn, node.getWorldMatrix());

  // Left out: badges, plates, the inside (the windows are dark), and what is under the car.
  const body = all.filter((p) => p.material.getName() === 'Saba95_Bodymat');
  const windows = named(/^Saba95_(Body_Glass|Trunkdoor_glass|Windshield|Glass_)/);
  const lights = named(/Headlight|Taillights|Reverse|Brakelights|Blinkers/);
  const bar = named(/Lightbar/);
  const dark = named(/Spoiler|Bumper_(Front|Rear)_inner|Bottom|Trunkdoor_UCB|Hood_inner|Copstuff|Bullbar/);
  const wheels = named(/WheelSport/);
  // What cannot be seen from any side goes away: most of the underside.
  dropHidden([...body, ...windows, ...lights, ...bar, ...dark, ...wheels], 900, 3);

  // Words and pictures on the body, as boxes of 1024 pixels: they count as the color around them.
  const onWhite = [[405, 355, 505, 415], [490, 370, 560, 395], [420, 415, 476, 458], [470, 572, 530, 600], [470, 726, 530, 752], [580, 615, 625, 708], [400, 915, 495, 975], [488, 938, 558, 962], [418, 872, 470, 918]];
  const onBlack = [[30, 620, 50, 697], [272, 432, 305, 454], [272, 870, 305, 892], [578, 370, 610, 392], [578, 935, 610, 957], [606, 376, 690, 408], [604, 918, 690, 954], [656, 402, 712, 425], [654, 898, 710, 922], [836, 444, 908, 478], [834, 844, 904, 878], [838, 555, 894, 582], [826, 746, 884, 772]];
  const livery = await raw(body[0].material.getBaseColorTexture());
  for (const [boxes1024, value] of [[onWhite, 255], [onBlack, 0]]) for (const [x0, y0, x1, y1] of boxes1024) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) livery.fill(value, (y * SIZE + x) * 3, (y * SIZE + x) * 3 + 3);
  const glow = await raw(bar[0].material.getBaseColorTexture());

  const doc = newModel();
  const solid = doc.createMaterial('solid');
  const sorted = { white: [], black: [], glass: [], lights: [], red: [], blue: [], clear: [], dark: [] };
  for (const { prim, node } of body) {
    const copy = copyPrimitive(doc, prim, placed(node), solid);
    const parts = split(doc, copy, (corners) => (colorsOf(copy, livery, corners).filter((c) => c[0] > 128).length > 3 ? 'white' : 'black'));
    for (const [name, part] of Object.entries(parts)) sorted[name].push(part);
  }
  for (const { prim, node } of windows) sorted.glass.push(copyPrimitive(doc, prim, placed(node), solid));
  for (const { prim, node } of lights) sorted.lights.push(copyPrimitive(doc, prim, placed(node), solid));
  for (const { prim, node } of dark) sorted.dark.push(copyPrimitive(doc, prim, placed(node), solid));
  for (const { prim, node } of bar) {
    const copy = copyPrimitive(doc, prim, placed(node), solid);
    const parts = split(doc, copy, (corners) => {
      const [r, g, b] = colorsOf(copy, glow, corners).reduce((sum, c) => sum.map((v, k) => v + c[k] / 7), [0, 0, 0]);
      // All lenses are red in this picture. The ones on the right of the car become blue.
      if (!(r > 40 && r > g * 2 && r > b * 2)) return 'clear';
      const x = corners.reduce((sum, i) => sum + copy.getAttribute('POSITION').getElement(i, [])[0], 0);
      return x > 0 ? 'red' : 'blue';
    });
    for (const [name, part] of Object.entries(parts)) sorted[name].push(part);
  }

  // Black and white are reduced apart, so the line between them stays clean.
  const paint = (list, painted) => list.map((p) => dressed(doc, p, IDENTITY, solid, swatch('paint'), painted));
  const make = (share) => {
    // Fresh copies, so the model far away does not start from the close one.
    const get = (name) => sorted[name].filter((p) => triangles(p)).map((p) => copyPrimitive(doc, p, IDENTITY, solid));
    return {
      white: paint(get('white').map((p) => fewer(p, triangles(p) * share.body, share.error)), 0),
      black: paint(get('black').map((p) => fewer(p, triangles(p) * share.body, share.error)), 1),
      glass: get('glass').map((p) => dressed(doc, fewer(p, triangles(p) * share.glass, share.error * 2), IDENTITY, solid, swatch('glass'), 0)),
      lights: get('lights').map((p) => dressed(doc, fewer(p, triangles(p) * share.lights, share.error * 3), IDENTITY, solid, tile(LIGHTS), 0, 1)),
      red: get('red').map((p) => dressed(doc, fewer(p, triangles(p) * share.bar, share.error * 3), IDENTITY, solid, tile(LIGHTS), 0, 1, LAMP.red)),
      // The blue strip in the picture lies above the red one.
      blue: get('blue').map((p) => dressed(doc, fewer(p, triangles(p) * share.bar, share.error * 3), IDENTITY, solid, (v, axis) => tile(LIGHTS)(v - axis * BLUE_UP, axis), 0, 1, LAMP.blue)),
      clear: get('clear').map((p) => dressed(doc, fewer(p, triangles(p) * share.bar * 0.6, share.error * 3), IDENTITY, solid, swatch('trim'), 0, 1)),
      dark: get('dark').map((p) => dressed(doc, reduceHard(p, triangles(p) * share.dark, share.hard, ['Permissive', 'Prune']), IDENTITY, solid, swatch('trim'), 0, 0.5)),
    };
  };
  const report = (what, parts) => console.log(`  ${what}: ${Object.entries(parts).map(([name, list]) => `${name} ${count(list)}`).join(', ')}`);

  const near = make({ body: 0.47, glass: 0.45, lights: 0.3, bar: 0.6, dark: 0.07, error: 0.004, hard: 0.03 });
  const far = make({ body: 0.18, glass: 0.18, lights: 0.1, bar: 0.1, dark: 0.015, error: 0.035, hard: 0.2 });
  report('near body', near);
  report('far body', far);

  // Wheels: one for the close model, turned by the game, and four small ones in the simple model.
  const corner = ({ prim, node }) => {
    const copy = copyPrimitive(doc, prim, placed(node), solid);
    const p = copy.getAttribute('POSITION').getArray();
    const box = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    p.forEach((v, i) => { box[0][i % 3] = Math.min(box[0][i % 3], v); box[1][i % 3] = Math.max(box[1][i % 3], v); });
    return { copy, middle: box[0].map((v, i) => (v + box[1][i]) / 2), radius: (box[1][1] - box[0][1]) / 2 };
  };
  const four = wheels.map(corner);
  const first = four.find((w) => w.middle[0] > 0 && w.middle[2] > 0);
  const rear = four.find((w) => w.middle[2] < 0);
  const [wx, wy, wz] = first.middle;
  const rubber = (part) => dressed(doc, part, IDENTITY, solid, tile(TIRE), 0, 1);
  const wheel = rubber(fewer(copyPrimitive(doc, first.copy, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -wx, -wy, -wz, 1], solid), 300, 0.08));
  const small = four.map((w) => rubber(reduceHard(w.copy, 72, 0.3, ['Permissive'])));

  const add = (name, prims) => {
    const mesh = doc.createMesh(name).addPrimitive(together(doc, prims, solid));
    doc.getRoot().listScenes()[0].addChild(doc.createNode(name).setMesh(mesh));
  };
  add('near', Object.values(near).flat());
  add('far', [...Object.values(far).flat(), ...small]);
  add('wheel', [wheel]);
  await finish(doc, 'assets/models/car-police-1.glb');
  const size = max.map((v, i) => v - min[i]);
  console.log(`  config: length: ${size[0].toFixed(2)}, width: ${size[2].toFixed(2)}, height: ${size[1].toFixed(2)}, axles: [${wz.toFixed(2)}, ${rear.middle[2].toFixed(2)}], track: ${wx.toFixed(2)}, wheel: ${first.radius.toFixed(3)}`);
}
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

if (pictures) mkdirSync('screenshots', { recursive: true });
for (const [name, build] of Object.entries({ paint: buildPaint, zapper: buildZapper, thumper: buildThumper, drone: buildDrone, police: buildPolice })) if (wanted === 'all' || wanted === name) await build();
