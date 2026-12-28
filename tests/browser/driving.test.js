import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { finger, open, SHOTS, openReady } from './helpers.js';

const car = () => { const c = window.__game.state.cars[0]; return { x: c.x, z: c.z, heading: c.heading, speed: Math.hypot(c.vx, c.vz) }; };
const pedals = () => { const { steer, gas, brake } = window.__game.input; return { steer, gas, brake }; };

async function start(query = '?test=1&lang=en') {
  return openReady({ query }, async (page) => {
    await page.tap('#play');
    await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
  });
}

describe('driving', { concurrency: 3 }, () => {
  test('gas and steering work together, and no button gets stuck', async () => {
    const { page, errors, close } = await start();
    try {
      const before = await page.evaluate(car);
      await page.evaluate(finger, ['pointerdown', 1, '#gas']);
      await page.waitForFunction(() => window.__game.state.cars[0].x < 36, null, { timeout: 15000 });
      await page.evaluate(finger, ['pointerdown', 2, '#steer-zone']);
      await page.evaluate(finger, ['pointermove', 2, '#steer-zone', 40]);
      assert.deepEqual(await page.evaluate(pedals), { steer: 0.625, gas: true, brake: false });
      await page.waitForFunction((h) => Math.abs(window.__game.state.cars[0].heading - h) > 0.1, before.heading, { timeout: 15000 });
      await page.screenshot({ path: `${SHOTS}test-driving.png` });
      const after = await page.evaluate(car);
      assert.ok(after.heading < before.heading, 'steering right turns right');
      // A phone call cancels all fingers.
      await page.evaluate(finger, ['pointercancel', 1, '#gas']);
      await page.evaluate(finger, ['pointercancel', 2, '#steer-zone']);
      assert.deepEqual(await page.evaluate(pedals), { steer: 0, gas: false, brake: false });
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

  test('smashing, jumping and tire marks draw without errors', async () => {
    const { page, errors, close } = await start();
    try {
      // Up the big ramp and into the market.
      await page.evaluate(() => {
        const { state, city } = window.__game;
        const c = state.cars[0];
        const [ramp] = city.pieces.find((p) => p.id === 'market-1').ramps.toSorted((a, b) => b.h - a.h);
        const [dx, dz] = [Math.sin(ramp.angle), Math.cos(ramp.angle)];
        const back = ramp.d / 2 + 6;
        const start = { x: ramp.x - dx * back, z: ramp.z - dz * back, heading: ramp.angle };
        Object.assign(c, start, { vx: dx * 18, vz: dz * 18 });
        Object.assign(c.prev, start);
        window.__seen = { highest: 0 };
        const watch = () => { window.__seen.highest = Math.max(window.__seen.highest, c.y); requestAnimationFrame(watch); };
        watch();
      });
      await page.evaluate(finger, ['pointerdown', 1, '#gas']);
      await page.waitForFunction(() => window.__game.state.cars[0].air, null, { timeout: 15000 });
      await page.screenshot({ path: `${SHOTS}test-jump.png` });
      await page.waitForFunction(() => window.__game.state.smashed > 2, null, { timeout: 15000 });
      await page.screenshot({ path: `${SHOTS}test-smash.png` });
      assert.ok(await page.evaluate(() => window.__seen.highest) > 2);
      await page.evaluate(finger, ['pointerup', 1, '#gas']);
      await page.evaluate(finger, ['pointerdown', 1, '#brake']);
      await page.waitForFunction(() => Math.hypot(window.__game.state.cars[0].vx, window.__game.state.cars[0].vz) < 11, null, { timeout: 15000 });
      await page.screenshot({ path: `${SHOTS}test-brake.png` });
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('memory stays the same while driving around', async () => {
    // People are tested in cars.test.js.
    const { page, errors, close } = await start('?test=1&lang=en&quality=standard&people=0');
    try {
      const tour = (rounds) => page.evaluate(async (rounds) => {
        const { state, view } = window.__game;
        const c = state.cars[0];
        for (let r = 0; r < rounds; r++) {
          for (const [x, z] of [[40, -3], [-80, -60], [-60, 50], [60, 60], [117, 40], [50, -60], [-120, 60]]) {
            for (let a = 0; a < 4; a++) {
              Object.assign(c, { x, z, heading: a * 1.57 });
              view.draw(state, 1, 0.03);
            }
            await new Promise((done) => setTimeout(done, 0));
          }
        }
        return { ...view.renderer.info.memory };
      }, rounds);
      // Models are sent to the graphics chip when they are first seen, so the number may still rise
      // a little. It can never be more than the city has, however long the drive is.
      const models = await page.evaluate(() => {
        const all = new Set();
        window.__game.view.scene.traverse((o) => { if (o.geometry) all.add(o.geometry); });
        return all.size;
      });
      const { textures } = await tour(6);
      for (let i = 0; i < 4; i++) {
        const now = await tour(6);
        assert.ok(now.geometries <= models + 2, `${now.geometries} geometries, the city has ${models}`);
        assert.equal(now.textures, textures);
      }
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
