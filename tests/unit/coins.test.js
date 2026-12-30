import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { city } from '../../src/data/city.js';
import { addChaos, stepChaos } from '../../src/sim/chaos.js';
import { earn, pay, stepCoins } from '../../src/sim/coins.js';
import { knock } from '../../src/sim/smash.js';
import { createThief } from '../../src/sim/thief.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createCar, createInput, createState } from '../../src/state.js';

const dt = config.step;
const world = createWorld(city);
const c = config.coins;

// An empty street along +x, with these cones on it. The player's car is at x = 0.
function street(at = [8]) {
  const state = createState({ spawn: city.spawn, smash: at.map((x) => ({ kind: 'cone', x, z: 5.4, piece: 0 })) });
  Object.assign(state.cars[0], { x: 0, z: 5.4, heading: Math.PI / 2 });
  Object.assign(state.cars[0].prev, { x: 0, z: 5.4, heading: Math.PI / 2 });
  return state;
}
const run = (state, seconds, how = createInput(), each) => {
  for (let i = 0; i < seconds / dt; i++) { stepWorld(state, how, world, dt); each?.(); }
};
const drive = (state, seconds) => { state.cars[0].vx = 15; run(state, seconds, { ...createInput(), gas: true }); };

describe('coins for smashing', () => {
  test('one for each thing that his car knocks over', () => {
    const state = street([8, 14, 20]);
    drive(state, 2);
    assert.equal(state.smashed, 3);
    assert.equal(state.coins, 3 * c.smash);
  });

  test('one for each thing that he shoots or blows away, only once while it lies there', () => {
    const state = street([30, 33]);
    knock(state, 0, 1, 0, 1);
    knock(state, 1, 1, 0, 1);
    knock(state, 0, 1, 0, 1);            // hit again while it lies there
    stepCoins(state);
    stepCoins(state);
    assert.equal(state.coins, 2 * c.smash);
  });

  test('a thing that came back after 60 seconds counts again', () => {
    const state = street([8]);
    drive(state, 2);
    assert.equal(state.coins, 1);
    Object.assign(state.cars[0], { x: -200, vx: 0 });
    run(state, config.smash.returnTime + 1);
    assert.equal(state.smash[0].away, -1);
    Object.assign(state.cars[0], { x: 0, z: 5.4, vx: 0, vz: 0, heading: Math.PI / 2 });
    drive(state, 2);
    assert.equal(state.coins, 2);
  });

  for (const role of ['traffic', 'police']) {
    test(`none for what a ${role} car knocks over`, () => {
      const state = street([8, 14]);
      Object.assign(state.cars[0], { x: -100 });
      const other = Object.assign(createCar(city.spawn, 'sports', 1), { role, x: 0, z: 5.4, heading: Math.PI / 2 });
      state.cars.push(other);
      // A traffic car moves only things that are loose already.
      if (role === 'traffic') for (let i = 0; i < 2; i++) { state.smash[i].away = 0; state.loose.push(i); }
      for (let i = 0; i < 90; i++) {
        Object.assign(other, { x: i * 0.25, z: 5.4, vx: 15, vz: 0, on: true, role });
        stepWorld(state, createInput(), world, dt);
      }
      assert.ok(state.smash.some((s) => s.x !== s.home.x), 'the things were hit');
      assert.equal(state.coins, 0);
    });
  }
});

describe('coins for getting away', () => {
  for (let stars = 1; stars <= config.chaos.stars.length; stars++) {
    test(`${stars} stars give ${stars * c.escape}, once`, () => {
      const state = createState(city);
      addChaos(state, config.chaos.stars[stars - 1]);
      for (let i = 0; i < (config.chaos.wait + config.chaos.escape + 2) / dt; i++) { state.time += dt; stepChaos(state, dt); }
      assert.equal(state.chaos.stars, 0);
      assert.equal(state.coins, stars * c.escape);
    });
  }

  test('a star that comes while he gets away is paid too', () => {
    const state = createState(city);
    const wait = (seconds) => { for (let i = 0; i < seconds / dt; i++) { state.time += dt; stepChaos(state, dt); } };
    addChaos(state, config.chaos.stars[0]);
    wait(config.chaos.wait + 3);
    assert.ok(state.chaos.away > 0);
    addChaos(state, config.chaos.stars[1] - config.chaos.stars[0]);
    wait(config.chaos.escape + 1);
    assert.equal(state.coins, 2 * c.escape);
  });
});

describe('losing coins', () => {
  test('being caught takes a tenth and gives nothing for the stars', () => {
    const state = createState(city);
    state.coins = 105;
    addChaos(state, config.chaos.stars[2]);
    state.chaos.grip = config.police.caught.time;
    const slot = state.cars.push(createCar(city.spawn, 'police', 4)) - 1;
    Object.assign(state.police.units[0], { on: true, slot });
    Object.assign(state.cars[slot], { role: 'police', x: state.cars[0].x + 3, z: state.cars[0].z, y: state.cars[0].y });
    stepWorld(state, { ...createInput(), police: 1 }, world, dt);
    assert.equal(state.chaos.stars, 0);
    assert.equal(state.coins, 105 - Math.round(105 * config.police.caught.fine));
  });

  test('a lost fight takes a tenth, a won one gives 20', () => {
    for (const lose of [true, false]) {
      const state = createState(city);
      Object.assign(state.cars[0], { x: 900, z: 900 });
      Object.assign(state.players[0], { driving: false, x: 20, z: 0, y: 0, view: Math.PI / 2, heading: Math.PI / 2 });
      state.coins = 200;
      state.fight.thieves.push(createThief(21, 0, 0, -Math.PI / 2));
      const input = createInput();
      if (lose) state.fight.hearts = 1;
      for (let i = 0; i < 60 / dt && !(state.fight.won || state.fight.lost); i++) {
        if (!lose && state.players[0].fist && i % 12 === 0) input.fires++;
        stepWorld(state, input, world, dt);
        if (!lose) state.fight.hearts = config.thief.hearts;
      }
      assert.equal(state.coins, lose ? 180 : 200 + config.thief.coins);
    }
  });

  test('never less than none, and never more than the counter can show', () => {
    const state = createState(city);
    pay(state, 0.1);
    assert.equal(state.coins, 0);
    state.coins = 3;
    pay(state, 0.1);
    assert.equal(state.coins, 3);        // a tenth of 3 is rounded to nothing
    state.coins = c.most - 1;
    earn(state, 50);
    assert.equal(state.coins, c.most);
  });
});
