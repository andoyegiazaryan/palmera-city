import * as THREE from 'three';
import { config } from '../config.js';
import { bodyOf } from '../state.js';
import { gameSize, onResize } from '../ui/turn.js';
import { loadAssets } from './assets.js';
import { createBlocks } from './blocks.js';
import { createFollowCamera } from './camera.js';
import { createCrowdView } from './crowdView.js';
import { createDroneView } from './droneView.js';
import { createEffects } from './effects.js';
import { createFleet } from './fleet.js';
import { createGarageView } from './garageView.js';
import { createGunView } from './gunView.js';
import { createHomeSigns } from './homeSign.js';
import { createHomeView } from './homeView.js';
import { createPersonView } from './personView.js';
import { createPizzaSign } from './pizzaSign.js';
import { flashLamps } from './policeView.js';
import { createMaterials, photo } from './materials.js';
import { createShots } from './shots.js';
import { createThiefView } from './thiefView.js';
import { somethingAt } from '../sim/thief.js';
import { HAZE, createLight, createSky, createSurroundings } from './surroundings.js';

export async function createView({ canvas, city, world, state, quality, person: personName, downloads, onProgress }) {
  let level = config.quality[quality.level];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.userSettings = { anisotropy: Math.min(config.quality.anisotropy, renderer.capabilities.getMaxAnisotropy()) };
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.8;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;

  // The car that he starts in: after a night in a home it may not be the sports car.
  const first = state.players[0].driving ? state.cars[state.players[0].car].type : 'sports';
  const assets = await loadAssets(renderer, personName, onProgress, downloads, first);
  const materials = createMaterials(assets);
  // The soft stains of plaster with the grain of rough asphalt look like sand.
  materials.sand = photo({ ...assets.textures.plaster, normal: assets.textures.patch.normal }, { variation: 0.75, average: 0.57, roughness: 1, normalScale: 0.55 });
  materials.sand.roughnessMap = null;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(HAZE, 0.0019);
  const sky = createSky(assets);
  const light = createLight(scene, renderer, assets, level);
  const surroundings = createSurroundings(city, assets, materials);
  const blocks = createBlocks(city, state, assets, materials, light);
  const effects = createEffects(world);
  const fleet = createFleet(assets, state, city.height);
  const crowd = createCrowdView(assets, state);
  scene.add(sky, surroundings.group, blocks.group, effects.group);
  scene.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = o === scene || o.isLight || o === sky; });
  const person = createPersonView(assets.person, assets.moves);
  scene.add(fleet.group, crowd.group, person.object);
  const drones = createDroneView(assets.loadAction('drone'), world);
  const gun = createGunView(person, { paint: assets.loadAction('gun-paint'), zapper: assets.loadAction('gun-zapper'), thumper: assets.loadAction('gun-thumper') });
  const shots = createShots(fleet.group, drones.group);
  const thief = createThiefView(assets.loadThief, assets.moves, state, person);
  scene.add(drones.group, gun.group, shots.group, thief.group);
  const garage = createGarageView(city, materials.frame);
  scene.add(garage.mesh);
  const pizzaSign = createPizzaSign(city, assets.pizzaSign);
  scene.add(pizzaSign.mesh);
  // Now, not when he first comes near: then the drive does not stop for it.
  if (assets.pizzaSign) renderer.initTexture(assets.pizzaSign);
  const homeSigns = createHomeSigns(materials);
  scene.add(homeSigns.group);
  // Now, not when he first comes near: the graphics memory then stays the same everywhere.
  for (const map of homeSigns.maps) renderer.initTexture(map);
  const flats = createHomeView({ renderer, state, assets, materials, person, sky: scene });
  const seen = new THREE.Vector3();
  let wantedPerson = personName;
  // Where the player is, and where he goes. Blocks load around this place.
  const place = { x: Infinity, z: Infinity, dx: 0, dz: 0 };
  function movePlace(body) {
    const jumped = !(Math.hypot(body.x - place.x, body.z - place.z) < 30);
    const speed = Math.hypot(body.vx, body.vz);
    Object.assign(place, { x: body.x, z: body.z, dx: speed > 2 ? body.vx / speed : 0, dz: speed > 2 ? body.vz / speed : 0 });
    if (jumped) blocks.settle(place, level);
    return jumped;
  }
  movePlace(bodyOf(state, state.players[0]));

  const follow = createFollowCamera(world);
  const inTheWay = (x, z) => somethingAt(state, world, x, z);
  const { camera } = follow;
  const look = new THREE.Vector3();
  const free = { on: false, position: new THREE.Vector3(), target: new THREE.Vector3(), fov: 45 };
  let bloom = null;
  let rescues = 0;
  let homes = 0;
  let driving = true;
  let all = true;
  let indoors = false;
  const lastEye = new THREE.Vector3();
  camera.getWorldDirection(look);

  function resize() {
    const ratio = Math.min(window.devicePixelRatio, quality.pixelRatio);
    const { width, height } = gameSize();
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    bloom?.setPixelRatio(ratio);
    bloom?.setSize(width, height);
    effects.setHeight(height * ratio * 0.87);
    shots.setHeight(height * ratio * 0.87);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  onResize(resize);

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
    renderer, scene, camera, free, blocks, applyQuality, fleet, crowd, drones, gun, shots, thief, garage, homes: flats,
    draw(current, alpha, dt) {
      const player = current.players[0];
      const vehicle = current.cars[player.car];
      const body = bodyOf(current, player);
      const { prev } = player;
      flats.look(body.x, body.z);
      // In the rooms of a home the city is not drawn.
      if (!free.on && flats.draw(renderer, current, alpha, dt)) { indoors = true; return; }
      flats.leave();
      if (indoors) { indoors = false; follow.jump(); all = true; }
      flashLamps(current);
      fleet.update(alpha, dt, camera.position, look, level);
      crowd.update(alpha, dt, camera.position, look, level);
      thief.update(alpha, dt, camera.position, level);
      person.update(player, alpha, dt);
      if (vehicle.rescues !== rescues || current.chaos.homes !== homes) { rescues = vehicle.rescues; homes = current.chaos.homes; follow.jump(); all = true; }
      if (player.driving !== driving) { driving = player.driving; all = true; }
      if (driving) {
        const speed = vehicle.vx * Math.sin(vehicle.heading) + vehicle.vz * Math.cos(vehicle.heading);
        follow.drive(fleet.screen.position, fleet.screen.heading, prev.look + (player.look - prev.look) * alpha, vehicle, speed, dt);
      } else follow.walk(person.object.position, prev.view + (player.view - prev.view) * alpha, dt, current.fight.on ? inTheWay : null, current.cars);
      person.object.visible = !driving && (free.on || follow.room > 0.7);
      gun.update(player, dt);
      drones.update(current, alpha);
      shots.update(current, alpha, dt, level.dust);
      garage.update(current, dt, camera);
      pizzaSign.update(camera);
      homeSigns.update(current, camera);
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
      const ahead = driving ? 14 : 8;
      const facing = driving ? vehicle.heading : player.view;
      light.follow(body.x + Math.sin(facing) * ahead, city.height(body.x, body.z), body.z + Math.cos(facing) * ahead);
      surroundings.update(current.time);
      if (movePlace(body) || blocks.follow(place, level)) all = true;
      blocks.update(current.time, camera.position, look, level, all || free.on);
      effects.update(current, dt, level.dust);
      all = false;
      renderer.info.reset();
      if (bloom) bloom.render();
      else renderer.render(scene, camera);
    },
    // Where something is on the screen, in CSS pixels of the game. wide: its width in meters
    locate(thing, wide, out) {
      const far = seen.set(thing.x, thing.y, thing.z).distanceTo(camera.position);
      seen.project(camera);
      out.seen = seen.z < 1 && Math.abs(seen.x) < 1 && Math.abs(seen.y) < 1;
      const { width, height } = gameSize();
      out.x = ((seen.x + 1) / 2) * width;
      out.y = ((1 - seen.y) / 2) * height;
      out.size = (wide / far) * camera.projectionMatrix.elements[5] * height * 0.5;
      return out;
    },
    // Changes the person on foot. Resolves when the new one can be seen.
    async setPerson(name) {
      wantedPerson = name;
      const model = await assets.loadPerson(name);
      if (wantedPerson === name) person.setModel(model);
      else person.dispose(model);
    },
    stats: () => ({
      drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
      textures: renderer.info.memory.textures, pixelRatio: renderer.getPixelRatio(), quality: quality.level,
      blocks: `${blocks.count()} (${blocks.closeCount()} close)`, modelMemory: `${blocks.megabytes().toFixed(0)} MB`,
      cars: `${state.cars.filter((c) => c.on).length} (${fleet.count()} types)`, people: crowd.count(),
    }),
  };
}
