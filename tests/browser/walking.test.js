import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { finger, open, SHOTS, openReady } from './helpers.js';

async function start(query = '?test=1&lang=en&quality=standard') {
  return openReady({ query }, async (page) => {
    await page.tap('#play');
    await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
  });
}
const shown = () => ['gas', 'brake', 'exit', 'jump', 'action'].filter((id) => document.getElementById(id).getClientRects().length);
const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 15000 });

describe('walking', { concurrency: 3 }, () => {
  test('get out, run with one thumb while jumping with the other, and get in again', async () => {
    const { page, errors, close } = await start();
    try {
      assert.deepEqual(await page.evaluate(shown), ['gas', 'brake', 'exit']);
      // A finger that already holds the gas must not get stuck.
      await page.evaluate(finger, ['pointerdown', 1, '#gas']);
      await until(page, () => window.__game.state.time > 0.4);
      await page.evaluate(finger, ['pointerdown', 2, '#exit']);
      await page.evaluate(finger, ['pointerup', 2, '#exit']);
      await until(page, () => !window.__game.state.players[0].driving);
      await until(page, () => document.getElementById('controls').dataset.mode === 'walk');
      assert.equal(await page.evaluate(() => window.__game.input.gas), false);
      assert.deepEqual(await page.evaluate(shown), ['jump', 'action']);

      const from = await page.evaluate(() => ({ x: window.__game.state.players[0].x, z: window.__game.state.players[0].z }));
      await page.evaluate(finger, ['pointerdown', 3, '#steer-zone']);
      await page.evaluate(finger, ['pointermove', 3, '#steer-zone', 0, -60]);
      await until(page, () => Math.hypot(window.__game.state.players[0].vx, window.__game.state.players[0].vz) > 5);
      await page.evaluate(finger, ['pointerdown', 4, '#jump']);
      await page.evaluate(finger, ['pointerup', 4, '#jump']);
      await until(page, () => window.__game.state.players[0].air);
      await page.screenshot({ path: `${SHOTS}test-jump-on-foot.png` });
      await until(page, (p) => Math.hypot(window.__game.state.players[0].x - p.x, window.__game.state.players[0].z - p.z) > 9, from);
      await page.waitForSelector('#action', { state: 'hidden' });
      assert.deepEqual(await page.evaluate(shown), ['jump'], 'no action button far from the car');
      // A phone call lets go of everything.
      await page.evaluate(finger, ['pointercancel', 3, '#steer-zone']);
      assert.deepEqual(await page.evaluate(() => [window.__game.input.moveX, window.__game.input.moveY]), [0, 0]);

      await page.evaluate(() => {
        const { state } = window.__game;
        const [p] = state.players;
        Object.assign(p, { x: state.cars[0].x, z: state.cars[0].z - 1.9, vx: 0, vz: 0 });
      });
      await page.waitForSelector('#action', { state: 'visible' });
      await page.evaluate(finger, ['pointerdown', 5, '#action']);
      await page.evaluate(finger, ['pointerup', 5, '#action']);
      await until(page, () => window.__game.state.players[0].driving);
      await until(page, () => document.getElementById('controls').dataset.mode === 'drive');
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('dragging on the right half turns the camera, in the car and on foot', async () => {
    const { page, errors, close } = await start();
    try {
      await page.evaluate(finger, ['pointerdown', 1, '#look-zone']);
      await page.evaluate(finger, ['pointermove', 1, '#look-zone', 120]);
      await until(page, () => window.__game.state.players[0].look < -0.7);
      await page.evaluate(finger, ['pointerup', 1, '#look-zone']);
      await until(page, () => Math.abs(window.__game.state.players[0].look) < 0.05);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('the camera is never inside a building, on foot and in the car', async () => {
    const { page, errors, close } = await open();
    try {
      const result = await page.evaluate(async () => {
        const from = (path) => import(new URL(path, document.baseURI).href);
        const src = document.querySelector('script[src$="main.js"]').getAttribute('src').replace('main.js', '');
        const [{ createFollowCamera }, { createWorld }, { city }] = await Promise.all([from(`${src}render/camera.js`), from(`${src}sim/world.js`), from(`${src}data/city.js`)]);
        const world = createWorld(city);
        const car = { type: 'sports', hit: 0, landed: 0 };
        const bad = [];
        let count = 0;
        for (const b of city.buildings) {
          const around = [];
          for (const gap of [0.31, 1.1, 2.5]) {
            for (let t = -1; t <= 1; t += 0.25) {
              around.push([b.x + t * (b.w / 2 + gap), b.z - b.d / 2 - gap, gap], [b.x + t * (b.w / 2 + gap), b.z + b.d / 2 + gap, gap]);
              around.push([b.x - b.w / 2 - gap, b.z + t * (b.d / 2 + gap), gap], [b.x + b.w / 2 + gap, b.z + t * (b.d / 2 + gap), gap]);
            }
          }
          for (const [x, z, gap] of around) {
            if (world.inBuilding(x, z, 0.3)) continue;
            const follow = createFollowCamera(world);
            const check = (how) => {
              const { x: cx, y, z: cz } = follow.camera.position;
              count++;
              if (world.inBuilding(cx, cz, 0.25)) bad.push(`${how} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
              if (!Number.isFinite(cx + y + cz)) bad.push('broken position');
            };
            for (let a = 0; a < 24; a++) {
              follow.walk({ x, y: 0.14, z }, a * 0.262, 0.03);
              check('on foot');
            }
            if (gap < 1) continue;
            for (let a = 0; a < 24; a++) {
              follow.drive({ x, y: 0.14, z }, a * 0.262, a % 3 - 1, car, 0, 0.03);
              check('in the car');
            }
          }
        }
        return { bad: bad.slice(0, 10), total: bad.length, count };
      });
      assert.deepEqual(result.bad, [], `${result.total} of ${result.count}`);
      assert.ok(result.count > 100000, `${result.count}`);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('the person can be changed before and during play, is saved, and frees its memory', async () => {
    const { page, errors, close } = await open({ query: '?test=1&lang=en&quality=standard' });
    try {
      assert.equal(await page.getAttribute('#start [data-person="man"]', 'aria-pressed'), 'true');
      await page.tap('#start [data-person="boy"]');
      await page.tap('#play');
      await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
      await page.tap('#exit');
      await until(page, () => !window.__game.state.players[0].driving);
      const memory = await page.evaluate(async () => {
        const { state, view, go } = window.__game;
        go('paused');
        // First let the blocks finish loading, so that only the people change.
        for (let i = 0; view.blocks.busy; i++) {
          if (i > 2000) throw new Error('loading never ends');
          view.draw(state, 1, 0.03);
        }
        const list = [];
        for (let i = 0; i < 12; i++) {
          await view.setPerson(i % 2 ? 'boy' : 'man');
          for (let k = 0; k < 6; k++) view.draw(state, 1, 0.03);
          if (i % 2) list.push({ ...view.renderer.info.memory });
        }
        return list;
      });
      assert.deepEqual(memory[5], memory[1]);
      await page.reload();
      assert.equal(await page.getAttribute('#start [data-person="boy"]', 'aria-pressed'), 'true');
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
});
