// Draw calls, triangles, texture memory and download size, compared with the iPhone 11 limits.
// node tools/measure.js        all places
// node tools/measure.js 0 2    first of two halves, to run both at the same time
// tuned, at the end: his own car with a look, other wheels, the big wing, the best engine and the best tires
import { serve } from './serve.js';
import { launch } from './browser.js';

const tuned = process.argv.includes('tuned');
const [part = 0, parts = 1] = process.argv.slice(2).filter((a) => a !== 'tuned').map(Number);
const { server, url } = await serve();
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 896, height: 414 }, deviceScaleFactor: 2 });
let bytes = 0;
// Each file once: the game fetches its modules ahead, and a phone keeps them. blob: addresses are local copies of
// files that are counted already.
const counted = new Set();
page.on('response', (r) => {
  if (!r.url().startsWith('http') || counted.has(r.url())) return;
  counted.add(r.url());
  bytes += Number(r.headers()['content-length'] ?? 0);
});
await page.goto(`${url}?test=1&quality=standard&traffic=0&people=0`);
await page.waitForFunction(() => window.__game?.view, null, { timeout: 45000 });
const result = await page.evaluate(async ([part, parts, tuned]) => {
  const { state, view, city } = window.__game;
  const c = state.cars[0];
  // Five other cars of the four largest types stand in view, near and far.
  const others = ['limo', 'pickup', 'van', 'limo', 'pickup'].map((type, i) => Object.assign(structuredClone(c), { type, paint: i + 1, role: 'parked', own: false, tune: null }));
  state.cars.push(...others);
  if (tuned) Object.assign(state.tuning.on, { paint: 1, stripes: 2, tint: 2, wheels: 1, wing: 2, engine: 3, tires: 3 });
  view.draw(state, 1, 10);
  while (Object.keys(view.fleet.ready).length < 4) { await new Promise((done) => { setTimeout(done, 30); }); view.draw(state, 1, 10); }
  // His wheels and wing load when they are first on a car: wait for them.
  const worn = () => { let found = 0; view.scene.traverse((o) => { if (o.material?.name === 'carParts' && o.visible) found++; }); return found; };
  while (tuned && worn() < 2) { await new Promise((done) => { setTimeout(done, 30); }); view.draw(state, 1, 10); }
  // Six people, three of them close.
  while (Object.keys(view.crowd.ready).length < 6) { await new Promise((done) => { setTimeout(done, 30); }); }
  state.people = ['a', 'b', 'c', 'd', 'man', 'boy'].map((look) => ({ ...structuredClone(state.players[0]), on: true, look, driving: false, y: 0.14 }));
  const crowd = [[7, 6], [10, -7], [13, 7], [18, -8], [26, 8], [40, -8]];
  const line = [[9, -3.6], [16, 3.6], [21, -3.6], [32, 3.6], [48, 0]];
  const worst = { calls: 0, visible: 0, withShadows: 0 };
  // Every crossing, and the middle of every street.
  const places = [[40, -5], [115, 90], [-80, -70]];
  for (let x = -city.size; x <= city.size; x += 120) {
    for (let z = -city.size; z <= city.size; z += 120) places.push([x, z], [x + 5, z + 60], [x + 60, z - 5]);
  }
  // The diagonal streets, in the middle of the blocks and just before the crossings.
  for (const { diagonal: d } of city.pieces) if (d) for (const s of [-50, 0, 50]) places.push([d.x + d.dx * s - d.dz * 5.4, d.z + d.dz * s + d.dx * 5.4]);
  // The landmarks, also from inside.
  for (const l of city.landmarks) for (const [x, z] of [[0, 0], [-40, 6], [30, 32], [-30, -32], [-90, 0], [80, 0]]) if (l.kind !== 'tower' || z) places.push([l.x + x, l.z + z]);
  // The pizza shop: in front of it, from across the street, and along the street from both sides.
  if (city.pizza) for (const [x, z] of [[0, 0], [0, 8], [-25, 0], [25, 0]]) places.push([city.pizza.stop.x + x, city.pizza.stop.z + z]);
  // Every 100 m of the ring road, in the lane next to the city.
  const { points } = city.ring;
  for (let i = 0; i < points.length; i += 50) places.push([points[i].x + points[i].rx * 5.4, points[i].z + points[i].rz * 5.4]);
  for (const [x, z] of places.filter(([x, z], i) => i % parts === part && Math.abs(x) <= city.limits.x1 && z <= city.limits.z1 && !(x > city.size && Math.abs(z % 120) === 5) && !(z > city.size && x % 120 === 5))) {
    for (let a = 0; a < 16; a++) {
      // The second round is on foot, next to the car.
      const player = state.players[0];
      player.driving = a < 8;
      Object.assign(player, { x: x + 1.8, z: z + 1.8, heading: (a * Math.PI) / 4, view: (a * Math.PI) / 4 });
      Object.assign(player.prev, { x: player.x, z: player.z, heading: player.heading, view: player.view });
      Object.assign(c, { x, z, heading: (a * Math.PI) / 4, vx: 0, vz: 0 });
      Object.assign(c.prev, { x, z, heading: c.heading });
      others.forEach((o, i) => {
        const h = c.heading;
        Object.assign(o, { x: x + Math.sin(h) * line[i][0] + Math.cos(h) * line[i][1], z: z + Math.cos(h) * line[i][0] - Math.sin(h) * line[i][1], heading: h });
        Object.assign(o.prev, { x: o.x, z: o.z, heading: h });
      });
      state.people.forEach((p, i) => {
        const h = c.heading;
        Object.assign(p, { x: x + Math.sin(h) * crowd[i][0] + Math.cos(h) * crowd[i][1], z: z + Math.cos(h) * crowd[i][0] - Math.sin(h) * crowd[i][1], heading: h, vx: 1, vz: 0 });
        Object.assign(p.prev, { x: p.x, y: p.y, z: p.z, heading: h });
      });
      view.renderer.shadowMap.autoUpdate = true;
      view.applyQuality();                   // all plants and lamps are chosen again, not only some of them
      view.draw(state, 1, 10);
      const all = view.stats();
      view.renderer.shadowMap.autoUpdate = false;
      view.draw(state, 1, 10);
      if (all.drawCalls > worst.calls) { worst.calls = all.drawCalls; worst.at = `${x}, ${z}, ${(a % 8) * 45} degrees${a < 8 ? '' : ' on foot'}`; }
      worst.withShadows = Math.max(worst.withShadows, all.triangles);
      const seen = view.stats().triangles;
      if (seen > worst.visible) { worst.visible = seen; worst.spot = `${x}, ${z}, ${(a % 8) * 45} degrees${a < 8 ? '' : ' on foot'}`; }
    }
  }
  const seen = new Set();
  let memory = 0;
  view.scene.traverse((o) => {
    for (const m of [o.material].flat().filter(Boolean)) {
      for (const t of Object.values(m)) {
        if (!t?.isTexture || seen.has(t.source.uuid)) continue;
        seen.add(t.source.uuid);
        const { width, height } = t.image ?? {};
        if (width) memory += width * height * (t.isCompressedTexture ? 1 : 4) * 1.333;
      }
    }
  });
  return { ...worst, textureMB: Math.round(memory / 1e6), modelMB: Math.round(view.blocks.megabytes()) };
}, [part, parts, tuned]);
console.log(`draw calls        ${result.calls} (limit 200) at ${result.at}`);
console.log(`visible triangles ${result.visible} (limit 500000), at ${result.spot}; with the shadow pass ${result.withShadows}`);
console.log(`texture memory    ${result.textureMB} MB (limit 200)`);
console.log(`model memory      ${result.modelMB} MB at the last place`);
console.log(`download          ${(bytes / 1e6).toFixed(1)} MB (limit 25)`);
await browser.close();
server.close();
