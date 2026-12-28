import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { city } from '../../src/data/city.js';
import { findTarget } from '../../src/sim/combat.js';
import { hidden } from '../../src/sim/sight.js';
import { createThief } from '../../src/sim/thief.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createCar, createInput, createState, createWalker } from '../../src/state.js';

const dt = config.step;
const world = createWorld(city);
const c = config.thief;
const input = (more = {}) => ({ ...createInput(), ...more });
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// On foot in the middle of a street, looking along +x. His car is far away.
function onFoot(x = 20, z = 0, view = Math.PI / 2) {
  const state = createState(city);
  Object.assign(state.cars[0], { x: 200, z: 0 });
  Object.assign(state.players[0], { driving: false, x, z, y: 0, view, heading: view, rest: 99 });
  Object.assign(state.players[0].prev, { x, y: 0, z, heading: view, view });
  state.coins = 200;
  return state;
}
// A thief in front of him, far meters away, with his fists up.
function thiefAt(state, far = c.gap, mode = 'stand') {
  const [player] = state.players;
  const thief = createThief(player.x + Math.sin(player.view) * far, 0, player.z + Math.cos(player.view) * far, player.view + Math.PI);
  thief.mode = mode;
  thief.taunted = true;
  thief.next = c.attack[0];
  state.fight.thieves.push(thief);
  return thief;
}
const run = (state, how, seconds, each) => {
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    stepWorld(state, how, world, dt);
    if (each?.(i * dt) === false) return;
  }
};
const tap = (how) => { how.fires++; };
// A robot that only taps, about six times a second.
function tapper(state, how, seconds, each) {
  run(state, how, seconds, (t) => {
    if (Math.round(t / dt) % 10 === 0) tap(how);
    return each?.(t);
  });
}
function person(x, z) {
  return { ...createWalker(x, 0, z, 0), on: true, look: 'a', way: 0, pace: 0, beside: 0, flee: 0, fleeX: 0, fleeZ: 0, still: 0, tries: 0, turn: 0, turnFor: 0 };
}

describe('only a thief can be punched', () => {
  const crowd = () => {
    const state = onFoot();
    for (let i = 0; i < 8; i++) state.people.push(person(21 + (i % 4) * 0.6, -0.9 + Math.floor(i / 4) * 1.8));
    return state;
  };

  test('with people all around and no thief there is no fist, and tapping changes nobody', () => {
    const [quiet, loud] = [crowd(), crowd()];
    // No weapon is loaded, so a tap cannot shoot either.
    const a = input({ people: 12, weapons: {} });
    const b = input({ people: 12, weapons: {} });
    for (let i = 0; i < 6 / dt; i++) {
      if (i % 10 === 0) tap(b);
      stepWorld(quiet, a, world, dt);
      stepWorld(loud, b, world, dt);
      assert.equal(loud.players[0].fist, false);
      assert.equal(loud.players[0].punch, -1);
    }
    assert.deepEqual(loud.people, quiet.people);
  });

  test('next to a thief the fist changes him, and nobody else', () => {
    const [quiet, loud] = [crowd(), crowd()];
    for (const state of [quiet, loud]) thiefAt(state).next = 99;
    const a = input({ people: 12, weapons: {} });
    const b = input({ people: 12, weapons: {} });
    for (let i = 0; i < 2.5 / dt; i++) {
      if (i % 10 === 0) tap(b);
      stepWorld(quiet, a, world, dt);
      stepWorld(loud, b, world, dt);
    }
    assert.ok(loud.fight.thieves[0].hits >= 2);
    assert.deepEqual(loud.people, quiet.people);
  });
});

describe('a thief cannot be shot or run over', () => {
  for (const weapon of Object.keys(config.combat.weapons)) {
    test(`the ${weapon} finds no target in him, and its shots change nothing`, () => {
      const [quiet, loud] = [onFoot(), onFoot()];
      for (const state of [quiet, loud]) { state.players[0].weapon = weapon; thiefAt(state, 9, 'come'); }
      assert.equal(findTarget(loud, loud.players[0], world), -1);
      run(quiet, input(), 2.5);
      run(loud, input({ fire: true }), 2.5);
      assert.ok(loud.combat.fired > 2);
      assert.deepEqual(loud.fight.thieves, quiet.fight.thieves);
    });
  }

  test('he jumps out of the way of a car, and nothing happens to him', () => {
    const state = onFoot(20, 3);
    const thief = thiefAt(state, 14, 'come');
    const car = createCar({ x: thief.x + 16, z: thief.z, heading: -Math.PI / 2 }, 'sports');
    Object.assign(car, { vx: -16 });
    state.cars.push(car);
    let flew = false;
    run(state, input(), 2, () => { flew ||= thief.air; });
    assert.ok(flew && thief.on);
    assert.equal(thief.hits, 0);
    assert.ok(Math.abs(thief.z - 3) > 0.8, `${thief.z}`);
  });
});

describe('the fight', () => {
  test('five punches beat him: he sits down dizzy, gets up, runs away, and there are coins', () => {
    const state = onFoot();
    const thief = thiefAt(state);
    const how = input();
    const modes = [];
    let punches = 0;
    let before = 0;
    let nearest = 9;
    const [player] = state.players;
    tapper(state, how, 30, () => {
      if (thief.mode !== 'run') nearest = Math.min(nearest, Math.hypot(thief.x - player.x, thief.z - player.z));
      if (thief.hits !== before) { before = thief.hits; punches++; }
      if (modes.at(-1) !== thief.mode) modes.push(thief.mode);
      return thief.on;
    });
    assert.equal(punches, c.hits);
    assert.ok(nearest > c.room - 0.03, `they never stand in each other: ${nearest}`);
    assert.deepEqual(modes.slice(modes.indexOf('sit')), ['sit', 'dizzy', 'getup', 'run']);
    assert.equal(thief.on, false);
    assert.equal(state.coins, 200 + c.coins);
    assert.equal(state.fight.hearts, c.hearts);
  });

  test('five hits lose: a tenth of the coins goes, and the player moves again within 2 seconds', () => {
    const state = onFoot();
    const thief = thiefAt(state);
    const [player] = state.players;
    const how = input();
    let hits = 0;
    let hearts = c.hearts;
    run(state, how, 60, () => {
      if (state.fight.hearts < hearts || player.down >= 0) hits++;
      hearts = player.down >= 0 ? hearts : state.fight.hearts;
      return player.down < 0;
    });
    assert.equal(hits, c.hearts);
    assert.equal(hearts, 1);
    assert.equal(state.coins, 180);
    assert.equal(thief.mode, 'run');
    assert.equal(state.fight.lost, 1);
    // Held all the time: the joystick, jump and the button.
    const x = player.x;
    const z = player.z;
    Object.assign(how, { moveY: -1, fire: true });
    let free = null;
    run(state, how, 3, (t) => {
      how.jumps++;
      if (free === null && Math.hypot(player.x - x, player.z - z) > 0.3) free = t;
    });
    assert.ok(free > 1 && free <= 2, `${free}`);
    assert.equal(state.coins, 180);
  });

  test('who only stands there always loses: the hearts do not come back between two hits', () => {
    assert.ok(c.heal > c.attack[2] + c.windup + c.swing.time + 0.5);
    for (let n = 0; n < 20; n++) {
      const state = onFoot();
      state.fight.seed = 11 + n * 101;
      thiefAt(state);
      run(state, input({ weapons: {} }), 40, () => state.fight.lost === 0);
      assert.equal(state.fight.lost, 1, `${n}`);
    }
  });

  // Returns the hits the player took in the first attack.
  function firstAttack(move) {
    const state = onFoot();
    const thief = thiefAt(state);
    thief.next = 0.1;
    const how = input({ weapons: {} });
    let swung = false;
    run(state, how, 2.5, () => {
      if (thief.mode === 'windup') move(how, thief);
      if (thief.mode === 'swing' && thief.t > c.swing.impact + 0.05) swung = true;
      return !swung;
    });
    assert.ok(swung);
    return c.hearts - state.fight.hearts;
  }

  test('standing still he is hit', () => assert.equal(firstAttack(() => {}), 1));
  test('jumping while the arm is up avoids the hit', () => {
    for (const at of [0.02, 0.3, 0.6]) assert.equal(firstAttack((how, t) => { if (t.t >= at && !how.jumps) how.jumps = 1; }), 0, `${at}`);
  });
  test('walking back or to the side while the arm is up avoids it too', () => {
    for (const [moveX, moveY] of [[0, -1], [1, 0], [-1, 0], [0, -0.5]]) {
      assert.equal(firstAttack((how, t) => { if (t.t >= 0.15) Object.assign(how, { moveX, moveY }); }), 0, `${moveX} ${moveY}`);
    }
  });

  test('the hearts come back after some seconds without a hit', () => {
    const state = onFoot();
    state.fight.hearts = 2;
    state.fight.since = 0;
    run(state, input(), c.heal - 0.5);
    assert.equal(state.fight.hearts, 2);
    run(state, input(), 1);
    assert.equal(state.fight.hearts, c.hearts);
  });

  test('running away always works', () => {
    for (const view of [Math.PI / 2, -Math.PI / 2]) {
      const state = onFoot(20, 0, view);
      const thief = thiefAt(state);
      const how = input({ weapons: {} });
      // Turns round and runs along the street.
      state.players[0].view = state.players[0].prev.view = view + Math.PI;
      let gone = false;
      run(state, Object.assign(how, { moveY: 1 }), 25, () => { gone = thief.mode === 'run' || !thief.on; return !gone; });
      assert.ok(gone, 'he gives up');
      assert.equal(state.coins, 200);
    }
  });

  test('getting into a car always works, and he leaves', () => {
    const state = onFoot();
    Object.assign(state.cars[0], { x: 20, z: 2.4, heading: Math.PI / 2 });
    const thief = thiefAt(state);
    const how = input();
    run(state, how, 0.2);
    how.actions++;
    run(state, how, 0.2);
    assert.equal(state.players[0].driving, true);
    assert.equal(thief.mode, 'run');
    assert.equal(state.players[0].fist, false);
  });

  test('with stars he leaves, and the police come as before', () => {
    const state = onFoot();
    const thief = thiefAt(state);
    const how = input({ police: 4 });
    run(state, how, 0.5);
    Object.assign(state.chaos, { stars: 1, points: 12, since: state.time });
    run(state, how, 0.1);
    assert.equal(thief.mode, 'run');
    run(state, how, 8);
    assert.ok(state.police.units.some((u) => u.on));
    assert.equal(thief.on, false);
  });

  test('a robot that only taps wins at least 9 of 10 fights', () => {
    const times = [];
    let won = 0;
    for (let n = 0; n < 10; n++) {
      const state = onFoot(20 + n * 7, n % 2 ? 3 : -3, (n * Math.PI) / 5);
      state.fight.seed = 100 + n * 37;
      state.time = c.first + 1;
      const how = input({ thieves: 1, weapons: {} });
      let began = null;
      tapper(state, how, 120, (t) => {
        const [player] = state.players;
        if (player.fist && began === null) began = t;
        if (state.fight.won + state.fight.lost === 0) return true;
        times.push(t - began);
        won += state.fight.won;
        return false;
      });
    }
    assert.ok(won >= 9, `${won}`);
    assert.equal(times.length, 10);
    console.log(`# fights of the tapping robot: won ${won} of 10, ${Math.min(...times).toFixed(1)} to ${Math.max(...times).toFixed(1)} s, hearts are ${c.hearts}`);
    assert.ok(times.every((s) => s > 4 && s < 11), times.map((s) => s.toFixed(1)).join(' '));
  });

  // Like a child in his first fight: he sees the fist button late, taps slowly and never jumps away. The same
  // random numbers every time.
  function slowly(first, between, n) {
    let seed = 40 + n * 7919;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 5; i++) rnd();
    const state = onFoot(20 + n * 7, n % 2 ? 3 : -3, (n * Math.PI) / 5);
    state.fight.seed = 100 + n * 37;
    state.time = c.first + 1;
    const how = input({ thieves: 1, weapons: {} });
    let next = null;
    run(state, how, 120, (t) => {
      const [player] = state.players;
      if (player.fist && next === null) next = t + first[0] + rnd() * (first[1] - first[0]);
      if (player.fist && next !== null && t >= next) { tap(how); next = t + between[0] + rnd() * (between[1] - between[0]); }
      return state.fight.won + state.fight.lost === 0;
    });
    return state.fight;
  }

  test('a slow player, who never jumps away, still wins his fight', () => {
    let won = 0;
    let least = c.hearts;
    for (let n = 0; n < 20; n++) {
      const fight = slowly([3, 6], [1.5, 3], n);
      won += fight.won;
      if (fight.won) least = Math.min(least, fight.hearts);
    }
    console.log(`# fights of a slow player: won ${won} of 20, at least ${least} hearts left`);
    assert.equal(won, 20);
    assert.ok(least >= 1);
  });

  test('one who does not tap at all loses', () => {
    for (let n = 0; n < 5; n++) assert.equal(slowly([999, 999], [1, 1], n).lost, 1, `${n}`);
  });
});

describe('no weapon near somebody who has given up, or won', () => {
  const far = (state) => Math.hypot(state.fight.thieves[0].x - state.players[0].x, state.fight.thieves[0].z - state.players[0].z);
  // A fight that is about to end: one punch more, or one hit more.
  function ending(how, weapon) {
    const state = onFoot();
    state.players[0].weapon = weapon;
    const thief = thiefAt(state);
    if (how === 'won') { thief.hits = c.hits - 1; thief.next = 99; }
    else { state.fight.hearts = 1; thief.next = 0.1; }
    return state;
  }
  const over = (state) => state.fight.won + state.fight.lost > 0;

  for (const how of ['won', 'lost']) for (const weapon of Object.keys(config.combat.weapons)) {
    test(`a fight ${how} with the ${weapon}: fast tapping shoots nothing until he is away, and nothing later`, () => {
      const state = ending(how, weapon);
      const [player] = state.players;
      const keys = input();
      let near = 0;
      let step = 0;
      run(state, keys, 40, () => {
        if (step++ % 4 === 0 && (!over(state) || player.fist || player.peace)) tap(keys);
        if (step % 30 === 0 && player.peace) keys.swaps++;
        if (over(state) && state.fight.thieves[0].on && far(state) < c.away - 0.2) { near++; assert.equal(player.peace, true); }
        return !over(state) || player.peace || player.fist || player.punch >= 0;
      });
      assert.ok(over(state));
      assert.ok(near > 60, `${near}`);
      assert.equal(player.peace, false);
      assert.ok(!state.fight.thieves[0].on || far(state) >= c.away - 0.1);
      assert.equal(state.combat.fired, 0);
      assert.equal(player.queued, false);
      run(state, keys, 3);
      assert.equal(state.combat.fired, 0, 'no tap was kept');
      assert.equal(player.weapon, weapon);
      tap(keys);
      run(state, keys, 1);
      assert.equal(state.combat.fired, 1, 'and it shoots again');
    });
  }

  test('a button held all that time shoots only after it was let go', () => {
    const state = ending('won', 'paint');
    const [player] = state.players;
    const keys = input({ fire: true });
    keys.fires++;
    run(state, keys, 1);
    tap(keys);
    run(state, keys, 30, () => !over(state) || player.peace);
    assert.equal(player.peace, false);
    run(state, keys, 2);
    assert.equal(state.combat.fired, 0);
    keys.fire = false;
    run(state, keys, 0.1);
    keys.fire = true;
    run(state, keys, 1);
    assert.ok(state.combat.fired > 0);
  });

  test('walking away from the sitting thief brings the weapon back', () => {
    const state = ending('won', 'paint');
    const [player] = state.players;
    const keys = input();
    tap(keys);
    run(state, keys, 1);
    keys.moveY = -1;
    run(state, keys, 6, () => player.peace);
    assert.equal(player.peace, false);
    const thief = state.fight.thieves[0];
    assert.ok(thief.mode === 'sit' || thief.mode === 'dizzy', thief.mode);
    assert.ok(far(state) >= c.away - 0.1);
  });

  test('with stars it is back as soon as he is not right next to him', () => {
    const state = ending('won', 'paint');
    const [player] = state.players;
    const keys = input({ police: 0 });
    tap(keys);
    run(state, keys, 0.5);
    Object.assign(state.chaos, { stars: 2, points: 30, since: state.time });
    run(state, keys, 0.1);
    assert.equal(player.peace, true);
    keys.moveY = -1;
    run(state, keys, 2, () => player.peace);
    assert.equal(player.peace, false);
    assert.ok(far(state) < c.away - 2, `${far(state)}`);
  });

  test('he is glad for a moment after a win, and not after a loss', () => {
    for (const how of ['won', 'lost']) {
      const state = ending(how, 'paint');
      const keys = input();
      if (how === 'won') tap(keys);
      run(state, keys, 10, () => !over(state));
      run(state, keys, 0.5);
      assert.equal(state.players[0].cheer >= 0, how === 'won', how);
      run(state, keys, c.cheer);
      assert.equal(state.players[0].cheer, -1);
    }
  });
});

describe('when a thief comes', () => {
  // Waits on foot. Returns the thieves that came, with what was true at that moment.
  function wait(state, how, seconds) {
    const came = [];
    const known = new Set();
    run(state, how, seconds, () => {
      for (const t of state.fight.thieves) {
        if (!t.on || known.has(t)) continue;
        known.add(t);
        const [player] = state.players;
        came.push({ time: state.time, far: Math.hypot(t.x - player.x, t.z - player.z), unseen: hidden(state, world, t.x, t.z, 0.5), on: state.fight.thieves.filter((o) => o.on).length });
      }
    });
    return came;
  }
  const later = (x, z, view) => Object.assign(onFoot(x, z, view), { time: c.first });

  test('never in the first 2 minutes', () => {
    const state = onFoot();
    assert.deepEqual(wait(state, input({ thieves: 2 }), 118), []);
  });

  test('after the 2 minutes he comes out of view, from far enough', () => {
    for (let n = 0; n < 8; n++) {
      const state = later(20 + n * 11, 0, (n * Math.PI) / 4);
      state.fight.seed = 5 + n;
      const [first] = wait(state, input({ thieves: 1 }), 45);
      assert.ok(first, `${n}`);
      assert.ok(first.unseen && first.far > 20, `${first.far}`);
    }
  });

  test('at most 1 on Standard and 2 on High', () => {
    for (const [most, level] of [[1, 'standard'], [2, 'high']]) {
      assert.equal(config.quality[level].thieves, most);
      let seen = 0;
      for (let n = 0; n < 10; n++) {
        const state = later(20 + n * 9, 0, Math.PI / 2);
        Object.assign(state.fight, { seed: 900 + n, won: 1 });
        for (const t of wait(state, input({ thieves: most }), 45)) seen = Math.max(seen, t.on);
      }
      assert.equal(seen, most);
    }
  });

  // How many come at once on High, with 30 fixed seeds. fight: what has happened before.
  const together = (fight) => Array.from({ length: 30 }, (_, n) => {
    const state = later(20 + (n % 10) * 9, 0, Math.PI / 2);
    Object.assign(state.fight, { seed: 900 + n, ...fight });
    return Math.max(...wait(state, input({ thieves: 2 }), 45).map((t) => t.on));
  });

  test('the first fight is against one, also on High: two only after a fight was won or lost', () => {
    assert.deepEqual(together({}), Array(30).fill(1));
    // before: the first fight was at an earlier start of the game.
    for (const fight of [{ won: 1 }, { lost: 1 }, { before: true }]) {
      const pairs = together(fight).filter((n) => n === 2).length;
      assert.ok(pairs >= 5 && pairs <= 15, `${pairs} of 30`);
    }
  });

  test('a thief who gave up does not count as the first fight', () => {
    for (let n = 0; n < 10; n++) {
      const state = later(20, 0);
      state.fight.seed = 900 + n;
      const how = input({ thieves: 2 });
      assert.equal(wait(state, how, 45).length, 1);
      // Far away: he gives up and is gone. Then back, and the next one is let in at once.
      const [player] = state.players;
      player.x = player.prev.x = -100;
      run(state, how, 25);
      assert.ok(state.fight.thieves.every((t) => !t.on));
      Object.assign(state.fight, { rest: 0, wait: -1 });
      assert.equal(wait(state, how, 45).length, 1, `${n}`);
      assert.equal(state.fight.won + state.fight.lost, 0);
    }
  });

  test('never while his model is not loaded, with stars, or in the car', () => {
    assert.deepEqual(wait(later(20, 0), input(), 60), []);
    const wanted = later(20, 0);
    Object.assign(wanted.chaos, { stars: 2, points: 30, since: wanted.time });
    let calm = false;
    const how = input({ thieves: 2 });
    run(wanted, how, 40, () => {
      calm ||= !wanted.chaos.stars;
      assert.ok(calm || wanted.fight.thieves.length === 0);
      return !calm;
    });
    const driving = later(20, 0);
    Object.assign(driving.players[0], { driving: true });
    Object.assign(driving.cars[0], { x: 40, z: -5.4 });
    assert.deepEqual(wait(driving, input({ thieves: 2 }), 60), []);
  });

  test('never on the hills, the ring road, the bridge or the pier', () => {
    const out = city.size + 55;
    const places = [[city.size + 110, -200], [-100, -city.size - 110], [0, out], [city.shore - 20, -240], [200, out], [city.size + 55, -city.size - 55]];
    for (const [x, z] of places) {
      const state = later(x, z);
      state.players[0].y = state.players[0].prev.y = world.groundHeight(x, z);
      assert.deepEqual(wait(state, input({ thieves: 2 }), 60), [], `${x} ${z}`);
    }
  });

  test('after a fight none comes for 90 seconds', () => {
    for (const how of [input({ thieves: 1, weapons: {} }), input({ thieves: 1 })]) {
      const win = Boolean(how.weapons);
      const state = later(20, 0);
      state.fight.seed = 3;
      thiefAt(state);
      let ended = null;
      const next = [];
      run(state, how, 170, (t) => {
        if (win && Math.round(t / dt) % 10 === 0) tap(how);
        const { fight } = state;
        if (ended === null) { if (fight.won + fight.lost) ended = t; }
        else if (fight.thieves.some((o) => o.on && o.mode === 'come')) next.push(t);
        return next.length === 0;
      });
      assert.equal(win ? state.fight.won : state.fight.lost, 1);
      assert.ok(next[0] - ended > 90, `${next[0] - ended}`);
    }
  });
});

describe('the camera in a fight', () => {
  const aside = (state) => wrap(state.players[0].view - Math.atan2(state.fight.thieves[0].x - state.players[0].x, state.fight.thieves[0].z - state.players[0].z));

  test('goes softly to the side and stays there', () => {
    const state = onFoot();
    thiefAt(state).next = 99;
    let last = state.players[0].view;
    let fastest = 0;
    run(state, input(), 2, () => {
      fastest = Math.max(fastest, Math.abs(wrap(state.players[0].view - last)) / dt);
      last = state.players[0].view;
    });
    assert.ok(Math.abs(Math.abs(aside(state)) - c.camera.side) < 0.08, `${aside(state)}`);
    assert.ok(fastest <= c.camera.turn + 0.01, `${fastest}`);
    const side = Math.sign(aside(state));
    // He steps out of reach and back: the camera does not go to and fro.
    const [thief] = state.fight.thieves;
    for (let i = 0; i < 4; i++) {
      thief.x = state.players[0].x + (i % 2 ? 0.95 : 2.6);
      run(state, input(), 0.6);
      assert.equal(Math.sign(aside(state)), side);
    }
  });

  test('after the fight it comes softly back behind him', () => {
    const state = onFoot();
    const thief = thiefAt(state);
    const [player] = state.players;
    run(state, input(), 1.5);
    Object.assign(thief, { mode: 'run', t: 0 });
    let last = player.view;
    let fastest = 0;
    run(state, input(), 2.5, () => {
      fastest = Math.max(fastest, Math.abs(wrap(player.view - last)) / dt);
      last = player.view;
    });
    assert.ok(Math.abs(wrap(player.view - player.heading)) < 0.05);
    assert.ok(fastest < 4, `${fastest}`);
  });

  test('holds still while the joystick is pushed, and the player may take it', () => {
    const state = onFoot();
    thiefAt(state).next = 99;
    const how = input();
    run(state, how, 0.1);
    const view = state.players[0].view;
    Object.assign(how, { moveY: -0.5 });
    run(state, how, 0.5);
    assert.equal(state.players[0].view, view);
    Object.assign(how, { moveY: 0 });
    how.turned += 60;
    run(state, how, 0.1);
    const dragged = state.players[0].view;
    run(state, how, 1);
    assert.ok(Math.abs(wrap(state.players[0].view - dragged)) < 0.02);
  });

  test('with a wall on one side it takes the other one', () => {
    const state = onFoot(20, 0);
    thiefAt(state).next = 99;
    run(state, input(), 2);
    const open = Math.sign(aside(state));
    // A car now stands where the camera was: the next fight looks from the other side.
    const again = onFoot(20, 0);
    thiefAt(again).next = 99;
    const [player] = again.players;
    const view = player.view + open * c.camera.side;
    Object.assign(again.cars[0], { x: player.x - Math.sin(view) * 2.2, z: player.z - Math.cos(view) * 2.2, heading: view + Math.PI / 2 });
    run(again, input(), 2);
    assert.equal(Math.sign(aside(again)), -open);
  });
});
