// The garage in the running game: the way in, the colors, the coins and the screen. Nothing here depends on how
// fast the computer is: the tests wait for the thing itself.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { finger, open, SHOTS } from './helpers.js';

const query = (lang = 'en') => `?test=1&lang=${lang}&quality=standard&traffic=0&people=0&drones=0&police=0&thieves=0`;
const KEY = 'palmera-city.progress';
const SIZES = [
  { width: 896, height: 414, lang: 'en', notch: ':root{--left:48px;--right:48px;--bottom:21px}' },
  { width: 667, height: 375, lang: 'ru' },
  { width: 640, height: 360, lang: 'hy' },
];
const RED = 0, ORANGE = 1, BLUE = 4;                       // the circles
const LIMIT = { timeout: 240000 };                         // for one test: nothing in the page waits for ever

const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 45000 });
const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
const state = (page) => page.evaluate(() => {
  const { state: s } = window.__game;
  const car = s.cars[s.players[0].car];
  return { coins: s.coins, color: s.tuning.on.color, free: s.freeColorUsed, paint: car.paint, x: car.x, z: car.z, ghost: car.ghost, phase: s.garage.phase, door: s.garage.door, actions: s.players[0].driving };
});

async function play(page, coins) {
  await page.tap('#play');
  await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
  if (coins !== undefined) await page.evaluate((n) => { window.__game.state.coins = n; }, coins);
}
// His car stands at the curb in front of the door.
async function park(page) {
  await page.evaluate(() => {
    const car = window.__game.state.cars[0];
    Object.assign(car, { x: -8.7, y: 0.15, z: 58.5, heading: 0, vx: 0, vz: 0 });
    Object.assign(car.prev, { x: car.x, y: car.y, z: car.z, heading: car.heading });
  });
  await until(page, () => document.getElementById('exit').classList.contains('paint'));
}
async function press(page, selector) {
  await page.evaluate(finger, ['pointerdown', 7, selector]);
  await page.evaluate(finger, ['pointerup', 7, selector]);
}
const phase = (page, name) => until(page, (p) => window.__game.state.garage.phase === p, name);
async function enter(page) {
  await press(page, '#exit');
  await phase(page, 'choose');
  await page.waitForSelector('#buy');
}
const pick = (page, i) => page.tap(`#colors button:nth-child(${i + 1})`);
// The check buys, and the car wears it. A second one, with nothing new, drives out.
const PARTS = ['color', 'paint', 'stripes', 'tint', 'engine', 'tires'];
const openPart = (page, part) => page.tap(`#parts button:nth-child(${PARTS.indexOf(part) + 1})`);
const choice = (page, part, i) => page.tap(`#choices [data-part="${part}"] .row:first-child button:nth-child(${i + 1})`);
async function buy(page) {
  const bought = await page.evaluate(() => window.__game.state.garage.bought);
  await page.tap('#buy');
  await until(page, (n) => window.__game.state.garage.bought === n + 1, bought);
}
// What the check and the cross bring him to: outside, the door closed, driving again.
const outside = (page) => until(page, () => window.__game.state.garage.phase === 'off' && !document.body.classList.contains('in-garage'));
const shown = (page, selector) => page.isVisible(selector);
const price = (page) => page.textContent('#price b');

// Each test has its own browser, so they can run side by side.
describe('the garage', { concurrency: 2 }, () => {

test('he drives to the door, gets a color for nothing, and has it at the next start', LIMIT, async () => {
  const { page, errors, close } = await open({ query: query() });
  try {
    await play(page);
    assert.equal(await page.getAttribute('#exit', 'class'), 'pedal');         // at the start: the way out of the car
    // From further back, with the pedals, as he would.
    await page.evaluate(() => new Promise((done, fail) => {
      const { state: s, input } = window.__game;
      const began = s.time;
      const car = s.cars[0];
      Object.assign(car, { x: -8.7, y: 0.15, z: 36, heading: 0, vx: 0, vz: 0 });
      Object.assign(car.prev, { x: car.x, y: car.y, z: car.z, heading: car.heading });
      const next = () => {
        if (s.garage.ready) { input.gas = input.brake = false; done(); return; }
        if (s.time - began > 40) { fail(new Error(`not at the door: z ${car.z}, speed ${car.vz}`)); return; }
        // Fast at first, then slowly up to the door.
        const most = car.z < 46 ? 7 : 1.5;
        input.gas = car.z < 60 && car.vz < most;
        input.brake = car.vz > most + 1;
        requestAnimationFrame(next);
      };
      next();
    }));
    await until(page, () => document.getElementById('exit').classList.contains('paint'));
    assert.equal(await page.locator('.pedal:visible').count(), 3);            // the paint can, the brake and the gas
    const before = await state(page);
    await press(page, '#exit');
    await phase(page, 'in');
    assert.equal((await state(page)).door, 1);                                // the door is open before the car moves
    await phase(page, 'choose');
    await page.waitForSelector('#buy');
    const inside = await state(page);
    assert.ok(inside.x < -17 && Math.abs(inside.z - 61) < 0.2, `inside: ${inside.x} ${inside.z}`);
    assert.equal(await page.locator('.pedal:visible').count(), 0);
    assert.equal(await page.locator('#colors button:visible').count(), 16);
    assert.equal(await page.locator('#parts button:visible').count(), PARTS.length);
    assert.equal(await shown(page, '#price .tick'), true);                    // what he has is his
    await pick(page, BLUE);
    await until(page, () => document.querySelector('#price b').textContent === '0');
    await until(page, () => document.querySelector('#colors button:nth-child(5)').getAttribute('aria-pressed') === 'true');
    const blue = (await state(page)).paint;
    assert.notEqual(blue, before.paint);
    await page.screenshot({ path: `${SHOTS}garage.png` });
    await buy(page);
    assert.equal(await page.evaluate(() => window.__game.state.garage.phase), 'choose');     // he stays for more
    await page.tap('#buy');
    await outside(page);
    const after = await state(page);
    assert.deepEqual([after.coins, after.color, after.free, after.paint, after.ghost, after.door], [0, BLUE, true, blue, false, 0]);
    assert.ok(Math.hypot(after.x - before.x, after.z - before.z) < 0.3, 'back where it stood');
    await until(page, (key) => JSON.parse(localStorage.getItem(key))?.color === 4, KEY);
    await page.reload();
    assert.equal((await state(page)).paint, blue);
    await play(page);
    await park(page);
    await enter(page);
    await pick(page, ORANGE);
    await until(page, () => document.querySelector('#price b').textContent === '50');     // the free color is used
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('the next color costs 50 once, however often the check is tapped, and too few coins buy nothing', LIMIT, async () => {
  const { page, errors, close } = await open({ query: query() });
  try {
    await play(page, 70);
    await page.evaluate(() => { window.__game.state.freeColorUsed = true; });
    await park(page);
    await enter(page);
    await pick(page, ORANGE);
    await until(page, () => document.querySelector('#price b').textContent === '50' && !document.getElementById('buy').classList.contains('off'));
    // Four taps in one go, faster than the game can answer: they are one.
    await page.evaluate(() => { for (let i = 0; i < 4; i++) document.getElementById('buy').click(); });
    await until(page, () => window.__game.state.garage.bought === 1);
    await page.waitForTimeout(200);
    await page.tap('#buy');
    await outside(page);
    const after = await state(page);
    assert.deepEqual([after.coins, after.color], [20, ORANGE]);
    await until(page, (key) => JSON.parse(localStorage.getItem(key))?.coins === 20, KEY);
    // Now 20 coins are left.
    await enter(page);
    await pick(page, BLUE);
    await until(page, () => document.getElementById('buy').classList.contains('off'));
    await page.tap('#buy');
    await until(page, () => ['a', 'b'].includes(document.getElementById('price').className));
    const first = await page.getAttribute('#price', 'class');
    await page.tap('#buy');
    await until(page, (was) => document.getElementById('price').className !== was, first);   // it shakes again
    assert.deepEqual([(await state(page)).coins, (await state(page)).phase], [20, 'choose']);
    await page.tap('#leave');
    await outside(page);
    const left = await state(page);
    assert.deepEqual([left.coins, left.color, left.paint], [20, ORANGE, after.paint]);
    // What he has bought is his: red and orange are free, both ways.
    await enter(page);
    await pick(page, RED);
    await until(page, () => !document.getElementById('buy').classList.contains('off'));
    await buy(page);
    await pick(page, ORANGE);
    await buy(page);
    await page.tap('#leave');
    await outside(page);
    assert.deepEqual([(await state(page)).coins, (await state(page)).color], [20, ORANGE]);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('pause, another app and a new load while he is in the garage do not lock him in or cost coins', LIMIT, async () => {
  const { page, errors, close } = await open({ query: query() });
  try {
    await play(page, 90);
    await park(page);
    await press(page, '#exit');
    await phase(page, 'in');
    await page.tap('#pause');                                                  // while the car drives in
    await page.waitForSelector('body[data-screen="paused"]');
    const stopped = await state(page);
    await page.waitForTimeout(300);
    assert.deepEqual(await state(page), stopped);
    await page.tap('text=Continue');
    await page.waitForSelector('#buy');
    await pick(page, BLUE);
    // Another app: the game pauses by itself, and nothing of the garage lies over the pause screen.
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForSelector('body[data-screen="paused"]');
    assert.equal(await shown(page, '#buy'), false);
    assert.equal(await shown(page, '#colors button'), false);
    await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
    await page.tap('text=Continue');
    await page.waitForSelector('#buy');
    // The phone throws the page away before he has bought: outside again, his coins and his red car.
    await page.reload();
    const fresh = await state(page);
    assert.deepEqual([fresh.phase, fresh.color, fresh.free, fresh.ghost], ['off', 0, false, false]);
    assert.equal(fresh.coins, 90);
    // And right after he has bought, before the car is out: the color is kept, taken once.
    await play(page);
    await page.evaluate(() => { window.__game.state.freeColorUsed = true; });
    await park(page);
    await enter(page);
    await pick(page, BLUE);
    await page.tap('#buy');
    await until(page, () => window.__game.state.garage.bought === 1);
    await until(page, (key) => JSON.parse(localStorage.getItem(key))?.color === 4, KEY);
    await page.reload();
    const bought = await state(page);
    assert.deepEqual([bought.coins, bought.color, bought.phase], [40, BLUE, 'off']);
    assert.equal((await saved(page)).coins, 40);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('police stars take the paint can away, and caught he arrives in front of the door and can drive or paint', LIMIT, async () => {
  const { page, errors, close } = await open({ query: query() });
  try {
    await play(page, 100);
    await park(page);
    await page.evaluate(() => { const { state: s } = window.__game; Object.assign(s.chaos, { stars: 1, points: 10, since: s.time }); });
    await until(page, () => !document.getElementById('exit').classList.contains('paint'));
    // Far from the garage, the police have him.
    await page.evaluate(() => {
      const { state: s } = window.__game;
      const car = s.cars[0];
      Object.assign(car, { x: 80, z: 0, vx: 0, vz: 0 });
      Object.assign(car.prev, { x: 80, z: 0 });
      Object.assign(s.chaos, { held: true, caughtAt: s.time, stars: 0, points: 0 });
    });
    await until(page, () => window.__game.state.chaos.homes === 1);
    await until(page, () => document.getElementById('exit').classList.contains('paint'));
    const home = await state(page);
    assert.deepEqual([home.phase, home.ghost, home.actions], ['off', false, true]);
    // He drives away.
    await page.evaluate(() => { window.__game.input.gas = true; });
    await until(page, (z) => Math.abs(window.__game.state.cars[0].z - z) > 3, home.z);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

for (const size of SIZES) {
  test(`on a phone ${size.width}x${size.height}: big enough, inside the safe areas, nothing on top of each other`, LIMIT, async () => {
    const { page, errors, close } = await open({ query: query(size.lang), viewport: { width: size.width, height: size.height } });
    try {
      if (size.notch) await page.addStyleTag({ content: size.notch });
      await play(page, 9999);
      await page.evaluate(() => { window.__game.state.freeColorUsed = true; });
      await park(page);
      await enter(page);
      await pick(page, RED + 2);
      await until(page, () => document.querySelector('#price b').textContent === '50');
      // All its labels are in his language.
      assert.equal(await page.evaluate(() => [...document.querySelectorAll('#garage button')].filter((b) => !b.getAttribute('aria-label')).length), 0);
      // The chosen circle stands a little higher, so wait until it has got there.
      await page.waitForTimeout(400);
      // Every icon with its own choices.
      for (const part of PARTS) {
        await openPart(page, part);
        await until(page, (p) => document.querySelector(`#choices [data-part="${p}"]`).classList.contains('on'), part);
        await page.waitForTimeout(150);
        const boxes = await page.evaluate(() => {
          const style = getComputedStyle(document.documentElement);
          const probe = document.createElement('div');
          document.body.append(probe);
          const px = (name) => { probe.style.cssText = `position:fixed;width:var(${name})`; return probe.getBoundingClientRect().width; };
          const safe = { left: px('--left'), right: px('--right'), top: px('--top'), bottom: px('--bottom') };
          probe.remove();
          const of = (el) => { const r = el.getBoundingClientRect(); return { id: el.id || el.getAttribute('aria-label'), big: ['leave', 'buy'].includes(el.id), x: r.left, y: r.top, w: r.width, h: r.height }; };
          const list = [...document.querySelectorAll('#parts button, #choices .on button, #leave, #buy, #price, #pause, #coins')];
          return { safe, list: list.map(of) };
        });
        assert.ok(boxes.list.length >= PARTS.length + 3 + 5, `${part}: ${boxes.list.length}`);      // icons, choices, the rest
        for (const b of boxes.list) {
          assert.ok(b.x >= boxes.safe.left - 0.5 && b.x + b.w <= size.width - boxes.safe.right + 0.5, `${part}: ${b.id} at ${b.x} + ${b.w}`);
          assert.ok(b.y >= boxes.safe.top - 0.5 && b.y + b.h <= size.height - boxes.safe.bottom + 0.5, `${part}: ${b.id} at ${b.y} + ${b.h}`);
          if (!['price', 'pause', 'coins'].includes(b.id)) assert.ok(b.w >= (b.big ? 75.5 : 47.5) && b.h >= (b.big ? 75.5 : 47.5), `${part}: ${b.id} is ${b.w} x ${b.h}`);
        }
        for (const [i, a] of boxes.list.entries()) {
          for (const b of boxes.list.slice(i + 1)) {
            assert.ok(a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5, `${part}: ${a.id} lies on ${b.id}`);
          }
        }
        // A touch in the middle of each reaches it.
        const missed = await page.evaluate(() => [...document.querySelectorAll('#parts button, #choices .on button, #leave, #buy')].filter((el) => {
          const r = el.getBoundingClientRect();
          return !el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
        }).map((el) => el.getAttribute('aria-label')));
        assert.deepEqual(missed, [], part);
      }
      await page.screenshot({ path: `${SHOTS}garage-${size.width}.png` });
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
}
});
