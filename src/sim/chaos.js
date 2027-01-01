// Chaos points, stars, escape and being caught. Points come from what the player does: things that he smashes, cars that he
// bumps or shoots, and police that he shoots. Crashes that others cause count nothing.
import { config } from '../config.js';
import { bodyOf } from '../state.js';
import { earn, pay } from './coins.js';
import { shutDown } from './police.js';
import { sendHome } from './secrets.js';
import { freeSpot, park } from './owncars.js';
import { typeOf } from './types.js';

// since: when the first star came. armed: the escape can start. away: seconds without police nearby.
// smashed: how many smashed things are counted already. escaped: when the player got away last.
// grip: seconds that the police have had him. caughtAt: when they caught him last. held: on the way to the garage.
// homes: how often he was brought there.
export const createChaos = () => ({ points: 0, stars: 0, since: 0, armed: false, away: 0, smashed: 0, escaped: -99, grip: 0, caughtAt: -99, held: false, homes: 0 });

const starsFor = (points) => {
  const { stars } = config.chaos;
  let n = 0;
  while (n < stars.length && points >= stars[n]) n++;
  return n;
};

export function addChaos(state, points) {
  const { chaos } = state;
  chaos.points += points;
  const stars = starsFor(chaos.points);
  if (stars <= chaos.stars) return;
  if (!chaos.stars) { chaos.since = state.time; chaos.armed = false; chaos.away = 0; }
  chaos.stars = stars;
}

export function clearChaos(state) {
  Object.assign(state.chaos, { points: 0, stars: 0, armed: false, away: 0, grip: 0 });
}

// A car was bumped or shot.
export function hitCar(state, car) {
  if (state.time - car.scored < config.chaos.again) return;
  car.scored = state.time;
  addChaos(state, config.chaos.car);
}

// A police car was shot. damage: in hits of the paint blaster. gun: by a gun, not with paint. When it has
// taken enough it is shut down, which gives some points more. Returns true then.
export function hitPolice(state, car, damage, gun) {
  const { units } = state.police;
  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    if (!unit.on || state.cars[unit.slot] !== car) continue;
    const counted = Math.min(damage, config.police.hits - unit.hits);
    unit.hits += counted;
    addChaos(state, counted);
    if (unit.hits < config.police.hits) return false;
    addChaos(state, config.police.bonus);
    shutDown(state, unit, car, gun);
    return true;
  }
  return false;
}

// Two cars hit each other. va, vb: how fast each one drove into the other.
// It counts only when the player's car drove into the other one faster than the other one came.
export function bumped(state, a, b, va, vb) {
  for (const player of state.players ?? []) {
    if (!player.driving) continue;
    const mine = state.cars[player.car];
    if (mine === a && va >= config.chaos.bump && va > vb) hitCar(state, b);
    else if (mine === b && vb >= config.chaos.bump && vb > va) hitCar(state, a);
  }
}

function policeNear(state) {
  // On the roof, in the tunnel or at home nobody knows where he is, unless they saw him go into his home.
  if (state.hideout && !(state.hideout === 'home' && state.home.seen)) return false;
  const body = bodyOf(state, state.players[0]);
  const { units } = state.police;
  for (let i = 0; i < units.length; i++) {
    if (!units[i].on) continue;
    const car = state.cars[units[i].slot];
    if (Math.hypot(car.x - body.x, car.z - body.z) < config.chaos.near) return true;
  }
  // A drone that flies near has him too.
  const { drones } = state.police;
  for (let i = 0; i < drones.length; i++) {
    const d = drones[i];
    if (d.on && d.down === 0 && !d.leaving && Math.hypot(d.x - body.x, d.z - body.z) < config.chaos.near) return true;
  }
  return false;
}

export function stepChaos(state, dt) {
  const c = config.chaos;
  const { chaos } = state;
  const smashed = state.smashed - chaos.smashed;
  chaos.smashed = state.smashed;
  if (smashed > 0) addChaos(state, smashed * c.smash);
  if (!chaos.stars) return;
  const near = policeNear(state);
  // A fast player must not lose the stars before he has seen any police.
  if (near || state.time - chaos.since >= c.wait) chaos.armed = true;
  chaos.away = chaos.armed && !near ? chaos.away + dt : 0;
  if (chaos.away < c.escape) return;
  earn(state, chaos.stars * config.coins.escape);     // for the stars that he sees go away
  clearChaos(state);
  chaos.escaped = state.time;
}

// A police car stands right at him: its body and his, or his car's, are this close.
function policeAt(state) {
  const { gap } = config.police.caught;
  const player = state.players[0];
  const body = bodyOf(state, player);
  const mine = player.driving ? typeOf(body) : null;
  const radius = mine ? mine.radius : config.walker.radius;
  const { units } = state.police;
  for (let i = 0; i < units.length; i++) {
    if (!units[i].on) continue;
    const car = state.cars[units[i].slot];
    if (Math.abs(car.y - body.y) > 2) continue;
    const theirs = typeOf(car);
    const reach = gap + theirs.radius + radius;
    for (let a = 0; a < theirs.circles.length; a++) {
      const x = car.x + Math.sin(car.heading) * theirs.circles[a];
      const z = car.z + Math.cos(car.heading) * theirs.circles[a];
      for (let b = 0; b < (mine ? mine.circles.length : 1); b++) {
        const along = mine ? mine.circles[b] : 0;
        if (Math.hypot(body.x + Math.sin(body.heading) * along - x, body.z + Math.cos(body.heading) * along - z) <= reach) return true;
      }
    }
  }
  return false;
}

// Caught: the police stay at him long enough while he hardly moves. Then he loses some coins and the stars,
// the police leave, and a moment later he sits in his car at the garage.
export function stepCaught(state, world, dt) {
  const c = config.police.caught;
  const { chaos } = state;
  if (chaos.held) {
    if (state.time - chaos.caughtAt >= c.hold) bringHome(state, world);
    return;
  }
  if (!chaos.stars) { chaos.grip = 0; return; }
  const player = state.players[0];
  const body = bodyOf(state, player);
  const slow = Math.hypot(body.vx, body.vz) < c.slow && !body.air;
  chaos.grip = slow && !state.hideout && policeAt(state) ? chaos.grip + dt : Math.max(0, chaos.grip - dt * c.drain);
  if (chaos.grip < c.time) return;
  pay(state, c.fine);
  clearChaos(state);
  chaos.held = true;
  chaos.caughtAt = state.time;
}

// He gets the car that he drove last. The golden car goes to its alley instead, and he sits in his own.
function carHome(state, world) {
  const player = state.players[0];
  const car = state.cars[player.car];
  if (!car.golden) return car;
  sendHome(car, world.secrets.golden);
  player.car = 0;
  return state.cars[0];
}

function bringHome(state, world) {
  const { room } = config.police.caught;
  const { chaos } = state;
  const player = state.players[0];
  const car = carHome(state, world);
  const { x, z, heading } = world.garage;
  const y = world.groundHeight(x, z);
  const near = (thing) => Math.hypot(thing.x - x, thing.z - z) < room;
  // The police leave, and nothing and nobody stands where he arrives.
  for (const unit of state.police.units) {
    if (unit.on) state.cars[unit.slot].on = false;
    unit.on = false;
  }
  for (const drone of state.police.drones) drone.on = false;
  for (const unit of state.police.units) unit.hits = 0;
  state.police.calm = state.police.droneCalm = 0;
  const aside = [];
  for (const other of state.cars) {
    if (other === car || !other.on || !(other.role === 'wreck' || near(other))) continue;
    if (other.golden) sendHome(other, world.secrets.golden);
    else if (other.own) aside.push(other);
    else other.on = false;
  }
  // His own cars are never taken away: they go to their places beside the garage.
  for (const own of aside) {
    const spot = freeSpot(state, world, own);
    if (spot) park(own, spot, world);
  }
  for (const person of state.people) if (near(person)) person.on = false;
  Object.assign(car, { x, y, z, heading, on: true, role: 'player', vx: 0, vy: 0, vz: 0, climb: 0, steer: 0, hit: 0, landed: 0, air: false, slip: 0, braking: false, stuck: 0 });
  Object.assign(car.prev, { x, y, z, heading, steer: 0, wheelSpin: car.wheelSpin });
  Object.assign(player, { driving: true, leaving: false, action: null, x, y, z, heading, view: heading, vx: 0, vy: 0, vz: 0, air: false, landed: 0, look: 0, rest: 99, target: -1, aiming: 0 });
  Object.assign(player.prev, { x, y, z, heading, view: heading, look: 0 });
  // What he ran over while he stopped counts nothing.
  clearChaos(state);
  chaos.smashed = state.smashed;
  chaos.held = false;
  chaos.homes += 1;
}
