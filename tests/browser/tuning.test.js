// Tuning in the running game: buying one of each kind, the saved game, an old saved game, and his own car that
// comes back. Nothing here depends on how fast the computer is: the tests wait for the thing itself.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { finger, open, SHOTS } from './helpers.js';

const QUIET = '?test=1&lang=en&quality=standard&traffic=0&people=0&drones=0&police=0&thieves=0';
const KEY = 'palmera-city.progress';
const PARTS = ['color', 'paint', 'stripes', 'tint', 'engine', 'tires'];
const LIMIT = { timeout: 240000 };

const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 45000 });
const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
const car = (page) => page.evaluate(() => {
  const { state } = window.__game;
  const own = state.cars[0];
  return { coins: state.coins, paint: own.paint, on: { ...state.tuning.on }, own: { ...state.tuning.own }, x: own.x, z: own.z, tuned: own.tune === state.tuning.on };
});

async function play(page, coins) {
  await page.tap('#play');
  await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
  if (coins !== undefined) await page.evaluate((n) => { window.__game.state.coins = n; }, coins);
}
async function enterGarage(page) {
  await page.evaluate(() => {
    const own = window.__game.state.cars[0];
    Object.assign(own, { x: -8.7, y: 0.15, z: 58.5, heading: 0, vx: 0, vz: 0 });
    Object.assign(own.prev, { x: own.x, y: own.y, z: own.z, heading: own.heading });
  });
  await until(page, () => document.getElementById('exit').classList.contains('paint'));
  await page.evaluate(finger, ['pointerdown', 7, '#exit']);
  await page.evaluate(finger, ['pointerup', 7, '#exit']);
  await until(page, () => window.__game.state.garage.phase === 'choose');
  await page.waitForSelector('#buy');
}
const openPart = (page, part) => page.tap(`#parts button:nth-child(${PARTS.indexOf(part) + 1})`);
const choice = (page, part, i) => page.tap(`#choices [data-part="${part}"] .row:first-child button:nth-child(${i + 1}), #choices [data-part="${part}"] #colors button:nth-child(${i + 1})`);
async function buy(page) {
  const bought = await page.evaluate(() => window.__game.state.garage.bought);
  await page.tap('#buy');
  await until(page, (n) => window.__game.state.garage.bought === n + 1, bought);
}
const leave = async (page) => {
  await page.tap('#leave');
  await until(page, () => window.__game.state.garage.phase === 'off' && !document.body.classList.contains('in-garage'));
};

describe('tuning', { concurrency: 2 }, () => {

test('he buys one of each kind, and after a new load his car has all of it and he can change back for free', LIMIT, async () => {
  const { page, errors, close } = await open({ query: QUIET });
  try {
    await play(page, 2000);
    await enterGarage(page);
    // What he only looks at has a coin, what is his a green check, and leaving is the red cross.
    const marks = (part) => page.$$eval(`#choices [data-part="${part}"] .row:first-child button, #choices [data-part="${part}"] #colors button`, (list) => list.map((b) => (b.classList.contains('own') ? 'his' : b.classList.contains('try') ? 'coin' : '')));
    const leaving = () => page.evaluate(() => [document.getElementById('leave').classList.contains('done'), document.getElementById('leave').getAttribute('aria-label')]);
    await choice(page, 'color', 12);
    await until(page, () => document.querySelector('#colors button:nth-child(13)').classList.contains('try'));
    assert.deepEqual((await marks('color')).filter(Boolean), ['his', 'coin']);
    assert.deepEqual(await leaving(), [false, 'Close']);
    await page.screenshot({ path: `${SHOTS}tuning-unpaid.png` });
    await buy(page);
    await until(page, () => document.querySelector('#colors button:nth-child(13)').classList.contains('own'));
    assert.deepEqual((await marks('color')).filter(Boolean), ['his', 'his']);
    // Now a car that drives out: nothing that he bought is taken away.
    assert.deepEqual(await leaving(), [true, 'Drive out']);
    await page.screenshot({ path: `${SHOTS}tuning-bought.png` });
    for (const [part, i] of [['paint', 3], ['tint', 2], ['engine', 1], ['tires', 1]]) {
      await openPart(page, part);
      await choice(page, part, i);
      await buy(page);
    }
    await openPart(page, 'stripes');
    await choice(page, 'stripes', 2);
    await page.tap('#tones button:nth-child(4)');
    await buy(page);
    // Level 3 is not for now: the price shakes, and nothing is taken.
    await openPart(page, 'engine');
    await choice(page, 'engine', 3);
    await until(page, () => ['a', 'b'].includes(document.getElementById('price').className.split(' ').pop()));
    await leave(page);
    const after = await car(page);
    const want = { color: 12, paint: 3, stripes: 2, stripeColor: 3, tint: 2, engine: 1, tires: 1 };
    assert.deepEqual(after.on, want);
    assert.equal(after.coins, 2000 - 100 - 50 - 200 - 150 - 75);       // the first color was free
    assert.equal(after.tuned, true);
    await until(page, (key) => JSON.parse(localStorage.getItem(key))?.cars?.sports.on.tires === 1, KEY);
    await page.reload();
    const fresh = await car(page);
    assert.deepEqual([fresh.on, fresh.own, fresh.paint, fresh.coins], [want, after.own, after.paint, after.coins]);
    await play(page);
    await page.screenshot({ path: `${SHOTS}tuned-drive.png` });
    // Back to the car as it came, for nothing, and there again. A new visit starts with the cross.
    await enterGarage(page);
    assert.equal(await page.evaluate(() => document.getElementById('leave').classList.contains('done')), false);
    for (const part of ['paint', 'engine']) {
      await openPart(page, part);
      await until(page, () => document.getElementById('price').classList.contains('own'));
      await choice(page, part, 0);
      await buy(page);
      await choice(page, part, want[part]);
      await buy(page);
    }
    await leave(page);
    assert.deepEqual([(await car(page)).on, (await car(page)).coins], [want, after.coins]);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a saved game from before the tuning loads with all it had, and stays as it is until he buys', LIMIT, async () => {
  const old = { v: 1, coins: 300, color: 4, freeColorUsed: true, secrets: [true, false, false], firstFight: true };
  const init = `if (!localStorage.getItem('old-once')) { localStorage.setItem('old-once', '1'); localStorage.setItem('${KEY}', '${JSON.stringify(old)}'); }`;
  const { page, errors, close } = await open({ query: QUIET, init });
  try {
    const at = await car(page);
    assert.deepEqual([at.coins, at.on.color, at.paint, at.own.color], [300, 4, 15, 1 | 1 << 4]);
    assert.deepEqual(await page.evaluate(() => [window.__game.state.secrets, window.__game.state.freeColorUsed]), [[true, false, false], true]);
    await play(page);
    await page.waitForTimeout(3000);
    assert.deepEqual(await saved(page), old);
    await enterGarage(page);
    await openPart(page, 'tint');
    await choice(page, 'tint', 1);
    await buy(page);
    await leave(page);
    await until(page, (key) => JSON.parse(localStorage.getItem(key))?.v === 2, KEY);
    const now = await saved(page);
    assert.deepEqual([now.coins, now.color, now.freeColorUsed, now.secrets, now.firstFight, now.cars.sports.on.tint], [250, 4, true, [true, false, false], true, 1]);
    await page.reload();
    assert.deepEqual([(await car(page)).paint, (await car(page)).on.tint], [15, 1]);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('his car that he left far away stands beside the garage again, and the traffic leaves it there', LIMIT, async () => {
  const { page, errors, close } = await open({ query: QUIET.replace('traffic=0', 'traffic=3') });
  try {
    await play(page);
    await page.evaluate(() => {
      const { state } = window.__game;
      const own = state.cars[0];
      Object.assign(own, { x: -200, z: -200, y: 0, vx: 0, vz: 0, role: 'parked' });
      Object.assign(own.prev, { x: -200, z: -200, y: 0 });
      const player = state.players[0];
      Object.assign(player, { driving: false, x: 120, z: 100, y: 0.15, view: 0, heading: 0 });
      Object.assign(player.prev, { x: 120, z: 100, y: 0.15, view: 0, heading: 0 });
    });
    await until(page, () => Math.hypot(window.__game.state.cars[0].x + 13.4, window.__game.state.cars[0].z - 69) < 0.5);
    assert.equal(await page.evaluate(() => window.__game.state.cars[0].on), true);
    // He walks to the garage and finds it there.
    await page.evaluate(() => {
      const player = window.__game.state.players[0];
      Object.assign(player, { x: -10.5, z: 75, view: Math.PI, heading: Math.PI });
      Object.assign(player.prev, { x: -10.5, z: 75, view: Math.PI, heading: Math.PI });
    });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}own-car-home.png` });
    assert.equal(await page.evaluate(() => window.__game.state.cars[0].on), true);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

});
