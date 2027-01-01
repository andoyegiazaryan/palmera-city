// The pizza: he stands at the shop, taps the pizza, and has 90 seconds to bring it to a person who waits and waves.
// Too late costs nothing. It is not saved. Being caught by the police ends it, see sim/chaos.js.
import { config } from '../config.js';
import { DELIVERIES } from '../data/missions.js';
import { bodyOf } from '../state.js';
import { earn } from './coins.js';
import { inGarage } from './garage.js';
import { addWaiter, releaseWaiter } from './people.js';
import { lookForCar } from './player.js';
import { random } from './random.js';

// phase: off or on. ready: the button shows the pizza, and a tap takes it. left: seconds. goal, last: numbers in
// DELIVERIES. began, ended: the time of the last start and end. result: how it ended: done, late or caught. started,
// delivered and late count, for the sounds. aim: where the arrow points. wait: until the next look at the way. homes:
// how often the police had brought him home when it began. person: who waits.
export const createMission = () => ({
  phase: 'off', ready: false, left: 0, goal: -1, last: -1, began: -99, ended: -99, result: '',
  started: 0, delivered: 0, late: 0, aim: { x: 0, z: 0 }, wait: 0, homes: 0, person: null, seed: 31,
});

// The place where the pizza goes, or null.
export const goalOf = (state) => (state.mission.phase === 'on' ? DELIVERIES[state.mission.goal] : null);

// At the shop: in his car, which stands, or on foot.
function atShop(state, world) {
  const c = config.mission.shop;
  const shop = world.pizza;
  const player = state.players[0];
  if (!shop || player.leaving || player.down >= 0 || state.chaos.held) return false;
  const body = bodyOf(state, player);
  if (body.air || (player.driving && Math.hypot(body.vx, body.vz) > c.slow)) return false;
  const [nx, nz] = [Math.sin(shop.angle), Math.cos(shop.angle)];
  const out = (body.x - shop.door.x) * nx + (body.z - shop.door.z) * nz;
  const along = (body.x - shop.door.x) * nz - (body.z - shop.door.z) * nx;
  return out > 0 && out < c.out && Math.abs(along) < c.along;
}

function start(state, input, world) {
  const m = state.mission;
  // Never the same place twice in a row.
  let goal = Math.floor(random(m) * (DELIVERIES.length - (m.last < 0 ? 0 : 1)));
  if (m.last >= 0 && goal >= m.last) goal++;
  m.goal = m.last = goal;
  const place = DELIVERIES[goal];
  world.route.to(place.x, place.z);
  releaseWaiter(m.person);
  m.person = addWaiter(state, input, world, place);
  Object.assign(m, { phase: 'on', ready: false, left: config.mission.time, began: state.time, ended: -99, result: '', wait: 0, homes: state.chaos.homes });
  m.started++;
  look(state, world, 0);
}

// result: done, late or caught.
function finish(state, result) {
  const m = state.mission;
  m.phase = 'off';
  m.result = result;
  m.ended = state.time;
  releaseWaiter(m.person, result === 'done' ? config.mission.cheer : 0);
  m.person = null;
}

// He is there: near enough, and not rushing past.
function arrived(state, place) {
  const c = config.mission.arrive;
  const player = state.players[0];
  const body = bodyOf(state, player);
  const far = Math.hypot(body.x - place.x, body.z - place.z);
  if (!player.driving) return far < c.foot && !body.air;       // a jump counts when he has landed
  return far < c.car && !body.air && Math.hypot(body.vx, body.vz) < c.slow;
}

// Where the arrow points: along the streets, and near the end at the person.
function look(state, world, dt) {
  const c = config.mission;
  const m = state.mission;
  const place = DELIVERIES[m.goal];
  const body = bodyOf(state, state.players[0]);
  if (Math.hypot(body.x - place.x, body.z - place.z) < c.direct) { m.aim.x = place.x; m.aim.z = place.z; return; }
  m.wait -= dt;
  if (m.wait > 0) return;
  m.wait = 0.1;
  world.route.aim(body.x, body.z, c.look, m.aim);
}

// Called when everybody has moved: does the button show the pizza? A tap in the next step does what it showed, so
// the two are never different. Beside a car that he can take, "get in" comes first.
export function offerPizza(state, world) {
  const m = state.mission;
  const player = state.players[0];
  if (!player.driving) lookForCar(state, player);       // a car of the traffic may have come or gone
  m.ready = m.phase === 'off' && state.garage.phase === 'off' && state.home.phase === 'off' && player.action !== 'enter' && atShop(state, world);
}

// Called before the player moves: at the shop it takes over the button.
export function stepMission(state, input, world, dt) {
  const m = state.mission;
  const player = state.players[0];
  if (m.phase === 'off') {
    if (m.ready && input.actions > player.actions) {
      player.actions = input.actions;
      start(state, input, world);
    }
    return;
  }
  // Caught: he is brought to the garage, and the pizza is gone.
  if (state.chaos.held || state.chaos.homes !== m.homes) { finish(state, 'caught'); return; }
  if (!inGarage(state)) m.left = Math.max(0, m.left - dt);       // while he chooses a color, it does not get cold
  if (arrived(state, DELIVERIES[m.goal])) {
    earn(state, config.mission.coins);
    m.delivered++;
    state.pizzaDone = true;
    finish(state, 'done');
  } else if (m.left <= 0) {
    m.late++;
    finish(state, 'late');
  } else look(state, world, dt);
}
