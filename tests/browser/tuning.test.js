// Tuning in the running game: buying one of each kind, the saved game, an old saved game, and his own car that
// comes back. Nothing here depends on how fast the computer is: the tests wait for the thing itself.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { PARTS } from '../../src/data/tuning.js';
import { finger, open, SHOTS } from './helpers.js';

const QUIET = '?test=1&lang=en&quality=standard&traffic=0&people=0&drones=0&police=0&thieves=0';
const KEY = 'palmera-city.progress';
const LIMIT = { timeout: 240000 };

const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 45000 });
const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
const car = (page) => page.evaluate(() => {
  const { state } = window.__game;
  const own = state.cars[0];
  return { coins: state.coins, paint: own.paint, on: { ...state.tuning.on }, own: { ...state.tuning.own }, x: own.x, z: own.z, tuned: own.tune === state.tuning.on };
});

async function play(page, coins) {
  await page.tap('#play');
  await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
  if (coins !== undefined) await page.evaluate((n) => { window.__game.state.coins = n; }, coins);
}
async function enterGarage(page) {
  await page.evaluate(() => {
    const own = window.__game.state.cars[0];
    Object.assign(own, { x: -8.7, y: 0.15, z: 58.5, heading: 0, vx: 0, vz: 0 });
    Object.assign(own.prev, { x: own.x, y: own.y, z: own.z, heading: own.heading });
  });
  await until(page, () => document.getElementById('exit').classList.contains('paint'));
  await page.evaluate(finger, ['pointerdown', 7, '#exit']);
  await page.evaluate(finger, ['pointerup', 7, '#exit']);
  await until(page, () => window.__game.state.garage.phase === 'choose');
  await page.waitForSelector('#buy');
}
const openPart = (page, part) => page.tap(`#parts button:nth-child(${PARTS.indexOf(part) + 1})`);
const choice = (page, part, i) => page.tap(`#choices [data-part="${part}"] .row:first-child button:nth-child(${i + 1}), #choices [data-part="${part}"] #colors button:nth-child(${i + 1})`);
async function buy(page) {
  const bought = await page.evaluate(() => window.__game.state.garage.bought);
  await page.tap('#buy');
  await until(page, (n) => window.__game.state.garage.bought === n + 1, bought);
}
const leave = async (page) => {
  await page.tap('#leave');
  await until(page, () => window.__game.state.garage.phase === 'off' && !document.body.classList.contains('in-garage'));
};

describe('tuning', { concurrency: 2 }, () => {

test('he buys one of each kind, and after a new load his car has all of it and he can change back for free', LIMIT, async () => {
  const { page, errors, close } = await open({ query: QUIET });
  try {
    await play(page, 2000);
    await enterGarage(page);
    // What he only looks at has a coin, what is his a green check, and leaving is the red cross.
    const marks = (part) => page.$$eval(`#choices [data-part="${part}"] .row:first-child button, #choices [data-part="${part}"] #colors button`, (list) => list.map((b) => (b.classList.contains('own') ? 'his' : b.classList.contains('try') ? 'coin' : '')));
    const leaving = () => page.evaluate(() => [document.getElementById('leave').classList.contains('done'), document.getElementById('leave').getAttribute('aria-label')]);
    await choice(page, 'color', 12);
    await until(page, () => document.querySelector('#colors button:nth-child(13)').classList.contains('try'));
    assert.deepEqual((await marks('color')).filter(Boolean), ['his', 'coin']);
    assert.deepEqual(await leaving(), [false, 'Close']);
    await page.screenshot({ path: `${SHOTS}tuning-unpaid.png` });
    await buy(page);
    await until(page, () => document.querySelector('#colors button:nth-child(13)').classList.contains('own'));
    assert.deepEqual((await marks('color')).filter(Boolean), ['his', 'his']);
    // Now a car that drives out: nothing that he bought is taken away.
    assert.deepEqual(await leaving(), [true, 'Drive out']);
    await page.screenshot({ path: `${SHOTS}tuning-bought.png` });
    for (const [part, i] of [['paint', 3], ['tint', 2], ['engine', 1], ['tires', 1]]) {
      await openPart(page, part);
      await choice(page, part, i);
      await buy(page);
    }
    await openPart(page, 'stripes');
    await choice(page, 'stripes', 2);
    await page.tap('#tones button:nth-child(4)');
    await buy(page);
    // Level 3 is not for now: the price shakes, and nothing is taken.
    await openPart(page, 'engine');
    await choice(page, 'engine', 3);
    await until(page, () => ['a', 'b'].includes(document.getElementById('price').className.split(' ').pop()));
    await leave(page);
    const after = await car(page);
    const want = { color: 12, paint: 3, stripes: 2, stripeColor: 3, tint: 2, wheels: 0, wing: 0, horn: 0, engine: 1, tires: 1 };
    assert.deepEqual(after.on, want);
    assert.equal(after.coins, 2000 - 100 - 50 - 200 - 150 - 75);       // the first color was free
    assert.equal(after.tuned, true);
    await until(page, (key) => JSON.parse(localStorage.getItem(key))?.cars?.sports.on.tires === 1, KEY);
    await page.reload();
    const fresh = await car(page);
    assert.deepEqual([fresh.on, fresh.own, fresh.paint, fresh.coins], [want, after.own, after.paint, after.coins]);
    await play(page);
    await page.screenshot({ path: `${SHOTS}tuned-drive.png` });
    // Back to the car as it came, for nothing, and there again. A new visit starts with the cross.
    await enterGarage(page);
    assert.equal(await page.evaluate(() => document.getElementById('leave').classList.contains('done')), false);
    for (const part of ['paint', 'engine']) {
      await openPart(page, part);
      await until(page, () => document.getElementById('price').classList.contains('own'));
      await choice(page, part, 0);
      await buy(page);
      await choice(page, part, want[part]);
      await buy(page);
    }
    await leave(page);
    assert.deepEqual([(await car(page)).on, (await car(page)).coins], [want, after.coins]);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a saved game from before the tuning loads with all it had, and stays as it is until he buys', LIMIT, async () => {
  const old = { v: 1, coins: 300, color: 4, freeColorUsed: true, secrets: [true, false, false], firstFight: true };
  const init = `if (!localStorage.getItem('old-once')) { localStorage.setItem('old-once', '1'); localStorage.setItem('${KEY}', '${JSON.stringify(old)}'); }`;
  const { page, errors, close } = await open({ query: QUIET, init });
  try {
    const at = await car(page);
    assert.deepEqual([at.coins, at.on.color, at.paint, at.own.color], [300, 4, 15, 1 | 1 << 4]);
    assert.deepEqual(await page.evaluate(() => [window.__game.state.secrets, window.__game.state.freeColorUsed]), [[true, false, false], true]);
    await play(page);
    await page.waitForTimeout(3000);
    assert.deepEqual(await saved(page), old);
    await enterGarage(page);
    await openPart(page, 'tint');
    await choice(page, 'tint', 1);
    await buy(page);
    await leave(page);
    await until(page, (key) => JSON.parse(localStorage.getItem(key))?.v === 4, KEY);
    const now = await saved(page);
    assert.deepEqual([now.coins, now.color, now.freeColorUsed, now.secrets, now.firstFight, now.cars.sports.on.tint], [250, 4, true, [true, false, false], true, 1]);
    await page.reload();
    assert.deepEqual([(await car(page)).paint, (await car(page)).on.tint], [15, 1]);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('his car that he left far away stands beside the garage again, and the traffic leaves it there', LIMIT, async () => {
  const { page, errors, close } = await open({ query: QUIET.replace('traffic=0', 'traffic=3') });
  try {
    await play(page);
    await page.evaluate(() => {
      const { state } = window.__game;
      const own = state.cars[0];
      Object.assign(own, { x: -200, z: -200, y: 0, vx: 0, vz: 0, role: 'parked' });
      Object.assign(own.prev, { x: -200, z: -200, y: 0 });
      const player = state.players[0];
      Object.assign(player, { driving: false, x: 120, z: 100, y: 0.15, view: 0, heading: 0 });
      Object.assign(player.prev, { x: 120, z: 100, y: 0.15, view: 0, heading: 0 });
    });
    await until(page, () => Math.hypot(window.__game.state.cars[0].x + 13.4, window.__game.state.cars[0].z - 69) < 0.5);
    assert.equal(await page.evaluate(() => window.__game.state.cars[0].on), true);
    // He walks to the garage and finds it there.
    await page.evaluate(() => {
      const player = window.__game.state.players[0];
      Object.assign(player, { x: -10.5, z: 75, view: Math.PI, heading: Math.PI });
      Object.assign(player.prev, { x: -10.5, z: 75, view: Math.PI, heading: Math.PI });
    });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}own-car-home.png` });
    assert.equal(await page.evaluate(() => window.__game.state.cars[0].on), true);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});


// How many copies of each wheel design and wing are drawn, and how many of the wheels that the car came with.
const drawn = (page) => page.evaluate(() => {
  const meshes = [];
  window.__game.view.scene.traverse((o) => { if (o.isInstancedMesh && o.material.name === 'carParts') meshes.push(o); });
  return meshes.map((mesh) => (mesh.visible ? mesh.count : 0));
});
const partsAsked = (page) => page.evaluate(() => performance.getEntriesByType('resource').filter((e) => e.name.includes('parts-') || e.name.includes('/wheel-')).length);

test('wheels, rear wing and horn: they load only when needed, are bought, drawn and there after a new load', LIMIT, async () => {
  // The game loads more files than the browser lists by itself.
  const { page, errors, close } = await open({ query: QUIET, init: 'performance.setResourceTimingBufferSize(2000);' });
  try {
    await play(page, 1000);
    await page.waitForLoadState('networkidle');
    assert.equal(await partsAsked(page), 0);
    await enterGarage(page);
    await until(page, () => window.__game.view.scene.getObjectByProperty('isInstancedMesh', true) !== undefined);
    await until(page, () => [...document.querySelectorAll('#choices img')].every((img) => img.complete && img.naturalWidth === 128));
    for (const [part, i] of [['wheels', 2], ['wing', 2], ['horn', 3]]) {
      await openPart(page, part);
      await choice(page, part, i);
      await buy(page);
    }
    assert.deepEqual((await car(page)).coins, 1000 - 150 - 150 - 50);
    // Wheels 2 on four places, the big wing once.
    await until(page, () => { let found = false; window.__game.view.scene.traverse((o) => { found ||= o.material?.name === 'carParts'; }); return found; });
    await page.waitForTimeout(300);
    assert.deepEqual(await drawn(page), [0, 4, 0, 0, 0, 1]);
    await leave(page);
    assert.deepEqual(await drawn(page), [0, 4, 0, 0, 0, 1]);
    await page.screenshot({ path: `${SHOTS}tuned-wheels-wing.png` });
    // He walks far away: his car keeps them.
    await page.evaluate(() => {
      const { state } = window.__game;
      const own = state.cars[0];
      const player = state.players[0];
      Object.assign(player, { driving: false, x: own.x + 60, z: own.z, y: 0.15, view: -Math.PI / 2, heading: -Math.PI / 2 });
      Object.assign(player.prev, { x: player.x, z: player.z, y: 0.15, view: player.view, heading: player.heading });
    });
    await page.waitForTimeout(400);
    assert.deepEqual(await drawn(page), [0, 4, 0, 0, 0, 1]);
    // His new parts cost two draw calls, near his car and far from it. Far away the simple model is drawn, without
    // the wheels that it has.
    const calls = async (wheels, wing) => {
      await page.evaluate(([wheels, wing]) => Object.assign(window.__game.state.tuning.on, { wheels, wing }), [wheels, wing]);
      await page.waitForTimeout(400);
      return page.evaluate(() => window.__game.view.renderer.info.render.calls);
    };
    const stock = await calls(0, 0);
    const tuned = await calls(2, 2);
    assert.ok(tuned - stock > 0 && tuned - stock <= 2, `far: ${stock} and ${tuned}`);
    await until(page, (key) => JSON.parse(localStorage.getItem(key))?.cars?.sports.on.horn === 3, KEY);
    await page.reload();
    await play(page);
    await until(page, () => performance.getEntriesByType('resource').some((e) => e.name.includes('parts-')));
    await page.waitForTimeout(1000);
    assert.deepEqual(await drawn(page), [0, 4, 0, 0, 0, 1]);
    assert.deepEqual([(await car(page)).on.wheels, (await car(page)).on.wing, (await car(page)).on.horn], [2, 2, 3]);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

// Where a point of his car is seen in the garage, and whether a button lies over it.
const seen = (page, [x, y, z], viewport) => page.evaluate(([x, y, z, viewport]) => {
  const { state, view, city } = window.__game;
  const own = state.cars[0];
  const camera = view.camera;
  const side = (camera.position.x - own.x) * Math.cos(own.heading) - (camera.position.z - own.z) * Math.sin(own.heading) >= 0 ? 1 : -1;
  const at = camera.position.clone().set(
    own.x + side * x * Math.cos(own.heading) + z * Math.sin(own.heading), 0.15 + y,
    own.z - side * x * Math.sin(own.heading) + z * Math.cos(own.heading)).project(camera);
  const [wide, high] = [Math.max(viewport.width, viewport.height), Math.min(viewport.width, viewport.height)];
  let px = (at.x + 1) / 2 * wide;
  let py = (1 - at.y) / 2 * high;
  if (viewport.height > viewport.width) [px, py] = [viewport.width - py, px];
  const on = document.elementFromPoint(px, py);
  return { on: on?.id || on?.tagName, inside: Math.abs(at.x) < 1 && Math.abs(at.y) < 1, z: camera.position.z, x: camera.position.x };
}, [x, y, z, viewport]);

test('the camera goes near the wheel and behind the wing, stays in the garage, and no button covers them', LIMIT, async () => {
  for (const viewport of [{ width: 640, height: 360 }, { width: 360, height: 640 }]) {
    for (const backwards of [false, true]) {
      const { page, errors, close } = await open({ query: QUIET, viewport });
      try {
        await play(page, 1000);
        // The giant car of the code is its usual size in the garage.
        await page.evaluate(() => { window.__game.state.cheats.giant = true; });
        await enterGarage(page);
        if (backwards) await page.evaluate(() => {
          const own = window.__game.state.cars[0];
          own.heading += Math.PI;
          own.prev.heading = own.heading;
        });
        for (const [part, point] of [['wheels', [0.99, 0.385, -1.315]], ['wing', [0, 1.0, -1.7]]]) {
          await openPart(page, part);
          await page.waitForTimeout(2500);
          const at = await seen(page, point, viewport);
          assert.deepEqual([at.inside, at.on], [true, 'view'], `${part} ${viewport.width} ${backwards}: ${JSON.stringify(at)}`);
          // The room: 5 m wide around the middle of the door, 8 m deep behind it (west of x -15).
          assert.ok(at.x > -23 && at.x < -15 && Math.abs(at.z - 61) < 2.3, `camera at ${at.x} ${at.z}`);
          await page.screenshot({ path: `${SHOTS}garage-${part}-${viewport.width}${backwards ? '-back' : ''}.png` });
        }
        assert.deepEqual(errors, []);
      } finally { await close(); }
    }
  }
});

const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const shown = (page, selectors) => page.evaluate((selectors) => selectors.map((s) => {
  const el = document.querySelector(s);
  const r = el.getBoundingClientRect();
  return { id: s, visible: r.width > 0 && getComputedStyle(el).visibility !== 'hidden', left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}), selectors);

test('the horn button is there while he drives, free of the others, on small phones and turned', LIMIT, async () => {
  for (const viewport of [{ width: 896, height: 414 }, { width: 667, height: 375 }, { width: 640, height: 360 }, { width: 360, height: 640 }]) {
    const { page, errors, close } = await open({ query: QUIET, viewport });
    try {
      await play(page);
      await until(page, () => document.getElementById('horn').getBoundingClientRect().width > 0);
      const [horn, ...others] = await shown(page, ['#horn', '#gas', '#brake', '#exit', '#pause', '#minimap', '#coins', '#phone']);
      assert.ok(horn.width >= 48 && horn.height >= 48, `${horn.width} x ${horn.height}`);
      assert.ok(horn.left >= 24 && horn.top >= 24 && horn.right <= viewport.width - 24 && horn.bottom <= viewport.height - 24, JSON.stringify(horn));
      for (const other of others) if (other.visible) assert.ok(!overlap(horn, other), `the horn lies on ${other.id} at ${viewport.width}`);
      // On foot it is gone.
      await page.evaluate(finger, ['pointerdown', 2, '#exit']);
      await page.evaluate(finger, ['pointerup', 2, '#exit']);
      await until(page, () => !window.__game.state.players[0].driving);
      await until(page, () => document.getElementById('horn').getBoundingClientRect().width === 0);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  }
});

const honking = (page) => page.evaluate(() => [window.__game.input.horn, window.__game.sound.action.speaker.honking > 0]);
// Which tunes were played since the last look.
const tunes = (page) => page.evaluate(() => window.tunes.splice(0));
const listen = (page) => page.evaluate(() => {
  const speaker = window.__game.sound.action.speaker;
  const play = speaker.play.bind(speaker);
  window.tunes = [];
  speaker.play = (name, ...rest) => { if (name.startsWith('horn')) window.tunes.push(name); return play(name, ...rest); };
});

test('the plain horn sounds as long as it is held, and no pause, phone, app switch or turn leaves it stuck', LIMIT, async () => {
  const { page, errors, close } = await open({ query: QUIET });
  try {
    await play(page);
    await until(page, () => window.__game.sound.action.speaker !== undefined);
    await listen(page);
    const hold = async () => {
      await page.evaluate(finger, ['pointerdown', 3, '#horn']);
      await until(page, () => window.__game.sound.action.speaker.honking > 0);
    };
    const quiet = () => until(page, () => !window.__game.input.horn && window.__game.sound.action.speaker.honking === 0);
    // With the gas held by the same thumb's neighbour: both work.
    await page.evaluate(finger, ['pointerdown', 1, '#gas']);
    await hold();
    await page.waitForTimeout(800);
    assert.deepEqual(await honking(page), [true, true]);
    assert.equal(await page.evaluate(() => window.__game.input.gas), true);
    await page.evaluate(finger, ['pointerup', 3, '#horn']);
    await quiet();
    await page.evaluate(finger, ['pointerup', 1, '#gas']);
    for (const [away, back] of [
      [() => page.tap('#pause'), () => page.tap('text=Continue')],
      [() => page.tap('#phone'), () => page.tap('#hang-up')],
      [() => page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); }),
        async () => { await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); }); await page.tap('text=Continue'); }],
      [() => page.setViewportSize({ width: 390, height: 844 }), () => page.setViewportSize({ width: 844, height: 390 })],
    ]) {
      await hold();
      await away();
      await page.waitForTimeout(400);
      await quiet();
      await back();
      await until(page, () => document.body.dataset.screen === 'playing');
      await page.waitForTimeout(300);
      await quiet();
    }
    assert.deepEqual(await tunes(page), []);                      // the plain one is no tune
    // A tune of his own car plays once for each touch, and not the plain horn with it.
    await page.evaluate(() => { window.__game.state.tuning.on.horn = 2; });
    await page.evaluate(finger, ['pointerdown', 3, '#horn']);
    await page.waitForTimeout(600);
    await page.evaluate(finger, ['pointerup', 3, '#horn']);
    assert.equal(await page.evaluate(() => window.__game.sound.action.speaker.honking), 0);
    assert.deepEqual([...new Set(await tunes(page))], ['horn2']);
    // Another car has the plain one.
    await page.evaluate(() => {
      const { state } = window.__game;
      state.players[0].car = state.cars.findIndex((c) => !c.own && c.on !== false);
    });
    await hold();
    await page.evaluate(finger, ['pointerup', 3, '#horn']);
    await quiet();
    assert.deepEqual(await tunes(page), []);
    assert.equal(await page.evaluate(() => window.__game.state.chaos.points), 0);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

});
