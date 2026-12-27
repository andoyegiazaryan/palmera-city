import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { finger, open, SHOTS } from './helpers.js';

const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 25000 });
async function playing(lang = 'en') {
  const game = await open({ query: `?test=1&lang=${lang}&quality=standard&drones=0&traffic=0&people=0` });
  await game.page.tap('#play');
  await game.page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
  await until(game.page, () => window.__game.view.fleet.ready.police && window.__game.view.gun.ready);
  return game;
}
// One star, and wait until the police car is there. Then it stands this far in front of the player.
async function chased(page, ahead) {
  await page.evaluate(() => { window.__game.state.smashed += 10; });
  await until(page, () => window.__game.state.police.units[0].on && document.querySelectorAll('#stars.on .earned').length === 1);
  const from = await page.evaluate(() => {
    const { state } = window.__game;
    const unit = state.police.units[0];
    const car = state.cars[unit.slot];
    const mine = state.cars[0];
    const player = state.players[0];
    const body = player.driving ? mine : player;
    return Math.hypot(car.x - body.x, car.z - body.z);
  });
  await page.evaluate((far) => {
    const { state } = window.__game;
    const unit = state.police.units[0];
    const car = state.cars[unit.slot];
    const player = state.players[0];
    const body = player.driving ? state.cars[player.car] : player;
    const facing = player.driving ? body.heading : player.view;
    Object.assign(car, { x: body.x + Math.sin(facing) * far, z: body.z + Math.cos(facing) * far, heading: facing + Math.PI, vx: 0, vz: 0 });
    Object.assign(car.prev, { x: car.x, z: car.z, heading: car.heading });
    Object.assign(unit, { road: false, sees: true, look: 1 });
  }, ahead);
  return from;
}

describe('police', { concurrency: 2 }, () => {
  test('a star brings a police car, the stars blink while escaping, and a short text says so', async () => {
    const { page, errors, close } = await playing();
    try {
      const shown = () => page.evaluate(() => ['#stars', '#banner'].map((id) => document.querySelector(id).getClientRects().length > 0));
      assert.deepEqual(await shown(), [false, false]);
      assert.ok(await chased(page, 14) >= 60, 'it came from far away');
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOTS}test-police.png` });
      const [stars, pause, map] = await page.evaluate(() => ['#stars', '#pause', '#minimap'].map((id) => { const b = document.querySelector(id).getBoundingClientRect(); return [b.left, b.right]; }));
      assert.ok(stars[0] > map[1] && stars[1] < pause[0] - 70, 'between the map and the buttons');
      // It is gone: the stars blink, and after 10 seconds they are gone too.
      await page.evaluate(() => {
        const { state } = window.__game;
        state.cars[state.police.units[0].slot].on = false;
        state.chaos.armed = true;
      });
      await until(page, () => document.getElementById('stars').classList.contains('blink'));
      await page.screenshot({ path: `${SHOTS}test-police-blink.png` });
      await until(page, () => window.__game.state.chaos.away > 1);
      await page.evaluate(() => { window.__game.state.chaos.away = 9.8; });
      await until(page, () => document.getElementById('banner').classList.contains('on'));
      assert.equal(await page.textContent('#banner'), 'You escaped!');
      await page.screenshot({ path: `${SHOTS}test-escaped-en.png` });
      assert.deepEqual(await shown(), [false, true]);
      await until(page, () => !document.getElementById('banner').classList.contains('on'));
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('on foot the police car can be aimed at, is hit and keeps the paint, and nobody can get into it', async () => {
    const { page, errors, close } = await playing();
    try {
      await page.evaluate(finger, ['pointerdown', 1, '#exit']);
      await page.evaluate(finger, ['pointerup', 1, '#exit']);
      await until(page, () => !window.__game.state.players[0].driving);
      // Away from his own car, looking along the street.
      await page.evaluate(() => {
        const player = window.__game.state.players[0];
        Object.assign(player, { x: player.x + 12, z: 8, view: Math.PI / 2, heading: Math.PI / 2 });
        Object.assign(player.prev, { x: player.x, z: player.z, view: player.view, heading: player.heading });
      });
      await chased(page, 12);
      await until(page, () => document.getElementById('target').classList.contains('on'));
      await page.evaluate(finger, ['pointerdown', 2, '#fire']);
      await until(page, () => window.__game.state.police.units[0].hits > 2 && window.__game.view.shots.count() > 0);
      await page.screenshot({ path: `${SHOTS}test-police-hit.png` });
      await page.evaluate(finger, ['pointerup', 2, '#fire']);
      const { points, splats } = await page.evaluate(() => {
        const { state } = window.__game;
        const car = state.cars[state.police.units[0].slot];
        return { points: state.chaos.points, splats: state.combat.splats.filter((p) => p.owner === car).length };
      });
      assert.ok(points > 12 && splats > 0, `${points}, ${splats}`);
      // Next to it there is no button to get in.
      await page.evaluate(() => {
        const { state } = window.__game;
        const car = state.cars[state.police.units[0].slot];
        const player = state.players[0];
        Object.assign(player, { x: car.x + Math.cos(car.heading) * 1.7, z: car.z - Math.sin(car.heading) * 1.7 });
        Object.assign(player.prev, { x: player.x, z: player.z });
      });
      await page.waitForTimeout(400);
      assert.equal(await page.evaluate(() => window.__game.state.players[0].action), null);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('the escape text fits in Russian and Armenian', async () => {
    for (const [lang, text] of [['ru', 'Побег удался!'], ['hy', 'Փախուստը հաջողվեց']]) {
      const { page, errors, close } = await playing(lang);
      try {
        await page.evaluate(() => {
          const { state } = window.__game;
          state.chaos.escaped = state.time;
        });
        await until(page, () => document.getElementById('banner').classList.contains('on'));
        assert.equal(await page.textContent('#banner'), text);
        const box = await page.evaluate(() => { const el = document.getElementById('banner'); return { wide: el.scrollWidth <= el.clientWidth, high: el.getBoundingClientRect().height }; });
        assert.ok(box.wide && box.high < 60, 'one line');
        await page.screenshot({ path: `${SHOTS}test-escaped-${lang}.png` });
        assert.deepEqual(errors, []);
      } finally { await close(); }
    }
  });
});
