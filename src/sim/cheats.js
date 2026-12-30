// The codes of the phone, see data/cheats.js: super jump, the giant car and "no stars".
import { config } from '../config.js';
import { CHEATS } from '../data/cheats.js';
import { clearChaos } from './chaos.js';
import { findDeepest } from './collision.js';
import { carType, giantType, typeOf } from './types.js';

// jump, giant: the code is on. hop: the get-out button makes the car jump, because it is driving. hops, grown,
// shrunk: counted, for the sounds. check: super jump was switched off, so nobody may be left behind a wall.
// rescues, homes: to notice when the game has put his car somewhere else.
export const createCheats = () => ({ jump: false, giant: false, hop: false, hops: 0, grown: 0, shrunk: 0, check: false, rescues: 0, homes: 0 });

// The longest code there is, for the keypad.
export const codeLength = () => Math.max(...Object.keys(CHEATS).map((code) => code.length));

// A code was typed on the phone. Returns what it did, or null when there is no such code.
export function dial(state, code) {
  if (!Object.hasOwn(CHEATS, code)) return null;
  const effect = CHEATS[code];
  const { cheats } = state;
  if (effect === 'calm') {
    clearChaos(state);
    state.chaos.smashed = state.smashed;      // what was just smashed brings no star back
  } else {
    cheats[effect] = !cheats[effect];
    if (effect === 'jump') cheats.check = !cheats.jump;
  }
  return effect;
}

// The car of the player leaves the ground. It passes over walls and hedges that are lower than it flies.
export function hopCar(state, car) {
  car.air = true;
  car.hop = true;
  car.vy = config.cheats.jump.car;
  car.climb = 0;
  state.cheats.hops++;
}

export function stepCheats(state, world, dt) {
  grow(state, world, dt);
  if (state.cheats.check) free(state, world);
}

// Called when everybody has moved: does the button of getting out show "jump"? A tap in the next step does what it
// showed. The paint can at the garage door and the pizza at the shop come first, see sim/mission.js.
export function offerHop(state) {
  const { cheats } = state;
  const player = state.players[0];
  const car = state.cars[player.car];
  const [start, stop] = config.cheats.jump.moving;
  const speed = Math.hypot(car.vx, car.vz);
  // Two speeds, so the button does not change back and forth.
  cheats.hop = cheats.jump && player.driving && !player.leaving && !car.ghost && !state.garage.ready && !state.mission.ready
    && (car.air ? cheats.hop : speed > (cheats.hop ? stop : start));
}

// Only one car is giant: the one that he drives, or drove last. It is small while the garage has it.
function grow(state, world, dt) {
  const { cheats, garage } = state;
  const mine = state.players[0].car;
  const car = state.cars[mine];
  const inGarage = garage.phase !== 'off' && garage.phase !== 'close' && garage.car === mine;
  const wanted = cheats.giant && !inGarage && car.on && !state.chaos.held;
  for (let i = 0; i < state.cars.length; i++) {
    const other = state.cars[i];
    if (other.giant && (i !== mine || !wanted)) { other.giant = false; cheats.shrunk++; }
  }
  // Put somewhere else by the game: after being stuck, or caught. There must be room for it there too.
  if (car.giant && (car.rescues !== cheats.rescues || state.chaos.homes !== cheats.homes)) {
    const spot = roomFor(world, car, typeOf(car));
    if (spot) move(car, spot);
    else car.giant = false;
  }
  cheats.rescues = car.rescues;
  cheats.homes = state.chaos.homes;
  if (wanted && !car.giant && !car.air) {
    // No room here, between walls or posts: it moves first, to the nearest free place.
    const spot = roomFor(world, car, giantType(car.type));
    if (spot) {
      if (spot.x !== car.x || spot.z !== car.z) move(car, spot);
      car.giant = true;
      cheats.grown++;
    }
  }
  const step = dt / config.cheats.giant.seconds;
  for (let i = 0; i < state.cars.length; i++) {
    const other = state.cars[i];
    const size = other.giant ? 1 : 0;
    if (other.grow !== size) other.grow = size ? Math.min(1, other.grow + step) : Math.max(0, other.grow - step);
  }
}

const contact = { nx: 0, nz: 0, depth: 0 };

// True when a car of this type stands free here: no wall, post or tree inside its bumpers. y: how high it is, so
// that the house under a car on the roof is no wall.
export function hasRoom(world, type, x, z, heading, y = 0) {
  const car = { x, y, z };
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  for (let i = 0; i < type.circles.length; i++) {
    const cx = x + sin * type.circles[i];
    const cz = z + cos * type.circles[i];
    if (findDeepest(world.grid, cx, cz, type.radius, contact, world.wallHeight(car, cx, cz))) return false;
  }
  return true;
}

// Where a car of this type can stand: here, a few steps from here, or on the nearest road.
function roomFor(world, car, type) {
  const { x, y, z, heading } = car;
  const free = (px, pz, h, up = y) => (hasRoom(world, type, px, pz, h, up) ? { x: px, y: up, z: pz, heading: h } : null);
  let spot = free(x, z, heading);
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  for (let d = 0.6; !spot && d <= 3; d += 0.6) {
    // Right and left first: it is wider now, mostly that is all.
    spot = free(x - cos * d, z + sin * d, heading) ?? free(x + cos * d, z - sin * d, heading) ?? free(x + sin * d, z + cos * d, heading) ?? free(x - sin * d, z - cos * d, heading);
  }
  if (spot) return spot;
  const road = world.nearestRoad(x, z, heading);
  const [rs, rc] = [Math.sin(road.heading), Math.cos(road.heading)];
  for (let d = 0; !spot && d <= 36; d += 4) spot = free(road.x + rs * d, road.z + rc * d, road.heading, road.y) ?? free(road.x - rs * d, road.z - rc * d, road.heading, road.y);
  return spot;
}

function move(thing, spot) {
  // Far enough that the camera should not fly there through the houses: as after being stuck.
  if (thing.rescues !== undefined && Math.hypot(spot.x - thing.x, spot.z - thing.z) > 4) thing.rescues++;
  Object.assign(thing, { x: spot.x, z: spot.z, heading: spot.heading, vx: 0, vz: 0, steer: 0 });
  if (spot.y !== undefined) thing.y = thing.prev.y = spot.y;
  Object.assign(thing.prev, { x: thing.x, z: thing.z, heading: thing.heading, steer: 0 });
}

// Super jump is off now. Whoever can only get out by jumping is put on the nearest road.
function free(state, world) {
  const { cheats } = state;
  const player = state.players[0];
  const car = state.cars[player.car];
  if (car.air || (!player.driving && player.air)) return;           // first he lands
  cheats.check = false;
  const toRoad = (thing) => {
    const road = world.nearestRoad(thing.x, thing.z, thing.heading);
    thing.y = thing.prev.y = road.y;
    return road;
  };
  if (car.on && penned(world, car.x, car.z, typeOf(car).radius, 1, 0, car.y)) move(car, toRoad(car));
  // On foot, what a normal jump clears does not keep him.
  const { jump, gravity } = config.walker;
  const hop = (jump * jump) / (2 * gravity) - 0.1;
  if (!player.driving && penned(world, player.x, player.z, config.walker.radius, 0.7, hop, player.y)) {
    const road = toRoad(player);
    Object.assign(player, { x: road.x, z: road.z, vx: 0, vz: 0 });
    Object.assign(player.prev, { x: road.x, z: road.z });
  }
}

// True when there is no way from here to anywhere far off. It looks at the ground in steps of cell meters.
// radius: of who wants to get out. over: how high he gets over things without the code. y: how high he is now.
export function penned(world, x, z, radius, cell, over = 0, y = undefined) {
  const reach = Math.ceil(config.cheats.jump.penned / cell);
  const side = reach * 2 + 1;
  const seen = new Uint8Array(side * side);
  const queue = [[reach, reach, world.groundHeight(x, z, y)]];
  seen[reach * side + reach] = 1;
  while (queue.length) {
    const [i, j, ground] = queue.pop();
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [a, b] = [i + di, j + dj];
      if (a < 0 || b < 0 || a >= side || b >= side) return false;
      if (seen[a * side + b]) continue;
      seen[a * side + b] = 1;
      const [px, pz] = [x + (a - reach) * cell, z + (b - reach) * cell];
      const height = world.groundHeight(px, pz, ground);
      if (height - ground >= config.walker.step || world.pushWalker(px, pz, radius, height + over)) continue;
      queue.push([a, b, height]);
    }
  }
  return true;
}
