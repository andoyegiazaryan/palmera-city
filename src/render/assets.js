import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const MODELS = ['car', 'palm', 'tree', 'facade', 'bench', 'lamp', 'hydrant', 'can', 'utility', 'aircon', 'planter', 'shrub'];
const TEXTURES = ['asphalt', 'patch', 'sidewalk', 'concrete', 'plaster', 'tiles', 'grass'];

export async function loadAssets(renderer, onProgress) {
  const ktx2 = new KTX2Loader().setTranscoderPath('vendor/addons/libs/basis/').detectSupport(renderer);
  const gltf = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  const images = new THREE.TextureLoader();
  const assets = { models: {}, textures: {}, sky: [] };
  const jobs = [];
  const { anisotropy } = renderer.userSettings;

  for (const name of MODELS) {
    jobs.push(gltf.loadAsync(`assets/models/${name}-1.glb`).then(({ scene }) => {
      scene.updateMatrixWorld(true);
      assets.models[name] = scene;
    }));
  }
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
  ktx2.dispose();
  return assets;
}
