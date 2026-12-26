// Draw calls, triangles, texture memory and download size, compared with the iPhone 11 limits.
import { webkit } from 'playwright';
import { serve } from './serve.js';

const { server, url } = await serve();
const browser = await webkit.launch();
const page = await browser.newPage({ viewport: { width: 896, height: 414 }, deviceScaleFactor: 2 });
let bytes = 0;
page.on('response', (r) => { bytes += Number(r.headers()['content-length'] ?? 0); });
await page.goto(`${url}?test=1`);
await page.waitForFunction(() => window.__game?.view, null, { timeout: 45000 });
const result = await page.evaluate(() => {
  const { state, view } = window.__game;
  const c = state.cars[0];
  const worst = { calls: 0, visible: 0, withShadows: 0 };
  for (const [x, z] of [[40, -3], [15, -3], [0, 0], [-25, -3], [-56, 0], [3, 40], [3, -40], [-56, 50], [-53, -50]]) {
    for (let a = 0; a < 8; a++) {
      Object.assign(c, { x, z, heading: (a * Math.PI) / 4, vx: 0, vz: 0 });
      Object.assign(c.prev, { x, z, heading: c.heading });
      view.renderer.shadowMap.autoUpdate = true;
      view.draw(state, 1, 10);
      const all = view.stats();
      view.renderer.shadowMap.autoUpdate = false;
      view.draw(state, 1, 10);
      worst.calls = Math.max(worst.calls, all.drawCalls);
      worst.withShadows = Math.max(worst.withShadows, all.triangles);
      worst.visible = Math.max(worst.visible, view.stats().triangles);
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
  return { ...worst, textureMB: Math.round(memory / 1e6) };
});
console.log(`draw calls        ${result.calls} (limit 200)`);
console.log(`visible triangles ${result.visible} (limit 500000), with the shadow pass ${result.withShadows}`);
console.log(`texture memory    ${result.textureMB} MB (limit 200)`);
console.log(`download          ${(bytes / 1e6).toFixed(1)} MB (limit 25)`);
await browser.close();
server.close();
