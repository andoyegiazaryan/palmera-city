// Plants, street lamps and other small things, drawn with instancing.
import * as THREE from 'three';
import { config } from '../config.js';
import { beachHeight } from '../data/place.js';
import { createCrowd } from './crowd.js';
import { random } from './mesh.js';

const { curb } = config.world;
// Leaves move a little in the wind. Leaf light is softened, because real leaves let light through.
function leaves(material, time, strength, lift = 0.45) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time;
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'uniform float time;\nvoid main() {')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec4 root = instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
          float reach = length( position.xz ) * ${strength.toFixed(3)};
          transformed.y += sin( time * 1.7 + root.x + position.x * 1.3 + position.z ) * reach * 0.05;
          transformed.xz += sin( time * 1.1 + root.z + position.y ) * reach * 0.03;
        }`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        // Both sides of a leaf get the same light.
        normal = normalize( mix( normalize( vNormal ), ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz, ${lift.toFixed(2)} ) );`);
  };
}

const STREET = ['hydrant', 'utility', 'bench', 'planter', 'covered_car', 'barrier'];

// The shared models of all blocks. Blocks add their plants and things, and take them out again.
export function createProps(assets, city) {
  const group = new THREE.Group();
  const time = { value: 0 };
  const { models } = assets;
  const crowds = {};
  const crowd = (name, options) => { crowds[name] = createCrowd(options); group.add(crowds[name].group); };

  const palmMaterial = models.palm.getObjectByName('palm').material;
  leaves(palmMaterial, time, 1);
  palmMaterial.alphaToCoverage = true;
  models.palm.getObjectByName('palm_far').material = palmMaterial;
  crowd('palms', { near: models.palm.getObjectByName('palm'), far: models.palm.getObjectByName('palm_far'), tinted: true });

  let leafMaterial;
  models.tree.traverse((o) => { if (o.isMesh && o.material.name === 'leaves') { leaves(o.material, time, 0.35, 0.12); leafMaterial = o.material; o.material.envMapIntensity = 0.55; o.material.color.setScalar(1.45); o.material.alphaToCoverage = true; } });
  crowd('trees', { near: models.tree.getObjectByName('tree'), far: models.tree.getObjectByName('tree_far') });
  crowd('lamps', { near: models.lamp });
  for (const name of STREET) crowd(name, { near: models[name], distance: 90 });
  crowd('aircons', { near: models.aircon, distance: 75, shadow: false });
  const shrubMaterial = models.shrub.getObjectByProperty('isMesh', true).material;
  shrubMaterial.side = THREE.DoubleSide;
  leaves(shrubMaterial, time, 0.6);
  crowd('shrubs', { near: models.shrub, distance: 60, shadow: false });

  const hedge = leafMaterial.clone();
  // The tree file shifts its texture. The hedge uses plain coordinates.
  hedge.map = leafMaterial.map.clone();
  hedge.map.repeat.set(1, 1);
  hedge.map.offset.set(0, 0);
  hedge.vertexColors = true;
  hedge.onBeforeCompile = () => {};
  hedge.customProgramCacheKey = () => 'hedge';

  const ground = (piece, x, z) => (piece.raised({ x, z }) ? curb : city.height(x, z) - 0.05);
  // Palms and trees are visible from far away, so those of the whole city are always there.
  for (const piece of city.pieces) {
    const rnd = random(77 + piece.look);
    crowds.palms.add(piece.id, piece.palms.map(([x, z, size, angle]) => ({
      x, z, y: x < city.shore ? beachHeight(city, x) - 0.05 : ground(piece, x, z), angle, size, stretch: 0.92 + rnd() * 0.3, wide: 1.2, lean: [(rnd() - 0.5) * 0.09, (rnd() - 0.5) * 0.09],
      tint: new THREE.Color().setHSL(0.16 + rnd() * 0.05, 0.25, 0.72 + rnd() * 0.2),
    })));
    crowds.trees.add(piece.id, piece.trees.map(([x, z, size, angle]) => ({ x, z, y: ground(piece, x, z), size, angle })));
  }
  const streetCrowds = ['lamps', 'shrubs', ...STREET].map((name) => crowds[name]);
  const list = Object.values(crowds);
  let turn = 0;
  return {
    group, hedge,
    add(piece) {
      const rnd = random(277 + piece.look);
      crowds.lamps.add(piece.id, piece.lamps.map(([x, z, angle]) => ({ x, z, angle, size: 1.15 })));
      for (const name of STREET) crowds[name].add(piece.id, piece.props.filter((p) => p.model === name));
      crowds.shrubs.add(piece.id, piece.props.filter((p) => p.model === 'planter').flatMap((p) => Array.from({ length: 6 }, (_, i) => (
        { x: p.x - 0.32 + i * 0.13, z: p.z + (rnd() - 0.5) * 0.12, y: curb + 0.34, angle: rnd() * 6.3, size: 2.2 + rnd() }))));
    },
    addAircons(id, aircons) { crowds.aircons.add(id, aircons); },
    removeAircons(id) { crowds.aircons.remove(id); },
    remove(id) { for (const c of streetCrowds) c.remove(id); },
    // Choosing what to draw every few pictures is enough. all: choose everything now
    update(seconds, eye, look, { detail, palms, trees, lamps }, all) {
      crowds.palms.distance = palms;
      crowds.trees.distance = trees;
      crowds.lamps.distance = lamps;
      time.value = seconds;
      if (all) for (let i = 0; i < list.length; i++) list[i].update(eye, look, detail);
      else for (let i = 0; i < 3; i++) list[turn++ % list.length].update(eye, look, detail);
    },
  };
}

// Hedges: a dark core, and close to the camera a thick coat of the same leaf cards as the trees.
export function writeHedgeCores(piece, core) {
  for (const h of piece.hedges) {
    const [dx, dz] = [h.to[0] - h.from[0], h.to[1] - h.from[1]];
    core.box((h.from[0] + h.to[0]) / 2, curb, (h.from[1] + h.to[1]) / 2, Math.hypot(dx, dz), h.height * 0.78, 0.5, -Math.atan2(dz, dx), 0.9, [0.1, 0.15, 0.06], 0.3);
  }
}

export function* writeHedges(piece, coat) {
  const rnd = random(177 + piece.look);
  for (const h of piece.hedges) {
    const [dx, dz] = [h.to[0] - h.from[0], h.to[1] - h.from[1]];
    const len = Math.hypot(dx, dz);
    const [tx, tz] = [dx / len, dz / len];
    // Leaves lie flat on the core, then loose ones break the straight outline.
    const crop = () => {
      const [cu, cv] = [(rnd() < 0.5 ? 0 : 0.5) + 0.11 + rnd() * 0.06, (rnd() < 0.5 ? 0 : 0.5) + 0.11 + rnd() * 0.06];
      const [l, r] = rnd() < 0.5 ? [cu, cu + 0.22] : [cu + 0.22, cu];
      return [l, cv + 0.22, r, cv + 0.22, r, cv, l, cv];
    };
    const at = (along, up, side) => [h.from[0] + tx * along - tz * side, curb + up, h.from[1] + tz * along + tx * side];
    const top = h.height * 0.84;
    const rows = Math.max(1, Math.round(top / 0.42));
    const count = Math.round(len / 0.42);
    const bump = () => 0.27 + rnd() * 0.09;
    for (let i = 0; i < count; i++) {
      const [d0, d1] = [(i / count) * len, ((i + 1.12) / count) * len];
      for (let j = 0; j < rows; j++) {
        const [y0, y1] = [(j / rows) * top, ((j + 1.1) / rows) * top];
        const low = j === 0 ? 0.55 : 0.85;
        coat.quad(at(d0, y0, bump()), at(d0, y1, bump()), at(d1, y1, bump()), at(d1, y0, bump()), [-tz, 0.35, tx], crop(), undefined, [low, 1, 1, low]);
        coat.quad(at(d0, y0, -bump()), at(d1, y0, -bump()), at(d1, y1, -bump()), at(d0, y1, -bump()), [tz, 0.35, -tx], crop(), undefined, [low, low, 1, 1]);
      }
      const y = () => top + (rnd() - 0.3) * 0.07;
      coat.quad(at(d0, y(), -0.32), at(d1, y(), -0.32), at(d1, y(), 0.32), at(d0, y(), 0.32), [0, 1, 0], crop());
    }
    for (const [d, sign] of [[-0.03, -1], [len + 0.03, 1]]) {
      coat.quad(at(d, 0, -0.33), at(d, 0, 0.33), at(d, top, 0.33), at(d, top, -0.33), [tx * sign, 0.3, tz * sign], crop());
    }
    for (let d = 0; d < len * 9; d++) {
      const side = (rnd() - 0.5) * 0.66;
      const c = at(rnd() * len, top * (Math.abs(side) > 0.24 ? 0.35 + rnd() * 0.65 : 1) + 0.03, side);
      const turn = rnd() * 6.283;
      const tilt = (rnd() - 0.5) * 1.6;
      const r = [Math.cos(turn), 0, Math.sin(turn)];
      const u = [-Math.sin(turn) * Math.sin(tilt), Math.cos(tilt), Math.cos(turn) * Math.sin(tilt)];
      const half = 0.1 + rnd() * 0.05;
      const p = (x, y) => c.map((v, i) => v + (r[i] * x + u[i] * y) * half);
      coat.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), [0, 1, 0], crop());
    }
    yield;
  }
}
