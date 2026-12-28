// What moves at the garage: the roller door, and the camera that watches the car there.
import * as THREE from 'three';
import { config } from '../config.js';
import { inGarage } from '../sim/garage.js';
import { MeshBuilder } from './mesh.js';

const SEEN = 60;                         // farther away the door is not drawn: the house is a simple box there
const PAINT = [0.2, 0.28, 0.36];
const RIB = [0.27, 0.36, 0.45];
const FOOT = [0.05, 0.055, 0.06];
const SLATS = 14;

export function createGarageView(city, material) {
  const door = city.paintDoor;
  const { width, height } = config.garage.room;
  const [nx, nz] = [Math.sin(door.angle), Math.cos(door.angle)];
  // A point near the door: out of the house, to the side (rightwards, seen from outside), and up.
  const at = (out, along, y) => new THREE.Vector3(door.x + nx * out + nz * along, config.world.curb + y, door.z + nz * out - nx * along);

  // The door hangs from its top edge and gets shorter as it rolls up. Each slat has a flat and a slanting part.
  const builder = new MeshBuilder();
  const half = width / 2;
  const slat = height / SLATS;
  const n = [nx, 0, nz];
  const up = [nx * 0.7, 0.7, nz * 0.7];
  const strip = (y0, y1, out0, out1, normal, color) => {
    const p = (along, y, out) => [nx * out + nz * along, y - height, nz * out - nx * along];
    builder.quad(p(-half, y0, out0), p(half, y0, out0), p(half, y1, out1), p(-half, y1, out1), normal, [0, 0, 1, 0, 1, 1, 0, 1], color);
  };
  for (let i = 0; i < SLATS; i++) {
    const y = i * slat;
    strip(y, y + slat * 0.72, 0.02, 0.02, n, i === 0 ? FOOT : PAINT);
    strip(y + slat * 0.72, y + slat, 0.02, -0.02, up, i === 0 ? FOOT : RIB);
  }
  const mesh = new THREE.Mesh(builder.build(), material);
  mesh.position.copy(at(-0.14, 0, height));
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;

  // Where the camera stands and looks: in front of the door, and in the bay while he chooses.
  const outside = { from: at(8.6, -4.6, 2.5), to: at(-1, 0, 0.9) };
  const inside = { from: at(-0.55, 2.05, 1.75), to: at(-config.garage.inside, -0.15, 0.05) };      // low, so the car is above the circles
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const own = new THREE.Vector3();
  let mix = 0;                           // how much of the picture is ours, not the camera behind the car

  return {
    mesh,
    get watching() { return mix > 0; },

    // After the follow camera has placed itself: takes over while the garage shows.
    update(state, dt, camera) {
      const { phase } = state.garage;
      const open = state.garage.door;
      mesh.visible = camera.position.distanceTo(mesh.position) < SEEN;
      mesh.scale.y = 1 - 0.93 * open;
      mesh.updateMatrix();
      const show = inGarage(state);
      if (!show && mix === 0) return;
      camera.getWorldDirection(own).multiplyScalar(6).add(camera.position);
      if (show) {
        const want = phase === 'choose' ? inside : outside;
        if (mix === 0) { from.copy(camera.position); to.copy(own); }
        mix = 1;
        const ease = 1 - Math.exp(-5 * dt);
        from.lerp(want.from, ease);
        to.lerp(want.to, ease);
      } else mix = Math.max(0, mix - dt * 2);
      const part = mix * mix * (3 - 2 * mix);
      camera.position.lerp(from, part);
      camera.lookAt(own.lerp(to, part));
      const fov = camera.fov + (config.garage.fov - camera.fov) * part;
      if (Math.abs(camera.fov - fov) > 0.01 || camera.near !== 0.2) {
        camera.fov = fov;
        camera.near = 0.2;
        camera.updateProjectionMatrix();
      }
    },
  };
}
