import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { city } from '../../src/data/city.js';
import { createListener } from '../../src/render/actionSound.js';
import { createSound } from '../../src/render/sound.js';
import { clearChaos } from '../../src/sim/chaos.js';
import { createThief } from '../../src/sim/thief.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createCar, createInput, createState, createWalker } from '../../src/state.js';

const c = config.sfx;
const dt = config.step;
const world = createWorld(city);
const names = (heard) => heard.events.slice(0, heard.count).map((e) => e.name);

// A stand-in for Web Audio that remembers what was planned for every knob.
function fakeContext() {
  const params = [];
  const param = (value = 0) => {
    const p = {
      value, events: [],
      setValueAtTime(v, t) { p.events.push([t, v]); return p; },
      linearRampToValueAtTime(v, t) { p.events.push([t, v]); return p; },
      exponentialRampToValueAtTime(v, t) { p.events.push([t, v]); return p; },
      setTargetAtTime(v, t) { p.events.push([t, v]); return p; },
      cancelScheduledValues(t) { p.events = p.events.filter((e) => e[0] < t); return p; },
      // Where it comes to rest.
      rest() { return p.events.length ? p.events.reduce((a, b) => (b[0] >= a[0] ? b : a))[1] : p.value; },
    };
    params.push(p);
    return p;
  };
  let made = 0;
  const node = (more = {}) => { made++; return { connect: (to) => to, start() {}, stop() {}, ...more }; };
  const gains = [];
  return {
    currentTime: 0, sampleRate: 8000, state: 'running', destination: node(), params, gains,
    made: () => made,
    resume: () => Promise.resolve(),
    createGain() { const n = node({ gain: param(1) }); gains.push(n); return n; },
    createOscillator: () => node({ type: 'sine', frequency: param(440) }),
    createBiquadFilter: () => node({ type: 'lowpass', frequency: param(350), Q: param(1) }),
    createStereoPanner: () => node({ pan: param(0) }),
    createDynamicsCompressor: () => node(),
    createWaveShaper: () => node({ curve: null }),
    createBufferSource: () => node({ buffer: null, loop: false }),
    createBuffer: (channels, length) => ({ getChannelData: () => new Float32Array(length) }),
  };
}

const camera = { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } };
// The whole sound of the game on the stand-in.
function machine() {
  const context = fakeContext();
  const sound = createSound(() => context);
  sound.setOn(true);
  sound.start();
  const master = context.gains[0];
  const step = (state, seconds = 1 / 30) => {
    context.currentTime += seconds;
    sound.update(state, createInput(), camera);
  };
  return { context, sound, master, step, speaker: () => sound.action.speaker };
}

// Every short sound is over and no long one goes on.
function quiet({ context, speaker }, after = 4) {
  const s = speaker();
  for (const v of s.voices) assert.ok(v.until <= context.currentTime + after, 'a short sound that goes on');
  for (const v of s.voices) for (const amp of [v.noise.amp, ...Object.values(v.waves).map((w) => w.amp)]) assert.equal(amp.gain.rest(), 0);
  for (const loop of [s.siren, ...s.hums, s.ring]) assert.equal(loop.amp.gain.rest(), 0, 'a long sound that hangs');
}

function onFoot() {
  const state = createState(city);
  Object.assign(state.cars[0], { x: 200, z: 0 });
  Object.assign(state.players[0], { driving: false, x: 20, z: 0, view: Math.PI / 2, heading: Math.PI / 2 });
  Object.assign(state.players[0].prev, { x: 20, z: 0, heading: Math.PI / 2, view: Math.PI / 2 });
  return state;
}
function police(state, at = 20) {
  const slot = state.cars.push(Object.assign(createCar(city.spawn, 'police', 4), { role: 'police', x: at, z: 0 })) - 1;
  const unit = state.police.units.find((u) => !u.on);
  Object.assign(unit, { on: true, slot });
  return state.cars[slot];
}

describe('which event starts which sound', () => {
  // A listener that has heard the state once, so that only what changes is told.
  function heard(state, change) {
    const listen = createListener();
    listen(state);
    change?.(state);
    state.time += dt;
    return listen(state);
  }

  test('nothing is heard of what was there before', () => {
    const state = onFoot();
    state.combat.fired = 5;
    state.combat.ended = 3;
    Object.assign(state.chaos, { stars: 2, escaped: 4 });
    state.fight.won = 1;
    police(state);
    assert.deepEqual(names(heard(state)), []);
  });

  test('every shot, every hit and a change of weapon', () => {
    for (const [weapon, hit] of [['paint', 'splat'], ['zapper', 'zapHit'], ['thumper', 'blast']]) {
      const answer = heard(onFoot(), (s) => {
        s.combat.shots[0].weapon = weapon;
        s.combat.fired = 1;
        Object.assign(s.combat.hits[0], { weapon, x: 30, z: 2 });
        s.combat.ended = 1;
      });
      assert.deepEqual(names(answer), [weapon, hit]);
      assert.equal(answer.events[0].own, true);
      assert.deepEqual([answer.events[1].own, answer.events[1].x, answer.events[1].z], [false, 30, 2]);
    }
    assert.deepEqual(names(heard(onFoot(), (s) => { s.players[0].weapon = 'zapper'; })), ['swap']);
  });

  test('in the garage a touched horn is heard each time, in place of the spray', () => {
    const state = onFoot();
    Object.assign(state.garage, { phase: 'choose', pick: -1 });
    state.garage.draft.horn = 3;
    assert.deepEqual(names(heard(state, (s) => { s.garage.honks++; s.garage.pick = 3; })), ['horn3']);
    assert.deepEqual(names(heard(state, (s) => { s.garage.honks++; })), ['horn3']);
  });

  test('a home has its own sounds, and buying it is no lost coin', () => {
    const state = onFoot();
    state.coins = 300;
    assert.deepEqual(names(heard(state, (s) => { s.home.bought++; s.coins -= 300; })), ['magic']);
    assert.deepEqual(names(heard(state, (s) => { s.home.refused++; })), ['nope']);
    assert.deepEqual(names(heard(state, (s) => { s.home.phase = 'in'; })), ['latch']);
    assert.deepEqual(names(heard(state, (s) => { s.home.phase = 'sleep'; })), ['lullaby']);
  });

  test('drones hum, the two nearest, and each says when it is shut down', () => {
    const state = onFoot();
    const drone = (x) => ({ ...createWalker(x, 4, 0, 0), on: true, down: 0 });
    state.drones.push(drone(50), drone(25), drone(90));
    const listen = createListener();
    const first = listen(state);
    assert.deepEqual(first.drones.filter((d) => d.on).map((d) => d.x).sort(), [25, 50]);
    state.drones[1].down = 0.1;
    state.time += dt;
    const next = listen(state);
    assert.deepEqual(names(next), ['droneDown']);
    assert.deepEqual(next.drones.filter((d) => d.on).map((d) => d.x).sort(), [50, 90]);
  });

  test('stars, the siren of the nearest police car, and a car that is shut down', () => {
    const state = onFoot();
    police(state, 90);
    const car = police(state, 40);
    const answer = heard(state, (s) => { s.chaos.stars = 1; });
    assert.deepEqual(names(answer), ['star']);
    assert.deepEqual([answer.siren.on, answer.siren.x], [true, 40]);
    const listen = createListener();
    listen(state);
    state.chaos.stars = 3;
    let next = listen(state);
    assert.deepEqual(names(next), ['star']);
    assert.ok(next.events[0].rate > 1, 'a new star sounds higher');
    car.role = 'wreck';
    next = listen(state);
    assert.deepEqual(names(next), ['policeDown']);
    assert.equal(next.siren.x, 90);
  });

  test('the ring fills, caught, and escaped', () => {
    const state = onFoot();
    police(state);
    state.chaos.stars = 2;
    const filling = heard(state, (s) => { s.chaos.grip = config.police.caught.time / 2; });
    assert.equal(filling.catching, 0.5);
    const caught = heard(state, (s) => { clearChaos(s); s.chaos.held = true; });
    assert.deepEqual(names(caught), ['caught']);
    assert.deepEqual([caught.siren.on, caught.catching], [false, 0]);
    const free = onFoot();
    free.chaos.stars = 2;
    const away = heard(free, (s) => { clearChaos(s); s.chaos.escaped = s.time; });
    assert.deepEqual(names(away), ['escape']);
  });

  test('the thief: a warning once, punches, hits, hearts, win and loss', () => {
    const state = onFoot();
    const thief = createThief(60, 0, 0, 0);
    state.fight.thieves.push(thief);
    const listen = createListener();
    const hear = () => { state.time += dt; return names(listen(state)); };
    listen(state);
    assert.deepEqual(hear(), []);
    thief.x = 20 + c.warn - 1;
    assert.deepEqual(hear(), ['warn']);
    assert.deepEqual(hear(), []);
    state.players[0].punches++;
    assert.deepEqual(hear(), ['swish']);
    thief.hits++;
    assert.deepEqual(hear(), ['punch']);
    state.fight.hearts--;
    assert.deepEqual(hear(), ['hurt', 'heart']);
    state.fight.on = true;
    state.fight.hearts = config.thief.hearts;
    assert.deepEqual(hear(), ['hearts']);
    state.fight.won++;
    assert.deepEqual(hear(), ['win']);
    state.fight.lost++;
    assert.deepEqual(hear(), ['hurt', 'loss']);
  });

  test('people who begin to dance, and nothing when they duck or run', () => {
    const state = onFoot();
    state.people.push({ ...createWalker(25, 0, 0, 0), on: true, dance: 0, duck: 0, flee: 0 });
    assert.deepEqual(names(heard(state, (s) => { s.people[0].dance = 3; })), ['yay']);
    assert.deepEqual(names(heard(state, (s) => { s.people[0].dance = 0; s.people[0].duck = 2; s.people[0].flee = 3; })), []);
  });
});

describe('no sound hangs', () => {
  // A chase with everything that makes a long sound.
  function chase() {
    const state = onFoot();
    police(state, 30);
    Object.assign(state.chaos, { stars: 3, grip: 1 });
    state.drones.push({ ...createWalker(24, 3, 0, 0), on: true, down: 0 });
    const m = machine();
    for (let i = 0; i < 30; i++) m.step(state);
    assert.ok(m.speaker().siren.now > 0 && m.speaker().hums[0].now > 0 && m.speaker().ring.now > 0);
    return { state, ...m };
  }
  const long = (m) => [m.speaker().siren, m.speaker().ring].map((l) => l.amp.gain.rest());

  test('after an escape the siren and the ring stop', () => {
    const m = chase();
    clearChaos(m.state);
    m.state.chaos.escaped = m.state.time;
    for (let i = 0; i < 90; i++) m.step(m.state);
    assert.deepEqual(long(m), [0, 0]);
  });

  test('after being caught and brought to the garage everything stops', () => {
    const m = chase();
    const how = createInput();
    Object.assign(m.state.chaos, { grip: config.police.caught.time - dt });
    m.state.drones.length = 0;
    clearChaos(m.state);
    m.state.chaos.held = true;
    m.state.chaos.caughtAt = m.state.time;
    for (let i = 0; i < 200; i++) { stepWorld(m.state, how, world, dt); m.step(m.state, dt); }
    assert.equal(m.state.chaos.held, false);
    quiet(m);
  });

  test('pause stops all at once, and it comes back afterwards', () => {
    const m = chase();
    m.sound.pause();
    assert.equal(m.master.gain.rest(), 0);
    for (const v of m.speaker().voices) assert.ok(v.until <= m.context.currentTime);
    quiet(m, 0);
    m.context.currentTime += 60;
    m.sound.start();
    for (let i = 0; i < 30; i++) m.step(m.state);
    assert.equal(m.master.gain.rest(), config.sound.volume);
    assert.ok(m.speaker().siren.amp.gain.rest() > 0);
  });

  test('with the sound switched off nothing is let through', () => {
    const m = chase();
    m.sound.setOn(false);
    m.sound.pause();
    m.sound.start();
    for (let i = 0; i < 30; i++) m.step(m.state);
    assert.equal(m.master.gain.rest(), 0);
  });

  test('a thief who is gone, and getting into a car', () => {
    const state = onFoot();
    const thief = createThief(23, 0, 0, -Math.PI / 2);
    thief.mode = 'stand';
    state.fight.thieves.push(thief);
    const m = machine();
    const how = createInput();
    for (let i = 0; i < 600; i++) {
      if (i % 12 === 0) how.fires++;
      stepWorld(state, how, world, dt);
      m.step(state, dt);
    }
    thief.on = false;
    Object.assign(state.cars[0], { x: state.players[0].x, z: state.players[0].z + 2.4, heading: Math.PI / 2 });
    for (let i = 0; i < 240; i++) {
      if (i === 30) how.actions++;
      stepWorld(state, how, world, dt);
      m.step(state, dt);
    }
    assert.equal(state.players[0].driving, true);
    quiet(m, 0);
  });
});

describe('at 5 stars with constant shooting', () => {
  test('there are never more short sounds than voices, and nothing new is made', () => {
    const state = onFoot();
    for (let i = 0; i < 4; i++) police(state, 40 + i * 9);
    Object.assign(state.chaos, { stars: 5, points: 200 });
    for (let i = 0; i < 3; i++) state.police.drones[i] = { ...state.police.drones[i], on: true, x: 30 + i * 3, y: 5, z: i };
    const m = machine();
    const how = createInput();
    how.fire = true;
    // The first picture still has the car door of getting out, which the engine sounds make anew every time.
    m.step(state, dt);
    const made = m.context.made();
    let most = 0;
    let started = 0;
    const last = new Map();
    for (let i = 0; i < 60 * 30; i++) {
      // Every weapon in turn, and as many things as can happen at once.
      if (i % 200 === 199) how.swaps++;
      stepWorld(state, how, world, dt);
      state.chaos.stars = 5;
      if (i % 9 === 0) { const n = state.combat.ended++ % state.combat.hits.length; Object.assign(state.combat.hits[n], { weapon: ['paint', 'zapper', 'thumper'][i % 3], x: state.players[0].x + 4, z: 1 }); }
      m.step(state, dt);
      const now = m.context.currentTime;
      const active = m.speaker().voices.filter((v) => v.until > now);
      most = Math.max(most, active.length);
      for (const name of Object.keys(c.sounds)) assert.ok(active.filter((v) => v.name === name).length <= c.sounds[name].most, name);
      for (const v of active) if (last.get(v) !== v.since) { last.set(v, v.since); started++; }
    }
    assert.ok(most > 2 && most <= c.voices, `${most}`);
    assert.ok(started > 100, `${started}`);
    assert.equal(m.context.made(), made, 'nothing is created while the game runs');
    console.log(`# at 5 stars with constant shooting: at most ${most} of ${c.voices} voices at once, ${started} sounds in 30 s`);
  });

  test('the important sounds take a voice when all are busy', () => {
    const m = machine();
    const s = m.speaker();
    for (const name of Object.keys(c.sounds)) if (c.sounds[name].priority < 2) for (let i = 0; i < 3; i++) s.play(name, 1 + i * 0.2);
    for (const name of ['star', 'warn', 'caught', 'escape']) assert.ok(s.play(name, 1.5), name);
  });
});

describe('coin sounds', () => {
  test('one ding for coins that come, however many, and one sound for coins that go. Saved coins are silent', () => {
    const listen = createListener();
    const state = createState(city);
    state.coins = 500;                                   // from the save
    assert.deepEqual(names(listen(state)), []);
    state.coins += 1;
    assert.deepEqual(names(listen(state)), ['coin']);
    state.coins += 14;                                   // a blast smashes many things in one step
    assert.deepEqual(names(listen(state)), ['coin']);
    assert.deepEqual(names(listen(state)), []);
    state.coins -= 50;
    assert.deepEqual(names(listen(state)), ['coinLost']);
  });

  test('smashing many things rings at most five times a second, with at most two voices', () => {
    const { sound, step, speaker } = machine();
    const state = createState(city);
    step(state);
    const s = speaker();
    let rings = 0;
    let most = 0;
    let since = -1;
    for (let i = 0; i < 90; i++) {                       // 3 seconds, a coin in every picture
      state.time += 1 / 30;
      state.coins++;
      step(state);
      const ringing = s.voices.filter((v) => v.name === 'coin');
      const last = Math.max(...ringing.map((v) => v.since));
      if (last > since) { since = last; rings++; }
      most = Math.max(most, ringing.filter((v) => v.until > since).length);
    }
    assert.ok(sound && rings >= 8 && rings <= 3 / c.sounds.coin.gap + 1, `${rings} rings`);
    assert.ok(most <= c.sounds.coin.most, `${most} voices`);
  });
});

describe('garage sounds', () => {
  test('the door as it opens and closes, the spray for each color, and one sound for a bought color', () => {
    const listen = createListener();
    const state = createState(city);
    const { garage } = state;
    state.coins = 120;
    assert.deepEqual(names(listen(state)), []);
    garage.phase = 'open';
    assert.deepEqual(names(listen(state)), ['door']);
    assert.deepEqual(names(listen(state)), []);
    garage.phase = 'in';
    assert.deepEqual(names(listen(state)), []);
    garage.phase = 'choose';
    garage.pick = -1;
    assert.deepEqual(names(listen(state)), []);
    garage.pick = 4;
    assert.deepEqual(names(listen(state)), ['spray']);
    assert.deepEqual(names(listen(state)), []);
    garage.pick = 2;
    assert.deepEqual(names(listen(state)), ['spray']);
    // Paid: not also the sound of coins that are lost.
    state.coins -= 50;
    garage.bought++;
    garage.phase = 'out';
    assert.deepEqual(names(listen(state)), ['bought']);
    garage.phase = 'close';
    assert.deepEqual(names(listen(state)), ['door']);
    garage.phase = 'off';
    assert.deepEqual(names(listen(state)), []);
  });

  test('too few coins says no, every time the check is tapped', () => {
    const listen = createListener();
    const state = createState(city);
    Object.assign(state.garage, { phase: 'choose', pick: 1 });
    assert.deepEqual(names(listen(state)), []);
    state.garage.refused++;
    assert.deepEqual(names(listen(state)), ['nope']);
    assert.deepEqual(names(listen(state)), []);
    state.garage.refused++;
    assert.deepEqual(names(listen(state)), ['nope']);
  });

  test('each garage sound exists', () => {
    for (const name of ['door', 'spray', 'bought', 'nope']) assert.ok(c.sounds[name], name);
  });
});

describe('the codes', () => {
  test('a super jump, a car that grows and one that shrinks, once each', () => {
    const listen = createListener();
    const state = createState(city);
    assert.deepEqual(names(listen(state)), []);
    state.cheats.hops++;
    assert.deepEqual(names(listen(state)), ['boing']);
    state.cheats.grown++;
    assert.deepEqual(names(listen(state)), ['grow']);
    state.cheats.shrunk++;
    assert.deepEqual(names(listen(state)), ['shrink']);
    assert.deepEqual(names(listen(state)), []);
  });

  test('on the phone only its keys sound, and not with the sound switched off', () => {
    const m = machine();
    const state = createState(city);
    m.step(state);
    m.sound.hush();
    m.sound.tap('key');
    assert.equal(m.speaker().voices.filter((v) => v.until > m.context.currentTime).length, 1);
    m.sound.setOn(false);
    m.context.currentTime += 5;
    m.sound.tap('magic');
    assert.equal(m.speaker().voices.filter((v) => v.until > m.context.currentTime).length, 0);
  });

  test('each sound of the phone and the codes exists', () => {
    for (const name of ['key', 'magic', 'nope', 'boing', 'grow', 'shrink']) assert.ok(c.sounds[name], name);
  });
});

describe('pizza sounds', () => {
  test('one call to set off, a tick for each of the last seconds, and one sound at the end', () => {
    const listen = createListener();
    const state = createState(city);
    const { mission } = state;
    assert.deepEqual(names(listen(state)), []);
    Object.assign(mission, { phase: 'on', left: 90, started: 1 });
    assert.deepEqual(names(listen(state)), ['pizzaGo']);
    assert.deepEqual(names(listen(state)), []);
    let ticks = 0;
    for (let left = 20; left > 0.01; left -= 1 / 60) {
      mission.left = left;
      const heard = names(listen(state));
      assert.ok(heard.every((name) => name === 'tick'), `${heard}`);
      ticks += heard.length;
    }
    assert.equal(ticks, c.sounds.tick && config.mission.tick);
    // Delivered: its own song, not also the coin.
    Object.assign(mission, { phase: 'off', delivered: 1 });
    state.coins += config.mission.coins;
    assert.deepEqual(names(listen(state)), ['delivered']);
    Object.assign(mission, { phase: 'on', left: 90, started: 2 });
    assert.deepEqual(names(listen(state)), ['pizzaGo']);
    Object.assign(mission, { phase: 'off', left: 0, late: 1 });
    assert.deepEqual(names(listen(state)), ['tooLate']);
    assert.deepEqual(names(listen(state)), []);
  });

  test('each pizza sound exists', () => {
    for (const name of ['pizzaGo', 'delivered', 'tooLate', 'tick']) assert.ok(c.sounds[name], name);
  });
});
