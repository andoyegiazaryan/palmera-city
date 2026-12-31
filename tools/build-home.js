// The things in the rooms of a home, in one model file: assets/models/home-1.glb. Each is a node with its own name,
// standing on the floor at its middle; the lamp hangs from y = 0. Sources: Poly Haven (CC0), see assets/LICENSES.md.
// Run tools/make-home-view.js first: the framed photo shows that view.
// node tools/build-home.js
import { copyPrimitive, finish, getBounds, io, mergePrimitives, newModel, phMaterials, reduce, reduceHard, sharp } from './lib/model.js';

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

const doc = newModel();
const scene = doc.getRoot().listScenes()[0];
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
