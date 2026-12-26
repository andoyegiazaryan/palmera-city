import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { open } from './helpers.js';

async function ready() {
  const game = await open({ query: '?test=1&lang=en&quality=standard' });
  await game.page.waitForFunction(() => window.__game?.view, null, { timeout: 60000 });
  return game;
}

describe('blocks', { concurrency: 2 }, () => {
  test('every block can be removed and loaded 50 times, and memory returns to the same level', async () => {
    const { page, errors, close } = await ready();
    try {
      const result = await page.evaluate(() => {
        const { state, view, city } = window.__game;
        const { blocks, renderer } = view;
        // Looks at every block, so all of its models are sent to the graphics chip.
        const look = () => {
          for (const p of city.pieces) {
            for (let a = 0; a < 4; a++) {
              Object.assign(state.cars[0], { x: p.x, z: p.z, heading: a * 1.57 });
              for (let i = 0; i < 6; i++) view.draw(state, 1, 10);      // plants are chosen over several pictures
            }
          }
          return { ...renderer.info.memory, triangles: renderer.info.render.triangles, calls: renderer.info.render.calls };
        };
        look();
        for (const { id } of city.pieces) blocks.remove(id);
        const empty = look();
        for (const { id } of city.pieces) blocks.load(id);
        blocks.work(Infinity);
        const before = look();
        for (let round = 0; round < 50; round++) {
          for (const { id } of city.pieces) {
            blocks.remove(id);
            blocks.load(id);
            blocks.work(Infinity);
          }
          if (round % 10 === 0) look();
        }
        return { before, empty, after: look() };
      });
      assert.deepEqual(result.after, result.before);
      assert.ok(result.empty.geometries < result.before.geometries / 2, JSON.stringify(result));
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('a block is built in small steps, shown only when ready, and can be cancelled', async () => {
    const { page, errors, close } = await ready();
    try {
      const result = await page.evaluate(() => {
        const { state, view } = window.__game;
        const { blocks, renderer } = view;
        blocks.remove('downtown');
        view.draw(state, 1, 10);
        const without = renderer.info.memory.geometries;
        blocks.load('downtown');
        let steps = 0;
        let longest = 0;
        let shownEarly = false;
        while (!blocks.ready('downtown')) {
          const start = performance.now();
          blocks.work(0.01);
          longest = Math.max(longest, performance.now() - start);
          steps++;
          if (steps === 20) { view.draw(state, 1, 10); shownEarly = renderer.info.memory.geometries > without; }
        }
        blocks.remove('downtown');
        blocks.load('downtown');
        for (let i = 0; i < 25; i++) blocks.work(0.01);
        blocks.remove('downtown');                     // half built
        view.draw(state, 1, 10);
        return { steps, longest, shownEarly, count: blocks.count(), idle: blocks.work(1), left: renderer.info.memory.geometries - without };
      });
      console.log(`downtown: ${result.steps} steps, the longest took ${result.longest} ms`);
      assert.ok(result.steps > 30);
      assert.equal(result.shownEarly, false);
      assert.equal(result.count, 7);
      assert.equal(result.idle, false);
      assert.ok(result.left <= 0);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
});
