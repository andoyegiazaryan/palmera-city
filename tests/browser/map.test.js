import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { open, SHOTS } from './helpers.js';

const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 20000 });
// The color at a place of a map, 0 to 1 from the top left.
const color = ([id, u, v]) => {
  const canvas = document.getElementById(id);
  return [...canvas.getContext('2d').getImageData(Math.floor(u * canvas.width), Math.floor(v * canvas.height), 1, 1).data].slice(0, 3);
};
const isBlue = ([r, , b]) => b > r + 25;

describe('map', { concurrency: 2 }, () => {
  test('the small map turns with the player and never covers a button', async () => {
    const { page, errors, close } = await open({ query: '?test=1&lang=en&quality=standard&traffic=0&people=0' });
    try {
      await page.tap('#play');
      await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
      const box = await page.locator('#minimap').boundingBox();
      assert.ok(box.x >= 24 && box.y >= 0, 'away from the edge');
      const steer = await page.locator('#steer').boundingBox();
      assert.ok(box.y + box.height < steer.y);
      // On the ring road at the beach the sea is in the west. Looking west it is ahead, looking north it is on the left.
      const look = async (heading) => {
        const before = await page.evaluate((heading) => {
          const { state, city } = window.__game;
          Object.assign(state.cars[0], { x: city.shore + 23, z: 0, heading, vx: 0, vz: 0 });
          return state.time;
        }, heading);
        await until(page, (t) => window.__game.state.time > t + 0.3, before);
        return { ahead: isBlue(await page.evaluate(color, ['minimap', 0.5, 0.06])), left: isBlue(await page.evaluate(color, ['minimap', 0.08, 0.62])), right: isBlue(await page.evaluate(color, ['minimap', 0.92, 0.62])) };
      };
      assert.deepEqual(await look(-Math.PI / 2), { ahead: true, left: false, right: false });
      assert.deepEqual(await look(Math.PI), { ahead: false, left: true, right: false });
      assert.deepEqual(await look(0), { ahead: false, left: false, right: true });
      await page.screenshot({ path: `${SHOTS}test-minimap.png` });
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('the full map in the pause menu shows the player, on both iPhones', async () => {
    for (const viewport of [{ width: 896, height: 414 }, { width: 844, height: 390 }]) {
      const { page, errors, close } = await open({ query: '?test=1&lang=ru&quality=standard&traffic=0&people=0', viewport });
      try {
        await page.tap('#play');
        await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
        await page.evaluate(() => Object.assign(window.__game.state.cars[0], { x: 240, z: 240, heading: 0, vx: 0, vz: 0 }));
        await page.tap('#pause');
        const map = await page.locator('#map').boundingBox();
        assert.ok(map.width > 280 && Math.abs(map.width - map.height) < 1, `${map.width} x ${map.height}`);
        assert.ok(map.x + map.width <= viewport.width - 24 && map.y >= 0 && map.y + map.height <= viewport.height);
        for (const id of ['#continue', '#quality', '#credits-open', '#paused .people', '#paused .languages']) {
          const b = await page.locator(id).boundingBox();
          assert.ok(b.x + b.width <= map.x, `${id} is under the map`);
        }
        assert.ok(isBlue(await page.evaluate(color, ['map', 0.02, 0.5])), 'the sea is in the west');
        // The yellow arrow stands where the player is.
        const yellow = await page.evaluate(() => {
          const canvas = document.getElementById('map');
          const { data, width } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
          let [x, y, n] = [0, 0, 0];
          for (let i = 0; i < data.length; i += 4) if (data[i] === 255 && data[i + 1] === 197 && data[i + 2] === 46) { x += (i / 4) % width; y += Math.floor(i / 4 / width); n++; }
          // Where it should be: the picture is a square around the city.
          const { limits } = window.__game.city;
          const side = Math.max(limits.x1 - limits.x0, limits.z1 - limits.z0) + 60;
          const place = (v, a, b) => (v - (a + b - side) / 2) / side;
          return { x: x / n / width - place(240, limits.x0, limits.x1), y: y / n / canvas.height - place(240, limits.z0, limits.z1), n };
        });
        assert.ok(yellow.n > 30);
        assert.ok(Math.abs(yellow.x) < 0.02 && Math.abs(yellow.y) < 0.02, JSON.stringify(yellow));
        assert.deepEqual(errors, []);
      } finally { await close(); }
    }
  });
});
