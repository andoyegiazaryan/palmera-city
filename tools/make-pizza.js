// The two pictures of the pizza: the icon for the buttons, the top of the screen and the maps, and the round
// sign of the shop. Both are photographed from above from a scanned pizza, see assets/LICENSES.md. The model itself
// is not part of the game. Run with its file: node tools/make-pizza.js .cache/<model>.glb
import { copyFileSync, rmSync } from 'node:fs';
import { webkit } from 'playwright';
import sharp from 'sharp';
import { serve } from './serve.js';

const from = process.argv[2];
if (!from) throw new Error('Give the model file: node tools/make-pizza.js <file.glb>');
const copy = '.cache/pizza-scan.glb';
if (from !== copy) copyFileSync(from, copy);

const SIZE = 1024;
const { server, url } = await serve();
const browser = await webkit.launch();
const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
await page.route('**/src/main.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
await page.goto(url);
const shot = await page.evaluate(async ({ file, size }) => {
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(size, size, false);
  const { scene: model } = await new GLTFLoader().loadAsync(file);
  const scene = new THREE.Scene();
  scene.add(model);
  const box = new THREE.Box3().setFromObject(model);
  const middle = box.getCenter(new THREE.Vector3());
  const wide = box.getSize(new THREE.Vector3());
  const half = Math.max(wide.x, wide.z) / 2;
  // Straight from above. The scan has no underside.
  const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 100);
  camera.position.copy(middle).add(new THREE.Vector3(0, 20, 0));
  camera.up.set(0, 0, -1);
  camera.lookAt(middle);
  renderer.render(scene, camera);
  return renderer.domElement.toDataURL();
}, { file: copy, size: SIZE });
await browser.close();
server.close();
rmSync(copy);

// Cut to the pizza itself, square, with the colors a little stronger: it is seen small.
const cut = await sharp(Buffer.from(shot.split(',')[1], 'base64')).trim({ threshold: 1 }).png().toBuffer();
const { width, height } = await sharp(cut).metadata();
const side = Math.max(width, height);
const pizza = await sharp(cut)
  .extend({
    top: Math.floor((side - height) / 2), bottom: Math.ceil((side - height) / 2),
    left: Math.floor((side - width) / 2), right: Math.ceil((side - width) / 2),
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  })
  .modulate({ saturation: 1.12, brightness: 1.03 }).png().toBuffer();

await sharp(pizza).resize(192, 192).webp({ quality: 86, alphaQuality: 90 }).toFile('assets/ui/pizza-1.webp');

// The sign: an enamel board, round, with a red edge. Outside the circle it is dark: the frame and the arm of the
// sign take their color from the corner of this picture, see render/pizzaSign.js.
const board = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
  <rect width="512" height="512" fill="#2b2b2e"/>
  <circle cx="256" cy="256" r="256" fill="#a8261c"/>
  <circle cx="256" cy="256" r="232" fill="#f3ead2"/>
  <circle cx="256" cy="256" r="222" fill="none" stroke="#2f6b3a" stroke-width="9"/>
  <ellipse cx="264" cy="272" rx="196" ry="192" fill="#00000030"/>
</svg>`);
await sharp(board)
  .composite([{ input: await sharp(pizza).resize(400, 400).png().toBuffer(), left: 56, top: 56 }])
  .webp({ quality: 84 }).toFile('assets/ui/pizza-sign-1.webp');
