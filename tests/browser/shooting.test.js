import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { finger, open, SHOTS } from './helpers.js';

const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 20000 });
async function onFoot(query = '?test=1&lang=en&quality=standard') {
  const game = await open({ query });
  await game.page.tap('#play');
  await game.page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
  await game.page.evaluate(finger, ['pointerdown', 1, '#exit']);
  await game.page.evaluate(finger, ['pointerup', 1, '#exit']);
  await until(game.page, () => !window.__game.state.players[0].driving && window.__game.view.gun.ready);
  return game;
}

describe('shooting', { concurrency: 2 }, () => {
  test('with two thumbs a moving drone is hit until it shuts down, while running', async () => {
    const { page, errors, close } = await onFoot();
    try {
      await until(page, () => window.__game.state.drones[0]?.on && window.__game.state.drones[0].y < 7);
      await until(page, () => document.getElementById('target').classList.contains('on'));
      await page.evaluate(finger, ['pointerdown', 2, '#steer-zone']);
      await page.evaluate(finger, ['pointermove', 2, '#steer-zone', 20, -55]);
      await until(page, () => Math.hypot(window.__game.state.players[0].vx, window.__game.state.players[0].vz) > 4);
      await page.evaluate(finger, ['pointerdown', 3, '#fire']);
      await until(page, () => window.__game.state.drones[0].hits > 0);
      await page.screenshot({ path: `${SHOTS}test-shooting.png` });
      await until(page, () => window.__game.state.drones[0].down > 0);
      // The ring goes away with the target. Both thumbs let go, and nothing is stuck.
      await until(page, () => !document.getElementById('target').classList.contains('on'));
      await page.evaluate(finger, ['pointercancel', 3, '#fire']);
      await page.evaluate(finger, ['pointerup', 2, '#steer-zone']);
      const { fire, moveX, moveY, fired } = await page.evaluate(() => ({ ...window.__game.input, fired: window.__game.state.combat.fired }));
      assert.deepEqual([fire, moveX, moveY], [false, 0, 0]);
      await page.waitForTimeout(500);
      assert.ok(await page.evaluate(() => window.__game.state.combat.fired) <= fired + 1);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('three buttons at most, dragging from the shoot button turns the camera, and paint stays on a car', async () => {
    const { page, errors, close } = await onFoot('?test=1&lang=en&quality=standard&drones=0&traffic=0&people=0');
    try {
      const shown = () => page.evaluate(() => [...document.querySelectorAll('.pedal')].filter((b) => b.getClientRects().length).map((b) => b.id));
      assert.deepEqual((await shown()).sort(), ['action', 'fire', 'jump']);
      const sizes = await page.evaluate(() => [...document.querySelectorAll('.pedal')].filter((b) => b.getClientRects().length).map((b) => b.getBoundingClientRect()).map((r) => [r.left, r.top, r.right, r.bottom]));
      for (const [i, a] of sizes.entries()) {
        assert.ok(a[2] - a[0] >= 64 && a[3] - a[1] >= 64);
        assert.ok(a[2] <= 844 - 24 && a[3] <= 390);
        for (const b of sizes.slice(i + 1)) assert.ok(Math.hypot((a[0] + a[2] - b[0] - b[2]) / 2, (a[1] + a[3] - b[1] - b[3]) / 2) >= (a[2] - a[0] + b[2] - b[0]) / 2 - 1, 'buttons overlap');
      }
      const before = await page.evaluate(() => window.__game.state.players[0].view);
      await page.evaluate(finger, ['pointerdown', 2, '#fire']);
      await page.evaluate(finger, ['pointermove', 2, '#fire', 90, 0]);
      await until(page, (v) => window.__game.state.players[0].view < v - 0.4, before);
      await page.evaluate(finger, ['pointerup', 2, '#fire']);

      // A shot at the side of the car, from close by.
      await page.evaluate(() => {
        const { state } = window.__game;
        const [car] = state.cars;
        const s = state.combat.shots[state.combat.fired++ % state.combat.shots.length];
        Object.assign(s, { on: true, x: car.x, y: 0.6, z: car.z + 3, vx: 0, vy: 0, vz: -30, life: 1, target: -1, color: 0 });
        Object.assign(s.prev, { x: s.x, y: s.y, z: s.z });
      });
      await until(page, () => window.__game.state.combat.splats.some((p) => p.on === 'car') && window.__game.view.shots.count() > 0);
      // 400 more shots: the lists are fixed, so nothing grows.
      const memory = await page.evaluate(() => {
        const { state, view, go } = window.__game;
        go('paused');
        const { combat } = state;
        const [car] = state.cars;
        const size = () => ({ ...view.renderer.info.memory });
        for (let i = 0; view.blocks.busy && i < 2000; i++) view.draw(state, 1, 0.03);
        const list = [];
        for (let i = 0; i < 400; i++) {
          Object.assign(combat.splats[combat.painted++ % combat.splats.length], { on: i % 2 ? 'ground' : 'car', owner: i % 2 ? null : car, x: car.x, y: i % 2 ? 0 : 0.6, z: car.z + 1, nx: 0, ny: i % 2, nz: i % 2 ? 0 : 1, color: i % 6 });
          Object.assign(combat.hits[combat.ended++ % combat.hits.length], { x: car.x, y: 1, z: car.z });
          if (i % 20 === 0) view.draw(state, 1, 0.03);
          if (i % 200 === 100) list.push(size());
        }
        go('playing');
        return { list, stuck: view.shots.count() };
      });
      assert.deepEqual(memory.list[1], memory.list[0]);
      assert.ok(memory.stuck > 60 && memory.stuck <= 100, `${memory.stuck}`);
      await page.evaluate(finger, ['pointerdown', 3, '#action']);
      await page.evaluate(finger, ['pointerup', 3, '#action']);
      await until(page, () => window.__game.state.players[0].driving && document.getElementById('controls').dataset.mode === 'drive');
      assert.deepEqual((await shown()).sort(), ['brake', 'exit', 'gas'], 'no shooting in the car');
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('a tap on the weapon button takes the next one, it shoots, and the choice is saved', async () => {
    const { page, errors, close } = await onFoot('?test=1&lang=en&quality=standard&drones=0&traffic=0&people=0');
    try {
      const ready = () => until(page, () => Object.keys(window.__game.view.gun.weapons).length === 3 && document.getElementById('swap').getClientRects().length > 0 && document.querySelector('#swap img').naturalWidth > 0);
      await ready();
      const [r, pause] = await page.evaluate(() => ['#swap', '#pause'].map((id) => { const b = document.querySelector(id).getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }));
      assert.ok(r[2] - r[0] >= 44 && r[2] <= pause[0], 'big enough, and not on the pause button');
      for (const name of ['zapper', 'thumper', 'paint', 'zapper', 'thumper']) {
        await page.evaluate(finger, ['pointerdown', 5, '#swap']);
        await page.evaluate(finger, ['pointerup', 5, '#swap']);
        await until(page, (n) => window.__game.state.players[0].weapon === n && document.querySelector('#swap img').src.endsWith(`gun-${n}-1.webp`) && document.querySelector('#swap img').naturalWidth > 0, name);
        await page.screenshot({ path: `${SHOTS}test-weapon-${name}.png` });
      }
      assert.equal(await page.evaluate(() => window.__game.state.combat.fired), 0, 'the button does not shoot');
      await page.evaluate(finger, ['pointerdown', 2, '#fire']);
      await until(page, () => window.__game.state.combat.ended > 1);
      await page.evaluate(finger, ['pointerup', 2, '#fire']);
      await page.reload();
      await until(page, () => window.__game?.state.players[0].weapon === 'thumper');
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('people dance after paint and duck or run from a gun, and are drawn without errors', async () => {
    const { page, errors, close } = await onFoot('?test=1&lang=en&quality=standard&drones=0&traffic=0&people=6');
    try {
      await until(page, () => window.__game.state.people.filter((p) => p.on).length > 3 && window.__game.view.crowd.count() > 0 && Object.keys(window.__game.view.gun.weapons).length === 3);
      const near = await page.evaluate(() => {
        const { state } = window.__game;
        const [player] = state.players;
        const [p] = state.people.filter((one) => one.on).sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z));
        Object.assign(p, { x: player.x + Math.sin(player.view) * 4, z: player.z + Math.cos(player.view) * 4, y: player.y, flee: 0 });
        Object.assign(p.prev, { x: p.x, y: p.y, z: p.z });
        const s = state.combat.shots[state.combat.fired++ % state.combat.shots.length];
        Object.assign(s, { on: true, weapon: 'paint', x: p.x, y: p.y + 1.2, z: p.z + 1.5, vx: 0, vy: 0, vz: -30, life: 1, target: -1, color: 1 });
        Object.assign(s.prev, { x: s.x, y: s.y, z: s.z });
        return state.people.indexOf(p);
      });
      await until(page, (i) => window.__game.state.people[i].dance > 0, near);
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${SHOTS}test-dance.png` });
      await page.evaluate(() => { window.__game.state.players[0].weapon = 'zapper'; });
      await page.evaluate(finger, ['pointerdown', 2, '#fire']);
      await until(page, (i) => { const p = window.__game.state.people[i]; return p.duck > 0 || p.flee > 0; }, near);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}test-duck.png` });
      await page.evaluate(finger, ['pointerup', 2, '#fire']);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
});
