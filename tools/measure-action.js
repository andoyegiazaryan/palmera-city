// The heaviest picture of a chase with 5 stars: 4 police cars, 3 police drones, the gun in his hand, shots in the
// air, paint on the road and smoke. Traffic and people as few as during a chase. Compare with measure.js.
// node tools/measure-action.js        about a minute
// node tools/measure-action.js calm   the same places and cars without the chase, to see what it adds
// node tools/measure-action.js high   with the High level, also with calm
// node tools/measure-action.js tuned  his own car with a look, wheels, wing, the best engine and the best tires
import { serve } from './serve.js';
import { launch } from './browser.js';

const calm = process.argv.includes('calm');
const tuned = process.argv.includes('tuned');
const level = process.argv.includes('high') ? 'high' : 'standard';
const { server, url } = await serve();
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 896, height: 414 }, deviceScaleFactor: 2 });
await page.goto(`${url}?test=1&quality=${level}&traffic=0&people=0&drones=0&police=0`);
await page.waitForFunction(() => window.__game?.view, null, { timeout: 45000 });
const result = await page.evaluate(async ([calm, tuned]) => {
  const { state, view, city, quality } = window.__game;
  const src = document.querySelector('script[src$="main.js"]').getAttribute('src');
  const { config } = await import(new URL(src.replace('main.js', 'config.js'), document.baseURI).href);
  const { chase } = config.quality[quality.level];
  const c = state.cars[0];
  const copy = (more) => Object.assign(structuredClone(c), { own: false, tune: null }, more);
  // Other cars of the largest types, as many as there is traffic during a chase.
  const others = ['limo', 'pickup', 'van', 'limo', 'pickup', 'van'].slice(0, chase.traffic).map((type, i) => copy({ type, paint: i + 1, role: 'parked' }));
  const police = calm ? [] : [0, 1, 2, 3].map((i) => copy({ type: 'police', paint: i === 3 ? 3 : 4, role: i === 3 ? 'wreck' : 'police', broken: i === 3 ? 'gun' : null }));
  state.cars.push(...others, ...police);
  if (tuned) Object.assign(state.tuning.on, { paint: 1, stripes: 2, tint: 2, wheels: 1, wing: 2, engine: 3, tires: 3 });
  const wait = () => new Promise((done) => { setTimeout(done, 30); });
  view.draw(state, 1, 10);
  while (Object.keys(view.fleet.ready).length < 5 || !view.drones.ready || Object.keys(view.gun.weapons).length < 3) { await wait(); view.draw(state, 1, 10); }
  // His wheels and wing load when they are first on a car: wait for them.
  const worn = () => { let found = 0; view.scene.traverse((o) => { if (o.material?.name === 'carParts' && o.visible) found++; }); return found; };
  while (tuned && worn() < 2) { await new Promise((done) => { setTimeout(done, 30); }); view.draw(state, 1, 10); }
  const looks = ['a', 'b', 'c', 'd', 'man', 'boy', 'a', 'b', 'c', 'd'].slice(0, chase.people);
  while (Object.keys(view.crowd.ready).length < new Set(looks).size) await wait();
  state.people = looks.map((look) => ({ ...structuredClone(state.players[0]), on: true, look, driving: false, y: 0.14 }));
  if (!calm) {
    state.chaos.stars = 5;
    state.players[0].weapon = 'thumper';
  }
  const crowd = [[7, 6], [10, -7], [13, 7], [18, -8], [26, 8], [40, -8], [15, 9], [22, 7], [30, -9], [36, 9]];
  const line = [[9, -3.6], [16, 3.6], [32, 3.6], [44, -3.6], [58, 3.6], [72, -3.6]];
  const hunt = [[11, 3.6], [22, -3.6], [34, -3.6], [48, 0]];
  const empty = () => ({ calls: 0, visible: 0, withShadows: 0 });
  const worst = { car: empty(), foot: empty() };
  // Every crossing, the diagonal streets and the landmarks: the heaviest places of measure.js are among them.
  const places = [[40, -5], [115, 90], [-80, -70]];
  for (let x = -city.size; x <= city.size; x += 120) for (let z = -city.size; z <= city.size; z += 120) places.push([x, z]);
  for (const { diagonal: d } of city.pieces) if (d) places.push([d.x - d.dz * 5.4, d.z + d.dx * 5.4]);
  for (const l of city.landmarks) places.push([l.x - 40, l.z + 6], [l.x + 30, l.z + 32]);
  for (const [x, z] of places.filter(([x, z]) => Math.abs(x) <= city.limits.x1 && z <= city.limits.z1)) {
    // 8 directions in the car, then the same 8 on foot with the gun.
    for (let n = 0; n < 16; n++) {
      const a = n % 8;
      const player = state.players[0];
      const h = (a * Math.PI) / 4;
      player.driving = n < 8;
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
      const place = () => `${x}, ${z}, ${a * 45} degrees`;
      const w = worst[player.driving ? 'car' : 'foot'];
      if (all.drawCalls > w.calls) { w.calls = all.drawCalls; w.at = place(); }
      w.withShadows = Math.max(w.withShadows, all.triangles);
      const seen = view.stats().triangles;
      if (seen > w.visible) { w.visible = seen; w.spot = place(); }
    }
  }
  // Textures of everything that is loaded at the last place, counted as in measure.js.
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
}, [calm, tuned]);
console.log(`${calm ? 'without the chase' : 'chase with 5 stars'}, ${level === 'high' ? 'High (the limits are for Standard)' : 'Standard'}`);
for (const [name, w] of [['in the car', result.car], ['on foot', result.foot]]) {
  console.log(`${name.padEnd(10)}  draw calls ${w.calls} (limit 200) at ${w.at}`);
  console.log(`            visible triangles ${w.visible} (limit 500000), at ${w.spot}; with the shadow pass ${w.withShadows}`);
}
console.log(`texture memory ${result.textureMB} MB (limit 200)`);
await browser.close();
server.close();
