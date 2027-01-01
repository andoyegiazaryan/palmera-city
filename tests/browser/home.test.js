// The beach flat in the running game: buying at the door, the rooms, the bed, the wardrobe, the next start, going in
// and out many times, the police, and the screen in every size. Nothing here depends on how fast the computer is,
// except the ten seconds after loading.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { HOMES } from '../../src/data/homes.js';
import { ROOMS } from '../../src/data/rooms.js';
import { finger, NOTCH, open, settled, SHOTS, UPRIGHT } from './helpers.js';

const [home] = HOMES;
const room = ROOMS[home.rooms];
const query = (lang = 'en', police = 0) => `?test=1&lang=${lang}&quality=standard&traffic=0&people=0&drones=0&thieves=0&police=${police}`;
const KEY = 'palmera-city.progress';
const LIMIT = { timeout: 400000 };
// The browser keeps a list of the files it loaded, and the game has more than the list holds by itself.
const FILES = 'performance.setResourceTimingBufferSize(2000);';

const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 90000 });
const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
const homeFiles = (page) => page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /home-(\d|villa|tower)|\/floor-|\/cloth-|\/marble-|home-view/.test(n)));
const facts = (page) => page.evaluate(() => {
  const { state: s, view } = window.__game;
  const h = s.home;
  const p = s.players[0];
  return {
    phase: h.phase, button: h.button, owned: h.owned, bed: h.bed, coins: s.coins, refused: h.refused, stars: s.chaos.stars, seen: h.seen,
    walker: h.walker && { x: h.walker.x, z: h.walker.z }, x: p.x, z: p.z, driving: p.driving,
    calls: view.stats().drawCalls, triangles: view.stats().triangles,
    memory: { geometries: view.renderer.info.memory.geometries, textures: view.renderer.info.memory.textures },
  };
});

async function play(page, coins) {
  await page.tap('#play');
  await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
  if (coins !== undefined) await page.evaluate((n) => { window.__game.state.coins = n; }, coins);
}
async function press(page, selector) {
  await page.evaluate(finger, ['pointerdown', 7, selector]);
  await page.evaluate(finger, ['pointerup', 7, selector]);
}
// On foot in front of the door, looking at it. His car waits on the road.
const atDoor = (page) => page.evaluate(([door, spot]) => {
  const { state: s } = window.__game;
  const car = s.cars[0];
  Object.assign(car, { x: spot.x, z: spot.z, heading: spot.heading, vx: 0, vz: 0, role: 'parked' });
  Object.assign(car.prev, { x: spot.x, z: spot.z, heading: spot.heading });
  const p = s.players[0];
  const place = { x: door.x, y: 0.15, z: door.z + 1.9, heading: Math.PI, view: Math.PI, vx: 0, vz: 0 };
  Object.assign(p, place, { driving: false, look: 0 });
  Object.assign(p.prev, place, { look: 0 });
}, [home.door, home.cars[0]]);
// The action button, once it shows this.
async function action(page, what) {
  await page.waitForSelector(`#action[data-home="${what}"]`, { timeout: 90000 });
  await press(page, '#action');
}
async function enter(page) {
  await action(page, 'enter');
  await until(page, () => window.__game.state.home.phase === 'inside');
}
async function out(page) {
  await action(page, 'exit');
  await until(page, () => window.__game.state.home.phase === 'off');
}
// Walks in the rooms through these places, as with the joystick.
async function walk(page, ...places) {
  const left = await page.evaluate(async (places) => {
    const { state, input } = window.__game;
    const w = state.home.walker;
    let far = 0;
    for (const [x, z] of places) {
      for (let i = 0; i < 600 && Math.hypot(w.x - x, w.z - z) > 0.2; i++) {
        w.view = Math.atan2(x - w.x, z - w.z);
        input.moveY = 0.4;
        await new Promise((done) => { requestAnimationFrame(done); });
      }
      input.moveY = 0;
      far = Math.max(far, Math.hypot(w.x - x, w.z - z));
    }
    return far;
  }, places);
  assert.ok(left < 0.5, `stuck ${left} from ${JSON.stringify(places.at(-1))}`);
}
const within = (facts_, what) => {
  assert.ok(facts_.calls <= 60, `${what}: ${facts_.calls} draw calls`);
  assert.ok(facts_.triangles <= 100000, `${what}: ${facts_.triangles} triangles`);
};

describe('the beach flat', () => {
  test('too few coins, buying, the balcony, the bed, the wardrobe, out again, and the next start is at home', LIMIT, async () => {
    const { page, errors, close } = await open({ query: query(), init: FILES });
    try {
      await play(page, 100);
      await atDoor(page);
      await action(page, 'buy');
      await until(page, () => window.__game.state.home.refused === 1);
      assert.equal(await page.textContent('#home-price b'), String(home.price));
      await page.waitForSelector('#home-price.poor:is(.a, .b)');
      let now = await facts(page);
      assert.deepEqual([now.coins, now.owned], [100, []]);

      await page.evaluate(() => { window.__game.state.coins = 450; });
      await action(page, 'buy');
      await page.waitForSelector('#home-yay.on');
      await page.screenshot({ path: `${SHOTS}home-bought.png` });
      now = await facts(page);
      assert.deepEqual([now.coins, now.owned], [450 - home.price, [home.id]]);
      await until(page, (key) => JSON.parse(localStorage.getItem(key))?.homes?.length === 1, KEY);
      assert.equal((await saved(page)).coins, 450 - home.price);

      await enter(page);
      await page.waitForSelector('body.at-home');
      assert.equal(await page.isVisible('#minimap'), false);
      within(await facts(page), 'hall');
      await walk(page, [5.1, 3.1], [3.3, 1.2], [3.3, -0.8]);
      assert.ok((await facts(page)).walker.z < 0, 'on the balcony');
      within(await facts(page), 'balcony');
      await page.screenshot({ path: `${SHOTS}home-balcony.png` });

      await walk(page, [3.3, 1.2], [5.1, 3.1], [6.6, 3.1], room.spots.bed);
      within(await facts(page), 'bedroom');
      await action(page, 'bed');
      await until(page, () => window.__game.state.home.phase === 'sleep');
      await until(page, () => window.__game.state.home.phase === 'inside');
      await until(page, (key) => JSON.parse(localStorage.getItem(key))?.bed === 'beach', KEY);

      await walk(page, [8.2, 3.8], room.spots.wardrobe);
      await action(page, 'wardrobe');
      await page.waitForSelector('#wardrobe.on');
      await page.tap('#wardrobe [data-person="boy"]');
      await page.waitForSelector('#wardrobe [data-person="boy"][aria-pressed="true"]');
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${SHOTS}home-wardrobe.png` });
      // The boy gets to the bed and to the door too.
      await walk(page, [8.2, 3.8], room.spots.bed);
      await page.waitForSelector('#action[data-home="bed"]');
      assert.equal(await page.isVisible('#wardrobe'), false);
      await walk(page, [6.6, 3.1], room.spots.exit);
      await out(page);
      now = await facts(page);
      assert.ok(Math.hypot(now.x - home.door.x, now.z - home.door.z) < 4 && now.z > home.door.z + 2, `out at ${now.x} ${now.z}`);
      await page.waitForSelector('#action[data-home="enter"]');

      const began = Date.now();
      await page.reload();
      await until(page, () => window.__game?.view);
      now = await facts(page);
      assert.deepEqual([now.owned, now.bed, now.driving], [[home.id], home.id, true]);
      const car = () => page.evaluate(() => ({ x: window.__game.state.cars[0].x, z: window.__game.state.cars[0].z }));
      const at = await car();
      assert.ok(Math.hypot(at.x - home.cars[0].x, at.z - home.cars[0].z) < 1, `car at ${at.x} ${at.z}`);
      // Nothing of the rooms is in the download before he drives.
      assert.deepEqual(await homeFiles(page), []);
      await play(page);
      await page.evaluate(finger, ['pointerdown', 3, '#gas']);
      await until(page, ([x, z]) => Math.hypot(window.__game.state.cars[0].x - x, window.__game.state.cars[0].z - z) > 10, [at.x, at.z]);
      const seconds = (Date.now() - began) / 1000;
      await page.evaluate(finger, ['pointerup', 3, '#gas']);
      assert.ok(seconds < 10, `drove off after ${seconds} s`);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('thirty times in and out, and far away and back three times: the memory stays the same', LIMIT, async () => {
    const { page, errors, close } = await open({ query: query() });
    try {
      await play(page);
      await page.evaluate((id) => { window.__game.state.home.owned = [id]; }, home.id);
      const visit = async () => {
        await atDoor(page);
        await enter(page);
        await page.waitForTimeout(100);
        await page.evaluate(([x, z]) => {
          const w = window.__game.state.home.walker;
          Object.assign(w, { x, z });
          Object.assign(w.prev, { x, z });
        }, room.spots.exit);
        await out(page);
        await page.waitForTimeout(100);
      };
      // In the first visits the city around the door still gets its last things.
      for (let i = 0; i < 5; i++) { await visit(); await settled(page); }
      const first = await settled(page);
      for (let i = 5; i < 30; i++) await visit();
      assert.deepEqual(await settled(page), first);
      // Far away the rooms are freed, and they load again when he comes back.
      const freed = [];
      const back = [];
      for (let i = 0; i < 4; i++) {
        await page.evaluate(() => {
          const p = window.__game.state.players[0];
          Object.assign(p, { driving: false, x: -200, z: -5 });
          Object.assign(p.prev, { x: -200, z: -5 });
        });
        await until(page, () => window.__game.view.homes.ready.length === 0);
        freed.push(await settled(page));
        await visit();
        back.push((await settled(page)).textures);
      }
      // Without the rooms the count comes down to the same every time. With them, how much of the city is built
      // around the door differs a little, so only its pictures are compared.
      assert.deepEqual(freed[3], freed[1]);
      assert.equal(back[3], back[1]);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  // Two stars, and he goes into his home. police: whether police are in the city.
  async function wanted(police, check) {
    const { page, errors, close } = await open({ query: query('en', police) });
    try {
      await play(page);
      await page.evaluate((id) => { window.__game.state.home.owned = [id]; }, home.id);
      await atDoor(page);
      await page.evaluate(() => {
        const s = window.__game.state;
        Object.assign(s.chaos, { stars: 2, points: 25, armed: false, away: 0, since: s.time });
      });
      await check(page);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  }

  test('stars that nobody saw go away while he is inside', LIMIT, () => wanted(0, async (page) => {
    await page.evaluate(() => { window.__game.state.chaos.armed = true; });
    await enter(page);
    assert.equal((await facts(page)).seen, false);
    await until(page, () => window.__game.state.chaos.stars === 0);
    assert.equal((await facts(page)).phase, 'inside');
  }));

  test('police who saw him go in keep the stars', LIMIT, () => wanted(1, async (page) => {
    await until(page, () => window.__game.state.police.units.some((u) => u.on && u.sees));
    await enter(page);
    // Longer than it takes stars to go away when nobody is near.
    const began = await page.evaluate(() => window.__game.state.time);
    await until(page, (t) => window.__game.state.time > t + 13, began);
    const now = await facts(page);
    assert.equal(now.seen, true);
    assert.ok(now.stars > 0, 'the stars are still there');
  }));

  const SIZES = [
    { width: 667, height: 375, lang: 'en' },
    { width: 667, height: 375, lang: 'ru' },
    { width: 667, height: 375, lang: 'hy' },
    { width: 360, height: 640, lang: 'en', turned: true },
    { width: 360, height: 640, lang: 'ru', turned: true },
    { width: 360, height: 640, lang: 'hy', turned: true },
    { ...UPRIGHT, lang: 'en', turned: true, notch: NOTCH },
  ];
  // Everything of these that is shown lies inside the screen, and nothing of the home's lies on anything else.
  const layout = (page, selectors) => page.evaluate((selectors) => {
    const boxes = selectors.flatMap((selector) => [...document.querySelectorAll(selector)])
      .filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .map((e) => ({ name: e.id || e.dataset.person || e.tagName, r: e.getBoundingClientRect() }));
    const wrong = [];
    for (const [i, a] of boxes.entries()) {
      if (a.r.left < -0.5 || a.r.top < -0.5 || a.r.right > innerWidth + 0.5 || a.r.bottom > innerHeight + 0.5) wrong.push(`${a.name} outside`);
      for (const b of boxes.slice(i + 1)) {
        if (![a, b].some((e) => /home-price|man|boy/.test(e.name))) continue;
        const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (x > 2 && y > 2) wrong.push(`${a.name} on ${b.name}`);
      }
    }
    return { wrong, count: boxes.length };
  }, selectors);
  const BUTTONS = ['#home-price', '#action', '#jump', '#steer', '#pause', '#coins', '#phone', '#fire', '#swap', '#minimap', '#wardrobe button'];

  for (const size of SIZES) {
    test(`${size.width} x ${size.height}, ${size.lang}: the price, the happy moment and the wardrobe fit`, LIMIT, async () => {
      const init = size.notch ? `addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '${size.notch}'; document.head.append(s); });` : undefined;
      const { page, errors, close } = await open({ query: query(size.lang), viewport: { width: size.width, height: size.height }, init });
      const name = `${SHOTS}home-${size.width}x${size.height}-${size.lang}`;
      try {
        await play(page, 450);
        await atDoor(page);
        await page.waitForSelector('#action[data-home="buy"]');
        await page.waitForTimeout(500);
        let seen = await layout(page, BUTTONS);
        assert.deepEqual(seen.wrong, []);
        await page.screenshot({ path: `${name}-door.png` });
        await action(page, 'buy');
        await page.waitForSelector('#home-yay.on');
        await page.waitForTimeout(700);
        assert.deepEqual((await layout(page, ['#home-yay svg', '#home-yay p'])).wrong, []);
        await page.screenshot({ path: `${name}-bought.png` });
        await enter(page);
        await walk(page, [6.6, 3.1], room.spots.wardrobe);
        await action(page, 'wardrobe');
        await page.waitForSelector('#wardrobe.on');
        await page.waitForTimeout(1000);
        seen = await layout(page, BUTTONS);
        assert.deepEqual(seen.wrong, []);
        assert.ok(seen.count >= 6, `${seen.count}`);
        await page.screenshot({ path: `${name}-wardrobe.png` });
        assert.deepEqual(errors, []);
      } finally { await close(); }
    });
  }
});
