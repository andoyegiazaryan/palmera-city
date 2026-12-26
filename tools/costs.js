// What is drawn at one place, by material: node tools/costs.js x z degrees
import { webkit } from 'playwright';
import { serve } from './serve.js';

const [x = 0, z = 0, degrees = 0] = process.argv.slice(2).map(Number);
const { server, url } = await serve();
const browser = await webkit.launch();
const page = await browser.newPage({ viewport: { width: 896, height: 414 }, deviceScaleFactor: 2 });
await page.goto(`${url}?test=1&quality=standard&traffic=0&people=0`);
await page.waitForFunction(() => window.__game?.view, null, { timeout: 45000 });
console.log(await page.evaluate(([x, z, heading]) => {
  const { state, view } = window.__game;
  Object.assign(state.cars[0], { x, z, heading });
  Object.assign(state.cars[0].prev, { x, z, heading });
  view.draw(state, 1, 10);
  const rows = new Map();
  const count = (pass) => function () {
    const { geometry } = this;
    const own = this.material.name || this.material.type;
    const row = rows.get(own) ?? { calls: 0, triangles: 0, shadowCalls: 0, shadowTriangles: 0 };
    const t = (geometry.index?.count ?? geometry.attributes.position.count) / 3 * (this.isInstancedMesh ? this.count : 1);
    if (pass) { row.shadowCalls++; row.shadowTriangles += t; } else { row.calls++; row.triangles += t; }
    rows.set(own, row);
  };
  view.scene.traverse((o) => { if (o.isMesh) { o.onBeforeRender = count(0); o.onBeforeShadow = count(1); } });
  view.draw(state, 1, 10);
  return [...rows].sort((a, b) => b[1].triangles - a[1].triangles)
    .map(([name, r]) => `${name.replace('modular_urban_apartments_', '').padEnd(32)} ${String(r.calls).padStart(3)} calls ${String(Math.round(r.triangles)).padStart(7)} tris | shadow ${String(r.shadowCalls).padStart(3)} ${String(Math.round(r.shadowTriangles)).padStart(7)}`).join('\n');
}, [x, z, (degrees * Math.PI) / 180]));
await browser.close();
server.close();
