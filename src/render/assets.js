import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// A changed file gets a new number, because phones keep old files.
const MODELS = {
  palm: 2, tree: 2, facade: 2, bench: 1, lamp: 1, hydrant: 1, can: 1, utility: 1, aircon: 1, planter: 1, shrub: 1,
  cone: 1, crate: 1, box: 1, fruit: 1, table: 1, cafe: 1, covered_car: 1, barrel: 1, barrier: 1,
};
const CARS = { sports: 1, sedan: 1, limo: 1, classic: 1, hatch: 1, wagon: 1, suv: 1, pickup: 1, van: 1, truck: 1, police: 1 };
const PEOPLE = { man: 1, boy: 1 };
const WALKERS = { a: 1, b: 1, c: 1, d: 1, man: 1, boy: 1 };
const MOVES = 'assets/models/moves-3.glb';
// The wheels and wings for his own car. They load when the garage shows it, or when he owns one that is on it.
const PARTS = 'assets/models/parts-1.glb';
// Weapons and drones. They load while the player already drives.
const ACTION = { 'gun-paint': 1, 'gun-zapper': 1, 'gun-thumper': 1, drone: 1 };
// The rooms of a home: furniture, floor, fabric and the view from the window. They load near its door.
const HOME = 'assets/models/home-2.glb';
const HOME_MAPS = [
  'floor-color-1', 'floor-normal-1', 'floor-data-1', 'cloth-normal-1', 'cloth-data-1',
];
const texturePath = (name) => `assets/textures/${name}.ktx2`;
const TEXTURES = ['asphalt', 'patch', 'sidewalk', 'concrete', 'plaster', 'tiles', 'grass', 'wood', 'bricks', 'pavers'];

const BASIS = 'vendor/addons/libs/basis/';

// person: only the chosen one is loaded. loadPerson gets another one later.
// downloads: fetches each file and watches that it comes (download.js). The loaders then read the fetched copy.
export async function loadAssets(renderer, person, onProgress, downloads, first = 'sports') {
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => downloads.resolve(url));
  const ktx2 = new KTX2Loader(manager).setTranscoderPath(BASIS).detectSupport(renderer);
  const gltf = new GLTFLoader(manager).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  const images = new THREE.TextureLoader(manager);
  // What has arrived is kept until it has been read, so that a second try fetches only what is missing.
  const read = async (loader, url) => {
    await downloads.get(url);
    return loader.loadAsync(url);
  };
  // For the files that come after the start: give the memory back at once.
  const later = (url) => read(gltf, url).finally(() => downloads.release(url));
  const used = [`${BASIS}basis_transcoder.js`, `${BASIS}basis_transcoder.wasm`];
  const transcoder = Promise.all(used.map((url) => downloads.get(url)));
  const start = (loader, url) => { used.push(url); return read(loader, url); };
  const startKtx2 = (url) => transcoder.then(() => start(ktx2, url));
  const assets = { models: {}, textures: {}, sky: [] };
  const jobs = [];
  const { anisotropy } = renderer.userSettings;

  for (const [name, number] of Object.entries(MODELS)) {
    jobs.push(start(gltf, `assets/models/${name}-${number}.glb`).then(({ scene }) => {
      scene.updateMatrixWorld(true);
      assets.models[name] = scene;
    }));
  }
  // Only the car that he sits in at the start is needed then. The others come while the player drives.
  assets.loadCar = async (type) => (await later(`assets/models/car-${type}-${CARS[type]}.glb`)).scene;
  assets.loadParts = async () => (await later(PARTS)).scene;
  for (const type of new Set(['sports', first])) jobs.push(start(gltf, `assets/models/car-${type}-${CARS[type]}.glb`).then(({ scene }) => { assets.models[type] = scene; }));
  assets.cars = {};
  for (const kind of ['color', 'data']) {
    jobs.push(startKtx2(`assets/textures/cars-${kind}-1.ktx2`).then((t) => {
      t.anisotropy = anisotropy;
      if (kind === 'color') t.colorSpace = THREE.SRGBColorSpace;
      assets.cars[kind] = t;
    }));
  }
  assets.loadPerson = async (name) => (await later(`assets/models/${name}-${PEOPLE[name]}.glb`)).scene;
  assets.loadWalker = async (look) => (await later(`assets/models/walker-${look}-${WALKERS[look]}.glb`)).scene;
  // The thief and the fight moves come after the start too.
  assets.loadThief = async () => {
    for (;;) {
      const files = await Promise.all(['thief-1', 'fight-1'].map((name) => later(`assets/models/${name}.glb`))).catch(() => null);
      if (files) return { scene: files[0].scene, moves: files[1].animations };
      await new Promise((done) => { setTimeout(done, 5000); });
    }
  };
  assets.loadAction = async (name) => {
    for (;;) {
      const model = await later(`assets/models/${name}-${ACTION[name]}.glb`).catch(() => null);
      if (model) return model.scene;
      await new Promise((done) => { setTimeout(done, 5000); });
    }
  };
  // views: the names of the pictures seen from that home's windows. own: its file of furniture, if it has one.
  // stone: the name of its floor, where that is not the wood floor.
  assets.loadHome = async ({ views, own, stone }) => {
    const names = [...HOME_MAPS, ...(stone ? ['color', 'normal', 'data'].map((kind) => `${stone}-${kind}-1`) : []), ...views];
    const [model, extra, ...maps] = await Promise.all([later(HOME), own ? later(`assets/models/${own}.glb`) : null, ...names.map(texturePath).map((url) => read(ktx2, url).finally(() => downloads.release(url)))]);
    for (const thing of [...(extra?.scene.children ?? [])]) model.scene.add(thing);
    const [color, normal, data, clothNormal, clothData] = maps;
    const [stoneColor, stoneNormal, stoneData] = stone ? maps.slice(HOME_MAPS.length) : [];
    const seen = maps.slice(maps.length - views.length);
    const surfaces = [color, normal, data, clothNormal, clothData, ...(stone ? [stoneColor, stoneNormal, stoneData] : [])];
    for (const t of maps) t.anisotropy = anisotropy;
    for (const t of surfaces) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    for (const t of [color, ...(stone ? [stoneColor] : []), ...seen]) t.colorSpace = THREE.SRGBColorSpace;
    const floor = { color, normal, data };
    return { model: model.scene, floor, stone: stone ? { color: stoneColor, normal: stoneNormal, data: stoneData } : null, cloth: { normal: clothNormal, data: clothData }, views: new Map(views.map((name, i) => [name, seen[i]])) };
  };
  jobs.push(start(gltf, `assets/models/${person}-${PEOPLE[person]}.glb`).then(({ scene }) => { assets.person = scene; }));
  jobs.push(start(gltf, MOVES).then(({ animations }) => { assets.moves = animations; }));
  for (const name of TEXTURES) {
    assets.textures[name] = {};
    for (const kind of ['color', 'normal', 'data']) {
      jobs.push(startKtx2(`assets/textures/${name}-${kind}-1.ktx2`).then((t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = anisotropy;
        if (kind === 'color') t.colorSpace = THREE.SRGBColorSpace;
        assets.textures[name][kind] = t;
      }));
    }
  }
  for (let i = 0; i < 4; i++) {
    jobs.push(start(images, `assets/sky/sky-${i}-1.webp`).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
      assets.sky[i] = t;
    }));
  }
  jobs.push(start(new HDRLoader(manager), 'assets/sky/light-1.hdr').then((t) => { assets.light = t; }));
  jobs.push(start(images, 'assets/ui/pizza-sign-1.webp').then((t) => {       // the sign of the pizza shop
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = anisotropy;
    assets.pizzaSign = t;
  }));
  jobs.push(start(images, 'assets/ui/worn-paint-1.webp').then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = anisotropy;
    assets.paint = t;
  }));

  let done = 0;
  onProgress(0);
  await Promise.all(jobs.map((job) => job.then(() => onProgress(++done / jobs.length))));
  used.forEach(downloads.release);
  return assets;
}
