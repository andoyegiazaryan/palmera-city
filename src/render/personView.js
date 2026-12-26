// The player on foot. All people share one set of moves, because their skeletons have the same bones.
import * as THREE from 'three';
import { createMover } from './mover.js';
import { contactShadow } from './shadow.js';

export function createPersonView(first, moves) {
  const object = new THREE.Group();
  const spot = contactShadow(1.15, 1.15, true);
  object.add(spot);
  let model = null;
  let move = null;

  function dispose(old) {
    old.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      o.skeleton?.dispose();
      for (const value of Object.values(o.material)) if (value?.isTexture) value.dispose();
      o.material.dispose();
    });
  }

  function setModel(next) {
    if (model) { move.stop(); object.remove(model); dispose(model); }
    model = next;
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;                       // the moves can leave the box of the standing person
      if (o.material.alphaTest > 0) o.material.alphaToCoverage = true;
    });
    object.add(model);
    move = createMover(model, moves);
  }
  setModel(first);

  return {
    object, setModel, dispose,
    update(player, alpha, dt) {
      if (player.driving) return;
      const p = player.prev;
      const turn = Math.atan2(Math.sin(player.heading - p.heading), Math.cos(player.heading - p.heading));
      object.position.set(p.x + (player.x - p.x) * alpha, p.y + (player.y - p.y) * alpha, p.z + (player.z - p.z) * alpha);
      object.rotation.y = p.heading + turn * alpha;
      spot.position.y = 0.03;
      spot.visible = !player.air;
      move.update(player, dt);
    },
  };
}
