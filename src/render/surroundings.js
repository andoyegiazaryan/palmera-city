// Sky, light, haze, and everything outside the playable city: sea, beach, hills and skyline.
import * as THREE from 'three';
import { sky } from '../data/sky.js';
import { MeshBuilder, random } from './mesh.js';

export const HAZE = new THREE.Color(0.47, 0.56, 0.68);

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
    follow(x, z) {
      center.set(x, 0, z);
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

export function createSurroundings(city, assets, materials) {
  const group = new THREE.Group();

  // Land around the city.
  const land = new MeshBuilder();
  const shore = city.shore;
  const move = shore + 71.6;
  land.floor(160, -900, 1400, 900, -0.05, 9, [0.42, 0.5, 0.33]);
  land.floor(shore, -900, 160, -160, -0.05, 9, [0.42, 0.5, 0.33]);
  land.floor(shore, 160, 160, 900, -0.05, 9, [0.42, 0.5, 0.33]);
  const landMesh = new THREE.Mesh(land.build(), materials.grass);
  group.add(landMesh);

  // Beach, sloping into the sea.
  const sand = new MeshBuilder();
  const slope = [[shore, 0.05], [shore - 16.4, -0.75], [shore - 32.4, -1.65], [shore - 53.4, -3.2]];
  for (let i = 0; i < 3; i++) {
    const [[x1, y1], [x0, y0]] = [slope[i], slope[i + 1]];
    const wet = [1, 0.95, 0.62, 0.4];
    const k = [wet[i + 1], wet[i], wet[i], wet[i + 1]];
    sand.quad([x0, y0, 900], [x1, y1, 900], [x1, y1, -900], [x0, y0, -900], [0, 1, 0],
      [x0 / 5, -180, x1 / 5, -180, x1 / 5, 180, x0 / 5, 180], [2.0, 1.62, 1.12], k);
  }
  const sandMesh = new THREE.Mesh(sand.build(), materials.sand);
  sandMesh.receiveShadow = true;
  group.add(sandMesh);

  // Sea with two moving layers of small waves.
  const time = { value: 0 };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(3400, 3600).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({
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
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.10, 0.42, 0.42 ), shore * 0.8 );
        float foam = smoothstep( 0.94, 1.0, sin( ( vSea.x - ${move.toFixed(2)} ) * 0.62 + sin( vSea.y * 0.07 ) * 1.4 - time * 0.55 ) ) * smoothstep( -122.0, -98.0, vSea.x - ${move.toFixed(2)} );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.8 ), foam * 0.75 );`);
  };
  sea.position.set(-1796 + move, -1.35, 0);
  group.add(sea);

  // Hills: a bent strip of land behind the city, blue with distance.
  const p = [], uv = [], c = [], index = [];
  const cols = 150, rows = 10;
  for (let i = 0; i <= cols; i++) {
    const a = -2.5 + (i / cols) * 5;               // from the north-west over the east to the south-west
    for (let j = 0; j <= rows; j++) {
      const d = 620 + j * 95;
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
  const hillMaterial = materials.grass.clone();
  hillMaterial.side = THREE.DoubleSide;
  hillMaterial.onBeforeCompile = () => {};
  hillMaterial.customProgramCacheKey = () => 'hills';
  group.add(new THREE.Mesh(hills, hillMaterial));

  group.add(createSkyline(materials));
  return { group, update(seconds) { time.value = seconds; } };
}

// Far houses and towers: walls with window rows, seen only through the haze.
function createSkyline(materials) {
  const rnd = random(42);
  // One part per direction, so the parts behind the camera are not drawn.
  const parts = [0, 1, 2].map(() => ({ wall: new MeshBuilder(), glass: new MeshBuilder() }));
  const tints = [[0.9, 0.87, 0.8], [0.8, 0.66, 0.54], [0.86, 0.8, 0.68], [0.76, 0.76, 0.76], [0.92, 0.9, 0.87]];
  const house = (x, z, w, d, floors) => {
    const { wall, glass } = parts[Math.abs(x) > Math.abs(z) ? 0 : z < 0 ? 1 : 2];
    const h = floors * 3.1;
    const tint = tints[Math.floor(rnd() * tints.length)];
    wall.box(x, 0, z, w, h, d, 0, 5, tint, 0.7);
    wall.box(x + w * 0.1, h, z, w * 0.3, 3, d * 0.3, 0, 5, tint, 0.8);
    const strips = floors > 14 && rnd() < 0.6;
    for (const [nx, nz, len, off] of [[0, 1, w, d / 2], [0, -1, w, d / 2], [1, 0, d, w / 2], [-1, 0, d, w / 2]]) {
      if (nx * x + nz * z > 0) continue;       // this side cannot be seen from the city
      const n = strips ? 1 : Math.max(2, Math.round(len / 3.4));
      for (let f = 0; f < floors; f++) {
        for (let i = 0; i < n; i++) {
          const mid = ((i + 0.5) / n - 0.5) * len;
          const half = strips ? len / 2 - 0.7 : 0.78;
          const o = off + 0.05;
          const point = (u, y) => [x + nx * o + nz * u, y, z + nz * o - nx * u];
          const y = f * 3.1 + 0.9;
          const k = 0.16 + rnd() * 0.12 + (rnd() < 0.2 ? 0.2 : 0);
          glass.quad(point(mid - half, y), point(mid + half, y), point(mid + half, y + 1.5), point(mid - half, y + 1.5), [nx, 0, nz], [0, 0, 1, 0, 1, 1, 0, 1], [k, k * 1.05, k * 1.1]);
        }
      }
    }
  };
  // Two rows of houses behind the ring road, then the towers.
  for (let i = 0; i < 15; i++) {
    const at = -118 + i * 21;
    house(at, -176 - rnd() * 14, 18, 16, 5 + Math.floor(rnd() * 9));
    house(at, 176 + rnd() * 14, 18, 16, 5 + Math.floor(rnd() * 8));
    house(178 + rnd() * 14, at - 28, 16, 18, 5 + Math.floor(rnd() * 9));
  }
  for (let i = 0; i < 36; i++) {
    const a = -1.45 + (i / 35) * 2.9 + (rnd() - 0.5) * 0.05;
    const r = 320 + rnd() * 210;
    house(Math.cos(a) * r + 20, Math.sin(a) * r, 18 + rnd() * 14, 18 + rnd() * 12, 9 + Math.floor(rnd() ** 2 * 30));
  }
  const group = new THREE.Group();
  for (const { wall, glass } of parts) {
    group.add(new THREE.Mesh(wall.build(), materials.plaster), new THREE.Mesh(glass.build(), materials.glass));
  }
  return group;
}
