// Two to five stars: more police cars, police drones, and shutting them down.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { TYPES } from '../../src/data/cars.js';
import { city } from '../../src/data/city.js';
import { addChaos, hitPolice } from '../../src/sim/chaos.js';
import { enemies } from '../../src/sim/combat.js';
import { hidden } from '../../src/sim/sight.js';
import { typeOf } from '../../src/sim/types.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createInput, createState, createWalker } from '../../src/state.js';

const dt = config.step;
const world = createWorld(city);
const { edges } = world.roads;
const c = config.police;
const stars = (n) => config.chaos.stars[n - 1];
const ALL = { police: 4, policeDrones: 3, cars: 3, types: 3, most: 7 };
const input = (more = {}) => ({ ...createInput(), ...ALL, ...more });
let seed = 5;
const next = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

function onFoot(x = 20, z = 8, view = Math.PI / 2) {
  const state = createState(city);
  Object.assign(state.cars[0], { x: 900, z: 900 });
  const y = world.groundHeight(x, z);
  Object.assign(state.players[0], { driving: false, x, y, z, view, heading: view });
  Object.assign(state.players[0].prev, { x, y, z, heading: view, view });
  return state;
}
const units = (state) => state.police.units.filter((u) => u.on);
const drones = (state) => state.police.drones.filter((d) => d.on && d.down === 0 && !d.leaving);
const carsOf = (state) => units(state).map((u) => state.cars[u.slot]);
const moving = (state) => state.cars.filter((car) => car.on && ['traffic', 'police', 'wreck'].includes(car.role)).length;
// Runs with nobody caught and the escape never started.
function run(state, how, seconds, each) {
  for (let i = 0; i < seconds / dt; i++) {
    state.chaos.grip = 0;
    stepWorld(state, how, world, dt);
    if (each?.(i) === false) return;
  }
}
const stay = (state) => () => { state.chaos.away = 0; };
// A player who stands on the sidewalk with these stars until the police are all there.
function surrounded(n = 5, x = 20, z = 8) {
  const state = onFoot(x, z);
  addChaos(state, stars(n));
  run(state, input(), 40, stay(state));
  return state;
}
const person = (x, z) => ({ ...createWalker(x, 0, z, 0), on: true, look: 'a', way: 0, pace: 0, beside: 0, flee: 0, fleeX: 0, fleeZ: 0, still: 0, tries: 0, turn: 0, turnFor: 0 });

describe('police by stars', () => {
  test('1, 2, 2, 3 and 4 cars, and 0, 0, 1, 2 and 3 drones', () => {
    for (let n = 1; n <= 5; n++) {
      const state = surrounded(n);
      assert.equal(units(state).length, c.cars[n - 1], `cars at ${n}`);
      assert.equal(drones(state).length, c.drones[n - 1], `drones at ${n}`);
      assert.equal(state.marks.length, c.cars[n - 1] + c.drones[n - 1], `dots at ${n}`);
    }
  });

  test('police and traffic together are never more than the limit, and the first police car always comes', () => {
    for (const [most, traffic] of [[7, 3], [3, 3], [1, 3]]) {
      const state = onFoot();
      // Traffic first, then the police.
      run(state, input({ most, cars: traffic }), 30);
      addChaos(state, stars(5));
      const before = moving(state);
      run(state, input({ most, cars: traffic }), 40, (i) => {
        state.chaos.away = 0;
        assert.ok(moving(state) <= Math.max(most, before + 1), `${moving(state)} of ${most} at ${i}`);
      });
      assert.ok(units(state).length >= 1, `${most}`);
    }
  });

  test('cars and drones come out of view and at least 60 m away, and none while he is escaping', () => {
    const state = onFoot();
    addChaos(state, stars(5));
    const was = new Set();
    let came = 0;
    run(state, input(), 60, () => {
      state.chaos.away = 0;
      for (const u of [...state.police.units, ...state.police.drones]) {
        if (!u.on) { was.delete(u); continue; }
        if (was.has(u)) continue;
        was.add(u);
        came++;
        const at = u.kind === 'police' ? state.cars[u.slot] : u;
        assert.ok(Math.hypot(at.x - 20, at.z - 8) >= c.appear[0] - 2, `${u.kind} at ${Math.hypot(at.x - 20, at.z - 8)} m`);
        assert.ok(hidden(state, world, at.x, at.z, 1), `${u.kind} in view`);
      }
    });
    assert.ok(came >= 7, `${came}`);
    for (const u of state.police.units) u.on = false;
    for (const d of state.police.drones) d.on = false;
    for (const car of state.cars) if (car.role === 'police') car.on = false;
    state.chaos.away = 1;
    run(state, input(), 5, () => { state.chaos.away = 1; });
    assert.equal(units(state).length + drones(state).length, 0);
  });

  test('around a standing player they take different sides, stand still and do not push each other', () => {
    const state = surrounded(5);
    const before = carsOf(state).map((car) => [car.x, car.z]);
    run(state, input(), 10, stay(state));
    const cars = carsOf(state);
    assert.ok(cars.filter((car) => Math.hypot(car.x - 20, car.z - 8) < 25).length >= 3);
    cars.forEach((car, i) => assert.ok(Math.hypot(car.x - before[i][0], car.z - before[i][1]) < 3, `car ${i} still moves`));
    for (const a of cars) for (const b of cars) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1.9, 'in one another');
  });

  test('the police use the same car and drone objects again and again', () => {
    // No traffic: it has its own way to make cars.
    const state = onFoot();
    const still = input({ cars: 0, types: 0 });
    addChaos(state, stars(5));
    run(state, still, 40, stay(state));
    const cars = [...state.cars];
    const lists = [state.police.units, state.police.drones, ...state.police.units, ...state.police.drones];
    for (let n = 0; n < 6; n++) {
      // Far away, so they all have to come again.
      const x = n % 2 ? 20 : 260;
      Object.assign(state.players[0], { x, z: 8 });
      run(state, still, 30, stay(state));
    }
    assert.ok(state.cars.length <= cars.length + 2, `${cars.length} to ${state.cars.length}`);
    cars.forEach((car, i) => assert.equal(state.cars[i], car));
    [state.police.units, state.police.drones, ...state.police.units, ...state.police.drones].forEach((item, i) => assert.equal(item, lists[i]));
  });

  test('caught with 4 cars and 3 drones: all of them are gone after the jump to the garage', () => {
    const state = surrounded(5);
    assert.equal(units(state).length + drones(state).length, 7);
    for (let i = 0; i < 60 * 20 && !state.chaos.homes; i++) stepWorld(state, input(), world, dt);
    assert.equal(state.chaos.homes, 1);
    assert.equal(state.players[0].driving, true);
    assert.equal(state.police.units.filter((u) => u.on).length, 0);
    assert.equal(state.police.drones.filter((d) => d.on).length, 0);
    assert.ok(!state.cars.some((car) => car.on && (car.role === 'police' || car.role === 'wreck')));
    stepWorld(state, input(), world, dt);
    assert.deepEqual(state.marks, []);
  });
});

describe('police drones', () => {
  test('fly about 5 m up, never through a house, and slower than the car', () => {
    for (const [x, z] of [[20, 8], [-120, -395], [-570, -240], [300, -180]]) {
      const state = onFoot(x, z);
      addChaos(state, stars(5));
      let most = 0;
      run(state, input(), 60, () => {
        state.chaos.away = 0;
        for (const d of drones(state)) {
          assert.ok(!world.inBuilding(d.x, d.z, 0.3), `in a house at ${d.x.toFixed(0)}, ${d.z.toFixed(0)}`);
          const height = d.y - world.groundHeight(d.x, d.z);
          assert.ok(height > 3 && height < 8, `${height}`);
          assert.ok(Math.hypot(d.vx, d.vz) <= config.drones.foot + 0.01);
          most++;
        }
      });
      assert.ok(most > 60, `${x}, ${z}: ${most}`);
    }
  });

  test('keep up at 70% of the player\'s car, not faster', () => {
    const state = createState(city);
    addChaos(state, stars(5));
    const how = input({ gas: true });
    let fastest = 0;
    run(state, how, 20, () => { for (const d of drones(state)) fastest = Math.max(fastest, Math.hypot(d.vx, d.vz)); });
    const top = typeOf(state.cars[0]).topSpeed * config.drones.share;
    assert.ok(fastest > 8 && fastest <= top + 0.01, `${fastest} of ${top}`);
  });

  test('one within 60 m stops the escape timer, one that is shot down does not', () => {
    const state = surrounded(3);
    for (const u of state.police.units) u.on = false;
    for (const car of state.cars) if (car.role === 'police') car.on = false;
    const [d] = drones(state);
    Object.assign(d, { x: 50, z: 8 });
    state.chaos.armed = true;
    stepWorld(state, input({ police: 0 }), world, dt);
    assert.equal(state.chaos.away, 0);
    for (const other of state.police.drones) other.down = 1;
    stepWorld(state, input({ police: 0 }), world, dt);
    assert.ok(state.chaos.away > 0);
  });

  test('leave after the escape', () => {
    const state = surrounded(5);
    state.chaos.points = state.chaos.stars = 0;
    run(state, input(), 20);
    assert.equal(state.police.drones.filter((d) => d.on).length, 0);
  });
});

describe('the practice drone', () => {
  test('flies away when the police come, is no target then, and comes back later', () => {
    const state = onFoot(-60, 8);
    const how = input({ drones: 1, police: 0, policeDrones: 0 });
    run(state, how, 20);
    const [practice] = state.drones;
    assert.ok(practice.on);
    addChaos(state, stars(1));
    stepWorld(state, how, world, dt);
    assert.ok(practice.leaving);
    state.players[0].weapon = 'paint';
    run(state, { ...how, fire: true }, 1, () => assert.equal(practice.hits, 0));
    run(state, how, 15);
    assert.ok(!practice.on);
    state.chaos.points = state.chaos.stars = 0;
    run(state, how, 10);
    assert.ok(state.drones[0].on && !state.drones[0].leaving);
  });
});

describe('shutting down', () => {
  // A police car beside the player, and the chase at this many stars.
  function near(n = 5) {
    const state = surrounded(n);
    const car = carsOf(state).sort((a, b) => Math.hypot(a.x - 20, a.z - 8) - Math.hypot(b.x - 20, b.z - 8))[0];
    const unit = state.police.units.find((u) => u.on && state.cars[u.slot] === car);
    return { state, car, unit };
  }

  test('a police car after 12 hits: 3 points more, it stands, catches nobody and cannot be entered', () => {
    const { state, car, unit } = near();
    const points = state.chaos.points;
    for (let i = 0; i < c.hits; i++) hitPolice(state, car, 1);
    assert.equal(car.role, 'wreck');
    assert.equal(unit.on, false);
    assert.equal(state.chaos.points - points, c.hits + c.bonus);
    assert.ok(!enemies(state).some((e) => e === unit && e.on));
    hitPolice(state, car, 5);
    assert.equal(state.chaos.points - points, c.hits + c.bonus);
    for (const u of state.police.units) u.on = false;
    for (const other of state.cars) if (other.role === 'police') other.on = false;
    Object.assign(state.players[0], { x: car.x + 2, z: car.z, driving: false });
    const at = [car.x, car.z];
    run(state, input({ police: 0, actions: 0 }), 0.3);
    run(state, input({ police: 0, actions: 1 }), 0.3);
    assert.equal(state.players[0].driving, false);
    assert.ok(Math.hypot(car.x - at[0], car.z - at[1]) < 1.5);
    state.chaos.grip = 0;
    for (let i = 0; i < 60 * 5; i++) stepWorld(state, input({ police: 0 }), world, dt);
    assert.equal(state.chaos.homes, 0);
  });

  test('another one comes only after 20 seconds, and the shut down car goes when nobody looks', () => {
    const { state, car } = near(1);
    hitPolice(state, car, c.hits);
    run(state, input(), c.replace - 1, stay(state));
    assert.equal(units(state).length, 0);
    assert.ok(!car.on || car.role !== 'wreck' || !hidden(state, world, car.x, car.z), 'it does not stay for ever');
    run(state, input(), 6, stay(state));
    // The bonus brought the second star, so now there are two.
    assert.equal(state.chaos.stars, 2);
    assert.equal(units(state).length, c.cars[1]);
  });

  test('by paint it is covered in paint, by a gun it smokes', () => {
    for (const [weapon, how] of [['paint', 'paint'], ['zapper', 'gun'], ['thumper', 'gun']]) {
      const { state, car } = near(1);
      // Far enough to aim at, with nothing in the way.
      Object.assign(car, { x: 34, z: 8, vx: 0, vz: 0 });
      Object.assign(car.prev, { x: 34, z: 8 });
      state.players[0].weapon = weapon;
      const paint = () => state.combat.splats.filter((s) => s.on === 'car' && s.owner === car).length;
      for (let i = 0; i < 60 * 12 && car.role === 'police'; i++) {
        state.chaos.grip = 0;
        stepWorld(state, input({ fire: true }), world, dt);
      }
      assert.equal(car.role, 'wreck', weapon);
      assert.equal(car.broken, how, weapon);
      assert.equal(paint() >= config.combat.shut.length, how === 'paint', `${weapon}: ${paint()}`);
    }
  });

  test('a police drone after 4 hits, with a point for each, and another one comes 20 seconds later', () => {
    const state = surrounded(3);
    const [d] = drones(state);
    Object.assign(state.players[0], { x: 20, z: 8 });
    Object.assign(d, { x: 32, z: 8, y: d.y, vx: 0, vz: 0 });
    state.players[0].weapon = 'paint';
    for (const u of state.police.units) u.on = false;
    for (const car of state.cars) if (car.role === 'police') car.on = false;
    const points = state.chaos.points;
    for (let i = 0; i < 60 * 8 && d.down === 0; i++) stepWorld(state, input({ fire: true, police: 0 }), world, dt);
    assert.ok(d.down > 0);
    assert.equal(state.chaos.points - points, config.drones.hits);
    run(state, input({ police: 0 }), 15, stay(state));
    assert.equal(drones(state).length, 0);
    run(state, input({ police: 0 }), 15, stay(state));
    assert.equal(drones(state).length, 1);
  });
});

describe('people with all the police and drones around', () => {
  test('wild shooting at 5 stars: shots only follow police and drones, and nobody is hurt', () => {
    const state = surrounded(5);
    for (let i = 0; i < 12; i++) state.people.push(person(24 + i, 9));
    const how = input({ people: 12 });
    let shots = 0;
    for (let i = 0; i < 60 * 90; i++) {
      if (i % 40 === 0) Object.assign(how, { fire: next() < 0.8, moveX: next() * 2 - 1, moveY: next() * 2 - 1, turned: how.turned + (next() - 0.5) * 500, swaps: how.swaps + (next() < 0.2 ? 1 : 0) });
      state.chaos.grip = 0;
      stepWorld(state, how, world, dt);
      if (state.chaos.stars < 5) addChaos(state, stars(5));
      for (const s of state.combat.shots) {
        if (!s.on) continue;
        shots++;
        if (s.target < 0) continue;
        const target = enemies(state)[s.target];
        assert.ok(['police', 'drone'].includes(target.kind) && !state.people.includes(target));
      }
      for (const p of state.people) assert.ok(!('hits' in p) && !('down' in p) && Math.hypot(p.vx, p.vz) < 6.5);
    }
    assert.ok(shots > 500, `${shots}`);
  });
});

// A robot driver. He takes at a crossing the way that leads farthest from the police and drones.
// STRONG does everything at once and never slips. WEAK drives more like a child: he reacts late (lag), often just
// goes straight on (clever), drives past a turn (miss), brakes too late (late), steers with a shaky thumb
// (wobble), lets go of the gas (coast) and backs off a wall slowly (notice).
const STRONG = { lag: 0, clever: 1, miss: 0, late: 0, wobble: 0, coast: 0, notice: 0.8 };
const WEAK = { lag: 0.3, clever: 0.5, miss: 0.2, late: 0.35, wobble: 0.2, coast: 0.25, notice: 1.6 };

function robot(state, start, who, rnd) {
  const car = state.cars[0];
  let edge = start;
  let way = null;
  let slow = 0;
  let back = 0;
  let late = false;
  let wobble = 0;
  let until = 0;
  let off = 0;
  let time = 0;
  const how = input();
  const queue = [];
  const best = (e) => {
    const hunters = [...units(state), ...drones(state)];
    if (!hunters.length) hunters.push({ x: car.x - Math.sin(car.heading) * 10, z: car.z - Math.cos(car.heading) * 10 });
    const score = (w) => {
      const n = edges[w.edge];
      let o = n;
      for (let i = 0, far = n.length; i < 6 && far < 100 && o.next.length; i++, far += o.length) o = edges[(o.next.find((q) => q.straight) ?? o.next[0]).edge];
      const [x, z] = [o.x + o.dx * o.length, o.z + o.dz * o.length];
      let least = Infinity;
      for (const h of hunters) least = Math.min(least, Math.hypot(x - h.x, z - h.z) * 0.5 + Math.hypot(n.x + n.dx * Math.min(n.length, 40) - h.x, n.z + n.dz * Math.min(n.length, 40) - h.z));
      return least + (w.straight ? 45 : 0);
    };
    return e.next.reduce((a, b) => (score(b) > score(a) ? b : a));
  };
  // Chosen once for every road, so where he looks and where he drives agree.
  const plans = new Map();
  const choose = (i) => {
    if (!plans.has(i)) {
      const { next: ways } = edges[i];
      const straight = ways.find((q) => q.straight);
      plans.set(i, rnd() < who.clever ? best(edges[i]) : straight && rnd() < 0.7 ? straight : ways[Math.floor(rnd() * ways.length)]);
    }
    return plans.get(i);
  };
  return () => {
    time += dt;
    let e = edges[edge];
    way ??= choose(edge);
    let s = (car.x - e.x) * e.dx + (car.z - e.z) * e.dz;
    if (who.miss && !way.straight && !way.seen && s > way.at - 12) {
      const straight = e.next.find((q) => q.straight);
      way = { ...(straight && rnd() < who.miss ? straight : way), seen: true };
      plans.set(edge, way);
    }
    if (s > way.at + 1) {
      plans.delete(edge);
      edge = way.edge;
      e = edges[edge];
      way = choose(edge);
      late = rnd() < who.late;
      s = (car.x - e.x) * e.dx + (car.z - e.z) * e.dz;
    }
    const type = typeOf(car);
    const speed = car.vx * Math.sin(car.heading) + car.vz * Math.cos(car.heading);
    let ahead = s + 5 + Math.max(0, speed) * 0.4;
    let [on, lane, w] = [e, e.lane, way];
    for (let i = 0; i < 6 && ahead > w.at; i++) { const k = w.edge; ahead = w.begin + ahead - w.at; on = edges[k]; lane = on.lane; w = choose(k); }
    const tx = on.x + on.dx * ahead - on.dz * lane - car.x;
    const tz = on.z + on.dz * ahead + on.dx * lane - car.z;
    const far = Math.hypot(tx, tz) || 1;
    const side = (tx * Math.cos(car.heading) - tz * Math.sin(car.heading)) / far;
    const most = type.steerSlow + (type.steerFast - type.steerSlow) * Math.sqrt(Math.min(1, Math.abs(speed) / type.corner));
    if (time >= until) {
      until = time + 0.3 + rnd() * 0.5;
      wobble = (rnd() - 0.5) * 2 * who.wobble;
      if (who.coast && rnd() < who.coast * 0.55) off = 0.4 + rnd();
    }
    off = Math.max(0, off - dt);
    const n = edges[way.edge];
    const sharp = Math.abs(e.dx * n.dz - e.dz * n.dx) > 0.35;
    const pace = sharp ? Math.sqrt(81 + 24 * Math.max(0, way.at - 7 - s + (late ? 14 : 0))) : type.topSpeed;
    const want = {
      steer: Math.max(-1, Math.min(1, Math.atan((-2 * side * type.wheelbase) / Math.max(3, far)) / most + wobble)),
      gas: speed < pace && off === 0,
      brake: speed > pace + 1,
    };
    slow = Math.abs(speed) < 1.5 ? slow + dt : 0;
    if (slow > who.notice) { back = 1.1; slow = 0; }
    if (back > 0) { back -= dt; want.gas = false; want.brake = true; want.steer = -want.steer; }
    queue.push(want);
    return Object.assign(how, queue.length > who.lag / dt ? queue.shift() : { steer: 0, gas: true, brake: false });
  };
}

// A chase that is under way: he stands until two cars are there, then drives off. The starts and every random
// number are fixed, so the result is the same every time. car: his car, when it is not one of every type in turn.
function escapes(n, tries, who, car) {
  const long = [];
  for (let i = 0; i < edges.length; i++) if (edges[i].length > 30) long.push(i);
  let away = 0;
  for (let k = 0; k < tries; k++) {
    const start = long[Math.floor(((k * 0.618034) % 1) * long.length)];
    const e = edges[start];
    const s = Math.min(e.length / 2, 15);
    const [x, z] = [e.x + e.dx * s - e.dz * e.lane, e.z + e.dz * s + e.dx * e.lane];
    const heading = Math.atan2(e.dx, e.dz);
    const state = createState(city);
    state.police.seed = 100 + k * 31;
    Object.assign(state.cars[0], { type: car ? 'sports' : TYPES[k % TYPES.length], x, z, heading, y: world.groundHeight(x, z) });
    Object.assign(state.tuning.on, car);
    Object.assign(state.cars[0].prev, { x, z, heading, y: state.cars[0].y });
    addChaos(state, stars(n));
    run(state, input({ stop: true }), 30, () => carsOf(state).filter((car) => Math.hypot(car.x - state.cars[0].x, car.z - state.cars[0].z) < 30).length < Math.min(c.cars[n - 1], 2));
    let own = 1000 + k * 7919;
    const rnd = () => { own = (own * 16807) % 2147483647; return own / 2147483647; };
    for (let i = 0; i < 5; i++) rnd();
    const drive = robot(state, start, who, rnd);
    for (let t = 0; t < 90 / dt; t++) {
      stepWorld(state, drive(), world, dt);
      if (state.chaos.held || state.chaos.homes) break;
      if (!state.chaos.stars) { away++; break; }
    }
  }
  return away / tries;
}

describe('escaping', () => {
  test('a driver like a child: 1 star is easy to shake off, every star makes it harder, 5 stars is possible', () => {
    const [one, three, five] = [escapes(1, 20, WEAK), escapes(3, 30, WEAK), escapes(5, 40, WEAK)];
    console.log(`# weak driver, got away within 90 s: 1 star ${one}, 3 stars ${three}, 5 stars ${five}`);
    assert.ok(one >= 0.85, `1 star: ${one}`);
    assert.ok(one > three && three > five, `${one} ${three} ${five}`);
    assert.ok(five >= 0.1 && five <= 0.45, `5 stars: ${five}`);
  });

  test('with the best engine and tires it is a little easier, and 5 stars stays hard', () => {
    const stock = {};
    const top = { engine: 3, tires: 3 };
    const [one, five, was] = [escapes(1, 20, WEAK, top), escapes(5, 40, WEAK, top), escapes(5, 40, WEAK, stock)];
    console.log(`# weak driver in the sports car: 1 star ${one}, 5 stars ${five} with the best, ${was} as it comes`);
    assert.ok(one >= 0.85, `1 star: ${one}`);
    assert.ok(five > was && five <= 0.55, `5 stars: ${five}, ${was}`);
  });

  test('a driver who makes no mistakes gets away from 1 star, and most times from 5', () => {
    const [one, five] = [escapes(1, 20, STRONG), escapes(5, 20, STRONG)];
    console.log(`# strong driver, got away within 90 s: 1 star ${one}, 5 stars ${five}`);
    assert.ok(one >= 0.9, `1 star: ${one}`);
    assert.ok(five >= 0.6, `5 stars: ${five}`);
  });
});
