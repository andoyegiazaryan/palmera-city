// Plants, street lamps and other small things, drawn with instancing.
import * as THREE from 'three';
import { config } from '../config.js';
import { MeshBuilder, random } from './mesh.js';

const { curb } = config.world;
const UP = new THREE.Vector3(0, 1, 0);

function instances(model, list, { shadow = true, split = false } = {}) {
  const group = new THREE.Group();
  if (split) {
    // One part per area, so the parts behind the camera are not drawn.
    for (const part of Map.groupBy(list, (i) => `${i.x < -50 ? 0 : i.x < 0 ? 1 : 2}${i.z > 0}`).values()) group.add(instances(model, part, { shadow }));
    return group;
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const lean = new THREE.Quaternion();
  const s = new THREE.Vector3();
  model.traverse((child) => {
    if (!child.isMesh) return;
    const mesh = new THREE.InstancedMesh(child.geometry, child.material, list.length);
    list.forEach((item, i) => {
      q.setFromAxisAngle(UP, item.angle ?? 0);
      if (item.lean) q.premultiply(lean.setFromEuler(new THREE.Euler(item.lean[0], 0, item.lean[1])));
      s.setScalar(item.size ?? 1);
      if (item.stretch) s.y *= item.stretch;
      if (item.wide) { s.x *= item.wide; s.z *= item.wide; }
      m.compose(new THREE.Vector3(item.x, item.y ?? curb, item.z), q, s).multiply(child.matrixWorld);
      mesh.setMatrixAt(i, m);
      if (item.tint) mesh.setColorAt(i, item.tint);
    });
    mesh.castShadow = shadow && !/glass|bulb/.test(child.material.name);
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  });
  return group;
}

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

export function createProps(city, assets, aircons, materials) {
  const group = new THREE.Group();
  const time = { value: 0 };
  const rnd = random(77);
  const { models } = assets;

  const palmMaterial = models.palm.getObjectByProperty('isMesh', true).material;
  leaves(palmMaterial, time, 1);
  palmMaterial.alphaToCoverage = true;
  group.add(instances(models.palm, city.palms.map(([x, z, size, angle]) => ({
    x, z, angle, size, stretch: 0.92 + rnd() * 0.3, wide: 1.2, lean: [(rnd() - 0.5) * 0.09, (rnd() - 0.5) * 0.09],
    tint: new THREE.Color().setHSL(0.16 + rnd() * 0.05, 0.25, 0.72 + rnd() * 0.2),
  })), { split: true }));

  let leafMaterial;
  models.tree.traverse((o) => { if (o.isMesh && o.material.name === 'leaves') { leaves(o.material, time, 0.35, 0.12); leafMaterial = o.material; o.material.envMapIntensity = 0.55; o.material.color.setScalar(1.45); o.material.alphaToCoverage = true; } });
  group.add(instances(models.tree, city.trees.map(([x, z, size, angle]) => ({ x, z, size, angle })), { split: true }));

  group.add(instances(models.lamp, city.lamps.map(([x, z, angle]) => ({ x, z, angle, size: 1.15 }))));
  for (const name of ['hydrant', 'utility', 'can', 'bench', 'planter']) {
    group.add(instances(models[name], city.props.filter((p) => p.model === name)));
  }
  group.add(instances(models.aircon, aircons, { shadow: false }));

  // Hedges: a dark core inside a thick coat of the same leaf cards as the trees.
  const shrubs = [];
  const core = new MeshBuilder();
  const coat = new MeshBuilder();
  for (const h of city.hedges) {
    const [dx, dz] = [h.to[0] - h.from[0], h.to[1] - h.from[1]];
    const len = Math.hypot(dx, dz);
    const [tx, tz] = [dx / len, dz / len];
    core.box((h.from[0] + h.to[0]) / 2, curb, (h.from[1] + h.to[1]) / 2, len, h.height * 0.78, 0.5, -Math.atan2(dz, dx), 0.9, [0.1, 0.15, 0.06], 0.3);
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
  }
  const coatMaterial = leafMaterial.clone();
  // The tree file shifts its texture. The hedge uses plain coordinates.
  coatMaterial.map = leafMaterial.map.clone();
  coatMaterial.map.repeat.set(1, 1);
  coatMaterial.map.offset.set(0, 0);
  coatMaterial.vertexColors = true;
  coatMaterial.onBeforeCompile = () => {};
  coatMaterial.customProgramCacheKey = () => 'hedge';
  for (const [builder, material] of [[core, materials.grass], [coat, coatMaterial]]) {
    const mesh = new THREE.Mesh(builder.build(), material);
    mesh.castShadow = builder === core;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  for (const p of city.props) {
    if (p.model !== 'planter') continue;
    for (let i = 0; i < 6; i++) shrubs.push({ x: p.x - 0.32 + i * 0.13, z: p.z + (rnd() - 0.5) * 0.12, y: curb + 0.34, angle: rnd() * 6.3, size: 2.2 + rnd() });
  }
  const shrubMaterial = models.shrub.getObjectByProperty('isMesh', true).material;
  shrubMaterial.side = THREE.DoubleSide;
  leaves(shrubMaterial, time, 0.6);
  group.add(instances(models.shrub, shrubs, { shadow: false }));
  return { group, update(seconds) { time.value = seconds; } };
}
