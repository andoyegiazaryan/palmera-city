// Turns downloaded models into small game models in assets/models/.
// node tools/build-models.js              all, side by side
// node tools/build-models.js car palm     only these
import { execFile } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { copyPrimitive, finish, getBounds, io, newModel, reduce, reduceHard, setTexture, sharp } from './lib/model.js';

const PH = '.cache/polyhaven';
const move = (x, y, z, s = 1) => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, x, y, z, 1];

const meshNodes = (doc) => doc.getRoot().listNodes().filter((n) => n.getMesh());

function addNode(doc, name, prims) {
  const mesh = doc.createMesh(name);
  prims.forEach((p) => mesh.addPrimitive(p));
  const node = doc.createNode(name).setMesh(mesh);
  doc.getRoot().listScenes()[0].addChild(node);
  return node;
}

// Khronos Car Concept. The logos (plate, tyres, dashboard) and hidden parts are removed.
async function car() {
  const src = await io.read('.cache/khronos/CarConcept.glb');
  const doc = newModel();
  const textures = src.getRoot().listTextures().map((t) => t.getImage());
  const ao = await setTexture(doc, 'car-ao', sharp(textures[2]).resize(1024, 1024), 'data');
  const tread = await setTexture(doc, 'tread', sharp(textures[12]), 'normal');
  const make = (name, color, metal, rough, extra = () => {}) => {
    const m = doc.createMaterial(name).setBaseColorFactor([...color, 1]).setMetallicFactor(metal).setRoughnessFactor(rough);
    extra(m);
    return m;
  };
  const withAo = (m) => { m.setOcclusionTexture(ao); m.getOcclusionTextureInfo().setTexCoord(1); };
  const M = {
    paint: make('paint', [0.45, 0.012, 0.012], 0.35, 0.32, withAo),
    trim: make('trim', [0.018, 0.018, 0.02], 0.2, 0.42, withAo),
    black: make('black', [0.012, 0.012, 0.012], 0, 0.7, withAo),
    glass: make('glass', [0.01, 0.014, 0.016], 0, 0.03, (m) => m.setAlphaMode('BLEND').setAlpha(0.72)),
    seats: make('seats', [0.09, 0.045, 0.028], 0, 0.55, withAo),
    mirror: make('mirror', [0.8, 0.82, 0.85], 1, 0.05),
    headlight: make('headlight', [0.9, 0.92, 0.95], 0, 0.1, (m) => m.setEmissiveFactor([0.5, 0.5, 0.5])),
    brakelight: make('brakelight', [0.35, 0.004, 0.004], 0, 0.15, (m) => m.setEmissiveFactor([0.55, 0.01, 0.01])),
    plate: make('plate', [0.62, 0.62, 0.58], 0, 0.45),
    rim: make('rim', [0.42, 0.43, 0.45], 0.9, 0.28),
    tyre: make('tyre', [0.026, 0.026, 0.027], 0, 0.95),
    tread: make('tread', [0.02, 0.02, 0.021], 0, 0.9, (m) => m.setNormalTexture(tread)),
    disc: make('disc', [0.4, 0.4, 0.4], 1, 0.4),
  };
  const byName = {
    'Paint 1 Carmine': 'paint', 'Paint 2 Carmine': 'trim', Mechanical: 'black', Glass: 'glass', Mirror: 'mirror',
    Headlight: 'headlight', Brakelight: 'brakelight', Signallight: 'brakelight', License: 'plate',
    'Interior 1': 'black', 'Interior 2': 'black', 'Interior 3 Carmine': 'seats', Dashboard: 'black',
    Rim1: 'trim', Rim2: 'rim', Tireside: 'tyre', Tiretread: 'tread', Disc: 'disc', Brake: 'brakelight',
  };
  // Share of the triangles to keep, for parts that are not listed: 0.1
  const keep = { paint: 0.29, trim: 0.15, glass: 0.07, seats: 0.12, plate: 1, headlight: 0.5, brakelight: 0.4, mirror: 0.12 };
  const skip = /Pedal|Handle[LR]$|Emblem|WheelDash|Column|Floormats|Engine|HoodInterior02|SteeringBase|SteeringCylinder|SteeringWheel0[234]|InteriorDoor.0[2-6]|SeatsColor2|SeatsFrame2|RearHatch/;
  const body = [];
  const wheel = [];
  for (const node of meshNodes(src)) {
    const name = node.getName() || node.getParentNode()?.getName() || '';
    const b = getBounds(node);
    const isWheel = /Wheel(Front|Rear)/.test(name) || (Math.abs(b.max[1] - 0.77) < 0.01 && b.min[1] < 0.01);
    if (skip.test(name)) continue;
    // One wheel is enough: the rear left one, centered on its axle.
    if (isWheel && !(b.min[0] > 0 && b.max[2] < 0)) continue;
    if (isWheel && /BrakePad/.test(name)) continue;
    for (const prim of node.getMesh().listPrimitives()) {
      const key = byName[prim.getMaterial()?.getName()] ?? 'black';
      const copy = copyPrimitive(doc, prim, node.getWorldMatrix(), M[key]);
      const now = copy.getIndices().getCount() / 3;
      if (isWheel) {
        (/rim|trim|disc/.test(key) ? reduceHard : reduce)(copy, key === 'rim' ? 260 : key === 'trim' ? 380 : key === 'disc' ? 40 : now, 0.1);
        wheel.push(copyPrimitive(doc, copy, move(-0.985, -0.385, 1.315), M[key]));
      } else {
        if (key === 'black') reduceHard(copy, Math.max(20, now * (/Wipers$/.test(name) ? 0.012 : 0.03)), 0.1);
        else reduce(copy, Math.max(24, now * keep[key]), key === 'paint' || key === 'trim' ? 0.003 : 0.03, /Rear|PanelsColor2/.test(name));
        body.push(copy);
      }
    }
  }
  addNode(doc, 'body', body);
  addNode(doc, 'wheel', wheel);
  await doc.transform(mergePrimitives);
  await finish(doc, '.cache/khronos/sports.glb');               // tools/build-cars.js makes the game model of it
}

// Merges the primitives of each mesh that share a material.
function mergePrimitives(doc) {
  const buffer = doc.getRoot().listBuffers()[0];
  for (const mesh of doc.getRoot().listMeshes()) {
    const groups = Map.groupBy(mesh.listPrimitives(), (p) => p.getMaterial());
    for (const [material, prims] of groups) {
      if (prims.length < 2) continue;
      const names = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'TEXCOORD_1'].filter((n) => prims.some((p) => p.getAttribute(n)));
      const total = prims.reduce((n, p) => n + p.getAttribute('POSITION').getCount(), 0);
      const merged = doc.createPrimitive().setMaterial(material);
      for (const name of names) {
        const size = name.startsWith('TEX') ? 2 : 3;
        const array = new Float32Array(total * size);
        let at = 0;
        for (const p of prims) {
          const from = p.getAttribute(name);
          if (from) array.set(from.getArray(), at * size);
          at += p.getAttribute('POSITION').getCount();
        }
        merged.setAttribute(name, doc.createAccessor().setType(size === 2 ? 'VEC2' : 'VEC3').setArray(array).setBuffer(buffer));
      }
      const indices = [];
      let offset = 0;
      for (const p of prims) {
        for (const i of p.getIndices().getArray()) indices.push(i + offset);
        offset += p.getAttribute('POSITION').getCount();
      }
      merged.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(indices)).setBuffer(buffer));
      prims.forEach((p) => mesh.removePrimitive(p));
      mesh.addPrimitive(merged);
    }
  }
}

function readTga(data) {
  const width = data.readUInt16LE(12);
  const height = data.readUInt16LE(14);
  const channels = data[16] / 8;
  if (data[2] !== 2) throw new Error('Only plain TGA files');
  const out = Buffer.alloc(width * height * channels);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = 18 + data[0] + ((data[17] & 32 ? y : height - 1 - y) * width + x) * channels;
      const to = (y * width + x) * channels;
      out[to] = data[from + 2];
      out[to + 1] = data[from + 1];
      out[to + 2] = data[from];
      if (channels === 4) out[to + 3] = data[from + 3];
    }
  }
  return { out, width, height, channels };
}

// For files without normals: the average of the faces around each point.
function smoothNormals(position, normals, indices) {
  const sums = new Map();
  const key = (i) => position.slice(i * 3, i * 3 + 3).map((v) => v.toFixed(4)).join();
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => position.slice(indices[t + k] * 3, indices[t + k] * 3 + 3));
    const u = b.map((v, i) => v - a[i]);
    const w = c.map((v, i) => v - a[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (let k = 0; k < 3; k++) {
      const sum = sums.get(key(indices[t + k])) ?? [0, 0, 0];
      n.forEach((v, i) => { sum[i] += v; });
      sums.set(key(indices[t + k]), sum);
    }
  }
  for (let i = 0; i < position.length / 3; i++) {
    const n = sums.get(key(i)) ?? [0, 1, 0];
    const len = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) normals[i * 3 + k] = n[k] / len;
  }
}

function objPrimitive(doc, obj, scale, material) {
  const v = [], vt = [], vn = [], position = [], uv = [], normals = [], indices = [];
  const seen = new Map();
  for (const line of obj.split('\n')) {
    const [type, ...n] = line.trim().split(/\s+/);
    if (type === 'v') v.push(n.map((x) => x * scale));
    else if (type === 'vt') vt.push([+n[0], 1 - n[1]]);
    else if (type === 'vn') vn.push(n.map(Number));
    else if (type === 'f') {
      const ids = n.map((key) => {
        if (!seen.has(key)) {
          const [a, b, c] = key.split('/').map((x) => x - 1);
          seen.set(key, position.length / 3);
          position.push(...v[a]);
          uv.push(...vt[b]);
          normals.push(...(vn[c] ?? [0, 0, 0]));
        }
        return seen.get(key);
      });
      for (let i = 2; i < ids.length; i++) indices.push(ids[0], ids[i - 1], ids[i]);
    }
  }
  if (!vn.length) smoothNormals(position, normals, indices);
  const buffer = doc.getRoot().listBuffers()[0];
  const accessor = (kind, array) => doc.createAccessor().setType(kind).setArray(array).setBuffer(buffer);
  return doc.createPrimitive().setMaterial(material)
    .setAttribute('POSITION', accessor('VEC3', new Float32Array(position)))
    .setAttribute('NORMAL', accessor('VEC3', new Float32Array(normals)))
    .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(uv)))
    .setIndices(accessor('SCALAR', new Uint32Array(indices)));
}

// Savino "Traffic cone" (CC0), 0.7 m high.
async function cone() {
  const dir = '.cache/oga/traffic_cone';
  const doc = newModel();
  const material = doc.createMaterial('cone').setMetallicFactor(0).setRoughnessFactor(0.55)
    .setBaseColorTexture(await setTexture(doc, 'cone', sharp(`${dir}/low1.jpg`).resize(256, 256), 'color'));
  const obj = await readFile(`${dir}/low.obj`, 'utf8');
  const ys = obj.split('\n').filter((l) => l.startsWith('v ')).map((l) => +l.trim().split(/\s+/)[2]);
  const [low, high] = [Math.min(...ys), Math.max(...ys)];
  const scale = 0.7 / (high - low);
  addNode(doc, 'cone', [copyPrimitive(doc, objPrimitive(doc, obj, scale, material), move(0, -low * scale, 0), material)]);
  await finish(doc, 'assets/models/cone-1.glb');
}

// Market crate: a plastic crate filled with apples or limes.
async function fruit() {
  const doc = newModel();
  const load = async (name, size, prefix) => {
    const src = await io.read(`${PH}/${name}/${name}.gltf`);
    return { node: meshNodes(src)[0], materials: await phMaterials(doc, src, name, size, prefix) };
  };
  const crate = await load('plastic_crate_02', 512, 'crate-');
  const prims = crate.node.getMesh().listPrimitives().map((p) => reduceHard(copyPrimitive(doc, p, crate.node.getWorldMatrix(), crate.materials.get(p.getMaterial())), 420, 0.04, ['Prune']));
  for (const [name, x0] of [['food_apple_01', -0.12], ['food_lime_01', 0.12]]) {
    const food = await load(name, 256, `${name}-`);
    for (const p of food.node.getMesh().listPrimitives()) {
      const material = food.materials.get(p.getMaterial());
      const small = reduceHard(copyPrimitive(doc, p, food.node.getWorldMatrix(), material), 24, 0.4);
      for (let i = 0; i < 12; i++) prims.push(copyPrimitive(doc, small, move(x0 + ((i % 3) - 1) * 0.075, 0.18 + (i % 2) * 0.012, (Math.floor(i / 3) - 1.5) * 0.085), material));
    }
  }
  addNode(doc, 'fruit', prims);
  await doc.transform(mergePrimitives);
  await finish(doc, 'assets/models/fruit-1.glb');
}

// Nobiax "Palm tree v2" (CC0), scaled to 9.5 m.
async function palm() {
  const dir = '.cache/oga/palm_tree_v2';
  const doc = newModel();
  const { out, width, height, channels } = readTga(await readFile(`${dir}/diffus.tga`));
  const normal = readTga(await readFile(`${dir}/normal.tga`));
  // Fill the see-through pixels with leaf color, so the leaves have no dark edges.
  let sum = [0, 0, 0, 0];
  for (let i = 0; i < out.length; i += 4) if (out[i + 3] > 200 && out[i + 1] > out[i]) { sum[0] += out[i]; sum[1] += out[i + 1]; sum[2] += out[i + 2]; sum[3]++; }
  for (let i = 0; i < out.length; i += 4) if (out[i + 3] < 40) for (let c = 0; c < 3; c++) out[i + c] = sum[c] / sum[3];
  const raw = { width, height, channels };
  const material = doc.createMaterial('palm').setMetallicFactor(0).setRoughnessFactor(0.72)
    .setAlphaMode('MASK').setAlphaCutoff(0.42).setDoubleSided(true)
    .setBaseColorTexture(await setTexture(doc, 'palm-color', sharp(out, { raw }), 'color', { quality: 200 }))
    .setNormalTexture(await setTexture(doc, 'palm-normal', sharp(normal.out, { raw: { width: normal.width, height: normal.height, channels: normal.channels } }).removeAlpha(), 'normal'));
  addNode(doc, 'palm', [objPrimitive(doc, await readFile(`${dir}/palm_tree.obj`, 'utf8'), 9.5 / 439.7, material)]);
  // The same author's low-poly edition, for palms far away.
  const low = await readFile(`${dir}/palm_tree_lowpoly.obj`, 'utf8');
  const top = Math.max(...low.split('\n').filter((l) => l.startsWith('v ')).map((l) => +l.trim().split(/\s+/)[2]));
  addNode(doc, 'palm_far', [objPrimitive(doc, low, 9.5 / top, material)]);
  await finish(doc, 'assets/models/palm-2.glb');
}

// Copies the materials of a Poly Haven model with smaller textures.
async function phMaterials(doc, src, dir, size, prefix = '') {
  const cache = new Map();
  const load = async (texture, kind) => {
    if (!texture) return null;
    if (!cache.has(texture)) cache.set(texture, await setTexture(doc, prefix + cache.size, sharp(texture.getImage()).resize(size, size, { fit: 'fill' }), kind));
    return cache.get(texture);
  };
  const map = new Map();
  for (const m of src.getRoot().listMaterials()) {
    const arm = await load(m.getMetallicRoughnessTexture(), 'data');
    map.set(m, doc.createMaterial(m.getName()).setBaseColorFactor(m.getBaseColorFactor()).setAlphaMode(m.getAlphaMode())
      .setAlphaCutoff(m.getAlphaCutoff()).setDoubleSided(m.getDoubleSided()).setMetallicFactor(m.getMetallicFactor()).setRoughnessFactor(m.getRoughnessFactor())
      .setBaseColorTexture(await load(m.getBaseColorTexture(), 'color'))
      .setNormalTexture(await load(m.getNormalTexture(), 'normal'))
      .setMetallicRoughnessTexture(arm).setOcclusionTexture(m.getOcclusionTexture() ? arm : null));
  }
  return map;
}

async function facade() {
  const name = 'modular_urban_apartments_facade';
  const src = await io.read(`${PH}/${name}/${name}.gltf`);
  const doc = newModel();
  const materials = await phMaterials(doc, src, name, 1024, 'facade-');
  const nodes = new Map(meshNodes(src).map((n) => [n.getName().replace(`${name}_`, ''), n]));
  // name: [origin x, origin y, parts]. Every module is 3 m wide and starts at x = 0, y = 0.
  const modules = {
    door_large: [8, 0, ['wall_door_centered_large_01', 'door_centered_large_01']],
    door_small: [12, 0, ['wall_door_centered_small_01', 'door_centered_small_01']],
    blank: [-3, 0, ['wall_standard_standard_01']],
    window_double: [16, 4, ['wall_window_centered_double_01', 'window_centered_double_01']],
    window_large: [8, 4, ['wall_window_centered_large_01', 'window_centered_large_01']],
    window_small: [12, 4, ['wall_window_centered_small_01', 'window_centered_small_01']],
    top_double: [16, 12, ['wall_window_centered_double_03', 'window_centered_double_03']],
    dado: [-3, -1, ['dado_standard_standard_01']],
    dado_door_large: [8, -1, ['dado_door_centered_large_01']],
    cornice: [-3, 3.4, ['cornice_standard_standard_01']],
    crown: [-3, 4, ['crown_standard_standard_01']],
  };
  const versions = Object.entries(modules).flatMap(([key, m]) => (/^(door|window|top)/.test(key) ? [[key, m, false], [`${key}_far`, [m[0], m[1], m[2].slice(1)], true]] : [[key, m, false]]));
  for (const [key, [x, y, parts], far] of versions) {
    const prims = parts.flatMap((part) => {
      const node = nodes.get(part);
      if (!node) throw new Error(`No part ${part}`);
      return node.getMesh().listPrimitives().map((p) => {
        const copy = copyPrimitive(doc, p, node.getWorldMatrix(), materials.get(p.getMaterial()));
        const moved = copyPrimitive(doc, copy, move(-x, -y, 0), copy.getMaterial());
        if (/^(window|door)/.test(part)) return far ? reduceHard(moved, 110, 0.05) : reduceHard(moved, 460, 0.008);
        if (part.startsWith('crown')) return reduceHard(moved, 150, 0.02);
        return reduce(moved, part.startsWith('wall') ? 60 : 120, part.startsWith('wall') ? 0.001 : 0.008);
      });
    });
    addNode(doc, key, prims);
  }
  await finish(doc, 'assets/models/facade-2.glb');
}

// Leafy street tree. Trunk and branches come from the Poly Haven jacaranda (3.8 million triangles).
// The leaves become cards that show clusters of the same photographed leaves.
async function tree() {
  const dir = `${PH}/jacaranda_tree`;
  const src = await io.read(`${dir}/jacaranda_tree.gltf`);
  const doc = newModel();
  const SCALE = 0.42;
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  // Leaf photo: the black background becomes transparent.
  const cut = async (left, top, width, height) => {
    const { data, info } = await sharp(`${dir}/textures/jacaranda_tree_leaves_diff_1k.jpg`)
      .extract({ left, top, width, height }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < data.length; i += 4) data[i + 3] = Math.max(0, Math.min(255, (Math.max(data[i], data[i + 1]) - 28) * 7));
    return sharp(data, { raw: info }).png().toBuffer();
  };
  const fronds = await Promise.all([cut(160, 20, 864, 470), cut(0, 320, 440, 395), cut(240, 600, 784, 424)]);
  const cell = 512;
  const cells = [];
  for (let k = 0; k < 4; k++) {
    const parts = [];
    for (let i = 0; i < 17; i++) {
      const depth = i / 17;
      const size = Math.round(cell * (0.4 + rnd() * 0.16));
      const image = await sharp(await sharp(fronds[Math.floor(rnd() * 3)]).resize(size).modulate({ brightness: 0.45 + depth * 0.4, saturation: 1.25, hue: 6 }).png().toBuffer())
        .rotate(rnd() * 360, { background: '#0000' }).png().toBuffer();
      const { width, height } = await sharp(image).metadata();
      const a = rnd() * 6.283;
      const r = Math.sqrt(rnd()) * cell * 0.33;
      const clampTo = (v, max) => Math.round(Math.max(0, Math.min(max, v)));
      parts.push({ input: image, left: clampTo(cell / 2 + Math.cos(a) * r - width / 2, cell - width), top: clampTo(cell / 2 + Math.sin(a) * r - height / 2, cell - height) });
    }
    cells.push(await sharp({ create: { width: cell, height: cell, channels: 4, background: '#4a5a2600' } }).composite(parts).png().toBuffer());
  }
  const atlas = await sharp({ create: { width: 1024, height: 1024, channels: 4, background: '#4a5a2600' } })
    .composite(cells.map((input, i) => ({ input, left: (i % 2) * cell, top: Math.floor(i / 2) * cell }))).raw().toBuffer();
  for (let i = 0; i < atlas.length; i += 4) if (atlas[i + 3] < 30) { atlas[i] = 74; atlas[i + 1] = 90; atlas[i + 2] = 38; }
  const leafMaterial = doc.createMaterial('leaves').setMetallicFactor(0).setRoughnessFactor(0.7).setAlphaMode('MASK').setAlphaCutoff(0.4).setDoubleSided(true)
    .setBaseColorTexture(await setTexture(doc, 'leaves', sharp(atlas, { raw: { width: 1024, height: 1024, channels: 4 } }), 'color', { quality: 200 }));

  const node = meshNodes(src)[0];
  const [branches, trunk, leaves] = node.getMesh().listPrimitives();
  const bark = doc.createMaterial('bark').setMetallicFactor(0).setRoughnessFactor(0.95)
    .setBaseColorTexture(await setTexture(doc, 'bark', sharp(`${dir}/textures/jacaranda_tree_branches_diff_1k.jpg`).resize(512, 512), 'color'));
  const trunkMaterial = doc.createMaterial('trunk').setMetallicFactor(0).setRoughnessFactor(0.95)
    .setBaseColorTexture(await setTexture(doc, 'trunk', sharp(`${dir}/textures/jacaranda_tree_trunk_diff_1k.jpg`).resize(512, 512), 'color'));
  const small = move(0, 0, 0, SCALE);
  const prims = [
    reduceHard(copyPrimitive(doc, trunk, small, trunkMaterial), 700),
    reduceHard(copyPrimitive(doc, branches, small, bark), 1100),
  ];

  // One pair of cards for every crowded part of the crown.
  const positions = leaves.getAttribute('POSITION');
  const voxel = 0.82;
  const crowd = new Map();
  const v = [];
  const middle = [0, 0, 0];
  const count = positions.getCount();
  for (let i = 0; i < count; i += 3) {
    positions.getElement(i, v);
    const p = v.map((x) => x * SCALE);
    const key = p.map((x) => Math.floor(x / voxel)).join();
    const c = crowd.get(key) ?? { n: 0, sum: [0, 0, 0] };
    c.n++;
    for (let k = 0; k < 3; k++) { c.sum[k] += p[k]; middle[k] += (p[k] * 3) / count; }
    crowd.set(key, c);
  }
  const sorted = [...crowd.values()].sort((a, b) => b.n - a.n);
  const buffer = doc.getRoot().listBuffers()[0];
  const accessor = (kind, array) => doc.createAccessor().setType(kind).setArray(array).setBuffer(buffer);
  const cards = (chosen, scale) => {
  const [pos, nor, uv, index] = [[], [], [], []];
  for (const c of chosen) {
    const p = c.sum.map((x) => x / c.n);
    const out = p.map((x, k) => x - middle[k] + (k === 1 ? 1.1 : 0));
    const len = Math.hypot(...out);
    const n = out.map((x) => x / len);
    const half = (0.62 + rnd() * 0.24) * scale;
    const turn = rnd() * 3.14;
    for (let k = 0; k < 2; k++) {
      const a = turn + k * 1.57;
      const tilt = (rnd() - 0.5) * 1.3;
      const right = [Math.cos(a), 0, Math.sin(a)];
      const up = [-Math.sin(a) * Math.sin(tilt), Math.cos(tilt), Math.cos(a) * Math.sin(tilt)];
      const [cu, cv] = [rnd() < 0.5 ? 0 : 0.5, rnd() < 0.5 ? 0 : 0.5];
      const at = pos.length / 3;
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        pos.push(...p.map((q, i) => q + (right[i] * x + up[i] * y) * half));
        // Round normals, as on a ball of leaves, hide the flat cards.
        const bent = n.map((q, i) => q + (right[i] * x + up[i] * y) * 0.55);
        const size = Math.hypot(...bent);
        nor.push(...bent.map((q) => q / size));
        uv.push(cu + (x + 1) * 0.25, cv + (1 - y) * 0.25);
      }
      index.push(at, at + 1, at + 2, at, at + 2, at + 3);
    }
  }
  return doc.createPrimitive().setMaterial(leafMaterial)
    .setAttribute('POSITION', accessor('VEC3', new Float32Array(pos)))
    .setAttribute('NORMAL', accessor('VEC3', new Float32Array(nor)))
    .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(uv)))
    .setIndices(accessor('SCALAR', new Uint32Array(index)));
  };
  // Far away: every fourth part of the crown, with larger cards, and a plain trunk.
  const crown = sorted.slice(0, 420);
  const trunkFar = reduceHard(copyPrimitive(doc, trunk, small, trunkMaterial), 160, 0.2);
  prims.push(cards(crown, 1));
  addNode(doc, 'tree', prims);
  addNode(doc, 'tree_far', [trunkFar, cards(crown.filter((_, i) => i % 4 === 0), 1.75)]);
  await finish(doc, 'assets/models/tree-2.glb');
}

// Street props: [source, parts to use (or all), triangles, texture size]
const PROPS = {
  bench: ['modular_street_seating', /^(legs_single|crossbar|back_support_[rl]|arm_rest_0[12]|seat|seat_back)$/, 1600, 512],
  lamp: ['street_lamp_01', /./, 850, 512],
  hydrant: ['fire_hydrant', /^(?!.*aged).*$/, 1800, 512],
  can: ['metal_trash_can', /^(?!.*(rust|lid)).*$/, 700, 512],
  utility: ['utility_box_02', /./, 700, 512],
  aircon: ['exterior_aircon_unit', /^(?!.*rusted).*$/, 220, 512],
  planter: ['planter_box_01', /./, 500, 512],
  crate: ['wooden_crate_01', /./, 420, 512],
  box: ['cardboard_box_01', /./, 220, 512],
  table: ['painted_wooden_table', /./, 260, 512],
  cafe: ['outdoor_table_chair_set_01', /./, 1100, 512],
  covered_car: ['covered_car', /./, 1500, 512],
  shrub: ['shrub_04', /./, 420, 512],
  barrel: ['Barrel_01', /./, 420, 512],
  barrier: ['concrete_road_barrier_02', /./, 260, 512],
};

async function prop(key) {
  const [source, parts, target, size] = PROPS[key];
  const src = await io.read(`${PH}/${source}/${source}.gltf`);
  const doc = newModel();
  const materials = await phMaterials(doc, src, source, size, `${key}-`);
  const nodes = meshNodes(src).filter((n) => parts.test(n.getName()));
  const total = nodes.flatMap((n) => n.getMesh().listPrimitives()).reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const n of nodes) { const b = getBounds(n); for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], b.min[i]); max[i] = Math.max(max[i], b.max[i]); } }
  // Center on the ground.
  const center = move(-(min[0] + max[0]) / 2, -min[1], -(min[2] + max[2]) / 2);
  const prims = nodes.flatMap((n) => n.getMesh().listPrimitives().map((p) => {
    const copy = copyPrimitive(doc, copyPrimitive(doc, p, n.getWorldMatrix(), null), center, materials.get(p.getMaterial()));
    const now = copy.getIndices().getCount() / 3;
    return (['aircon', 'shrub', 'lamp', 'cafe', 'box'].includes(key) ? reduceHard : reduce)(copy, Math.max(12, (now * target) / total), 0.05);
  }));
  addNode(doc, key, prims);
  await doc.transform(mergePrimitives);
  await finish(doc, `assets/models/${key}-1.glb`);
}

const JOBS = { car, palm, facade, tree, cone, fruit, ...Object.fromEntries(Object.keys(PROPS).map((key) => [key, () => prop(key)])) };
const names = process.argv.slice(2);
await mkdir('assets/models', { recursive: true });
if (names.length === 1) await JOBS[names[0]]();
else {
  const queue = names.length ? names : Object.keys(JOBS);
  const self = fileURLToPath(import.meta.url);
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      await new Promise((done) => {
        execFile(process.execPath, [self, job], { maxBuffer: 1e8 }, (error, stdout, stderr) => {
          console.log(stdout.split('\n').filter((l) => /^(assets\/| {2}\w+: \d+ tri)/.test(l)).join('\n'));
          if (error) { console.error(job, stderr.slice(-700)); process.exitCode = 1; }
          done();
        });
      });
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
}
