// Small round pictures of the five wheels for the buttons of the garage, drawn with the game's own models and car
// pictures: node tools/make-wheel-pictures.js      writes assets/ui/wheel-0-1.webp to wheel-4-1.webp
import sharp from 'sharp';
import { serve } from './serve.js';
import { launch } from './browser.js';

const SIZE = 384;
const { server, url } = await serve();
const browser = await launch();
const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
await page.route('**/src/main.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
await page.goto(url);
const pictures = await page.evaluate(async (size) => {
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { KTX2Loader } = await import('three/addons/loaders/KTX2Loader.js');
  const { HDRLoader } = await import('three/addons/loaders/HDRLoader.js');
  const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(size, size, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  const ktx2 = new KTX2Loader().setTranscoderPath('vendor/addons/libs/basis/').detectSupport(renderer);
  const loader = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  const [color, surface, light, sports, parts] = await Promise.all([
    ktx2.loadAsync('assets/textures/cars-color-1.ktx2'), ktx2.loadAsync('assets/textures/cars-data-1.ktx2'),
    new HDRLoader().loadAsync('assets/sky/light-1.hdr'), loader.loadAsync('assets/models/car-sports-1.glb'),
    loader.loadAsync('assets/models/parts-1.glb'),
  ]);
  color.colorSpace = THREE.SRGBColorSpace;
  light.mapping = THREE.EquirectangularReflectionMapping;
  const material = new THREE.MeshStandardMaterial({ map: color, roughnessMap: surface, metalnessMap: surface, roughness: 1, metalness: 1, envMapIntensity: 1.3 });
  const scene = new THREE.Scene();
  scene.environment = light;
  const sun = new THREE.DirectionalLight(0xfff0d8, 2);
  sun.position.set(4, 3, 2);
  scene.add(sun);
  // Behind the openings of the rim it is dark, as inside a wheel arch.
  const behind = new THREE.Mesh(new THREE.CircleGeometry(0.36, 48), new THREE.MeshBasicMaterial({ color: 0x08080a }));
  behind.rotation.y = Math.PI / 2;
  behind.position.x = -0.16;
  scene.add(behind);
  const camera = new THREE.OrthographicCamera(-0.39, 0.39, 0.39, -0.39, 0.1, 10);
  camera.position.set(3, 0, 0);
  camera.lookAt(0, 0, 0);
  const result = [];
  for (let n = 0; n < 5; n++) {
    const found = n === 0 ? sports.scene.getObjectByName('wheel') : parts.scene.getObjectByName(`wheel-${n}`);
    const wheel = found.clone();
    wheel.traverse((o) => { if (o.isMesh) o.material = material; });
    scene.add(wheel);
    renderer.render(scene, camera);
    result.push(renderer.domElement.toDataURL('image/png'));
    scene.remove(wheel);
  }
  return result;
}, SIZE);
for (const [n, picture] of pictures.entries()) {
  const file = `assets/ui/wheel-${n}-1.webp`;
  const out = await sharp(Buffer.from(picture.split(',')[1], 'base64')).resize(128, 128).webp({ quality: 82, alphaQuality: 90 }).toFile(file);
  console.log(`${file} ${(out.size / 1024).toFixed(1)} KB`);
}
await browser.close();
server.close();
