import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { openReady } from './helpers.js';

async function ready(quality = 'standard') {
  return openReady({ query: `?test=1&lang=en&quality=${quality}` }, async (page) => {
    await page.waitForFunction(() => window.__game?.view, null, { timeout: 60000 });
    await page.evaluate(async () => {
      window.__config = (await import(new URL(document.querySelector('script[src$="main.js"]').getAttribute('src').replace('main.js', 'config.js'), document.baseURI).href)).config;
    });
  });
}

// Drives one lap on the ring road, and then through the streets at top speed for some minutes, turning at
// random crossings. Notes every
// place where a block was missing. time: milliseconds for building per picture. Runs in the page.
const tour = ({ minutes, fps, time, level: name, speed }) => {
  // The same place with everything loaded, to compare memory before and after.
  const settled = () => {
    const spot = { x: 0, z: 0, dx: 0, dz: 0 };
    for (const p of window.__game.city.pieces) blocks.remove(p.id);
    blocks.settle(spot, level);
    Object.assign(state.cars[0], { x: 0, z: 0, vx: 0, vz: 0 });
    for (let i = 0; blocks.busy; i++) {
      if (i > 2000) throw new Error('loading never ends');
      view.draw(state, 1, 10);
    }
    for (let a = 0; a < 8; a++) {
      Object.assign(state.cars[0], { x: 0, z: 0, heading: a * 0.785 });
      for (let i = 0; i < 6; i++) view.draw(state, 1, 10);
    }
    return { ...renderer.info.memory, megabytes: Math.round(blocks.megabytes()) };
  };
  const { state, view, city } = window.__game;
  const { blocks, renderer } = view;
  const level = window.__config.quality[name];
  const far = (b, x, z) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const place = { x: 0, z: 0, dx: 1, dz: 0 };
  blocks.settle(place, level);
  let missing = [];
  let memory = [];
  let before = null;
  let longest = 0;
  let changes = 0;
  let left = 120;
  const { points, length } = city.ring;
  const lap = Math.floor((length / speed) * fps);
  let at = 0;
  // The first minute shows every kind of model once.
  for (let i = -60 * fps; i < minutes * 60 * fps + lap; i++) {
    if (i === 0) { before = settled(); blocks.settle(place, level); missing = []; memory = []; longest = 0; }
    if (i >= 0 && i < lap) {
      while (at < points.length - 2 && points[at + 1].s <= (i * speed) / fps) at++;
      const [p, q] = [points[at], points[at + 1]];
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      Object.assign(place, { x: p.x, z: p.z, dx: (q.x - p.x) / l, dz: (q.z - p.z) / l });
      if (i === 0) blocks.settle(place, level);
    } else {
      if (i === lap) { Object.assign(place, { x: 0, z: 0, dx: 1, dz: 0 }); left = 120; blocks.settle(place, level); }
      place.x += (place.dx * speed) / fps;
      place.z += (place.dz * speed) / fps;
      left -= speed / fps;
    }
    if (left <= 0) {
      place.x = Math.round(place.x / 120) * 120;
      place.z = Math.round(place.z / 120) * 120;
      left = 120;
      const ways = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([x, z]) => (x !== -place.dx || z !== -place.dz) && Math.abs(place.x + x * 120) <= city.size && Math.abs(place.z + z * 120) <= city.size);
      [place.dx, place.dz] = ways[Math.floor(rnd() * ways.length)];
    }
    const start = performance.now();
    if (blocks.follow(place, level, time)) changes++;
    longest = Math.max(longest, performance.now() - start);
    for (const p of city.pieces) {
      const d = far(p.bounds, place.x, place.z);
      if (d < level.detail && !blocks.ready(p.id)) missing.push(`${p.id} close at ${d.toFixed(0)} m, second ${(i / fps).toFixed(0)}`);
      if (d < level.load * 0.7 && !blocks.ready(p.id, 'base')) missing.push(`${p.id} at ${d.toFixed(0)} m, second ${(i / fps).toFixed(0)}`);
    }
    if (i % (fps / 2) === 0) {
      // A real picture every half second, at most 18 m apart, so everything really goes to the graphics chip. After more than
      // 30 m the game would load everything at once, and hide a missing block.
      Object.assign(state.cars[0], { x: place.x, z: place.z, heading: Math.atan2(place.dx, place.dz) });
      view.draw(state, 1, 0.03);
      memory.push({ models: renderer.info.memory.geometries, megabytes: Math.round(blocks.megabytes()), textures: renderer.info.memory.textures });
    }
  }
  return { missing: missing.slice(0, 8), count: missing.length, longest, changes, memory, before, after: settled() };
};

// The fastest that anybody can be: his own car with the best engine, see sim/tuning.js.
const TOP = config.car.topSpeed * config.tune.engine.topSpeed.at(-1);

describe('blocks', { concurrency: 3 }, () => {
  // A phone is slower than this computer, so here the loader only gets a part of its time.
  for (const [level, fps, time] of [['standard', 30, 2], ['high', 60, 1.5]]) {
    test(`5 minutes at top speed: no block is missing nearby, also on the ring road, and memory does not grow (${level})`, async () => {
      const { page, errors, close } = await ready(level);
      try {
        const { missing, count, longest, changes, memory, before, after } = await page.evaluate(tour, { minutes: 5, fps, time, level, speed: TOP });
        const most = (list, key) => Math.max(...list.map((m) => m[key]));
        console.log(`${level}: ${changes} stages loaded, longest step ${longest} ms, up to ${most(memory, 'megabytes')} MB and ${most(memory, 'models')} models`);
        assert.deepEqual(missing, [], `${count} times`);
        assert.ok(changes > 100, `${changes}`);
        // Some hidden window parts may still wait to be sent, so the number of models can differ a little.
        assert.deepEqual([after.megabytes, after.textures], [before.megabytes, before.textures], 'memory grew');
        assert.ok(after.geometries < before.geometries + 25, `${after.geometries}, before ${before.geometries}`);
        assert.ok(most(memory, 'megabytes') < 130);
        assert.deepEqual(errors, []);
      } finally { await close(); }
    });
  }

  test('every block can be removed and loaded 50 times, and memory returns to the same level', async () => {
    const { page, errors, close } = await ready();
    try {
      const result = await page.evaluate(() => {
        const { state, view, city } = window.__game;
        const { blocks, renderer } = view;
        const level = window.__config.quality.standard;
        const place = { x: 40, z: -5, dx: 0, dz: 0 };
        const ids = city.pieces.map((p) => p.id);
        const look = () => {
          for (let a = 0; a < 8; a++) {
            Object.assign(state.cars[0], { x: 40, z: -5, heading: a * 0.785 });
            for (let i = 0; i < 6; i++) view.draw(state, 1, 10);         // plants are chosen over several pictures
          }
          return { ...renderer.info.memory, triangles: renderer.info.render.triangles, calls: renderer.info.render.calls, megabytes: blocks.megabytes() };
        };
        const all = () => { Object.assign(state.cars[0], { x: 40, z: -5 }); ids.forEach(blocks.remove); blocks.settle(place, level); for (let i = 0; blocks.busy; i++) { if (i > 2000) throw new Error('loading never ends'); view.draw(state, 1, 10); } };
        look();
        all();
        const before = look();
        ids.forEach(blocks.remove);
        const empty = blocks.megabytes();
        for (let round = 0; round < 50; round++) {
          ids.forEach(blocks.remove);
          blocks.settle(place, level);
          if (round % 10 === 0) look();
        }
        all();
        return { before, empty, after: look() };
      });
      assert.deepEqual(result.after, result.before);
      assert.equal(result.empty, 0);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('a half built block can be removed, and nothing of it stays', async () => {
    const { page, errors, close } = await ready();
    try {
      const result = await page.evaluate(() => {
        const { state, view } = window.__game;
        const { blocks } = view;
        const level = window.__config.quality.standard;
        const near = { x: 40, z: -5, dx: 0, dz: 0 };
        const away = { x: 5000, z: 0, dx: 0, dz: 0 };
        blocks.follow(away, level, 1);
        const left = [];
        for (const steps of [1, 3, 10, 25, 60]) {
          for (let i = 0; i < steps; i++) blocks.follow(near, level, 0.01);
          blocks.follow(away, level, 1);
          left.push([blocks.megabytes(), blocks.count(), blocks.closeCount(), blocks.busy]);
        }
        view.draw(state, 1, 10);
        return { left };
      });
      for (const row of result.left) assert.deepEqual(row, [0, 0, 0, false]);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
});
