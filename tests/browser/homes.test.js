// The villa and the tower flat in the running game: buying them with the car that comes along, their rooms, the bed,
// the wardrobe, driving out from under the roof, the next start there, and going from home to home. The beach flat
// has its own test, home.test.js.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { HOMES } from '../../src/data/homes.js';
import { ROOMS } from '../../src/data/rooms.js';
import { finger, open, SHOTS } from './helpers.js';

const query = (lang = 'en') => `?test=1&lang=${lang}&quality=standard&traffic=0&people=0&drones=0&thieves=0&police=0`;
const KEY = 'palmera-city.progress';
const LIMIT = { timeout: 400000 };
const FILES = 'performance.setResourceTimingBufferSize(2000);';
// The ways through the rooms: to the glass, to the bed, on to the wardrobe and back to the door.
const WAYS = {
  villa: { out: [[3.8, 4.9], [3.9, 1.2], [3.9, -1]], in: [[3.9, 1.2], [3.8, 4.9], [7.1, 4.3], [8.6, 3.7]], dress: [[9.3, 4.2]], home: [[8.6, 3.7], [7.1, 4.4]] },
  tower: { out: [[4.9, 3.2], [4.9, 0.8]], in: [[4.9, 3.2], [4.9, 5.4], [8.5, 4.2], [9.9, 4]], dress: [[10.35, 4.4]], home: [[10, 4.2], [8.5, 4.2]] },
};

const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 90000 });
const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
const facts = (page) => page.evaluate(() => {
  const { state: s, view } = window.__game;
  const p = s.players[0];
  const car = s.cars[p.car];
  return {
    phase: s.home.phase, owned: s.home.owned, bed: s.home.bed, coins: s.coins, x: p.x, z: p.z, driving: p.driving,
    car: { type: car.type, x: car.x, z: car.z, own: car.own === true },
    own: s.cars.filter((c) => c.own && c.on).map((c) => ({ type: c.type, x: c.x, z: c.z })),
    calls: view.stats().drawCalls, triangles: view.stats().triangles, rooms: [...view.homes.ready],
    memory: { geometries: view.renderer.info.memory.geometries, textures: view.renderer.info.memory.textures },
  };
});
async function play(page, coins) {
  await page.tap('#play');
  await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
  if (coins !== undefined) await page.evaluate((n) => { window.__game.state.coins = n; }, coins);
}
async function press(page, selector) {
  await page.evaluate(finger, ['pointerdown', 7, selector]);
  await page.evaluate(finger, ['pointerup', 7, selector]);
}
const put = (page, x, z, view) => page.evaluate(([x, z, view]) => {
  const p = window.__game.state.players[0];
  const place = { x, y: 0.15, z, heading: view, view, vx: 0, vz: 0 };
  Object.assign(p, place, { driving: false, look: 0 });
  Object.assign(p.prev, place, { look: 0 });
}, [x, z, view]);
// From far off to in front of the door, as one comes: then his cars are there.
async function atDoor(page, home) {
  await put(page, home.door.x, home.door.z + 90, Math.PI);
  await page.waitForTimeout(300);
  await put(page, home.door.x, home.door.z + 1.9, Math.PI);
}
async function action(page, what) {
  await page.waitForSelector(`#action[data-home="${what}"]`, { timeout: 90000 });
  await press(page, '#action');
}
async function enter(page) {
  await action(page, 'enter');
  await until(page, () => window.__game.state.home.phase === 'inside');
}
async function walk(page, ...places) {
  const left = await page.evaluate(async (places) => {
    const { state, input } = window.__game;
    const w = state.home.walker;
    let far = 0;
    for (const [x, z] of places) {
      for (let i = 0; i < 600 && Math.hypot(w.x - x, w.z - z) > 0.2; i++) {
        w.view = Math.atan2(x - w.x, z - w.z);
        input.moveY = 0.4;
        await new Promise((done) => { requestAnimationFrame(done); });
      }
      input.moveY = 0;
      far = Math.max(far, Math.hypot(w.x - x, w.z - z));
    }
    return far;
  }, places);
  assert.ok(left < 0.5, `stuck ${left} before ${JSON.stringify(places.at(-1))}`);
}
const within = (now, what) => {
  assert.ok(now.calls <= 60, `${what}: ${now.calls} draw calls`);
  assert.ok(now.triangles <= 100000, `${what}: ${now.triangles} triangles`);
};
const parked = (car, home) => home.cars.some((spot) => Math.hypot(car.x - spot.x, car.z - spot.z) < 1);

for (const home of HOMES.slice(1)) {
  const room = ROOMS[home.rooms];
  const way = WAYS[home.id];
  describe(`the ${home.id}`, () => {
    test('buying it with its car, the rooms, the bed, the wardrobe, driving out, and the next start is there', LIMIT, async () => {
      const { page, errors, close } = await open({ query: query(), init: FILES });
      try {
        await play(page, home.price + 100);
        await atDoor(page, home);
        await page.waitForSelector('#action[data-home="buy"]');
        assert.equal(await page.textContent('#home-price b'), String(home.price));
        await action(page, 'buy');
        await page.waitForSelector('#home-yay.on.car .new-car');
        assert.equal(await page.textContent('#home-yay .new-car'), 'A new car!');
        await page.screenshot({ path: `${SHOTS}homes-${home.id}-bought.png` });
        let now = await facts(page);
        assert.deepEqual([now.coins, now.owned], [100, [home.id]]);
        const mine = now.own.find((car) => car.type === home.car);
        assert.ok(mine && parked(mine, home), `the ${home.car} under the roof`);

        await enter(page);
        now = await facts(page);
        assert.deepEqual(now.rooms, [home.rooms]);
        within(now, 'the hall');
        await walk(page, ...way.out);
        within(await facts(page), 'at the glass');
        await page.screenshot({ path: `${SHOTS}homes-${home.id}-glass.png` });
        await walk(page, ...way.in, room.spots.bed);
        within(await facts(page), 'the bedroom');
        await action(page, 'bed');
        await until(page, () => window.__game.state.home.phase === 'sleep');
        await until(page, () => window.__game.state.home.phase === 'inside');
        await until(page, ([key, id]) => JSON.parse(localStorage.getItem(key))?.bed === id, [KEY, home.id]);
        await walk(page, ...way.dress, room.spots.wardrobe);
        await action(page, 'wardrobe');
        await page.waitForSelector('#wardrobe.on');
        await walk(page, ...way.dress, ...way.home, room.spots.exit);
        await action(page, 'exit');
        await until(page, () => window.__game.state.home.phase === 'off');

        // He walks to the car, gets in and drives out to the street, with the gas only.
        const spot = await page.evaluate((type) => {
          const { state } = window.__game;
          const car = state.cars.find((c) => c.own && c.type === type);
          return { x: car.x, z: car.z, i: state.cars.indexOf(car) };
        }, home.car);
        // On its other side, away from his sports car.
        await put(page, spot.x + 1.7, spot.z, -Math.PI / 2);
        await until(page, () => window.__game.state.players[0].action === 'enter');
        await page.evaluate(() => { window.__game.input.actions++; });
        await until(page, (i) => window.__game.state.players[0].driving && window.__game.state.players[0].car === i, spot.i);
        await page.waitForTimeout(1200);
        await page.evaluate(finger, ['pointerdown', 3, '#gas']);
        await until(page, ([i, z]) => window.__game.state.cars[i].z > z + 9, [spot.i, spot.z]);
        await page.evaluate(finger, ['pointerup', 3, '#gas']);
        await page.screenshot({ path: `${SHOTS}homes-${home.id}-out.png` });

        const began = Date.now();
        await page.reload();
        await until(page, () => window.__game?.view);
        now = await facts(page);
        assert.deepEqual([now.bed, now.driving, now.car.type, now.car.own], [home.id, true, home.car, true]);
        assert.ok(parked(now.car, home), `car at ${now.car.x} ${now.car.z}`);
        assert.deepEqual(await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /home-(\d|villa|tower)|home-view|\/marble-/.test(n))), []);
        await play(page);
        await page.evaluate(finger, ['pointerdown', 3, '#gas']);
        await until(page, (z) => window.__game.state.cars[window.__game.state.players[0].car].z > z + 10, now.car.z);
        const seconds = (Date.now() - began) / 1000;
        await page.evaluate(finger, ['pointerup', 3, '#gas']);
        assert.ok(seconds < 10, `drove off after ${seconds} s`);
        assert.equal((await saved(page)).homes.length, 1);
        assert.deepEqual(errors, []);
      } finally { await close(); }
    });
  });
}

describe('from home to home', () => {
  test('only one home is in memory at a time, and the memory does not grow', LIMIT, async () => {
    const { page, errors, close } = await open({ query: query() });
    try {
      await play(page);
      await page.evaluate((ids) => { window.__game.state.home.owned = ids; }, HOMES.map((home) => home.id));
      const visit = async (home) => {
        await atDoor(page, home);
        await until(page, (id) => window.__game.view.homes.ready.includes(id), home.rooms);
        await enter(page);
        await page.waitForTimeout(200);
        const now = await facts(page);
        assert.deepEqual(now.rooms, [home.rooms]);
        await page.evaluate(([x, z]) => {
          const w = window.__game.state.home.walker;
          Object.assign(w, { x, z });
          Object.assign(w.prev, { x, z });
        }, ROOMS[home.rooms].spots.exit);
        await action(page, 'exit');
        await until(page, () => window.__game.state.home.phase === 'off');
      };
      // Far from every home all rooms are freed.
      const empty = async () => {
        await put(page, 240, 240, 0);
        await until(page, () => window.__game.view.homes.ready.length === 0);
        await page.waitForTimeout(3000);
        return (await facts(page)).memory;
      };
      const round = async () => { for (const home of HOMES) await visit(home); return empty(); };
      await round();                         // the city and his cars get their last things
      const first = await round();
      await round();
      const third = await round();
      // Some of the city around this place may differ by a few pieces of shape; no picture stays behind.
      assert.equal(third.textures, first.textures, `textures ${first.textures} to ${third.textures}`);
      assert.ok(third.geometries <= first.geometries + 8, `geometries ${first.geometries} to ${third.geometries}`);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
});
