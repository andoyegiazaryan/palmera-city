// Draws all drones together. They come later than the city, so the model loads while the player already drives.
import * as THREE from 'three';
import { createPool } from './crowd.js';
import { contactShadow } from './shadow.js';

const ROOM = 4;
const lerp = THREE.MathUtils.lerp;

export function createDroneView(loading, world) {
  const group = new THREE.Group();
  const spots = createPool(contactShadow(1.7, 1.7, true), (mesh) => { mesh.renderOrder = 3; });
  spots.reserve(ROOM);
  let mesh = null;
  let cold = true;                           // not on the graphics card yet
  const base = new THREE.Matrix4();
  const m = new THREE.Matrix4();
  const tilt = new THREE.Euler(0, 0, 0, 'YXZ');

  loading.then((scene) => {
    scene.updateMatrixWorld(true);
    const source = scene.getObjectByProperty('isMesh', true);
    base.copy(source.matrixWorld);
    mesh = new THREE.InstancedMesh(source.geometry, source.material, ROOM);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    source.material.envMapIntensity = 1.2;
    mesh.visible = false;
    group.add(mesh, spots.group);
  });

  return {
    group,
    get ready() { return mesh !== null; },
    update(state, alpha) {
      if (!mesh) return;
      let count = 0;
      const { drones } = state.police;
      for (let i = 0; i < state.drones.length + drones.length; i++) {
        const d = i < state.drones.length ? state.drones[i] : drones[i - state.drones.length];
        if (!d.on || count >= ROOM) continue;
        const p = d.prev;
        const x = lerp(p.x, d.x, alpha);
        const y = lerp(p.y, d.y, alpha);
        const z = lerp(p.z, d.z, alpha);
        const turn = Math.atan2(Math.sin(d.heading - p.heading), Math.cos(d.heading - p.heading));
        const heading = p.heading + turn * alpha;
        const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
        // Leans into its way, and shakes when it is hit.
        const shake = Math.sin(d.time * 55) * d.shake * 0.16;
        const lean = d.down > 0 ? Math.min(1, d.down * 1.5) : 0;
        tilt.set((d.vx * sin + d.vz * cos) * 0.045 + shake + lean * 0.55, heading, -(d.vx * cos - d.vz * sin) * 0.045 + shake * 0.7 + lean * 0.4);
        mesh.setMatrixAt(count, m.makeRotationFromEuler(tilt).setPosition(x, y, z).multiply(base));
        const ground = world.groundHeight(x, z);
        const small = Math.max(0.55, 1 - (y - ground) * 0.05);
        spots.mesh.setMatrixAt(count++, m.makeScale(small, 1, small).setPosition(x, ground + 0.035, z));
      }
      for (const one of [mesh, spots.mesh]) {
        one.count = count;
        one.visible = count > 0;
        if (count) one.instanceMatrix.needsUpdate = true;
      }
      // With the first crime it is drawn once, too small to see, so that the picture does not stop when the
      // first police drone comes.
      if (cold && state.chaos.points > 0) {
        cold = false;
        if (count) return;
        mesh.setMatrixAt(0, m.makeScale(0, 0, 0));
        mesh.count = 1;
        mesh.visible = true;
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
