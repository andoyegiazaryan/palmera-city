// The view from the window of a home: a picture that the game itself takes from the balcony, with nobody in it.
// The rooms show it on a flat wall far outside, see src/render/homeView.js, which has the same numbers.
// node tools/make-home-view.js        writes assets/textures/home-view-1.ktx2
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { launch } from './browser.js';
import { toKTX2 } from './lib/ktx.js';
import { serve } from './serve.js';

// eye: on the balcony of the 4th floor of the beach apartments, looking west. wide: degrees of the picture from
// its left edge to its right one. width, height: of the picture.
export const VIEW = { eye: [-459.2, 13.6, -37], wide: 120, width: 2048, height: 1024 };

const tall = (2 * Math.atan((Math.tan((VIEW.wide * Math.PI) / 360) * VIEW.height) / VIEW.width) * 180) / Math.PI;
const { server, url } = await serve();
const browser = await launch();
let png;
try {
  const page = await browser.newPage({ viewport: { width: VIEW.width / 2, height: VIEW.height / 2 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(`${url}?test=1&lang=en&traffic=0&people=0&police=0&drones=0&thieves=0&quality=high`);
  await page.waitForFunction(() => window.__game?.view, null, { timeout: 60000 });
  await page.addStyleTag({ content: 'body > :not(canvas#view) { display: none !important; }' });
  await page.evaluate(async ([eye, fov]) => {
    const { state, view, go } = window.__game;
    go('paused');
    view.free.on = true;
    view.free.position.set(...eye);
    view.free.target.set(eye[0] - 100, eye[1], eye[2]);
    view.free.fov = fov;
    // His own car is at its start, behind the eye. Time for everything far to be built.
    for (let i = 0; i < 150; i++) {
      view.draw(state, 1, i < 3 ? 10 : 1 / 30);
      if (i % 6 === 0) await new Promise((done) => { setTimeout(done, 40); });
    }
  }, [VIEW.eye, tall]);
  png = await page.screenshot();
} finally {
  await browser.close();
  server.close();
}
await mkdir('assets/textures', { recursive: true });
await mkdir('.cache/home-build', { recursive: true });
const image = sharp(png).resize(VIEW.width, VIEW.height);
await writeFile('.cache/home-build/view.png', await image.png().toBuffer());
// The picture is upside down for a texture, as all pictures are.
const data = await toKTX2(await image.clone().flip().png().toBuffer(), 'color', { quality: 200 });
await writeFile('assets/textures/home-view-1.ktx2', data);
console.log('assets/textures/home-view-1.ktx2', (data.length / 1024).toFixed(0), 'KB');
