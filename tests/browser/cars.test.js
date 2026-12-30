import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { open, SHOTS } from './helpers.js';

const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 20000 });

describe('cars', { concurrency: 3 }, () => {
  test('people come after the start, walk, and jump away from a car', async () => {
    const { page, errors, close } = await open({ query: '?test=1&lang=en&quality=standard&traffic=0' });
    try {
      await page.tap('#play');
      await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
      await until(page, () => Object.keys(window.__game.view.crowd.ready).length === 6);
      await until(page, () => window.__game.state.people.filter((p) => p.on && Math.hypot(p.vx, p.vz) > 0.8).length >= 3);
      assert.ok(await page.evaluate(() => window.__game.state.people.filter((p) => p.on).length) <= 6);
      await page.evaluate(() => {
        const { state } = window.__game;
        const p = state.people.find((q) => q.on);
        window.__p = p;
        const car = state.cars[0];
        Object.assign(car, { x: p.x - Math.sin(p.heading) * 14, z: p.z - Math.cos(p.heading) * 14, heading: p.heading, vx: Math.sin(p.heading) * 20, vz: Math.cos(p.heading) * 20 });
      });
      await until(page, () => window.__p.air && window.__p.flee > 0);
      await page.screenshot({ path: `${SHOTS}test-people.png` });
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('with more than 16 cars in view every car keeps its soft shadow', async () => {
    const { page, errors, close } = await open({ query: '?test=1&lang=en&quality=high&traffic=0&people=0&police=0&drones=0' });
    try {
      await page.tap('#play');
      await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
      // Rows of standing cars ahead of the player's car, all in view, until there are this many.
      const fill = (count, types) => page.evaluate(([count, types]) => {
        const { state, city } = window.__game;
        const mine = state.cars[0];
        const { heading } = mine;
        while (state.cars.length < count) {
          const i = state.cars.length - 1;
          const [ahead, side] = [9 + Math.floor(i / 4) * 8, (i % 4) * 3.6];
          const x = mine.x + Math.sin(heading) * ahead + Math.cos(heading) * side;
          const z = mine.z + Math.cos(heading) * ahead - Math.sin(heading) * side;
          const car = { ...structuredClone(mine), type: types[i % types.length], role: 'parked', x, y: city.height(x, z), z };
          Object.assign(car.prev, { x, y: car.y, z });
          state.cars.push(car);
        }
      }, [count, types]);
      // One picture: how many soft shadows it draws, and what the graphics card says about it.
      const drawn = () => page.evaluate(() => {
        const { state, view } = window.__game;
        const gl = view.renderer.getContext();
        gl.getError();
        view.draw(state, 1, 1 / 60);
        const meshes = [];
        view.fleet.group.traverse((o) => { if (o.isInstancedMesh) meshes.push(o); });
        const spots = view.fleet.group.getObjectByProperty('renderOrder', 3);
        return {
          error: gl.getError(), cars: state.cars.filter((c) => c.on).length, shadows: spots.count,
          room: spots.instanceMatrix.count, over: meshes.filter((m) => m.count > m.instanceMatrix.count).length,
        };
      });
      const mixed = ['sedan', 'van', 'police', 'limo', 'pickup'];
      await fill(20, mixed);
      await until(page, (types) => types.every((type) => window.__game.view.fleet.ready[type]), mixed);
      const some = await drawn();
      // One of the cars is the golden car in its alley, out of view: it is not drawn.
      assert.deepEqual({ ...some, room: 0 }, { error: 0, cars: 20, shadows: 19, room: 0, over: 0 });
      await page.screenshot({ path: `${SHOTS}test-many-cars.png` });
      // Far more than there can be, most of them police cars: the ones that fit keep their shadow.
      await fill(46, ['police']);
      const many = await drawn();
      assert.equal(many.cars, 46);
      assert.deepEqual([many.error, many.shadows, many.over], [0, many.room, 0]);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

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

  test('without internet the game goes on, asks only now and then, and loads later', async () => {
    const { page, close } = await open({ query: '?test=1&lang=en&quality=standard' });
    try {
      let asked = 0;
      let online = false;
      await page.route(/assets\/models\/(car-(?!sports)|walker)/, (route) => { asked++; return online ? route.continue() : route.abort(); });
      await page.reload();
      await page.tap('#play');
      await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
      const time = await page.evaluate(() => window.__game.state.time);
      await until(page, (t) => window.__game.state.time > t + 2, time);
      assert.ok(asked > 0 && asked < 16, `${asked} requests`);
      online = true;
      await until(page, () => window.__game.view.fleet.count() >= 4 && Object.keys(window.__game.view.crowd.ready).length === 6);
    } finally { await close(); }
  });

  test('people come and go for 10 minutes, and memory does not grow', async () => {
    const { page, errors, close } = await open({ query: '?test=1&lang=en&quality=standard' });
    try {
      await page.waitForFunction(() => window.__game?.view && Object.keys(window.__game.view.crowd.ready).length === 6, null, { timeout: 45000 });
      const { early, late } = await page.evaluate(async () => {
        const base = document.querySelector('script[src$="main.js"]').getAttribute('src').replace('main.js', '');
        const { createWorld, stepWorld } = await import(new URL(`${base}sim/world.js`, document.baseURI).href);
        const { state, input, view, city } = window.__game;
        const world = createWorld(city);
        const seen = new Set();
        Object.assign(input, { people: 6, cars: 0, gas: true });
        const play = (minutes) => {
          for (let i = 0; i < minutes * 3600; i++) {
            if (i % 200 === 0) input.steer = Math.sin(i) * 0.5;
            stepWorld(state, input, world, 1 / 60);
            if (i % 60 === 0) view.crowd.update(1, 0.03, { x: state.cars[0].x, y: 2, z: state.cars[0].z }, { x: Math.sin(state.cars[0].heading), z: Math.cos(state.cars[0].heading) }, { personDetail: 14, shadowRange: 40 });
            for (const p of state.people) seen.add(p);
          }
          return { made: view.crowd.made(), people: seen.size };
        };
        return { early: play(3), late: play(7) };
      });
      assert.ok(late.people > early.people + 30, `${late.people} people came`);
      assert.ok(late.made <= 14 && late.made <= early.made + 4, `${early.made}, then ${late.made} figures`);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('car types load and leave again, and memory returns to the same level', async () => {
    const { page, errors, close } = await open({ query: '?test=1&lang=en&quality=standard&traffic=0&people=0' });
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
