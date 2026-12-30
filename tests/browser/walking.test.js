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
        const [{ createFollowCamera }, { createWorld }, { city }, { createCar }] = await Promise.all([from(`${src}render/camera.js`), from(`${src}sim/world.js`), from(`${src}data/city.js`), from(`${src}state.js`)]);
        const world = createWorld(city);
        const car = createCar({ x: 0, z: 0, heading: 0 });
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

  // A car of the giant code is higher than the camera of somebody on foot, and a squeezed camera is right over it.
  test('the camera is never inside a giant car, nor in a building next to one, also in a jump and as it grows', { timeout: 600000 }, async () => {
    const { page, errors, close } = await open();
    try {
      const results = {};
      for (const type of ['sports', 'van', 'truck']) {
        results[type] = await page.evaluate(async (type) => {
          const from = (path) => import(new URL(path, document.baseURI).href);
          const src = document.querySelector('script[src$="main.js"]').getAttribute('src').replace('main.js', '');
          const [{ createFollowCamera }, { createWorld }, { city }, { createCar }, { carType, giantType }, { hasRoom }, { config }] = await Promise.all(
            ['render/camera.js', 'sim/world.js', 'data/city.js', 'state.js', 'sim/types.js', 'sim/cheats.js', 'config.js'].map((file) => from(`${src}${file}`)));
          const world = createWorld(city);
          const small = carType(type);
          const size = giantType(type).size;
          const car = createCar({ x: 0, z: 0, heading: 0 }, type);
          const bad = {};
          const count = { driving: 0, jumping: 0, walking: 0 };
          // How the car is drawn, see render/fleet.js: true when the camera is in it, or nearly (its near side is at 0.3 m).
          const inCar = ({ x, y, z }) => {
            const scale = 1 + (size - 1) * car.grow * car.grow * (3 - 2 * car.grow);
            const [sin, cos] = [Math.sin(car.heading), Math.cos(car.heading)];
            const [dx, dz] = [x - car.x, z - car.z];
            return Math.abs(dx * sin + dz * cos - small.middle * scale) < (small.length * scale) / 2 + 0.25
              && Math.abs(dx * cos - dz * sin) < small.half * scale + 0.25 && y - car.y < small.height * scale + 0.25;
          };
          const check = (follow, how) => {
            const { position } = follow.camera;
            count[how]++;
            const wrong = !Number.isFinite(position.x + position.y + position.z) ? 'broken' : world.inBuilding(position.x, position.z, 0.25, position.y - 0.65) ? 'building' : inCar(position) ? 'car' : null;
            if (!wrong) return;
            const key = `${how}: ${wrong}`;
            bad[key] ??= { n: 0, at: `${car.x.toFixed(1)}, ${car.z.toFixed(1)}, grow ${car.grow}, camera ${position.x.toFixed(1)} ${position.y.toFixed(1)} ${position.z.toFixed(1)}` };
            bad[key].n++;
          };
          const places = [];
          for (const b of city.buildings) {
            for (const gap of [2.4, 4.6]) {
              for (let t = -1; t <= 1; t += 0.5) {
                places.push([b.x + t * (b.w / 2 + gap), b.z - b.d / 2 - gap], [b.x + t * (b.w / 2 + gap), b.z + b.d / 2 + gap]);
                places.push([b.x - b.w / 2 - gap, b.z + t * (b.d / 2 + gap)], [b.x + b.w / 2 + gap, b.z + t * (b.d / 2 + gap)]);
              }
            }
          }
          const follow = createFollowCamera(world);
          let stood = 0;
          for (const [i, [x, z]] of places.entries()) {
            for (let k = 0; k < 8; k++) {
              const heading = (k * Math.PI) / 4;
              if (!hasRoom(world, giantType(type), x, z, heading)) continue;
              stood++;
              Object.assign(car, { x, y: world.groundHeight(x, z), z, heading });
              // Driving: the camera turned all around, the car giant, half grown, and shrinking.
              for (const [giant, grow] of [[true, 1], [true, 0.5], [false, 0.5]]) {
                Object.assign(car, { giant, grow });
                follow.jump();
                for (let a = 0; a < 8; a++) {
                  follow.drive(car, heading, (a * Math.PI) / 4, car, 0, 1);      // one long step: the camera is where it wants to be
                  check(follow, 'driving');
                }
              }
              // A super jump, at some of the places: the camera follows it softly, the car does not wait.
              if ((i + k) % 17 === 0) {
                for (const [giant, grow] of [[true, 1], [false, 0]]) {
                  for (const look of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
                    Object.assign(car, { giant, grow, y: world.groundHeight(x, z) });
                    const ground = car.y;
                    follow.jump();
                    for (let time = 0; time < (2 * config.cheats.jump.car) / config.car.gravity; time += 1 / 30) {
                      car.y = ground + config.cheats.jump.car * time - (config.car.gravity * time * time) / 2;
                      follow.drive(car, heading, look, car, 0, 1 / 30);
                      check(follow, 'jumping');
                    }
                    car.y = ground;
                  }
                }
              }
              // On foot beside the parked giant, on all four sides, looking all around.
              if (k % 2) continue;
              Object.assign(car, { giant: true, grow: 1 });
              const half = small.half * size;
              const long = (small.length * size) / 2;
              for (const [across, along] of [[half + 0.35, 0], [-half - 0.35, 0], [half + 1.8, 0], [0, long + 0.35], [0, -long - 0.35], [0, -long - 1.8]]) {
                const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
                const at = along + small.middle * size;
                const [px, pz] = [x + sin * at + cos * across, z + cos * at - sin * across];
                if (world.inBuilding(px, pz, 0.3)) continue;
                follow.jump();
                for (let a = 0; a < 8; a++) {
                  follow.walk({ x: px, y: car.y, z: pz }, (a * Math.PI) / 4, 1, null, [car]);
                  check(follow, 'walking');
                }
              }
            }
          }
          return { bad, count, stood, places: places.length };
        }, type);
      }
      console.log(JSON.stringify(results, null, 1));
      for (const [type, r] of Object.entries(results)) {
        assert.deepEqual(r.bad, {}, type);
        assert.ok(r.stood > 10000 && r.count.driving > 100000 && r.count.jumping > 10000 && r.count.walking > 10000, `${type} ${JSON.stringify(r.count)}`);
      }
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
