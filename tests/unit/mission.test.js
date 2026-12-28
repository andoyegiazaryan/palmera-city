import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { config } from '../../src/config.js';
import { city } from '../../src/data/city.js';
import { DELIVERIES } from '../../src/data/missions.js';
import { addChaos } from '../../src/sim/chaos.js';
import { inGarage } from '../../src/sim/garage.js';
import { goalOf } from '../../src/sim/mission.js';
import { personAt, scare } from '../../src/sim/react.js';
import { enemies } from '../../src/sim/combat.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';
import { createCar, createInput, createState } from '../../src/state.js';

const dt = config.step;
const world = createWorld(city);
const c = config.mission;
const shop = city.pizza;
const EAST = Math.PI / 2;

// His car stands at this place, all else is empty.
function at(x = shop.stop.x, z = shop.stop.z, heading = EAST) {
  const state = createState({ spawn: { x, z, heading }, smash: [] });
  const car = state.cars[0];
  car.y = car.prev.y = world.groundHeight(x, z);
  return { state, input: createInput() };
}
// The same, but he stands there on foot and his car is far away.
function onFoot(x = shop.stop.x, z = shop.door.z + 3) {
  const game = at(0, 0);
  const player = game.state.players[0];
  Object.assign(player, { driving: false, x, y: world.groundHeight(x, z), z, action: null });
  Object.assign(player.prev, { x, y: player.y, z });
  return game;
}
function run(game, seconds, each) {
  for (let i = 0; i < Math.round(seconds / dt); i++) { stepWorld(game.state, game.input, world, dt); if (each?.() === false) return; }
}
function begin(game) {
  run(game, 0.2);
  assert.equal(game.state.mission.ready, true);
  game.input.actions++;
  run(game, dt);
  assert.equal(game.state.mission.phase, 'on');
}
// Puts the player at a place, standing still.
function put(game, x, z) {
  const player = game.state.players[0];
  const body = player.driving ? game.state.cars[player.car] : player;
  Object.assign(body, { x, z, y: world.groundHeight(x, z), vx: 0, vz: 0, vy: 0, air: false });
  Object.assign(body.prev, { x, z, y: body.y });
}

describe('the pizza', () => {
  test('six places on a sidewalk, free, each 300 to 700 m from the shop by street', () => {
    assert.equal(DELIVERIES.length, 6);
    for (const place of DELIVERIES) {
      const name = `${place.x} ${place.z}`;
      assert.equal(world.groundHeight(place.x, place.z), config.world.curb, `${name} is on a sidewalk`);
      assert.ok(!world.pushWalker(place.x, place.z, 0.8, config.world.curb), `${name} is free`);
      world.route.to(place.x, place.z);
      const far = world.route.length(shop.stop.x, shop.stop.z);
      assert.ok(far >= 300 && far <= 700, `${name}: ${far.toFixed(0)} m`);
      // Towards the street: a few steps that way are road.
      assert.equal(world.groundHeight(place.x + Math.sin(place.heading) * 3, place.z + Math.cos(place.heading) * 3), 0, `${name} looks at the street`);
    }
  });

  test('the shop is on a house, and the stop in front of it is road', () => {
    assert.ok(city.buildings.some((b) => Math.abs(b.z + b.d / 2 - shop.door.z) < 0.1 && Math.abs(b.x - shop.door.x) < b.w / 2));
    assert.equal(world.groundHeight(shop.stop.x, shop.stop.z), 0);
  });

  test('the pizza button is there in the standing car and on foot, and nowhere else', () => {
    for (const game of [at(), onFoot()]) {
      run(game, 0.2);
      assert.equal(game.state.mission.ready, true);
    }
    for (const [game, why] of [[at(-60, 234), 'beside'], [at(-24, 244), 'other side of the road'], [at(40, -5), 'far'], [onFoot(-24, 250), 'foot, too far']]) {
      run(game, 0.2);
      assert.equal(game.state.mission.ready, false, why);
    }
    const moving = at();
    moving.state.cars[0].vx = 6;
    run(moving, dt);
    assert.equal(moving.state.mission.ready, false, 'rushing past');
  });

  test('in the car the button starts it and does not let him out; after that it lets him out', () => {
    const game = at();
    begin(game);
    assert.equal(game.state.players[0].leaving, false);
    assert.equal(game.state.players[0].driving, true);
    game.input.actions++;
    run(game, 0.5);
    assert.equal(game.state.players[0].driving, false);
    assert.equal(game.state.mission.phase, 'on', 'he can walk on with the pizza');
  });

  test('on foot the button starts it', () => {
    const game = onFoot();
    begin(game);
    assert.equal(game.state.players[0].driving, false);
  });

  // Puts a car at this place, standing.
  function park(game, number, x, z, heading = 0, role = 'parked') {
    const car = game.state.cars[number] ??= createCar(city.spawn, 'sports', 1);
    Object.assign(car, { x, z, y: world.groundHeight(x, z), heading, role, vx: 0, vz: 0 });
    Object.assign(car.prev, { x, z, y: car.y, heading });
    return car;
  }
  // What the button shows now.
  const shown = ({ state }) => (state.mission.ready ? 'pizza' : state.players[0].action);
  // A tap, and what it did.
  function tap(game) {
    const { state, input } = game;
    const [on, driving] = [state.mission.phase === 'on', state.players[0].driving];
    input.actions++;
    run(game, dt);
    if (state.mission.phase === 'on' && !on) return 'pizza';
    return state.players[0].driving && !driving ? 'enter' : null;
  }
  const lane = () => world.roads.edges.findIndex((e) => Math.abs(e.dz) < 0.01 && Math.abs(e.z - shop.stop.z) < 8 && (shop.stop.x - e.x) * e.dx > 0 && (shop.stop.x - e.x) * e.dx < e.length);

  test('beside his own car "get in" comes first, and in it the pizza comes again', () => {
    const game = onFoot();
    park(game, 0, shop.stop.x + 1.6, shop.door.z + 3);
    run(game, 0.2);
    assert.equal(shown(game), 'enter');
    assert.equal(tap(game), 'enter');
    assert.equal(game.state.mission.phase, 'off');
    assert.equal(shown(game), 'pizza');
    assert.equal(tap(game), 'pizza');
    assert.equal(game.state.players[0].driving, true);
  });

  test('beside a car of the traffic "get in" comes first too', () => {
    assert.ok(lane() >= 0);
    const game = onFoot(shop.stop.x, shop.stop.z - 2);
    park(game, 0, 0, 0);
    Object.assign(park(game, 1, shop.stop.x, shop.stop.z, EAST, 'traffic'), { edge: lane(), next: -1 });
    run(game, dt);
    assert.equal(shown(game), 'enter');
    assert.equal(tap(game), 'enter');
    assert.equal(game.state.players[0].car, 1);
    assert.equal(game.state.mission.phase, 'off');
  });

  test('a few steps away from the car it is the pizza, back beside it "get in", and it changes only once', () => {
    const game = onFoot();
    park(game, 0, shop.stop.x + 8, shop.door.z + 3);
    const at = (x) => { put(game, x, shop.door.z + 3); run(game, dt); return shown(game); };
    assert.equal(at(shop.stop.x - 2), 'pizza');
    assert.equal(at(shop.stop.x + 6), 'enter');
    assert.equal(at(shop.stop.x - 2), 'pizza');
    // Step by step towards the car, a tap at every step does what was shown.
    let before = 'pizza';
    let changes = 0;
    for (let x = shop.stop.x + 2; x < shop.stop.x + 6; x += 0.1) {
      const now = at(x);
      assert.ok(now === 'pizza' || now === 'enter', `${x}: ${now}`);
      if (now !== before) changes++;
      before = now;
      const again = onFoot(x, shop.door.z + 3);
      park(again, 0, shop.stop.x + 8, shop.door.z + 3);
      run(again, dt);
      assert.equal(shown(again), now, `${x}`);
      assert.equal(tap(again), now, `${x}`);
    }
    assert.equal(changes, 1);
  });

  test('a car that comes or goes between the picture and the tap: he gets what he saw, or nothing', () => {
    const come = onFoot();
    run(come, 0.2);
    assert.equal(shown(come), 'pizza');
    park(come, 0, shop.stop.x + 1.6, shop.door.z + 3);
    assert.equal(tap(come), 'pizza');
    assert.equal(come.state.players[0].driving, false);

    const go = onFoot();
    park(go, 0, shop.stop.x + 1.6, shop.door.z + 3);
    run(go, 0.2);
    assert.equal(shown(go), 'enter');
    park(go, 0, 0, 0);
    assert.equal(tap(go), null);
    assert.equal(go.state.mission.phase, 'off');
    assert.equal(shown(go), 'pizza');
  });

  test('wherever cars are parked at the shop, there is a place on foot with the pizza button', () => {
    const spots = [];
    for (let along = -8; along <= 8; along += 4) for (let out = 1.5; out <= 15; out += 4.5) spots.push([shop.door.x + along, shop.door.z + out]);
    const free = (cars) => spots.some(([x, z]) => {
      const game = onFoot(x, z);
      cars.forEach(([cx, cz, heading], i) => park(game, i, cx, cz, heading));
      run(game, dt);
      return game.state.mission.ready;
    });
    for (let along = -9; along <= 9; along += 3) {
      for (let out = 1; out <= 15; out += 2) {
        for (const heading of [0, EAST]) assert.ok(free([[shop.door.x + along, shop.door.z + out, heading]]), `${along} ${out} ${heading}`);
      }
    }
    // His car and the two that may stay, in a row: at the door, and in the middle of the area.
    for (const out of [2, 8]) assert.ok(free([-6, 0, 6].map((along) => [shop.door.x + along, shop.door.z + out, EAST])), `three at ${out}`);
  });

  test('delivered: coins once, and the person is glad and then only one of the people', () => {
    const game = at();
    begin(game);
    const { mission } = game.state;
    const person = mission.person;
    const place = goalOf(game.state);
    assert.ok(person.waiting && game.state.people.includes(person));
    assert.ok(Math.hypot(person.x - place.x, person.z - place.z) < 0.1);
    run(game, 5);
    put(game, place.x + Math.sin(place.heading) * 6, place.z + Math.cos(place.heading) * 6);
    run(game, dt);
    assert.equal(mission.phase, 'off');
    assert.equal(mission.result, 'done');
    assert.equal(mission.delivered, 1);
    assert.equal(game.state.coins, c.coins);
    assert.equal(person.waiting, false);
    assert.ok(person.dance > 0);
    run(game, 5);
    assert.equal(game.state.coins, c.coins, 'paid once');
    assert.equal(mission.delivered, 1);
  });

  test('rushing past does not count, slowing down does', () => {
    const game = at();
    begin(game);
    const place = goalOf(game.state);
    put(game, place.x + Math.sin(place.heading) * 6, place.z + Math.cos(place.heading) * 6);
    game.state.cars[0].vx = Math.cos(place.heading) * 15;
    game.state.cars[0].vz = -Math.sin(place.heading) * 15;
    run(game, dt);
    assert.equal(game.state.mission.phase, 'on');
    game.state.cars[0].vx = game.state.cars[0].vz = 0;
    run(game, dt);
    assert.equal(game.state.mission.result, 'done');
  });

  test('on foot he walks up to the person', () => {
    const game = onFoot();
    begin(game);
    const place = goalOf(game.state);
    put(game, place.x + 5, place.z);
    run(game, dt);
    assert.equal(game.state.mission.phase, 'on');
    put(game, place.x + 2.5, place.z);
    run(game, dt);
    assert.equal(game.state.mission.result, 'done');
  });

  test('too late: it costs nothing, and he can start again at once', () => {
    const game = at();
    game.state.coins = 30;
    begin(game);
    run(game, c.time - 1);
    assert.equal(game.state.mission.phase, 'on');
    run(game, 1.1);
    assert.equal(game.state.mission.result, 'late');
    assert.equal(game.state.mission.late, 1);
    assert.equal(game.state.coins, 30);
    const first = game.state.mission.goal;
    begin(game);
    assert.notEqual(game.state.mission.goal, first);
    assert.equal(game.state.people.filter((p) => p.on && p.waiting).length, 1);
  });

  test('never the same place twice in a row, and all six come', () => {
    const game = at();
    const seen = new Set();
    let last = -1;
    for (let i = 0; i < 60; i++) {
      begin(game);
      assert.notEqual(game.state.mission.goal, last);
      last = game.state.mission.goal;
      seen.add(last);
      game.state.mission.left = dt / 2;
      run(game, dt);
    }
    assert.equal(seen.size, 6);
  });

  test('the person is one of the people, stays while the player is far, and cannot be hurt', () => {
    const game = at();
    game.input.people = 6;
    begin(game);
    const { person } = game.state.mission;
    run(game, 8);
    assert.ok(person.on, 'still there');
    assert.ok(game.state.people.filter((p) => p.on).length <= 6, 'one of the six');
    assert.equal(personAt(game.state, person.x, person.y + 1, person.z), game.state.people.indexOf(person));   // paint: dances
    assert.ok(!enemies(game.state).includes(person), 'nothing aims at them');
    scare(game.state, person.x + 2, person.z, world);
    run(game, 12);
    assert.ok(Math.hypot(person.x - person.home.x, person.z - person.home.z) < 0.6, 'back at the place');
    assert.ok(person.on);
  });

  test('a car that stands at the place does not block it', () => {
    const game = at();
    begin(game);
    const place = goalOf(game.state);
    // Somebody is parked right in front of the person: he stops beside that car, or behind it.
    const front = [place.x + Math.sin(place.heading) * 6, place.z + Math.cos(place.heading) * 6];
    const along = [Math.cos(place.heading), -Math.sin(place.heading)];
    for (const [out, side] of [[9, 0], [6, 7], [6, -7]]) {
      const x = place.x + Math.sin(place.heading) * out + along[0] * side;
      const z = place.z + Math.cos(place.heading) * out + along[1] * side;
      assert.ok(Math.hypot(x - place.x, z - place.z) < c.arrive.car, `${out} out, ${side} aside of ${front}`);
    }
  });

  test('no thief comes during a delivery, and one who is there runs away', () => {
    const game = onFoot();
    game.input.thieves = 1;
    game.state.time = config.thief.first + 1;
    begin(game);
    game.state.fight.wait = 0;
    run(game, 40);
    assert.equal(game.state.fight.thieves.filter((t) => t.on).length, 0);

    const fight = onFoot();
    fight.input.thieves = 1;
    fight.state.time = config.thief.first + 1;
    for (let i = 0; i < 90 / dt && !fight.state.fight.thieves.some((t) => t.on); i++) stepWorld(fight.state, fight.input, world, dt);
    const thief = fight.state.fight.thieves.find((t) => t.on);
    assert.ok(thief, 'a thief has come');
    put(fight, shop.stop.x, shop.door.z + 3);
    begin(fight);
    run(fight, dt);
    assert.equal(thief.mode, 'run');
  });

  test('being caught ends it', () => {
    const game = at();
    begin(game);
    addChaos(game.state, config.chaos.stars[0]);
    game.state.chaos.held = true;
    game.state.chaos.caughtAt = game.state.time;
    run(game, 1);
    assert.equal(game.state.mission.phase, 'off');
    assert.equal(game.state.mission.result, 'caught');
    assert.equal(game.state.mission.delivered, 0);
    assert.equal(game.state.people.filter((p) => p.on && p.waiting).length, 0);
  });

  test('in the garage it does not get cold, and nothing is paid twice', () => {
    const game = at();
    begin(game);
    put(game, world.garage.x, world.garage.z);
    game.state.cars[0].heading = world.garage.heading;
    run(game, 0.2);
    assert.equal(game.state.garage.ready, true);
    game.input.actions++;
    run(game, dt);
    assert.ok(inGarage(game.state));
    const left = game.state.mission.left;
    run(game, 30);
    assert.equal(game.state.mission.left, left);
    game.input.leaves++;
    run(game, 10);
    assert.equal(game.state.garage.phase, 'off');
    assert.equal(game.state.mission.phase, 'on');
    assert.ok(game.state.mission.left < left);
  });

  test('he can get out, take another car and deliver with that one', () => {
    const game = at();
    const { state, input } = game;
    state.cars.push(createCar({ x: shop.stop.x + 9, z: shop.stop.z, heading: EAST }, 'van'));
    state.cars[1].role = 'parked';
    state.cars[1].y = state.cars[1].prev.y = 0;
    begin(game);
    input.actions++;                                              // out
    run(game, 0.5);
    put(game, shop.stop.x + 9, shop.stop.z - 2.2);
    run(game, 0.2);
    assert.equal(state.players[0].action, 'enter');
    input.actions++;                                              // into the van
    run(game, 0.5);
    assert.equal(state.players[0].car, 1);
    assert.equal(state.mission.phase, 'on');
    const place = goalOf(state);
    put(game, place.x + Math.sin(place.heading) * 6, place.z + Math.cos(place.heading) * 6);
    run(game, dt);
    assert.equal(state.mission.result, 'done');
    assert.equal(state.coins, c.coins);
  });

  test('driving into the sea does not break it: the car comes back to a road, and the time goes on', () => {
    const game = at();
    begin(game);
    const car = game.state.cars[0];
    put(game, city.shore - 25, 100);
    car.heading = -Math.PI / 2;
    game.input.gas = true;
    run(game, 8);
    assert.ok(car.rescues > 0, 'rescued');
    assert.equal(world.waterDepth(car.x, car.z), 0);
    assert.equal(game.state.mission.phase, 'on');
    assert.ok(game.state.mission.left < c.time - 7);
  });

  test('a new game has no pizza under way', () => {
    const { mission } = createState(city);
    assert.equal(mission.phase, 'off');
    assert.equal(mission.person, null);
  });
});

// The place that the arrow shows, from the way along the streets.
describe('the arrow', () => {
  test('following it from the shop leads to every place, on the streets', () => {
    for (const place of DELIVERIES) {
      world.route.to(place.x, place.z);
      let [x, z] = [shop.stop.x, shop.stop.z];
      const aim = { x: 0, z: 0 };
      let walked = 0;
      let off = 0;
      while (Math.hypot(x - place.x, z - place.z) > c.arrive.car && walked < 900) {
        if (Math.hypot(x - place.x, z - place.z) < c.direct) Object.assign(aim, { x: place.x, z: place.z });
        else world.route.aim(x, z, c.look, aim);
        const d = Math.hypot(aim.x - x, aim.z - z);
        x += ((aim.x - x) / d) * 2;
        z += ((aim.z - z) / d) * 2;
        walked += 2;
        if (world.inBuilding(x, z, 0.5)) off++;
      }
      assert.ok(walked < 900, `${place.x} ${place.z}`);
      assert.equal(off, 0, `through no house on the way to ${place.x} ${place.z}`);
      assert.ok(walked < world.route.length(shop.stop.x, shop.stop.z) + 20, 'no long way round');
    }
  });

  // A slow and simple driver: never faster than 10 m/s, and he only steers towards the arrow.
  test('a slow driver who follows the arrow is in time at every place', () => {
    for (let goal = 0; goal < DELIVERIES.length; goal++) {
      const game = at();
      const { state, input } = game;
      run(game, 0.2);
      state.mission.seed = 1;
      input.actions++;
      run(game, dt);
      // The test chooses the place.
      state.mission.goal = goal;
      const place = DELIVERIES[goal];
      world.route.to(place.x, place.z);
      state.mission.wait = 0;
      run(game, dt);
      const car = state.cars[0];
      let worst = 0;
      run(game, c.time, () => {
        const { aim, phase } = state.mission;
        if (phase !== 'on') return false;
        const turn = Math.atan2(Math.sin(Math.atan2(aim.x - car.x, aim.z - car.z) - car.heading), Math.cos(Math.atan2(aim.x - car.x, aim.z - car.z) - car.heading));
        const near = Math.hypot(place.x - car.x, place.z - car.z);
        const speed = Math.hypot(car.vx, car.vz);
        const wanted = near < 20 ? 4 : Math.abs(turn) > 0.5 ? 6 : 10;
        input.steer = Math.max(-1, Math.min(1, -turn * 2));
        input.gas = speed < wanted;
        input.brake = speed > wanted + 1;
        worst = Math.max(worst, speed);
        return true;
      });
      assert.equal(state.mission.result, 'done', `place ${goal}: ${state.mission.result || 'under way'}, at ${car.x.toFixed(0)} ${car.z.toFixed(0)}, ${state.mission.left.toFixed(0)} s left`);
      assert.ok(worst < 11.5);
      assert.ok(state.mission.left > 5 || state.mission.ended < c.time, 'some seconds to spare');
    }
  });
});
