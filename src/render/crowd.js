// Many copies of one model. Only copies that can be seen are drawn: near ones with the detailed
// model, far ones with a simple model, if there is one.
import * as THREE from 'three';
import { config } from '../config.js';

const UP = new THREE.Vector3(0, 1, 0);
const VIEW = Math.cos(1.12);                 // half of the view angle, with a margin

export function createCrowd({ near, far = null, items, distance = 260, shadow = true }) {
  const group = new THREE.Group();
  const q = new THREE.Quaternion();
  const lean = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const own = items.map((item) => {
    q.setFromAxisAngle(UP, item.angle ?? 0);
    if (item.lean) q.premultiply(lean.setFromEuler(new THREE.Euler(item.lean[0], 0, item.lean[1])));
    s.setScalar(item.size ?? 1);
    if (item.stretch) s.y *= item.stretch;
    if (item.wide) { s.x *= item.wide; s.z *= item.wide; }
    return new THREE.Matrix4().compose(new THREE.Vector3(item.x, item.y ?? config.world.curb, item.z), q, s);
  });

  const levels = [near, far].map((model, level) => {
    const meshes = [];
    model?.traverse((child) => {
      if (!child.isMesh) return;
      const mesh = new THREE.InstancedMesh(child.geometry, child.material, items.length);
      const matrices = new Float32Array(items.length * 16);
      own.forEach((matrix, i) => m.multiplyMatrices(matrix, child.matrixWorld).toArray(matrices, i * 16));
      const colors = items[0]?.tint ? new Float32Array(items.flatMap((i) => i.tint.toArray())) : null;
      if (colors) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(items.length * 3), 3);
      mesh.castShadow = shadow && level === 0 && !/glass|bulb/.test(child.material.name);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      group.add(mesh);
      meshes.push({ mesh, matrices, colors });
    });
    return { meshes, count: 0 };
  });

  const put = (level, i) => {
    const n = level.count++;
    for (const { mesh, matrices, colors } of level.meshes) {
      for (let k = 0; k < 16; k++) mesh.instanceMatrix.array[n * 16 + k] = matrices[i * 16 + k];
      if (colors) for (let k = 0; k < 3; k++) mesh.instanceColor.array[n * 3 + k] = colors[i * 3 + k];
    }
  };

  return {
    group,
    // eye and look: position and direction of the camera
    update(eye, look, detail) {
      levels[0].count = levels[1].count = 0;
      for (let i = 0; i < items.length; i++) {
        const dx = items[i].x - eye.x;
        const dz = items[i].z - eye.z;
        const d = Math.hypot(dx, dz);
        // Nothing may fill the whole screen right in front of the camera.
        if (d > distance || d < 2) continue;
        // Things close behind the camera stay, because their shadows can be seen.
        if (d > 34 && dx * look.x + dz * look.z < d * VIEW) continue;
        put(far && d > detail ? levels[1] : levels[0], i);
      }
      for (const { meshes, count } of levels) {
        for (const { mesh, colors } of meshes) {
          mesh.count = count;
          mesh.visible = count > 0;
          mesh.instanceMatrix.needsUpdate = true;
          if (colors) mesh.instanceColor.needsUpdate = true;
        }
      }
    },
  };
}
