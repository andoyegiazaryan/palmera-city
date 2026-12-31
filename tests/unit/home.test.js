// A home: buying it at the door, going in and out, its rooms, the bed, the wardrobe, his car beside it, the police
// and the saved game.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { city } from '../../src/data/city.js';
import { HOMES } from '../../src/data/homes.js';
import { DELIVERIES } from '../../src/data/missions.js';
import { ROOMS } from '../../src/data/rooms.js';
import { createProgressStore } from '../../src/progressStore.js';
import { freeBehind, HEAD, placeRoomCamera } from '../../src/render/roomCamera.js';
import { addChaos, stepChaos } from '../../src/sim/chaos.js';
import { dial } from '../../src/sim/cheats.js';
import { atHome, roomWorld } from '../../src/sim/home.js';
import { readProgress, VERSION } from '../../src/sim/progress.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createCar, createInput, createState } from '../../src/state.js';

const dt = config.step;
const world = createWorld(city);
const home = HOMES[0];
const room = ROOMS[home.rooms];
const { door } = home;
const spot = home.cars[0];
const WEST = -Math.PI / 2;

function put(body, x, z, heading = body.heading) {
  const y = world.groundHeight(x, z);
  Object.assign(body, { x, y, z, heading, vx: 0, vy: 0, vz: 0, air: false });
  Object.assign(body.prev, { x, y, z, heading });
}
// He stands a step out from the door. His car is where the game starts.
function game({ coins = 300, owned = false, x = door.x, z = door.z + 1.2 } = {}) {
  const state = createState({ ...city, smash: [] });
  const player = state.players[0];
  Object.assign(player, { driving: false, view: Math.PI });
  state.cars[0].role = 'parked';
  put(player, x, z, Math.PI);
  state.coins = coins;
  if (owned) state.home.owned.push(home.id);
  return { state, input: createInput(), player, home: state.home, car: state.cars[0] };
}
function run(g, seconds, each) {
  for (let i = 0; i < Math.ceil(seconds / dt); i++) { stepWorld(g.state, g.input, world, dt); each?.(); }
}
const tap = (g) => { g.input.actions++; run(g, dt); };
function until(g, done, seconds = 20, each) {
  for (let i = 0; i < seconds / dt; i++) {
    if (done()) return;
    stepWorld(g.state, g.input, world, dt);
    each?.();
  }
  assert.fail(`not in ${seconds} s: ${g.home.phase}, ${g.home.button}`);
}
function goIn(g) {
  run(g, 0.1);
  assert.equal(g.home.button, 'enter');
  tap(g);
  until(g, () => g.home.phase === 'inside');
  run(g, dt);
}
// Walks in the rooms with the joystick, through these places.
function walkTo(g, ...places) {
  const w = g.home.walker;
  for (const [x, z] of places) {
    until(g, () => Math.hypot(w.x - x, w.z - z) < 0.2, 10, () => { w.view = Math.atan2(x - w.x, z - w.z); g.input.moveY = 0.4; });
    g.input.moveY = 0;
  }
  run(g, 0.3);
}
const toBed = (g) => walkTo(g, [5.1, 3.1], [6.6, 3.1], room.spots.bed);
const toDoor = (g) => walkTo(g, room.spots.exit);

// Where he can get to from the hall, in steps of 10 cm.
function reachable() {
  const rooms = roomWorld(room);
  const seen = new Set();
  const key = (i, j) => `${i} ${j}`;
  const queue = [[Math.round(room.entry.x * 10), Math.round(room.entry.z * 10)]];
  seen.add(key(...queue[0]));
  while (queue.length) {
    const [i, j] = queue.pop();
    assert.ok(i > 0 && i < room.width * 10 && j > -room.balcony * 10 && j < room.depth * 10, `out of the rooms at ${i / 10} ${j / 10}`);
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      if (seen.has(key(a, b)) || rooms.pushWalker(a / 10, b / 10, config.walker.radius * 0.9)) continue;
      seen.add(key(a, b));
      queue.push([a, b]);
    }
  }
  return seen;
}

describe('the door', () => {
  test('it is on a house front beside the street where the game starts, and the car places are free road', () => {
    const house = city.buildings.find((b) => Math.abs(b.z + b.d / 2 - door.z) < 0.01 && Math.abs(b.x - door.x) < b.w / 2);
    assert.ok(house);
    assert.ok(room);
    assert.ok(Math.abs(door.x - city.spawn.x) < 500 && Math.abs(door.z - city.spawn.z) < 20);
    for (const place of home.cars) {
      assert.equal(world.groundHeight(place.x, place.z), 0);
      assert.ok(Math.hypot(place.x - door.x, place.z - door.z) < 30);
    }
  });

  test('on foot at the door the button buys; beside a car "get in" comes first, and in a car there is none', () => {
    const g = game();
    run(g, 0.1);
    assert.deepEqual([g.home.button, g.home.at, g.player.action], ['buy', home.id, 'home']);
    put(g.car, door.x + 1.5, door.z + 1.8, WEST);
    run(g, 0.1);
    assert.deepEqual([g.home.button, g.player.action], [null, 'enter']);
    tap(g);
    assert.equal(g.player.driving, true);
    run(g, 0.2);
    assert.deepEqual([g.home.button, g.home.at], [null, null]);
  });

  test('away from the door there is no button', () => {
    for (const [x, z] of [[door.x + 2.4, door.z + 0.6], [door.x, door.z + 3.6]]) {
      const g = game({ x, z });
      run(g, 0.1);
      assert.equal(g.home.button, null, `${x} ${z}`);
    }
  });
});

describe('buying', () => {
  test('too few coins: nothing happens but the shake', () => {
    const g = game({ coins: home.price - 1 });
    run(g, 0.1);
    tap(g);
    assert.deepEqual([g.state.coins, g.home.owned, g.home.refused, g.home.bought, g.home.phase], [home.price - 1, [], 1, 0, 'off']);
  });

  test('he pays once, it is his, and the next tap goes in', () => {
    const g = game({ coins: 700 });
    run(g, 0.1);
    tap(g);
    assert.deepEqual([g.state.coins, g.home.owned, g.home.bought], [400, [home.id], 1]);
    assert.equal(g.home.button, 'enter');
    tap(g);
    until(g, () => g.home.phase === 'inside');
    assert.deepEqual([g.state.coins, g.home.bought], [400, 1]);
  });
});

describe('going in and out', () => {
  test('a short fade, and he stands in the hall; in the city nothing moves him', () => {
    const g = game({ owned: true });
    run(g, 0.1);
    tap(g);
    assert.equal(g.home.phase, 'in');
    Object.assign(g.input, { moveY: 1 });
    const at = [g.player.x, g.player.z];
    until(g, () => g.home.phase === 'inside', config.home.fade + 0.2);
    assert.deepEqual([g.player.x, g.player.z], at);
    assert.equal(g.state.hideout, 'home');
    const w = g.home.walker;
    assert.ok(Math.hypot(w.x - room.entry.x, w.z - room.entry.z) < 0.1);
    run(g, 1);
    assert.ok(w.z < room.entry.z - 1, 'he walks in the rooms');
    assert.deepEqual([g.player.x, g.player.z], at);
  });

  test('while the rooms are not loaded he waits outside, and can walk away', () => {
    const g = game({ owned: true });
    g.input.rooms = [];
    run(g, 0.1);
    tap(g);
    run(g, 2);
    assert.equal(g.home.phase, 'wait');
    g.input.rooms = [home.rooms];
    run(g, dt);
    assert.equal(g.home.phase, 'in');
    const h = game({ owned: true });
    h.input.rooms = [];
    run(h, 0.1);
    tap(h);
    h.input.moveY = -1;                              // back, away from the door
    run(h, 3);
    assert.equal(h.home.phase, 'off');
  });

  test('out of the front door he is in front of the house again, and his button goes back in', () => {
    const g = game({ owned: true });
    goIn(g);
    toDoor(g);
    assert.equal(g.home.button, 'exit');
    tap(g);
    until(g, () => g.home.phase === 'off');
    assert.equal(g.state.hideout, null);
    assert.ok(Math.abs(g.player.x - door.x) < 0.1 && g.player.z > door.z + 1);
    assert.equal(world.blocked(g.player.x, g.player.z), false);
    run(g, 0.2);
    assert.equal(g.home.button, 'enter');
  });
});

describe('the rooms', () => {
  test('closed all around, and from the hall he gets to the door, the bed, the wardrobe and the balcony', () => {
    const seen = reachable();
    for (const [name, [x, z]] of [...Object.entries(room.spots), ['balcony', [3.4, -0.8]], ['sea end', [4, -1.2]]]) {
      assert.ok(seen.has(`${Math.round(x * 10)} ${Math.round(z * 10)}`), name);
    }
  });

  test('the button shows the door, the bed and the wardrobe, each at its place', () => {
    const g = game({ owned: true });
    goIn(g);
    assert.equal(g.home.button, null);
    toBed(g);
    assert.equal(g.home.button, 'bed');
    walkTo(g, room.spots.wardrobe);
    assert.equal(g.home.button, 'wardrobe');
    walkTo(g, [6.6, 3.1], room.spots.exit);
    assert.equal(g.home.button, 'exit');
  });

  test('the wardrobe opens with the button and closes when he walks away', () => {
    const g = game({ owned: true });
    goIn(g);
    walkTo(g, [6.6, 3.1], room.spots.wardrobe);
    tap(g);
    assert.equal(g.home.choosing, true);
    tap(g);
    assert.equal(g.home.choosing, false);
    tap(g);
    walkTo(g, [7.6, 3.6]);
    assert.equal(g.home.choosing, false);
  });

  test('a super jump ends under the ceiling, and a giant car stays outside', () => {
    const g = game({ owned: true });
    dial(g.state, '1111');
    dial(g.state, '2222');
    assert.ok(g.state.cheats.jump && g.state.cheats.giant);
    goIn(g);
    let top = 0;
    g.input.jumps++;
    run(g, 2, () => { top = Math.max(top, g.home.walker.y); });
    assert.ok(top > 0.5 && top + config.walker.height <= room.height + 1e-6, `top ${top}`);
    assert.equal(g.home.walker.y, 0);
  });
});

describe('the camera in the rooms', () => {
  test('wherever he stands and looks, no wall is between it and his head, and it stays in the rooms', () => {
    const rooms = roomWorld(room);
    const out = {};
    let looked = 0;
    const seen = reachable();
    for (const place of seen) {
      const [x, z] = place.split(' ').map((v) => v / 10);
      if (Math.round(x * 10) % 2 || Math.round(z * 10) % 2) continue;
      for (let k = 0; k < 16; k++) {
        const view = (k * Math.PI) / 8;
        const far = freeBehind(room, x, z, view);
        assert.ok(far >= 0 && far <= config.home.camera.distance + 1e-6);
        placeRoomCamera(x, 0, z, view, far, out);
        assert.ok(out.y > HEAD && out.y < room.height - 0.08, `height ${out.y}`);
        assert.ok(out.x >= 0.15 && out.x <= room.width - 0.15 && out.z >= -room.balcony - 0.01 && out.z <= room.depth - 0.15, `out at ${out.x} ${out.z}`);
        for (let s = 1; s <= 20; s++) {
          const [px, pz] = [x + ((out.x - x) * s) / 20, z + ((out.z - z) * s) / 20];
          assert.equal(rooms.hidesView(px, pz, 0.05), false, `wall before ${x.toFixed(1)} ${z.toFixed(1)} looking ${k}`);
        }
        looked++;
      }
    }
    assert.ok(looked > 5000, `${looked}`);
  });

  test('with room it is farther behind him than in a corner, where it goes up', () => {
    const open = placeRoomCamera(3, 0, 1, Math.PI, freeBehind(room, 3, 1, Math.PI), {});
    const corner = placeRoomCamera(10.4, 0, 5.2, Math.PI, freeBehind(room, 10.4, 5.2, Math.PI), {});
    assert.ok(Math.hypot(open.x - 3, open.z - 1) > 2);
    assert.ok(Math.hypot(corner.x - 10.4, corner.z - 5.2) < 0.5);
    assert.ok(corner.y > open.y);
  });
});

describe('the bed', () => {
  test('a short sleep: it is his home now, and his car waits beside it', () => {
    const g = game({ owned: true });
    goIn(g);
    toBed(g);
    tap(g);
    assert.equal(g.home.phase, 'sleep');
    assert.equal(g.home.bed, null);
    until(g, () => g.home.phase === 'inside', config.home.sleep + 0.2);
    assert.deepEqual([g.home.bed, g.home.slept], [home.id, 1]);
    assert.ok(Math.hypot(g.car.x - spot.x, g.car.z - spot.z) < 0.01);
    assert.deepEqual([g.car.on, g.car.role], [true, 'parked']);
  });

  test('later, when he has left the car far away, it comes back beside the flat, not to the garage', () => {
    const g = game({ x: 200, z: 100 });
    g.home.bed = home.id;
    put(g.car, -200, -5.4, WEST);
    run(g, 0.5);
    assert.ok(Math.hypot(g.car.x - spot.x, g.car.z - spot.z) < 0.5, `${g.car.x} ${g.car.z}`);
  });

  // In his car on its place beside the flat, giant or not.
  function parked(giant) {
    const g = game();
    Object.assign(g.player, { driving: true });
    g.car.role = 'player';
    put(g.car, spot.x, spot.z, spot.heading);
    g.state.cheats.giant = giant;
    run(g, 1);
    return g;
  }
  // Holds the pedals for a while. Returns how far the car went, along its way.
  function pedal(g, gas, brake, steer, seconds = 2.5) {
    Object.assign(g.input, { gas, brake, steer });
    let path = 0;
    let [x, z] = [g.car.x, g.car.z];
    run(g, seconds, () => { path += Math.hypot(g.car.x - x, g.car.z - z); [x, z] = [g.car.x, g.car.z]; });
    return path;
  }

  test('he can drive off from there straight ahead and back, and out to the street, also with the giant car', () => {
    for (const giant of [false, true]) {
      // Forwards with the wheel to the left, and backwards with it to the right, go out to the street.
      for (const [gas, steer, least] of [[true, 0, 30], [false, 0, 15], [true, -1, 15], [false, -1, 15]]) {
        const g = parked(giant);
        assert.equal(g.car.giant, giant);
        const path = pedal(g, gas, !gas, steer);
        assert.ok(path > least, `${giant ? 'giant ' : ''}${gas ? 'forwards' : 'backwards'} ${steer}: only ${path.toFixed(1)} m`);
      }
    }
  });

  test('turned the other way, into the sidewalk, he can always get away again', () => {
    for (const giant of [false, true]) {
      for (const gas of [true, false]) {
        const g = parked(giant);
        pedal(g, gas, !gas, 1);
        const path = pedal(g, !gas, gas, 0, 4);
        assert.ok(path > 5, `${giant ? 'giant ' : ''}${gas ? 'forwards' : 'backwards'}: only ${path.toFixed(1)} m`);
      }
    }
  });
});

describe('the police, the thief and the pizza', () => {
  const officer = (g, far = 20) => {
    g.state.cars.push(Object.assign(createCar({ x: door.x + far, z: -5, heading: 0 }, 'sports'), { role: 'police' }));
    Object.assign(g.state.police.units[0], { on: true, slot: g.state.cars.length - 1, sees: true });
  };

  test('nobody saw him go in: at home the stars go, with police near', () => {
    const g = game({ owned: true });
    goIn(g);
    addChaos(g.state, config.chaos.stars[0]);
    officer(g);
    for (let i = 0; i < (config.chaos.wait + config.chaos.escape + 1) / dt; i++) { g.state.time += dt; stepChaos(g.state, dt); }
    assert.equal(g.state.chaos.stars, 0);
    assert.equal(g.home.seen, false);
  });

  test('police saw him go in: the stars stay as long as they are near, and go when they have left', () => {
    const g = game({ owned: true });
    addChaos(g.state, config.chaos.stars[0]);
    run(g, 0.1);
    officer(g);
    tap(g);
    assert.equal(g.home.seen, true);
    until(g, () => g.home.phase === 'inside');
    g.state.hideout = 'home';
    officer(g);
    const tick = (seconds) => { for (let i = 0; i < seconds / dt; i++) { g.state.time += dt; stepChaos(g.state, dt); } };
    tick(config.chaos.wait + config.chaos.escape + 1);
    assert.equal(g.state.chaos.stars, 1);
    g.state.police.units[0].on = false;
    tick(config.chaos.escape + 1);
    assert.equal(g.state.chaos.stars, 0);
  });

  test('inside nobody catches him, he cannot shoot, and no thief is after him', () => {
    const g = game({ owned: true });
    Object.assign(g.input, { police: 3, policeDrones: 2, thieves: 2, drones: 1 });
    goIn(g);
    addChaos(g.state, config.chaos.stars.at(-1));
    g.input.fire = true;
    run(g, 30, () => {
      g.input.fires++;
      assert.equal(g.state.chaos.held, false);
      assert.equal(g.state.chaos.grip, 0);
      assert.equal(g.player.target, -1);
      assert.ok(!g.state.combat.shots.some((s) => s.on));
      assert.ok(!g.state.fight.thieves.some((t) => t.on));
    });
    assert.equal(atHome(g.state), true);
  });

  test('the pizza gets cold at home too', () => {
    const g = game({ owned: true });
    goIn(g);
    world.route.to(DELIVERIES[0].x, DELIVERIES[0].z);
    Object.assign(g.state.mission, { phase: 'on', goal: 0, left: 30, homes: g.state.chaos.homes });
    run(g, 5);
    assert.ok(Math.abs(g.state.mission.left - 25) < 0.1);
  });

  test('caught at the door: he is brought to the garage, not into the flat', () => {
    const g = game({ owned: true });
    g.input.rooms = [];
    run(g, 0.1);
    tap(g);
    g.state.chaos.held = true;
    g.state.chaos.caughtAt = g.state.time;
    run(g, 2);
    assert.equal(g.home.phase, 'off');
    assert.equal(g.player.driving, true);
  });
});

describe('the saved game', () => {
  function shelf(value = null) {
    return { value: value === null ? null : JSON.stringify(value), writes: 0 };
  }
  function open(s) {
    const state = createState(city);
    const timers = [];
    const store = createProgressStore(state, {
      read: () => (s.value === null ? null : JSON.parse(s.value)),
      write: (v) => { s.writes++; s.value = JSON.stringify(v); return true; },
      later: (fn) => { const t = { fn, on: true }; timers.push(t); return t; },
      cancel: (t) => { t.on = false; },
    });
    store.restore();
    return { state, store, saved: () => JSON.parse(s.value) };
  }
  const buyIt = (g) => {
    g.state.coins -= home.price;
    g.state.home.owned.push(home.id);
    g.state.home.paid.push({ id: home.id, price: home.price });
  };
  const sleep = (g) => { g.state.home.bed = home.id; g.state.home.slept++; };

  test('a purchase and a night are written at once, and are there at the next start', () => {
    const s = shelf({ v: 3, coins: 500 });
    const g = open(s);
    buyIt(g);
    g.store.changed();
    assert.deepEqual([g.saved().v, g.saved().coins, g.saved().homes, g.saved().bed], [VERSION, 200, [home.id], null]);
    sleep(g);
    g.store.changed();
    assert.equal(g.saved().bed, home.id);
    const next = open(s);
    assert.deepEqual([next.state.coins, next.state.home.owned, next.state.home.bed], [200, [home.id], home.id]);
  });

  test('after a night there the game starts in his car at the door', () => {
    const g = open(shelf({ v: VERSION, coins: 0, homes: [home.id], bed: home.id }));
    const car = g.state.cars[0];
    assert.equal(g.state.players[0].driving, true);
    assert.deepEqual([car.x, car.z, car.heading, car.prev.x, car.prev.z], [spot.x, spot.z, spot.heading, spot.x, spot.z]);
    const other = open(shelf({ v: VERSION, coins: 0, homes: [home.id], bed: null }));
    assert.deepEqual([other.state.cars[0].x, other.state.cars[0].z], [city.spawn.x, city.spawn.z]);
  });

  test('versions 1 to 3 are read without losing anything, and have no home', () => {
    for (const v of [1, 2, 3]) {
      const p = readProgress({ v, coins: 250, color: 3, firstFight: true });
      assert.deepEqual([p.newer, p.coins, p.color, p.firstFight, p.homes, p.bed], [false, 250, 3, true, [], null]);
    }
  });

  test('bad values give no home, and homes of a later game stay in the save', () => {
    for (const homes of [undefined, null, 'beach', 7, {}, [1], ['castle']]) assert.deepEqual(readProgress({ v: VERSION, homes }).homes, [], JSON.stringify(homes));
    for (const bed of ['beach', 'castle', 1, {}]) assert.equal(readProgress({ v: VERSION, homes: [], bed }).bed, null);
    const s = shelf({ v: VERSION, coins: 400, homes: ['castle'], bed: 'castle' });
    const g = open(s);
    buyIt(g);
    g.store.write();
    assert.deepEqual([g.saved().homes, g.saved().bed], [['castle', home.id], 'castle']);
  });

  test('two windows: bought in both, it is paid once, and a night in one is not undone by the other', () => {
    const s = shelf({ v: VERSION, coins: 700 });
    const a = open(s);
    const b = open(s);
    buyIt(a);
    a.store.write();
    buyIt(b);
    b.store.write();
    assert.deepEqual([b.saved().coins, b.saved().homes], [400, [home.id]]);
    assert.deepEqual([b.state.coins, b.state.home.owned], [400, [home.id]]);
    sleep(a);
    a.store.write();
    b.state.coins += 5;
    b.store.write();
    assert.deepEqual([b.saved().bed, b.saved().coins, b.state.home.bed], [home.id, 405, home.id]);
  });
});
