// Sky, light, haze, and everything outside the playable city: sea, beach, hills and skyline.
import * as THREE from 'three';
import { beachHeight } from '../data/place.js';
import { sky } from '../data/sky.js';
import { MeshBuilder, random } from './mesh.js';

export const HAZE = new THREE.Color(0.47, 0.56, 0.68);
const LAND = -0.03;             // a little lower than the roads on it

export function createSky(assets) {
  const group = new THREE.Group();
  const R = 3000;
  for (let t = 0; t < 4; t++) {
    const p = [], uv = [], c = [], index = [];
    const cols = 16, rows = 30;
    for (let j = 0; j <= rows; j++) {
      // The last rows go below the horizon and are pure haze.
      const v = (j / rows) * 1.25;
      const theta = v * (Math.PI / 2);
      // The sky fades into the haze near the horizon.
      const fade = THREE.MathUtils.smoothstep(v, 0.8, 0.995);
      for (let i = 0; i <= cols; i++) {
        const phi = ((t + i / cols) / 4) * Math.PI * 2;
        p.push(-Math.sin(theta) * Math.cos(phi) * R, Math.cos(theta) * R, -Math.sin(theta) * Math.sin(phi) * R);
        uv.push(i / cols, Math.max(0, 1 - v));
        c.push(fade, fade, fade);
        if (i < cols && j < rows) {
          const a = j * (cols + 1) + i;
          index.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('fade', new THREE.Float32BufferAttribute(c, 3));
    g.setIndex(index);
    const material = new THREE.MeshBasicMaterial({ map: assets.sky[t], side: THREE.DoubleSide, fog: false, depthWrite: false });
    material.color.setScalar(sky.scale);
    material.onBeforeCompile = (shader) => {
      shader.uniforms.haze = { value: HAZE };
      shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute vec3 fade; varying float vFade;\nvoid main() { vFade = fade.x;');
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform vec3 haze; varying float vFade;\nvoid main() {')
        .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = mix( diffuseColor.rgb, haze, vFade );');
    };
    const mesh = new THREE.Mesh(g, material);
    mesh.renderOrder = -10;
    group.add(mesh);
  }
  return group;
}

export function createLight(scene, renderer, assets, quality) {
  assets.light.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(assets.light).texture;
  scene.environmentIntensity = 0.95;
  pmrem.dispose();
  assets.light.dispose();

  const sun = new THREE.DirectionalLight(new THREE.Color(1, 0.93, 0.82), 5.0);
  sun.castShadow = true;
  let texel = 1;
  let half = 0;
  const setQuality = ({ shadowMap, shadowRange: range }) => {
    sun.shadow.mapSize.setScalar(shadowMap);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    Object.assign(sun.shadow.camera, { left: -range, right: range, top: range, bottom: -range, near: 10, far: 260 });
    sun.shadow.camera.updateProjectionMatrix();
    texel = (range * 2) / shadowMap;
    half = range;
  };
  setQuality(quality);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  sun.shadow.radius = 2;
  scene.add(sun, sun.target);

  const direction = new THREE.Vector3(...sky.sun).normalize();
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), direction).normalize();
  const up = new THREE.Vector3().crossVectors(direction, right);
  const center = new THREE.Vector3();
  // True when the shadow of a box can fall into the lit square around the player, seen along one of its sides.
  const overlaps = ({ min, max }, axis) => {
    const middle = ((min.x + max.x) * axis.x + (min.y + max.y) * axis.y + (min.z + max.z) * axis.z) / 2;
    const size = ((max.x - min.x) * Math.abs(axis.x) + (max.y - min.y) * Math.abs(axis.y) + (max.z - min.z) * Math.abs(axis.z)) / 2;
    return Math.abs(middle - center.dot(axis)) < size + half;
  };
  return {
    setQuality,
    reaches: (box) => overlaps(box, right) && overlaps(box, up),
    // Follows the player in whole shadow pixels, so shadow edges do not shimmer.
    follow(x, y, z) {
      center.set(x, y, z);
      const a = Math.round(center.dot(right) / texel) * texel;
      const b = Math.round(center.dot(up) / texel) * texel;
      const c = center.dot(direction);
      center.copy(right).multiplyScalar(a).addScaledVector(up, b).addScaledVector(direction, c);
      sun.target.position.copy(center);
      sun.position.copy(center).addScaledVector(direction, 130);
    },
  };
}

function noise(x, z, seed) {
  const h = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453; return s - Math.floor(s); };
  const [i, j] = [Math.floor(x), Math.floor(z)];
  const [u, v] = [x - i, z - j].map((t) => t * t * (3 - 2 * t));
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
}

// Grass that does not mirror the sky. On wide flat land it would shine like ice towards the sun.
function dull(source, name) {
  const material = source.clone();
  material.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularF90 = 0.1; material.specularColor *= 0.3;');
  };
  material.customProgramCacheKey = () => name;
  return material;
}

// The slopes on both sides of the ring road, as strips along it. Four meshes, so the ones behind the camera
// are not drawn. They lie a little lower than the road, and end where the flat land begins.
const INSIDE = 12;                            // parts between the road and the city
const OUTSIDE = [0, 8, 18, 32, 52, 78, 110, 150];                // meters behind the shoulder of the road
function createHills({ ring, height, flats }, material) {
  const { points, slopes: [from, to] } = ring;
  const list = points.filter((p, i) => p.s >= from && p.s <= to && (i % 4 === 0 || p.door));
  const vertex = (builder, [x, z], drop = 0) => {
    const y = height(x, z);
    const n = new THREE.Vector3(height(x - 1.5, z) - height(x + 1.5, z), 3, height(x, z - 1.5) - height(x, z + 1.5)).normalize();
    // Darker and drier on steep ground, the same color as the land where it is flat.
    const k = 1 - Math.min(0.16, (1 - n.y) * 2);
    return builder.corner(x, y + LAND - drop, z, [n.x, n.y, n.z], x / 9, -z / 9, 0.42 * k * (1 + (1 - k) * 0.6), 0.5 * k, 0.33 * k);
  };
  // All places from the road to the city, and from the road to the outside.
  const rows = list.map((p) => {
    const at = (side) => [p.x + p.rx * side, p.z + p.rz * side];
    const inner = at(12);
    const near = flats.map((r) => [Math.max(r.x0, Math.min(r.x1, inner[0])), Math.max(r.z0, Math.min(r.z1, inner[1]))])
      .reduce((a, b) => (Math.hypot(b[0] - inner[0], b[1] - inner[1]) < Math.hypot(a[0] - inner[0], a[1] - inner[1]) ? b : a));
    const l = Math.hypot(inner[0] - near[0], inner[1] - near[1]);
    const away = [(inner[0] - near[0]) / l, (inner[1] - near[1]) / l];
    const outer = at(-12);
    return {
      inside: [at(7.6), ...Array.from({ length: INSIDE + 1 }, (_, i) => [inner[0] + ((near[0] - inner[0]) * i) / INSIDE, inner[1] + ((near[1] - inner[1]) * i) / INSIDE])],
      outside: [at(-7.6), ...OUTSIDE.map((d) => [outer[0] + away[0] * d, outer[1] + away[1] * d])],
    };
  });
  const meshes = [];
  const size = Math.ceil(list.length / 4);
  for (let part = 0; part < 4; part++) {
    const builder = new MeshBuilder();
    for (const key of ['inside', 'outside']) {
      let last = null;
      for (let i = part * size; i <= Math.min(list.length - 1, (part + 1) * size); i++) {
        // The outer edge goes down into the land, so there is no gap under it.
        const now = rows[i][key].map((p, k) => vertex(builder, p, key === 'outside' && k === OUTSIDE.length ? 30 : 0));
        for (let k = 1; last && k < now.length; k++) {
          const [a, b, c, d] = key === 'inside' ? [last[k - 1], last[k], now[k], now[k - 1]] : [last[k], last[k - 1], now[k - 1], now[k]];
          builder.triangle(a, b, c);
          builder.triangle(a, c, d);
        }
        last = now;
      }
    }
    const mesh = new THREE.Mesh(builder.build(), material);
    mesh.receiveShadow = true;
    meshes.push(mesh);
  }
  return meshes;
}

export function createSurroundings(city, assets, materials) {
  const group = new THREE.Group();

  // Land around the city: one flat shape with the city as a hole, and the other side of the harbor.
  const { shore, harbor } = city;
  const move = shore + 71.6;
  const inner = city.size + 10;
  const FAR = 1400;
  const { corner, quay, east, other, inlet } = harbor;
  const round = Array.from({ length: 13 }, (_, i) => {
    const a = Math.PI - (i / 12) * (Math.PI / 2);
    return [corner.x + Math.cos(a) * corner.r, corner.z + Math.sin(a) * corner.r];
  });
  const land = new MeshBuilder();
  const flat = (points, hole = []) => {
    const all = [...points, ...hole];
    const first = all.map(([x, z]) => land.corner(x, LAND, z, [0, 1, 0], x / 9, -z / 9, 0.42, 0.5, 0.33));
    const vectors = (list) => list.map(([x, z]) => new THREE.Vector2(x, z));
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(vectors(points), hole.length ? [vectors(hole)] : [])) {
      // All triangles have to look up.
      const [p, q, r] = [all[i], all[j], all[k]];
      const up = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) < 0;
      land.triangle(first[i], first[up ? j : k], first[up ? k : j]);
    }
  };
  flat([[shore, -FAR], [FAR, -FAR], [FAR, FAR], [east, FAR], [east, quay], [inlet.half, quay], [inlet.half, inlet.z], [-inlet.half, inlet.z], [-inlet.half, quay], ...round.toReversed()], [[-inner, -inner], [inner, -inner], [inner, inner], [-inner, inner]]);
  flat([[-city.size * 0.62, other], [east, other], [east, FAR], [-city.size * 0.62, FAR]]);
  const landMesh = new THREE.Mesh(land.build(), dull(materials.grass, 'land'));
  landMesh.receiveShadow = true;
  group.add(landMesh);

  group.add(...createHills(city, landMesh.material));

  // Beach, sloping into the sea.
  const sand = new MeshBuilder();
  // [distance from the shore line, how dry and light the sand is]
  const strips = [[0, 1], [9, 1.04], [21, 0.97], [25.5, 0.66], [32.4, 0.5], [53.4, 0.34]];
  for (let i = 1; i < strips.length; i++) {
    const [[d1, k1], [d0, k0]] = [strips[i - 1], strips[i]];
    const [x1, x0] = [shore - d1, shore - d0];
    const [y1, y0] = [beachHeight(city, x1 - 1e-6), beachHeight(city, x0)];
    // Several pieces along the shore, so the photo is not stretched.
    // In the south it ends at the stone wall of the harbor.
    const end = city.size + 0.4;
    for (let z = end - 1800; z < end; z += 300) {
      sand.quad([x0, y0, z + 300], [x1, y1, z + 300], [x1, y1, z], [x0, y0, z], [0, 1, 0],
        [x0 / 3.4, -(z + 300) / 3.4, x1 / 3.4, -(z + 300) / 3.4, x1 / 3.4, -z / 3.4, x0 / 3.4, -z / 3.4], [0.9, 0.735, 0.5], [k0, k1, k1, k0]);
    }
  }
  const sandMesh = new THREE.Mesh(sand.build(), materials.sand);
  sandMesh.receiveShadow = true;
  group.add(sandMesh);

  // Sea with two moving layers of small waves.
  const time = { value: 0 };
  // The open sea in the west, and the water of the harbor.
  const [y, start] = [city.beach.sea, shore - 24.4];
  const water = new MeshBuilder();
  water.floor(start - 3400, -1800, start, 1800, y, 9);
  water.floor(start, city.size + 0.4, east + 2, FAR, y, 9);
  const sea = new THREE.Mesh(water.build(), new THREE.MeshStandardMaterial({
    color: 0x0b4a5c, roughness: 0.12, metalness: 0, normalMap: assets.textures.plaster.normal, normalScale: new THREE.Vector2(0.9, 0.9), envMapIntensity: 1.1,
  }));
  sea.material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time;
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec2 vSea;\nvoid main() { vSea = ( modelMatrix * vec4( position, 1.0 ) ).xz;');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform float time; varying vec2 vSea;\nvoid main() {')
      .replace('#include <normal_fragment_maps>', `
        {
          float w = time;
          vec2 a = vec2( cos( dot( vSea, vec2( 0.52, 0.11 ) ) + w * 1.1 ) , cos( dot( vSea, vec2( 0.16, 0.41 ) ) + w * 0.9 ) );
          vec2 b = vec2( cos( dot( vSea, vec2( 1.31, -0.62 ) ) + w * 1.7 ), cos( dot( vSea, vec2( -0.83, 1.17 ) ) + w * 1.5 ) );
          vec2 c = texture2D( normalMap, vSea * 0.045 + w * 0.011 ).xy + texture2D( normalMap, vSea.yx * 0.071 - w * 0.013 ).xy - 1.0;
          float calm = 1.0 / ( 1.0 + length( vViewPosition ) * 0.006 );
          vec3 wave = normalize( vec3( a.x * 0.05 + b.x * 0.035 + c.x * 1.3, 1.0 / max( calm, 0.12 ), a.y * 0.05 + b.y * 0.035 + c.y * 1.3 ) );
          normal = normalize( ( viewMatrix * vec4( wave, 0.0 ) ).xyz );
        }`)
      .replace('#include <map_fragment>', `
        float shore = smoothstep( -118.0, -94.0, vSea.x - ${move.toFixed(2)} + sin( vSea.y * 0.09 + time * 0.35 ) * 1.6 );
        // The water of the harbor is deep up to the wall.
        float beach = 1.0 - smoothstep( ${(city.size - 6).toFixed(1)}, ${(city.size + 6).toFixed(1)}, vSea.y );
        shore *= beach;
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.10, 0.42, 0.42 ), shore * 0.8 );
        float foam = smoothstep( 0.94, 1.0, sin( ( vSea.x - ${move.toFixed(2)} ) * 0.62 + sin( vSea.y * 0.07 ) * 1.4 - time * 0.55 ) ) * smoothstep( -122.0, -98.0, vSea.x - ${move.toFixed(2)} );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.8 ), foam * beach * 0.75 );`)
      // The harbor lies towards the sun. Without this it would mirror so much bright sky that it looks white.
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularF90 = mix( 0.45, 1.0, beach );');
  };
  group.add(sea);

  // Hills: a bent strip of land behind the city, blue with distance.
  const p = [], uv = [], c = [], index = [];
  const cols = 150, rows = 10;
  for (let i = 0; i <= cols; i++) {
    const a = -2.5 + (i / cols) * 5;               // from the north-west over the east to the south-west
    for (let j = 0; j <= rows; j++) {
      const d = city.size + 500 + j * 95;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      const ends = Math.min(1, i / 16, (cols - i) / 16);
      const ridge = noise(a * 3.1 + 9, 1, 1) * 0.62 + noise(a * 8.5, j * 0.55, 2) * 0.27 + noise(a * 23, j * 1.3, 3) * 0.13;
      p.push(x, -3 + Math.sin((j / rows) * Math.PI * 0.62) * 235 * ridge * ends, z);
      uv.push(a * 42, d / 26);
      const k = 0.42 + noise(a * 34, j * 2.1, 5) * 0.5;
      c.push(0.95 * k, 0.86 * k, 0.6 * k);
      if (i < cols && j < rows) {
        const q = i * (rows + 1) + j;
        index.push(q, q + 1, q + rows + 1, q + 1, q + rows + 2, q + rows + 1);
      }
    }
  }
  const hills = new THREE.BufferGeometry();
  hills.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  hills.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  hills.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  hills.setIndex(index);
  hills.computeVertexNormals();
  const hillMaterial = dull({ clone: () => materials.grass.clone(), onBeforeCompile() {} }, 'hills');
  hillMaterial.side = THREE.DoubleSide;
  group.add(new THREE.Mesh(hills, hillMaterial));

  return { group, update(seconds) { time.value = seconds; } };
}
