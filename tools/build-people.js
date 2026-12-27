// Turns Microsoft Rocketbox people into small game models, and their animations into one shared file.
// node tools/build-people.js            all; reads .cache/rocketbox/, writes assets/models/
// node tools/build-people.js walkers    only the people on the street
// node tools/build-people.js moves      only the animations
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { TGALoader } from 'three/examples/jsm/loaders/TGALoader.js';
import { finish, newModel, reduce, reduceHard, setTexture, sharp, triangles, weldPrimitive } from './lib/model.js';

// The FBX loader wants to load pictures like a browser. They are read separately below.
globalThis.window ??= globalThis;
globalThis.document ??= { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(_) {} }) };
const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');

const DIR = '.cache/rocketbox';
const CM = 0.01;
const PEOPLE = {
  man: { dir: 'Male_Adult_01', prefix: 'Bip01', textures: 'm002', parts: ['body', 'head', 'hair'] },
  boy: { dir: 'Male_Child_01', prefix: 'Bip02', textures: 'cm001', parts: ['body', 'head'] },
};
// People on the street: one small picture and two simple models each. a to d are only seen there.
const WALKERS = {
  a: { dir: 'Female_Adult_01', prefix: 'Bip01', textures: 'f001', parts: ['body', 'head', 'hair'] },
  b: { dir: 'Female_Adult_03', prefix: 'Bip01', textures: 'f003', parts: ['body', 'head', 'hair'] },
  c: { dir: 'Male_Adult_08', prefix: 'Bip01', textures: 'm014', parts: ['body', 'head', 'hair'] },
  d: { dir: 'Male_Adult_14', prefix: 'Bip01', textures: 'm012', parts: ['body', 'head'] },
  man: PEOPLE.man,
  boy: PEOPLE.boy,
};
// Bones that move in the game: [name, parent]. Fingers and faces keep one relaxed pose.
const SIDE = (s) => [
  [`${s}_Clavicle`, 'Neck'], [`${s}_UpperArm`, `${s}_Clavicle`], [`${s}_Forearm`, `${s}_UpperArm`], [`${s}_Hand`, `${s}_Forearm`],
  [`${s}_Thigh`, 'Spine'], [`${s}_Calf`, `${s}_Thigh`], [`${s}_Foot`, `${s}_Calf`], [`${s}_Toe0`, `${s}_Foot`],
];
const BONES = [['Root', null], ['Pelvis', 'Root'], ['Spine', 'Pelvis'], ['Spine1', 'Spine'], ['Spine2', 'Spine1'], ['Neck', 'Spine2'], ['Head', 'Neck'], ...SIDE('L'), ...SIDE('R')];
const NAMES = BONES.map(([name]) => name);

async function readFbx(file) {
  const b = await readFile(`${DIR}/${file}`);
  const scene = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '');
  scene.updateMatrixWorld(true);
  return scene;
}
const boneName = (name, prefix) => (name === prefix ? 'Root' : name.replace(`${prefix}_`, ''));

async function picture(file, size) {
  const b = await readFile(file);
  const { data, width, height } = new TGALoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  return sharp(Buffer.from(data), { raw: { width, height, channels: 4 } }).resize(size, size);
}

const V = () => new THREE.Vector3();
const Q = () => new THREE.Quaternion();

// ---------- animations

// Local turns of all bones for every picture of a clip: { bone: [quaternion] }, and the place of the root in meters.
async function readClip(name, who = 'm', file = `${who}_${name}_neutral_01`) {
  const scene = await readFbx(`animations/${file}.max.fbx`);
  const [clip] = scene.animations;
  const count = clip.tracks[0].times.length;
  const turns = {};
  for (const track of clip.tracks) {
    if (!track.name.endsWith('.quaternion')) continue;
    turns[boneName(track.name.split('.')[0], 'Bip01')] = Array.from({ length: count }, (_, i) => Q().fromArray(track.values, i * 4));
  }
  const root = clip.tracks.find((t) => t.name === 'Bip01.position');
  const places = Array.from({ length: count }, (_, i) => V().fromArray(root.values, i * 3).multiplyScalar(CM));
  return { turns, places, duration: clip.duration, count };
}

const clips = { idle: await readClip('idle'), walk: await readClip('walk'), run: await readClip('run'), walk_f: await readClip('walk', 'f'), dance: await readClip('dance', 'm', 'm_dancing_neutral') };
const ducking = await readClip('duck', 'm', 'm_crouch_idle');

// The first and last picture of a clip are the same. The way it walks forward is taken out.
for (const name of ['walk', 'run', 'walk_f']) {
  const { places, count, duration } = clips[name];
  const way = places[count - 1].z - places[0].z;
  const [x, z] = [places.reduce((s, p) => s + p.x, 0) / count, places[0].z];
  places.forEach((p, i) => { p.z -= z + (way * i) / (count - 1); p.x -= x; });
  console.log(`${name}: ${way.toFixed(2)} m in ${duration.toFixed(2)} s`);
}
// A part of a long clip, blended so that it repeats without a jump. every: keeps only every second picture, or fewer.
function repeat(c, from, length, blend, every = 1) {
  const mix = (list, step) => Array.from({ length: length / every + 1 }, (_, i) => {
    const k = (i * every) % length;
    return k < blend ? step(list[from + length + k], list[from + k], k / blend) : list[from + k].clone();
  });
  for (const [bone, list] of Object.entries(c.turns)) c.turns[bone] = mix(list, (a, b, t) => a.clone().slerp(b, t));
  c.places = mix(c.places, (a, b, t) => a.clone().lerp(b, t));
  c.count = length / every + 1;
  c.duration = length / 30;
}
repeat(clips.idle, 30, 150, 25);
// Only the end of the dance is lively. It is played a little faster, with wider arms.
repeat(clips.dance, 478, 72, 12, 2);
clips.dance.duration /= 1.2;
// Longer steps, because the game is faster than the actor was: legs and arms swing wider around their middle.
function widen(clip, bones, amount) {
  for (const bone of bones) {
    const list = clip.turns[bone];
    const middle = new THREE.Vector4();
    for (const q of list) {
      const s = q.dot(list[0]) < 0 ? -1 : 1;
      middle.add(new THREE.Vector4(q.x * s, q.y * s, q.z * s, q.w * s));
    }
    middle.normalize();
    const mean = Q().set(middle.x, middle.y, middle.z, middle.w);
    clip.turns[bone] = list.map((q) => {
      const away = mean.clone().invert().multiply(q);
      if (away.w < 0) away.set(-away.x, -away.y, -away.z, -away.w);
      const angle = 2 * Math.acos(Math.min(1, away.w)) * amount;
      const axis = V().set(away.x, away.y, away.z);
      return axis.lengthSq() < 1e-10 ? q.clone() : mean.clone().multiply(Q().setFromAxisAngle(axis.normalize(), angle));
    });
  }
}
widen(clips.walk, ['L_Thigh', 'R_Thigh'], 1.35);
widen(clips.walk_f, ['L_Thigh', 'R_Thigh'], 1.3);
widen(clips.run, ['L_Thigh', 'R_Thigh', 'L_UpperArm', 'R_UpperArm'], 1.3);
widen(clips.dance, ['L_UpperArm', 'R_UpperArm', 'L_Forearm', 'R_Forearm', 'Spine1', 'Head'], 1.35);

// ---------- jump and landing, made by hand from the idle pose

const man = await readFbx('Male_Adult_01/Male_Adult_01.fbx');
const find = (scene, prefix, name) => scene.getObjectByName(name === 'Root' ? prefix : `${prefix}_${name}`);

// Poses the real skeleton: turns are degrees around the left-right axis of the body, positive swings forward and up.
function pose(turns, { sideways = {}, down = 0 } = {}) {
  for (const name of NAMES) find(man, 'Bip01', name).quaternion.copy(clips.idle.turns[name][60]);
  man.updateMatrixWorld(true);
  const turn = (name, axis, degrees) => {
    const bone = find(man, 'Bip01', name);
    const world = bone.getWorldQuaternion(Q());
    const parent = bone.parent.getWorldQuaternion(Q());
    bone.quaternion.copy(parent.invert().multiply(Q().setFromAxisAngle(axis, (degrees * Math.PI) / 180)).multiply(world));
    man.updateMatrixWorld(true);
  };
  for (const name of NAMES) {
    if (turns[name]) turn(name, V().set(-1, 0, 0), turns[name]);
    if (sideways[name]) turn(name, V().set(0, 0, 1), sideways[name]);
  }
  const place = clips.idle.places[60].clone();
  place.y -= down;
  return { place, turns: Object.fromEntries(NAMES.map((n) => [n, find(man, 'Bip01', n).quaternion.clone()])) };
}
const legs = (thighL, calfL, footL, thighR, calfR, footR) => ({ L_Thigh: thighL, L_Calf: calfL, L_Foot: footL, R_Thigh: thighR, R_Calf: calfR, R_Foot: footR });
// The arm on the other side of the front leg swings forward, as in a real leap.
const stretch = pose({ ...legs(14, -14, -28, -12, -10, -34), Spine1: 4, L_UpperArm: -14, L_Forearm: 48, R_UpperArm: 48, R_Forearm: 62 }, { sideways: { L_UpperArm: 14, R_UpperArm: -12 } });
const tuck = pose({ ...legs(64, -78, -8, 14, -58, -18), Spine1: -8, L_UpperArm: -34, L_Forearm: 40, R_UpperArm: 62, R_Forearm: 60 }, { sideways: { L_UpperArm: 34, R_UpperArm: -26 } });
const reach = pose({ ...legs(34, -34, -4, 18, -26, -4), Spine1: -6, L_UpperArm: -6, L_Forearm: 40, R_UpperArm: 30, R_Forearm: 46 }, { sideways: { L_UpperArm: 32, R_UpperArm: -30 } });
const crouch = pose({ ...legs(52, -88, 36, 46, -82, 36), Spine: -14, Spine1: -10, Neck: 10, L_UpperArm: 18, L_Forearm: 34, R_UpperArm: 10, R_Forearm: 34 }, { sideways: { L_UpperArm: 16, R_UpperArm: -16 }, down: 0.2 });
const stand = pose({});
const keyed = (duration, keys) => ({
  duration, times: keys.map(([t]) => t), places: keys.map(([, p]) => p.place),
  turns: Object.fromEntries(NAMES.map((n) => [n, keys.map(([, p]) => p.turns[n])])),
});
clips.jump = keyed(0.8, [[0, stretch], [0.12, stretch], [0.34, tuck], [0.5, tuck], [0.8, reach]]);
clips.land = keyed(0.34, [[0, reach], [0.09, crouch], [0.34, stand]]);
const low = { place: ducking.places[60], turns: Object.fromEntries(NAMES.map((n) => [n, ducking.turns[n][60]])) };
clips.duck = keyed(1, [[0, low], [1, { place: low.place, turns: Object.fromEntries(NAMES.map((n) => [n, low.turns[n].clone()])) }]]);

async function buildMoves() {
  const doc = newModel();
  const buffer = doc.getRoot().listBuffers()[0];
  const scene = doc.getRoot().listScenes()[0];
  const nodes = {};
  for (const [name, parent] of BONES) {
    nodes[name] = doc.createNode(name);
    (parent ? nodes[parent] : scene).addChild(nodes[name]);
  }
  const data = (type, array) => doc.createAccessor().setType(type).setArray(new Float32Array(array)).setBuffer(buffer);
  for (const [name, clip] of Object.entries(clips)) {
    const animation = doc.createAnimation(name);
    const count = clip.places.length;
    const times = data('SCALAR', clip.times ?? Array.from({ length: count }, (_, i) => (i / (count - 1)) * clip.duration));
    const add = (node, path, output) => {
      const sampler = animation.createSampler ? animation.createSampler() : doc.createAnimationSampler();
      sampler.setInput(times).setOutput(output).setInterpolation('LINEAR');
      animation.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
    };
    for (const bone of NAMES) {
      const list = clip.turns[bone];
      // Neighbors on the same side of the sphere, so blending takes the short way.
      for (let i = 1; i < list.length; i++) if (list[i].dot(list[i - 1]) < 0) list[i].set(-list[i].x, -list[i].y, -list[i].z, -list[i].w);
      if (list.every((q) => Math.abs(q.dot(list[0])) > 0.9999999) && bone === 'Pelvis') continue;
      add(nodes[bone], 'rotation', data('VEC4', list.flatMap((q) => q.toArray())));
    }
    add(nodes.Root, 'translation', data('VEC3', clip.places.flatMap((p) => p.toArray())));
  }
  await finish(doc, 'assets/models/moves-3.glb');
}

// ---------- people

async function buildPerson(key, walker = false) {
  const { dir, prefix, textures, parts } = (walker ? WALKERS : PEOPLE)[key];
  const src = await readFbx(`${dir}/${dir}.fbx`);
  let mesh;
  src.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });

  // Relaxed fingers, from the idle clip.
  const relaxed = await readClip('idle');
  for (const [name, list] of Object.entries(relaxed.turns)) if (/Finger/.test(name)) find(src, prefix, name)?.quaternion.copy(list[60]);
  src.updateMatrixWorld(true);
  mesh.skeleton.update();

  const doc = newModel();
  const buffer = doc.getRoot().listBuffers()[0];
  const data = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const nodes = {};
  const skin = doc.createSkin(key);
  const inverse = [];
  const origin = V();
  for (const [name, parent] of BONES) {
    const bone = find(src, prefix, name);
    const node = nodes[name] = doc.createNode(name);
    const above = parent ? find(src, prefix, parent) : null;
    const local = above ? above.matrixWorld.clone().invert().multiply(bone.matrixWorld) : bone.matrixWorld.clone();
    const [p, q, s] = [V(), Q(), V()];
    local.decompose(p, q, s);
    node.setTranslation(p.multiplyScalar(CM).toArray()).setRotation(q.toArray());
    if (parent) nodes[parent].addChild(node);
    skin.addJoint(node);
    const [wp, wq] = [V(), Q()];
    bone.matrixWorld.decompose(wp, wq, s);
    inverse.push(...new THREE.Matrix4().compose(wp.multiplyScalar(CM), wq, V().set(1, 1, 1)).invert().toArray());
  }
  skin.setSkeleton(nodes.Root).setInverseBindMatrices(data('MAT4', new Float32Array(inverse)));

  // Every bone of the file, moved to the nearest bone that the game keeps.
  const joint = mesh.skeleton.bones.map((bone) => {
    let b = bone;
    while (!NAMES.includes(boneName(b.name, prefix))) b = b.parent;
    return NAMES.indexOf(boneName(b.name, prefix));
  });

  const out = doc.createMesh(key);
  const pieces = [];
  const g = mesh.geometry;
  for (const [m, part] of parts.entries()) {
    const list = g.groups.filter((x) => x.materialIndex === m).flatMap((x) => Array.from({ length: x.count }, (_, i) => x.start + i));
    const n = list.length;
    const [position, normal, uv, joints, weights] = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 2), new Uint8Array(n * 4), new Float32Array(n * 4)];
    list.forEach((v, i) => {
      const p = mesh.applyBoneTransform(v, V().fromBufferAttribute(g.attributes.position, v)).applyMatrix4(mesh.matrixWorld);
      const tip = mesh.applyBoneTransform(v, V().fromBufferAttribute(g.attributes.position, v).add(origin.fromBufferAttribute(g.attributes.normal, v))).applyMatrix4(mesh.matrixWorld);
      tip.sub(p).normalize().toArray(normal, i * 3);
      p.multiplyScalar(CM).toArray(position, i * 3);
      uv.set([g.attributes.uv.getX(v), 1 - g.attributes.uv.getY(v)], i * 2);
      const sum = new Map();
      for (let k = 0; k < 4; k++) {
        const w = g.attributes.skinWeight.getComponent(v, k);
        const j = joint[g.attributes.skinIndex.getComponent(v, k)];
        if (w > 0) sum.set(j, (sum.get(j) ?? 0) + w);
      }
      const total = [...sum.values()].reduce((a, b) => a + b, 0);
      [...sum].forEach(([j, w], k) => { joints[i * 4 + k] = j; weights[i * 4 + k] = w / total; });
    });
    const prim = doc.createPrimitive().setIndices(data('SCALAR', new Uint32Array(n).map((_, i) => i)))
      .setAttribute('POSITION', data('VEC3', position)).setAttribute('NORMAL', data('VEC3', normal)).setAttribute('TEXCOORD_0', data('VEC2', uv))
      .setAttribute('JOINTS_0', data('VEC4', joints)).setAttribute('WEIGHTS_0', data('VEC4', weights));
    weldPrimitive(prim);
    if (walker) { pieces.push({ part, prim }); continue; }
    const file = (kind) => `${DIR}/${dir}/${textures}_${part === 'hair' ? 'opacity' : part}_${kind}.tga`;
    const size = part === 'hair' ? 512 : 1024;
    const material = doc.createMaterial(`person_${part}`).setMetallicFactor(0).setRoughnessFactor(part === 'body' ? 0.88 : 0.68)
      .setBaseColorTexture(await setTexture(doc, `${key}-${part}`, await picture(file('color'), size), 'color', { quality: 190 }));
    if (part === 'hair') material.setAlphaMode('MASK').setAlphaCutoff(0.45).setDoubleSided(true);
    else material.setNormalTexture(await setTexture(doc, `${key}-${part}-normal`, (await picture(file('normal'), 512)).removeAlpha(), 'normal'));
    out.addPrimitive(prim.setMaterial(material));
  }
  if (walker) return finishWalker(doc, key, pieces, nodes, skin, (part) => `${DIR}/${dir}/${textures}_${part === 'hair' ? 'opacity' : part}_color.tga`);
  const scene = doc.getRoot().listScenes()[0];
  scene.addChild(nodes.Root);
  scene.addChild(doc.createNode(key).setMesh(out).setSkin(skin));
  await finish(doc, `assets/models/${key}-1.glb`);
}

// Where the pictures of body, head and hair go in one picture: x, y, width, height.
const PLACES = { body: [0, 0, 1024, 640], head: [0, 640, 640, 384], hair: [640, 640, 384, 384] };
const KEEP = { near: { body: 1500, head: 1000, hair: 300 }, far: { body: 430, head: 170, hair: 110 } };

async function finishWalker(doc, key, pieces, nodes, skin, file) {
  const buffer = doc.getRoot().listBuffers()[0];
  const layers = await Promise.all(pieces.map(async ({ part }) => {
    const [left, top, width, height] = PLACES[part];
    let image = (await picture(file(part), 1024)).resize(width, height, { fit: 'fill' });
    if (part !== 'hair') image = image.removeAlpha().ensureAlpha();
    return { input: await image.png().toBuffer(), left, top };
  }));
  const atlas = sharp(await sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 60, g: 50, b: 45, alpha: 0 } } }).composite(layers).png().toBuffer());
  const material = doc.createMaterial('walker').setMetallicFactor(0).setRoughnessFactor(0.85).setAlphaMode('MASK').setAlphaCutoff(0.45)
    .setBaseColorTexture(await setTexture(doc, `walker-${key}`, atlas, 'color', { quality: 170 }));
  const NAMED = [['POSITION', 'VEC3', Float32Array], ['NORMAL', 'VEC3', Float32Array], ['TEXCOORD_0', 'VEC2', Float32Array], ['JOINTS_0', 'VEC4', Uint8Array], ['WEIGHTS_0', 'VEC4', Float32Array]];
  const scene = doc.getRoot().listScenes()[0];
  scene.addChild(nodes.Root);
  for (const [name, keep] of Object.entries(KEEP)) {
    const arrays = NAMED.map(() => []);
    const indices = [];
    let offset = 0;
    for (const { part, prim } of pieces) {
      const copy = prim.clone();
      for (const [semantic] of NAMED) copy.setAttribute(semantic, prim.getAttribute(semantic).clone().setArray(prim.getAttribute(semantic).getArray().slice()));
      copy.setIndices(prim.getIndices().clone().setArray(prim.getIndices().getArray().slice()));
      if (part === 'hair') { if (triangles(copy) > keep.hair) reduceHard(copy, keep.hair, 0.3, ['Prune']); } else reduce(copy, keep[part], 0.05);
      const [x, y, w, h] = PLACES[part];
      const uv = copy.getAttribute('TEXCOORD_0');
      uv.setArray(uv.getArray().map((v, i) => (i % 2 ? y + 1 + Math.min(1, Math.max(0, v)) * (h - 2) : x + 1 + Math.min(1, Math.max(0, v)) * (w - 2)) / 1024));
      NAMED.forEach(([semantic], k) => { for (const v of copy.getAttribute(semantic).getArray()) arrays[k].push(v); });
      const list = [...copy.getIndices().getArray()].map((i) => i + offset);
      indices.push(...list);
      // Hair is seen from both sides.
      if (part === 'hair') for (let i = 0; i < list.length; i += 3) indices.push(list[i], list[i + 2], list[i + 1]);
      offset += copy.getAttribute('POSITION').getCount();
      copy.dispose();
    }
    const out = doc.createPrimitive().setMaterial(material).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(indices)).setBuffer(buffer));
    NAMED.forEach(([semantic, type, List], k) => out.setAttribute(semantic, doc.createAccessor().setType(type).setArray(new List(arrays[k])).setBuffer(buffer)));
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(out)).setSkin(skin));
  }
  for (const { prim } of pieces) prim.dispose();
  for (const mesh of doc.getRoot().listMeshes()) if (!mesh.listPrimitives().length) mesh.dispose();
  await finish(doc, `assets/models/walker-${key}-1.glb`);
}

await buildMoves();
if (process.argv[2] === 'moves') process.exit();
if (process.argv[2] !== 'walkers') await Promise.all(Object.keys(PEOPLE).map((key) => buildPerson(key)));
await Promise.all(Object.keys(WALKERS).map((key) => buildPerson(key, true)));
