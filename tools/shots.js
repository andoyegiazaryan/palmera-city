// Takes review pictures: node tools/shots.js [name...]. Saved in screenshots/.
// node tools/shots.js blocks [design...]: every block design from above and from the street, on one sheet each.
import { mkdirSync } from 'node:fs';
import { webkit } from 'playwright';
import { TYPES } from '../src/data/cars.js';
import { serve } from './serve.js';

const VIEWS = {
  drive: { car: [34, -5.4, -Math.PI / 2] },
  north: { car: [5.4, 30, Math.PI] },
  coast: { car: [-24, -5.4, -Math.PI / 2] },
  park: { car: [-5.4, 20, Math.PI], from: [-12, 1.9, 12], to: [-26, 3, 26], fov: 55 },
  high: { car: [20, -5.4, -Math.PI / 2], from: [44, 34, 48], to: [-6, 2, -8], fov: 48 },
  city: { car: [20, -5.4, -Math.PI / 2], from: [150, 130, 150], to: [-10, 0, -10], fov: 50 },
  market: { car: [-46, -20.5, -Math.PI / 2] },
  parking: { car: [-64, -44, Math.PI] },
  homes: { car: [47, 100, Math.PI], from: [51, 3, 77], to: [36, 1, 50], fov: 62 },
  yard: { car: [36, -40, -2.6] },
  downtown: { car: [5.4, -60, Math.PI] },
  ring: { car: [234.6, 40, Math.PI] },
  meadow: { car: [-20, 58, -Math.PI / 2] },
  street: { car: [5.4, 200, Math.PI] },
  alley: { car: [-86, 150, Math.PI / 2], from: [-85, 1.9, 151], to: [-81, 2.6, 170], fov: 65 },
  chapel: { car: [-166, 104, Math.PI], from: [-168, 1.9, 104], to: [-176, 8, 70], fov: 65 },
  stalls: { car: [-156, 206.5, -Math.PI / 2] },
  fountain: { car: [84, 206, -2.4], from: [84, 2.2, 208], to: [66, 3, 186], fov: 62 },
  offices: { car: [61, -150, Math.PI], from: [66, 2, -152], to: [48, 9, -180], fov: 68 },
  yard2: { car: [170, -178, Math.PI / 2] },
  lanes: { car: [184, -86, -Math.PI / 2] },
  villa: { car: [203, 70, Math.PI], from: [196, 2, 72], to: [208, 3, 40], fov: 62 },
  gardens: { car: [160, 180, Math.PI / 2], from: [150, 2.4, 180], to: [180, 3, 172], fov: 62 },
  beach: { car: [-234.6, -180, Math.PI], from: [-238, 2.4, -168], to: [-215, 9, -205], fov: 66 },
  cafe: { car: [-222, -52, Math.PI], from: [-219, 1.9, -78], to: [-203, 2.4, -92], fov: 62 },
  sand: { car: [-252, -30, -Math.PI / 2] },
  water: { car: [-287, -40, -2.2], from: [-280, 1.6, -31], to: [-289, -0.4, -43], fov: 58 },
  shoreline: { car: [-272, 0, Math.PI], from: [-268, 2.2, 12], to: [-277, 0.6, -20], fov: 62 },
  pier: { car: [-268, -228, Math.PI], from: [-266, 2.4, -214], to: [-280, 0, -246], fov: 62 },
  above: { car: [20, -5.4, -Math.PI / 2], from: [330, 210, 330], to: [0, 0, 0], fov: 50 },
  car: { car: [14, -5.4, -Math.PI / 2], from: [9.2, 1.15, -1.4], to: [14, 0.62, -5.4], fov: 40 },
  ...Object.fromEntries(TYPES.flatMap((type) => [
    [`type-${type}`, { type, car: [14, -5.4, -Math.PI / 2], from: [8.6, 1.7, -0.4], to: [14, 0.8, -5.4], fov: 46 }],
    [`back-${type}`, { type, car: [14, -5.4, -Math.PI / 2] }],
  ])),
  rear: { car: [14, -5.4, -Math.PI / 2], from: [18.6, 1.5, -8.1], to: [13.8, 0.6, -5.2], fov: 40 },
};
const out = new URL('../screenshots/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const { server, url } = await serve();
const browser = await webkit.launch();
const page = await browser.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2 });
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(m.type(), m.text().slice(0, 600)); });
page.on('pageerror', (e) => console.log('pageerror', e.stack?.slice(0, 600)));
await page.goto(`${url}?test=1&lang=en&traffic=0&people=0`);
await page.waitForFunction(() => window.__game?.view || !document.getElementById('load-error').hidden, null, { timeout: 45000 });
console.log(await page.evaluate(() => window.__game.view ? 'loaded' : 'LOAD FAILED'));
let names = process.argv.slice(2);
if (names[0] === 'blocks') {
  const { city } = await import('../src/data/city.js');
  const wanted = names.slice(1);
  names = [];
  for (const key of Object.keys(VIEWS)) delete VIEWS[key];
  const seen = new Set();
  for (const p of city.pieces) {
    const design = p.id.replace(/-\d+$/, '');
    if (p.ground.x1 - p.ground.x0 < 119 || p.ground.z1 - p.ground.z0 < 119 || seen.has(design) || (wanted.length && !wanted.includes(design))) continue;
    seen.add(design);
    const { x, z } = p;
    VIEWS[`block-${design}-1`] = { car: [x + 54.6, z + 20, Math.PI], from: [x + 62, 62, z + 78], to: [x, -4, z + 4], fov: 60 };
    VIEWS[`block-${design}-2`] = { car: [x + 30, z + 54.6, -Math.PI / 2], from: [x + 49, 3.2, z + 57], to: [x - 6, 5.5, z + 22], fov: 62 };
  }
}
for (const [name, v] of Object.entries(VIEWS)) {
  if (names.length && !names.includes(name)) continue;
  const stats = await page.evaluate(async (shot) => {
    const { state, view, go } = window.__game;
    const c = state.cars[0];
    c.type = shot.type ?? 'sports';
    c.paint = shot.type ? ['sports', 'sedan', 'limo', 'classic', 'hatch', 'wagon', 'suv', 'pickup', 'van', 'truck'].indexOf(shot.type) % 8 : 0;
    if (shot.type === 'truck') c.paint = 1;
    view.draw(state, 1, 10);
    while (!view.fleet.ready[c.type]) { await new Promise((done) => { setTimeout(done, 30); }); view.draw(state, 1, 10); }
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
