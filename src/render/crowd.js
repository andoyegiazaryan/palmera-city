// Many copies of one model, shared by all blocks. Blocks put their copies in and take them out.
// Only copies that can be seen are drawn: near ones with the detailed model, far ones with a
// simple model, if there is one.
import * as THREE from 'three';
import { config } from '../config.js';

const UP = new THREE.Vector3(0, 1, 0);
const VIEW = Math.cos(1.12);                 // half of the view angle, with a margin

// An instanced mesh with room for more copies. It only gets a bigger one when blocks need it.
export function createPool(source, setup) {
  const pool = { mesh: null, room: 0, group: new THREE.Group() };
  pool.reserve = (count) => {
    if (count <= pool.room) return;
    pool.room = Math.max(count, pool.room * 2, 16);
    if (pool.mesh) { pool.group.remove(pool.mesh); pool.mesh.dispose(); }
    pool.mesh = new THREE.InstancedMesh(source.geometry, source.material, pool.room);
    pool.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    pool.mesh.matrixAutoUpdate = false;
    pool.mesh.frustumCulled = false;
    pool.mesh.count = 0;
    pool.mesh.visible = false;
    setup(pool.mesh);
    pool.group.add(pool.mesh);
  };
  return pool;
}

export function createCrowd({ near, far = null, distance = 260, shadow = true, tinted = false }) {
  const group = new THREE.Group();
  const q = new THREE.Quaternion();
  const lean = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const own = new THREE.Matrix4();
  const parts = new Map();                   // block id: its copies

  const levels = [near, far].map((model, level) => {
    const meshes = [];
    model?.traverse((child) => {
      if (!child.isMesh) return;
      const pool = createPool(child, (mesh) => {
        mesh.castShadow = shadow && level === 0 && !/glass|bulb/.test(child.material.name);
        mesh.receiveShadow = true;
        if (tinted) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3), 3);
      });
      group.add(pool.group);
      meshes.push({ pool, matrix: child.matrixWorld });
    });
    return { meshes, count: 0 };
  });

  const put = (level, part, i) => {
    const n = level.count++;
    for (let j = 0; j < level.meshes.length; j++) {
      const { mesh } = level.meshes[j].pool;
      const from = part.matrices[level === levels[0] ? 0 : 1][j];
      for (let k = 0; k < 16; k++) mesh.instanceMatrix.array[n * 16 + k] = from[i * 16 + k];
      if (tinted) for (let k = 0; k < 3; k++) mesh.instanceColor.array[n * 3 + k] = part.colors[i * 3 + k];
    }
  };

  const crowd = {
    group, distance,
    add(id, items) {
      if (!items.length) return;
      const part = {
        items, colors: tinted ? new Float32Array(items.flatMap((i) => i.tint.toArray())) : null,
        matrices: levels.map(({ meshes }) => meshes.map(() => new Float32Array(items.length * 16))),
      };
      items.forEach((item, i) => {
        q.setFromAxisAngle(UP, item.angle ?? 0);
        if (item.lean) q.premultiply(lean.setFromEuler(new THREE.Euler(item.lean[0], 0, item.lean[1])));
        s.setScalar(item.size ?? 1);
        if (item.stretch) s.y *= item.stretch;
        if (item.wide) { s.x *= item.wide; s.z *= item.wide; }
        own.compose(new THREE.Vector3(item.x, item.y ?? config.world.curb, item.z), q, s);
        levels.forEach(({ meshes }, l) => meshes.forEach(({ matrix }, j) => m.multiplyMatrices(own, matrix).toArray(part.matrices[l][j], i * 16)));
      });
      parts.set(id, part);
      let total = 0;
      for (const p of parts.values()) total += p.items.length;
      for (const { meshes } of levels) for (const { pool } of meshes) pool.reserve(total);
    },
    remove(id) { parts.delete(id); },
    // eye and look: position and direction of the camera
    update(eye, look, detail) {
      levels[0].count = levels[1].count = 0;
      for (const part of parts.values()) {
        const { items } = part;
        for (let i = 0; i < items.length; i++) {
          const dx = items[i].x - eye.x;
          const dz = items[i].z - eye.z;
          const d = Math.hypot(dx, dz);
          // Nothing may fill the whole screen right in front of the camera.
          if (d > crowd.distance || d < 2) continue;
          // Things close behind the camera stay, because their shadows can be seen.
          if (d > 34 && dx * look.x + dz * look.z < d * VIEW) continue;
          put(far && d > detail ? levels[1] : levels[0], part, i);
        }
      }
      for (const { meshes, count } of levels) {
        for (const { pool: { mesh } } of meshes) {
          if (!mesh) continue;
          mesh.count = count;
          mesh.visible = count > 0;
          mesh.instanceMatrix.needsUpdate = true;
          if (tinted) mesh.instanceColor.needsUpdate = true;
        }
      }
    },
  };
  return crowd;
}
