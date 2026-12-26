import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { open, SHOTS } from './helpers.js';

const car = () => { const c = window.__game.state.cars[0]; return { x: c.x, z: c.z, heading: c.heading, speed: Math.hypot(c.vx, c.vz) }; };
const finger = ([type, id, selector, dx]) => {
  const el = document.querySelector(selector);
  const r = el.getBoundingClientRect();
  el.setPointerCapture = () => {};                 // made-up fingers cannot be captured
  el.dispatchEvent(new PointerEvent(type, {
    pointerId: id, pointerType: 'touch', bubbles: true, cancelable: true,
    clientX: r.left + r.width / 2 + (dx ?? 0), clientY: r.top + r.height / 2,
  }));
};

async function start() {
  const game = await open({ query: '?test=1&lang=en' });
  await game.page.tap('#play');
  await game.page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
  return game;
}

describe('driving', { concurrency: 2 }, () => {
  test('gas and steering work together, and no button gets stuck', async () => {
    const { page, errors, close } = await start();
    try {
      const before = await page.evaluate(car);
      await page.evaluate(finger, ['pointerdown', 1, '#gas']);
      await page.waitForFunction(() => window.__game.state.cars[0].x < 36, null, { timeout: 15000 });
      await page.evaluate(finger, ['pointerdown', 2, '#steer-zone']);
      await page.evaluate(finger, ['pointermove', 2, '#steer-zone', 40]);
      assert.deepEqual(await page.evaluate(() => ({ ...window.__game.input })), { steer: 0.625, gas: true, brake: false });
      await page.waitForFunction((h) => Math.abs(window.__game.state.cars[0].heading - h) > 0.1, before.heading, { timeout: 15000 });
      await page.screenshot({ path: `${SHOTS}test-driving.png` });
      const after = await page.evaluate(car);
      assert.ok(after.heading < before.heading, 'steering right turns right');
      // A phone call cancels all fingers.
      await page.evaluate(finger, ['pointercancel', 1, '#gas']);
      await page.evaluate(finger, ['pointercancel', 2, '#steer-zone']);
      assert.deepEqual(await page.evaluate(() => ({ ...window.__game.input })), { steer: 0, gas: false, brake: false });
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('pause stops the game, and holding the version opens the debug panel', async () => {
    const { page, errors, close } = await start();
    try {
      await page.evaluate(finger, ['pointerdown', 1, '#gas']);
      await page.waitForFunction(() => window.__game.state.time > 0.3);
      await page.tap('#pause');
      const stopped = await page.evaluate(() => ({ time: window.__game.state.time, gas: window.__game.input.gas }));
      assert.equal(stopped.gas, false);
      await page.locator('#version').hover();
      await page.mouse.down();
      await page.waitForSelector('#debug', { state: 'visible', timeout: 5000 });
      await page.mouse.up();
      assert.equal(await page.evaluate(() => window.__game.state.time), stopped.time);
      const text = await page.textContent('#debug');
      for (const word of ['version', 'system', 'screen', 'fps', 'drawCalls', 'quality', 'errors']) assert.ok(text.includes(word), word);
      await page.screenshot({ path: `${SHOTS}test-debug.png` });
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('the test object is hidden in the normal game', async () => {
    const { page, close } = await open();
    try {
      assert.equal(await page.evaluate(() => typeof window.__game), 'undefined');
    } finally { await close(); }
  });
});
