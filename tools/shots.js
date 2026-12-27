// Takes review pictures: node tools/shots.js [name...]. Saved in screenshots/.
// node tools/shots.js blocks [design...]: every block design from above and from the street, on one sheet each.
import { mkdirSync } from 'node:fs';
import { webkit } from 'playwright';
import { TYPES } from '../src/data/cars.js';
import { serve } from './serve.js';

const VIEWS = {
  drive: { car: [34, -5.4, -Math.PI / 2] },
  north: { car: [5.4, 30, Math.PI] },
  tower: { car: [-114.6, -100, Math.PI] },
  downtown: { car: [-114.6, -215, Math.PI] },
  park: { car: [5.4, -25, Math.PI / 2], from: [-6, 3, 8], to: [50, 7, -45], fov: 62 },
  glass: { car: [-105, -120, -Math.PI / 2], from: [-128, 3, -112], to: [-60, 14, -190], fov: 62 },
  high: { car: [20, -5.4, -Math.PI / 2], from: [44, 34, 48], to: [-6, 2, -8], fov: 48 },
  city: { car: [20, -5.4, -Math.PI / 2], from: [150, 130, 150], to: [-10, 0, -10], fov: 50 },
  above: { car: [20, -5.4, -Math.PI / 2], from: [560, 330, 560], to: [0, 0, 0], fov: 55 },
  beachside: { car: [-474.6, -180, Math.PI] },
  beachroad: { car: [-354.6, 100, Math.PI] },
  villas: { car: [365.4, -300, Math.PI] },
  villastreet: { car: [300, -365.4, Math.PI / 2] },
  oldtown: { car: [-354.6, 420, Math.PI] },
  market: { car: [-180, 354.6, -Math.PI / 2] },
  port: { car: [365.4, 420, Math.PI] },
  portstreet: { car: [180, 354.6, Math.PI / 2] },
  edge: { car: [474.6, 40, Math.PI] },
  ring: { car: [120, -572, Math.PI / 2] },
  ringcurve: { car: [-210, -606, Math.PI / 2] },
  ringdoor: { car: [5.4, -540, Math.PI] },
  ringeast: { car: [585, -60, 0] },
  coast: { car: [-529.6, 60, 0] },
  coastnorth: { car: [-540.4, -60, Math.PI] },
  harbor: { car: [60, 540.4, Math.PI / 2] },
  harborport: { car: [250, 540.4, Math.PI / 2] },
  harborcorner: { car: [-440, 540.4, -Math.PI / 2] },
  rail: { car: [-60, -575, Math.PI / 2], from: [-62, 1.4, -592], to: [-52, 0.3, -599], fov: 50 },
  beachnorth: { car: [-540, -440, Math.PI], from: [-530, 9, -440], to: [-560, 0, -488], fov: 62 },
  beachsouth: { car: [-540, 440, 0], from: [-530, 9, 440], to: [-560, 0, 488], fov: 62 },
  quayend: { car: [470, 540, Math.PI / 2], from: [488, 7, 532], to: [522, 0, 552], fov: 62 },
  gate: { car: [5.4, -500, Math.PI], from: [-20, 9, -470], to: [6, 0, -510], fov: 62 },
  gatenorth: { car: [5.4, -560, 0], from: [24, 6, -590], to: [0, 0, -560], fov: 62 },
  cityfromring: { car: [585, 230, Math.PI] },
  avenue: { car: [131.2, -341.2, 0.785] },
  avenuemiddle: { car: [176.2, -303.8, 0.785] },
  avenueend: { car: [450, -22.4, 0.785] },
  sixways: { car: [214, -258.4, 0.785], from: [205, 34, -190], to: [246, 0, -246], fov: 60 },
  avenueabove: { car: [214, -258.4, 0.785], from: [120, 120, -160], to: [270, 0, -230], fov: 60 },
  tip: { car: [214, -258.4, 0.785], from: [222, 3, -262], to: [262, 0.4, -248], fov: 60 },
  harborroad: { car: [465, 142, -0.785] },
  harborroadabove: { car: [330, 262, -0.785], from: [200, 90, 200], to: [310, 0, 320], fov: 60 },
  towerfar: { car: [5.4, 300, Math.PI] },
  towernear: { car: [30, 5.4, -Math.PI / 2], from: [-20, 2.2, 14], to: [-60, 34, -68], fov: 75 },
  towerdoor: { car: [-40, -5.4, -Math.PI / 2], from: [-36, 2, -14], to: [-62, 7, -60], fov: 62 },
  towertop: { car: [30, 5.4, -Math.PI / 2], from: [60, 190, 60], to: [-60, 165, -68], fov: 50 },
  stadiumabove: { car: [5.4, -420, Math.PI], from: [20, 75, -340], to: [-120, 0, -424], fov: 60 },
  stadiumgate: { car: [-6, -420, -Math.PI / 2] },
  stadiumin: { car: [-90, -412, -Math.PI / 2] },
  stadiumside: { car: [-60, -365.4, -Math.PI / 2], from: [-40, 3, -362], to: [-110, 8, -385], fov: 65 },
  bridge: { car: [150, 540.4, -Math.PI / 2] },
  bridgetop: { car: [20, 540.4, -Math.PI / 2] },
  bridgeside: { car: [90, 540.4, -Math.PI / 2], from: [62, 6, 497], to: [-6, 9, 540], fov: 70 },
  bridgeabove: { car: [90, 540.4, -Math.PI / 2], from: [150, 60, 640], to: [0, 6, 530], fov: 60 },
  pierstart: { car: [-548, -240, -Math.PI / 2] },
  pierabove: { car: [-600, -240, -Math.PI / 2], from: [-530, 45, -150], to: [-620, 0, -240], fov: 60 },
  piersand: { car: [-575, -205, -2.6], from: [-572, 1.8, -212], to: [-610, 0, -245], fov: 65 },
  pierend: { car: [-650, -240, Math.PI / 2] },
  lane: { car: [500, -497, 2.4] },
  laneup: { car: [530, -540, 2.4], from: [462, 26, -462], to: [545, 2, -545], fov: 60 },
  lanedown: { car: [553, -553, -0.78] },
  hilltop: { car: [-196, -596, 1.0] },
  hillside: { car: [-150, -568, 1.4], from: [-150, 13, -528], to: [-215, 6, -612], fov: 62 },
  hillcity: { car: [174.6, -440, Math.PI] },
  lanetop: { car: [540, -560, 2], from: [556, 13, -568], to: [540, 3, -540], fov: 62 },
  wheels: { car: [5.4, -551, Math.PI], from: [11, 2.3, -551], to: [5.4, 1.8, -551], fov: 50 },
  wheelstruck: { type: 'truck', car: [502, -499.5, 2.3], from: [496, 1.8, -506], to: [502, 1, -500], fov: 55 },
  walkhill: { car: [-240, -596, 1.4], from: [-262, 13.6, -604], to: [-238, 9.4, -596], fov: 50 },
  climb: { car: [5.4, -528, Math.PI] },
  ringabove: { car: [0, -540, 0], from: [-60, 70, -470], to: [-130, 0, -600], fov: 60 },
  coastabove: { car: [-480, 200, 0], from: [-455, 60, 330], to: [-545, 0, 240], fov: 60 },
  harborabove: { car: [-400, 535, 0], from: [-400, 70, 470], to: [-520, 0, 540], fov: 60 },
  portabove: { car: [400, 535, 0], from: [380, 70, 470], to: [500, 0, 540], fov: 60 },
  outskirts: { car: [0, -540, 0], from: [-700, 420, 800], to: [0, 0, 0], fov: 60 },
  sand: { car: [-492, -30, -Math.PI / 2] },
  water: { car: [-527, -40, -2.2], from: [-520, 1.6, -31], to: [-529, -0.4, -43], fov: 58 },
  shoreline: { car: [-512, 0, Math.PI], from: [-508, 2.2, 12], to: [-517, 0.6, -20], fov: 62 },
  pier: { car: [-508, -468, Math.PI], from: [-506, 2.4, -454], to: [-520, 0, -486], fov: 62 },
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
    const y = window.__game.city.height(shot.car[0], shot.car[1]);
    Object.assign(c, { x: shot.car[0], z: shot.car[1], heading: shot.car[2], vx: 0, vz: 0, y });
    Object.assign(c.prev, { x: c.x, z: c.z, heading: c.heading, y });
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
