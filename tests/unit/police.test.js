import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { TYPES } from '../../src/data/cars.js';
import { city } from '../../src/data/city.js';
import { addLamps, flashLamps } from '../../src/render/policeView.js';
import { addChaos, hitCar, hitPolice } from '../../src/sim/chaos.js';
import { enemies, findTarget } from '../../src/sim/combat.js';
import { hidden } from '../../src/sim/sight.js';
import { typeOf } from '../../src/sim/types.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createCar, createInput, createState, createWalker } from '../../src/state.js';

const dt = config.step;
const world = createWorld(city);
const c = config.chaos;
const input = (more = {}) => ({ ...createInput(), police: 1, ...more });
let seed = 3;
const next = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// On foot at this place. The first car is far away.
function onFoot(x = 20, z = 8, view = Math.PI / 2) {
  const state = createState(city);
  Object.assign(state.cars[0], { x: 900, z: 900 });
  const y = world.groundHeight(x, z);
  Object.assign(state.players[0], { driving: false, x, y, z, view, heading: view });
  Object.assign(state.players[0].prev, { x, y, z, heading: view, view });
  return state;
}
// In a car of this type, in the right lane of a street, driving along +x.
function inCar(type = 'sports', x = -100, z = 5.4) {
  const state = createState(city);
  Object.assign(state.cars[0], { type, x, z, heading: Math.PI / 2 });
  Object.assign(state.cars[0].prev, { x, z, heading: Math.PI / 2 });
  return state;
}
const run = (state, how, seconds, each) => {
  for (let i = 0; i < seconds / dt; i++) {
    stepWorld(state, how, world, dt);
    if (each?.(i) === false) return;
  }
};
const unitOf = (state) => state.police.units[0];
const carOf = (state) => state.cars[unitOf(state).slot];
const far = (state) => {
  const [player] = state.players;
  const body = player.driving ? state.cars[player.car] : player;
  return Math.hypot(carOf(state).x - body.x, carOf(state).z - body.z);
};
// Stars, and the police car right here.
function chased(state, x, z, heading) {
  addChaos(state, c.stars[0]);
  run(state, input(), 6, () => !unitOf(state).on);
  const car = carOf(state);
  Object.assign(car, { x, z, heading, vx: 0, vz: 0 });
  Object.assign(car.prev, { x, z, heading });
  Object.assign(unitOf(state), { road: false, sees: true, look: 0 });
  run(state, input(), dt);
  return car;
}
// For tests where the police stay at the player for longer than it takes to be caught.
const stayFree = (state) => () => { state.chaos.grip = 0; };
// Places on streets and sidewalks where somebody can stand.
function street(cx = 0, cz = 0, reach = 250) {
  for (let n = 0; n < 100000; n++) {
    const x = cx - reach + next() * reach * 2;
    const z = cz - reach + next() * reach * 2;
    if (world.pushWalker(x, z, 0.6, 1) || world.inBuilding(x, z, 1)) continue;
    const near = city.roads.some(({ from, to }) => {
      const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
      const length = Math.hypot(dx, dz);
      const along = ((x - from[0]) * dx + (z - from[1]) * dz) / length;
      return along > 0 && along < length && Math.abs((x - from[0]) * dz - (z - from[1]) * dx) / length < 14;
    });
    if (near) return [x, z];
  }
  throw new Error(`no place on a street near ${cx}, ${cz}`);
}

describe('chaos points', () => {
  test('stars at 10, 25, 50, 90 and 150 points', () => {
    const state = onFoot();
    for (const [points, stars] of [[9, 0], [1, 1], [14, 1], [1, 2], [24, 2], [1, 3], [40, 4], [59, 4], [1, 5], [500, 5]]) {
      addChaos(state, points);
      assert.equal(state.chaos.stars, stars, `${state.chaos.points}`);
    }
  });

  test('a smashed thing gives 1 point, a shot car 3, the same car only once in 5 seconds', () => {
    const state = onFoot();
    state.smashed += 4;
    run(state, input(), 0.1);
    assert.equal(state.chaos.points, 4);
    const car = createCar({ x: 0, z: 0, heading: 0 }, 'sedan');
    hitCar(state, car);
    hitCar(state, car);
    assert.equal(state.chaos.points, 4 + c.car);
    state.time += c.again;
    hitCar(state, car);
    assert.equal(state.chaos.points, 4 + 2 * c.car);
  });

  test('a police car gives points for its 12 hits, with every weapon, and no more', () => {
    for (const [name, weapon] of Object.entries(config.combat.weapons)) {
      const state = onFoot();
      const car = chased(state, 50, 5.4, Math.PI / 2);
      const before = state.chaos.points;
      for (let i = 0; i < 40; i++) hitPolice(state, car, weapon.police);
      // Its 12 hits, and the bonus for shutting it down.
      assert.equal(state.chaos.points - before, config.police.hits + config.police.bonus, name);
    }
  });

  test('shots at a police car hit it, and count', () => {
    for (const weapon of Object.keys(config.combat.weapons)) {
      const state = onFoot(20, 8);
      state.players[0].weapon = weapon;
      chased(state, 34, 8, Math.PI / 2);
      const points = state.chaos.points;
      run(state, input({ fire: true }), 1.5);
      assert.ok(unitOf(state).hits > 0 && state.chaos.points > points, `${weapon}: ${unitOf(state).hits}`);
    }
  });

  test('the player who drives into a car gets points, not for crashes that others cause', () => {
    // He drives into a parked car.
    const mine = inCar('sports', -100, 5.4);
    mine.cars.push(Object.assign(createCar({ x: -88, z: 5.4, heading: Math.PI / 2 }, 'sedan'), { role: 'parked' }));
    mine.cars[0].vx = 14;
    run(mine, input({ police: 0 }), 1.5);
    assert.equal(mine.chaos.points, c.car);
    // Somebody drives into him while he stands: police from behind, or traffic.
    for (const role of ['police', 'traffic', 'parked']) {
      const other = inCar('sports', -100, 5.4);
      other.cars.push(Object.assign(createCar({ x: -112, z: 5.4, heading: Math.PI / 2 }, 'sedan'), { role: 'parked', vx: 14 }));
      run(other, input({ police: 0 }), 1.5);
      assert.ok(other.cars[0].vx > 0.5 || other.cars[0].x > -99.5, 'was bumped');
      assert.equal(other.chaos.points, 0, role);
    }
    // Two other cars crash.
    const others = onFoot();
    for (const [x, vx] of [[0, 15], [12, -15]]) others.cars.push(Object.assign(createCar({ x, z: 5.4, heading: Math.PI / 2 }, 'sedan'), { role: 'parked', vx }));
    run(others, input({ police: 0 }), 2);
    assert.equal(others.chaos.points, 0);
  });
});

describe('escape', () => {
  test('it starts only after police were near, or after 20 seconds, and takes 10 seconds', () => {
    const state = onFoot();
    addChaos(state, c.stars[0]);
    run(state, input({ police: 0 }), c.wait - 0.5);
    assert.equal(state.chaos.away, 0, 'no police has come yet');
    run(state, input({ police: 0 }), c.escape);
    assert.ok(state.chaos.away > 9, 'the stars blink');
    assert.equal(state.chaos.stars, 1);
    run(state, input({ police: 0 }), 1);
    assert.deepEqual([state.chaos.stars, state.chaos.points, state.chaos.away], [0, 0, 0]);
    assert.ok(state.time - state.chaos.escaped < 1);
  });

  test('police within 60 m keeps the stars, and starts the 10 seconds again', () => {
    const state = onFoot();
    const car = chased(state, 45, 5.4, -Math.PI / 2);
    run(state, input(), 20, stayFree(state));
    assert.equal(state.chaos.stars, 1);
    assert.equal(state.chaos.away, 0);
    Object.assign(car, { x: 130, z: 5.4, vx: 0, vz: 0 });
    unitOf(state).road = false;
    run(state, input(), 2);
    assert.ok(state.chaos.away > 1.5);
    Object.assign(car, { x: 40, z: 5.4, vx: 0, vz: 0 });
    unitOf(state).road = false;
    run(state, input(), 0.1);
    assert.equal(state.chaos.away, 0);
  });

  test('while he is escaping, no police car comes or comes again', () => {
    const state = onFoot();
    chased(state, 45, 5.4, -Math.PI / 2);
    run(state, input(), 1);
    // It is taken away: nothing new comes while the seconds run.
    carOf(state).on = false;
    let came = 0;
    run(state, input(), c.escape - 0.1, () => { if (unitOf(state).on) came++; });
    assert.equal(came, 0);
    run(state, input(), 0.5);
    assert.equal(state.chaos.stars, 0);
  });
});

describe('the police car', () => {
  test('comes out of view and at least 60 m away', () => {
    let seen = 0;
    for (let round = 0; round < 40; round++) {
      const driving = round % 2 === 0;
      const state = driving ? inCar('sports', -200 + round * 9, 5.4) : onFoot(...street(), next() * 7);
      state.police.seed = 500 + round * 13;
      addChaos(state, c.stars[0]);
      let checked = false;
      run(state, input(), 8, () => {
        if (!unitOf(state).on) return true;
        checked = true;
        const car = carOf(state);
        assert.ok(far(state) >= c.near + 3, `${round}: ${far(state)}`);
        assert.ok(hidden(state, world, car.x, car.z), `${round}: in view`);
        assert.equal(world.inBuilding(car.x, car.z, 1), false);
        return false;
      });
      if (checked) seen++;
    }
    assert.ok(seen >= 38, `came in only ${seen} of 40`);
  });

  test('reaches a standing player from many places, and never gets stuck', () => {
    const late = [];
    for (let round = 0; round < 40; round++) {
      const [x, z] = street();
      const state = onFoot(x, z, next() * 7);
      state.police.seed = 900 + round * 7;
      addChaos(state, c.stars[0]);
      let reached = false;
      run(state, input(), 40, () => {
        if (!unitOf(state).on) return true;
        const car = carOf(state);
        assert.equal(car.rescues, 0, 'never moved back to the road in plain view');
        reached = far(state) < 16 && Math.hypot(car.vx, car.vz) < 1;
        return !reached;
      });
      if (!reached) late.push([Math.round(x), Math.round(z), unitOf(state).on && Math.round(far(state))]);
    }
    assert.deepEqual(late, []);
  });

  test('reaches a player beside a diagonal street, where some corners are too sharp to turn', () => {
    for (const [x, z] of [[415, 175], [175, -295], [331, 259]]) {
      const state = onFoot(x, z, 0);
      addChaos(state, c.stars[0]);
      let closest = Infinity;
      for (let i = 0; i < 90 / dt && closest > 6; i++) {
        stepWorld(state, input(), world, dt);
        state.chaos.away = 0;
        if (unitOf(state).on) closest = Math.min(closest, far(state));
      }
      assert.ok(closest <= 6, `${x} ${z}: only ${Math.round(closest)} m`);
    }
  });

  test('stops next to him and does not run him over', () => {
    const state = onFoot(20, 3);
    chased(state, 60, 3, -Math.PI / 2);
    let closest = Infinity;
    run(state, input(), 8, () => { state.chaos.grip = 0; closest = Math.min(closest, far(state)); });
    assert.ok(far(state) < 8, `${far(state)}`);
    assert.ok(closest > typeOf(carOf(state)).length / 2 + config.walker.radius, `${closest}`);
    assert.ok(Math.hypot(carOf(state).vx, carOf(state).vz) < 0.5);
    assert.ok(Math.abs(state.players[0].x - 20) < 0.01 && Math.abs(state.players[0].z - 3) < 0.01);
  });

  test('drives back when it is stuck at a wall, and gets out', () => {
    // Nose first against the walls of some houses, with the player a street away.
    const houses = city.buildings.filter((one) => one.d > 8 && !world.blocked(one.x - one.w / 2 - 2.6, one.z) && !world.blocked(one.x - one.w / 2 - 6, one.z));
    for (let n = 0; n < 8; n++) {
      const b = houses[n * 11];
      const [x, z] = [b.x - b.w / 2 - 2.4, b.z];
      let spot;
      do spot = street(x, z, 70); while (Math.hypot(spot[0] - x, spot[1] - z) > 70 || Math.hypot(spot[0] - x, spot[1] - z) < 35);
      const state = onFoot(...spot);
      const car = chased(state, x, z, Math.PI / 2);
      run(state, input(), 25);
      assert.equal(car.rescues, 0);
      assert.ok(Math.hypot(carOf(state).x - x, carOf(state).z - z) > 8, `${n}: stays at ${b.x}, ${b.z}`);
    }
  });

  test('nobody can get into it', () => {
    const state = onFoot(20, 8);
    const car = chased(state, 21, 10, 0);
    run(state, input({ police: 0 }), 0.2);
    assert.ok(Math.hypot(car.x - 20, car.z - 8) < 4);
    assert.equal(state.players[0].action, null);
    run(state, input({ actions: 1 }), 0.2);
    assert.equal(state.players[0].driving, false);
  });

  test('is never traffic, never parked, and never the player\'s car', () => {
    assert.ok(!TYPES.includes('police') && !Object.hasOwn(config.carTypes, 'police'), 'traffic picks only from these');
    const state = onFoot(20, 8);
    const how = input({ cars: 8, types: 6, people: 0 });
    let police = 0;
    let traffic = 0;
    // Chases and escapes, with the player getting in and out of whatever is near.
    for (let i = 0; i < 60 * 240; i++) {
      if (i % 2400 === 0) addChaos(state, c.stars[0]);
      if (i % 2400 === 1500) state.chaos.points = state.chaos.stars = 0;
      if (i % 90 === 0) how.actions++;
      stepWorld(state, how, world, dt);
      const [player] = state.players;
      assert.notEqual(state.cars[player.car].type, 'police');
      assert.ok(!state.traffic.types.includes('police'));
      for (const car of state.cars) {
        if (!car.on) continue;
        assert.equal(car.type === 'police', car.role === 'police', `${car.type} as ${car.role}`);
        if (car.role === 'police') police++;
        if (car.role === 'traffic') traffic++;
      }
    }
    assert.ok(police > 60 * 60 && traffic > 60 * 200, `${police}, ${traffic}`);
  });

  test('comes only when it may, and leaves after the escape', () => {
    const none = onFoot();
    addChaos(none, 200);
    run(none, createInput(), 10);
    assert.equal(unitOf(none).on, false, 'its model is not loaded yet');
    const state = onFoot();
    run(state, input(), 10);
    assert.equal(unitOf(state).on, false, 'no stars, no police');
    chased(state, 45, 5.4, Math.PI / 2);
    state.chaos.stars = 0;
    state.chaos.points = 0;
    const car = carOf(state);
    run(state, input(), 60);
    assert.ok(!car.on && !unitOf(state).on, 'gone');
  });

  test('a faster player gets faster police, and on foot it is slower than in a fast car', () => {
    const top = (state, stars) => {
      addChaos(state, c.stars[stars - 1]);
      chased(state, -230, -5.4 - 0, Math.PI / 2);
      return state;
    };
    const speeds = {};
    for (const type of ['truck', 'sports']) {
      const state = inCar(type, 200, -5.4);
      top(state, 1);
      let fastest = 0;
      run(state, input(), 6, () => { fastest = Math.max(fastest, Math.hypot(carOf(state).vx, carOf(state).vz)); });
      speeds[type] = fastest;
      assert.ok(fastest <= config.police.share[0] * typeOf(state.cars[0]).topSpeed + 1.5, `${type}: ${fastest}`);
    }
    assert.ok(speeds.sports > speeds.truck + 4, JSON.stringify(speeds));
  });
});

// A simple robot that drives away: it follows the roads and at every crossing takes the way that leads
// farthest from the police.
function robot(state) {
  const { edges } = world.roads;
  const car = state.cars[0];
  let edge = edges.findIndex((e) => e.dx > 0.9 && Math.abs(e.z - car.z) < 8 && car.x >= e.x && car.x < e.x + e.length);
  let way = null;
  const how = input();
  const pick = (e) => {
    const police = unitOf(state).on ? carOf(state) : { x: car.x - Math.sin(car.heading) * 10, z: car.z - Math.cos(car.heading) * 10 };
    const score = (w) => { const n = edges[w.edge]; return Math.hypot(n.x + n.dx * n.length - police.x, n.z + n.dz * n.length - police.z) + (w.straight ? 60 : 0); };
    return e.next.reduce((best, w) => (score(w) > score(best) ? w : best));
  };
  return () => {
    let e = edges[edge];
    way ??= pick(e);
    let s = (car.x - e.x) * e.dx + (car.z - e.z) * e.dz;
    if (s > way.at + 1) {
      edge = way.edge;
      e = edges[edge];
      way = pick(e);
      s = (car.x - e.x) * e.dx + (car.z - e.z) * e.dz;
    }
    const type = typeOf(car);
    const speed = car.vx * Math.sin(car.heading) + car.vz * Math.cos(car.heading);
    let at = s + 5 + speed * 0.4;
    let on = e;
    let lane = e.lane;
    if (at > way.at) {
      at = way.begin + at - way.at;
      on = edges[way.edge];
      lane = on.lane;
    }
    const tx = on.x + on.dx * at - on.dz * lane - car.x;
    const tz = on.z + on.dz * at + on.dx * lane - car.z;
    const d = Math.hypot(tx, tz) || 1;
    const side = (tx * Math.cos(car.heading) - tz * Math.sin(car.heading)) / d;
    const fast = Math.min(1, Math.abs(speed) / type.topSpeed);
    const most = type.steerSlow + (type.steerFast - type.steerSlow) * Math.sqrt(fast);
    how.steer = Math.max(-1, Math.min(1, Math.atan((-2 * side * type.wheelbase) / Math.max(3, d)) / most));
    let pace = type.topSpeed;
    if (!way.straight) pace = Math.sqrt(10 ** 2 + 2 * 9 * Math.max(0, way.at - 9 - s));
    how.gas = speed < pace;
    how.brake = speed > pace + 2;
    return how;
  };
}

describe('1 star', () => {
  test('is easy to escape in every car type, also with the police right behind', () => {
    const failed = [];
    for (const type of TYPES) {
      for (const behind of [9, 25]) {
        const state = inCar(type, -200, 5.4);
        chased(state, -200 - behind, 5.4, Math.PI / 2);
        const drive = robot(state);
        const from = state.time;
        for (let i = 0; i < 60 / dt && state.chaos.stars > 0; i++) stepWorld(state, drive(), world, dt);
        if (state.chaos.stars) failed.push(`${type} ${behind}: ${Math.round(far(state))} m after ${Math.round(state.time - from)} s`);
      }
    }
    assert.deepEqual(failed, []);
  });
});

describe('caught', () => {
  const rule = config.police.caught;
  const speed = (thing) => Math.hypot(thing.vx, thing.vz);
  const atGarage = (thing) => Math.hypot(thing.x - world.garage.x, thing.z - world.garage.z);
  // The road place that is farthest from the garage.
  const corner = () => world.roads.edges.reduce((best, e) => (atGarage(e) > atGarage(best) ? e : best));
  // Steps until he is caught, at most for these seconds. Returns how long it took.
  const untilCaught = (state, how, seconds = 8) => {
    const from = state.time;
    for (let i = 0; i < seconds / dt && !state.chaos.held; i++) stepWorld(state, how, world, dt);
    assert.ok(state.chaos.held, 'not caught');
    return state.time - from;
  };

  test('after 3 seconds next to him: no stars, no police, 10% of the coins, and in his car at the garage', () => {
    const state = onFoot(20, 3);
    state.coins = 100;
    chased(state, 25, 3, -Math.PI / 2);
    assert.deepEqual(state.marks, [unitOf(state)], 'a dot on the maps');
    assert.equal(state.marks[0].kind, 'police');
    const took = untilCaught(state, input());
    assert.ok(took >= rule.time - 0.1 && took < rule.time + 1, `${took}`);
    assert.equal(state.coins, 90);
    assert.deepEqual([state.chaos.stars, state.chaos.points], [0, 0]);
    // The controls do nothing until he is there.
    run(state, input({ gas: true, moveY: 1 }), rule.hold - 0.05);
    assert.equal(state.players[0].driving, false);
    assert.ok(Math.abs(state.players[0].x - 20) < 0.05);
    run(state, input(), 0.1);
    const [player] = state.players;
    const car = state.cars[player.car];
    assert.equal(player.driving, true);
    assert.equal(car.role, 'player');
    assert.ok(atGarage(car) < 0.5);
    assert.ok(!unitOf(state).on && !state.cars.some((other) => other.on && other.role === 'police'));
    assert.deepEqual(state.marks, []);
    assert.equal(state.chaos.homes, 1);
  });

  test('from the farthest corner, in every car type and on foot, he moves again within 2 seconds', () => {
    const far = corner();
    assert.ok(atGarage(far) > 500, `${atGarage(far)}`);
    const heading = Math.atan2(far.dx, far.dz);
    const [x, z] = [far.x - far.dz * far.inner, far.z + far.dx * far.inner];
    for (const type of [...TYPES, null]) {
      const state = type ? inCar(type, x, z) : onFoot(x, z, heading);
      const y = world.groundHeight(x, z);
      if (type) for (const thing of [state.cars[0], state.cars[0].prev]) Object.assign(thing, { y, heading });
      chased(state, x + far.dx * 7, z + far.dz * 7, heading + Math.PI);
      untilCaught(state, input(), 10);
      run(state, input({ gas: true }), 2);
      const car = state.cars[state.players[0].car];
      assert.equal(state.players[0].driving, true, `${type}`);
      assert.equal(car.type, type ?? state.cars[0].type);
      assert.ok(speed(car) > 4 && atGarage(car) > 2 && atGarage(car) < 30, `${type}: ${speed(car)} m/s, ${atGarage(car)} m`);
    }
  });

  test('not while he drives away, walks away or runs away', () => {
    for (const type of TYPES) {
      const state = inCar(type, -200, 5.4);
      chased(state, -207, 5.4, Math.PI / 2);
      run(state, input(), rule.time - 0.5);
      // He starts late, with the ring almost full only if the police stood at him.
      run(state, input({ gas: true }), 6, () => { assert.ok(!state.chaos.held, type); });
    }
    for (const moveY of [0.65, 1]) {
      const state = onFoot(-100, 9, Math.PI / 2);
      chased(state, -106, 6, Math.PI / 2);
      run(state, input({ moveY }), 15, () => { assert.ok(!state.chaos.held, `${moveY}`); });
    }
  });

  test('the ring fills while they have him and empties when he drives off', () => {
    const state = inCar('sports', -200, 5.4);
    chased(state, -207, 5.4, Math.PI / 2);
    run(state, input(), 2);
    assert.ok(state.chaos.grip > 1.5 && state.chaos.grip < rule.time, `${state.chaos.grip}`);
    run(state, input({ gas: true }), 2);
    assert.equal(state.chaos.grip, 0);
  });

  test('not from farther than 3 m, and not without stars', () => {
    const state = onFoot(20, 3);
    chased(state, 45, 5.4, -Math.PI / 2);
    // The police car is held 4 m from him.
    run(state, input(), 6, () => { Object.assign(carOf(state), { x: 20 + 2.28 + 0.3 + 4, z: 3, vx: 0, vz: 0 }); });
    assert.equal(state.chaos.homes, 0);
    assert.equal(state.chaos.grip, 0);
    state.chaos.stars = 0;
    state.chaos.points = 0;
    run(state, input(), 6, () => { Object.assign(carOf(state), { x: 23.5, z: 3, vx: 0, vz: 0 }); return unitOf(state).on; });
    assert.equal(state.chaos.homes, 0);
  });

  test('not twice in a row at the garage, and nothing stands in his way there', () => {
    const state = onFoot(20, 3);
    chased(state, 25, 3, -Math.PI / 2);
    const { x, z } = world.garage;
    untilCaught(state, input());
    state.cars.push(createCar({ x: x + 2, z: z + 1, heading: 0 }, 'sedan', 0));
    state.people.push({ ...createWalker(x - 1, 0, z, 0), on: true, look: 'a', way: 0, pace: 0, beside: 0, flee: 0, fleeX: 0, fleeZ: 0, still: 0, tries: 0, turn: 0, turnFor: 0 });
    run(state, input(), rule.hold + 0.05);
    assert.ok(!state.cars.at(-1).on && !state.people.at(-1).on);
    run(state, input({ cars: 8, types: 6 }), 40, () => { assert.ok(!state.chaos.held && !unitOf(state).on); });
    assert.equal(state.chaos.homes, 1);
  });
});

describe('the lamps of the police cars', () => {
  test('flash at most 3 times a second, all together, red and blue in turn', () => {
    const state = createState(city);
    state.chaos.stars = 5;
    const starts = [];
    let red = 0;
    let blue = 0;
    let before = 0;
    for (let ms = 0; ms < 20000; ms++) {
      state.time = 100 + ms / 1000;
      const { x, y } = flashLamps(state);
      assert.ok(!(x > 0 && y > 0), 'never both');
      const now = x > 0 ? 1 : y > 0 ? 2 : 0;
      // A flash begins when a lamp goes on, or changes its color.
      if (now && now !== before) { starts.push(ms); if (now === 1) red++; else blue++; }
      before = now;
    }
    for (let i = 3; i < starts.length; i++) assert.ok(starts[i] - starts[i - 3] >= 1000, `4 flashes in ${starts[i] - starts[i - 3]} ms`);
    assert.ok(red > 15 && Math.abs(red - blue) <= 1, `${red} red, ${blue} blue`);
    state.chaos.stars = 0;
    assert.deepEqual(flashLamps(state), { x: 0, y: 0 });
  });

  test('every police car is drawn with the same light', () => {
    const shader = () => ({ uniforms: {}, vertexShader: '', fragmentShader: '' });
    const [a, b] = [shader(), shader()];
    addLamps(a);
    addLamps(b);
    assert.equal(a.uniforms.lamps, b.uniforms.lamps);
  });
});

describe('people are still never a target, with police in the game', () => {
  const person = (x, z) => ({ ...createWalker(x, 0, z, 0), on: true, look: 'a', way: 0, pace: 0, beside: 0, flee: 0, fleeX: 0, fleeZ: 0, still: 0, tries: 0, turn: 0, turnFor: 0 });

  test('the list of enemies holds only police and drones', () => {
    const state = onFoot(20, 0);
    chased(state, 40, 0, Math.PI / 2);
    for (let i = 0; i < 12; i++) state.people.push(person(22 + i, 0));
    for (const e of enemies(state)) assert.ok(!state.people.includes(e) && !state.players.includes(e) && !state.cars.includes(e));
    assert.equal(enemies(state)[findTarget(state, state.players[0], world)], unitOf(state), 'past all the people');
    unitOf(state).on = false;
    assert.equal(findTarget(state, state.players[0], world), -1);
  });

  test('wild shooting with police around: no shot ever follows a person, and nobody is hurt', () => {
    const state = onFoot(20, 0);
    addChaos(state, 200);
    const how = input({ people: 12, cars: 3, types: 3 });
    let shots = 0;
    let police = 0;
    for (let i = 0; i < 60 * 90; i++) {
      if (i % 40 === 0) Object.assign(how, { fire: next() < 0.8, moveX: next() * 2 - 1, moveY: next() * 2 - 1, turned: how.turned + (next() - 0.5) * 500, swaps: how.swaps + (next() < 0.2 ? 1 : 0) });
      stepWorld(state, how, world, dt);
      if (!state.chaos.stars) addChaos(state, 200);
      if (unitOf(state).on) police++;
      for (const s of state.combat.shots) {
        if (!s.on) continue;
        shots++;
        if (s.target >= 0) assert.ok(['police', undefined].includes(enemies(state)[s.target].kind) && !state.people.includes(enemies(state)[s.target]));
      }
      for (const p of state.people) {
        assert.ok(!('hits' in p) && !('down' in p));
        assert.ok(p.y > -1.5 && p.y < 3 && Math.hypot(p.vx, p.vz) < 6.5, 'nobody is thrown away');
      }
    }
    assert.ok(shots > 500 && police > 60 * 30, `${shots}, ${police}`);
  });
});
