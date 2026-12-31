// The player's own aim mark: chosen in the pause menu, drawn on the target, kept, and clear on the small screens.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { COLORS, SHAPES } from '../../src/data/aim.js';
import en from '../../src/i18n/en.js';
import hy from '../../src/i18n/hy.js';
import ru from '../../src/i18n/ru.js';
import { finger, NOTCH, open, openReady, SHOTS, UPRIGHT } from './helpers.js';

const texts = { en, hy, ru };
const PICTURE = 'aim-drone-1.webp';
const QUIET = 'test=1&quality=standard&traffic=0&people=0&police=0&thieves=0';
const LIMIT = { timeout: 240000 };
const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 90000 });
const on = (page, name) => page.waitForSelector(`body[data-screen="${name}"]`, { timeout: 90000 });
const play = async (page) => { await page.tap('#play'); await on(page, 'playing'); };
const choice = async (page) => {
  await page.tap('#pause');
  await on(page, 'paused');
  await page.tap('#aim-open');
  await page.waitForSelector('#aim', { state: 'visible' });
};
// What the page draws: the chosen buttons, the color, and the shape in the three places that show the mark.
const drawn = (page) => page.evaluate(() => {
  const chosen = (key) => [...document.querySelectorAll(`#aim [data-${key}][aria-pressed="true"]`)].map((b) => b.dataset[key]);
  return {
    shapes: chosen('shape'),
    colors: chosen('color'),
    color: getComputedStyle(document.documentElement).getPropertyValue('--aim'),
    marks: ['target', 'aim-mark', 'aim-open'].map((id) => document.querySelector(`#${id} .line`).innerHTML),
  };
});
// As the page writes the shape back.
const written = (page, id) => page.evaluate((body) => {
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.innerHTML = body;
  return g.innerHTML;
}, SHAPES.find((shape) => shape.id === id).body);
const assertDrawn = async (page, shape, color) => {
  const mark = await written(page, shape);
  assert.deepEqual(await drawn(page), { shapes: [shape], colors: [color], color: COLORS.find((one) => one.id === color).color, marks: [mark, mark, mark] });
};

describe('the aim mark', { concurrency: 2 }, () => {

test('a shape and a color are chosen in the pause menu, change at once and are still there after a reload', LIMIT, async () => {
  const asked = [];
  const { page, errors, close } = await open({ query: `?${QUIET}&lang=en`, before: (p) => p.on('request', (r) => asked.push(r.url())) });
  try {
    await play(page);
    await assertDrawn(page, 'ring', 'white');
    await page.tap('#pause');
    await on(page, 'paused');
    assert.ok(!asked.some((url) => url.endsWith(PICTURE)), 'the picture loads only when the choice is opened');
    await page.tap('#aim-open');
    await until(page, () => document.querySelector('#aim img').naturalWidth === 400);
    assert.equal(asked.filter((url) => url.endsWith(PICTURE)).length, 1);
    await page.tap('[data-shape="star"]');
    await assertDrawn(page, 'star', 'white');
    await page.tap('[data-color="red"]');
    await assertDrawn(page, 'star', 'red');
    assert.equal(await page.evaluate(() => localStorage.getItem('palmera-city.aim')), '{"shape":"star","color":"red"}');
    // The cross closes it, and the menu is there as before.
    await page.tap('#aim-close');
    await page.waitForSelector('#aim', { state: 'hidden' });
    await page.tap('#continue');
    await on(page, 'playing');
    await page.reload();
    await assertDrawn(page, 'star', 'red');
    await play(page);
    await choice(page);
    await assertDrawn(page, 'star', 'red');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a bad saved choice becomes the ring in white, and choosing works when saving fails', LIMIT, async () => {
  const { page, errors, close } = await open({
    query: `?${QUIET}&lang=en`,
    init: () => {
      localStorage.setItem('palmera-city.aim', '{"shape":"heart","color":7}');
      Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
    },
  });
  try {
    await play(page);
    await assertDrawn(page, 'ring', 'white');
    await choice(page);
    await page.tap('[data-shape="cross"]');
    await page.tap('[data-color="blue"]');
    await assertDrawn(page, 'cross', 'blue');
    await page.tap('#aim-close');
    await page.tap('#continue');
    await on(page, 'playing');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('every shape is drawn at the target, and while he shoots it looks different in every color', LIMIT, async () => {
  const { page, errors, close } = await openReady({ query: `?${QUIET}&lang=en` }, async (p) => {
    await play(p);
    await p.evaluate(finger, ['pointerdown', 1, '#exit']);
    await p.evaluate(finger, ['pointerup', 1, '#exit']);
    await until(p, () => !window.__game.state.players[0].driving && window.__game.view.gun.ready);
    await until(p, () => window.__game.state.drones[0]?.on && window.__game.state.drones[0].y < 7);
    await until(p, () => getComputedStyle(document.getElementById('target')).opacity === '1');
  });
  try {
    for (const { id } of SHAPES) {
      await page.evaluate((id) => document.querySelector(`#aim [data-shape="${id}"]`).click(), id);
      await page.waitForTimeout(200);
      const seen = await page.evaluate(() => {
        const { state, view } = window.__game;
        const target = document.getElementById('target');
        const box = target.getBoundingClientRect();
        const parts = [...target.querySelectorAll('.line > *')].map((el) => el.getBoundingClientRect());
        const [left, top] = ['left', 'top'].map((side) => Math.min(...parts.map((r) => r[side])));
        const [right, bottom] = ['right', 'bottom'].map((side) => Math.max(...parts.map((r) => r[side])));
        const drone = view.locate(state.drones[state.players[0].target], 1.25, {});
        return {
          size: box.width, wide: (right - left) / box.width, high: (bottom - top) / box.height,
          off: Math.hypot(box.left + box.width / 2 - drone.x, box.top + box.height / 2 - drone.y),
          // Sideways it is in the middle. A triangle and a star are not as far down as up.
          side: Math.abs((left + right) / 2 - box.left - box.width / 2) / box.width,
          hot: target.classList.contains('hot'),
        };
      });
      await page.screenshot({ path: `${SHOTS}test-aim-${id}.png` });
      assert.ok(seen.size > 43.9 && seen.off < 2 && !seen.hot, `${id}: ${JSON.stringify(seen)}`);
      assert.ok(seen.side < 0.02 && seen.wide > 0.28 && seen.wide <= 1.01 && seen.high > 0.28 && seen.high <= 1.01, `${id}: ${JSON.stringify(seen)}`);
    }

    // Shooting makes it hot.
    await page.evaluate(finger, ['pointerdown', 3, '#fire']);
    await until(page, () => document.getElementById('target').classList.contains('hot'));
    await page.screenshot({ path: `${SHOTS}test-aim-hot.png` });
    await page.evaluate(finger, ['pointerup', 3, '#fire']);

    // Every shape in every color, standing still (reduced motion) and beating.
    for (const motion of ['reduce', 'no-preference']) {
      await page.emulateMedia({ reducedMotion: motion });
      const looks = await page.evaluate(([shapes, colors]) => {
        const target = document.getElementById('target');
        const look = () => {
          const line = target.querySelector('.line > *');
          const style = getComputedStyle(line);
          return { paint: `${style.stroke} ${style.fill}`, thick: parseFloat(style.strokeWidth), size: target.querySelector('svg').getBoundingClientRect().width };
        };
        const had = target.classList.contains('hot');
        const list = [];
        for (const shape of shapes) {
          document.querySelector(`#aim [data-shape="${shape}"]`).click();
          for (const color of colors) {
            document.querySelector(`#aim [data-color="${color}"]`).click();
            target.classList.remove('hot');
            const calm = look();
            target.classList.add('hot');
            list.push({ name: `${shape} ${color}`, calm, hot: look() });
          }
        }
        target.classList.toggle('hot', had);
        return list;
      }, [SHAPES.map((one) => one.id), COLORS.map((one) => one.id)]);
      assert.equal(looks.length, 30);
      for (const { name, calm, hot } of looks) {
        const why = `${motion} ${name}: ${JSON.stringify({ calm, hot })}`;
        assert.notEqual(hot.paint, calm.paint, why);
        // Not by the color alone.
        assert.ok(hot.thick > calm.thick && hot.size > calm.size * 1.05, why);
      }
    }
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

// Boxes on the screen of what is seen of these, and whether a finger in the middle of each lands on it.
const boxes = (page, selectors) => page.evaluate((all) => all.flatMap((selector) => [...document.querySelectorAll(selector)]
  .filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')
  .map((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { name: el.id || el.dataset.shape || el.dataset.color || el.textContent.trim() || selector, left: r.left, top: r.top, right: r.right, bottom: r.bottom, hit: el === hit || el.contains(hit) };
  })), selectors);
const clear = (list, viewport, notch, when) => {
  for (const [i, a] of list.entries()) {
    assert.ok(a.left >= -0.5 && a.right <= viewport.width + 0.5 && a.top >= notch.top - 0.5 && a.bottom <= viewport.height - notch.bottom + 0.5,
      `${when}: ${a.name} is at ${[a.left, a.top, a.right, a.bottom].map(Math.round)}`);
    for (const b of list.slice(i + 1)) {
      assert.ok(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5, `${when}: ${a.name} lies on ${b.name}`);
    }
  }
};
const least = (list) => Math.min(...list.map((b) => Math.min(b.right - b.left, b.bottom - b.top)));
const MENU = ['#pause-title', '#secrets', '#aim-open', '#continue', '#paused .people button', '#paused .languages button', '#sound', '#quality button', '#version', '#credits-open'];

for (const { name, viewport, notch } of [
  { name: '667x375', viewport: { width: 667, height: 375 } },
  { name: '360x640-turned', viewport: { width: 360, height: 640 } },
  { name: '414x896-turned', viewport: UPRIGHT, notch: { css: NOTCH, top: 48, bottom: 34 } },
]) {
  test(`the menu and the choice are clear at ${name}, in all three languages`, LIMIT, async () => {
    const { page, errors, close } = await open({ query: `?${QUIET}&lang=en`, viewport });
    try {
      if (notch) await page.addStyleTag({ content: notch.css });
      const edges = notch ?? { top: 0, bottom: 0 };
      await play(page);
      await page.tap('#pause');
      await on(page, 'paused');
      await page.evaluate(() => { document.querySelector('#paused .update').hidden = false; });
      for (const lang of ['hy', 'ru', 'en']) {
        await page.tap(`#paused [data-lang="${lang}"]`);
        const menu = await boxes(page, MENU);
        assert.equal(menu.length, 15, menu.map((b) => b.name).join());
        clear(menu, viewport, edges, `menu ${lang}`);
        const button = menu.find((b) => b.name === 'aim-open');
        assert.ok(button.hit && button.right - button.left >= 48, JSON.stringify(button));
        // Neither the update button nor the map is on it.
        clear([button, ...await boxes(page, ['#paused .update'])], viewport, edges, `update ${lang}`);
        clear([button, ...await boxes(page, ['#map'])], viewport, edges, `map ${lang}`);
        await page.screenshot({ path: `${SHOTS}aim-pause-${name}-${lang}.png` });

        await page.tap('#aim-open');
        await until(page, () => document.querySelector('#aim img').naturalWidth > 0);
        const shapes = await boxes(page, ['#aim-shapes button']);
        const colors = await boxes(page, ['#aim-colors button']);
        const cross = await boxes(page, ['#aim-close']);
        const preview = await boxes(page, ['#aim-preview']);
        assert.deepEqual([shapes.length, colors.length, cross.length, preview.length], [6, 5, 1, 1]);
        clear([...shapes, ...colors, ...cross, ...preview], viewport, edges, `choice ${lang}`);
        for (const b of [...shapes, ...colors, ...cross]) assert.ok(b.hit, `${lang}: a finger on ${b.name} lands elsewhere`);
        // As big as the small buttons of the menu, or bigger.
        assert.ok(least(shapes) >= 64 && least(colors) >= 48 && least(cross) >= 48, `${least(shapes)} ${least(colors)} ${least(cross)}`);
        assert.ok(least(preview) >= 150, `the preview is ${least(preview)}`);
        const names = await page.$$eval('#aim, #aim-shapes button, #aim-colors button', (list) => list.map((el) => el.getAttribute('aria-label')));
        assert.deepEqual(names, ['aim', ...SHAPES.map((one) => one.label), ...COLORS.map((one) => one.label)].map((key) => texts[lang][key]));
        await page.screenshot({ path: `${SHOTS}aim-choice-${name}-${lang}.png` });
        await page.tap('#aim-close');
      }
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
}

});
