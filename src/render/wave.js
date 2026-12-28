// The one who waits for a pizza waves: the right arm is held up and the forearm swings. The game's moves have no
// wave, so the arm is turned after the other moves. Nothing is created while the game runs.
import * as THREE from 'three';

const UPPER = new THREE.Vector3(-0.8, 0.4, 0.15).normalize();     // out to the right and up, seen from him
const lower = new THREE.Vector3();
const from = new THREE.Vector3();
const to = new THREE.Vector3();
const turn = new THREE.Quaternion();
const world = new THREE.Quaternion();
const above = new THREE.Quaternion();
const facing = new THREE.Quaternion();

// Turns a bone so that the next joint lies this way, seen from the person.
function point(object, bone, child, way) {
  child.getWorldPosition(from);
  bone.getWorldPosition(to);
  from.sub(to).normalize();
  to.copy(way).applyQuaternion(object.getWorldQuaternion(facing));
  turn.setFromUnitVectors(from, to);
  bone.getWorldQuaternion(world).premultiply(turn);
  bone.parent.getWorldQuaternion(above).invert();
  bone.quaternion.copy(above.multiply(world));
}

export function createWave(object) {
  const upper = object.getObjectByName('R_UpperArm');
  const fore = object.getObjectByName('R_Forearm');
  const hand = object.getObjectByName('R_Hand');
  const kept = [new THREE.Quaternion(), new THREE.Quaternion()];
  let raised = false;
  let time = 0;
  return {
    // Gives the arm back to the moves. Before they are played.
    restore() {
      if (!raised) return;
      upper.quaternion.copy(kept[0]);
      fore.quaternion.copy(kept[1]);
      raised = false;
    },
    pose(dt) {
      time += dt;
      kept[0].copy(upper.quaternion);
      kept[1].copy(fore.quaternion);
      raised = true;
      point(object, upper, fore, UPPER);
      point(object, fore, hand, lower.set(-0.15 + Math.sin(time * 9) * 0.55, 1, 0.2).normalize());
    },
  };
}
