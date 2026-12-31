// A download that stops, a slow one, and a server that says no. The waits are made short with ?stall= and
// ?refused=, and every check is on what happened, so a busy computer only makes the tests take longer.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { serve } from '../../tools/serve.js';
import { open } from './helpers.js';
import { launchProfile } from '../../tools/browser.js';

const STALL = 4;
const REFUSED = 3;
const QUERY = `?test=1&lang=en&quality=standard&traffic=0&people=0&police=0&drones=0&thieves=0&stall=${STALL}&refused=${REFUSED}`;
const MODEL = '**/assets/models/palm-2.glb';
const MODULE = '**/vendor/three.core.js';
const BENCH = '**/assets/models/bench-1.glb';

const ready = (page) => page.waitForFunction(() => window.__game?.view, null, { timeout: 90000 });
const failed = (page) => page.waitForSelector('#load-error', { state: 'visible', timeout: 90000 });

// What the server does with the requests for one address: one entry each time, the last one repeats.
// 'good', 'silent' (no answer ever) or a status.
function plan(pattern, list, seen) {
  return (page) => page.route(pattern, async (route) => {
    const what = list.length > 1 ? list.shift() : list[0];
    seen.push(Date.now());
    if (what === 'good') await route.continue().catch(() => {});
    else if (what !== 'silent') await route.fulfill({ status: what, body: '' });
  });
}
const both = (...steps) => async (page) => { for (const step of steps) await step(page); };

describe('loading', { concurrency: 2 }, () => {

test('a model and a module that stop coming are asked for again, and the game starts', async () => {
  const model = [];
  const module = [];
  const bench = [];
  const { page, close } = await open({
    query: QUERY,
    before: both(plan(MODEL, ['silent', 'good'], model), plan(MODULE, ['silent', 'good'], module), plan(BENCH, ['good'], bench)),
  });
  try {
    await ready(page);
    assert.equal(model.length, 2);
    assert.ok(module.length >= 2, `${module.length}`);             // the import asks too where nothing is kept
    assert.equal(bench.length, 1);
    assert.ok(model[1] - model[0] >= STALL * 1000 - 500, `${model[1] - model[0]} ms`);
    assert.equal(await page.isVisible('#load-error'), false);
  } finally { await close(); }
});

test('one that never comes: the error message, and a tap on play asks only for what is missing', async () => {
  const model = [];
  const bench = [];
  const list = ['silent'];
  const { page, close } = await open({ query: QUERY, before: both(plan(MODEL, list, model), plan(BENCH, ['good'], bench)) });
  try {
    await failed(page);
    assert.equal(model.length, 2);
    assert.equal(await page.evaluate(() => Boolean(window.__game.view)), false);
    list[0] = 'good';
    await page.tap('#play');
    await page.waitForSelector('body[data-screen="playing"]', { timeout: 90000 });
    assert.equal(model.length, 3);
    assert.equal(bench.length, 1, 'what had arrived was not fetched again');
  } finally { await close(); }
});

test('a server that says no is asked again only after a while, and never over and over', async () => {
  const model = [];
  const list = [429];
  const { page, close } = await open({ query: QUERY, before: plan(MODEL, list, model) });
  try {
    await failed(page);
    assert.equal(model.length, 2);
    assert.ok(model[1] - model[0] >= REFUSED * 1000 - 200, `${model[1] - model[0]} ms`);
    list[0] = 'good';
    await page.tap('#play');                                       // at once: the game still waits its turn
    await page.waitForSelector('body[data-screen="playing"]', { timeout: 90000 });
    assert.equal(model.length, 3);
    assert.ok(model[2] - model[1] >= REFUSED * 1000 - 200, `${model[2] - model[1]} ms`);
  } finally { await close(); }
});

test('a module refused once: the game starts by itself', async () => {
  const module = [];
  const { page, close } = await open({ query: QUERY, before: plan(MODULE, [503, 'good'], module) });
  try {
    await ready(page);
    assert.ok(module[1] - module[0] >= REFUSED * 1000 - 200, `${module[1] - module[0]} ms`);
  } finally { await close(); }
});

// Needs a server that sends a file bit by bit, so it cannot run against the live site.
test('a slow file that keeps coming is not stopped, however long it takes', { skip: process.env.GAME_URL ? 'needs its own server' : false }, async () => {
  const slow = 'assets/models/palm-2.glb';
  const file = new URL(`../../${slow}`, import.meta.url);
  const inside = await serve();
  let asked = 0;
  // Everything comes from the usual server, the one file in pieces over three times the stall time.
  const server = createServer((req, res) => {
    if (!req.url.startsWith(`/${slow}`)) {
      fetch(new URL(req.url, inside.url)).then(async (from) => {
        res.writeHead(from.status, { 'content-type': from.headers.get('content-type') ?? '', 'cache-control': 'no-store' });
        res.end(Buffer.from(await from.arrayBuffer()));
      }).catch(() => res.destroy());
      return;
    }
    asked++;
    const bytes = readFileSync(file);
    const pieces = (STALL * 3) / 0.5;
    const size = Math.ceil(bytes.length / pieces);
    res.writeHead(200, { 'content-type': 'model/gltf-binary', 'content-length': statSync(file).size, 'cache-control': 'no-store' });
    let at = 0;
    const next = () => {
      res.write(bytes.subarray(at, at + size));
      at += size;
      if (at >= bytes.length) { clearInterval(timer); res.end(); }
    };
    const timer = setInterval(next, 500);
    next();
    res.on('close', () => clearInterval(timer));
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  let game = null;
  try {
    const began = Date.now();
    game = await open({ query: QUERY, base: `http://127.0.0.1:${server.address().port}/` });
    await ready(game.page);
    assert.ok(Date.now() - began >= STALL * 3000 - 600, 'the file was slow');
    assert.equal(asked, 1);
    assert.deepEqual(game.errors, []);
  } finally {
    await game?.close();
    server.close();
    inside.server.close();
  }
});

// The modules are fetched ahead of the import. With a server that lets the browser keep files, as the live one
// does, that must not load them twice. It needs a browser with a kept profile, like the phone's: a private
// window keeps nothing, and loads them twice.
test('a module that was fetched ahead is not loaded a second time', { skip: process.env.GAME_URL ? 'needs its own server' : false }, async () => {
  const inside = await serve();
  const asked = {};
  const server = createServer((req, res) => {
    asked[req.url] = (asked[req.url] ?? 0) + 1;
    fetch(new URL(req.url, inside.url)).then(async (from) => {
      res.writeHead(from.status, { 'content-type': from.headers.get('content-type') ?? '', 'cache-control': 'max-age=600' });
      res.end(Buffer.from(await from.arrayBuffer()));
    }).catch(() => res.destroy());
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  const profile = mkdtempSync(join(tmpdir(), 'palmera-profile-'));
  let context = null;
  try {
    context = await launchProfile(profile, { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/${QUERY}`);
    await ready(page);
    const modules = ['/src/render/index.js', '/src/render/assets.js', '/vendor/three.core.js', '/vendor/three.module.js'];
    assert.deepEqual(modules.map((url) => asked[url]), [1, 1, 1, 1]);
  } finally {
    await context?.close();
    rmSync(profile, { recursive: true, force: true });
    server.close();
    inside.server.close();
  }
});

});
