// The turned picture on an upright phone, see src/ui/turn.js: it fills the screen, fingers land where they touch, the
// phone can be turned at any time, and nothing important is under the notch or the home bar. Nothing here depends on
// how fast the computer is: the tests wait for the thing itself. A real phone can differ: WebKit on a computer has no
// bars of its own, no status bar, no Home Screen and no real fingers.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { NOTCH, open, SHOTS, UPRIGHT } from './helpers.js';

const query = (lang = 'en') => `?test=1&lang=${lang}&quality=standard&traffic=0&people=0&drones=0&police=0&thieves=0`;
const APP = { ...UPRIGHT, notch: NOTCH, name: 'an iPhone 11 app' };
const SIZES = [
  APP,
  { width: 414, height: 715, name: 'an iPhone 11 in Safari' },
  { width: 360, height: 640, name: 'a small Android in Chrome' },
];
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const LIMIT = { timeout: 240000 };                         // for one test: nothing in the page waits for ever

const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 90000 });
const on = (page, name) => page.waitForSelector(`body[data-screen="${name}"]`, { timeout: 45000 });
async function game({ notch, ...options }, play = true) {
  const g = await open(options);
  if (notch) await g.page.addStyleTag({ content: notch });
  if (play) {
    await g.page.tap('#play');
    await on(g.page, 'playing');
  }
  return g;
}

// A point of the game, on the upright screen.
const onPhone = (viewport, x, y) => ({ x: viewport.width - y, y: x });
// The middle of something, on the screen.
const middle = (page, selector) => page.$eval(selector, (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
// One made-up finger. It goes to whatever lies under it when it comes down, as a real one does, and stays with it.
const touch = (page, type, id, point) => page.evaluate(([type, id, x, y]) => {
  window.__fingers ??= {};
  if (type === 'pointerdown') window.__fingers[id] = document.elementFromPoint(x, y).closest('[id]');
  const el = window.__fingers[id];
  el.setPointerCapture = () => {};                 // made-up fingers cannot be captured
  el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', bubbles: true, cancelable: true, clientX: x, clientY: y }));
  return el.id;
}, [type, id, point.x, point.y]);
const input = (page) => page.evaluate(() => ({ ...window.__game.input }));
const car = (page) => page.evaluate(() => { const c = window.__game.state.cars[0]; return { x: c.x, z: c.z, heading: c.heading, speed: Math.hypot(c.vx, c.vz) }; });
const walk = (page) => page.evaluate(() => {
  const s = window.__game.state;
  const c = s.cars[0];
  const p = s.players[0];
  Object.assign(p, { driving: false, x: c.x + 3, y: 0.14, z: c.z + 3, vx: 0, vz: 0 });
  Object.assign(p.prev, { x: p.x, y: p.y, z: p.z });
});
// His car stands at the curb in front of the garage.
const park = (page) => page.evaluate(() => {
  const c = window.__game.state.cars[0];
  Object.assign(c, { x: -8.7, y: 0.15, z: 58.5, heading: 0, vx: 0, vz: 0 });
  Object.assign(c.prev, { x: c.x, y: c.y, z: c.z, heading: c.heading });
});
// What is seen of these, on the screen.
const boxes = (page, selectors) => page.evaluate((all) => all.flatMap((selector) => [...document.querySelectorAll(selector)]
  .filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')
  .map((el) => { const r = el.getBoundingClientRect(); return { id: el.id || el.textContent.trim() || selector, left: r.left, top: r.top, right: r.right, bottom: r.bottom }; })), selectors);
// Texts that do not fit their box, or stand outside the screen.
const cutTexts = () => [...document.querySelectorAll('button, h1, h2, p, #version')]
  .filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && !el.closest('#guide, #credits'))
  .filter((el) => {
    const r = el.getBoundingClientRect();
    // Sticking out counts for what holds words: a button with a picture may carry a mark over its edge.
    return r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || el.textContent.trim() && el.scrollWidth > el.clientWidth + 1;
  }).map((el) => el.id || el.textContent || el.dataset.label);

// Opened from its icon, upright on an iPhone, iOS lays out a root that is fixed to the edges shorter than the screen by
// the status bar, and draws nothing below it. A computer cannot open a page from an icon and does not do this, so both
// are imitated: the rules for an app are made to hold, and the root is told to end 48 px higher, which only a fixed
// one obeys.
const fromIconOnAnIphone = (page) => page.route('**/src/ui/style.css', async (route) => {
  const response = await route.fetch();
  const rules = (await response.text()).replace(/\(display-mode: (standalone|fullscreen)\)/g, '(min-width: 1px)');
  await route.fulfill({ response, body: `${rules}\n@media (orientation: portrait) { html { bottom: 48px; } }\n` });
});

// Each test has its own browser, so they can run side by side.
describe('the turned picture', { concurrency: 2 }, () => {

test('opened from its icon on an iPhone, the game reaches the bottom of the screen', LIMIT, async () => {
  const { page, errors, close } = await game({ query: query(), viewport: APP, notch: APP.notch, before: fromIconOnAnIphone });
  try {
    const found = await page.evaluate(() => {
      const canvas = document.getElementById('view');
      return {
        imitated: getComputedStyle(document.documentElement).bottom,
        game: [canvas.clientWidth, canvas.clientHeight],
        lowest: Math.round(document.body.getBoundingClientRect().bottom),
        touchable: Boolean(document.elementFromPoint(innerWidth / 2, innerHeight - 1)?.closest('body')),
      };
    });
    assert.deepEqual(found, { imitated: '48px', game: [APP.height, APP.width], lowest: APP.height, touchable: true });
    // The right side of the game, down on the phone, still keeps clear of the home bar.
    const [gas] = await boxes(page, ['#gas']);
    assert.ok(gas.bottom <= APP.height - 34 && gas.bottom > APP.height - 90, `gas ends at ${gas.bottom}`);
    assert.equal(await touch(page, 'pointerdown', 1, await middle(page, '#gas')), 'gas');
    assert.equal((await input(page)).gas, true);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

for (const size of SIZES) {
  test(`${size.name} (${size.width}x${size.height}): the game is turned, fills the screen and draws as many pixels`, LIMIT, async () => {
    const { page, errors, close } = await game({ query: query(), viewport: size, notch: size.notch });
    try {
      const found = await page.evaluate(() => {
        const r = document.body.getBoundingClientRect();
        const canvas = document.getElementById('view');
        const root = document.documentElement;
        return {
          page: [r.left, r.top, r.width, r.height].map(Math.round),
          game: [canvas.clientWidth, canvas.clientHeight],
          drawn: [canvas.width, canvas.height],
          aspect: window.__game.view.camera.aspect.toFixed(4),
          scrolls: [root.scrollWidth > root.clientWidth, root.scrollHeight > root.clientHeight],
          root: getComputedStyle(root).position,           // in a browser tab it stays fixed, under no bar
        };
      });
      const { width, height } = size;
      assert.deepEqual(found, {
        page: [0, 0, width, height], game: [height, width], drawn: [height * 2, width * 2],
        aspect: (height / width).toFixed(4), scrolls: [false, false], root: 'fixed',
      });
      // The top of the game is at the right edge of the phone, its left at the top of the phone.
      const [pause] = await boxes(page, ['#pause']);
      const [map] = await boxes(page, ['#minimap']);
      assert.ok(map.right > width - 140 && map.top < 140, `the map is at ${map.right}, ${map.top}`);
      assert.ok(pause.right > width - 140 && pause.bottom > height - 140, `pause is at ${pause.right}, ${pause.bottom}`);
      // Something ahead of the car is in the middle of the game, not of the upright screen.
      await page.waitForTimeout(500);
      const ahead = await page.evaluate(() => {
        const { state, view } = window.__game;
        const c = state.cars[0];
        return view.locate({ x: c.x + Math.sin(c.heading) * 20, y: 1, z: c.z + Math.cos(c.heading) * 20 }, 1, {});
      });
      assert.ok(ahead.seen && Math.abs(ahead.x - height / 2) < height * 0.06 && ahead.y > 0 && ahead.y < width, JSON.stringify(ahead));
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test(`${size.name}: gas and steering work together, with two fingers`, LIMIT, async () => {
    const { page, errors, close } = await game({ query: query(), viewport: size, notch: size.notch });
    try {
      const start = await car(page);
      const thumb = onPhone(size, size.height * 0.2, size.width * 0.72);
      assert.equal(await touch(page, 'pointerdown', 1, thumb), 'steer-zone');
      // The steering comes up where the thumb is.
      const base = await middle(page, '#steer');
      assert.ok(Math.hypot(base.x - thumb.x, base.y - thumb.y) < 1, `the steering is at ${base.x}, ${base.y}`);
      // To the right in the game is down on the phone.
      await touch(page, 'pointermove', 1, { x: thumb.x, y: thumb.y + 80 });
      assert.equal(await touch(page, 'pointerdown', 2, await middle(page, '#gas')), 'gas');
      const now = await input(page);
      assert.deepEqual([now.steer, now.gas, now.brake], [1, true, false]);
      await until(page, (from) => {
        const c = window.__game.state.cars[0];
        return Math.hypot(c.x - from.x, c.z - from.z) > 6 && Math.abs(c.heading - from.heading) > 0.15;
      }, start);
      await touch(page, 'pointerup', 1, thumb);
      await touch(page, 'pointerup', 2, thumb);
      const after = await input(page);
      assert.deepEqual([after.steer, after.gas], [0, false]);
      assert.equal(await page.$$eval('.pedal.held', (list) => list.length), 0);
      // To the left too, and up or down the game steers nothing.
      await touch(page, 'pointerdown', 3, thumb);
      await touch(page, 'pointermove', 3, { x: thumb.x, y: thumb.y - 80 });
      assert.equal((await input(page)).steer, -1);
      await touch(page, 'pointermove', 3, { x: thumb.x + 60, y: thumb.y });
      assert.equal((await input(page)).steer, 0);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
}

test('dragging turns the camera the right way, also from the shoot button, and the thumb walks', LIMIT, async () => {
  const { page, errors, close } = await game({ query: query(), viewport: APP, notch: APP.notch });
  try {
    // All in one go: the next picture would take the turn away again.
    const drag = (selector, dx, dy) => page.evaluate(([selector, dx, dy]) => {
      const el = document.querySelector(selector);
      el.setPointerCapture = () => {};
      const r = el.getBoundingClientRect();
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      const send = (type, px, py) => el.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'touch', bubbles: true, clientX: px, clientY: py }));
      const { input } = window.__game;
      send('pointerdown', x, y);
      input.turned = 0;
      send('pointermove', x + dx, y + dy);
      const turned = input.turned;
      send('pointerup', x + dx, y + dy);
      input.turned = 0;
      return turned;
    }, [selector, dx, dy]);
    assert.equal(await drag('#look-zone', 0, 90), 90);                        // to the right in the game
    assert.equal(await drag('#look-zone', 0, -90), -90);
    assert.equal(await drag('#look-zone', 90, 0), 0);                         // up and down turns nothing
    await walk(page);
    await page.waitForSelector('#fire', { state: 'visible' });
    assert.equal(await drag('#fire', 0, 70), 70);
    const thumb = onPhone(APP, APP.height * 0.2, APP.width * 0.7);
    assert.equal(await touch(page, 'pointerdown', 1, thumb), 'steer-zone');
    const moved = async (dx, dy) => {
      await touch(page, 'pointermove', 1, { x: thumb.x + dx, y: thumb.y + dy });
      const { moveX, moveY } = await input(page);
      return [moveX, moveY].map((v) => Math.round(v * 100) / 100 + 0);
    };
    assert.deepEqual(await moved(80, 0), [0, 1]);                             // towards the top of the game: forward
    assert.deepEqual(await moved(0, 80), [1, 0]);
    assert.deepEqual(await moved(-80, 0), [0, -1]);
    assert.deepEqual(await moved(0, -80), [-1, 0]);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('the keypad, the pause menu and the full map hit the right buttons', LIMIT, async () => {
  for (const size of [APP, SIZES[2]]) {
    const { page, errors, close } = await game({ query: query(), viewport: size, notch: size.notch });
    try {
      const digits = () => page.$$eval('#digits i', (slots) => slots.map((slot) => slot.textContent).join(''));
      await page.tap('#phone');
      await on(page, 'phone');
      for (const digit of '2358') await page.tap(`#keys [data-digit="${digit}"]`);
      assert.equal(await digits(), '2358');
      await page.tap('#erase');
      assert.equal(await digits(), '235');
      await page.tap('#hang-up');
      await on(page, 'playing');
      await page.tap('#phone');
      for (const digit of '2222') await page.tap(`#keys [data-digit="${digit}"]`);
      await page.tap('#call');
      await on(page, 'playing');
      assert.equal(await page.evaluate(() => window.__game.state.cheats.giant), true);

      await page.tap('#pause');
      await on(page, 'paused');
      // The whole city, to the right of the menu in the game: below it on the phone.
      const drawn = await page.evaluate(() => {
        const map = document.getElementById('map');
        const colors = new Set();
        const pixels = map.getContext('2d').getImageData(0, 0, map.width, map.height).data;
        for (let i = 0; i < pixels.length; i += 4 * 97) colors.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]);
        const r = map.getBoundingClientRect();
        return {
          sharp: map.width === map.offsetWidth * 2 && map.height === map.offsetHeight * 2,
          painted: colors.size > 8,
          onScreen: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
          wide: map.offsetWidth,
        };
      });
      assert.ok(drawn.sharp && drawn.painted && drawn.onScreen && drawn.wide > 100, JSON.stringify(drawn));
      await page.tap('[data-quality="high"]');
      assert.equal(await page.evaluate(() => window.__game.view.stats().quality), 'high');
      await page.tap('#sound');
      assert.equal(await page.getAttribute('#sound', 'aria-pressed'), 'false');
      await page.tap('#paused [data-person="boy"]');
      assert.equal(await page.getAttribute('#paused [data-person="boy"]', 'aria-pressed'), 'true');
      await page.tap('#paused [data-lang="ru"]');
      assert.equal(await page.evaluate(() => document.documentElement.lang), 'ru');
      await page.tap('#continue');
      await on(page, 'playing');
      assert.deepEqual(errors, []);
    } finally { await close(); }
  }
});

test('in the garage the colors, the check and the cross are hit', LIMIT, async () => {
  const { page, errors, close } = await game({ query: query(), viewport: APP, notch: APP.notch });
  try {
    await page.evaluate(() => { window.__game.state.coins = 9999; });
    const enter = async () => {
      await park(page);
      await until(page, () => document.getElementById('exit').classList.contains('paint'));
      const can = await middle(page, '#exit');
      assert.equal(await touch(page, 'pointerdown', 5, can), 'exit');
      await touch(page, 'pointerup', 5, can);
      await until(page, () => window.__game.state.garage.phase === 'choose');
      await page.waitForSelector('#buy');
    };
    const outside = () => until(page, () => window.__game.state.garage.phase === 'off' && !document.body.classList.contains('in-garage'));
    const pressed = () => page.$$eval('#colors button', (list) => list.findIndex((b) => b.getAttribute('aria-pressed') === 'true'));
    await enter();
    await page.tap('#colors button:nth-child(8)');
    await until(page, () => document.querySelector('#colors button:nth-child(8)').getAttribute('aria-pressed') === 'true');
    await page.tap('#colors button:nth-child(1)');
    await until(page, () => document.querySelector('#colors button:nth-child(1)').getAttribute('aria-pressed') === 'true');
    assert.equal(await pressed(), 0);
    await page.tap('#leave');
    await outside();
    assert.equal(await page.evaluate(() => window.__game.state.tuning.own.color), 1);       // only the red that he has
    // Away and back again, and this time he buys.
    await page.evaluate(() => { const c = window.__game.state.cars[0]; Object.assign(c, { z: 20, vx: 0, vz: 0 }); c.prev.z = 20; });
    await until(page, () => !document.getElementById('exit').classList.contains('paint'));
    await enter();
    await page.tap('#colors button:nth-child(5)');
    await page.tap('#buy');
    await until(page, () => window.__game.state.garage.bought === 1);
    await page.tap('#buy');                                                     // nothing new: out
    await outside();
    assert.equal(await page.evaluate(() => window.__game.state.tuning.on.color), 4);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('turning the phone while driving: no pause, the car drives on, no button stays held', LIMIT, async () => {
  const landscape = { width: 896, height: 414 };
  const { page, errors, close } = await game({ query: query(), viewport: landscape });
  try {
    const held = () => page.$$eval('.pedal.held, #steer.active', (list) => list.map((el) => el.id));
    const turnTo = async (viewport) => {
      await page.setViewportSize(viewport);
      const wide = Math.max(viewport.width, viewport.height);
      await until(page, ([w, wide]) => document.getElementById('view').width === wide * 2 && Math.round(document.body.getBoundingClientRect().width) === w, [viewport.width, wide]);
    };
    for (const next of [UPRIGHT, landscape, { width: 414, height: 715 }, landscape]) {
      await touch(page, 'pointerdown', 1, await middle(page, '#steer-zone'));
      await touch(page, 'pointerdown', 2, await middle(page, '#gas'));
      await until(page, () => { const c = window.__game.state.cars[0]; return Math.hypot(c.vx, c.vz) > 4; });
      const before = await page.evaluate(() => window.__game.state.time);
      await turnTo(next);
      await until(page, () => !window.__game.input.gas);
      assert.deepEqual(await held(), []);
      assert.equal(await page.getAttribute('body', 'data-screen'), 'playing');
      await until(page, (time) => window.__game.state.time > time + 0.3, before);
      assert.ok((await car(page)).speed > 1, 'the car rolls on');
      // The fingers that were down may still move and lift: nothing comes of it.
      await touch(page, 'pointermove', 1, { x: 40, y: 40 });
      await touch(page, 'pointerup', 1, { x: 40, y: 40 });
      await touch(page, 'pointerup', 2, { x: 40, y: 40 });
      const after = await input(page);
      assert.deepEqual([after.steer, after.gas, after.brake], [0, false, false]);
      assert.deepEqual(await held(), []);
    }
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('turned while it stands still: still paused, the picture and the map are drawn again', LIMIT, async () => {
  const { page, errors, close } = await game({ query: query(), viewport: { width: 844, height: 390 } });
  try {
    await page.tap('#pause');
    await on(page, 'paused');
    await page.evaluate(() => {
      const { view } = window.__game;
      const draw = view.draw.bind(view);
      window.__drawn = 0;
      view.draw = (...args) => { window.__drawn++; draw(...args); };
    });
    const mapWide = () => page.evaluate(() => document.getElementById('map').width);
    const before = await mapWide();
    await page.setViewportSize({ width: 414, height: 896 });
    await until(page, () => window.__drawn > 0 && document.getElementById('view').width === 1792);
    await until(page, () => { const map = document.getElementById('map'); return map.width === map.offsetWidth * 2; });
    assert.notEqual(await mapWide(), before);
    assert.equal(await page.getAttribute('body', 'data-screen'), 'paused');
    await page.tap('#continue');
    await on(page, 'playing');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('on an iPhone 11 held upright nothing is under the notch or the home bar, and no button is where Safari swipes back', LIMIT, async () => {
  for (const lang of ['hy', 'ru']) {
    const { page, errors, close } = await game({ query: query(lang), viewport: APP, userAgent: SAFARI }, false);
    try {
      await page.addStyleTag({ content: NOTCH });
      await page.waitForLoadState('networkidle');
      const clear = async (when, selectors, touched) => {
        const list = await boxes(page, selectors);
        assert.ok(list.length >= selectors.length, `${when}: ${list.map((b) => b.id)}`);
        for (const b of list) {
          // Upright: the notch and the status bar take the top 48, the home bar the bottom 34.
          assert.ok(b.left >= -0.5 && b.right <= APP.width + 0.5 && b.top >= 47.5 && b.bottom <= APP.height - 33.5,
            `${when}: ${b.id} is at ${[b.left, b.top, b.right, b.bottom].map(Math.round)}`);
          if (touched) assert.ok(b.left >= 23.5 && b.right <= APP.width - 23.5, `${when}: ${b.id} is at the edge, ${Math.round(b.left)} to ${Math.round(b.right)}`);
        }
      };
      await page.evaluate(() => { document.querySelector('#start .update').hidden = false; });
      await clear('start', ['#play', '#start .update', '#start .languages button', '#start .people button', '#home-add'], true);
      await page.tap('#play');
      await on(page, 'playing');
      await page.evaluate(() => {
        const { state } = window.__game;
        state.coins = 99999;
        state.cheats.jump = state.cheats.giant = true;
        Object.assign(state.chaos, { stars: 5, points: 150, since: state.time });
      });
      await until(page, () => document.querySelectorAll('#codes i.on').length === 2);
      await clear('driving, what is seen', ['#minimap', '#coins', '#stars', '#codes i'], false);
      await clear('driving, what is touched', ['#pause', '#phone', '#gas', '#brake', '#exit', '#steer', '#steer-zone', '#look-zone'], true);
      await walk(page);
      await page.waitForSelector('#fire', { state: 'visible' });
      await page.waitForSelector('#swap', { state: 'visible' });
      await clear('walking', ['#swap', '#fire', '#jump', '#steer', '#steer-zone', '#look-zone'], true);
      await page.tap('#phone');
      await on(page, 'phone');
      await clear('the phone', ['#pause', '#digits', '#hang-up', '#keys button'], true);
      await page.tap('#hang-up');
      await page.tap('#pause');
      await on(page, 'paused');
      await clear('pause', ['#pause-title', '#aim-open', '#continue', '#paused .people button', '#paused .languages button', '#sound', '#quality button', '#map', '#version', '#credits-open'], true);
      await page.tap('#continue');
      await page.evaluate(() => { const { state } = window.__game; Object.assign(state.chaos, { stars: 0, points: 0 }); Object.assign(state.players[0], { driving: true }); state.freeColorUsed = true; });
      await park(page);
      await until(page, () => document.getElementById('exit').classList.contains('paint'));
      const can = await middle(page, '#exit');
      await touch(page, 'pointerdown', 5, can);
      await touch(page, 'pointerup', 5, can);
      await page.waitForSelector('#buy');
      await page.tap('#colors button:nth-child(3)');
      await until(page, () => document.querySelector('#price b').textContent === '50');
      await page.waitForTimeout(400);
      await clear('the garage', ['#parts button', '#colors button', '#leave', '#buy', '#price', '#pause', '#coins'], true);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  }
});

// Pictures to look at, of every screen, upright and in each language. Cut texts fail the test.
for (const lang of ['hy', 'ru', 'en']) {
  for (const size of [APP, SIZES[2]]) {
    test(`pictures of ${size.name} (${lang}), and no text is cut`, LIMIT, async () => {
      const { page, errors, close } = await game({ query: query(lang), viewport: size, userAgent: SAFARI, notch: size.notch }, false);
      try {
        const shot = async (name) => {
          await page.screenshot({ path: `${SHOTS}upright-${name}-${size.width}-${lang}.png` });
          assert.deepEqual(await page.evaluate(cutTexts), [], name);
        };
        await page.waitForLoadState('networkidle');
        await page.evaluate(() => { document.querySelector('#start .update').hidden = false; });
        await shot('start');
        const [update] = await boxes(page, ['#start .update']);
        const circle = await page.$eval('#play .track', (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; });
        assert.ok(update.right <= circle.left || circle.right <= update.left || update.bottom <= circle.top || circle.bottom <= update.top, 'the update button lies on Play');
        // While the city loads, and when it could not.
        await page.evaluate(() => {
          const play = document.getElementById('play');
          play.style.setProperty('--progress', '0.6');
          play.classList.add('waiting');
          document.getElementById('load-error').hidden = false;
          document.querySelector('#start .update').hidden = true;
        });
        await shot('loading');
        await page.evaluate(() => {
          document.getElementById('play').classList.remove('waiting');
          document.getElementById('load-error').hidden = true;
        });
        // The guide stays upright: its texts run across the phone and none is wider than its card.
        await page.tap('#home-add');
        for (const system of ['ios', 'android']) {
          await page.tap(`[data-system="${system}"]`);
          await page.screenshot({ path: `${SHOTS}upright-guide-${system}-${size.width}-${lang}.png` });
          assert.deepEqual(await page.$$eval(`#guide h2, #guide button, #guide-${system} p, #guide-${system} .name`, (list) => list
            .filter((el) => el.getClientRects().length)
            .filter((el) => { const r = el.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0; })
            .map((el) => el.id || el.textContent)), [], system);
        }
        await page.tap('#guide-close');
        await page.tap('#play');
        await on(page, 'playing');
        await page.waitForTimeout(800);
        await shot('driving');
        await page.tap('#phone');
        await on(page, 'phone');
        for (const digit of '12') await page.tap(`#keys [data-digit="${digit}"]`);
        await shot('phone');
        for (const digit of '34') await page.tap(`#keys [data-digit="${digit}"]`);
        await page.tap('#call');
        await page.waitForSelector('#wrong.on');
        await shot('wrong-code');
        await page.tap('#hang-up');
        await page.tap('#pause');
        await on(page, 'paused');
        await page.evaluate(() => { document.querySelector('#paused .update').hidden = false; });
        await shot('pause');
        await page.tap('#credits-open');
        await shot('credits');
        await page.tap('#credits-open');
        // Holding the version number opens the panel for the owner.
        await touch(page, 'pointerdown', 6, await middle(page, '#version'));
        await page.waitForSelector('#debug', { state: 'visible' });
        await touch(page, 'pointerup', 6, await middle(page, '#version'));
        assert.match(await page.textContent('#debug'), new RegExp(`game: ${size.height} x ${size.width}, turned`));
        await page.screenshot({ path: `${SHOTS}upright-debug-${size.width}-${lang}.png` });
        await page.tap('#debug');
        await page.tap('#continue');
        for (const id of ['banner', 'caught', 'pizza-start', 'pizza-done', 'pizza-late']) {
          await page.evaluate((id) => {
            for (const el of document.querySelectorAll('#banner, #caught, .pizza-text')) el.classList.toggle('on', el.id === id);
            document.body.classList.toggle('delivering', id.startsWith('pizza'));
          }, id);
          await shot(id);
        }
        await page.evaluate(() => {
          for (const el of document.querySelectorAll('#banner, #caught, .pizza-text')) el.classList.remove('on');
          document.body.classList.remove('delivering');
        });
        await walk(page);
        await page.waitForSelector('#fire', { state: 'visible' });
        await page.waitForTimeout(800);
        await shot('walking');
        await page.evaluate(() => { const { state } = window.__game; Object.assign(state.players[0], { driving: true }); state.freeColorUsed = true; });
        await park(page);
        await until(page, () => document.getElementById('exit').classList.contains('paint'));
        const can = await middle(page, '#exit');
        await touch(page, 'pointerdown', 5, can);
        await touch(page, 'pointerup', 5, can);
        await page.waitForSelector('#buy');
        await page.waitForTimeout(800);
        await shot('garage');
        assert.deepEqual(errors, []);
      } finally { await close(); }
    });
  }
}

});
