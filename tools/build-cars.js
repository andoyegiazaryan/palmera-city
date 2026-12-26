// Turns the nine cars of Daniel Zhabotinsky (CC BY 4.0) and the red sports car into game models.
// node tools/build-cars.js            all cars and the shared textures
// node tools/build-cars.js van truck  only these cars
//
// All cars share one atlas. Badges are left out, license plates are blank, and the brand text on
// the tires is painted over. The original files stay in .cache/ and are never committed.
import { mkdir, writeFile } from 'node:fs/promises';
import { getBounds, copyPrimitive, finish, io, newModel, reduce, reduceHard, sharp, triangles, weldPrimitive } from './lib/model.js';
import { toKTX2 } from './lib/ktx.js';

const DIR = '.cache/cars';
const SOURCES = {
  sedan: 'kiri10', limo: 'carter98', classic: 'kiri86', hatch: 'milano95', wagon: 'fairheaven84',
  suv: 'urban10', pickup: 'conquer89', van: 'shvan92', truck: 'lct07',
};

// ---------- atlas: 2048 pixels, tiles as [x, y, size]
const SIZE = 2048;
const TILES = {
  lights: [0, 0, 1024], tire: [1024, 0, 1024],
  body: [0, 1024, 512], bottomA: [512, 1024, 512], bottomB: [1024, 1024, 512], bottomC: [1536, 1024, 512],
  seatsA: [0, 1536, 512], seatsB: [512, 1536, 512], trim: [1024, 1536, 256], swatches: [1536, 1536, 512],
};
// Where the pictures come from: car, material, and the strength of its metal and roughness.
const PICTURES = {
  lights: ['kiri10', 'UCB_Lights_and_Glass', 0, 0.12], tire: ['kiri10', 'RB1c_Tire_1k', 0.9, 1], body: ['kiri10', 'Kiri10_bodymat', 1, 1],
  bottomA: ['kiri10', 'UCB_BOTTOM_LT', 1, 1], bottomB: ['lct07', 'UCB_BOTTOM', 1, 1], bottomC: ['kiri86', 'UCB_BOTTOM_GT', 1, 1],
  seatsA: ['kiri10', 'UCB_Interiors_2', 1, 1], seatsB: ['shvan92', 'UCB_Interiors_1', 1, 1], trim: ['carter98', 'UCB_GenMaskTrim', 0.8, 1],
};
const TILE_OF = {
  UCB_Lights_and_Glass: 'lights', UCB_Lights_and_Glass_Transperent: 'lights', RB1c_Tire_1k: 'tire', UCB_BOTTOM_LT: 'bottomA', UCB_BOTTOM: 'bottomB', UCB_BOTTOM_GT: 'bottomC',
  UCB_Interior_Trim: 'bottomC', UCB_Interiors_2: 'seatsA', UCB_Interiors_1: 'seatsB', UCB_GenMaskTrim: 'trim',
};
// Plain colors: [red, green, blue, metal, roughness], colors as in glTF (linear). Eight in a row, 64 pixels each.
const SWATCHES = {
  paint: [1, 1, 1, 0.35, 0.32], trim: [0.018, 0.018, 0.02, 0.2, 0.42], black: [0.012, 0.012, 0.012, 0, 0.7], glass: [0.01, 0.014, 0.016, 0, 0.03],
  seats: [0.09, 0.045, 0.028, 0, 0.55], mirror: [0.8, 0.82, 0.85, 1, 0.05], headlight: [1, 1, 1, 0, 0.1], brakelight: [0.85, 0.012, 0.012, 0, 0.15],
  plate: [0.62, 0.62, 0.58, 0, 0.45], rim: [0.42, 0.43, 0.45, 0.9, 0.28], tyre: [0.026, 0.026, 0.027, 0, 0.95], tread: [0.02, 0.02, 0.021, 0, 0.9], disc: [0.4, 0.4, 0.4, 1, 0.4],
};
const swatch = (name) => {
  const i = Object.keys(SWATCHES).indexOf(name);
  const [x, y] = TILES.swatches;
  return [(x + (i % 8) * 64 + 32) / SIZE, (y + Math.floor(i / 8) * 64 + 32) / SIZE];
};

const cache = new Map();
const read = (name) => { if (!cache.has(name)) cache.set(name, io.read(`${DIR}/${name}.glb`)); return cache.get(name); };
const raw = async (image, size) => (await sharp(image).resize(size, size, { kernel: 'lanczos3' }).ensureAlpha().raw().toBuffer());
const toSrgb = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));

// The text on the tire stands on a ring. Every pixel of the ring gets the middle value of its circle.
function cleanTire(data, size) {
  const scale = size / 1024;
  const [cx, cy] = [423.5 * scale, 600 * scale];
  const [inner, outer] = [277 * scale, 408 * scale];
  const rings = new Map();
  const each = (visit) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const r = Math.hypot(x - cx, y - cy);
        if (r >= inner && r <= outer && x < 851 * scale) visit((y * size + x) * 4, Math.round(r * 2));
      }
    }
  };
  each((at, ring) => { if (!rings.has(ring)) rings.set(ring, [[], [], []]); for (let c = 0; c < 3; c++) rings.get(ring)[c].push(data[at + c]); });
  // The darker part of each circle is plain rubber, the brighter part is text.
  for (const list of rings.values()) for (let c = 0; c < 3; c++) { list[c].sort((a, b) => a - b); list[c] = list[c][Math.floor(list[c].length * 0.4)]; }
  each((at, ring) => { for (let c = 0; c < 3; c++) data[at + c] = rings.get(ring)[c]; });
}

async function buildAtlas() {
  const color = Buffer.alloc(SIZE * SIZE * 3);
  const surface = Buffer.alloc(SIZE * SIZE * 3);
  for (let i = 0; i < SIZE * SIZE; i++) surface[i * 3 + 1] = 200;
  const put = (target, [x0, y0], size, pixel) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) target.set(pixel(x, y), ((y0 + y) * SIZE + x0 + x) * 3);
  };
  for (const [tile, [car, name, metal, rough]] of Object.entries(PICTURES)) {
    const material = (await read(car)).getRoot().listMaterials().find((m) => m.getName() === name);
    const size = TILES[tile][2];
    const base = material.getBaseColorTexture() && await raw(material.getBaseColorTexture().getImage(), size);
    const data = material.getMetallicRoughnessTexture() && await raw(material.getMetallicRoughnessTexture().getImage(), size);
    if (tile === 'tire') { cleanTire(base, size); cleanTire(data, size); }
    put(color, TILES[tile], size, (x, y) => (base ? base.subarray((y * size + x) * 4, (y * size + x) * 4 + 3) : [255, 255, 255]));
    put(surface, TILES[tile], size, (x, y) => {
      const at = (y * size + x) * 4;
      const [g, b] = data ? [data[at + 1], data[at + 2]] : [255, 255];
      // Car paint: smooth and a little metallic. The marks of the original map stay as fine differences.
      if (tile === 'body') return [0, 46 + g * 0.09, 60 + b * 0.12];
      return [0, Math.max(26, g * rough), b * metal];
    });
  }
  for (const [name, [r, g, b, metal, rough]] of Object.entries(SWATCHES)) {
    const [u, v] = swatch(name);
    const corner = [u * SIZE - 32, v * SIZE - 32];
    put(color, corner, 64, (x, y) => (name === 'plate' && (x < 3 || y < 3 || x > 60 || y > 60) ? [70, 72, 78] : [toSrgb(r), toSrgb(g), toSrgb(b)]));
    put(surface, corner, 64, () => [0, rough * 255, metal * 255]);
  }
  const picture = (data) => sharp(data, { raw: { width: SIZE, height: SIZE, channels: 3 } }).png().toBuffer();
  await mkdir('screenshots', { recursive: true });
  for (const [name, data, kind] of [['color', color, 'color'], ['data', surface, 'data']]) {
    const png = await picture(data);
    await writeFile(`screenshots/cars-atlas-${name}.png`, png);         // to look at, not committed
    const ktx = await toKTX2(png, kind, { quality: kind === 'color' ? 200 : 140 });
    await writeFile(`assets/textures/cars-${name}-1.ktx2`, ktx);
    console.log(`cars-${name}: ${(ktx.length / 1024).toFixed(0)} KB`);
  }
}

// ---------- geometry

// Pictures that repeat: every triangle moves into the first copy of the picture.
function insideTile(prim) {
  const uv = prim.getAttribute('TEXCOORD_0').getArray();
  if (uv.every((v) => v >= -0.001 && v <= 1.001)) return;
  const index = prim.getIndices().getArray();
  for (const semantic of ['POSITION', 'NORMAL', 'TEXCOORD_0']) {
    const a = prim.getAttribute(semantic);
    const n = a.getElementSize();
    const from = a.getArray();
    const out = new Float32Array(index.length * n);
    index.forEach((v, i) => { for (let k = 0; k < n; k++) out[i * n + k] = from[v * n + k]; });
    if (n === 2) {
      for (let t = 0; t < index.length; t += 3) {
        for (let k = 0; k < 2; k++) {
          const shift = Math.floor((out[t * 2 + k] + out[t * 2 + 2 + k] + out[t * 2 + 4 + k]) / 3);
          for (let j = 0; j < 3; j++) out[(t + j) * 2 + k] = Math.min(1, Math.max(0, out[(t + j) * 2 + k] - shift));
        }
      }
    }
    a.setArray(out);
  }
  prim.getIndices().setArray(Uint32Array.from(index, (_, i) => i));
}

// Adds what the game needs: places in the atlas, and a color with red: painted, green: open to the sky.
function dress(prim, place, painted, shade) {
  const buffer = prim.getAttribute('POSITION').getBuffer();
  const count = prim.getAttribute('POSITION').getCount();
  const uv = prim.getAttribute('TEXCOORD_0');
  uv.setArray(Float32Array.from(uv.getArray(), (v, i) => place(v, i % 2, i >> 1)));
  const color = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) color.set([painted ? 1 : 0, shade(i), 0, 1], i * 4);
  prim.setAttribute('COLOR_0', uv.clone().setType('VEC4').setArray(color).setBuffer(buffer));
  return prim;
}
const tilePlace = (tile) => (v, axis) => { const t = TILES[tile]; return (t[axis] + 1 + v * (t[2] - 2)) / SIZE; };
const swatchPlace = (name) => (_, axis) => swatch(name)[axis];

function merge(doc, prims, material) {
  const buffer = doc.getRoot().listBuffers()[0];
  const out = doc.createPrimitive().setMaterial(material);
  for (const [semantic, type] of [['POSITION', 'VEC3'], ['NORMAL', 'VEC3'], ['TEXCOORD_0', 'VEC2'], ['COLOR_0', 'VEC4']]) {
    const arrays = prims.map((p) => p.getAttribute(semantic).getArray());
    const array = new Float32Array(arrays.reduce((n, a) => n + a.length, 0));
    let at = 0;
    for (const a of arrays) { array.set(a, at); at += a.length; }
    out.setAttribute(semantic, doc.createAccessor().setType(type).setArray(array).setBuffer(buffer));
  }
  const indices = [];
  let offset = 0;
  for (const p of prims) {
    for (const i of p.getIndices().getArray()) indices.push(i + offset);
    offset += p.getAttribute('POSITION').getCount();
  }
  return out.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(indices)).setBuffer(buffer));
}

function add(doc, name, groups) {
  const mesh = doc.createMesh(name);
  for (const [prims, material] of groups) if (prims.length) mesh.addPrimitive(merge(doc, prims, material));
  doc.getRoot().listScenes()[0].addChild(doc.createNode(name).setMesh(mesh));
}

// A flat box with one side for the blank plate.
function plate(doc, box, front, material) {
  const [w, h] = [Math.min(0.17, (box.max[0] - box.min[0]) / 2), Math.min(0.09, (box.max[1] - box.min[1]) / 2)];
  const [x, y] = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2];
  const s = front ? 1 : -1;
  const z = (front ? box.max[2] : box.min[2]) + s * 0.012;
  const [u, v] = swatch('plate');
  const e = 31 / SIZE;
  const buffer = doc.getRoot().listBuffers()[0];
  const data = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  return doc.createPrimitive().setMaterial(material).setIndices(data('SCALAR', new Uint32Array([0, 1, 2, 0, 2, 3])))
    .setAttribute('POSITION', data('VEC3', new Float32Array([x - w * s, y - h, z, x + w * s, y - h, z, x + w * s, y + h, z, x - w * s, y + h, z])))
    .setAttribute('NORMAL', data('VEC3', new Float32Array([0, 0, s, 0, 0, s, 0, 0, s, 0, 0, s])))
    .setAttribute('TEXCOORD_0', data('VEC2', new Float32Array([u - e, v + e, u + e, v + e, u + e, v - e, u - e, v - e])))
    .setAttribute('COLOR_0', data('VEC4', new Float32Array([0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1])));
}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const moved = (x, y, z) => [...IDENTITY.slice(0, 12), x, y, z, 1];
const halfTurn = (x, y, z) => [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, x, y, z, 1];
// The simple model is one mesh with everything in it, for cars that are farther away.
const recolor = (doc, prim, matrix, material) => {
  const out = copyPrimitive(doc, prim, matrix, material);
  return out.setAttribute('COLOR_0', prim.getAttribute('COLOR_0').clone());
};
const lessOf = (prim, share, error, least = 12) => (triangles(prim) <= least ? prim : reduceHard(prim, Math.max(least, triangles(prim) * share), error, ['Permissive']));

async function buildCar(type) {
  const source = await read(SOURCES[type]);
  const doc = newModel();
  const M = { solid: doc.createMaterial('solid'), glass: doc.createMaterial('glass').setAlphaMode('BLEND') };
  const nodes = source.getRoot().listNodes().filter((n) => n.getMesh());
  const whole = getBounds(source.getRoot().listScenes()[0]);
  const [cx, cz] = [(whole.min[0] + whole.max[0]) / 2, (whole.min[2] + whole.max[2]) / 2];
  // The files look along x. In the game, cars look along z and their left side is +x.
  const turn = [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, cz, 0, -cx, 1];
  const times = (m) => {
    const out = [];
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) out.push([0, 1, 2, 3].reduce((s, k) => s + turn[k * 4 + r] * m[c * 4 + k], 0));
    return out;
  };
  const near = { solid: [], glass: [] };
  const far = [];
  const wheels = [];
  for (const node of nodes) {
    const name = node.getName();
    for (const prim of node.getMesh().listPrimitives()) {
      const material = prim.getMaterial().getName();
      if (material === 'Carbadges_misc_U' || /Caliper|Enginebay|Enginbay/i.test(name)) continue;
      const make = () => {
        const copy = copyPrimitive(doc, prim, times(node.getWorldMatrix()), M.solid);
        insideTile(copy);
        weldPrimitive(copy);
        return copy;
      };
      const copy = make();
      const p = copy.getAttribute('POSITION').getArray();
      const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      p.forEach((v, i) => { box.min[i % 3] = Math.min(box.min[i % 3], v); box.max[i % 3] = Math.max(box.max[i % 3], v); });
      if (material === 'Numberplates_Misk_U') {
        const blank = plate(doc, box, box.max[2] > 0, M.solid);
        near.solid.push(blank);
        far.push(recolor(doc, blank, IDENTITY, M.solid));
        continue;
      }
      if (/Wh(ee|el)l|Whell/i.test(name) && material === 'RB1c_Tire_1k') { wheels.push({ prim: copy, box }); continue; }
      const painted = /body/i.test(material) && !TILE_OF[material];
      const glass = material === 'UCB_Lights_and_Glass_Transperent';
      const tile = painted ? 'body' : TILE_OF[material];
      if (!tile) throw new Error(`${type}: no tile for ${material}`);
      const inside = /Interior|Steering/i.test(name) || tile.startsWith('seats');
      const under = tile.startsWith('bottom') && !inside;
      const finishPart = (part) => {
        const n = part.getAttribute('NORMAL').getArray();
        return dress(part, tilePlace(tile), painted, (i) => (inside ? 0.45 : n[i * 3 + 1] < -0.5 ? 0.35 : 1));
      };
      const simple = make();
      const count = triangles(copy);
      if (inside) reduceHard(copy, Math.max(24, count * 0.28), 0.05);
      else if (under) reduceHard(copy, Math.max(24, count * 0.4), 0.02);
      else if (painted) reduce(copy, count * 0.8, 0.0012, true);
      (glass ? near.glass : near.solid).push(finishPart(copy.setMaterial(glass ? M.glass : M.solid)));
      if (inside || /Suspension|Exhaust/i.test(name)) continue;
      lessOf(simple, under ? 0.07 : painted ? 0.26 : 0.4, under ? 0.2 : 0.02);
      far.push(finishPart(simple));
    }
  }

  const middle = ({ box }) => box.min.map((v, i) => (v + box.max[i]) / 2);
  const front = wheels.filter((w) => middle(w)[2] > 0 && middle(w)[0] > 0);
  const rear = wheels.filter((w) => middle(w)[2] < 0 && middle(w)[0] > 0);
  const first = front[0];
  const [wx, wy, wz] = middle(first);
  const radius = (first.box.max[1] - first.box.min[1]) / 2;
  const rearZ = middle(rear[0])[2];
  const wheelParts = front.map(({ prim }) => {
    const copy = copyPrimitive(doc, prim, moved(-wx, -wy, -wz), M.solid);
    if (triangles(copy) > 700) reduce(copy, 700, 0.02);
    return dress(copy, tilePlace('tire'), false, () => 1);
  });
  for (const { prim } of wheels.filter((w, i, all) => all.findIndex((o) => Math.hypot(middle(o)[0] - middle(w)[0], middle(o)[2] - middle(w)[2]) < 0.2) === i)) {
    far.push(dress(lessOf(copyPrimitive(doc, prim, IDENTITY, M.solid), 0.1, 0.2, 80), tilePlace('tire'), false, () => 1));
  }
  add(doc, 'near', [[near.solid, M.solid], [near.glass, M.glass]]);
  add(doc, 'far', [[far, M.solid]]);
  add(doc, 'wheel', [[wheelParts, M.solid]]);
  await finish(doc, `assets/models/car-${type}-1.glb`);
  const size = whole.max.map((v, i) => v - whole.min[i]);
  console.log(`  config: length: ${size[0].toFixed(2)}, width: ${size[2].toFixed(2)}, height: ${size[1].toFixed(2)}, axles: [${wz.toFixed(2)}, ${rearZ.toFixed(2)}], track: ${wx.toFixed(2)}, wheel: ${radius.toFixed(3)}, wheelY: ${wy.toFixed(3)}`);
}

// The red sports car was simplified by tools/build-models.js. Here its plain colors move into the atlas.
async function buildSports() {
  const source = await io.read('.cache/khronos/sports.glb');
  const doc = newModel();
  const M = { solid: doc.createMaterial('solid'), glass: doc.createMaterial('glass').setAlphaMode('BLEND') };
  const shadeOf = await sportsShade();
  const parts = { body: [], wheel: [] };
  for (const node of source.getRoot().listNodes().filter((n) => n.getMesh())) {
    for (const prim of node.getMesh().listPrimitives()) {
      const name = prim.getMaterial().getName();
      const part = copyPrimitive(doc, prim, node.getWorldMatrix(), M[name === 'glass' ? 'glass' : 'solid']);
      const second = part.getAttribute('TEXCOORD_1')?.getArray();
      part.setAttribute('TEXCOORD_1', null);
      if (!part.getAttribute('TEXCOORD_0')) {
        const p = part.getAttribute('POSITION');
        part.setAttribute('TEXCOORD_0', p.clone().setType('VEC2').setArray(new Float32Array(p.getCount() * 2)));
      }
      const hidden = prim.getMaterial().getOcclusionTexture();
      dress(part, swatchPlace(name), name === 'paint', (i) => (hidden && second ? shadeOf(second[i * 2], second[i * 2 + 1]) : 1));
      parts[node.getName()].push(part);
    }
  }
  const glass = (p) => p.getMaterial() === M.glass;
  const far = parts.body.filter((p) => triangles(p) > 30).map((p) => {
    const copy = recolor(doc, p, IDENTITY, M.solid);
    return lessOf(copy, 0.24, 0.03, 24);
  });
  for (const [x, z] of [[0.985, 1.49], [-0.985, 1.49], [0.985, -1.315], [-0.985, -1.315]]) {
    for (const p of parts.wheel) far.push(lessOf(recolor(doc, p, (x > 0 ? moved : halfTurn)(x, 0.385, z), M.solid), 0.1, 0.2, 24));
  }
  add(doc, 'near', [[parts.body.filter((p) => !glass(p)), M.solid], [parts.body.filter(glass), M.glass]]);
  add(doc, 'far', [[far, M.solid]]);
  add(doc, 'wheel', [[parts.wheel, M.solid]]);
  await finish(doc, 'assets/models/car-sports-1.glb');
}

// Baked shade of the sports car, read from its source picture.
async function sportsShade() {
  const textures = (await io.read('.cache/khronos/CarConcept.glb')).getRoot().listTextures();
  const data = await raw(textures[2].getImage(), 1024);
  return (u, v) => data[(Math.min(1023, Math.max(0, Math.floor(v * 1024))) * 1024 + Math.min(1023, Math.max(0, Math.floor(u * 1024)))) * 4] / 255;
}

const wanted = process.argv.slice(2);
const jobs = Object.keys(SOURCES).filter((t) => !wanted.length || wanted.includes(t)).map((t) => buildCar(t));
if (!wanted.length || wanted.includes('sports')) jobs.push(buildSports());
if (!wanted.length || wanted.includes('atlas')) jobs.push(buildAtlas());
await Promise.all(jobs);
