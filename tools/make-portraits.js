// Round pictures of the people for the start screen and of the weapons for their button, drawn with the game's own models: node tools/make-portraits.js
import { webkit } from 'playwright';
import sharp from 'sharp';
import { serve } from './serve.js';

const { server, url } = await serve();
const browser = await webkit.launch();
const page = await browser.newPage({ viewport: { width: 480, height: 480 } });
await page.route('**/src/main.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
await page.goto(url);
for (const [name, height] of [['man', 1.62], ['boy', 1.24]]) {
  const picture = await page.evaluate(async ([name, height]) => {
    const THREE = await import('three');
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const { KTX2Loader } = await import('three/addons/loaders/KTX2Loader.js');
    const { HDRLoader } = await import('three/addons/loaders/HDRLoader.js');
    const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(480, 480, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const ktx2 = new KTX2Loader().setTranscoderPath('vendor/addons/libs/basis/').detectSupport(renderer);
    const loader = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
    const scene = new THREE.Scene();
    scene.environment = await new HDRLoader().loadAsync('assets/sky/light-1.hdr');
    scene.environment.mapping = THREE.EquirectangularReflectionMapping;
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
    sun.position.set(2, 3, 4);
    scene.add(sun);
    const [{ scene: model }, { animations }] = await Promise.all([loader.loadAsync(`assets/models/${name}-1.glb`), loader.loadAsync('assets/models/moves-3.glb')]);
    model.traverse((o) => { o.frustumCulled = false; });
    scene.add(model);
    const clip = animations.find((a) => a.name === 'idle').clone();
    clip.tracks = clip.tracks.filter((t) => t.name !== 'Root.position');
    const mixer = new THREE.AnimationMixer(model);
    mixer.clipAction(clip).play();
    mixer.setTime(1);
    const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 20);
    camera.position.set(0.45, height + 0.05, 1.75);
    camera.lookAt(0, height, 0);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL();
  }, [name, height]);
  await sharp(Buffer.from(picture.split(',')[1], 'base64')).resize(160, 160).webp({ quality: 82 }).toFile(`assets/ui/${name}-1.webp`);
}
// Weapons: seen from the side, a little from above, pointing up to the right.
for (const name of ['paint', 'zapper', 'thumper']) {
  const picture = await page.evaluate(async (name) => {
    const THREE = await import('three');
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const { KTX2Loader } = await import('three/addons/loaders/KTX2Loader.js');
    const { HDRLoader } = await import('three/addons/loaders/HDRLoader.js');
    const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(480, 480, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const ktx2 = new KTX2Loader().setTranscoderPath('vendor/addons/libs/basis/').detectSupport(renderer);
    const scene = new THREE.Scene();
    scene.environment = await new HDRLoader().loadAsync('assets/sky/light-1.hdr');
    scene.environment.mapping = THREE.EquirectangularReflectionMapping;
    const { scene: model } = await new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder).loadAsync(`assets/models/gun-${name}-1.glb`);
    scene.add(model);
    const middle = new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere());
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
    sun.position.set(-4, 5, 2);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 20);
    // The weapon looks along +z, so from its right side (-x) that is to the right.
    camera.up.set(0, Math.cos(0.6), Math.sin(0.6));
    camera.position.copy(middle.center).add(new THREE.Vector3(-1, 0.25, 0.3).setLength(middle.radius / 0.205));
    camera.lookAt(middle.center);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL();
  }, name);
  await sharp(Buffer.from(picture.split(',')[1], 'base64')).resize(160, 160).webp({ quality: 82 }).toFile(`assets/ui/gun-${name}-1.webp`);
}
await browser.close();
server.close();
