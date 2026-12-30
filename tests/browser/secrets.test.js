// The three secrets in the real game: found by getting in and by driving, the text and the three stars, saved after
// closing, the sign at the garage, and the camera on the roof and in the tunnel. Nothing here depends on how fast the
// computer is: the tests wait for the thing itself.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { finger, NOTCH, open, SHOTS, UPRIGHT } from './helpers.js';

const query = (lang = 'en') => `?test=1&lang=${lang}&quality=standard&traffic=0&people=0&drones=0&police=0&thieves=0`;
const LIMIT = { timeout: 300000 };
const KEY = 'palmera-city.progress';

const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 90000 });
const on = (page, name) => page.waitForSelector(`body[data-screen="${name}"]`, { timeout: 45000 });
async function play(page) {
  await page.tap('#play');
  await on(page, 'playing');
}
// A save that is there before the game starts, only at the first load.
const withSave = (value) => `if (!sessionStorage.getItem('set')) { sessionStorage.setItem('set', '1'); localStorage.setItem('${KEY}', '${JSON.stringify(value)}'); }`;
// His car, or him on foot, somewhere, standing still. which: the number of the car he drives.
const put = (page, x, z, heading, { which = 0, walking = false } = {}) => page.evaluate(([x, z, heading, which, walking]) => {
  const { state } = window.__game;
  const p = state.players[0];
  const car = state.cars[which];
  const body = walking ? p : car;
  if (walking) Object.assign(p, { driving: false, leaving: false, view: heading, look: 0 });
  else { Object.assign(p, { driving: true, car: which, look: 0 }); car.role = 'player'; car.rescues++; }
  Object.assign(body, { x, y: 0.14, z, heading, vx: 0, vz: 0, vy: 0, air: false });
  Object.assign(body.prev, { x, y: 0.14, z, heading });
}, [x, z, heading, which, walking]);
const found = (page) => page.evaluate(() => [...window.__game.state.secrets]);
const stars = (page) => page.$$eval('#secrets i', (list) => list.map((i) => i.classList.contains('found')));
// What is seen of these, on the screen.
const boxes = (page, selectors) => page.evaluate((all) => all.flatMap((selector) => [...document.querySelectorAll(selector)]
  .filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')
  .map((el) => { const r = el.getBoundingClientRect(); return { id: el.id || selector, x: r.left, y: r.top, w: r.width, h: r.height }; })), selectors);
function clear(list, size, when) {
  for (const [i, a] of list.entries()) {
    assert.ok(a.x >= 0 && a.x + a.w <= size.width && a.y >= 0 && a.y + a.h <= size.height, `${when}: ${a.id} is cut off`);
    for (const b of list.slice(i + 1)) {
      assert.ok(a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5, `${when}: ${a.id} lies on ${b.id}`);
    }
  }
}
const PAUSED = ['#pause-title', '#secrets', '#continue', '#paused .people', '#paused .languages', '.settings', '#map', '.footer'];

describe('secrets', { concurrency: 1 }, () => {
  test('the pause menu shows three stars, upright and sideways, on small phones and in three languages', LIMIT, async () => {
    const sizes = [
      { width: 896, height: 414, lang: 'en', notch: ':root{--left:48px;--right:48px;--bottom:21px}' },
      { width: 667, height: 375, lang: 'ru' },
      { width: 667, height: 375, lang: 'hy' },
      { ...UPRIGHT, lang: 'en', notch: NOTCH },
      { ...UPRIGHT, lang: 'hy', notch: NOTCH },
      { width: 360, height: 640, lang: 'ru' },
    ];
    for (const { width, height, lang, notch } of sizes) {
      for (const count of [0, 3]) {
        const secrets = [0, 1, 2].map((i) => i < count);
        const { page, errors, close } = await open({ query: query(lang), viewport: { width, height }, init: withSave({ v: 1, coins: 0, secrets }) });
        try {
          if (notch) await page.addStyleTag({ content: notch });
          await play(page);
          await page.tap('#pause');
          await on(page, 'paused');
          const when = `${width} x ${height}, ${lang}, ${count} stars`;
          assert.deepEqual(await stars(page), secrets, when);
          const list = await boxes(page, PAUSED);
          // On a turned picture its width is its height.
          assert.ok(list.some((b) => b.id === 'secrets' && Math.max(b.w, b.h) > 90 && Math.min(b.w, b.h) > 30), when);
          clear(list, { width, height }, when);
          if (lang === 'en') await page.screenshot({ path: `${SHOTS}secrets-pause-${count}-${width > height ? 'sideways' : 'upright'}.png`, scale: 'css' });
          assert.deepEqual(errors, []);
        } finally { await close(); }
      }
    }
  });

  test('all three are found by playing: each gives 100 coins, shows its text and star, and stays after closing', LIMIT, async () => {
    const { page, errors, close } = await open({ query: query() });
    try {
      await play(page);
      const text = () => page.isVisible('#secret-found');
      // The golden car: he walks up to it in its alley and gets in.
      await put(page, -56.5, 308.4, 0, { walking: true });
      await until(page, () => window.__game.state.players[0].action === 'enter');
      await page.evaluate(finger, ['pointerdown', 7, '#action']);
      await page.evaluate(finger, ['pointerup', 7, '#action']);
      await until(page, () => window.__game.state.secrets[0]);
      await until(page, () => document.getElementById('secret-found').classList.contains('on'));
      assert.equal(await text(), true);
      await page.screenshot({ path: `${SHOTS}secrets-found.png`, scale: 'css' });
      // Up the ramp with the gas held.
      await put(page, 306, 211, -Math.PI / 2);
      await page.evaluate(finger, ['pointerdown', 8, '#gas']);
      await until(page, () => window.__game.state.secrets[1]);
      await page.evaluate(finger, ['pointerup', 8, '#gas']);
      // Into the tunnel.
      await put(page, 448, 420, -Math.PI / 2);
      await page.evaluate(finger, ['pointerdown', 9, '#gas']);
      await until(page, () => window.__game.state.secrets[2]);
      await page.evaluate(finger, ['pointerup', 9, '#gas']);
      assert.equal(await page.evaluate(() => window.__game.state.coins), 300);
      await page.tap('#pause');
      await on(page, 'paused');
      assert.deepEqual(await stars(page), [true, true, true]);
      await page.screenshot({ path: `${SHOTS}secrets-map.png`, scale: 'css' });
      await page.reload();
      assert.deepEqual(await found(page), [true, true, true]);
      assert.equal(await page.evaluate(() => window.__game.state.coins), 300);
      await play(page);
      await until(page, () => window.__game.state.time > 1);
      assert.equal(await page.evaluate(() => window.__game.state.coins), 300);          // not paid again
      assert.equal(await text(), false);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('the golden car at the garage door: a sign that it cannot be painted, and no paint can', LIMIT, async () => {
    const { page, errors, close } = await open({ query: query() });
    try {
      await play(page);
      await put(page, -11, 61, 0, { which: 1 });
      await until(page, () => document.getElementById('no-paint').classList.contains('on'));
      assert.equal(await page.isVisible('#no-paint'), true);
      assert.equal(await page.evaluate(() => document.getElementById('exit').classList.contains('paint')), false);
      assert.equal(await page.evaluate(() => window.__game.state.garage.ready), false);
      await page.screenshot({ path: `${SHOTS}secrets-no-paint.png`, scale: 'css' });
      await until(page, () => !document.getElementById('no-paint').classList.contains('on'));
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  // A face is only drawn from the side that its corners turn to. It has to be the side that its direction names.
  test('every face of the ramp and of the tunnel looks the way it should, the arrows too', LIMIT, async () => {
    const { page, errors, close } = await open({ query: query() });
    try {
      const result = await page.evaluate(async () => {
        const from = (path) => import(new URL(path, document.baseURI).href);
        const src = document.querySelector('script[src$="main.js"]').getAttribute('src').replace('main.js', '');
        const [{ writeBuildings }, { writeGroundDetails }, { MeshBuilder }, { city }] = await Promise.all(['render/buildings.js', 'render/ground.js', 'render/mesh.js', 'data/city.js'].map((f) => from(`${src}${f}`)));
        function look({ p, n, i }) {
          let [faces, unseen] = [0, 0];
          for (let k = 0; k < i.length; k += 3) {
            const [a, b, c] = [i.array[k] * 3, i.array[k + 1] * 3, i.array[k + 2] * 3];
            const u = [0, 1, 2].map((d) => p.array[b + d] - p.array[a + d]);
            const v = [0, 1, 2].map((d) => p.array[c + d] - p.array[a + d]);
            const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
            if (Math.hypot(...face) < 1e-6) continue;       // the thin end of a side has no area
            faces++;
            if (face[0] * n.array[a] + face[1] * n.array[a + 1] + face[2] * n.array[a + 2] <= 0) unseen++;
          }
          return { faces, unseen };
        }
        const builders = () => ({ concrete: new MeshBuilder(), wood: new MeshBuilder(), decal: new MeshBuilder({ alpha: true }), plaster: new MeshBuilder(), glow: new MeshBuilder(), frames: [] });
        const ramp = city.pieces.find((each) => each.ramps.some((r) => r.deck));
        const onGround = builders();
        const steps = writeGroundDetails({ ...ramp, blocks: [], pools: [], track: null, diagonal: null, ramps: ramp.ramps.filter((r) => r.deck) }, { sections: [] }, onGround);
        while (!steps.next().done);
        const tunnel = city.pieces.find((each) => each.tunnel);
        const inside = builders();
        const more = writeBuildings({ ...tunnel, buildings: [], containers: [], fountains: [], rails: [], landmarks: [], walls: [] }, null, inside, null, [], () => 0, null);
        while (!more.next().done);
        return { ramp: look(onGround.concrete), ceiling: look(inside.plaster), lamps: look(inside.glow) };
      });
      assert.ok(result.ramp.faces >= 20 && result.ceiling.faces >= 2 && result.lamps.faces >= 2, JSON.stringify(result));
      for (const [what, { unseen }] of Object.entries(result)) assert.equal(unseen, 0, what);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('the camera is never inside a house or a wall on the roof, on the ramp and in the tunnel', LIMIT, async () => {
    const { page, errors, close } = await open({ query: query() });
    try {
      const result = await page.evaluate(async () => {
        const from = (path) => import(new URL(path, document.baseURI).href);
        const src = document.querySelector('script[src$="main.js"]').getAttribute('src').replace('main.js', '');
        const [{ createFollowCamera }, { createWorld }, { city }, { createCar }, { config }] = await Promise.all(['render/camera.js', 'sim/world.js', 'data/city.js', 'state.js', 'config.js'].map((f) => from(`${src}${f}`)));
        const world = createWorld(city);
        const { roof, tunnel } = city.secrets;
        const places = [];
        for (let x = roof.x - roof.w / 2 + 1; x < roof.x + roof.w / 2; x += 2) for (let z = roof.z - roof.d / 2 + 1; z < roof.z + roof.d / 2; z += 3) places.push({ x, y: roof.y, z });
        for (let x = roof.ramp.x - 9; x <= roof.ramp.x + 9; x += 3) places.push({ x, y: world.groundHeight(x, roof.z), z: roof.z });
        for (let x = tunnel.x0 + 1; x < tunnel.x1; x += 2) for (const dz of [-1.2, 0, 1.2]) places.push({ x, y: 0.14, z: tunnel.z + dz });
        const bad = [];
        let count = 0;
        for (const place of places) {
          for (const [type, grow] of [['sports', 0], ['truck', 0], ['sports', 1], ['truck', 1], [null, 0]]) {
            for (let a = 0; a < 8; a++) {
              const heading = a * (Math.PI / 4);
              const follow = createFollowCamera(world);
              const car = type ? createCar({ x: place.x, z: place.z, heading }, type) : null;
              if (car) Object.assign(car, { y: place.y, grow, giant: grow === 1 });
              for (let i = 0; i < 40; i++) {
                if (car) follow.drive(place, heading, 0, car, 3, 1 / 30);
                else follow.walk(place, heading, 1 / 30);
              }
              const { x, y, z } = follow.camera.position;
              const what = `${type ?? 'on foot'}${grow ? ' giant' : ''} at ${place.x.toFixed(0)}, ${place.y.toFixed(1)}, ${place.z.toFixed(0)}, heading ${heading.toFixed(1)}: camera ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`;
              count++;
              if (!Number.isFinite(x + y + z)) bad.push(`broken: ${what}`);
              else if (world.inBuilding(x, z, 0.2, y - 0.65)) bad.push(`in a house or a wall: ${what}`);
              else if (world.hideout(place) === 'tunnel' && y > tunnel.ceil) bad.push(`over the tunnel: ${what}`);
            }
          }
        }
        // Super jumps on foot beside the house: the camera follows him up and down, a little late.
        const up = config.cheats.jump.foot;
        for (let z = roof.z - roof.d / 2 - 1; z <= roof.z + roof.d / 2 + 1; z += 2) {
          for (const x of [roof.x - roof.w / 2 - 1, roof.x + roof.w / 2 + 1]) {
            for (let a = 0; a < 8; a++) {
              const heading = a * (Math.PI / 4);
              const follow = createFollowCamera(world);
              for (let time = 0; time < (2 * up) / config.walker.gravity; time += 1 / 30) {
                const place = { x, y: 0.14 + up * time - (config.walker.gravity * time * time) / 2, z };
                follow.walk(place, heading, 1 / 30);
                const c = follow.camera.position;
                count++;
                if (world.inBuilding(c.x, c.z, 0.2, c.y - 0.65)) bad.push(`jumping at ${x}, ${z.toFixed(0)}, ${place.y.toFixed(1)}: camera ${c.x.toFixed(1)}, ${c.y.toFixed(1)}, ${c.z.toFixed(1)}`);
              }
            }
          }
        }
        return { bad: bad.slice(0, 8), many: bad.length, count };
      });
      assert.equal(result.many, 0, result.bad.join('\n'));
      assert.ok(result.count > 3000, `${result.count}`);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
});
