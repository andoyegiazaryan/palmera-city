// Turns the models of step 3 (weapons, drone, police car) into small game models without words, logos or red smears.
// Also makes the thief from a Microsoft Rocketbox person, and the moves of the fist fight.
// node tools/build-action.js               all; reads .cache/action/ and .cache/rocketbox/, writes assets/models/
// node tools/build-action.js drone         only this one: paint, zapper, thumper, drone, police, thief or fight
// node tools/build-action.js all pictures  also writes the cleaned pictures to screenshots/, to check them
//
// The original files stay in .cache/ and are never committed.
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { compactPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import * as THREE from 'three';
import { TGALoader } from 'three/examples/jsm/loaders/TGALoader.js';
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

// ---------- people of Microsoft Rocketbox: the thief and the fist fight

const ROCKETBOX = '.cache/rocketbox';
const CM = 0.01;
// Bones that move in the game: [name, parent]. The same as in build-people.js.
const SIDES = (s) => [
  [`${s}_Clavicle`, 'Neck'], [`${s}_UpperArm`, `${s}_Clavicle`], [`${s}_Forearm`, `${s}_UpperArm`], [`${s}_Hand`, `${s}_Forearm`],
  [`${s}_Thigh`, 'Spine'], [`${s}_Calf`, `${s}_Thigh`], [`${s}_Foot`, `${s}_Calf`], [`${s}_Toe0`, `${s}_Foot`],
];
const BONES = [['Root', null], ['Pelvis', 'Root'], ['Spine', 'Pelvis'], ['Spine1', 'Spine'], ['Spine2', 'Spine1'], ['Neck', 'Spine2'], ['Head', 'Neck'], ...SIDES('L'), ...SIDES('R')];
const NAMES = BONES.map(([name]) => name);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const boneName = (name, prefix = 'Bip01') => (name === prefix ? 'Root' : name.replace(`${prefix}_`, ''));
const rad = (degrees) => (degrees * Math.PI) / 180;

async function readFbx(file) {
  // The FBX loader wants to load pictures like a browser. They are read separately.
  globalThis.window ??= globalThis;
  globalThis.document ??= { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(_) {} }) };
  const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
  const b = await readFile(`${ROCKETBOX}/${file}`);
  const scene = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '');
  scene.updateMatrixWorld(true);
  return scene;
}
async function tga(file) {
  const b = await readFile(file);
  return new TGALoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
}
// One picture of a Rocketbox clip: { turns: { bone: quaternion }, place: the root in meters }
async function still(clip, at) {
  const scene = await readFbx(`animations/${clip}.max.fbx`);
  const [{ tracks }] = scene.animations;
  const turns = {};
  for (const t of tracks) if (t.name.endsWith('.quaternion')) turns[boneName(t.name.split('.')[0])] = Q().fromArray(t.values, at * 4);
  const root = tracks.find((t) => t.name === 'Bip01.position');
  return { turns, place: V().fromArray(root.values, at * 3).multiplyScalar(CM) };
}

// Fingers 2 to 5 close into the hand, the thumb lies across them.
function closeHands(scene) {
  const find = (name) => scene.getObjectByName(`Bip01_${name}`);
  const at = (bone) => bone.getWorldPosition(V());
  for (const side of ['L', 'R']) {
    const across = at(find(`${side}_Finger4`)).sub(at(find(`${side}_Finger1`))).normalize();
    const curl = (bone, angle) => {
      const parent = bone.parent.getWorldQuaternion(Q());
      bone.quaternion.premultiply(parent.clone().invert().multiply(Q().setFromAxisAngle(across, angle)).multiply(parent));
      scene.updateMatrixWorld(true);
    };
    // The way that brings the tip of the middle finger to the base of the thumb.
    const tip = () => at(find(`${side}_Finger22`)).distanceTo(at(find(`${side}_Finger0`)));
    const open = find(`${side}_Finger2`).quaternion.clone();
    curl(find(`${side}_Finger2`), 0.8);
    const one = tip();
    find(`${side}_Finger2`).quaternion.copy(open);
    scene.updateMatrixWorld(true);
    curl(find(`${side}_Finger2`), -0.8);
    const sign = tip() < one ? -1 : 1;
    find(`${side}_Finger2`).quaternion.copy(open);
    scene.updateMatrixWorld(true);
    for (let n = 1; n <= 4; n++) {
      curl(find(`${side}_Finger${n}`), sign * rad(72));
      curl(find(`${side}_Finger${n}1`), sign * rad(88));
      curl(find(`${side}_Finger${n}2`), sign * rad(60));
    }
    // The thumb lies across the closed fingers. The places are in the frame of the hand, in centimeters.
    const hand = find(`${side}_Hand`);
    const z = side === 'L' ? -1 : 1;
    const aim = (bone, way, x, y, out) => {
      const want = hand.localToWorld(V(x, y, out * z)).sub(at(bone)).normalize();
      const parent = bone.parent.getWorldQuaternion(Q());
      bone.quaternion.premultiply(parent.clone().invert().multiply(Q().setFromUnitVectors(way.normalize(), want)).multiply(parent));
      scene.updateMatrixWorld(true);
    };
    const to = (from, next) => at(find(`${side}_${next}`)).sub(at(find(`${side}_${from}`)));
    aim(find(`${side}_Finger0`), to('Finger0', 'Finger01'), 5.4, 2.6, 4.4);
    aim(find(`${side}_Finger01`), to('Finger01', 'Finger02'), 7.5, 3.9, 3.8);
    const last = find(`${side}_Finger02`);
    aim(last, V(1, 0, 0).applyQuaternion(last.getWorldQuaternion(Q())), 9.2, 4.6, 2.2);
  }
}

// For every pixel of a picture: where on the body it is (in cm), and a number from each corner. null: not used.
function places(mesh, group, size, of) {
  const g = mesh.geometry;
  const map = new Array(size * size).fill(null);
  const corner = (v) => {
    const p = mesh.applyBoneTransform(v, V().fromBufferAttribute(g.attributes.position, v)).applyMatrix4(mesh.matrixWorld);
    return { x: g.attributes.uv.getX(v) * size, y: (1 - g.attributes.uv.getY(v)) * size, p, extra: of(v, p) };
  };
  for (const { start, count, materialIndex } of g.groups) {
    if (materialIndex !== group) continue;
    for (let t = start; t < start + count; t += 3) {
      const [a, b, c] = [corner(t), corner(t + 1), corner(t + 2)];
      const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
      if (Math.abs(area) < 1e-9) continue;
      for (let y = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))); y <= Math.min(size - 1, Math.ceil(Math.max(a.y, b.y, c.y))); y++) {
        for (let x = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))); x <= Math.min(size - 1, Math.ceil(Math.max(a.x, b.x, c.x))); x++) {
          const [px, py] = [x + 0.5, y + 0.5];
          const u = ((b.x - px) * (c.y - py) - (c.x - px) * (b.y - py)) / area;
          const v = ((c.x - px) * (a.y - py) - (a.x - px) * (c.y - py)) / area;
          const w = 1 - u - v;
          if (u < -0.02 || v < -0.02 || w < -0.02) continue;
          map[y * size + x] = { p: V().addScaledVector(a.p, u).addScaledVector(b.p, v).addScaledVector(c.p, w), extra: a.extra.map((n, k) => n * u + b.extra[k] * v + c.extra[k] * w) };
        }
      }
    }
  }
  return map;
}

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (data, i, color, amount) => { for (let c = 0; c < 3; c++) data[i * 3 + c] += (color[c] - data[i * 3 + c]) * amount; };
const gray = (data, i) => 0.299 * data[i * 3] + 0.587 * data[i * 3 + 1] + 0.114 * data[i * 3 + 2];
const STRIPE = 8.5;                          // cm
const WHITE = [232, 229, 222];
const BLACK = [24, 24, 27];

// A black and white striped shirt and dark trousers. The stripes follow the body: level on the chest and back,
// rings around the arms. The folds of the old sweater stay.
function paintShirt(mesh, data) {
  const bones = mesh.skeleton.bones;
  const at = (name) => bones.find((b) => b.name === `Bip01_${name}`).getWorldPosition(V());
  const arm = Object.fromEntries(['L', 'R'].map((s) => [s, { from: at(`${s}_UpperArm`), way: at(`${s}_Hand`).sub(at(`${s}_UpperArm`)).normalize() }]));
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  const map = places(mesh, 0, SIZE, (v, p) => {
    let weight = 0;
    for (let k = 0; k < 4; k++) if (/UpperArm|Forearm|Hand|Finger/.test(bones[skinIndex.getComponent(v, k)].name)) weight += skinWeight.getComponent(v, k);
    const side = arm[p.x > 0 ? 'L' : 'R'];
    return [weight, p.clone().sub(side.from).dot(side.way)];
  });
  const mark = new Uint8Array(SIZE * SIZE);
  const shirt = (i) => {
    const [r, g] = [data[i * 3], data[i * 3 + 1]];
    return map[i].p.y > 70 && gray(data, i) > 92 && r - g < 31;              // light, and not skin
  };
  let sum = 0;
  let count = 0;
  for (let i = 0; i < SIZE * SIZE; i++) if (map[i] && shirt(i)) { sum += gray(data, i); count++; }
  const usual = sum / count;
  for (let i = 0; i < SIZE * SIZE; i++) {
    const here = map[i];
    if (!here) continue;
    mark[i] = 1;
    if (shirt(i)) {
      const [weight, along] = here.extra;
      const coord = weight > 0.5 ? along : here.p.y;
      const wave = ((coord / STRIPE / 2) % 1 + 1) % 1;                        // 0 to 1 over one white and one black
      const black = smooth(-0.03, 0.03, Math.sin(wave * Math.PI * 2) * 0.5);
      const fold = Math.min(1.12, Math.max(0.6, gray(data, i) / usual));
      for (let c = 0; c < 3; c++) data[i * 3 + c] = Math.min(255, (WHITE[c] + (BLACK[c] - WHITE[c]) * black) * (1 + (fold - 1) * (1 - black * 0.5)));
    } else if (here.p.y > 9 && here.p.y < 110 && gray(data, i) <= 92) mix(data, i, [16, 16, 18], 0.55);          // trousers
  }
  return mark;
}

// A black mask around the eyes, with two holes to look through, and a band to the back of the head.
function paintMask(mesh, data) {
  const bones = mesh.skeleton.bones;
  const eyes = ['L', 'R'].map((s) => bones.find((b) => b.name === `Bip01_${s}Eye`).getWorldPosition(V()));
  const middle = eyes[0].clone().add(eyes[1]).multiplyScalar(0.5);
  const map = places(mesh, 1, SIZE, (v) => [mesh.geometry.attributes.uv.getX(v), 1 - mesh.geometry.attributes.uv.getY(v)]);
  const mark = new Uint8Array(SIZE * SIZE);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const here = map[i];
    if (!here) continue;
    mark[i] = 1;
    // Mouth, teeth and eyeballs lie in the lower left of the picture.
    const [u, v] = here.extra;
    if (v > 0.58 && u < 0.4) continue;
    const { p } = here;
    const x = Math.abs(p.x - middle.x);
    const y = p.y - middle.y;
    const front = p.z > middle.z - 4;
    // Half the height of the mask at this distance from the nose: low at the nose, wide at the eyes, a band further out.
    const up = x < 6 ? 2.3 + 1.5 * smooth(0.5, 3, x) : 3.8 - 2.4 * smooth(6, 9, x);
    const down = x < 6 ? 1.6 + 1.6 * smooth(0.5, 3, x) : 3.2 - 1.8 * smooth(6, 9, x);
    let inside = smooth(-0.25, 0.25, up - y) * smooth(-0.25, 0.25, y + down);
    if (!front && x < 5) inside = 0;                                          // only the band goes around
    for (const eye of eyes) {
      const d = Math.hypot((p.x - eye.x) / 1.75, (p.y - eye.y) / 0.95);
      if (front) inside *= smooth(0.85, 1.12, d);
    }
    if (inside > 0) mix(data, i, BLACK.map((c) => c * (0.7 + 0.5 * Math.min(1, gray(data, i) / 180))), inside);
  }
  return mark;
}

// Where the pictures of body, head and hair go in one picture: x, y, width, height. As for the people on the street.
const PLACES = { body: [0, 0, 1024, 640], head: [0, 640, 640, 384], hair: [640, 640, 384, 384] };
const SHAPES = { near: { body: 1900, head: 1200, hair: 300 }, far: { body: 430, head: 170, hair: 110 } };

async function buildThief() {
  const dir = `${ROCKETBOX}/Male_Adult_02`;
  const src = await readFbx('Male_Adult_02/Male_Adult_02.fbx');
  let mesh;
  src.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
  const rgb = async (part, kind) => {
    const { data, width, height } = await tga(`${dir}/m003_${kind}_color.tga`);
    const all = sharp(Buffer.from(data), { raw: { width, height, channels: 4 } }).resize(SIZE, SIZE);
    return { colors: await all.clone().removeAlpha().raw().toBuffer(), alpha: part === 'hair' ? await all.clone().extractChannel(3).raw().toBuffer() : null };
  };
  const layers = [];
  for (const [part, kind] of [['body', 'body'], ['head', 'head'], ['hair', 'opacity']]) {
    const { colors, alpha } = await rgb(part, kind);
    // Painted on the bind pose, before the hands close.
    if (part !== 'hair') spread([colors], (part === 'body' ? paintShirt : paintMask)(mesh, colors), 6);
    if (pictures) await image(colors).png().toFile(`screenshots/thief-${part}.png`);
    const [left, top, width, height] = PLACES[part];
    const whole = image(colors);
    const png = alpha ? await whole.joinChannel(alpha, { raw: { width: SIZE, height: SIZE, channels: 1 } }).png().toBuffer() : await whole.ensureAlpha().png().toBuffer();
    layers.push({ input: await sharp(png).resize(width, height, { fit: 'fill' }).png().toBuffer(), left, top });
  }
  const atlas = sharp(await sharp({ create: { width: SIZE, height: SIZE, channels: 4, background: { r: 30, g: 26, b: 24, alpha: 0 } } }).composite(layers).png().toBuffer());

  // The fingers of the standing pose, then closed to fists: they stay like this in the game.
  const relaxed = await still('m_idle_neutral_01', 60);
  for (const [name, q] of Object.entries(relaxed.turns)) if (/Finger/.test(name)) src.getObjectByName(`Bip01_${name}`).quaternion.copy(q);
  src.updateMatrixWorld(true);
  closeHands(src);
  mesh.skeleton.update();

  const doc = newModel();
  const buffer = doc.getRoot().listBuffers()[0];
  const data = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const scene = doc.getRoot().listScenes()[0];
  const nodes = {};
  const skin = doc.createSkin('thief');
  const inverse = [];
  for (const [name, parent] of BONES) {
    const bone = src.getObjectByName(name === 'Root' ? 'Bip01' : `Bip01_${name}`);
    const above = parent ? src.getObjectByName(parent === 'Root' ? 'Bip01' : `Bip01_${parent}`) : null;
    const local = above ? above.matrixWorld.clone().invert().multiply(bone.matrixWorld) : bone.matrixWorld.clone();
    const [p, q, s] = [V(), Q(), V()];
    local.decompose(p, q, s);
    const node = nodes[name] = doc.createNode(name).setTranslation(p.multiplyScalar(CM).toArray()).setRotation(q.toArray());
    if (parent) nodes[parent].addChild(node);
    skin.addJoint(node);
    const [wp, wq] = [V(), Q()];
    bone.matrixWorld.decompose(wp, wq, s);
    inverse.push(...new THREE.Matrix4().compose(wp.multiplyScalar(CM), wq, V(1, 1, 1)).invert().toArray());
  }
  skin.setSkeleton(nodes.Root).setInverseBindMatrices(data('MAT4', new Float32Array(inverse)));
  scene.addChild(nodes.Root);
  // Every bone of the file, moved to the nearest bone that the game keeps.
  const joint = mesh.skeleton.bones.map((bone) => {
    let b = bone;
    while (!NAMES.includes(boneName(b.name))) b = b.parent;
    return NAMES.indexOf(boneName(b.name));
  });

  const g = mesh.geometry;
  const pieces = ['body', 'head', 'hair'].map((part, m) => {
    const list = g.groups.filter((x) => x.materialIndex === m).flatMap((x) => Array.from({ length: x.count }, (_, i) => x.start + i));
    const n = list.length;
    const [position, normal, uv, joints, weights] = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 2), new Uint8Array(n * 4), new Float32Array(n * 4)];
    list.forEach((v, i) => {
      const p = mesh.applyBoneTransform(v, V().fromBufferAttribute(g.attributes.position, v)).applyMatrix4(mesh.matrixWorld);
      const tip = mesh.applyBoneTransform(v, V().fromBufferAttribute(g.attributes.position, v).add(V().fromBufferAttribute(g.attributes.normal, v))).applyMatrix4(mesh.matrixWorld);
      tip.sub(p).normalize().toArray(normal, i * 3);
      p.multiplyScalar(CM).toArray(position, i * 3);
      uv.set([g.attributes.uv.getX(v), 1 - g.attributes.uv.getY(v)], i * 2);
      const sum = new Map();
      for (let k = 0; k < 4; k++) {
        const w = g.attributes.skinWeight.getComponent(v, k);
        const j = joint[g.attributes.skinIndex.getComponent(v, k)];
        if (w > 0) sum.set(j, (sum.get(j) ?? 0) + w);
      }
      const total = [...sum.values()].reduce((a, b) => a + b, 0);
      [...sum].forEach(([j, w], k) => { joints[i * 4 + k] = j; weights[i * 4 + k] = w / total; });
    });
    const prim = doc.createPrimitive().setIndices(data('SCALAR', new Uint32Array(n).map((_, i) => i)))
      .setAttribute('POSITION', data('VEC3', position)).setAttribute('NORMAL', data('VEC3', normal)).setAttribute('TEXCOORD_0', data('VEC2', uv))
      .setAttribute('JOINTS_0', data('VEC4', joints)).setAttribute('WEIGHTS_0', data('VEC4', weights));
    weldPrimitive(prim);
    return { part, prim };
  });

  const material = doc.createMaterial('walker').setMetallicFactor(0).setRoughnessFactor(0.85).setAlphaMode('MASK').setAlphaCutoff(0.45)
    .setBaseColorTexture(await setTexture(doc, 'thief', atlas, 'color', { quality: 190 }));
  const NAMED = [['POSITION', 'VEC3', Float32Array], ['NORMAL', 'VEC3', Float32Array], ['TEXCOORD_0', 'VEC2', Float32Array], ['JOINTS_0', 'VEC4', Uint8Array], ['WEIGHTS_0', 'VEC4', Float32Array]];
  for (const [name, keep] of Object.entries(SHAPES)) {
    const arrays = NAMED.map(() => []);
    const indices = [];
    let offset = 0;
    for (const { part, prim } of pieces) {
      const copy = prim.clone();
      for (const [semantic] of NAMED) copy.setAttribute(semantic, prim.getAttribute(semantic).clone().setArray(prim.getAttribute(semantic).getArray().slice()));
      copy.setIndices(prim.getIndices().clone().setArray(prim.getIndices().getArray().slice()));
      if (part === 'hair') { if (triangles(copy) > keep.hair) reduceHard(copy, keep.hair, 0.3, ['Prune']); } else reduce(copy, keep[part], 0.05);
      const [x, y, w, h] = PLACES[part];
      const uv = copy.getAttribute('TEXCOORD_0');
      uv.setArray(uv.getArray().map((v, i) => (i % 2 ? y + 1 + Math.min(1, Math.max(0, v)) * (h - 2) : x + 1 + Math.min(1, Math.max(0, v)) * (w - 2)) / SIZE));
      NAMED.forEach(([semantic], k) => { for (const v of copy.getAttribute(semantic).getArray()) arrays[k].push(v); });
      const list = [...copy.getIndices().getArray()].map((i) => i + offset);
      indices.push(...list);
      if (part === 'hair') for (let i = 0; i < list.length; i += 3) indices.push(list[i], list[i + 2], list[i + 1]);      // seen from both sides
      offset += copy.getAttribute('POSITION').getCount();
      copy.dispose();
    }
    const out = doc.createPrimitive().setMaterial(material).setIndices(data('SCALAR', new Uint32Array(indices)));
    NAMED.forEach(([semantic, type, List], k) => out.setAttribute(semantic, data(type, new List(arrays[k]))));
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(out)).setSkin(skin));
  }
  for (const { prim } of pieces) prim.dispose();
  for (const m of doc.getRoot().listMeshes()) if (!m.listPrimitives().length) m.dispose();
  await finish(doc, 'assets/models/thief-1.glb');
}

// ---------- the moves of the fist fight, made by hand

// A pose says where the hips, the chest, the head, the two fists and the two feet are. The arms and legs are solved
// from that, so weight goes into the hips and shoulders and the feet stay on the ground. In meters, as the man
// stands: x to his left, y up, z forward. Turns in degrees: positive turns him to his left.
const FOOT = 0.095;                                                           // the ankle above the ground
const GUARD = {
  hips: [0, -0.07, 0], hipTurn: -28, hipLean: 4,
  chest: [-8, 9, 0],                       // turn, lean forward, lean to his right
  head: [-4, 6, 0],                        // turn, chin down, tilt: not moved by the chest
  handL: [0.13, 1.37, 0.41], elbowL: [0.75, -1, 0], palmL: [-1, -0.2, 0],
  handR: [-0.14, 1.39, 0.27], elbowR: [-0.8, -1, -0.05], palmR: [1, -0.2, 0],
  footL: [0.17, 0.2, 0], turnL: -8, heelL: 0,
  footR: [-0.19, -0.2, 0], turnR: -42, heelR: 8,
  knees: 0,                                // how much the knees point up
  hold: 0,                                 // the right hand goes to the forehead, wherever the head is
};
const pose = (more, from = GUARD) => ({ ...from, ...more });

// The end of the arm lift: the start of the swing.
const LIFTED = pose({
  hips: [-0.03, -0.11, -0.07], hipTurn: -44, hipLean: -2, chest: [-20, -6, -6], head: [2, 8, 0],
  handR: [-0.45, 1.74, -0.24], elbowR: [-1, 0.1, 0.1], palmR: [0.3, 0, 1],
  handL: [0.14, 1.36, 0.46], elbowL: [0.7, -1, 0], palmL: [-0.3, -1, 0], heelR: 0,
});
const SIT = pose({
  hips: [0, -0.75, -0.3], hipTurn: -6, hipLean: -14, chest: [0, 22, 0], head: [0, 14, 0],
  handL: [0.36, 0.1, -0.44], elbowL: [0.6, 0.2, -1], palmL: [0, -1, 0],
  handR: [-0.36, 0.1, -0.44], elbowR: [-0.6, 0.2, -1], palmR: [0, -1, 0],
  footL: [0.24, 0.42, 0], turnL: 16, heelL: 0, footR: [-0.2, 0.26, 0], turnR: -18, heelR: 0, knees: 2.5,
});
// One hand on the floor, one at the forehead. The hips, the chest and the head all go round.
const dizzyAt = (t) => {
  const a = t * Math.PI * 2;
  return pose({
    hips: [0.06 * Math.sin(a), -0.75, -0.3 + 0.05 * Math.cos(a)], hipTurn: -6 + 6 * Math.sin(a),
    chest: [8 * Math.sin(a), 18 + 20 * Math.cos(a), 24 * Math.sin(a)],
    head: [16 * Math.sin(a + 0.7), 12 + 24 * Math.cos(a + 0.9), 32 * Math.sin(a + 0.9)],
    elbowR: [-1, -0.6, 0.3], palmR: [1, 0, -0.3], hold: 1,
  }, SIT);
};

const threatAt = (t) => {
  const a = t * Math.PI * 4;                                  // two shakes in one round
  return pose({
    hips: [0, -0.04 + 0.015 * Math.cos(a), 0], hipTurn: -16, hipLean: 6, chest: [-10 + 6 * Math.sin(a), 10, -5], head: [0, 2, 0],
    handR: [-0.42 + 0.1 * Math.sin(a), 1.82 + 0.05 * Math.cos(a), 0.12 + 0.12 * Math.sin(a)], elbowR: [-1, -0.2, 0], palmR: [0.3, 0, 1],
    handL: [0.22, 1.12, 0.3], elbowL: [0.9, -0.6, -0.2], palmL: [-1, 0, 0],
  });
};

// Glad after a win: the right fist goes up and pumps twice. Only the upper body is used, so it stands up straight.
const CHEER_DOWN = pose({
  hips: [0, 0, 0], hipTurn: 0, hipLean: 0, chest: [0, 0, 0], head: [0, 0, 0],
  handL: [0.27, 0.84, 0.03], elbowL: [1, 0, -0.4], palmL: [-1, 0, 0], handR: [-0.27, 0.84, 0.03], elbowR: [-1, 0, -0.4], palmR: [1, 0, 0],
});
const cheerAt = (height, out) => pose({ chest: [-4, 6, 0], head: [0, 12, 0], handR: [-0.34, height, out], elbowR: [-1, -0.4, 0], palmR: [0.3, 0, 1] }, CHEER_DOWN);

// Each move: its time, and poses at some moments. It begins and ends where the next one can start.
const MOVES_OF_A_FIGHT = {
  guard: [1.2, [[0, GUARD], [0.3, pose({ hips: [0.015, -0.085, 0.01], handL: [0.13, 1.355, 0.42], handR: [-0.14, 1.38, 0.28], chest: [-10, 11, 0] })],
    [0.6, pose({ hips: [0.02, -0.065, 0] })], [0.9, pose({ hips: [-0.01, -0.085, -0.01], handL: [0.14, 1.385, 0.4], chest: [-6, 8, 0] })], [1.2, GUARD]]],
  punch_l: [0.46, [[0, GUARD],
    [0.07, pose({ hips: [-0.01, -0.09, -0.03], hipTurn: -18, chest: [-2, 9, 0], handL: [0.15, 1.36, 0.3] })],
    [0.12, pose({ hips: [0.01, -0.085, 0.06], hipTurn: -30, chest: [-12, 11, 2], handL: [0.3, 1.45, 0.55], elbowL: [1, -0.3, 0], palmL: [-0.2, -1, 0], handR: [-0.1, 1.4, 0.3], heelR: 12 })],
    [0.17, pose({ hips: [0.02, -0.08, 0.13], hipTurn: -40, hipLean: 8, chest: [-22, 13, 4], head: [-2, 10, 6], handL: [0.0, 1.47, 0.83], elbowL: [1, -0.25, 0], palmL: [0, -1, 0],
      handR: [-0.08, 1.4, 0.3], heelL: 0, heelR: 22 })],
    [0.23, pose({ hips: [0.02, -0.08, 0.12], hipTurn: -39, hipLean: 8, chest: [-21, 13, 4], head: [-2, 10, 6], handL: [0.0, 1.46, 0.81], elbowL: [1, -0.25, 0], palmL: [0, -1, 0], handR: [-0.08, 1.4, 0.3], heelR: 20 })],
    [0.46, GUARD]]],
  punch_r: [0.56, [[0, GUARD],
    [0.09, pose({ hips: [-0.04, -0.11, -0.04], hipTurn: -40, chest: [-18, 8, -3], handR: [-0.24, 1.35, 0.11], elbowR: [-0.7, -1, -0.4], handL: [0.1, 1.38, 0.43] })],
    [0.17, pose({ hips: [0.02, -0.1, 0.06], hipTurn: -6, chest: [0, 11, -5], head: [2, 9, -3], handR: [-0.4, 1.46, 0.45], elbowR: [-1, 0, -0.1], palmR: [0.3, -1, 0],
      handL: [0.18, 1.38, 0.42], elbowL: [0.6, -1, 0], heelR: 26 })],
    [0.23, pose({ hips: [0.05, -0.1, 0.14], hipTurn: 18, hipLean: 8, chest: [22, 14, -6], head: [6, 10, -5], handR: [0.04, 1.44, 0.82], elbowR: [-1, -0.25, 0], palmR: [0, -1, 0],
      handL: [0.19, 1.37, 0.44], elbowL: [0.5, -1, 0.1], footR: [-0.15, -0.17, 0], turnR: -4, heelR: 42 })],
    [0.3, pose({ hips: [0.05, -0.1, 0.13], hipTurn: 17, hipLean: 8, chest: [21, 14, -6], head: [6, 10, -5], handR: [0.04, 1.43, 0.8], elbowR: [-1, -0.25, 0], palmR: [0, -1, 0],
      handL: [0.19, 1.37, 0.44], elbowL: [0.5, -1, 0.1], footR: [-0.15, -0.17, 0], turnR: -6, heelR: 40 })],
    [0.56, GUARD]]],
  hit: [0.62, [[0, GUARD],
    [0.08, pose({ hips: [-0.03, -0.06, -0.09], hipTurn: -20, hipLean: -8, chest: [6, -16, 8], head: [16, -24, 14],
      handL: [0.3, 1.3, 0.24], elbowL: [1, -0.6, -0.2], handR: [-0.3, 1.32, 0.02], elbowR: [-1, -0.6, -0.3] })],
    [0.2, pose({ hips: [-0.05, -0.11, -0.17], hipTurn: -30, hipLean: -3, chest: [2, -9, 6], head: [10, -10, 10],
      handL: [0.27, 1.12, 0.3], elbowL: [1, -0.7, -0.2], handR: [-0.3, 1.14, 0], elbowR: [-1, -0.6, -0.3], footR: [-0.24, -0.34, 0.07] })],
    [0.34, pose({ hips: [-0.03, -0.13, -0.15], chest: [-6, 14, 0], head: [-4, 12, -4], handL: [0.15, 1.3, 0.3], handR: [-0.14, 1.32, 0.1], footR: [-0.25, -0.4, 0] })],
    [0.48, pose({ hips: [-0.01, -0.08, -0.06], footR: [-0.22, -0.3, 0.05] })],
    [0.62, GUARD]]],
  windup: [0.8, [[0, GUARD],
    [0.22, pose({ hips: [-0.02, -0.12, -0.04], hipTurn: -38, chest: [-14, 6, -4], handR: [-0.4, 1.5, -0.14], elbowR: [-1, -0.3, -0.4], palmR: [0.6, 0, 0.6], handL: [0.14, 1.38, 0.42] })],
    [0.45, pose({ handR: [-0.48, 1.68, -0.18] }, LIFTED)],
    [0.62, LIFTED],
    [0.8, pose({ hips: [-0.035, -0.12, -0.08], chest: [-22, -8, -7], handR: [-0.46, 1.78, -0.26] }, LIFTED)]]],
  swing: [0.62, [[0, pose({ hips: [-0.035, -0.12, -0.08], chest: [-22, -8, -7], handR: [-0.46, 1.78, -0.26] }, LIFTED)],
    [0.09, pose({ hips: [0, -0.1, 0.03], hipTurn: -12, chest: [0, 6, -2], handR: [-0.44, 1.64, 0.3], elbowR: [-1, 0.4, -0.2], palmR: [0, -0.7, 0.7], handL: [0.2, 1.3, 0.28] })],
    [0.17, pose({ hips: [0.06, -0.14, 0.17], hipTurn: 20, hipLean: 12, chest: [24, 22, -8], head: [4, 14, -6], handR: [0.04, 1.2, 0.74], elbowR: [-1, 0.25, 0], palmR: [0, -1, 0],
      handL: [0.24, 1.22, 0.1], elbowL: [1, -0.6, -0.4], footR: [-0.15, -0.16, 0], turnR: -6, heelR: 40 })],
    [0.27, pose({ hips: [0.08, -0.16, 0.17], hipTurn: 30, hipLean: 14, chest: [30, 26, -8], head: [0, 14, -6], handR: [0.16, 0.95, 0.66], elbowR: [-1, 0.1, 0], palmR: [0, -0.8, -0.6],
      handL: [0.26, 1.2, 0.06], elbowL: [1, -0.6, -0.4], footR: [-0.15, -0.16, 0], turnR: -2, heelR: 42 })],
    [0.62, GUARD]]],
  sit: [1.5, [[0, GUARD],
    [0.18, pose({ hips: [0.05, -0.12, -0.06], hipTurn: -18, chest: [6, -6, 14], head: [10, 4, 22], handL: [0.36, 1.12, 0.22], elbowL: [1, -0.5, 0], handR: [-0.3, 1.2, 0.16] })],
    [0.42, pose({ hips: [-0.05, -0.2, -0.12], hipTurn: -10, hipLean: 6, chest: [-4, 16, -12], head: [-8, 18, -20], handL: [0.4, 0.98, 0.26], elbowL: [1, -0.2, -0.3], handR: [-0.42, 0.92, 0.12], elbowR: [-1, -0.2, -0.3] })],
    [0.72, pose({ hips: [0, -0.46, -0.24], hipTurn: -8, hipLean: 4, chest: [0, 30, 0], head: [0, 4, 6], handL: [0.4, 0.62, -0.02], elbowL: [1, 0.2, -0.6], handR: [-0.42, 0.62, -0.06], elbowR: [-1, 0.2, -0.6], palmL: [0, -1, 0], palmR: [0, -1, 0], footL: [0.21, 0.3, 0], turnR: -26, heelR: 0, knees: 1.2 })],
    [0.98, pose({ hips: [0, -0.77, -0.31], chest: [0, 4, 0], head: [0, -10, 0] }, SIT)],
    [1.14, pose({ hips: [0, -0.71, -0.31], chest: [0, 26, 0], head: [0, 24, 0] }, SIT)],
    [1.5, dizzyAt(0)]]],
  dizzy: [2, Array.from({ length: 9 }, (_, i) => [i / 4, dizzyAt(i / 8)])],
  // While he comes and waits: the fist high beside his head, shaken twice a second. Seen from far away.
  threat: [1, Array.from({ length: 9 }, (_, i) => [i / 8, threatAt(i / 8)])],
  cheer: [1.2, [[0, CHEER_DOWN], [0.22, cheerAt(1.9, 0.12)], [0.4, cheerAt(1.55, 0.24)], [0.58, cheerAt(1.92, 0.12)], [0.85, cheerAt(1.88, 0.14)], [1.2, CHEER_DOWN]]],
  getup: [1.35, [[0, dizzyAt(0)],
    [0.28, pose({ knees: 1.6, hips: [0, -0.73, -0.28], hipLean: 4, chest: [0, 36, 0], head: [0, 0, 0], handL: [0.34, 0.14, -0.2], handR: [-0.34, 0.16, -0.14], elbowR: [-0.8, 0.2, -0.8], palmR: [0, -1, 0], footL: [0.18, 0.02, 0], footR: [-0.2, -0.14, 0] }, SIT)],
    [0.62, pose({ hips: [0, -0.5, -0.16], hipTurn: -10, hipLean: 26, chest: [0, 34, 0], head: [0, -18, 0], handL: [0.24, 0.42, 0.18], elbowL: [1, -0.2, -0.3], palmL: [0, -1, 0], handR: [-0.3, 0.16, 0.12], elbowR: [-1, 0, -0.3], palmR: [0, -1, 0], footL: [0.17, 0.1, 0], turnL: -4, footR: [-0.19, -0.2, 0], turnR: -30, heelR: 30 })],
    [0.98, pose({ hips: [0, -0.2, -0.04], hipLean: 14, chest: [-4, 24, 0], head: [-4, -4, 0], handL: [0.28, 0.98, 0.26], handR: [-0.3, 0.94, 0.14], heelR: 16 })],
    [1.35, pose({ hips: [0, -0.04, 0], hipTurn: -10, chest: [0, 4, 0], handL: [0.27, 0.9, 0.08], elbowL: [0.4, -0.2, -1], handR: [-0.27, 0.9, 0.08], elbowR: [-0.4, -0.2, -1] })]]],
};

// A smooth way through the values at the moments of the keys, without swinging past them.
function curve(times, values, t) {
  const n = times.length;
  if (t <= times[0]) return values[0];
  if (t >= times[n - 1]) return values[n - 1];
  let i = 0;
  while (times[i + 1] < t) i++;
  const slope = (k) => {
    if (k <= 0 || k >= n - 1) return 0;
    const before = (values[k] - values[k - 1]) / (times[k] - times[k - 1]);
    const after = (values[k + 1] - values[k]) / (times[k + 1] - times[k]);
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  };
  const h = times[i + 1] - times[i];
  const u = (t - times[i]) / h;
  const [u2, u3] = [u * u, u * u * u];
  return (2 * u3 - 3 * u2 + 1) * values[i] + (u3 - 2 * u2 + u) * h * slope(i) + (-2 * u3 + 3 * u2) * values[i + 1] + (u3 - u2) * h * slope(i + 1);
}
// The pose at a moment. The hips lead a little and the fists follow, as in a real punch.
const LEAD = { hips: 0.028, hipTurn: 0.028, hipLean: 0.028, handL: -0.008, handR: -0.008 };
function poseAt(keys, duration, t) {
  const times = keys.map(([time]) => time);
  return Object.fromEntries(Object.keys(GUARD).map((name) => {
    const at = Math.min(duration, Math.max(0, t + (LEAD[name] ?? 0)));
    const list = keys.map(([, p]) => p[name]);
    return [name, Array.isArray(list[0]) ? list[0].map((_, c) => curve(times, list.map((v) => v[c]), at)) : curve(times, list, at)];
  }));
}

async function solver() {
  const man = await readFbx('Male_Adult_01/Male_Adult_01.fbx');
  const bone = (name) => man.getObjectByName(name === 'Root' ? 'Bip01' : `Bip01_${name}`);
  const at = (name) => bone(name).getWorldPosition(V());
  const turned = (name) => bone(name).getWorldQuaternion(Q());
  const basis = (way, side) => {
    const x = way.clone().normalize();
    const z = x.clone().cross(side).normalize();
    return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z));
  };
  // At rest, for every bone of an arm or a leg: the way to the next joint, and the side the joint bends around,
  // both as the bone sees them.
  const rest = {};
  for (const s of ['L', 'R']) {
    const inside = (name, way, side) => { const back = turned(name).invert(); rest[name] = basis(way.applyQuaternion(back), side.applyQuaternion(back.clone())); };
    const [upper, fore] = [at(`${s}_Forearm`).sub(at(`${s}_UpperArm`)), at(`${s}_Hand`).sub(at(`${s}_Forearm`))];
    const elbow = upper.clone().cross(fore).normalize();
    inside(`${s}_UpperArm`, upper.clone(), elbow.clone());
    inside(`${s}_Forearm`, fore.clone(), elbow.clone());
    inside(`${s}_Thigh`, at(`${s}_Calf`).sub(at(`${s}_Thigh`)), V(1, 0, 0));
    inside(`${s}_Calf`, at(`${s}_Foot`).sub(at(`${s}_Calf`)), V(1, 0, 0));
    // The hand: the way to the knuckles and the side of the palm, where the thumb is.
    const knuckles = at(`${s}_Finger1`).add(at(`${s}_Finger4`)).multiplyScalar(0.5).sub(at(`${s}_Hand`));
    const palm = at(`${s}_Finger1`).sub(at(`${s}_Hand`)).cross(at(`${s}_Finger4`).sub(at(`${s}_Hand`))).normalize();
    if (palm.dot(at(`${s}_Finger0`).sub(at(`${s}_Hand`))) < 0) palm.negate();
    inside(`${s}_Hand`, knuckles, palm);
  }
  // The standing pose that everything starts from.
  const idle = await still('m_idle_neutral_01', 60);
  const stand = () => {
    for (const name of NAMES) bone(name).quaternion.copy(idle.turns[name]);
    for (const [name, q] of Object.entries(idle.turns)) if (/Finger/.test(name)) bone(name).quaternion.copy(q);
    bone('Root').position.copy(idle.place).divideScalar(CM);
    man.updateMatrixWorld(true);
  };
  stand();
  const hips = at('Root');
  const upright = { Neck: turned('Neck'), Head: turned('Head') };
  const soles = Object.fromEntries(['L', 'R'].map((s) => [s, { foot: turned(`${s}_Foot`), toe: turned(`${s}_Toe0`), tip: at(`${s}_Toe0`).sub(at(`${s}_Foot`)) }]));

  const set = (name, world) => { bone(name).quaternion.copy(bone(name).parent.getWorldQuaternion(Q()).invert().multiply(world)); man.updateMatrixWorld(true); };
  const spin = (name, x, y, z, degrees) => set(name, Q().setFromAxisAngle(V(x, y, z), rad(degrees)).multiply(turned(name)));
  // Two bones from their first joint to the target, the joint between them pointing towards the pole.
  function reach(first, second, end, target, pole) {
    const from = at(first);
    const [a, b] = [at(second).distanceTo(from), at(end).distanceTo(at(second))];
    const way = target.clone().sub(from);
    const d = Math.min(a + b - 0.05, Math.max(Math.abs(a - b) + 0.05, way.length()));
    way.normalize();
    const out = pole.clone().addScaledVector(way, -pole.dot(way)).normalize();
    const cos = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d)));
    const joint = from.clone().addScaledVector(way, a * cos).addScaledVector(out, a * Math.sqrt(1 - cos * cos));
    const side = out.clone().cross(way).normalize();
    set(first, basis(joint.clone().sub(from), side).multiply(rest[first].clone().invert()));
    set(second, basis(from.clone().addScaledVector(way, d).sub(joint), side).multiply(rest[second].clone().invert()));
  }

  return (p) => {
    stand();
    const yaw = (degrees) => Q().setFromAxisAngle(V(0, 1, 0), rad(degrees));
    const [hx, hy, hz] = p.hips;
    bone('Root').position.set(hips.x + hx / CM, hips.y + hy / CM, hips.z + hz / CM);
    man.updateMatrixWorld(true);
    set('Root', yaw(p.hipTurn).multiply(Q().setFromAxisAngle(V(1, 0, 0), rad(p.hipLean))).multiply(turned('Root')));
    const [turn, lean, side] = p.chest;
    // The chest turns, leans towards where it faces now, and to the side.
    const facing = p.hipTurn + turn;
    for (const name of ['Spine', 'Spine1', 'Spine2']) {
      spin(name, 0, 1, 0, turn / 3);
      spin(name, Math.cos(rad(facing)), 0, -Math.sin(rad(facing)), lean / 3);
      spin(name, Math.sin(rad(facing)), 0, Math.cos(rad(facing)), side / 3);
    }
    // The head looks where the pose says, however the body is turned.
    const [look, nod, tilt] = p.head;
    for (const name of ['Neck', 'Head']) {
      const wanted = yaw(look).multiply(Q().setFromAxisAngle(V(1, 0, 0), rad(nod))).multiply(Q().setFromAxisAngle(V(0, 0, 1), rad(tilt)));
      set(name, turned(name).slerp(wanted.multiply(upright[name]), name === 'Neck' ? 0.4 : 1));
    }
    // The forehead, as the head is now turned.
    const brow = at('Head').add(V(-11, 9, 11).applyQuaternion(turned('Head').multiply(upright.Head.clone().invert())));
    for (const s of ['L', 'R']) {
      // Shoulders come forward with a long reach.
      const hand = V(...p[`hand${s}`]).divideScalar(CM);
      if (s === 'R') hand.lerp(brow, p.hold);
      const shoulder = at(`${s}_UpperArm`);
      const far = Math.min(1, Math.max(0, (hand.distanceTo(shoulder) * CM - 0.42) / 0.2));
      spin(`${s}_Clavicle`, 0, 1, 0, (s === 'L' ? -1 : 1) * 18 * far);
      if (hand.y > shoulder.y + 12) spin(`${s}_Clavicle`, Math.cos(rad(facing)), 0, -Math.sin(rad(facing)), -1);
      const elbow = V(...p[`elbow${s}`]).applyQuaternion(yaw(facing));
      reach(`${s}_UpperArm`, `${s}_Forearm`, `${s}_Hand`, hand, elbow);
      // The wrist is straight. Half of the turn of the palm goes into the forearm, so the sleeve does not twist.
      const along = at(`${s}_Hand`).sub(at(`${s}_Forearm`)).normalize();
      const palm = V(...p[`palm${s}`]).applyQuaternion(yaw(facing));
      const own = V(0, 1, 0).applyQuaternion(turned(`${s}_Hand`).multiply(rest[`${s}_Hand`]));
      const flat = (v) => v.clone().addScaledVector(along, -v.dot(along)).normalize();
      const [a, b] = [flat(own), flat(palm)];
      const twist = Math.atan2(a.clone().cross(b).dot(along), a.dot(b));
      set(`${s}_Forearm`, Q().setFromAxisAngle(along, twist * 0.5).multiply(turned(`${s}_Forearm`)));
      set(`${s}_Hand`, basis(along, b).multiply(rest[`${s}_Hand`].clone().invert()));

      const [fx, fz, lift] = p[`foot${s}`];
      const heel = rad(p[`heel${s}`]);
      const flatFoot = yaw(p[`turn${s}`]);
      const sole = soles[s];
      // With the heel up, the ankle turns around the front of the foot.
      const tip = sole.tip.clone().applyQuaternion(flatFoot);
      const forward = V(Math.sin(rad(p[`turn${s}`])), 0, Math.cos(rad(p[`turn${s}`])));
      const across = V(0, 1, 0).cross(forward).normalize();
      const up = Q().setFromAxisAngle(across, heel);
      const ankle = V(fx / CM, (FOOT + lift) / CM, fz / CM);
      const lifted = ankle.clone().add(tip).sub(tip.clone().applyQuaternion(up));
      reach(`${s}_Thigh`, `${s}_Calf`, `${s}_Foot`, lifted, forward.clone().addScaledVector(V(s === 'L' ? 1 : -1, 0, 0), 0.18).addScaledVector(V(0, 1, 0), p.knees));
      set(`${s}_Foot`, up.clone().multiply(flatFoot).multiply(sole.foot));
      set(`${s}_Toe0`, flatFoot.clone().multiply(sole.toe));
    }
    return { turns: Object.fromEntries(NAMES.map((n) => [n, bone(n).quaternion.clone()])), place: bone('Root').position.clone().multiplyScalar(CM) };
  };
}

async function buildFight() {
  const solve = await solver();
  const doc = newModel();
  const buffer = doc.getRoot().listBuffers()[0];
  const scene = doc.getRoot().listScenes()[0];
  const nodes = {};
  for (const [name, parent] of BONES) {
    nodes[name] = doc.createNode(name);
    (parent ? nodes[parent] : scene).addChild(nodes[name]);
  }
  const data = (type, array) => doc.createAccessor().setType(type).setArray(new Float32Array(array)).setBuffer(buffer);
  const save = (name, duration, frames) => {
    const animation = doc.createAnimation(name);
    const times = data('SCALAR', frames.map((_, i) => (i / (frames.length - 1)) * duration));
    const add = (node, path, output) => {
      const sampler = doc.createAnimationSampler().setInput(times).setOutput(output).setInterpolation('LINEAR');
      animation.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
    };
    for (const bone of NAMES) {
      const list = frames.map((f) => f.turns[bone]);
      for (let i = 1; i < list.length; i++) if (list[i].dot(list[i - 1]) < 0) list[i].set(-list[i].x, -list[i].y, -list[i].z, -list[i].w);
      add(nodes[bone], 'rotation', data('VEC4', list.flatMap((q) => q.toArray())));
    }
    add(nodes.Root, 'translation', data('VEC3', frames.flatMap((f) => f.place.toArray())));
  };
  for (const [name, [duration, keys]] of Object.entries(MOVES_OF_A_FIGHT)) {
    const count = Math.round(duration * 30) + 1;
    save(name, duration, Array.from({ length: count }, (_, i) => solve(poseAt(keys, duration, (i / (count - 1)) * duration))));
  }
  await finish(doc, 'assets/models/fight-1.glb');
}


if (pictures) mkdirSync('screenshots', { recursive: true });
for (const [name, build] of Object.entries({ paint: buildPaint, zapper: buildZapper, thumper: buildThumper, drone: buildDrone, police: buildPolice, thief: buildThief, fight: buildFight })) if (wanted === 'all' || wanted === name) await build();
