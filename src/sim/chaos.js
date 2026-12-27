// Chaos points, stars and escape. Points come from what the player does: things that he smashes, cars that he
// bumps or shoots, and police that he shoots. Crashes that others cause count nothing.
import { config } from '../config.js';
import { bodyOf } from '../state.js';

// since: when the first star came. armed: the escape can start. away: seconds without police nearby.
// smashed: how many smashed things are counted already. escaped: when the player got away last.
export const createChaos = () => ({ points: 0, stars: 0, since: 0, armed: false, away: 0, smashed: 0, escaped: -99 });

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
  Object.assign(state.chaos, { points: 0, stars: 0, armed: false, away: 0 });
}

// A car was bumped or shot.
export function hitCar(state, car) {
  if (state.time - car.scored < config.chaos.again) return;
  car.scored = state.time;
  addChaos(state, config.chaos.car);
}

// A police car was shot. damage: in hits of the paint blaster. One car gives points only for the hits it can take.
export function hitPolice(state, car, damage) {
  const { units } = state.police;
  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    if (!unit.on || state.cars[unit.slot] !== car) continue;
    const counted = Math.min(damage, config.police.hits - unit.hits);
    if (counted <= 0) return;
    unit.hits += counted;
    addChaos(state, counted);
  }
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
  const body = bodyOf(state, state.players[0]);
  const { units } = state.police;
  for (let i = 0; i < units.length; i++) {
    if (!units[i].on) continue;
    const car = state.cars[units[i].slot];
    if (Math.hypot(car.x - body.x, car.z - body.z) < config.chaos.near) return true;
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
  clearChaos(state);
  chaos.escaped = state.time;
}
