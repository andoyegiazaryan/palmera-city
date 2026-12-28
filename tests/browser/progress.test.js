// Coins and saving in the running game. Nothing here depends on how fast the computer is: the tests wait
// for the thing itself, and where time matters it is the game's own time.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { open, SHOTS } from './helpers.js';

const QUIET = '?test=1&lang=en&quality=standard&traffic=0&people=0&drones=0&police=0&thieves=0';
const KEY = 'palmera-city.progress';
const SIZES = [
  { width: 896, height: 414, lang: 'en', notch: ':root{--left:48px;--right:48px;--bottom:21px}' },
  { width: 667, height: 375, lang: 'ru' },
  { width: 800, height: 360, lang: 'hy' },
];

const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 45000 });
const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
const coins = (page) => page.evaluate(() => window.__game.state.coins);
const counter = (page) => page.textContent('#coins b');
const set = (page, value) => page.evaluate((n) => { window.__game.state.coins = n; }, value);

async function play(page) {
  await page.tap('#play');
  await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
}
// The player's car drives into a cone.
async function smash(page) {
  const before = await coins(page);
  await page.evaluate(() => {
    const { state } = window.__game;
    const car = state.cars[0];
    const cone = state.smash.find((s) => s.kind === 'cone' && s.away < 0);
    Object.assign(car, { x: cone.x - 3, y: cone.y, z: cone.z, heading: Math.PI / 2, vx: 12, vz: 0 });
    Object.assign(car.prev, { x: car.x, y: car.y, z: car.z, heading: car.heading });
  });
  await until(page, (n) => window.__game.state.coins > n, before);
}
// A save that is there before the game starts, only at the first load.
const withSave = (text) => `if (!sessionStorage.getItem('set')) { sessionStorage.setItem('set', '1'); localStorage.setItem('${KEY}', ${JSON.stringify(text)}); }`;

// Each test has its own browser, so they can run side by side.
describe('coins and saving', { concurrency: 3 }, () => {

test('smashing a cone gives coins, and they are still there after a reload', async () => {
  const { page, errors, close } = await open({ query: QUIET });
  try {
    assert.equal(await page.isVisible('#coins'), false);                     // not on the start screen
    await play(page);
    await until(page, () => document.querySelector('#coins b').textContent === '0');
    assert.equal(await saved(page), null);                                   // nothing happened, nothing written
    await smash(page);
    const got = await coins(page);
    await until(page, (n) => document.querySelector('#coins b').textContent === String(n), got);
    await until(page, () => /^\+\d+$/.test(document.getElementById('gain').textContent));
    // Written by itself, a moment later.
    await until(page, ([key, n]) => JSON.parse(localStorage.getItem(key))?.coins >= n, [KEY, got]);
    await page.tap('#pause');
    const last = await coins(page);
    assert.equal((await saved(page)).coins, last);
    await page.reload();
    assert.equal(await coins(page), last);
    await play(page);
    await until(page, (n) => document.querySelector('#coins b').textContent === String(n), last);
    assert.equal(await page.getAttribute('#gain', 'class'), null);           // saved coins do not fly in again
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a gain flies to the number, many small ones do not fill the screen, and a loss makes it red for a moment', async () => {
  const { page, errors, close } = await open({ query: QUIET });
  try {
    await play(page);
    await until(page, () => document.querySelector('#coins b').textContent === '0');
    await set(page, 20);
    await until(page, () => document.getElementById('gain').textContent === '+20');
    // A coin in every picture for a while: a new "+" starts only when the last one has arrived.
    const flights = await page.evaluate(() => new Promise((done) => {
      const { state } = window.__game;
      const gain = document.getElementById('gain');
      let starts = 0;
      new MutationObserver(() => { if (gain.className) starts++; }).observe(gain, { attributes: true, attributeFilter: ['class'] });
      const began = state.time;
      let left = 60;
      const next = () => {
        if (left--) { state.coins++; requestAnimationFrame(next); } else requestAnimationFrame(() => done({ starts, seconds: state.time - began }));
      };
      next();
    }));
    assert.ok(flights.starts <= flights.seconds / 0.7 + 2, `${flights.starts} flights in ${flights.seconds} s`);
    await until(page, () => document.querySelector('#coins b').textContent === '80');
    // A "+" that has arrived is put away, so it does not fly again after a pause.
    await until(page, () => !document.getElementById('gain').className);
    await page.tap('#pause');
    await page.tap('#continue');
    assert.equal(await page.evaluate(() => document.getElementById('gain').getAnimations().length), 0);
    await set(page, 72);
    await until(page, () => document.getElementById('coins').classList.contains('lost'));
    await until(page, () => !document.getElementById('coins').classList.contains('lost'));
    assert.equal(await counter(page), '72');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a coin in the very picture in which a "+" arrives starts a new "+", which arrives too', async () => {
  const { page, errors, close } = await open({ query: QUIET });
  try {
    await play(page);
    await until(page, () => document.querySelector('#coins b').textContent === '0');
    // Twice, because the two names of the move take turns.
    for (let i = 0; i < 2; i++) {
      const arrived = await page.evaluate(() => new Promise((done) => {
        const { state } = window.__game;
        const gain = document.getElementById('gain');
        const grant = () => {
          state.time += 1;                              // by the game's time the last flight is over, too
          state.coins++;
        };
        // This runs after the game's own listener, and before the game draws this picture.
        gain.addEventListener('animationend', () => {
          grant();
          const late = setTimeout(() => done(false), 15000);
          gain.addEventListener('animationend', () => { clearTimeout(late); done(true); }, { once: true });
        }, { once: true });
        grant();
      }));
      assert.ok(arrived, `the second "+" of round ${i + 1} never arrived`);
      assert.equal(await page.getAttribute('#gain', 'class'), null);
    }
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('written at once when the game is paused, hidden, left, updated or loses the picture', async () => {
  const { page, errors, close } = await open({ query: QUIET });
  try {
    await play(page);
    await page.tap('#pause');
    await set(page, 11);
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    assert.equal((await saved(page)).coins, 11);
    await set(page, 12);
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    assert.equal((await saved(page)).coins, 12);
    await page.evaluate(() => { delete document.hidden; });
    await page.tap('#continue');
    await set(page, 13);
    await page.tap('#pause');
    assert.equal((await saved(page)).coins, 13);
    await set(page, 14);
    await page.evaluate(() => { document.querySelector('#paused .update').hidden = false; });
    await Promise.all([page.waitForEvent('load'), page.tap('#paused .update')]);
    assert.equal(await coins(page), 14);
    await play(page);
    await set(page, 15);
    await Promise.all([page.waitForEvent('load'), page.evaluate(() => { setTimeout(() => document.getElementById('view').dispatchEvent(new Event('webglcontextlost'))); })]);
    assert.equal(await coins(page), 15);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('two windows of the game add up, and neither breaks the save', async () => {
  const { page, errors, close } = await open({ query: QUIET });
  try {
    const other = await page.context().newPage();
    await other.goto(page.url());
    await other.waitForFunction(() => window.__game, null, { timeout: 45000 });
    const leave = (window_) => window_.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await set(page, 30);
    await leave(page);
    await until(other, () => window.__game.state.coins === 30);
    await other.evaluate(() => { window.__game.state.coins += 5; });
    await leave(other);
    await until(page, () => window.__game.state.coins === 35);
    assert.equal((await saved(page)).coins, 35);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a broken save: the game starts with no coins and writes a good one', async () => {
  for (const [text, fought] of [['{"v":1,"coins":', false], ['{"v":1,"coins":-5,"firstFight":true}', true], ['"hello"', false]]) {
    const { page, errors, close } = await open({ query: QUIET, init: withSave(text) });
    try {
      assert.equal(await coins(page), 0, text);
      assert.equal(await page.evaluate(() => window.__game.state.fight.before), fought, text);
      await play(page);
      await smash(page);
      await page.tap('#pause');
      const now = await saved(page);
      assert.ok(now.v === 1 && now.coins > 0 && now.firstFight === fought, JSON.stringify(now));
      assert.deepEqual(errors, []);
    } finally { await close(); }
  }
});

test('a save of a later version is shown and left as it is', async () => {
  const text = '{"v":2,"coins":7,"pets":["cat"]}';
  const { page, errors, close } = await open({ query: QUIET, init: withSave(text) });
  try {
    await play(page);
    await until(page, () => document.querySelector('#coins b').textContent === '7');
    await smash(page);
    await page.tap('#pause');
    await page.reload();
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), text);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('without storage the game plays and counts as always', async () => {
  const { page, errors, close } = await open({
    query: QUIET,
    init: () => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }),
  });
  try {
    await play(page);
    await smash(page);
    const got = await coins(page);
    await until(page, (n) => document.querySelector('#coins b').textContent === String(n), got);
    await page.tap('#pause');
    await page.tap('#continue');
    assert.ok((await coins(page)) >= got);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('asks once, after the first tap, that the save is kept. A no, or no such thing, changes nothing', async () => {
  const phones = {
    no: () => Object.defineProperty(navigator, 'storage', { get: () => ({ persist: () => { window.asked = (window.asked ?? 0) + 1; return Promise.resolve(false); } }) }),
    error: () => Object.defineProperty(navigator, 'storage', { get: () => ({ persist: () => { window.asked = (window.asked ?? 0) + 1; return Promise.reject(new Error('no')); } }) }),
    missing: () => Object.defineProperty(navigator, 'storage', { get: () => undefined }),
  };
  for (const [name, init] of Object.entries(phones)) {
    const { page, errors, close } = await open({ query: QUIET, init });
    try {
      assert.equal(await page.evaluate(() => window.asked), undefined);
      await page.tap('#start [data-lang="ru"]');
      await play(page);
      await page.tap('#pause');
      await page.tap('#continue');
      assert.equal(await page.evaluate(() => window.asked), name === 'missing' ? undefined : 1, name);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  }
});

test('the counter covers nothing, also with 5 digits, a notch, stars, hearts and a weapon to change', async () => {
  for (const { width, height, lang, notch } of SIZES) {
    const { page, errors, close } = await open({ query: QUIET.replace('lang=en', `lang=${lang}`), viewport: { width, height } });
    try {
      if (notch) await page.addStyleTag({ content: notch });
      await play(page);
      await set(page, 99999);
      await until(page, () => document.querySelector('#coins b').textContent === '99999');
      const found = await page.evaluate(() => {
        for (const id of ['stars', 'hearts', 'catch', 'swap']) document.getElementById(id).classList.add('on');
        const box = (id) => document.getElementById(id).getBoundingClientRect();
        const mine = box('coins');
        const over = ['minimap', 'stars', 'hearts', 'catch', 'swap', 'pause'].filter((id) => {
          const r = box(id);
          return r.width > 0 && r.left < mine.right && r.right > mine.left && r.top < mine.bottom && r.bottom > mine.top;
        });
        const shown = ['stars', 'hearts', 'catch', 'swap', 'minimap', 'pause'].filter((id) => box(id).width > 0).length;
        // The thief's icon and the ring around a target lie above the counter.
        const after = ['.thief-icon', '#target'].every((s) => document.getElementById('coins').compareDocumentPosition(document.querySelector(s)) & Node.DOCUMENT_POSITION_FOLLOWING);
        return { over, shown, after, inside: mine.left >= 0 && mine.top >= 0 && mine.right <= innerWidth && mine.bottom <= innerHeight };
      });
      assert.deepEqual(found, { over: [], shown: 6, after: true, inside: true }, `${width}x${height}`);
      await page.screenshot({ path: `${SHOTS}coins-${width}.png` });
      assert.deepEqual(errors, []);
    } finally { await close(); }
  }
});

});
