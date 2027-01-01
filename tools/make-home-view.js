// The views from the windows of the homes: pictures that the game itself takes from there, with nobody in them.
// The rooms show them on flat walls far outside, see src/render/homeView.js.
// node tools/make-home-view.js [name ...]     writes assets/textures/<name>.ktx2, without names all of them
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { launch } from './browser.js';
import { toKTX2 } from './lib/ktx.js';
import { serve } from './serve.js';

// eye: where the picture is taken, look: the way it looks, as x and z. wide: degrees from its left edge to its right.
// The beach flat: on the balcony of the 4th floor, to the sea. The villa: behind its house, to the pool. The tower
// flat: floor 52 of the tallest tower, just outside its west, south and north face.
// changes: in the game's own code, for this picture only: from the tower's height the haze of the streets would
// hide the city. quality: at High the pool behind the villa would throw the sun back as a white spot.
const CLEAR = [['src/render/index.js', 'new THREE.FogExp2(HAZE, 0.0019)', 'new THREE.FogExp2(HAZE, 0.0008)']];
const VIEWS = {
  'home-view-1': { eye: [-459.2, 13.6, -37], look: [-1, 0], wide: 120 },
  'home-view-villa-1': { eye: [35, 1.85, -399.2], look: [0, -1], wide: 120, quality: 'medium' },
  'home-view-tower-west-1': { eye: [-72.6, 157.7, -68], look: [-1, 0], wide: 90, changes: CLEAR },
  'home-view-tower-south-1': { eye: [-60, 157.7, -55.4], look: [0, 1], wide: 90, changes: CLEAR },
  'home-view-tower-north-1': { eye: [-60, 157.7, -80.6], look: [0, -1], wide: 90, changes: CLEAR },
};
const [WIDTH, HEIGHT] = [2048, 1024];

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(VIEWS);
const { server, url } = await serve();
const browser = await launch();
await mkdir('assets/textures', { recursive: true });
await mkdir('.cache/home-build', { recursive: true });
try {
  for (const name of names) {
    const { eye, look, wide, changes = [], quality = 'high' } = VIEWS[name];
    const tall = (2 * Math.atan((Math.tan((wide * Math.PI) / 360) * HEIGHT) / WIDTH) * 180) / Math.PI;
    const page = await browser.newPage({ viewport: { width: WIDTH / 2, height: HEIGHT / 2 }, deviceScaleFactor: 2 });
    page.on('pageerror', (e) => console.log('pageerror', e.message));
    for (const [file, old, now] of changes) {
      const text = await readFile(file, 'utf8');
      if (!text.includes(old)) throw new Error(`${name}: ${file} has no "${old}"`);
      await page.route(`**/${file}*`, (route) => route.fulfill({ contentType: 'text/javascript', body: text.replace(old, now) }));
    }
    await page.goto(`${url}?test=1&lang=en&traffic=0&people=0&police=0&drones=0&thieves=0&quality=${quality}`);
    await page.waitForFunction(() => window.__game?.view, null, { timeout: 60000 });
    await page.addStyleTag({ content: 'body > :not(canvas#view) { display: none !important; }' });
    await page.evaluate(async ([eye, look, fov]) => {
      const { state, view, go } = window.__game;
      // The city is built around him, not around the camera: he stands behind it.
      const p = state.players[0];
      const [x, z] = [eye[0] - look[0] * 14, eye[2] - look[1] * 14];
      Object.assign(p, { driving: false, x, z });
      Object.assign(p.prev, { x, z });
      go('paused');
      view.free.on = true;
      view.free.position.set(...eye);
      view.free.target.set(eye[0] + look[0] * 100, eye[1], eye[2] + look[1] * 100);
      view.free.fov = fov;
      // Time for everything far to be built.
      for (let i = 0; i < 240; i++) {
        view.draw(state, 1, i < 3 ? 10 : 1 / 30);
        if (i % 6 === 0) await new Promise((done) => { setTimeout(done, 40); });
      }
    }, [eye, look, tall]);
    const png = await page.screenshot();
    await page.close();
    const image = sharp(png).resize(WIDTH, HEIGHT);
    // The beach flat's is also the framed photo of build-home.js.
    await writeFile(`.cache/home-build/${name === 'home-view-1' ? 'view' : name}.png`, await image.png().toBuffer());
    // The picture is upside down for a texture, as all pictures are.
    const data = await toKTX2(await image.clone().flip().png().toBuffer(), 'color', { quality: 200 });
    await writeFile(`assets/textures/${name}.ktx2`, data);
    console.log(`assets/textures/${name}.ktx2`, (data.length / 1024).toFixed(0), 'KB');
  }
} finally {
  await browser.close();
  server.close();
}
