import * as THREE from 'three';
import { config } from '../config.js';
import { loadAssets } from './assets.js';
import { createBuildings } from './buildings.js';
import { createFollowCamera } from './camera.js';
import { createCarView } from './carView.js';
import { createGround } from './ground.js';
import { createMaterials, photo } from './materials.js';
import { createProps } from './props.js';
import { HAZE, createLight, createSky, createSurroundings } from './surroundings.js';

export async function createView({ canvas, city, qualityName, onProgress }) {
  const quality = config.quality[qualityName];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.userSettings = { anisotropy: Math.min(quality.anisotropy, renderer.capabilities.getMaxAnisotropy()) };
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
  const light = createLight(scene, renderer, assets, quality);
  const { group: buildings, aircons } = createBuildings(city, assets, materials);
  const surroundings = createSurroundings(city, assets, materials);
  const props = createProps(city, assets, aircons, materials);
  const car = createCarView(assets.models.car);
  scene.add(sky, createGround(city, materials), buildings, surroundings.group, props.group, car.object);
  scene.traverse((o) => { if (o !== car.object && !car.object.getObjectById(o.id)) { o.updateMatrix(); o.matrixAutoUpdate = o === scene || o.isLight || o === sky; } });

  const follow = createFollowCamera();
  const free = { on: false, position: new THREE.Vector3(), target: new THREE.Vector3(), fov: 45 };

  function resize() {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.pixelRatio));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    follow.camera.aspect = window.innerWidth / window.innerHeight;
    follow.camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  return {
    renderer, scene, free,
    draw(state, alpha, dt) {
      const player = state.cars[state.players[0].car];
      car.update(player, alpha, dt);
      const speed = player.vx * Math.sin(player.heading) + player.vz * Math.cos(player.heading);
      follow.update(car.object.position, car.object.rotation.y, speed, player.hit, dt);
      if (free.on) {
        follow.camera.position.copy(free.position);
        follow.camera.lookAt(free.target);
        follow.camera.fov = free.fov;
        follow.camera.updateProjectionMatrix();
      }
      sky.position.copy(follow.camera.position);
      sky.updateMatrix();
      light.follow(car.object.position.x + Math.sin(player.heading) * 14, car.object.position.z + Math.cos(player.heading) * 14);
      const seconds = state.time;
      surroundings.update(seconds);
      props.update(seconds);
      renderer.info.reset();
      renderer.render(scene, follow.camera);
    },
    stats: () => ({
      drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
      textures: renderer.info.memory.textures, pixelRatio: renderer.getPixelRatio(), quality: qualityName,
    }),
  };
}
