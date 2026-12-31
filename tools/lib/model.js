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

// Merges the primitives of each mesh that share a material.
export function mergePrimitives(doc) {
  const buffer = doc.getRoot().listBuffers()[0];
  for (const mesh of doc.getRoot().listMeshes()) {
    const groups = Map.groupBy(mesh.listPrimitives(), (p) => p.getMaterial());
    for (const [material, prims] of groups) {
      if (prims.length < 2) continue;
      const names = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'TEXCOORD_1', 'COLOR_0'].filter((n) => prims.some((p) => p.getAttribute(n)));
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

// Copies the materials of a Poly Haven model with smaller textures.
export async function phMaterials(doc, src, dir, size, prefix = '') {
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

export { getBounds, sharp, weldPrimitive };
