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
// Weapons and drones. They load while the player already drives.
const ACTION = { 'gun-paint': 1, 'gun-zapper': 1, 'gun-thumper': 1, drone: 1 };
const TEXTURES = ['asphalt', 'patch', 'sidewalk', 'concrete', 'plaster', 'tiles', 'grass', 'wood', 'bricks', 'pavers'];

// person: only the chosen one is loaded. loadPerson gets another one later.
export async function loadAssets(renderer, person, onProgress) {
  const ktx2 = new KTX2Loader().setTranscoderPath('vendor/addons/libs/basis/').detectSupport(renderer);
  const gltf = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  const images = new THREE.TextureLoader();
  const assets = { models: {}, textures: {}, sky: [] };
  const jobs = [];
  const { anisotropy } = renderer.userSettings;

  for (const [name, number] of Object.entries(MODELS)) {
    jobs.push(gltf.loadAsync(`assets/models/${name}-${number}.glb`).then(({ scene }) => {
      scene.updateMatrixWorld(true);
      assets.models[name] = scene;
    }));
  }
  // Only the first car is needed to start. The others come while the player drives.
  assets.loadCar = async (type) => (await gltf.loadAsync(`assets/models/car-${type}-${CARS[type]}.glb`)).scene;
  jobs.push(assets.loadCar('sports').then((scene) => { assets.models.sports = scene; }));
  assets.cars = {};
  for (const kind of ['color', 'data']) {
    jobs.push(ktx2.loadAsync(`assets/textures/cars-${kind}-1.ktx2`).then((t) => {
      t.anisotropy = anisotropy;
      if (kind === 'color') t.colorSpace = THREE.SRGBColorSpace;
      assets.cars[kind] = t;
    }));
  }
  assets.loadPerson = async (name) => (await gltf.loadAsync(`assets/models/${name}-${PEOPLE[name]}.glb`)).scene;
  assets.loadWalker = async (look) => (await gltf.loadAsync(`assets/models/walker-${look}-${WALKERS[look]}.glb`)).scene;
  // The thief and the fight moves come after the start too.
  assets.loadThief = async () => {
    for (;;) {
      const files = await Promise.all(['thief-1', 'fight-1'].map((name) => gltf.loadAsync(`assets/models/${name}.glb`))).catch(() => null);
      if (files) return { scene: files[0].scene, moves: files[1].animations };
      await new Promise((done) => { setTimeout(done, 5000); });
    }
  };
  assets.loadAction = async (name) => {
    for (;;) {
      const model = await gltf.loadAsync(`assets/models/${name}-${ACTION[name]}.glb`).catch(() => null);
      if (model) return model.scene;
      await new Promise((done) => { setTimeout(done, 5000); });
    }
  };
  jobs.push(assets.loadPerson(person).then((scene) => { assets.person = scene; }));
  jobs.push(gltf.loadAsync(MOVES).then(({ animations }) => { assets.moves = animations; }));
  for (const name of TEXTURES) {
    assets.textures[name] = {};
    for (const kind of ['color', 'normal', 'data']) {
      jobs.push(ktx2.loadAsync(`assets/textures/${name}-${kind}-1.ktx2`).then((t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = anisotropy;
        if (kind === 'color') t.colorSpace = THREE.SRGBColorSpace;
        assets.textures[name][kind] = t;
      }));
    }
  }
  for (let i = 0; i < 4; i++) {
    jobs.push(images.loadAsync(`assets/sky/sky-${i}-1.webp`).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
      assets.sky[i] = t;
    }));
  }
  jobs.push(new HDRLoader().loadAsync('assets/sky/light-1.hdr').then((t) => { assets.light = t; }));
  jobs.push(images.loadAsync('assets/ui/worn-paint-1.webp').then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = anisotropy;
    assets.paint = t;
  }));

  let done = 0;
  onProgress(0);
  await Promise.all(jobs.map((job) => job.then(() => onProgress(++done / jobs.length))));
  return assets;
}
