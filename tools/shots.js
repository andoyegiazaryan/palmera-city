// Takes review pictures: node tools/shots.js [name...]. Saved in screenshots/.
import { mkdirSync } from 'node:fs';
import { webkit } from 'playwright';
import { serve } from './serve.js';

const VIEWS = {
  drive: { car: [34, -2.9, -Math.PI / 2] },
  north: { car: [2.9, 30, Math.PI] },
  coast: { car: [-24, -2.9, -Math.PI / 2] },
  park: { car: [-2.9, 16, Math.PI], from: [-8.5, 1.9, 9], to: [-26, 3, 26], fov: 55 },
  high: { car: [20, -2.9, -Math.PI / 2], from: [44, 34, 48], to: [-6, 2, -8], fov: 48 },
  city: { car: [20, -2.9, -Math.PI / 2], from: [150, 130, 150], to: [-10, 0, -10], fov: 50 },
  market: { car: [-46, -13.5, -Math.PI / 2] },
  parking: { car: [-64, -44, Math.PI] },
  homes: { car: [46, 100, Math.PI], from: [52, 3, 77], to: [36, 1, 50], fov: 62 },
  yard: { car: [36, -40, -2.6] },
  downtown: { car: [2.9, -60, Math.PI] },
  ring: { car: [117, 40, Math.PI] },
  meadow: { car: [-20, 58, -Math.PI / 2] },
  car: { car: [14, -2.9, -Math.PI / 2], from: [9.2, 1.15, 1.1], to: [14, 0.62, -2.9], fov: 40 },
  rear: { car: [14, -2.9, -Math.PI / 2], from: [18.6, 1.5, -5.6], to: [13.8, 0.6, -2.7], fov: 40 },
};
const out = new URL('../screenshots/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const { server, url } = await serve();
const browser = await webkit.launch();
const page = await browser.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2 });
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(m.type(), m.text().slice(0, 600)); });
page.on('pageerror', (e) => console.log('pageerror', e.stack?.slice(0, 600)));
await page.goto(`${url}?test=1&lang=en`);
await page.waitForFunction(() => window.__game?.view || !document.getElementById('load-error').hidden, null, { timeout: 45000 });
console.log(await page.evaluate(() => window.__game.view ? 'loaded' : 'LOAD FAILED'));
const names = process.argv.slice(2);
for (const [name, v] of Object.entries(VIEWS)) {
  if (names.length && !names.includes(name)) continue;
  const stats = await page.evaluate((shot) => {
    const { state, view, go } = window.__game;
    const c = state.cars[0];
    Object.assign(c, { x: shot.car[0], z: shot.car[1], heading: shot.car[2], vx: 0, vz: 0, y: 0 });
    Object.assign(c.prev, { x: c.x, z: c.z, heading: c.heading, y: 0 });
    if (document.body.dataset.screen === 'playing') go('paused');
    document.body.dataset.screen = shot.from ? 'photo' : 'playing';
    view.free.on = Boolean(shot.from);
    if (shot.from) { view.free.position.set(...shot.from); view.free.target.set(...shot.to); view.free.fov = shot.fov; }
    for (let i = 0; i < 3; i++) view.draw(state, 1, 10);
    return view.stats();
  }, v);
  await page.screenshot({ path: `${out}${name}.png` });
  console.log(name, JSON.stringify(stats));
}
if (names.includes('count')) {
  console.log(await page.evaluate(() => {
    const rows = [];
    window.__game.view.scene.traverse((o) => {
      if (!o.isMesh) return;
      const t = (o.geometry.index.count / 3) * (o.count ?? 1);
      if (t > 4000) rows.push([Math.round(t), o.material.name || o.material.color.getHexString(), o.castShadow ? 'shadow' : ''].join(' '));
    });
    return rows.sort((a, b) => parseInt(b) - parseInt(a)).join('\n');
  }));
}
await browser.close();
server.close();
