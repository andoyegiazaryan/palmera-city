// The thief and the fist fight on screen. He comes after the city: his files load when the player first walks.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { config } from '../config.js';
import { createPool } from './crowd.js';
import { createMover, learnFight } from './mover.js';
import { contactShadow } from './shadow.js';

const ROOM = 2;
const lerp = THREE.MathUtils.lerp;

// load: gives the model and the moves of the fight. person: the view of the player on foot. moves: the walking
// moves of everybody.
export function createThiefView(load, moves, state, person) {
  const group = new THREE.Group();
  const spots = createPool(contactShadow(1.15, 1.15, true), (mesh) => { mesh.renderOrder = 3; });
  spots.reserve(ROOM);
  group.add(spots.group);
  const figures = [];                        // the figure of every place in state.fight.thieves
  const free = [];
  const place = new THREE.Matrix4();
  const hands = new WeakMap();               // player model: how to close its hands
  let model = null;
  let asked = false;
  let closed = 0;
  let cold = true;                           // not on the graphics card yet

  const arrive = ({ scene, moves: clips }) => {
    scene.traverse((o) => {
      if (!o.isMesh) return;
      o.receiveShadow = true;
      o.castShadow = o.name === 'far';       // the simple shape is enough for a shadow
      o.frustumCulled = false;
      o.material.alphaToCoverage = true;
    });
    learnFight(clips);
    model = scene;
  };

  function newFigure() {
    const object = clone(model);
    const figure = { object, near: object.getObjectByName('near'), far: object.getObjectByName('far'), move: null, thief: null };
    // Both shapes move with the same bones.
    figure.far.bind(figure.near.skeleton, figure.far.bindMatrix);
    // Close by the detailed shape is drawn, and the simple one only throws its shadow: it is drawn with nothing.
    figure.far.onBeforeRender = () => { if (figure.close) figure.far.geometry.setDrawRange(0, 0); };
    figure.far.onAfterRender = () => figure.far.geometry.setDrawRange(0, Infinity);
    group.add(object);
    return figure;
  }

  // Closes the hands of the player while he fights.
  function fists(player, dt) {
    const body = person.object.children.find((o) => o.getObjectByName('R_Hand'));
    if (!body) return;
    const want = !player.driving && (player.fist || player.punch >= 0 || player.hurt >= 0 || player.cheer >= 0) && !(player.down >= 0) ? 1 : 0;
    closed += (want - closed) * Math.min(1, dt * 14);
    if (closed < 0.01) closed = 0;
    let close = hands.get(body);
    if (!close) {
      if (!closed) return;
      hands.set(body, close = closeFists(body));
    }
    close(closed);
  }

  const update = (alpha, dt, eye, level) => {
    if (!model) return;
    const { thieves } = state.fight;
    let dark = 0;
    for (let i = 0; i < ROOM; i++) {
      const thief = thieves[i];
      let figure = figures[i];
      if (figure && (!thief?.on || figure.thief !== thief)) {
        figure.object.visible = false;
        figure.move.stop();
        free.push(figure);
        figures[i] = figure = null;
      }
      if (!thief?.on) continue;
      if (!figure) {
        figure = figures[i] = free.pop() ?? newFigure();
        figure.thief = thief;
        figure.warm = 0;
        figure.object.scale.setScalar(1);
        figure.move = createMover(figure.object, moves);
      }
      const p = thief.prev;
      const x = lerp(p.x, thief.x, alpha);
      const y = lerp(p.y, thief.y, alpha);
      const z = lerp(p.z, thief.z, alpha);
      const turn = Math.atan2(Math.sin(thief.heading - p.heading), Math.cos(thief.heading - p.heading));
      figure.object.visible = true;
      figure.object.position.set(x, y, z);
      figure.object.rotation.y = p.heading + turn * alpha;
      const d = Math.hypot(x - eye.x, z - eye.z);
      figure.close = d < level.personDetail;
      figure.near.visible = figure.close;
      figure.far.visible = !figure.close || d < level.shadowRange;
      // His speed is what he really moves, also in the small steps of a fight.
      const vx = (thief.x - p.x) / config.step;
      const vz = (thief.z - p.z) / config.step;
      const back = vx * Math.sin(thief.heading) + vz * Math.cos(thief.heading) < -0.2;
      const still = thief.mode === 'reel';
      figure.move.update({ kind: 'thief', mode: thief.mode, t: thief.t, vx: still ? 0 : vx, vz: still ? 0 : vz, back, air: thief.air }, dt);
      spots.mesh.setMatrixAt(dark++, place.makeTranslation(x, y + 0.03, z));
    }
    spots.mesh.count = dark;
    spots.mesh.visible = dark > 0;
    if (dark) spots.mesh.instanceMatrix.needsUpdate = true;
    // Once, long before he comes, he is drawn too small to see, so the picture does not stop then.
    if (cold && state.time > 3) {
      cold = false;
      const figure = newFigure();
      figure.object.scale.setScalar(0.001);
      figure.object.position.set(eye.x, eye.y - 1, eye.z);
      figure.close = true;
      figure.warm = 2;
      free.unshift(figure);
    }
    const warm = free.find((f) => f.warm > 0);
    if (warm && --warm.warm === 0) { warm.object.visible = false; warm.object.scale.setScalar(1); }
  };

  return {
    group,
    get ready() { return model !== null; },
    update(alpha, dt, eye, level) {
      // He only comes to a player on foot, so somebody who only drives never loads him.
      if (!asked && state.time > config.thief.load && !state.players[0].driving) {
        asked = true;
        load().then(arrive);
      }
      fists(state.players[0], dt);
      update(alpha, dt, eye, level);
    },
  };
}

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
