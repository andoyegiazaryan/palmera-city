// Draws the things that can be smashed, wherever they are at the moment.
import * as THREE from 'three';
import { createPool } from './crowd.js';
import { MeshBuilder } from './mesh.js';

const DISTANCE = { fruit: 45, cafe: 65, cone: 80, fence: 100, canopy: 170 };
const VIEW = Math.cos(1.12);

// Wooden garden fence, 2 m wide.
function fenceModel(material) {
  const b = new MeshBuilder();
  const tint = [1.35, 1.3, 1.2];
  for (const y of [0.25, 0.78]) b.box(0, y, -0.03, 2.02, 0.09, 0.035, 0, 0.9, tint, 0.8);
  for (let i = 0; i < 13; i++) b.box(-0.93 + i * 0.155, 0.04, 0.012, 0.105, 1.02 + (i % 2) * 0.03, 0.022, 0, 0.7, tint.map((v) => v * (0.88 + ((i * 5) % 7) * 0.03)), 0.6);
  return new THREE.Mesh(b.build(), material);
}

// Striped market roof on four wooden posts.
function canopyModel(wood, cloth) {
  const group = new THREE.Group();
  const posts = new MeshBuilder();
  for (const [x, z] of [[-1.35, -0.8], [1.35, -0.8], [-1.35, 0.8], [1.35, 0.8]]) posts.box(x, 0, z, 0.06, 2.3, 0.06, 0, 0.8, [1, 0.9, 0.75], 0.6);
  const roof = new MeshBuilder();
  const red = [0.62, 0.13, 0.1];
  const white = [0.95, 0.92, 0.85];
  const stripes = 10;
  for (let i = 0; i < stripes; i++) {
    const x0 = -1.55 + (i / stripes) * 3.1;
    const x1 = -1.55 + ((i + 1) / stripes) * 3.1;
    const tint = i % 2 ? white : red;
    const uv = [0, 0, 0.1, 0, 0.1, 0.4, 0, 0.4];
    for (const s of [1, -1]) {
      const [a, c] = s > 0 ? [x0, x1] : [x1, x0];
      roof.quad([a, 2.2, 1.05 * s], [c, 2.2, 1.05 * s], [c, 2.72, 0], [a, 2.72, 0], [0, 0.89, 0.45 * s], uv, tint);
      roof.quad([a, 2.02, 1.05 * s], [c, 2.02, 1.05 * s], [c, 2.2, 1.05 * s], [a, 2.2, 1.05 * s], [0, 0, s], uv, tint, [0.85, 0.85, 1, 1]);
    }
  }
  group.add(new THREE.Mesh(posts.build(), wood), new THREE.Mesh(roof.build(), cloth));
  return group;
}

// Blocks add their things, and take them out again.
export function createSmashView(state, models, materials) {
  const group = new THREE.Group();
  const cloth = materials.plaster.clone();
  Object.assign(cloth, { side: THREE.DoubleSide, name: 'cloth', onBeforeCompile() {}, customProgramCacheKey: () => 'cloth' });
  const sources = {
    ...Object.fromEntries(['cone', 'box', 'crate', 'fruit', 'can', 'table', 'cafe', 'barrel'].map((name) => [name, models[name]])),
    fence: fenceModel(materials.wood), canopy: canopyModel(materials.wood, cloth),
  };
  const kinds = new Map();
  for (const [kind, model] of Object.entries(sources)) {
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const meshes = [];
    model.traverse((child) => {
      if (!child.isMesh) return;
      const pool = createPool(child, (mesh) => { mesh.castShadow = mesh.receiveShadow = true; });
      group.add(pool.group);
      meshes.push({ pool, own: child.matrixWorld.clone() });
    });
    // Boxes and crates are drawn larger than the scanned originals.
    kinds.set(kind, { parts: new Map(), meshes, scale: kind === 'box' ? 1.5 : 1, middle: (box.max.y - box.min.y) / 2 });
  }

  const place = new THREE.Matrix4();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler(0, 0, 0, 'YXZ');
  const p = new THREE.Vector3();
  const size = new THREE.Vector3();
  const offset = new THREE.Vector3();
  return {
    group,
    add(id) {
      const g = state.smashGroups.find((one) => one.piece === id);
      if (!g) return;
      for (const [kind, { parts, meshes }] of kinds) {
        const items = state.smash.slice(g.from, g.to).filter((s) => s.kind === kind);
        if (!items.length) continue;
        parts.set(id, items);
        let total = 0;
        for (const part of parts.values()) total += part.length;
        for (const { pool } of meshes) pool.reserve(total);
      }
    },
    remove(id) { for (const { parts } of kinds.values()) parts.delete(id); },
    update(eye, look) {
      for (const [kind, k] of kinds) {
        const far = DISTANCE[kind] ?? 80;
        let n = 0;
        for (const items of k.parts.values()) for (let i = 0; i < items.length; i++) {
          const s = items[i];
          const dx = s.x - eye.x;
          const dz = s.z - eye.z;
          const d = Math.hypot(dx, dz);
          if (d > far || (d > 16 && dx * look.x + dz * look.z < d * VIEW)) continue;
          // A standing thing is placed by its base, a fallen one by its middle.
          const middle = k.middle * k.scale;
          const fallen = Math.min(1, Math.abs(s.tilt) / 1.5);
          q.setFromEuler(e.set(s.tilt, s.angle, 0));
          offset.set(0, -middle, 0).applyQuaternion(q);
          p.set(s.x + offset.x, s.y + middle * (1 - fallen) + offset.y, s.z + offset.z);
          place.compose(p, q, size.setScalar(k.scale));
          for (let j = 0; j < k.meshes.length; j++) k.meshes[j].pool.mesh.setMatrixAt(n, m.multiplyMatrices(place, k.meshes[j].own));
          n++;
        }
        for (let j = 0; j < k.meshes.length; j++) {
          const { mesh } = k.meshes[j].pool;
          if (!mesh) continue;
          mesh.count = n;
          mesh.visible = n > 0;
          mesh.instanceMatrix.needsUpdate = true;
        }
      }
    },
  };
}
