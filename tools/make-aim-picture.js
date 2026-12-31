// The picture behind the aim mark in the pause menu: a drone of the game in front of the sky and the trees, drawn by
// the game itself: node tools/make-aim-picture.js
import sharp from 'sharp';
import { serve } from './serve.js';
import { launch } from './browser.js';

const DRONE = [30, 3.6, -10];
const CAMERA = [30, 1.8, -5];
const { server, url } = await serve();
const browser = await launch();
// Wider than high, or the game would turn its picture. The middle square is kept.
const page = await browser.newPage({ viewport: { width: 700, height: 600 }, deviceScaleFactor: 2 });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto(`${url}?test=1&lang=en&quality=high&traffic=0&people=0&police=0&thieves=0&drones=1`);
await page.click('#play');
await page.waitForFunction(() => window.__game?.view?.drones.ready && window.__game.state.drones.length, null, { timeout: 90000 });
await page.evaluate(async ([drone, camera]) => {
  const { state, view, go } = window.__game;
  go('paused');
  document.body.dataset.screen = 'photo';            // no menu and no buttons
  const [x, y, z] = drone;
  const d = state.drones[0];
  Object.assign(d, { on: true, x, y, z, heading: 0.5, vx: 0, vz: 0, down: 0, shake: 0, hits: 0 });
  Object.assign(d.prev, { x, y, z, heading: 0.5 });
  Object.assign(view.free, { on: true, fov: 22 });
  view.free.position.set(...camera);
  view.free.target.set(...drone);
  // Until the blocks that the camera sees are there.
  for (let i = 0; i < 200; i++) {
    view.draw(state, 1, 10);
    if (!view.blocks.busy) break;
    await new Promise((done) => { setTimeout(done, 30); });
  }
  for (let i = 0; i < 3; i++) view.draw(state, 1, 10);
}, [DRONE, CAMERA]);
const shot = await page.screenshot({ clip: { x: 50, y: 0, width: 600, height: 600 } });
await sharp(shot).resize(400, 400).webp({ quality: 72 }).toFile('assets/ui/aim-drone-1.webp');
await browser.close();
server.close();
