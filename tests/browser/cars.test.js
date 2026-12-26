import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { open, SHOTS } from './helpers.js';

const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 20000 });

describe('cars', { concurrency: 2 }, () => {
  test('traffic drives around, and the player gets into another car', async () => {
    const { page, errors, close } = await open({ query: '?test=1&lang=en&quality=standard' });
    try {
      await page.tap('#play');
      await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
      const others = () => window.__game.state.cars.filter((c) => c.on && c.role === 'traffic').length;
      await until(page, () => window.__game.state.cars.filter((c) => c.on && c.role === 'traffic').length >= 4);
      assert.ok(await page.evaluate(others) <= 5);
      await page.tap('#exit');
      await until(page, () => !window.__game.state.players[0].driving);
      // Stand next to the nearest car of another type.
      const type = await page.evaluate(() => {
        const { state } = window.__game;
        const car = state.cars.find((c) => c.on && c.role === 'traffic');
        Object.assign(car, { vx: 0, vz: 0 });
        Object.assign(state.players[0], { x: car.x + Math.cos(car.heading) * 1.9, z: car.z - Math.sin(car.heading) * 1.9, vx: 0, vz: 0 });
        return car.type;
      });
      await page.waitForSelector('#action', { state: 'visible' });
      await page.tap('#action');
      await until(page, () => window.__game.state.players[0].driving);
      assert.equal(await page.evaluate(() => { const { state } = window.__game; return state.cars[state.players[0].car].type; }), type);
      await page.screenshot({ path: `${SHOTS}test-other-car.png` });
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('car types load and leave again, and memory returns to the same level', async () => {
    const { page, errors, close } = await open({ query: '?test=1&lang=en&quality=standard&traffic=0' });
    try {
      await page.waitForFunction(() => window.__game?.view, null, { timeout: 45000 });
      const result = await page.evaluate(async () => {
        const { state, view } = window.__game;
        for (let i = 0; view.blocks.busy; i++) { if (i > 2000) throw new Error('loading never ends'); view.draw(state, 1, 0.03); }
        const show = async (types) => {
          state.traffic.types = types;
          for (let i = 0; i < 400; i++) {
            view.draw(state, 1, 0.03);
            if (types.every((t) => view.fleet.ready[t]) && view.fleet.count() === new Set([...types, 'sports']).size) break;
            await new Promise((done) => { setTimeout(done, 20); });
          }
          for (let i = 0; i < 6; i++) view.draw(state, 1, 0.03);
          return { ...view.renderer.info.memory, types: view.fleet.count() };
        };
        const before = await show([]);
        const list = [];
        for (let round = 0; round < 3; round++) {
          list.push((await show(['sedan', 'van', 'truck'])).types, (await show(['limo', 'classic', 'hatch'])).types, (await show(['wagon', 'suv', 'pickup'])).types);
        }
        return { before, after: await show([]), list };
      });
      assert.deepEqual(result.after, result.before);
      assert.deepEqual(result.list, Array(9).fill(4));
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
});
