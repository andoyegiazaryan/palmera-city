// The things in the rooms of a home, in one model file: assets/models/home-1.glb. Each is a node with its own name,
// standing on the floor at its middle; the lamp hangs from y = 0. Sources: Poly Haven (CC0), and from Sketchfab the
// bed, sofa, kitchen, fridge and wardrobe (CC BY 4.0), see assets/LICENSES.md.
// Run tools/make-home-view.js first: the framed photo shows that view.
// node tools/build-home.js
import { compactPrimitive, weldPrimitive } from '@gltf-transform/functions';
import { copyPrimitive, finish, getBounds, io, mergePrimitives, newModel, phMaterials, reduce, reduceHard, setTexture, sharp, triangles } from './lib/model.js';

const move = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

// name: [folder, source, triangles, texture size, options]. hang: measured from its top. parts: which nodes.
// hard: may also drop small loose parts. without: materials that are left out.
const THINGS = {
  bedside: ['home', 'side_table_01', 500, 256],
  coffeeTable: ['home', 'modern_coffee_table_01', 600, 512],
  chair: ['home', 'painted_wooden_chair_01', 720, 256],
  lamp: ['home', 'modern_ceiling_lamp_01', 600, 256, { hang: true }],
  frame: ['home', 'standing_picture_frame_02', 300, 256, { without: /glass/ }],
  pillows: ['home', 'throw_pillows_01', 1000, 256],
  vase: ['home', 'ceramic_vase_01', 400, 256],
  shell: ['home', 'lambis_shell', 800, 256],
  plant: ['polyhaven', 'pachira_aquatica_01', 3200, 512, { parts: /_a$/, hard: true }],
  basket: ['polyhaven', 'wicker_basket_01', 600, 256, { hard: true }],
  apple: ['polyhaven', 'food_apple_01', 120, 256, { hard: true }],
};

// The framed photo shows our own sea instead of the photo that came with it: there were people on its beach.
async function ownPhoto(src) {
  const texture = src.getRoot().listMaterials().find((m) => /artwork/.test(m.getName())).getBaseColorTexture();
  // The part of the square picture that the frame shows.
  const [left, width, height] = [148, 730, 1024];
  const sea = await sharp('.cache/home-build/view.png').extract({ left: 1440, top: 120, width: 470, height: 660 })
    .resize(width, height).png().toBuffer();
  texture.setImage(await sharp(sea).extend({ left, right: height - width - left, extendWith: 'copy' }).png().toBuffer());
}

// The vase was photographed with a price sticker on it: painted over with the color beside it.
async function noSticker(src) {
  const [material] = src.getRoot().listMaterials();
  for (const texture of [material.getBaseColorTexture(), material.getMetallicRoughnessTexture()]) {
    const image = sharp(texture.getImage()).removeAlpha();
    const { data } = await image.clone().extract({ left: 540, top: 128, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
    const patch = { create: { width: 60, height: 74, channels: 3, background: { r: data[0], g: data[1], b: data[2] } } };
    texture.setImage(await image.composite([{ input: patch, left: 570, top: 91 }]).png().toBuffer());
  }
}

// ---- The five big pieces. Each comes as one GLB file and gets its own treatment. ----

// Colors as they look on screen (sRGB); in the files and the vertices they are linear.
const linear = (rgb) => rgb.map((v) => ((v / 255 + 0.055) / 1.055) ** 2.4);
// The light wood of the cupboards and the sofa, of one kind with the warm floor.
const WOOD = [196, 158, 120];

// The wooden parts of a picture, moved to that color with their grain. What is grey or black stays.
async function woodPicture(texture, size) {
  const { data } = await sharp(texture.getImage()).resize(size, size, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const wooden = (i) => data[i] - data[i + 2] > 18;
  const sum = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < data.length; i += 3) {
    if (!wooden(i)) continue;
    for (let k = 0; k < 3; k++) sum[k] += data[i + k];
    count++;
  }
  const gain = WOOD.map((v, k) => v / (sum[k] / count));
  for (let i = 0; i < data.length; i += 3) if (wooden(i)) for (let k = 0; k < 3; k++) data[i + k] = Math.min(255, data[i + k] * gain[k]);
  return sharp(data, { raw: { width: size, height: size, channels: 3 } });
}

// One color for every corner of a primitive.
function paint(prim, color) {
  const count = prim.getAttribute('POSITION').getCount();
  const array = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) array.set(color, i * 3);
  return prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(array).setBuffer(doc.getRoot().listBuffers()[0]));
}

// The loose parts of a primitive, each with its size and its middle.
function looseParts(prim) {
  const position = prim.getAttribute('POSITION');
  const index = prim.getIndices().getArray();
  const known = new Map();
  const parent = [];
  const id = [];
  const element = [];
  for (let i = 0; i < position.getCount(); i++) {
    const key = position.getElement(i, element).map((v) => v.toFixed(5)).join();
    if (!known.has(key)) { known.set(key, parent.length); parent.push(parent.length); }
    id.push(known.get(key));
  }
  const find = (a) => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
  for (let t = 0; t < index.length; t += 3) for (const j of [1, 2]) parent[find(id[index[t]])] = find(id[index[t + j]]);
  const parts = new Map();
  for (let t = 0; t < index.length; t += 3) {
    const root = find(id[index[t]]);
    if (!parts.has(root)) parts.set(root, { index: [], min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
    const part = parts.get(root);
    for (let j = 0; j < 3; j++) {
      part.index.push(index[t + j]);
      position.getElement(index[t + j], element).forEach((v, k) => { part.min[k] = Math.min(part.min[k], v); part.max[k] = Math.max(part.max[k], v); });
    }
  }
  return [...parts.values()].map((p) => ({ index: p.index, size: p.max.map((v, k) => v - p.min[k]), middle: p.max.map((v, k) => (v + p.min[k]) / 2) }));
}

// A part as a primitive of its own.
function cut(prim, index) {
  const identity = move(0, 0, 0);
  const copy = copyPrimitive(doc, prim, identity, prim.getMaterial());
  copy.getIndices().setArray(new Uint32Array(index));
  compactPrimitive(copy);
  return copy;
}

// The primitives of a source, in meters, standing on the floor at their middle. size: meters for one unit of it.
async function big(name, size) {
  const src = await io.read(`.cache/home/${name}/${name}.glb`);
  const all = src.getRoot().listNodes().filter((n) => n.getMesh());
  const { min, max } = getBounds(src.getRoot().listScenes()[0]);
  const place = [size, 0, 0, 0, 0, size, 0, 0, 0, 0, size, 0, -size * (min[0] + max[0]) / 2, -size * min[1], -size * (min[2] + max[2]) / 2, 1];
  const prims = all.flatMap((n) => n.getMesh().listPrimitives().map((p) => ({
    from: p.getMaterial(), prim: copyPrimitive(doc, copyPrimitive(doc, p, n.getWorldMatrix(), null), place, null),
  })));
  return { src, prims };
}

const plain = (name, roughness, metalness = 0) => doc.createMaterial(name).setRoughnessFactor(roughness).setMetallicFactor(metalness);

// The bed came all dark grey. Its bedding keeps its pattern, made light, and each part gets a color.
async function bed() {
  const { src, prims } = await big('bed', 0.0052);
  const [{ prim }] = prims;
  const [source] = src.getRoot().listMaterials();
  const colors = { frame: [52, 112, 146], sheet: [236, 238, 240], pillow: [244, 242, 236], blanket: [240, 182, 72] };
  const parts = looseParts(prim).map((p) => {
    const [x, y] = [p.size[0] / 0.0052, p.middle[1] / 0.0052];
    const kind = x < 20 && p.index.length > 3000 ? 'knob' : x > 300 ? 'blanket' : x > 200 && y > 90 && y < 120 ? 'sheet' : y > 140 && y < 180 ? 'pillow' : 'frame';
    return { ...p, kind };
  });
  // Where each kind lies in the picture, to make each as light as the others.
  const side = 512;
  const kinds = ['frame', 'sheet', 'pillow', 'blanket'];
  const uv = prim.getAttribute('TEXCOORD_0');
  const shapes = kinds.flatMap((kind, k) => parts.filter((p) => p.kind === kind).flatMap((p) => Array.from({ length: p.index.length / 3 }, (_, t) => {
    const points = [0, 1, 2].map((j) => uv.getElement(p.index[t * 3 + j], []).map((v) => (v * side).toFixed(1)).join()).join(' ');
    const grey = `rgb(${(k + 1) * 50},0,0)`;
    return `<polygon points="${points}" fill="${grey}" stroke="${grey}" stroke-width="2"/>`;
  })));
  const map = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" shape-rendering="crispEdges">${shapes.join('')}</svg>`))
    .removeAlpha().raw().toBuffer();
  const grey = await sharp(source.getBaseColorTexture().getImage()).resize(side, side).removeAlpha().greyscale().raw().toBuffer();
  const sum = [0, 0, 0, 0, 0];
  const count = [0, 0, 0, 0, 0];
  const kindAt = (i) => Math.round(map[i * 3] / 50);
  for (let i = 0; i < grey.length; i++) { sum[kindAt(i)] += grey[i]; count[kindAt(i)]++; }
  const light = 204;
  const out = Buffer.from(grey.map((v, i) => (kindAt(i) ? Math.min(255, light + (v * light) / (sum[kindAt(i)] / count[kindAt(i)]) - light) : v)));
  const material = plain('bed', 0.9)
    .setBaseColorTexture(await setTexture(doc, 'bed-color', sharp(out, { raw: { width: side, height: side, channels: 1 } }).toColourspace('srgb'), 'color'))
    .setNormalTexture(await setTexture(doc, 'bed-normal', sharp(source.getNormalTexture().getImage()).resize(side, side), 'normal'));
  const [base] = linear([light, light, light]);
  const mesh = doc.createMesh('bed');
  for (const p of parts) {
    const part = cut(prim, p.index).setMaterial(material);
    const now = triangles(part);
    if (p.kind === 'knob') reduceHard(part, 60, 0.5);
    else reduce(part, p.kind === 'blanket' ? 1700 : p.kind === 'sheet' ? 900 : p.kind === 'pillow' ? 600 : now, 0.02);
    mesh.addPrimitive(paint(part, linear(colors[p.kind === 'knob' ? 'frame' : p.kind]).map((v) => v / base)));
  }
  return mesh;
}

async function sofa() {
  const { src, prims } = await big('sofa', 1);
  const [wood, cloth] = src.getRoot().listMaterials();
  const to = new Map([
    [wood, plain('sofa-wood', 0.7).setBaseColorTexture(await setTexture(doc, 'sofa-wood', await woodPicture(wood.getBaseColorTexture(), 256), 'color'))],
    [cloth, plain('sofa-cloth', 0.93).setBaseColorFactor([1, 0.95, 0.87, 1]).setBaseColorTexture(await setTexture(doc, 'sofa-cloth', sharp(cloth.getBaseColorTexture().getImage()).resize(256, 256), 'color'))],
  ]);
  const mesh = doc.createMesh('sofa');
  for (const { from, prim } of prims) {
    weldPrimitive(prim);
    mesh.addPrimitive(prim.setMaterial(to.get(from)));
  }
  return mesh;
}

// The kitchen: its wood, its tiles and its counter keep their pictures, everything of one color is painted into the
// corners, so that it is drawn as one. The sixteen legs are behind the boards at the foot and are left out.
async function kitchen() {
  const { src, prims } = await big('kitchen', 0.74);
  const find = (start) => src.getRoot().listMaterials().find((m) => m.getName().startsWith(start));
  const tile = find('Wall_Tiles');
  const to = new Map([
    ['Beech', plain('kitchen-wood', 0.65).setBaseColorTexture(await setTexture(doc, 'kitchen-wood', await woodPicture(find('Beech').getBaseColorTexture(), 512), 'color'))],
    ['Wall_Tiles', plain('kitchen-tiles', 0.3)
      .setBaseColorTexture(await setTexture(doc, 'tiles-color', sharp(tile.getBaseColorTexture().getImage()).resize(256, 256), 'color'))
      .setNormalTexture(await setTexture(doc, 'tiles-normal', sharp(tile.getNormalTexture().getImage()).resize(256, 256), 'normal'))],
    ['Granite', plain('kitchen-stone', 0.45).setBaseColorTexture(await setTexture(doc, 'stone-color', sharp(find('Granite').getBaseColorTexture().getImage()).resize(256, 256), 'color'))],
  ]);
  const painted = plain('kitchen-paint', 0.4, 0.3);
  const mesh = doc.createMesh('kitchen');
  for (const { from, prim } of prims) {
    if (from.getName() === 'Aluminum_-_Brushed_-_Radial_Pattern_2') continue;
    const textured = [...to.keys()].find((k) => from.getName().startsWith(k));
    weldPrimitive(prim);
    if (textured) mesh.addPrimitive(prim.setMaterial(to.get(textured)));
    else {
      prim.setAttribute('TEXCOORD_0', null);
      mesh.addPrimitive(paint(prim.setMaterial(painted), from.getBaseColorFactor().slice(0, 3)));
    }
  }
  return mesh;
}

// The fridge: its picture was only soft spots of color. It is enamel in a pale sea green now, with dark handles.
// The magnets, the notes and the little calendar are left out, and the plate at its back.
async function fridge() {
  const { prims } = await big('fridge', 0.9);
  const enamel = plain('fridge', 0.25, 0.2);
  const mesh = doc.createMesh('fridge');
  for (const { prim } of prims) {
    for (const p of looseParts(prim)) {
      const widest = Math.max(...p.size);
      const body = p.size[0] > 0.5;
      const handle = !body && p.size[1] > 0.2 && widest < 0.5;
      if (!body && !handle) continue;
      const part = cut(prim, p.index).setMaterial(enamel);
      part.setAttribute('TEXCOORD_0', null);
      mesh.addPrimitive(paint(part, linear(body ? [196, 224, 214] : [70, 74, 80])));
    }
  }
  return mesh;
}

async function wardrobe() {
  const { src, prims } = await big('wardrobe', 1);
  const [source] = src.getRoot().listMaterials();
  const material = plain('wardrobe', 0.75).setBaseColorTexture(await setTexture(doc, 'wardrobe-color', await woodPicture(source.getBaseColorTexture(), 512), 'color'));
  const mesh = doc.createMesh('wardrobe');
  for (const { prim } of prims) mesh.addPrimitive(reduceHard(prim.setMaterial(material), 1100, 0.02));
  return mesh;
}

const doc = newModel();
const scene = doc.getRoot().listScenes()[0];
for (const [name, make] of Object.entries({ bed, sofa, kitchen, fridge, wardrobe })) scene.addChild(doc.createNode(name).setMesh(await make()));
for (const [name, [folder, source, target, size, options = {}]] of Object.entries(THINGS)) {
  const src = await io.read(`.cache/${folder}/${source}/${source}.gltf`);
  if (name === 'frame') await ownPhoto(src);
  if (name === 'vase') await noSticker(src);
  const materials = await phMaterials(doc, src, source, size, `${name}-`);
  const nodes = src.getRoot().listNodes().filter((n) => n.getMesh() && (!options.parts || options.parts.test(n.getName())));
  const all = nodes.flatMap((n) => n.getMesh().listPrimitives().filter((p) => !options.without?.test(p.getMaterial().getName())).map((p) => [n, p]));
  const total = all.reduce((sum, [, p]) => sum + p.getIndices().getCount() / 3, 0);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const n of nodes) {
    const b = getBounds(n);
    for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], b.min[i]); max[i] = Math.max(max[i], b.max[i]); }
  }
  const center = move(-(min[0] + max[0]) / 2, -(options.hang ? max[1] : min[1]), -(min[2] + max[2]) / 2);
  const mesh = doc.createMesh(name);
  for (const [n, p] of all) {
    const copy = copyPrimitive(doc, copyPrimitive(doc, p, n.getWorldMatrix(), null), center, materials.get(p.getMaterial()));
    const now = copy.getIndices().getCount() / 3;
    mesh.addPrimitive((options.hard ? reduceHard : reduce)(copy, Math.max(12, (now * target) / total), 0.05));
  }
  scene.addChild(doc.createNode(name).setMesh(mesh));
}
await doc.transform(mergePrimitives);
await finish(doc, 'assets/models/home-1.glb');
