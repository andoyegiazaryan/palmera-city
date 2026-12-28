// The pizza in the running game: the shop, the button, the way, the person who waits and the screen. Nothing here
// depends on how fast the computer is: the tests wait for the thing itself.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DELIVERIES } from '../../src/data/missions.js';
import { finger, open, SHOTS } from './helpers.js';

const query = (lang = 'en', people = 6) => `?test=1&lang=${lang}&quality=standard&traffic=0&people=${people}&drones=0&police=0&thieves=0`;
const SIZES = [
  { width: 896, height: 414, lang: 'en', notch: ':root{--left:48px;--right:48px;--bottom:21px}' },
  { width: 844, height: 390, lang: 'ru', notch: ':root{--left:47px;--right:47px;--bottom:21px}' },
  { width: 667, height: 375, lang: 'ru' },
  { width: 667, height: 375, lang: 'hy' },
  { width: 800, height: 360, lang: 'hy' },
];
const LIMIT = { timeout: 240000 };

const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 90000 });
const state = (page) => page.evaluate(() => {
  const { state: s } = window.__game;
  const m = s.mission;
  const body = s.players[0].driving ? s.cars[s.players[0].car] : s.players[0];
  return { phase: m.phase, ready: m.ready, result: m.result, left: m.left, goal: m.goal, delivered: m.delivered, coins: s.coins, driving: s.players[0].driving, x: body.x, z: body.z };
});

async function play(page, coins) {
  await page.tap('#play');
  await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
  if (coins !== undefined) await page.evaluate((n) => { window.__game.state.coins = n; }, coins);
}
// Puts his car there, standing.
const car = (page, x, z, heading) => page.evaluate(([x, z, heading]) => {
  const car = window.__game.state.cars[0];
  Object.assign(car, { x, y: 0.14, z, heading, vx: 0, vz: 0 });
  Object.assign(car.prev, { x, y: car.y, z, heading });
}, [x, z, heading]);
// And him, on foot.
const walk = (page, x, z, heading = 0) => page.evaluate(([x, z, heading]) => {
  const p = window.__game.state.players[0];
  Object.assign(p, { driving: false, x, y: 0.14, z, heading, view: heading, vx: 0, vz: 0 });
  Object.assign(p.prev, { x, y: p.y, z, heading, view: heading });
}, [x, z, heading]);
async function press(page, selector) {
  await page.evaluate(finger, ['pointerdown', 7, selector]);
  await page.evaluate(finger, ['pointerup', 7, selector]);
}
async function atShop(page) {
  await car(page, -24, 234.6, Math.PI / 2);
  await until(page, () => document.getElementById('exit').classList.contains('pizza'));
}
async function begin(page) {
  await press(page, '#exit');
  await until(page, () => window.__game.state.mission.phase === 'on');
}
// Drives the car the simple way: towards the arrow, never faster than 10 m/s, slowly at the person. It puts the
// pedals in every picture, as a thumb would.
const follow = (page, seconds) => page.evaluate(([seconds, places]) => new Promise((done) => {
  const { state: s, input } = window.__game;
  const car = s.cars[s.players[0].car];
  const began = s.time;
  const next = () => {
    const m = s.mission;
    if (m.phase !== 'on' || s.time - began > seconds) { input.gas = input.brake = false; input.steer = 0; done(); return; }
    const place = places[m.goal];
    const to = Math.atan2(m.aim.x - car.x, m.aim.z - car.z) - car.heading;
    const turn = Math.atan2(Math.sin(to), Math.cos(to));
    const near = Math.hypot(place.x - car.x, place.z - car.z);
    const speed = Math.hypot(car.vx, car.vz);
    const wanted = near < 22 ? 4 : Math.abs(turn) > 0.5 ? 6 : 10;
    input.steer = Math.max(-1, Math.min(1, -turn * 2));
    input.gas = speed < wanted;
    input.brake = speed > wanted + 1;
    requestAnimationFrame(next);
  };
  next();
}), [seconds, DELIVERIES]);

// Each test has its own browser, so they can run side by side.
describe('the pizza', { concurrency: 2 }, () => {

test('he stops at the shop, follows the arrow and delivers, and is paid once', LIMIT, async () => {
  const { page, errors, close } = await open({ query: query() });
  try {
    await play(page);
    await car(page, -46, 234.6, Math.PI / 2);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}pizza-shop.png` });
    assert.equal(await page.getAttribute('#exit', 'class'), 'pedal');
    await atShop(page);
    assert.equal(await page.locator('.pedal:visible').count(), 3);             // the pizza, the brake and the gas
    assert.equal(await page.isVisible('#exit .pie'), true);
    await page.screenshot({ path: `${SHOTS}pizza-button.png` });
    await begin(page);
    await page.waitForSelector('#pizza-arrow');
    await page.waitForSelector('#pizza-start.on');
    assert.equal((await state(page)).driving, true, 'the tap did not let him out');
    assert.equal(await page.getAttribute('#exit', 'class'), 'pedal');
    await page.screenshot({ path: `${SHOTS}pizza-run.png` });
    // Pause: no time passes.
    await page.tap('#pause');
    await page.waitForSelector('body[data-screen="paused"]');
    const stopped = await state(page);
    await page.screenshot({ path: `${SHOTS}pizza-map.png` });
    await page.waitForTimeout(700);
    assert.equal((await state(page)).left, stopped.left);
    assert.equal(await page.isVisible('#pizza-run'), false);
    await page.tap('text=Continue');
    await page.waitForSelector('#pizza-run.on');
    await follow(page, 100);
    const end = await state(page);
    assert.deepEqual([end.phase, end.result, end.coins, end.delivered], ['off', 'done', 50, 1], `${end.x} ${end.z}, place ${end.goal}`);
    await page.waitForSelector('#pizza-done.on');
    await page.screenshot({ path: `${SHOTS}pizza-done.png` });
    await page.waitForSelector('#pizza-run', { state: 'hidden' });
    assert.equal((await state(page)).coins, 50);
    await until(page, () => JSON.parse(localStorage.getItem('palmera-city.progress'))?.coins === 50);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('the person waits and waves with the pizza over their head; too late costs nothing and he can start again', LIMIT, async () => {
  const { page, errors, close } = await open({ query: query() });
  try {
    await play(page, 30);
    await atShop(page);
    await begin(page);
    const { goal } = await state(page);
    const place = DELIVERIES[goal];
    const [nx, nz] = [Math.sin(place.heading), Math.cos(place.heading)];
    // Along the street, a little way before the person.
    await car(page, place.x + nx * 6.6 - nz * 16, place.z + nz * 6.6 + nx * 16, place.heading + Math.PI / 2);
    await page.waitForSelector('#pizza-head.on');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${SHOTS}pizza-waiting.png` });
    // The waving person, seen from close.
    await page.evaluate(({ x, z, nx, nz }) => {
      const { free } = window.__game.view;
      free.on = true;
      free.position.set(x + nx * 3.4, 1.7, z + nz * 3.4);
      free.target.set(x, 1.35, z);
      free.fov = 45;
    }, { ...place, nx, nz });
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${SHOTS}pizza-person.png` });
    await page.evaluate(() => { window.__game.view.free.on = false; window.__game.state.mission.left = 11; });
    await page.waitForSelector('#pizza-run.hurry');
    await page.screenshot({ path: `${SHOTS}pizza-hurry.png` });
    await until(page, () => window.__game.state.mission.result === 'late');
    await page.waitForSelector('#pizza-late.on');
    await page.waitForSelector('#pizza-run.cold');
    await page.screenshot({ path: `${SHOTS}pizza-late.png` });
    assert.equal((await state(page)).coins, 30);
    await atShop(page);
    await begin(page);
    const again = await state(page);
    assert.equal(again.phase, 'on');
    assert.notEqual(again.goal, goal);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('on foot: the button shows the pizza, the arrow shows the way, and walking up to the person delivers', LIMIT, async () => {
  const { page, errors, close } = await open({ query: query('en', 0) });
  try {
    await play(page);
    await car(page, 60, -5.4, Math.PI / 2);
    await walk(page, -27.5, 234.5, Math.PI);
    await page.waitForSelector('#action.pizza');
    assert.equal(await page.isVisible('#action .pie'), true);
    assert.equal(await page.locator('.pedal:visible').count(), 3);             // shoot, jump, the pizza
    await page.screenshot({ path: `${SHOTS}pizza-foot.png` });
    // Right beside a car it is "get in", and the pizza again when the car is gone.
    await car(page, -25.9, 234.5, 0);
    await page.waitForSelector('#action.ready:not(.pizza)');
    assert.equal(await page.isVisible('#action .pie'), false);
    await car(page, 60, -5.4, Math.PI / 2);
    await page.waitForSelector('#action.pizza');
    await press(page, '#action');
    await until(page, () => window.__game.state.mission.phase === 'on');
    const { goal, driving } = await state(page);
    assert.equal(driving, false);
    const place = DELIVERIES[goal];
    const [nx, nz] = [Math.sin(place.heading), Math.cos(place.heading)];
    await walk(page, place.x + nx * 1.5 - nz * 8, place.z + nz * 1.5 + nx * 8, place.heading + Math.PI / 2);
    // He runs the last meters.
    await page.evaluate(() => new Promise((done) => {
      const { state: s, input } = window.__game;
      const began = s.time;
      const next = () => {
        if (s.mission.phase !== 'on' || s.time - began > 20) { input.moveY = 0; done(); return; }
        input.moveY = 1;
        requestAnimationFrame(next);
      };
      next();
    }));
    assert.equal((await state(page)).result, 'done');
    assert.equal((await state(page)).coins, 50);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

for (const size of SIZES) {
  test(`on a phone ${size.width}x${size.height} (${size.lang}): nothing lies on anything, with 5 stars and 5 digits`, LIMIT, async () => {
    const { page, errors, close } = await open({ query: query(size.lang, 0), viewport: { width: size.width, height: size.height } });
    try {
      if (size.notch) await page.addStyleTag({ content: size.notch });
      await play(page, 99999);
      await atShop(page);
      await begin(page);
      // Everything that can be up there at once.
      await page.evaluate(() => {
        const { state: s } = window.__game;
        Object.assign(s.chaos, { stars: 5, points: 150, since: s.time });
        document.getElementById('catch').classList.add('on');
        document.getElementById('banner').classList.add('on');
      });
      const measure = () => page.evaluate(() => {
        const list = [];
        for (const selector of ['#minimap', '#coins', '#stars', '#pause', '#swap', '#pizza-run img', '#pizza-bar', '#pizza-arrow', '#catch', '.pizza-text', '#banner', '.pedal', '#steer']) {
          for (const el of document.querySelectorAll(selector)) {
            if (!el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') continue;
            let r = el.getBoundingClientRect();
            if (el.tagName === 'P') {                    // only the words, not the whole line
              const range = document.createRange();
              range.selectNodeContents(el);
              r = range.getBoundingClientRect();
            }
            list.push({ id: el.id || selector, x: r.left, y: r.top, w: r.width, h: r.height });
          }
        }
        return list;
      });
      const clear = (list) => {
        for (const [i, a] of list.entries()) {
          assert.ok(a.x >= 0 && a.x + a.w <= size.width && a.y >= 0 && a.y + a.h <= size.height, `${a.id} is cut off`);
          for (const b of list.slice(i + 1)) {
            assert.ok(a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5, `${a.id} lies on ${b.id}: ${JSON.stringify([a, b].map((r) => [r.x, r.y, r.w, r.h].map(Math.round)))}`);
          }
        }
      };
      await page.waitForSelector('#stars.on');
      await page.waitForSelector('#pizza-start.on');
      await page.waitForTimeout(300);
      const driving = await measure();
      for (const id of ['minimap', 'coins', 'stars', '#pizza-run img', 'pizza-bar', 'pizza-arrow', 'catch', 'pizza-start', 'banner', 'exit']) {
        assert.ok(driving.some((b) => b.id === id), `${id} is shown`);
      }
      clear(driving);
      await page.screenshot({ path: `${SHOTS}pizza-${size.width}-${size.lang}.png` });
      await walk(page, -24, 234.6);
      await page.waitForSelector('#jump', { state: 'visible' });
      await page.waitForTimeout(200);
      clear(await measure());
      await page.screenshot({ path: `${SHOTS}pizza-${size.width}-${size.lang}-foot.png` });
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
}
});
