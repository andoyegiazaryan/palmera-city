// The heaviest picture of a chase with 5 stars: 4 police cars, 3 police drones, the gun in his hand, shots in the
// air, paint on the road and smoke. Traffic and people as few as during a chase. Compare with measure.js.
// node tools/measure-action.js        about a minute
// node tools/measure-action.js calm   the same places and cars without the chase, to see what it adds
import { webkit } from 'playwright';
import { serve } from './serve.js';

const calm = process.argv.includes('calm');
const { server, url } = await serve();
const browser = await webkit.launch();
const page = await browser.newPage({ viewport: { width: 896, height: 414 }, deviceScaleFactor: 2 });
await page.goto(`${url}?test=1&quality=standard&traffic=0&people=0&drones=0&police=0`);
await page.waitForFunction(() => window.__game?.view, null, { timeout: 45000 });
const result = await page.evaluate(async (calm) => {
  const { state, view, city, quality } = window.__game;
  const src = document.querySelector('script[src$="main.js"]').getAttribute('src');
  const { config } = await import(new URL(src.replace('main.js', 'config.js'), document.baseURI).href);
  const { chase } = config.quality[quality.level];
  const c = state.cars[0];
  const copy = (more) => Object.assign(structuredClone(c), more);
  // Other cars of the largest types, as many as there is traffic during a chase.
  const others = ['limo', 'pickup', 'van'].slice(0, chase.traffic).map((type, i) => copy({ type, paint: i + 1, role: 'parked' }));
  const police = calm ? [] : [0, 1, 2, 3].map((i) => copy({ type: 'police', paint: i === 3 ? 3 : 4, role: i === 3 ? 'wreck' : 'police', broken: i === 3 ? 'gun' : null }));
  state.cars.push(...others, ...police);
  const wait = () => new Promise((done) => { setTimeout(done, 30); });
  view.draw(state, 1, 10);
  while (Object.keys(view.fleet.ready).length < 5 || !view.drones.ready || Object.keys(view.gun.weapons).length < 3) { await wait(); view.draw(state, 1, 10); }
  while (Object.keys(view.crowd.ready).length < chase.people) await wait();
  state.people = ['a', 'b', 'c', 'd', 'man', 'boy'].slice(0, chase.people).map((look) => ({ ...structuredClone(state.players[0]), on: true, look, driving: false, y: 0.14 }));
  if (!calm) {
    state.chaos.stars = 5;
    state.players[0].weapon = 'thumper';
  }
  const crowd = [[7, 6], [10, -7], [13, 7], [18, -8], [26, 8], [40, -8]];
  const line = [[9, -3.6], [16, 3.6], [32, 3.6]];
  const hunt = [[11, 3.6], [22, -3.6], [34, -3.6], [48, 0]];
  const worst = { calls: 0, visible: 0, withShadows: 0 };
  // Every crossing, the diagonal streets and the landmarks: the heaviest places of measure.js are among them.
  const places = [[40, -5], [115, 90], [-80, -70]];
  for (let x = -city.size; x <= city.size; x += 120) for (let z = -city.size; z <= city.size; z += 120) places.push([x, z]);
  for (const { diagonal: d } of city.pieces) if (d) places.push([d.x - d.dz * 5.4, d.z + d.dx * 5.4]);
  for (const l of city.landmarks) places.push([l.x - 40, l.z + 6], [l.x + 30, l.z + 32]);
  for (const [x, z] of places.filter(([x, z]) => Math.abs(x) <= city.limits.x1 && z <= city.limits.z1)) {
    for (let a = 0; a < 8; a++) {
      // Driving in half of the directions, on foot with the gun in the others.
      const player = state.players[0];
      const h = (a * Math.PI) / 4;
      player.driving = a % 2 === 0;
      Object.assign(player, { x: x + 1.8, z: z + 1.8, heading: h, view: h });
      Object.assign(player.prev, { x: player.x, z: player.z, heading: h, view: h });
      const at = (ahead, side) => ({ x: x + Math.sin(h) * ahead + Math.cos(h) * side, z: z + Math.cos(h) * ahead - Math.sin(h) * side });
      const put = (car, spot, heading = h) => {
        Object.assign(car, spot, { y: city.height(spot.x, spot.z), heading, vx: 0, vz: 0 });
        Object.assign(car.prev, { x: car.x, y: car.y, z: car.z, heading });
      };
      put(c, { x, z });
      others.forEach((o, i) => put(o, at(...line[i])));
      police.forEach((o, i) => put(o, at(...hunt[i]), h + 0.5));
      state.people.forEach((p, i) => {
        Object.assign(p, at(...crowd[i]), { heading: h, vx: 1, vz: 0 });
        Object.assign(p.prev, { x: p.x, y: p.y, z: p.z, heading: h });
      });
      if (!calm) {
        const ground = city.height(x, z);
        state.police.drones.forEach((d, i) => {
          Object.assign(d, at(14 + i * 4, i * 3 - 3), { on: true, down: 0, y: ground + 5 });
          Object.assign(d.prev, { x: d.x, y: d.y, z: d.z, heading: d.heading });
        });
        const { combat } = state;
        for (let i = 0; i < 8; i++) {
          const shot = combat.shots[i];
          Object.assign(shot, at(4 + i, i % 2 ? 0.5 : -0.5), { on: true, weapon: 'thumper', y: ground + 1.5, vx: Math.sin(h) * 30, vy: 0, vz: Math.cos(h) * 30, life: 1 });
          Object.assign(shot.prev, { x: shot.x, y: shot.y, z: shot.z });
        }
        for (let i = 0; i < combat.splats.length; i++) Object.assign(combat.splats[i], at(5 + (i % 20), (i % 7) - 3), { on: 'ground', owner: null, weapon: 'thumper', y: ground + 0.02, nx: 0, ny: 1, nz: 0 });
        combat.painted += combat.splats.length;
      }
      view.renderer.shadowMap.autoUpdate = true;
      view.applyQuality();                   // all plants and lamps are chosen again, not only some of them
      view.draw(state, 1, 0.1);
      const all = view.stats();
      view.renderer.shadowMap.autoUpdate = false;
      view.draw(state, 1, 0.1);
      const place = () => `${x}, ${z}, ${a * 45} degrees${a % 2 ? ' on foot' : ''}`;
      if (all.drawCalls > worst.calls) { worst.calls = all.drawCalls; worst.at = place(); }
      worst.withShadows = Math.max(worst.withShadows, all.triangles);
      const seen = view.stats().triangles;
      if (seen > worst.visible) { worst.visible = seen; worst.spot = place(); }
    }
  }
  return worst;
}, calm);
console.log(calm ? 'without the chase' : 'chase with 5 stars');
console.log(`draw calls        ${result.calls} (limit 200) at ${result.at}`);
console.log(`visible triangles ${result.visible} (limit 500000), at ${result.spot}; with the shadow pass ${result.withShadows}`);
await browser.close();
server.close();
