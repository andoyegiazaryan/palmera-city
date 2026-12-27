// The weapon on the shoulder of the player. Both hands reach for its handles, whatever the legs are doing.
import * as THREE from 'three';

// grips: where the hands go, measured from the middle of the weapon. It looks along +z, and +x is its left side.
// back: how far its middle is in front of the shoulder. size of the man; smaller people get smaller weapons.
const WEAPONS = {
  paint: { right: [0, -0.1, -0.06], left: [0.01, -0.11, 0.2], back: 0.19, side: -0.175, up: 0.075, kick: 0.05 },
  zapper: { right: [0, -0.05, -0.19], left: [0.02, -0.1, 0.02], back: 0.42, side: -0.165, up: -0.03, kick: 0.035 },
  thumper: { right: [0, -0.12, -0.18], left: [0.03, -0.12, 0.0], back: 0.52, side: -0.17, up: -0.05, kick: 0.09 },
};
const ARM = 0.2858;                          // upper arm of the man, in meters

const V = () => new THREE.Vector3();
const [shoulder, elbow, hand, goal, way, side, joint] = [V(), V(), V(), V(), V(), V(), V()];
const [turn, whole, above] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];

// Turns a bone so that the next one, which is at from, comes to to.
function point(bone, start, from, to) {
  turn.setFromUnitVectors(from.sub(start).normalize(), to.sub(start).normalize());
  bone.getWorldQuaternion(whole);
  bone.parent.getWorldQuaternion(above).invert();
  bone.quaternion.copy(above.multiply(turn).multiply(whole));
  bone.updateMatrixWorld(true);
}

// Bends an arm so that the hand reaches the goal. pole: where the elbow points
function reach(arm, target, pole) {
  shoulder.setFromMatrixPosition(arm.upper.matrixWorld);
  elbow.setFromMatrixPosition(arm.fore.matrixWorld);
  hand.setFromMatrixPosition(arm.hand.matrixWorld);
  const a = shoulder.distanceTo(elbow);
  const b = elbow.distanceTo(hand);
  way.copy(target).sub(shoulder);
  const d = Math.min(Math.max(way.length(), Math.abs(a - b) + 0.02), a + b - 0.004);
  way.normalize();
  const along = (a * a + d * d - b * b) / (2 * d);
  side.copy(pole).addScaledVector(way, -pole.dot(way)).normalize();
  joint.copy(shoulder).addScaledVector(way, along).addScaledVector(side, Math.sqrt(Math.max(0, a * a - along * along)));
  goal.copy(shoulder).addScaledVector(way, d);
  point(arm.upper, shoulder, elbow, joint);
  elbow.setFromMatrixPosition(arm.fore.matrixWorld);
  hand.setFromMatrixPosition(arm.hand.matrixWorld);
  point(arm.fore, elbow, hand, goal);
}

// person: the view of the player on foot. loading: { weapon: promise of its model }
export function createGunView(person, loading) {
  const group = new THREE.Group();
  const inner = new THREE.Group();
  group.add(inner);
  group.visible = false;
  const models = {};
  const weapons = {};                        // names that can be drawn, read by the simulation
  let model = null;
  let bones = null;
  let shots = 0;
  let kick = 0;
  let pitch = 0;
  const pole = V();
  const spot = V();

  for (const [name, promise] of Object.entries(loading)) {
    promise.then((scene) => {
      scene.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.material.envMapIntensity = 1.2; } });
      scene.visible = false;
      models[name] = scene;
      weapons[name] = true;
      inner.add(scene);
    });
  }

  function findBones() {
    const now = person.object.children.find((o) => o.getObjectByName('R_UpperArm'));
    if (now === model) return;
    model = now;
    const bone = (name) => model.getObjectByName(name);
    const arm = (s) => ({ upper: bone(`${s}_UpperArm`), fore: bone(`${s}_Forearm`), hand: bone(`${s}_Hand`) });
    model.updateMatrixWorld(true);
    bones = { neck: bone('Neck'), right: arm('R'), left: arm('L') };
    // The length of an arm says how tall somebody is, whatever he does at the moment.
    bones.size = bones.right.fore.position.length() / ARM;
  }

  return {
    group, weapons,
    get ready() { return Object.keys(models).length > 0; },
    update(player, dt) {
      const gun = WEAPONS[player.weapon];
      // Not in his hands while they are fists, or while he is down, or near somebody who has given up.
      const fists = player.fist || player.peace || player.punch >= 0 || player.hurt >= 0 || player.down >= 0;
      group.visible = !player.driving && !fists && person.object.visible && Boolean(models[player.weapon]);
      if (player.shots !== shots) { shots = player.shots; kick = 1; }
      kick = Math.max(0, kick - dt * 9);
      if (!group.visible) return;
      findBones();
      for (const [name, scene] of Object.entries(models)) scene.visible = name === player.weapon;
      // Not aiming: it rests on the shoulder, pointing up a little.
      const wanted = player.aiming > 0 ? Math.min(0.75, player.pitch) : 0.16;
      pitch += (wanted - pitch) * Math.min(1, dt * 12);

      const { object } = person;
      object.updateMatrixWorld(true);
      const { size } = bones;
      spot.setFromMatrixPosition(bones.neck.matrixWorld);
      object.worldToLocal(spot);
      spot.x += gun.side * size;
      spot.y += gun.up * size;
      spot.z += 0.03 * size;
      group.position.copy(object.localToWorld(spot));
      group.rotation.set(-pitch - kick * 0.05, object.rotation.y, 0, 'YXZ');
      group.scale.setScalar(size);
      inner.position.z = gun.back - kick * gun.kick;
      group.updateMatrixWorld(true);

      const { matrixWorld } = inner;
      reach(bones.right, spot.set(...gun.right).applyMatrix4(matrixWorld), pole.set(-0.75, -1, -0.15).transformDirection(object.matrixWorld));
      reach(bones.left, spot.set(...gun.left).applyMatrix4(matrixWorld), pole.set(0.55, -1, 0.1).transformDirection(object.matrixWorld));
    },
  };
}
