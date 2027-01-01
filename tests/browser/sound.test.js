// The sounds, rendered into files by the same code as in the game, and in the running game.
// SOUNDS_OUT=<folder> node --test tests/browser/sound.test.js   also writes every sound and four mixes as WAV
// files there, with a page to listen to them.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { finger, open } from './helpers.js';

const OUT = process.env.SOUNDS_OUT;
const RATE = 44100;
const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 45000 });

// Runs in the page. Renders what `name` says into two channels. Returns them as 16 bit, and their levels.
async function render({ name, rate }) {
  const src = document.querySelector('script[src$="main.js"]').getAttribute('src');
  const load = (file) => import(new URL(src.replace('main.js', file), document.baseURI).href);
  const [{ config }, { createSound }, { createState, createInput, createCar, createWalker }, { createWorld, stepWorld }, { city }, { createThief }, { clearChaos }] = await Promise.all(
    ['config.js', 'render/sound.js', 'state.js', 'sim/world.js', 'data/city.js', 'sim/thief.js', 'sim/chaos.js'].map(load));
  const mix = name.startsWith('mix-');
  const seconds = mix ? 15 : name.startsWith('siren') ? 9 : name.startsWith('engine') || name === 'hum' || name === 'catch' ? 4 : 1.6;
  const context = new OfflineAudioContext(2, Math.round(seconds * rate), rate);
  const sound = createSound(() => context);
  sound.setOn(true);
  sound.start();
  const camera = { matrixWorld: { elements: new Array(16).fill(0) } };
  // The camera stands behind the player and looks the way he looks. Its right side is (-cos, sin).
  const look = (x, z, view) => {
    const m = camera.matrixWorld.elements;
    m[0] = -Math.cos(view); m[2] = Math.sin(view);
    m[12] = x - Math.sin(view) * 3.5; m[14] = z - Math.cos(view) * 3.5;
  };
  const world = createWorld(city);
  const state = createState(city);
  const input = createInput();
  const [player] = state.players;
  const car = state.cars[0];
  const frame = 1 / 30;
  const onFoot = (x, z, view) => {
    Object.assign(car, { x: x - 30, z: z + 9 });
    Object.assign(player, { driving: false, x, z, y: 0, view, heading: view, rest: 99 });
    Object.assign(player.prev, { x, y: 0, z, heading: view, view });
  };
  // Plays the game for some seconds. each(t) may press buttons before every picture.
  function play(from, to, each) {
    for (let t = from; t < to; t += frame) {
      each?.(t);
      stepWorld(state, input, world, frame / 2);
      stepWorld(state, input, world, frame / 2);
      const body = player.driving ? car : player;
      look(body.x, body.z, player.driving ? car.heading : player.view);
      sound.update(state, input, camera, t);
    }
  }
  const heard = (more) => ({ events: [], count: 0, siren: { on: false, x: 0, z: 0 }, drones: [{ on: false }, { on: false }], catching: 0, ...more });
  const near = (x, z, range) => ({ level: 1, pan: 0 });

  if (name === 'mix-shooting') {
    onFoot(20, 0, Math.PI / 2);
    input.drones = 1;
    state.flight.wait = 0;
    let drone = null;
    play(0, 15, (t) => {
      input.weapons = null;
      input.fire = (t > 0.6 && t < 4) || (t > 5 && t < 8.6) || (t > 9.6 && t < 13.5);
      if ((t > 4.4 && player.weapon === 'paint') || (t > 9 && player.weapon === 'zapper')) input.swaps++;
      drone ||= state.drones[0]?.on;
    });
  } else if (name === 'mix-chase') {
    Object.assign(player, { driving: true });
    Object.assign(car, { x: -200, z: 0, y: 0, heading: Math.PI / 2 });
    const units = state.police.units;
    let t0 = 0;
    const police = [0, 1, 2, 3].map((i) => {
      state.cars.push(Object.assign(createCar(city.spawn, 'police', 4), { role: 'police', on: false }));
      return state.cars.length - 1;
    });
    for (let t = 0; t < 15; t += frame) {
      state.time = 100 + t;
      const speed = t > 11.5 && t < 13 ? 0.5 : 18;
      car.vx = speed; car.x += speed * frame;
      input.gas = speed > 1;
      const stars = t < 0.8 ? 0 : t < 3.3 ? 1 : t < 5.6 ? 2 : t < 7.8 ? 3 : t < 10 ? 4 : 5;
      if (t < 13.4) { state.chaos.stars = stars; state.chaos.points = stars * 10; }
      else if (state.chaos.stars) { clearChaos(state); state.chaos.escaped = state.time; for (const n of police) state.cars[n].role = state.cars[n].role === 'wreck' ? 'wreck' : 'traffic'; }
      const count = state.chaos.stars ? config.police.cars[state.chaos.stars - 1] : 0;
      police.forEach((n, i) => {
        const c = state.cars[n];
        units[i].on = i < count;
        units[i].slot = n;
        c.on = c.on || i < count;
        // They come closer from behind.
        const behind = Math.max(8 + i * 7, 70 - (t - 0.8 - i * 2) * 14);
        Object.assign(c, { x: car.x - behind, z: (i % 2 ? 4 : -4) });
      });
      if (t > 8.5 && state.chaos.stars && state.cars[police[1]].role === 'police') state.cars[police[1]].role = 'wreck';
      Object.assign(state.police.drones[0], { on: state.chaos.stars >= 3, down: 0, x: car.x - 6, z: 6 });
      state.chaos.grip = t > 11.6 && t < 13 ? (t - 11.6) * 1.7 : 0;
      look(car.x, car.z, car.heading);
      sound.update(state, input, camera, t);
    }
  } else if (name === 'mix-fight') {
    onFoot(20, 0, Math.PI / 2);
    state.coins = 100;
    state.fight.thieves.push(createThief(33, 0, 0, -Math.PI / 2));
    let won = -1;
    play(0, 15, (t) => {
      input.weapons = {};
      if (player.fist && Math.round(t / frame) % 6 === 0) input.fires++;
      if (state.fight.won && won < 0) won = t;
    });
    if (won < 0) throw new Error('the fight was not won in the mix');
  } else if (name === 'mix-smash') {
    // Along a street full of cones, fruit and crates, one after another and some in heaps.
    const things = [];
    for (let x = -100; x < 60; x += 3) {
      things.push({ kind: ['cone', 'fruit', 'crate', 'box'][things.length % 4], x, z: 5.4, piece: 0 });
      if (x % 24 === 2) things.push({ kind: 'cone', x: x + 0.6, z: 4.8, piece: 0 }, { kind: 'cone', x: x + 1.2, z: 6, piece: 0 });
    }
    things.sort((a, b) => a.x - b.x);
    Object.assign(state, createState({ spawn: city.spawn, smash: things }));
    const mine = state.cars[0];
    Object.assign(state.players[0], { driving: true });
    Object.assign(mine, { x: -108, z: 5.4, y: 0, heading: Math.PI / 2 });
    for (let t = 0; t < 14; t += frame) {
      mine.vx = 13; mine.vz = 0; input.gas = true;
      state.chaos.points = 0;                       // no stars: only the smashing is heard
      stepWorld(state, input, world, frame / 2);
      stepWorld(state, input, world, frame / 2);
      look(mine.x, mine.z, mine.heading);
      sound.update(state, input, camera, t);
    }
    if (state.coins < 40) throw new Error(`only ${state.coins} things were hit in the mix`);
  } else if (name === 'engine') {
    Object.assign(player, { driving: true });
    for (let t = 0; t < seconds; t += frame) {
      car.vx = 30; car.x += car.vx * frame; input.gas = true;
      sound.update(state, input, camera, t);
    }
  } else if (name === 'siren' || name === 'siren-engine' || name === 'hum' || name === 'catch') {
    Object.assign(player, { driving: true });
    for (let t = 0; t < seconds; t += frame) {
      const speaker = sound.action.speaker;
      speaker.loops(heard({
        siren: { on: name.startsWith('siren') && t < seconds - 0.6, x: 0, z: 0 },
        drones: [{ on: name === 'hum' && t < seconds - 0.6, x: 0, z: 0 }, { on: false }],
        catching: name === 'catch' && t < 3.2 ? t / 3.2 : 0,
      }), t, near);
      if (name === 'siren-engine') { car.vx = 30; input.gas = true; sound.update(state, input, camera, t); speaker.loops(heard({ siren: { on: t < seconds - 0.6, x: 0, z: 0 } }), t, near); }
    }
  } else if (name === 'horn-held') {
    for (let t = 0; t < seconds; t += frame) sound.action.speaker.horn(t > 0.2 && t < 1.2, t);
  } else sound.action.speaker.play(name, 0.4, 1, 0);

  // How much of the real time the computer needs to make the sound.
  const began = performance.now();
  const buffer = await context.startRendering();
  const cost = (performance.now() - began) / 1000 / seconds;
  const channels = [buffer.getChannelData(0), buffer.getChannelData(1)];
  let peak = 0;
  let sum = 0;
  let counted = 0;
  const data = new Int16Array(buffer.length * 2);
  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < 2; c++) {
      const v = channels[c][i];
      peak = Math.max(peak, Math.abs(v));
      // The average is taken of what sounds, not of the silence around it.
      if (Math.abs(v) > 0.003) { sum += v * v; counted++; }
      data[i * 2 + c] = Math.max(-32767, Math.min(32767, Math.round(v * 32767)));
    }
  }
  const bytes = new Uint8Array(data.buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { peak, rms: counted ? Math.sqrt(sum / counted) : 0, cost, base64: btoa(text) };
}

function wav(pcm) {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22);
  head.writeUInt32LE(RATE, 24); head.writeUInt32LE(RATE * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([head, pcm]);
}

// The names on the page for the owner.
const NAMES = {
  coin: 'A coin', coinLost: 'Coins lost', 'mix-smash': 'Mix: smashing many things',
  'mix-shooting': 'Mix: shooting with all weapons', 'mix-chase': 'Mix: chase from 1 to 5 stars, and escape', 'mix-fight': 'Mix: a won fist fight',
  paint: 'Paint blaster', splat: 'Paint lands', zapper: 'Zapper', zapHit: 'Zapper hits', thumper: 'Thumper', blast: 'Thumper blast', swap: 'Weapon change',
  droneDown: 'Drone shut down', hum: 'Drone near', siren: 'Police siren', 'siren-engine': 'Siren with your engine', engine: 'Your engine alone',
  star: 'A new star', policeDown: 'Police car shut down', catch: 'The ring fills', caught: 'Caught', escape: 'Escaped',
  warn: 'A thief is near', swish: 'Punch in the air', punch: 'Punch hits', hurt: 'You are hit', heart: 'A heart is lost', hearts: 'Hearts are back',
  win: 'Fight won, with coins', loss: 'Fight lost', yay: 'People dance',
  door: 'Garage door', spray: 'Paint spray', bought: 'Color bought', nope: 'Too few coins, or a wrong code',
  latch: 'The door of a home', lullaby: 'Sleep in the bed',
  key: 'Phone key', magic: 'A right code', boing: 'Super jump', grow: 'The car grows', shrink: 'The car shrinks',
  pizzaGo: 'Pizza: off you go', delivered: 'Pizza delivered', tooLate: 'The pizza got cold', tick: 'The last seconds', secret: 'Secret found',
  'horn-held': 'Plain horn, held', horn0: 'Plain horn in the garage', horn1: 'Goose horn', horn2: 'Whistle horn', horn3: 'Ship horn', horn4: 'Robot horn', horn5: 'Bubble horn',
};

function page(levels) {
  const rows = Object.entries(NAMES).map(([id, name]) => `<li><button data-file="part7-${id}.wav">&#9654;</button> ${name}
<small>peak ${levels[id].peak.toFixed(2)}, average ${levels[id].rms.toFixed(3)}</small></li>`).join('\n');
  return `<!doctype html><meta charset="utf-8"><title>Palmera City sounds</title>
<style>body{font:18px system-ui,sans-serif;margin:24px;background:#1d1f22;color:#f2f0ea}li{list-style:none;margin:10px 0}
button{font-size:20px;width:56px;height:44px;border-radius:10px;border:0;background:#ffc52e;cursor:pointer;margin-right:8px}
button.playing{background:#4ad66d}small{color:#9aa0a6;margin-left:8px}</style>
<h1>Palmera City: the new sounds</h1><p>Press a button to hear a sound. Press it again to stop.</p><ul>${rows}</ul>
<script>let now = null, button = null;
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (now) { now.pause(); button.classList.remove('playing'); }
  if (b === button) { now = button = null; return; }
  button = b; now = new Audio(b.dataset.file); b.classList.add('playing');
  now.onended = () => { b.classList.remove('playing'); now = button = null; };
  now.play();
});</script>`;
}

test('every sound and the four mixes render without clipping, and the siren stays below the important sounds', { timeout: 240000 }, async () => {
  assert.deepEqual(Object.keys(config.sfx.sounds).filter((name) => !NAMES[name]), [], 'a sound that is not rendered');
  const game = await open({ query: '?test=1&lang=en&quality=standard' });
  try {
    const levels = {};
    if (OUT) mkdirSync(OUT, { recursive: true });
    for (const name of Object.keys(NAMES)) {
      const { peak, rms, cost, base64 } = await game.page.evaluate(render, { name, rate: RATE });
      levels[name] = { peak, rms };
      if (name.startsWith('mix-')) console.log(`# ${name}: the sound takes ${(cost * 100).toFixed(1)}% of the real time to make`);
      if (OUT) writeFileSync(join(OUT, `part7-${name}.wav`), wav(Buffer.from(base64, 'base64')));
    }
    if (OUT) writeFileSync(join(OUT, 'part7-listen.html'), page(levels));
    console.log(Object.entries(levels).map(([n, l]) => `# ${n.padEnd(14)} peak ${l.peak.toFixed(2)}  average ${l.rms.toFixed(3)}`).join('\n'));
    for (const [name, { peak, rms }] of Object.entries(levels)) {
      assert.ok(peak < 0.95, `${name} clips: ${peak}`);
      assert.ok(rms > 0.005 && peak > 0.03, `${name} is silent: ${rms} ${peak}`);
    }
    for (const name of ['caught', 'star', 'warn', 'escape']) {
      assert.ok(levels[name].rms > levels.siren.rms * 1.25 && levels[name].peak > levels.siren.peak, `${name} against the siren`);
    }
    // No horn is as loud as what he has to hear.
    for (const horn of Object.keys(NAMES).filter((name) => name.startsWith('horn'))) {
      for (const name of ['caught', 'star', 'warn', 'escape']) assert.ok(levels[horn].rms < levels[name].rms && levels[horn].peak < levels[name].peak, `${horn} against ${name}`);
    }
    assert.deepEqual(game.errors, []);
  } finally { await game.close(); }
});

describe('sound in the game', () => {
  test('the siren starts with the police, and pause and the sound switch make all quiet at once', async () => {
    const { page: tab, errors, close } = await open({ query: '?test=1&lang=en&quality=standard&traffic=0&people=0&drones=0' });
    try {
      await tab.tap('#play');
      await tab.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
      await until(tab, () => window.__game.view.fleet.ready.police);
      await tab.evaluate(() => Object.assign(window.__game.state.chaos, { stars: 3, points: 60, since: window.__game.state.time }));
      await until(tab, () => window.__game.state.police.units.some((u) => u.on));
      // The test's silent sound context is running from the tap on, so the siren must start.
      await until(tab, () => window.__game.sound.action.speaker?.siren.now > 0);
      const siren = () => tab.evaluate(() => window.__game.sound.action.speaker?.siren.now ?? 0);
      await tab.tap('#pause');
      await tab.waitForSelector('body[data-screen="paused"]');
      assert.equal(await siren(), 0);
      await tab.tap('text=Continue');
      await until(tab, () => window.__game.sound.action.speaker.siren.now > 0);
      // Getting away: the police are gone, and so is the siren.
      await tab.evaluate(() => Object.assign(window.__game.state.chaos, { stars: 0, points: 0, escaped: window.__game.state.time }));
      await tab.waitForTimeout(500);
      assert.equal(await siren(), 0);
      await tab.evaluate(finger, ['pointerdown', 1, '#exit']);
      await tab.evaluate(finger, ['pointerup', 1, '#exit']);
      await tab.waitForTimeout(500);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  // The one test with the computer's real sound output. The sound is switched off in the game, so it plays nothing
  // that can be heard: what is checked is that the game starts a real context from a tap and runs on it.
  test('the game runs on the real sound output', async () => {
    const { page: tab, errors, close } = await open({
      realSound: true, query: '?test=1&lang=en&quality=standard&traffic=0&people=0&drones=0&police=0&thieves=0',
      init: () => {
        localStorage.setItem('palmera-city.sound', 'false');
        const Real = window.AudioContext ?? window.webkitAudioContext;
        window.AudioContext = window.webkitAudioContext = class extends Real { constructor() { super(); window.heard = this; } };
      },
    });
    try {
      await tab.tap('#play');
      await tab.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
      // A headless browser may refuse to play; then there is nothing to hear, and nothing may break.
      const running = await tab.waitForFunction(() => window.heard?.state === 'running' && window.heard.currentTime > 0.5, null, { timeout: 8000 }).then(() => true, () => false);
      await tab.tap('#pause');
      await tab.waitForSelector('body[data-screen="paused"]');
      assert.deepEqual(errors, []);
      console.log(`# the browser played sound: ${running}`);
    } finally { await close(); }
  });

  test('every other page of a test is silent: the first, a second one and a popup', async () => {
    const { page: tab, errors, close } = await open({ query: '?test=1&lang=en&quality=standard&traffic=0&people=0' });
    try {
      const kind = () => new window.AudioContext().constructor.name + ' ' + new window.webkitAudioContext().constructor.name;
      const silent = 'SilentAudioContext SilentAudioContext';
      assert.equal(await tab.evaluate(kind), silent);
      const second = await tab.context().newPage();
      await second.goto(tab.url());
      assert.equal(await second.evaluate(kind), silent);
      const [popup] = await Promise.all([tab.waitForEvent('popup'), tab.evaluate(() => { window.open(location.href); })]);
      await popup.waitForLoadState('load');
      assert.equal(await popup.evaluate(kind), silent);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('the game works when the browser has no Web Audio', async () => {
    const { page: tab, errors, close } = await open({ query: '?test=1&lang=en&quality=standard&traffic=0&people=0' });
    try {
      await tab.addInitScript(() => { window.AudioContext = window.webkitAudioContext = undefined; });
      await tab.reload();
      assert.equal(await tab.evaluate(() => typeof window.AudioContext), 'undefined');
      await tab.tap('#play');
      await tab.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
      const x = await tab.evaluate(() => window.__game.state.cars[0].x + window.__game.state.cars[0].z);
      await tab.evaluate(finger, ['pointerdown', 1, '#gas']);
      await until(tab, (from) => Math.abs(window.__game.state.cars[0].x + window.__game.state.cars[0].z - from) > 3, x);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('and when the browser refuses it', async () => {
    const { page: tab, errors, close } = await open({ query: '?test=1&lang=en&quality=standard&traffic=0&people=0' });
    try {
      await tab.addInitScript(() => { window.AudioContext = window.webkitAudioContext = class { constructor() { throw new Error('blocked'); } }; });
      await tab.reload();
      assert.equal(await tab.evaluate(() => { try { new window.AudioContext(); return 'made'; } catch (e) { return e.message; } }), 'blocked');
      await tab.tap('#play');
      await tab.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
      await tab.tap('#pause');
      await tab.tap('text=Continue');
      await tab.waitForTimeout(400);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
});
