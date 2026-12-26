import * as THREE from 'three';
import { config } from '../config.js';
import { loadAssets } from './assets.js';
import { createBuildings } from './buildings.js';
import { createFollowCamera } from './camera.js';
import { createCarView } from './carView.js';
import { createEffects } from './effects.js';
import { createGround } from './ground.js';
import { createMaterials, photo } from './materials.js';
import { createProps } from './props.js';
import { createSmashView } from './smashView.js';
import { HAZE, createLight, createSky, createSurroundings } from './surroundings.js';

export async function createView({ canvas, city, world, state, quality, onProgress }) {
  let level = config.quality[quality.level];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.userSettings = { anisotropy: Math.min(config.quality.anisotropy, renderer.capabilities.getMaxAnisotropy()) };
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.8;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;

  const assets = await loadAssets(renderer, onProgress);
  const materials = createMaterials(assets);
  materials.sand = photo(assets.textures.patch, { variation: 0.4, average: 0.135, roughness: 1 });
  materials.sand.roughnessMap = null;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(HAZE, 0.0019);
  const sky = createSky(assets);
  const light = createLight(scene, renderer, assets, level);
  const buildings = createBuildings(city, assets, materials);
  const surroundings = createSurroundings(city, assets, materials);
  const props = createProps(city, assets, buildings.aircons, materials);
  const smash = createSmashView(state.smash, assets.models, materials);
  const effects = createEffects(city);
  const car = createCarView(assets.models.car);
  scene.add(sky, createGround(city, materials), buildings.group, surroundings.group, props.group, smash.group, effects.group, car.object);
  scene.traverse((o) => { if (o !== car.object && !car.object.getObjectById(o.id)) { o.updateMatrix(); o.matrixAutoUpdate = o === scene || o.isLight || o === sky; } });

  const follow = createFollowCamera(world);
  const { camera } = follow;
  const look = new THREE.Vector3();
  const free = { on: false, position: new THREE.Vector3(), target: new THREE.Vector3(), fov: 45 };
  let bloom = null;
  let rescues = 0;
  let all = true;
  const lastEye = new THREE.Vector3();

  function resize() {
    const ratio = Math.min(window.devicePixelRatio, quality.pixelRatio);
    renderer.setPixelRatio(ratio);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    bloom?.setPixelRatio(ratio);
    bloom?.setSize(window.innerWidth, window.innerHeight);
    effects.setHeight(window.innerHeight * ratio * 0.87);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  // Takes over the level and pixel ratio from the quality object.
  function applyQuality() {
    const next = config.quality[quality.level];
    if (next !== level) light.setQuality(next);
    level = next;
    all = true;
    if (level.bloom && !bloom) {
      import('./bloom.js').then(({ createBloom }) => {
        if (!level.bloom || bloom) return;
        bloom = createBloom(renderer, scene, camera);
        resize();
      });
    } else if (!level.bloom && bloom) {
      bloom.passes.forEach((pass) => pass.dispose?.());
      bloom.dispose();
      bloom = null;
    }
    resize();
  }
  applyQuality();

  return {
    renderer, scene, free, applyQuality,
    draw(current, alpha, dt) {
      const player = current.cars[current.players[0].car];
      car.update(player, alpha, dt);
      const speed = player.vx * Math.sin(player.heading) + player.vz * Math.cos(player.heading);
      if (player.rescues !== rescues) { rescues = player.rescues; follow.jump(); all = true; }
      follow.update(car.object.position, car.object.rotation.y, player, speed, dt);
      if (free.on) {
        camera.position.copy(free.position);
        camera.lookAt(free.target);
        camera.fov = free.fov;
        camera.updateProjectionMatrix();
      }
      camera.getWorldDirection(look).setY(0).normalize();
      if (lastEye.distanceToSquared(camera.position) > 60) all = true;      // jumped to another place
      lastEye.copy(camera.position);
      sky.position.copy(camera.position);
      sky.updateMatrix();
      light.follow(car.object.position.x + Math.sin(player.heading) * 14, car.object.position.z + Math.cos(player.heading) * 14);
      surroundings.update(current.time);
      buildings.update(camera.position, level.detail);
      props.update(current.time, camera.position, look, level.detail, all || free.on);
      smash.update(camera.position, look);
      effects.update(current, dt, level.dust);
      all = false;
      renderer.info.reset();
      if (bloom) bloom.render();
      else renderer.render(scene, camera);
    },
    stats: () => ({
      drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
      textures: renderer.info.memory.textures, pixelRatio: renderer.getPixelRatio(), quality: quality.level,
    }),
  };
}
