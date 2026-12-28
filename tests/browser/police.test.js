import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { finger, SHOTS, openReady } from './helpers.js';

const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 25000 });
async function playing(lang = 'en') {
  return openReady({ query: `?test=1&lang=${lang}&quality=standard&drones=0&traffic=0&people=0` }, async (page) => {
    await page.tap('#play');
    await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
    await until(page, () => window.__game.view.fleet.ready.police && window.__game.view.gun.ready);
  });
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

// Puts the player, on foot or in his car, on the ring road as far from the garage as it goes.
const farAway = (page) => page.evaluate(() => {
  const { state, city } = window.__game;
  const { x: gx, z: gz } = city.garage;
  const { points } = city.ring;
  let at = 1;
  for (let i = 1; i < points.length - 1; i++) if (Math.hypot(points[i].x - gx, points[i].z - gz) > Math.hypot(points[at].x - gx, points[at].z - gz)) at = i;
  const [p, q] = [points[at], points[at + 1]];
  const heading = Math.atan2(q.x - p.x, q.z - p.z);
  const [x, z] = [p.x - Math.cos(heading) * 2, p.z + Math.sin(heading) * 2];
  const player = state.players[0];
  const body = player.driving ? state.cars[player.car] : player;
  const y = city.height(x, z);
  for (const thing of [body, body.prev]) Object.assign(thing, { x, y, z, heading });
  if (!player.driving) for (const thing of [player, player.prev]) thing.view = heading;
  return Math.hypot(x - gx, z - gz);
});
// Runs in the page from now on: when he was caught, when he could drive again, the longest picture,
// and whether a block was missing on the first picture at the garage.
const watchJump = (page) => page.evaluate(async () => {
  const src = document.querySelector('script[src$="main.js"]').getAttribute('src');
  const { config } = await import(new URL(src.replace('main.js', 'config.js'), document.baseURI).href);
  const { state, city, view, quality } = window.__game;
  const seen = window.__jump = { caught: 0, home: 0, moving: 0, longest: 0, missing: null };
  let last = performance.now();
  const look = (now) => {
    const player = state.players[0];
    if (seen.caught && !seen.moving) seen.longest = Math.max(seen.longest, now - last);
    last = now;
    if (!seen.caught && state.chaos.held) seen.caught = performance.now();
    if (seen.caught && !seen.home && state.chaos.homes) {
      seen.home = performance.now();
      const level = config.quality[quality.level];
      const { x, z } = state.cars[player.car];
      seen.missing = city.pieces.filter((p) => {
        const b = p.bounds;
        const d = Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
        return (d < level.detail && !view.blocks.ready(p.id)) || (d < level.load * 0.7 && !view.blocks.ready(p.id, 'base'));
      }).map((p) => p.id);
    }
    if (seen.home && !seen.moving && Math.hypot(state.cars[player.car].vx, state.cars[player.car].vz) > 2) seen.moving = performance.now();
    if (!seen.moving) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
const visible = (page, ids) => page.evaluate((list) => list.map((id) => document.querySelector(id).getClientRects().length > 0), ids);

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

  for (const driving of [false, true]) {
    test(`caught ${driving ? 'in the car' : 'on foot'}, far away: a ring warns, the screen gets dark, and he drives again at the garage`, async () => {
      const { page, errors, close } = await playing();
      try {
        const way = driving ? 'car' : 'foot';
        if (!driving) {
          await page.evaluate(finger, ['pointerdown', 1, '#exit']);
          await page.evaluate(finger, ['pointerup', 1, '#exit']);
          await until(page, () => !window.__game.state.players[0].driving);
        }
        assert.ok(await farAway(page) > 500);
        await page.waitForTimeout(800);
        assert.deepEqual(await visible(page, ['#catch', '#alarm', '#caught']), [false, false, false]);
        await watchJump(page);
        await chased(page, driving ? 7 : 5);
        await until(page, () => window.__game.state.chaos.grip > 1.8);
        assert.deepEqual(await visible(page, ['#catch', '#alarm', '#caught']), [true, true, false]);
        await page.screenshot({ path: `${SHOTS}test-warning-${way}.png` });
        await until(page, () => window.__game.state.chaos.held);
        await until(page, () => window.__jump.home > 0);
        assert.equal(await page.textContent('#caught'), 'The police got you!');
        assert.deepEqual(await visible(page, ['#catch', '#caught', '#stars']), [false, true, false]);
        await page.evaluate(finger, ['pointerdown', 3, '#gas']);
        await until(page, () => window.__jump.moving > 0);
        await page.evaluate(finger, ['pointerup', 3, '#gas']);
        const jump = await page.evaluate(() => window.__jump);
        const ms = (to) => Math.round(to - jump.caught);
        console.log(`${way}: at the garage after ${ms(jump.home)} ms, driving after ${ms(jump.moving)} ms, longest picture ${Math.round(jump.longest)} ms`);
        assert.ok(ms(jump.moving) < 2000, `${ms(jump.moving)} ms`);
        assert.deepEqual(jump.missing, []);
        const [x, z] = await page.evaluate(() => { const { state, city } = window.__game; const car = state.cars[state.players[0].car]; return [car.x - city.garage.x, car.z - city.garage.z]; });
        assert.ok(Math.hypot(x, z) < 30, `${x} ${z}`);
        await page.waitForTimeout(700);
        await page.screenshot({ path: `${SHOTS}test-garage-${way}.png` });
        assert.deepEqual(errors, []);
      } finally { await close(); }
    });
  }

  test('5 stars bring 4 cars and 3 drones, with their dots, and one that is shut down smokes or keeps the paint', async () => {
    const { page, errors, close } = await playing();
    try {
      await page.evaluate(finger, ['pointerdown', 1, '#exit']);
      await page.evaluate(finger, ['pointerup', 1, '#exit']);
      await until(page, () => !window.__game.state.players[0].driving);
      // In the middle of a street, looking along it. Nobody is caught during this test.
      await page.evaluate(() => {
        const { state } = window.__game;
        const player = state.players[0];
        Object.assign(player, { x: player.x + 12, z: 8, view: Math.PI / 2, heading: Math.PI / 2 });
        Object.assign(player.prev, { x: player.x, z: player.z, view: player.view, heading: player.heading });
        window.__free = setInterval(() => { state.chaos.grip = 0; }, 100);
        // The longest picture while the police come for the first time.
        const seen = window.__frames = { longest: 0 };
        let last = performance.now();
        const look = (now) => { seen.longest = Math.max(seen.longest, now - last); last = now; if (!state.police.units.some((u) => u.on) || !state.police.drones.some((d) => d.on)) requestAnimationFrame(look); };
        requestAnimationFrame(look);
        state.smashed += 160;
      });
      await page.waitForFunction(() => { const { police } = window.__game.state; return police.units.filter((u) => u.on).length === 4 && police.drones.filter((d) => d.on).length === 3; }, null, { timeout: 60000 });
      console.log(`longest picture while the first police came: ${Math.round(await page.evaluate(() => window.__frames.longest))} ms`);
      // All of them in front of him, for the picture.
      const gather = () => page.evaluate(() => {
        const { state, city } = window.__game;
        const player = state.players[0];
        const [sin, cos] = [Math.sin(player.view), Math.cos(player.view)];
        const at = (ahead, side) => ({ x: player.x + sin * ahead + cos * side, z: player.z + cos * ahead - sin * side });
        [[13, 3.5], [20, -4], [28, 3.5], [36, -4]].forEach(([ahead, side], i) => {
          const unit = state.police.units[i];
          const car = state.cars[unit.slot];
          Object.assign(car, at(ahead, side), { heading: player.view + Math.PI + 0.4 * (i % 2 ? 1 : -1), vx: 0, vz: 0 });
          Object.assign(car.prev, { x: car.x, z: car.z, heading: car.heading });
          Object.assign(unit, { road: false, sees: true, look: 1 });
        });
        state.police.drones.forEach((d, i) => {
          Object.assign(d, at(12 + i * 4, i * 4 - 4), { y: city.height(player.x, player.z) + 4.2, vx: 0, vz: 0 });
          Object.assign(d.prev, { x: d.x, y: d.y, z: d.z });
        });
      });
      await gather();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${SHOTS}test-five-stars.png` });
      // All seven at the same time. A drone is away for a moment about every 4 s, so one look is not enough.
      await page.waitForFunction(() => window.__game.state.marks.length === 7, null, { timeout: 30000 });
      // One hit is missing on each car: paint covers it, a gun makes it smoke. The drones are out of the way.
      for (const [weapon, so] of [['paint', 1], ['zapper', 2]]) {
        await gather();
        await page.evaluate((name) => {
          const { state } = window.__game;
          for (const d of state.police.drones) d.on = false;
          state.police.calm = state.police.droneCalm = 60;
          for (const unit of state.police.units) if (unit.on) unit.hits = 11;
          state.players[0].weapon = name;
        }, weapon);
        await page.evaluate(finger, ['pointerdown', 2, '#fire']);
        await until(page, (n) => window.__game.state.cars.filter((car) => car.on && car.role === 'wreck').length >= n, so);
        await page.evaluate(finger, ['pointerup', 2, '#fire']);
        await page.waitForTimeout(700);
        await page.screenshot({ path: `${SHOTS}test-shut-${weapon}.png` });
      }
      await page.tap('#pause');
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${SHOTS}test-police-map.png` });
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('the text after a catch fits in all three languages', async () => {
    for (const [lang, text] of [['en', 'The police got you!'], ['ru', 'Полиция поймала!'], ['hy', 'Ոստիկանությունը բռնեց']]) {
      const { page, errors, close } = await playing(lang);
      try {
        await page.evaluate(() => {
          const { state } = window.__game;
          state.chaos.caughtAt = state.time;
        });
        await until(page, () => document.getElementById('caught').classList.contains('on'));
        assert.equal(await page.textContent('#caught'), text);
        const box = await page.evaluate(() => { const el = document.getElementById('caught'); return { wide: el.scrollWidth <= el.clientWidth, high: el.getBoundingClientRect().height }; });
        assert.ok(box.wide && box.high < 60, 'one line');
        await page.screenshot({ path: `${SHOTS}test-caught-${lang}.png` });
        assert.deepEqual(errors, []);
      } finally { await close(); }
    }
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
