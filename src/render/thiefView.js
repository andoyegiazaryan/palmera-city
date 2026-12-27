// The thief and the fist fight on screen.
import * as THREE from 'three';

// The hands of the players are open, and their models have no finger bones. This gives a person a second shape with
// closed hands: every finger bends at the knuckle and once more at its middle, and the thumb lies across them. It
// returns how to close them, 0 to 1. In the frame of a hand bone the fingers point along +x, the palm looks towards
// +y, and the thumb is on the side of -z on the left hand and +z on the right one.
export function closeFists(person) {
  const meshes = [];
  person.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  const closed = meshes.filter(addFist);
  return (amount) => { for (const mesh of closed) mesh.morphTargetInfluences[0] = amount; };
}

const BEND = [(78 * Math.PI) / 180, (95 * Math.PI) / 180];    // at the knuckle, at the middle of the finger
const smooth = (t) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };

function addFist(mesh) {
  const { position, normal, skinIndex, skinWeight } = mesh.geometry.attributes;
  const { bones, boneInverses } = mesh.skeleton;
  const moved = new Float32Array(position.count * 3);
  const turned = new Float32Array(position.count * 3);
  let any = false;
  for (const side of ['L_Hand', 'R_Hand']) {
    const hand = bones.findIndex((b) => b.name.endsWith(side));
    if (hand < 0) continue;
    const into = new THREE.Matrix4().multiplyMatrices(boneInverses[hand], mesh.bindMatrix);
    const back = into.clone().invert();
    const intoNormal = new THREE.Matrix3().getNormalMatrix(into);
    const backNormal = new THREE.Matrix3().getNormalMatrix(back);
    const own = [];                                             // the points that belong to this hand
    let length = 0;                                             // from the wrist to the longest finger tip
    for (let i = 0; i < position.count; i++) {
      let weight = 0;
      for (let k = 0; k < 4; k++) if (skinIndex.getComponent(i, k) === hand) weight += skinWeight.getComponent(i, k);
      if (weight < 0.6) continue;
      const p = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(into);
      own.push([i, p]);
      length = Math.max(length, p.x);
    }
    const thumb = side === 'L_Hand' ? -1 : 1;
    const folded = foldThumb(own, length, thumb);
    const knuckle = length * 0.52;
    const middle = new THREE.Vector3(length * 0.72, length * 0.03, 0);
    const first = new THREE.Vector3(knuckle, 0, 0);
    const axis = new THREE.Vector3(0, 0, 1);
    for (const [i, p] of own) {
      let q;
      let turn;                                                 // what happens to the normal of the point
      if (folded.has(i)) {
        ({ q, turn } = folded.get(i));
      } else {
        if (p.z * thumb > length * 0.2 && p.x < knuckle + length * 0.09) continue;
        const tip = smooth((p.x - middle.x) / (length * 0.07) + 0.5);
        const all = smooth((p.x - knuckle) / (length * 0.12) + 0.5);
        if (all === 0) continue;
        q = p.clone().sub(middle).applyAxisAngle(axis, BEND[1] * tip).add(middle);
        q.sub(first).applyAxisAngle(axis, BEND[0] * all).add(first);
        turn = new THREE.Quaternion().setFromAxisAngle(axis, BEND[1] * tip + BEND[0] * all);
      }
      q.applyMatrix4(back).sub(new THREE.Vector3().fromBufferAttribute(position, i)).toArray(moved, i * 3);
      const was = new THREE.Vector3().fromBufferAttribute(normal, i);
      was.clone().applyMatrix3(intoNormal).normalize().applyQuaternion(turn)
        .applyMatrix3(backNormal).normalize().sub(was).toArray(turned, i * 3);
      any = true;
    }
  }
  if (!any) return false;
  mesh.geometry.morphTargetsRelative = true;
  mesh.geometry.morphAttributes.position = [new THREE.BufferAttribute(moved, 3)];
  mesh.geometry.morphAttributes.normal = [new THREE.BufferAttribute(turned, 3)];
  mesh.updateMorphTargets();
  return true;
}

// The thumb, as two straight parts from its root: where the model has them, and where they go in a fist.
function foldThumb(own, length, side) {
  const unit = length / 18.5;                                   // centimeters of a grown man's hand
  const place = (x, y, out) => new THREE.Vector3(x * unit, y * unit, out * side * unit);
  const root = place(2.7, 0.6, 3.2);
  const points = own.filter(([, p]) => p.z * side > 3 * unit && p.x < 13 * unit);
  let tip = null;                                               // not of the first finger: that one lies lower
  for (const [, p] of points) if (p.y > 1.2 * unit && p.z * side > 3.6 * unit && (!tip || p.distanceTo(root) > tip.distanceTo(root))) tip = p;
  const moved = new Map();
  if (!tip) return moved;
  const middle = root.clone().lerp(tip, 0.5);
  const to = [root, place(5.8, 1.8, 4), place(8.8, 2.8, 3.2)];
  const from = [root, middle, tip];
  const turns = [0, 1].map((k) => new THREE.Quaternion().setFromUnitVectors(
    from[k + 1].clone().sub(from[k]).normalize(), to[k + 1].clone().sub(to[k]).normalize()));
  const still = new THREE.Quaternion();
  for (const [i, p] of points) {
    const way = tip.clone().sub(root);
    const along = p.clone().sub(root).dot(way) / way.lengthSq();   // 0 at the root, 1 at the tip
    if (p.distanceTo(root.clone().addScaledVector(way, Math.min(1, Math.max(0, along)))) > 2.3 * unit) continue;
    const second = smooth((along - 0.5) / 0.2 + 0.5);
    const near = p.clone().sub(from[0]).applyQuaternion(turns[0]).add(to[0]);
    const far = p.clone().sub(from[1]).applyQuaternion(turns[1]).add(to[1]);
    const share = smooth(along / 0.45);                          // the ball of the thumb moves only a part of the way
    moved.set(i, { q: p.clone().lerp(near.lerp(far, second), share), turn: still.clone().slerp(turns[0].clone().slerp(turns[1], second), share) });
  }
  return moved;
}
