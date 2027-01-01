// His own cars: the villa brings an SUV and the tower flat a limousine. Each keeps its own tuning, they gather at
// his homes, and they are never lost.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { GARAGE } from '../../src/data/cars.js';
import { city } from '../../src/data/city.js';
import { HOMES, homeOf } from '../../src/data/homes.js';
import { createProgressStore } from '../../src/progressStore.js';
import { inTheWay, ownCarOf } from '../../src/sim/owncars.js';
import { mergeProgress, readProgress, VERSION } from '../../src/sim/progress.js';
import { createTuning } from '../../src/sim/tuning.js';
import { chaseSpeed, typeOf } from '../../src/sim/types.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createInput, createState } from '../../src/state.js';

const world = createWorld(city);
const dt = config.step;
const beach = homeOf('beach');
const villa = homeOf('villa');
const tower = homeOf('tower');

// A save written by the released game of version 4 (53ebaba): the beach flat bought and slept in, his car tuned.
const V4 = { v: 4, coins: 775, color: 4, freeColorUsed: true, secrets: [true, false, true], firstFight: true, cars: { sports: { on: { stripeColor: 3, color: 4, paint: 1, stripes: 2, tint: 0, wheels: 3, wing: 0, horn: 0, engine: 2, tires: 0 }, own: { color: 17, paint: 3, stripes: 5, tint: 1, wheels: 9, wing: 1, horn: 1, engine: 7, tires: 1 } } }, homes: ['beach'], bed: 'beach' };

function game(saved = null) {
  const state = createState(city);
  const storage = { value: saved && JSON.stringify(saved) };
  const store = createProgressStore(state, {
    read: () => storage.value && JSON.parse(storage.value),
    write: (v) => { storage.value = JSON.stringify(v); return true; },
    later: () => null,
    cancel: () => {},
  }, world);
  store.restore();
  const input = { ...createInput(), rooms: null };
  const step = (seconds = dt, more = {}) => { for (let t = 0; t < seconds - 1e-9; t += dt) stepWorld(state, Object.assign(input, more), world, dt); };
  const tap = () => { step(0.1); input.actions++; step(0.1); };
  // On foot at a place, looking the way heading.
  const put = (x, z, heading = 0) => {
    const y = world.groundHeight(x, z);
    Object.assign(state.players[0], { driving: false, leaving: false, action: null, x, y, z, heading, view: heading, vx: 0, vz: 0 });
    Object.assign(state.players[0].prev, { x, y, z, heading, view: heading });
  };
  const saved_ = () => JSON.parse(storage.value);
  return { state, input, store, step, tap, put, saved: saved_, storage };
}
const atDoor = (play, home) => play.put(home.door.x + Math.sin(home.door.angle) * 1.5, home.door.z + Math.cos(home.door.angle) * 1.5, home.door.angle + Math.PI);
function buy(play, home) {
  play.state.coins += home.price;
  atDoor(play, home);
  play.tap();
  assert.ok(play.state.home.owned.includes(home.id), home.id);
}
function sleep(play, home) {
  atDoor(play, home);
  play.tap();
  play.step(2);
  assert.equal(play.state.home.phase, 'inside');
  const { x, z } = play.state.home.walker;
  assert.ok(Number.isFinite(x + z));
  play.state.home.bed = home.id;
}
// He comes to it from down the street.
function come(play, home) {
  play.put(home.door.x, home.door.z + 100, Math.PI);
  play.step(1);
  atDoor(play, home);
  play.step(0.5);
}
const at = (car, spot) => Math.hypot(car.x - spot.x, car.z - spot.z) < 0.5;
const own = (play) => play.state.cars.filter((car) => car.own);
const apart = (play) => {
  const cars = own(play).filter((car) => car.on);
  for (const a of cars) for (const b of cars) if (a !== b) assert.ok(!inTheWay(a, b, a), `${a.type} in ${b.type}`);
};
// A place far from every home, and a look away from everything.
const AWAY = [240, 240];

describe('the cars that come with a home', () => {
  test('the villa brings an SUV, the tower flat a limousine, at once and under their roofs', () => {
    const play = game();
    assert.deepEqual(own(play).map((car) => car.type), ['sports']);
    buy(play, villa);
    const suv = ownCarOf(play.state, 'suv');
    assert.deepEqual([suv.on, suv.role, suv.paint, suv.tune], [true, 'parked', GARAGE[4], play.state.tunings.suv.on]);
    assert.ok(villa.cars.some((spot) => at(suv, spot)));
    buy(play, tower);
    const limo = ownCarOf(play.state, 'limo');
    assert.ok(tower.cars.some((spot) => at(limo, spot)));
    assert.equal(limo.paint, GARAGE[7]);
    assert.equal(own(play).length, 3);
    assert.deepEqual([...play.state.last].sort(), ['limo', 'sports', 'suv']);
    apart(play);
  });

  test('the traffic and the police never take one of his cars', () => {
    const play = game();
    buy(play, villa);
    buy(play, tower);
    const cars = own(play);
    play.put(...AWAY);
    play.step(20, { cars: 12, types: 3, police: 4, policeDrones: 0, most: 16 });
    play.state.chaos.stars = 5;
    play.step(20);
    assert.deepEqual(own(play), cars);
    for (const car of cars) assert.ok(car.own && ['sports', 'suv', 'limo'].includes(car.type), car.type);
  });

  test('at each home with a roof he walks to a car, gets in, and drives straight out to the street', () => {
    for (const home of [villa, tower]) {
      for (let place = 0; place < home.cars.length; place++) {
        const play = game();
        buy(play, villa);
        buy(play, tower);
        play.state.home.phase = 'off';
        sleep(play, home);
        // The bed, as the button would: his cars come here.
        play.state.home.phase = 'off';
        const cars = play.state.last.map((type) => ownCarOf(play.state, type));
        for (const car of own(play)) car.on = false;
        home.cars.slice(0, home.garage).forEach((spot, i) => {
          Object.assign(cars[i], { x: spot.x, z: spot.z, y: world.groundHeight(spot.x, spot.z), heading: spot.heading, on: true, role: 'parked', vx: 0, vz: 0 });
        });
        const car = cars[place];
        const spot = home.cars[place];
        // Beside it: the button gets in.
        const side = typeOf(car).half + 0.6;
        play.put(spot.x + side, spot.z, -Math.PI / 2);
        if (play.state.players[0].action !== 'enter') play.step(0.2);
        play.put(spot.x + side, spot.z, -Math.PI / 2);
        play.tap();
        play.step(2);
        const player = play.state.players[0];
        assert.ok(player.driving, `${home.id} ${place}`);
        const mine = play.state.cars[player.car];
        assert.ok(mine.own, `${home.id} ${place}`);
        play.step(1.5, { gas: true });
        play.step(dt, { gas: false });
        assert.ok(mine.z > spot.z + 8, `${home.id} ${place}: ${(mine.z - spot.z).toFixed(1)} m`);
      }
    }
  });
});

describe('never lost', () => {
  test('left far away, a car of a home waits out of the city and stands at a home when he comes back', () => {
    const play = game();
    buy(play, villa);
    const suv = ownCarOf(play.state, 'suv');
    Object.assign(suv, { x: -240, z: -5, heading: Math.PI / 2 });
    play.put(...AWAY, Math.PI / 2);
    play.step(1);
    assert.equal(suv.on, false);
    come(play, villa);
    assert.equal(suv.on, true);
    assert.ok(villa.cars.some((spot) => at(suv, spot)));
    apart(play);
  });

  test('the villa has two places, the tower three: the two that he drove last stand at the villa', () => {
    const play = game();
    buy(play, villa);
    buy(play, tower);
    play.put(...AWAY, Math.PI / 2);
    play.step(1);
    for (const car of own(play)) Object.assign(car, { on: false });
    play.state.last = ['limo', 'suv', 'sports'];
    come(play, villa);
    assert.deepEqual(own(play).filter((car) => car.on && villa.cars.some((spot) => at(car, spot))).map((car) => car.type).sort(), ['limo', 'suv']);
    play.put(...AWAY, Math.PI / 2);
    play.step(1);
    come(play, tower);
    assert.equal(own(play).filter((car) => car.on && tower.cars.some((spot) => at(car, spot))).length, 3);
    apart(play);
  });

  test('the car that he drives is the last driven', () => {
    const play = game();
    buy(play, villa);
    const suv = ownCarOf(play.state, 'suv');
    Object.assign(play.state.players[0], { driving: true, car: play.state.cars.indexOf(suv) });
    suv.role = 'player';
    play.step(0.1);
    assert.equal(play.state.last[0], 'suv');
  });

  test('after a night his cars wait at that home, and the next start is in the one that he drove last', () => {
    for (const home of [villa, tower]) {
      const play = game();
      buy(play, villa);
      buy(play, tower);
      play.state.last = ['suv', 'limo', 'sports'];
      play.state.home.bed = home.id;
      play.state.home.slept++;
      play.store.write();
      const next = game(play.saved());
      const player = next.state.players[0];
      assert.equal(next.state.cars[player.car].type, 'suv');
      assert.ok(player.driving && next.state.cars[player.car].role === 'player');
      assert.ok(at(next.state.cars[player.car], home.cars[0]), home.id);
      assert.equal(own(next).filter((car) => car.on).length, home.garage);
      apart(next);
      next.step(1.5, { gas: true });
      const out = next.state.cars[player.car].z - home.cars[0].z;
      assert.ok(out > 8, `${home.id}: out to the street, ${out.toFixed(1)} m`);
    }
  });

  test('caught with all three at the garage: none is taken away and none stands in another', () => {
    const play = game();
    buy(play, villa);
    buy(play, tower);
    const { x, z } = world.garage;
    for (const car of own(play)) Object.assign(car, { on: true, role: 'parked', x: x + car.type.length, z: z + 1 });
    play.put(x, z);
    play.state.chaos.stars = 1;
    play.state.chaos.grip = config.police.caught.time;
    play.step(5, { police: 1 });
    assert.equal(own(play).filter((car) => car.on).length, 3);
  });
});

describe('a chase in his own cars', () => {
  test('the police are a little slower after his own limousine, and after no other car', () => {
    const chase = (type, own) => chaseSpeed({ type, own, tune: createTuning(type).on });
    assert.equal(chase('limo', true), chase('limo', false) * config.police.own.limo);
    assert.ok(config.police.own.limo < 1);
    for (const type of ['sports', 'suv']) assert.equal(chase(type, true), chase(type, false), type);
  });
});

describe('each car keeps its own tuning', () => {
  function paint(play, type, part, choice) {
    const car = ownCarOf(play.state, type);
    const { garage } = play.state;
    Object.assign(play.state.players[0], { driving: true, car: play.state.cars.indexOf(car) });
    car.role = 'player';
    const door = world.paintDoor;
    Object.assign(car, { on: true, x: door.x + Math.sin(door.angle) * 5, z: door.z + Math.cos(door.angle) * 5, heading: door.angle + Math.PI, vx: 0, vz: 0 });
    play.step(0.2);
    play.input.actions++;
    play.step(20);
    assert.equal(garage.phase, 'choose', type);
    play.input.part = part;
    play.input.parts++;
    play.step(0.1);
    play.input.pick = choice;
    play.input.picks++;
    play.step(0.1);
    play.input.buys++;
    play.step(0.1);
    play.input.leaves++;
    play.step(20);
    assert.equal(garage.phase, 'off');
  }

  test('paint on one is not paint on another, each is paid, and the wing is only for the sports car', () => {
    const play = game();
    buy(play, villa);
    buy(play, tower);
    play.state.home.phase = 'off';
    play.state.coins = 2000;
    paint(play, 'suv', 1, 2);                                  // matte
    assert.deepEqual([play.state.tunings.suv.on.paint, play.state.tuning.on.paint, play.state.tunings.limo.on.paint, play.state.coins], [2, 0, 0, 1900]);
    paint(play, 'limo', 6, 1);                                 // a horn
    assert.deepEqual([play.state.tunings.limo.on.horn, play.state.tunings.suv.on.horn, play.state.coins], [1, 0, 1850]);
    paint(play, 'suv', 5, 2);                                  // a wing does not fit
    assert.deepEqual([play.state.tunings.suv.on.wing, play.state.tunings.suv.own.wing, play.state.coins], [0, 1, 1850]);
    play.store.write();
    const next = game(play.saved());
    assert.deepEqual([next.state.tunings.suv.on.paint, next.state.tunings.limo.on.horn, next.state.tuning.on.paint], [2, 1, 0]);
    assert.equal(ownCarOf(next.state, 'suv').tune, next.state.tunings.suv.on);
  });
});

describe('the saved game of version 5', () => {
  test('an owner of the beach flat with a save of version 4 loses nothing', () => {
    const play = game(V4);
    const { state } = play;
    assert.deepEqual([state.coins, state.freeColorUsed, state.secrets, state.fight.before], [775, true, [true, false, true], true]);
    assert.deepEqual([state.home.owned, state.home.bed], [['beach'], 'beach']);
    assert.deepEqual(state.tuning.on, V4.cars.sports.on);
    assert.deepEqual(state.tuning.own, V4.cars.sports.own);
    assert.equal(state.cars[0].paint, GARAGE[4]);
    assert.ok(at(state.cars[0], beach.cars[0]));
    assert.deepEqual(own(play).map((car) => car.type), ['sports']);
    // Nothing new: it stays as it was.
    play.store.write();
    assert.deepEqual(play.saved(), V4);
    // With something new it is version 5, and everything old is still there.
    state.coins += 5;
    play.store.write();
    assert.deepEqual(play.saved(), { ...V4, v: VERSION, coins: 780 });
  });

  test('versions 1 to 4 give no other car and no pizza', () => {
    for (const saved of [{ v: 1, coins: 5, color: 3 }, { v: 2, coins: 5 }, { v: 3, coins: 5 }, V4]) {
      const read = readProgress(saved);
      assert.deepEqual([read.last, read.pizza, read.newer], [['sports'], false, false]);
    }
    assert.equal(readProgress({ v: VERSION + 1 }).newer, true);
  });

  test('a pizza and the last car are kept', () => {
    const play = game();
    buy(play, villa);
    play.state.pizzaDone = true;
    play.state.last = ['suv', 'sports'];
    play.store.write();
    assert.deepEqual([play.saved().pizza, play.saved().last], [true, ['suv', 'sports']]);
    const next = game(play.saved());
    assert.deepEqual([next.state.pizzaDone, next.state.last], [true, ['suv', 'sports']]);
  });

  test('two windows: a car tuned in one and a home bought in the other are both kept', () => {
    const first = game();
    buy(first, villa);
    first.state.coins = 1000;
    first.store.write();
    const second = game(first.saved());
    // The second window paints the SUV, the first one buys the tower flat.
    second.state.tunings.suv.own.tint |= 2;
    second.state.tunings.suv.on.tint = 1;
    second.state.tunings.suv.bought.push({ part: 'tint', choice: 1, price: 50 });
    second.state.coins -= 50;
    second.store.write();
    first.storage.value = second.storage.value;
    buy(first, tower);
    first.store.write();
    const saved = first.saved();
    assert.deepEqual([saved.homes.sort(), saved.cars.suv.on.tint, saved.coins], [['tower', 'villa'], 1, 950]);
    assert.equal(first.state.tunings.suv.on.tint, 1);
  });

  test('bad values for the new cars give them as they come', () => {
    const read = readProgress({ v: 5, cars: { suv: { on: { color: 99, engine: 'x' }, own: { color: -1 } } }, last: ['rocket', 'suv', 'suv'], pizza: 'yes' });
    assert.deepEqual([read.more.suv.on.color, read.more.suv.on.engine, read.last, read.pizza], [4, 0, ['suv', 'sports'], false]);
    assert.deepEqual(mergeProgress(null, { coins: 0, synced: 0, firstFight: false }).cars.suv, undefined);
  });

  test('every home has its places, and a car type or none', () => {
    for (const home of HOMES) {
      assert.ok(home.cars.length >= home.garage, home.id);
      if (home.car) assert.ok(['suv', 'limo'].includes(home.car));
    }
    assert.deepEqual(HOMES.map((home) => [home.id, home.price, home.garage, home.car ?? null]), [['beach', 300, 1, null], ['villa', 1000, 2, 'suv'], ['tower', 2500, 3, 'limo']]);
  });
});
