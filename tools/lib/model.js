// Helpers to turn source models into small game models.
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRTextureBasisu } from '@gltf-transform/extensions';
import { compactPrimitive, dedup, getBounds, meshopt, prune, simplifyPrimitive, transformPrimitive, weldPrimitive } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { toKTX2 } from './ktx.js';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
export const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

export function newModel() {
  const doc = new Document();
  doc.createBuffer();
  doc.createScene('scene');
  return doc;
}

export const triangles = (prim) => prim.getIndices().getCount() / 3;

// Copies a primitive into another document, moved to world position, with a new material.
export function copyPrimitive(target, prim, matrix, material, { uv = true } = {}) {
  const out = target.createPrimitive().setMaterial(material);
  const buffer = target.getRoot().listBuffers()[0];
  for (const semantic of ['POSITION', 'NORMAL', 'TEXCOORD_0', 'TEXCOORD_1']) {
    const from = prim.getAttribute(semantic);
    if (!from || (!uv && semantic.startsWith('TEXCOORD'))) continue;
    const size = from.getElementSize();
    const array = new Float32Array(from.getCount() * size);
    const element = [];
    for (let i = 0; i < from.getCount(); i++) array.set(from.getElement(i, element), i * size);
    out.setAttribute(semantic, target.createAccessor().setType(from.getType()).setArray(array).setBuffer(buffer));
  }
  const count = prim.getIndices()?.getCount() ?? prim.getAttribute('POSITION').getCount();
  const indices = new Uint32Array(count);
  for (let i = 0; i < count; i++) indices[i] = prim.getIndices() ? prim.getIndices().getScalar(i) : i;
  out.setIndices(target.createAccessor().setType('SCALAR').setArray(indices).setBuffer(buffer));
  transformPrimitive(out, matrix);
  return out;
}

export function reduce(prim, target, error = 0.01, lockBorder = false) {
  weldPrimitive(prim);
  const now = triangles(prim);
  if (target < now) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: target / now, error, lockBorder });
  return prim;
}

// Stronger: also removes small loose parts, such as twigs.
export function reduceHard(prim, target, error = 0.1, flags = ['Prune', 'Permissive']) {
  weldPrimitive(prim);
  if (target >= triangles(prim)) return prim;
  const positions = prim.getAttribute('POSITION').getArray();
  const [indices] = MeshoptSimplifier.simplify(new Uint32Array(prim.getIndices().getArray()), positions, 3, Math.floor(target) * 3, error, flags);
  prim.getIndices().setArray(indices);
  compactPrimitive(prim);
  return prim;
}

export async function setTexture(doc, name, image, kind, options) {
  doc.createExtension(KHRTextureBasisu).setRequired(true);
  const data = await toKTX2(await image.png().toBuffer(), kind, options);
  return doc.createTexture(name).setMimeType('image/ktx2').setImage(data);
}

export async function finish(doc, file) {
  await doc.transform(dedup(), prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(file, doc);
  const lines = doc.getRoot().listNodes().filter((n) => n.getMesh()).map((n) => {
    const b = getBounds(n);
    const total = n.getMesh().listPrimitives().reduce((sum, p) => sum + triangles(p), 0);
    return `  ${n.getName()}: ${total} triangles, ${b.max.map((v, i) => (v - b.min[i]).toFixed(2)).join(' x ')} m`;
  });
  const size = (await io.writeBinary(doc)).length;
  console.log(`${file} ${(size / 1024).toFixed(0)} KB\n${lines.join('\n')}`);
}

export { getBounds, sharp, weldPrimitive };
