// Draw calls, triangles, texture memory and download size, compared with the iPhone 11 limits.
// node tools/measure.js        all places
// node tools/measure.js 0 2    first of two halves, to run both at the same time
import { webkit } from 'playwright';
import { serve } from './serve.js';

const [part = 0, parts = 1] = process.argv.slice(2).map(Number);
const { server, url } = await serve();
const browser = await webkit.launch();
const page = await browser.newPage({ viewport: { width: 896, height: 414 }, deviceScaleFactor: 2 });
let bytes = 0;
page.on('response', (r) => { bytes += Number(r.headers()['content-length'] ?? 0); });
await page.goto(`${url}?test=1`);
await page.waitForFunction(() => window.__game?.view, null, { timeout: 45000 });
const result = await page.evaluate(([part, parts]) => {
  const { state, view } = window.__game;
  const c = state.cars[0];
  const worst = { calls: 0, visible: 0, withShadows: 0 };
  for (const [x, z] of [[40, -5], [0, 0], [-60, -5], [-120, 0], [5, 60], [5, -60], [120, 0], [115, 90], [60, -115], [-60, 125], [235, -235], [40, 60], [50, -50], [-80, -70], [-60, 50], [-235, -100], [120, 180], [-120, -180], [180, 120], [-180, 235]].filter((_, i) => i % parts === part)) {
    for (let a = 0; a < 16; a++) {
      // The second round is on foot, next to the car.
      const player = state.players[0];
      player.driving = a < 8;
      Object.assign(player, { x: x + 1.8, z: z + 1.8, heading: (a * Math.PI) / 4, view: (a * Math.PI) / 4 });
      Object.assign(player.prev, { x: player.x, z: player.z, heading: player.heading, view: player.view });
      Object.assign(c, { x, z, heading: (a * Math.PI) / 4, vx: 0, vz: 0 });
      Object.assign(c.prev, { x, z, heading: c.heading });
      view.renderer.shadowMap.autoUpdate = true;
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
}, [part, parts]);
console.log(`draw calls        ${result.calls} (limit 200) at ${result.at}`);
console.log(`visible triangles ${result.visible} (limit 500000), at ${result.spot}; with the shadow pass ${result.withShadows}`);
console.log(`texture memory    ${result.textureMB} MB (limit 200)`);
console.log(`model memory      ${result.modelMB} MB at the last place`);
console.log(`download          ${(bytes / 1e6).toFixed(1)} MB (limit 25)`);
await browser.close();
server.close();
