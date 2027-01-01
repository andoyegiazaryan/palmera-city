// His own cars. He starts with the sports car, and a home can come with one more, see data/homes.js. Each keeps its
// own tuning. They are never lost: the ones that he is not using gather at a home of his when he comes there.
import { config } from '../config.js';
import { GARAGE } from '../data/cars.js';
import { HOMES, homeOf } from '../data/homes.js';
import { bodyOf, createCar } from '../state.js';
import { hidden } from './sight.js';
import { typeOf } from './types.js';

export function ownCarOf(state, type) {
  const { cars } = state;
  for (let i = 0; i < cars.length; i++) if (cars[i].own && cars[i].type === type) return cars[i];
  return null;
}

export const tuningOf = (state, car) => state.tunings[car.type];

// The car of this type, made when he gets it: it is not on the road until park() puts it somewhere.
export function giveCar(state, type) {
  let car = ownCarOf(state, type);
  if (car) return car;
  const tuning = state.tunings[type];
  car = createCar({ x: 0, z: 0, heading: 0 }, type, GARAGE[tuning.on.color]);
  Object.assign(car, { own: true, on: false, role: 'parked', tune: tuning.on });
  // A place in the list that nobody else has.
  let slot = state.cars.findIndex((other, i) => !other.on && !other.own && !other.golden && !state.players.some((p) => p.car === i));
  if (slot < 0) slot = state.cars.length;
  state.cars[slot] = car;
  if (!state.last.includes(type)) state.last.push(type);
  return car;
}

// Puts an own car on a place, as it was bought.
export function park(car, spot, world) {
  const { x, z, heading } = spot;
  const y = world.groundHeight(x, z);
  Object.assign(car, { x, y, z, heading, on: true, role: 'parked', vx: 0, vy: 0, vz: 0, climb: 0, steer: 0, hit: 0, landed: 0, air: false, hop: false, giant: false, grow: 0, slip: 0, braking: false, stuck: 0 });
  Object.assign(car.prev, { x, y, z, heading, steer: 0 });
}

// Would these two cars touch, if car stood on the place? The places under a roof are side by side, so length and
// width count on their own.
export function inTheWay(car, other, spot) {
  const [a, b] = [typeOf(car), typeOf(other)];
  const [dx, dz] = [other.x - spot.x, other.z - spot.z];
  const [sin, cos] = [Math.sin(spot.heading), Math.cos(spot.heading)];
  return Math.abs(dx * sin + dz * cos) < (a.length + b.length) / 2 + 0.5 && Math.abs(dx * cos - dz * sin) < a.half + b.half + 0.4;
}

// A place where no other car stands.
export function freeSpot(state, world, car, spots = world.ownSpots) {
  return spots?.find((spot) => state.cars.every((other) => other === car || !other.on || !inTheWay(car, other, spot)));
}

const standsAt = (car, spots) => spots.some((spot) => Math.hypot(car.x - spot.x, car.z - spot.z) <= config.tune.moved);
const driven = (state, car) => state.players.some((p) => p.driving && state.cars[p.car] === car);
const far = (car, body, away) => Math.hypot(car.x - body.x, car.z - body.z) >= away;

// The home of his whose door is near enough for his cars to gather, or null.
function homeNear(state, body) {
  for (let i = 0; i < HOMES.length; i++) {
    const home = HOMES[i];
    if (!state.home.owned.includes(home.id)) continue;
    if (Math.hypot(body.x - home.door.x, body.z - home.door.z) < config.home.cars.near) return home;
  }
  return null;
}

// Cars that he is not using come to this home, the last driven first, as many as it has places for.
function gather(state, world, home, body) {
  let places = home.garage;
  for (let i = 0; i < state.last.length && places > 0; i++) {
    const car = ownCarOf(state, state.last[i]);
    if (!car || driven(state, car)) continue;
    places--;
    if (car.ghost || car.air) continue;
    if (car.on && standsAt(car, home.cars)) continue;
    // It goes only when he does not see it go, and comes only far off or where he does not look.
    if (car.on && (!far(car, body, config.tune.away) || !hidden(state, world, car.x, car.z))) continue;
    const spot = freeSpot(state, world, car, home.cars);
    if (!spot || (Math.hypot(spot.x - body.x, spot.z - body.z) < config.home.cars.seen && !hidden(state, world, spot.x, spot.z))) continue;
    park(car, spot, world);
  }
}

// Far from every home of his: the sports car comes back beside the home where he sleeps, or beside the garage, and
// the cars that came with a home wait out of the city until he is at a home again.
function goBack(state, world, car, body) {
  if (!car.on || car.ghost || car.air || driven(state, car)) return;
  const sports = car.type === 'sports';
  for (let i = 0; i < HOMES.length; i++) if (state.home.owned.includes(HOMES[i].id) && standsAt(car, HOMES[i].cars)) {
    if (!sports && far(car, body, config.home.cars.gone)) car.on = false;
    return;
  }
  if (!far(car, body, sports ? config.tune.away : config.home.cars.gone) || !hidden(state, world, car.x, car.z)) return;
  if (!sports) { car.on = false; return; }
  const spots = homeOf(state.home.bed)?.cars ?? world.ownSpots;
  if (standsAt(car, spots)) return;
  const spot = freeSpot(state, world, car, spots);
  if (!spot || Math.hypot(spot.x - body.x, spot.z - body.z) < config.secrets.golden.away || !hidden(state, world, spot.x, spot.z)) return;
  park(car, spot, world);
}

export function stepOwnCars(state, world) {
  if (!world.ownSpots) return;
  const player = state.players[0];
  const body = bodyOf(state, player);
  // The one that he drives is the last driven.
  if (player.driving && body.own && state.last[0] !== body.type) {
    const at = state.last.indexOf(body.type);
    for (let i = at < 0 ? state.last.length : at; i > 0; i--) state.last[i] = state.last[i - 1];
    state.last[0] = body.type;
  }
  const home = homeNear(state, body);
  if (home) { gather(state, world, home, body); return; }
  for (let i = 0; i < state.cars.length; i++) if (state.cars[i].own) goBack(state, world, state.cars[i], body);
}
