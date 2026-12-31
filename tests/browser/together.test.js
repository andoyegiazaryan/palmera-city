// The phone and the pizza in one game: the screen with everything on it at once, the third button, and the time that
// stands on the phone. Nothing here depends on how fast the computer is: the tests wait for the thing itself.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { finger, open, SHOTS } from './helpers.js';

const query = (lang = 'en') => `?test=1&lang=${lang}&quality=standard&traffic=0&people=0&drones=0&police=0&thieves=0`;
const SIZES = [
  { width: 896, height: 414, lang: 'en', notch: ':root{--left:48px;--right:48px;--bottom:21px}' },
  { width: 844, height: 390, lang: 'ru', notch: ':root{--left:47px;--right:47px;--bottom:21px}' },
  { width: 667, height: 375, lang: 'ru' },
  { width: 667, height: 375, lang: 'hy' },
  { width: 800, height: 360, lang: 'hy' },
];
const LIMIT = { timeout: 240000 };

const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 90000 });
const on = (page, name) => page.waitForSelector(`body[data-screen="${name}"]`, { timeout: 45000 });
async function play(page, coins) {
  await page.tap('#play');
  await on(page, 'playing');
  if (coins !== undefined) await page.evaluate((n) => { window.__game.state.coins = n; }, coins);
}
const car = (page, x, z, heading) => page.evaluate(([x, z, heading]) => {
  const car = window.__game.state.cars[0];
  Object.assign(car, { x, y: 0.14, z, heading, vx: 0, vz: 0 });
  Object.assign(car.prev, { x, y: car.y, z, heading });
}, [x, z, heading]);
const walk = (page, x, z) => page.evaluate(([x, z]) => {
  const p = window.__game.state.players[0];
  Object.assign(p, { driving: false, x, y: 0.14, z, vx: 0, vz: 0 });
  Object.assign(p.prev, { x, y: p.y, z });
}, [x, z]);
async function press(page, selector) {
  await page.evaluate(finger, ['pointerdown', 7, selector]);
  await page.evaluate(finger, ['pointerup', 7, selector]);
}
async function begin(page) {
  await car(page, -24, 234.6, Math.PI / 2);
  await until(page, () => document.getElementById('exit').classList.contains('pizza'));
  await press(page, '#exit');
  await until(page, () => window.__game.state.mission.phase === 'on');
}
// What is seen of these, on the screen. Of a text only its words count, not the whole line.
const measure = (page, selectors) => page.evaluate((all) => all.flatMap((selector) => [...document.querySelectorAll(selector)].flatMap((el) => {
  if (!el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') return [];
  let r = el.getBoundingClientRect();
  if (el.tagName === 'P') {
    const range = document.createRange();
    range.selectNodeContents(el);
    r = range.getBoundingClientRect();
  }
  return [{ id: el.id || selector, x: r.left, y: r.top, w: r.width, h: r.height }];
})), selectors);
const SHOWN = ['#horn', '#minimap', '#coins', '#stars', '#hearts', '#pause', '#swap', '#phone', '#codes i', '#pizza-run img', '#pizza-bar', '#pizza-arrow', '#catch', '.pizza-text', '#banner', '.pedal', '#steer'];
function clear(list, size, when) {
  for (const [i, a] of list.entries()) {
    assert.ok(a.x >= 0 && a.x + a.w <= size.width && a.y >= 0 && a.y + a.h <= size.height, `${when}: ${a.id} is cut off`);
    for (const b of list.slice(i + 1)) {
      assert.ok(a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5, `${when}: ${a.id} lies on ${b.id}: ${JSON.stringify([a, b].map((r) => [r.x, r.y, r.w, r.h].map(Math.round)))}`);
    }
  }
}

describe('the phone and the pizza together', { concurrency: 2 }, () => {

for (const size of SIZES) {
  test(`on a phone ${size.width}x${size.height} (${size.lang}): a delivery, both codes, stars or hearts and 5 digits cover nothing`, LIMIT, async () => {
    const { page, errors, close } = await open({ query: query(size.lang), viewport: { width: size.width, height: size.height } });
    try {
      if (size.notch) await page.addStyleTag({ content: size.notch });
      await play(page, 99999);
      await begin(page);
      await page.evaluate(() => {
        const { state } = window.__game;
        state.cheats.jump = state.cheats.giant = true;
        Object.assign(state.chaos, { stars: 5, points: 150, since: state.time });
        for (const id of ['catch', 'banner']) document.getElementById(id).classList.add('on');
      });
      await page.waitForSelector('#stars.on');
      await page.waitForSelector('#pizza-start.on');
      await until(page, () => document.querySelectorAll('#codes i.on').length === 2 && window.__game.state.cars[0].grow === 1);
      await page.waitForTimeout(300);
      const ids = async (when, needed) => {
        const list = await measure(page, SHOWN);
        for (const id of needed) assert.ok(list.some((b) => b.id === id), `${when}: ${id} is not shown`);
        clear(list, size, when);
      };
      const top = ['minimap', 'coins', 'phone', 'code-jump', 'code-giant', '#pizza-run img', 'pizza-bar', 'pizza-arrow', 'catch', 'pause'];
      await ids('driving', [...top, 'stars', 'pizza-start', 'banner', 'exit']);
      await page.screenshot({ path: `${SHOTS}together-${size.width}-${size.lang}.png` });
      // ("Caught" never shows during a delivery: being caught ends it.)
      await page.evaluate(() => { document.getElementById('banner').classList.remove('on'); });
      // On foot: the gun icon, and in a fight hearts where the stars are.
      await walk(page, -24, 234.6);
      await page.waitForSelector('#jump', { state: 'visible' });
      await page.waitForSelector('#swap', { state: 'visible' });
      await page.waitForTimeout(200);
      await ids('on foot', [...top, 'stars', 'swap', 'jump']);
      await page.evaluate(() => {
        Object.assign(window.__game.state.chaos, { stars: 0, points: 0 });
        document.getElementById('hearts').classList.add('on');
      });
      await page.waitForSelector('#stars', { state: 'hidden' });
      await ids('a fight', [...top, 'hearts', 'swap']);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
}

test('with super jump on, the shop shows the pizza and the garage the paint can, and a tap does that', LIMIT, async () => {
  const { page, errors, close } = await open({ query: query() });
  try {
    await play(page);
    await page.evaluate(() => { window.__game.state.cheats.jump = true; });
    // Rolling, a little faster than where the button stops showing "jump".
    const roll = (x, z, heading, speed) => page.evaluate(([x, z, heading, speed]) => {
      const car = window.__game.state.cars[0];
      Object.assign(car, { x, y: 0.14, z, heading, vx: Math.sin(heading) * speed, vz: Math.cos(heading) * speed });
      Object.assign(car.prev, { x, y: car.y, z, heading });
    }, [x, z, heading, speed]);
    await roll(-120, 234.6, Math.PI / 2, 8);
    await page.waitForSelector('#exit.hop:not(.pizza):not(.paint)');
    await roll(-28, 234.6, Math.PI / 2, 1.9);
    await page.waitForSelector('#exit.pizza:not(.hop)');
    assert.equal(await page.isVisible('#exit .pie'), true);
    assert.equal(await page.isVisible('#exit .hop'), false);
    await press(page, '#exit');
    await until(page, () => window.__game.state.mission.phase === 'on');
    assert.deepEqual(await page.evaluate(() => [window.__game.state.cars[0].hop, window.__game.state.players[0].driving]), [false, true]);
    await roll(-8.7, 57, 0, 1.9);
    await page.waitForSelector('#exit.paint:not(.hop):not(.pizza)');
    assert.equal(await page.isVisible('#exit .can'), true);
    assert.equal(await page.isVisible('#exit .hop'), false);
    await press(page, '#exit');
    await until(page, () => window.__game.state.garage.phase !== 'off');
    assert.equal(await page.evaluate(() => window.__game.state.cars[0].hop), false);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('the 90 seconds stand still on the phone and on pause, and a code typed in works on the way', LIMIT, async () => {
  const { page, errors, close } = await open({ query: query() });
  try {
    await play(page);
    await begin(page);
    const left = () => page.evaluate(() => window.__game.state.mission.left);
    for (const [button, screen, back] of [['#phone', 'phone', '#hang-up'], ['#pause', 'paused', '#continue']]) {
      await page.tap(button);
      await on(page, screen);
      const before = await left();
      await page.waitForTimeout(1500);
      assert.equal(await left(), before, screen);
      assert.equal(await page.isVisible('#pizza-run'), false, screen);
      await page.tap(back);
      await on(page, 'playing');
      await until(page, (seconds) => window.__game.state.mission.left < seconds, before);
    }
    await page.tap('#phone');
    await on(page, 'phone');
    for (const digit of '2222') await page.tap(`#keys [data-digit="${digit}"]`);
    await page.tap('#call');
    await on(page, 'playing');
    await until(page, () => window.__game.state.cars[0].grow === 1);
    assert.equal(await page.evaluate(() => window.__game.state.mission.phase), 'on');
    assert.equal(await page.isVisible('#pizza-run'), true);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

});
