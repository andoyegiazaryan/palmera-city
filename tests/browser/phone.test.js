// The phone and its codes in the running game. Nothing here depends on how fast the computer is: the tests wait
// for the thing itself.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { open, SHOTS } from './helpers.js';

const query = (lang = 'en') => `?test=1&lang=${lang}&quality=standard&traffic=0&people=0&drones=0&police=0&thieves=0`;
const SIZES = [
  { width: 896, height: 414, lang: 'en', notch: ':root{--left:48px;--right:48px;--bottom:21px}' },
  { width: 667, height: 375, lang: 'ru' },
  { width: 800, height: 360, lang: 'hy' },
];
const LIMIT = { timeout: 240000 };                         // for one test: nothing in the page waits for ever

const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 45000 });
const on = (page, name) => page.waitForSelector(`body[data-screen="${name}"]`, { timeout: 45000 });
const screen = (page) => page.getAttribute('body', 'data-screen');
const digits = (page) => page.$$eval('#digits i', (slots) => slots.map((slot) => slot.textContent).join(''));
const press = async (page, code) => { for (const digit of code) await page.tap(`#keys [data-digit="${digit}"]`); };
async function dial(page, code) {
  await page.tap('#phone');
  await on(page, 'phone');
  await press(page, code);
  await page.tap('#call');
}
async function game(options, { notch } = {}) {
  const g = await open(options);
  if (notch) await g.page.addStyleTag({ content: notch });
  await g.page.tap('#play');
  await on(g.page, 'playing');
  return g;
}
// The boxes of what is seen of these, on the screen.
const boxes = (page, selectors) => page.evaluate((all) => all.flatMap((selector) => [...document.querySelectorAll(selector)]
  .filter((el) => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width)
  .map((el) => { const r = el.getBoundingClientRect(); return { selector, left: r.left, top: r.top, right: r.right, bottom: r.bottom }; })), selectors);
const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
// A finger in the middle of it would touch it, and nothing else that lies over it.
const onTop = (page, selector) => page.$eval(selector, (el) => {
  const r = el.getBoundingClientRect();
  return el.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2));
});

// Each test has its own browser, so they can run side by side.
describe('the phone', { concurrency: 2 }, () => {

test('on small and notched phones: its button is apart from all others, and its keys are big and on the screen', LIMIT, async () => {
  for (const { width, height, lang, notch } of SIZES) {
    const { page, errors, close } = await game({ query: query(lang), viewport: { width, height } }, { notch });
    try {
      const size = `${width}x${height}`;
      // All that can be at the top at once: stars, many coins, both codes and every button.
      await page.evaluate(() => {
        const { state } = window.__game;
        state.coins = 99999;
        state.cheats.jump = state.cheats.giant = true;
        Object.assign(state.chaos, { stars: 5, points: 150, since: state.time });
      });
      await until(page, () => document.querySelectorAll('#codes i.on').length === 2);
      const [phone] = await boxes(page, ['#phone']);
      assert.ok(phone.right - phone.left >= 44, size);
      assert.ok(await onTop(page, '#phone'), `${size}: something lies over the phone`);
      const others = await boxes(page, ['#minimap', '#coins', '#stars', '#pause', '#swap', '#codes i', '#exit', '#jump', '.pedal']);
      assert.ok(others.length > 6, size);
      for (const other of others) assert.ok(apart(phone, other), `${size}: the phone covers ${other.selector}`);
      for (const code of await boxes(page, ['#codes i'])) for (const other of await boxes(page, ['#minimap', '#coins', '#stars', '#pause'])) {
        assert.ok(apart(code, other), `${size}: a code icon covers ${other.selector}`);
      }
      await page.tap('#phone');
      await on(page, 'phone');
      const keys = await boxes(page, ['#keys button', '#hang-up']);
      assert.equal(keys.length, 13, size);
      const safe = await page.evaluate(() => Object.fromEntries(['left', 'right', 'top', 'bottom'].map((side) => [side, parseFloat(getComputedStyle(document.getElementById('dial'))[`padding${side[0].toUpperCase()}${side.slice(1)}`])])));
      for (const key of keys) {
        assert.ok(key.right - key.left >= 64 && key.bottom - key.top >= 64, `${size}: a small key`);
        assert.ok(key.left >= safe.left && key.right <= width - safe.right && key.top >= safe.top && key.bottom <= height - safe.bottom, `${size}: a key at the edge`);
      }
      for (const [i, a] of keys.entries()) for (const b of keys.slice(i + 1)) assert.ok(apart(a, b), size);
      for (const selector of ['#pause', '#hang-up', '#call', '#erase']) assert.ok(await onTop(page, selector), `${size}: ${selector} is covered`);
      await press(page, '99');
      await page.screenshot({ path: `${SHOTS}test-phone-${size}.png` });
      assert.deepEqual(errors, []);
    } finally { await close(); }
  }
});

test('a right code closes it and does its work, a wrong one says so, and the game stands meanwhile', LIMIT, async () => {
  const { page, errors, close } = await game({ query: query() });
  try {
    await page.tap('#phone');
    await on(page, 'phone');
    const time = () => page.evaluate(() => window.__game.state.time);
    const before = await time();
    await page.waitForTimeout(600);
    assert.equal(await time(), before, 'the game stands');
    await press(page, '12345');
    assert.equal(await digits(page), '1234');                // a fifth digit is not taken
    await page.tap('#erase');
    assert.equal(await digits(page), '123');
    await press(page, '4');
    await page.tap('#call');
    assert.equal(await page.isVisible('#wrong'), true);
    assert.equal(await page.textContent('#wrong'), 'Wrong code');
    assert.equal(await screen(page), 'phone');
    await until(page, () => !document.getElementById('digits').textContent);
    assert.equal(await page.isVisible('#wrong'), false);
    await page.tap('#call');                                 // nothing typed: nothing happens
    assert.equal(await page.isVisible('#wrong'), false);
    await press(page, '1111');
    await page.tap('#call');
    await on(page, 'playing');
    assert.equal(await page.getAttribute('#flash', 'class'), 'a');
    await until(page, () => window.__game.state.cheats.jump && document.getElementById('code-jump').classList.contains('on'));
    await until(page, () => !document.getElementById('flash').hasAttribute('class'));       // one flash, and over
    await dial(page, '1111');
    await on(page, 'playing');
    await until(page, () => !window.__game.state.cheats.jump && !document.getElementById('code-jump').classList.contains('on'));
    // The red button: back, with nothing done.
    await page.tap('#phone');
    await on(page, 'phone');
    await press(page, '22');
    await page.tap('#hang-up');
    await on(page, 'playing');
    await page.tap('#phone');
    assert.equal(await digits(page), '');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('pause and another app never keep him on it, and turning the phone leaves it as it is', LIMIT, async () => {
  const { page, errors, close } = await game({ query: query() });
  try {
    const leave = {
      pause: () => page.tap('#pause'),
      app: () => page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
        delete document.hidden;
      }),
    };
    for (const [name, go] of Object.entries(leave)) {
      await page.tap('#phone');
      await on(page, 'phone');
      await press(page, '22');
      await go();
      await on(page, 'paused');
      assert.equal(await page.isVisible('#dial'), false, name);
      await page.tap('#continue');
      await on(page, 'playing');
      assert.equal(await page.isVisible('#phone'), true, name);
      await page.tap('#phone');
      assert.equal(await digits(page), '', name);
      await page.tap('#hang-up');
      await on(page, 'playing');
    }
    // Turned upright and back again he is still on it, with what he typed.
    await page.tap('#phone');
    await on(page, 'phone');
    await press(page, '22');
    for (const viewport of [{ width: 414, height: 896 }, { width: 896, height: 414 }]) {
      await page.setViewportSize(viewport);
      await until(page, (width) => Math.round(document.body.getBoundingClientRect().width) === width, viewport.width);
      assert.equal(await screen(page), 'phone');
      assert.equal(await digits(page), '22');
      assert.ok(await onTop(page, '#call'));
    }
    await page.tap('#hang-up');
    await on(page, 'playing');
    assert.equal(await page.evaluate(() => window.__game.state.cheats.giant), false);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('the giant car and the jump button: typed in, driven, and back to the get-out button', LIMIT, async () => {
  const { page, errors, close } = await game({ query: query() });
  try {
    await dial(page, '2222');
    await until(page, () => window.__game.state.cars[0].grow === 1);
    await dial(page, '1111');
    await until(page, () => window.__game.state.cheats.jump);
    assert.equal(await page.getAttribute('#exit', 'class'), 'pedal');       // standing: the way out
    await page.evaluate(() => { window.__game.input.gas = true; });
    await until(page, () => document.getElementById('exit').classList.contains('hop'));
    assert.equal(await page.isVisible('#exit .hop'), true);
    assert.equal(await page.isVisible('#exit .figure'), false);
    // No more than three big buttons.
    assert.deepEqual((await boxes(page, ['.pedal'])).length, 3);
    await page.screenshot({ path: `${SHOTS}test-phone-jump.png` });
    // In the air, seen by the game itself: the car leaves the ground high.
    await page.evaluate(() => { window.__game.input.actions++; });
    await until(page, () => window.__game.state.cars[0].y > 2);
    await until(page, () => !window.__game.state.cars[0].air);
    assert.equal(await page.evaluate(() => window.__game.state.players[0].driving), true);
    await page.evaluate(() => { window.__game.input.gas = false; window.__game.input.brake = true; });
    await until(page, () => !document.getElementById('exit').classList.contains('hop'));
    assert.equal(await page.isVisible('#exit .figure'), true);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('3333 takes the stars, and in the garage there is no phone', LIMIT, async () => {
  const { page, errors, close } = await game({ query: query() });
  try {
    await page.evaluate(() => { const { state } = window.__game; Object.assign(state.chaos, { stars: 3, points: 60, since: state.time }); });
    await dial(page, '3333');
    await on(page, 'playing');
    await until(page, () => window.__game.state.chaos.stars === 0);
    await page.evaluate(() => {
      const car = window.__game.state.cars[0];
      Object.assign(car, { x: -8.7, y: 0.15, z: 58.5, heading: 0, vx: 0, vz: 0 });
      Object.assign(car.prev, { x: car.x, y: car.y, z: car.z, heading: car.heading });
    });
    await until(page, () => document.getElementById('exit').classList.contains('paint'));
    await page.evaluate(() => { window.__game.input.actions++; });
    await until(page, () => document.body.classList.contains('in-garage'));
    assert.equal(await page.isVisible('#phone'), false);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

});
