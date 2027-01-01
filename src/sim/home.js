// A home that he can buy, see data/homes.js. He buys it at the door, goes in and out with a short fade, walks in
// its rooms, sleeps in the bed and changes at the wardrobe. While he is inside, the player stays at the door in the
// city, so the city goes on around that place, and a second walker moves in the rooms.
import { config } from '../config.js';
import { HOMES, homeOf } from '../data/homes.js';
import { ROOMS } from '../data/rooms.js';
import { createWalker } from '../state.js';
import { createGrid, findDeepest } from './collision.js';
import { freeSpot, giveCar, inTheWay, ownCarOf, park } from './owncars.js';
import { turnCamera } from './player.js';
import { sendHome } from './secrets.js';
import { stepWalker } from './walker.js';

// owned, bed: ids, kept like the coins. at: the home at whose door he stands, or in which he is. phase: off (in the
// city), wait (the rooms are not loaded yet), in, inside, sleep, out. t: seconds in it. button: what the action
// button does now: buy, enter, exit, bed, wardrobe or null. choosing: the wardrobe is open. seen: police saw him
// go in. bought, refused, slept: counted, for the picture, the sounds and saving. paid: what this window paid since
// it last wrote, see sim/progress.js.
export const createHome = () => ({
  owned: [], bed: null, at: null, phase: 'off', t: 0, button: null, choosing: false, seen: false, dozed: false,
  bought: 0, refused: 0, slept: 0, paid: [], walker: null, inner: null,
});

export const atHome = (state) => ['inside', 'sleep', 'out'].includes(state.home.phase);

// The home where he is now, or whose door he stands at.
export const currentHome = (state) => homeOf(state.home.at);
export const roomsOf = (state) => ROOMS[currentHome(state)?.rooms] ?? null;

// The rooms as the walker needs them: walls, rails and furniture are solid, the floor is flat.
const worlds = new Map();
export function roomWorld(room) {
  let world = worlds.get(room);
  if (world) return world;
  const thick = room.wall;
  const line = ([x0, z0, x1, z1]) => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: Math.abs(x1 - x0) + thick, d: Math.abs(z1 - z0) + thick });
  const box = ([x0, z0, x1, z1]) => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 });
  const solid = createGrid([...room.walls.map(line), ...room.rails.map(line), ...room.furniture.map((f) => box(f.box))], 2);
  // What the camera may not be behind.
  const high = createGrid([...room.walls.map(line), ...room.furniture.filter((f) => f.tall).map((f) => box(f.box))], 2);
  const push = { nx: 0, nz: 0, depth: 0 };
  const spot = { nx: 0, nz: 0, depth: 0 };
  world = {
    pushWalker: (x, z, radius) => (findDeepest(solid, x, z, radius, push) ? push : null),
    groundHeight: () => 0,
    ceiling: () => room.height,
    waterDepth: () => 0,
    hidesView: (x, z, radius) => findDeepest(high, x, z, radius, spot),
  };
  worlds.set(room, world);
  return world;
}

// The door at which he stands on foot, or null.
function doorAt(player) {
  const { out, along } = config.home.reach;
  for (let i = 0; i < HOMES.length; i++) {
    const { door } = HOMES[i];
    const [nx, nz] = [Math.sin(door.angle), Math.cos(door.angle)];
    const front = (player.x - door.x) * nx + (player.z - door.z) * nz;
    if (front <= 0 || front > out) continue;
    if (Math.abs((player.x - door.x) * nz - (player.z - door.z) * nx) < along) return HOMES[i];
  }
  return null;
}

// Do police see him now?
function watched(state) {
  if (!state.chaos.stars) return false;
  const player = state.players[0];
  const { units, drones } = state.police;
  for (let i = 0; i < units.length; i++) if (units[i].on && units[i].sees) return true;
  for (let i = 0; i < drones.length; i++) {
    const d = drones[i];
    if (d.on && d.down === 0 && !d.leaving && Math.hypot(d.x - player.x, d.z - player.z) < config.chaos.near) return true;
  }
  return false;
}

// A home can come with a car: it stands there at once.
function present(state, world, home) {
  const car = giveCar(state, home.car);
  park(car, freeSpot(state, world, car, home.cars) ?? home.cars[0], world);
}

function buy(state, world, home) {
  const h = state.home;
  if (h.owned.includes(home.id)) return;
  if (state.coins < home.price) { h.refused++; return; }
  state.coins -= home.price;
  h.owned.push(home.id);
  h.paid.push({ id: home.id, price: home.price });
  h.bought++;
  if (home.car) present(state, world, home);
}

function to(h, phase) {
  h.phase = phase;
  h.t = 0;
}

// input.rooms: null when every home's rooms are loaded, or the ids of those that are.
const loaded = (input, home) => input.rooms === null || input.rooms.includes(home.rooms);

// The walker stands in the hall of the rooms, and looks towards the window.
function arrive(state, input, room) {
  const h = state.home;
  const { x, z, heading } = room.entry;
  h.walker ??= { ...createWalker(0, 0, 0, 0), turned: 0, rest: 99, look: 0 };
  h.inner ??= { cars: [], players: [h.walker], cheats: state.cheats };
  const w = h.walker;
  Object.assign(w, { x, y: 0, z, heading, view: heading, vx: 0, vy: 0, vz: 0, air: false, landed: 0, jumps: input.jumps, turned: input.turned, rest: 99 });
  Object.assign(w.prev, { x, y: 0, z, heading, view: heading });
  to(h, 'inside');
}

// Out of the door again, a few steps from the house, looking along its front towards where his car would wait: so
// the camera has room behind him.
function leave(state, world, home) {
  const player = state.players[0];
  const { door } = home;
  const [nx, nz] = [Math.sin(door.angle), Math.cos(door.angle)];
  const x = door.x + nx * config.home.step;
  const z = door.z + nz * config.home.step;
  const side = Math.sign((home.cars[0].x - x) * nz - (home.cars[0].z - z) * nx) || 1;
  const heading = Math.atan2(nz * side, -nx * side);
  Object.assign(player, { x, y: world.groundHeight(x, z), z, heading, view: heading, vx: 0, vy: 0, vz: 0, air: false, landed: 0, rest: 0 });
  Object.assign(player.prev, { x: player.x, y: player.y, z: player.z, heading, view: heading });
  state.home.seen = false;
  to(state.home, 'off');
}

// He sleeps: this is his home now, and his own cars wait at it, the last driven first, as many as it has places
// for. What stands in a place goes.
function lie(state, world, home) {
  state.home.bed = home.id;
  state.home.slept++;
  for (let i = 0, place = 0; i < state.last.length && place < home.garage; i++) {
    const car = ownCarOf(state, state.last[i]);
    if (!car || car.ghost) continue;
    const spot = home.cars[place++];
    for (let n = 0; n < state.cars.length; n++) {
      const other = state.cars[n];
      if (other === car || !other.on || other.role === 'police' || !inTheWay(car, other, spot)) continue;
      if (other.golden) sendHome(other, world.secrets.golden);
      else other.on = false;
    }
    park(car, spot, world);
  }
}

function walk(state, input, room, dt) {
  const h = state.home;
  const w = h.walker;
  const p = w.prev;
  p.x = w.x; p.y = w.y; p.z = w.z; p.heading = w.heading; p.view = w.view;
  turnCamera(w, input, dt);
  stepWalker(h.inner, w, input, roomWorld(room), dt);
}

const still = {};

// Called first: the button at the door and in the rooms. Returns the input for everything else: while he is at
// home or on the way in, nothing that he holds or taps moves anything in the city.
export function stepHome(state, input, world, dt) {
  const h = state.home;
  const c = config.home;
  const player = state.players[0];
  const pressed = h.button !== null && input.actions > player.actions;
  if (pressed) player.actions = input.actions;
  const home = currentHome(state);
  if (state.chaos.held && (h.phase === 'wait' || h.phase === 'in')) to(h, 'off');

  if (h.phase === 'off') {
    if (pressed && h.button === 'buy') buy(state, world, home);
    else if (pressed && h.button === 'enter') to(h, 'wait');
  }
  if (h.phase === 'wait') {
    // He walked away, or got into a car.
    if (h.button !== 'enter') to(h, 'off');
    else if (loaded(input, home)) { h.seen = watched(state); to(h, 'in'); }
  } else if (h.phase === 'in') {
    h.t += dt;
    if (h.t >= c.fade) { h.seen ||= watched(state); arrive(state, input, ROOMS[home.rooms]); }
  } else if (h.phase === 'inside') {
    walk(state, input, ROOMS[home.rooms], dt);
    if (h.button !== 'wardrobe') h.choosing = false;
    if (pressed && h.button === 'exit') to(h, 'out');
    else if (pressed && h.button === 'bed') { h.dozed = false; to(h, 'sleep'); }
    else if (pressed && h.button === 'wardrobe') {
      h.choosing = !h.choosing;
      const w = h.walker;
      if (h.choosing) Object.assign(w, { heading: ROOMS[home.rooms].wardrobeFace, vx: 0, vz: 0 });
    }
  } else if (h.phase === 'sleep') {
    h.t += dt;
    // In the middle, while it is dark.
    if (!h.dozed && h.t >= c.sleep / 2) { h.dozed = true; lie(state, world, home); }
    if (h.t >= c.sleep) to(h, 'inside');
  } else if (h.phase === 'out') {
    h.t += dt;
    if (h.t >= c.fade) leave(state, world, home);
  }
  if (!state.chaos.stars) h.seen = false;

  if (h.phase === 'off' || h.phase === 'wait') return input;
  player.jumps = input.jumps;
  player.actions = input.actions;
  player.turned = input.turned;
  player.fires = player.taps = input.fires;
  player.swaps = input.swaps;
  return Object.assign(still, input, { moveX: 0, moveY: 0, fire: false, gas: false, brake: false, horn: false });
}

const near = (thing, [x, z]) => Math.hypot(thing.x - x, thing.z - z) < config.home.spot;

// Called when everybody has moved: what does the action button do now? A tap in the next step does what it showed.
// Beside a car that he can take, "get in" comes before the door.
export function offerHome(state) {
  const h = state.home;
  const player = state.players[0];
  let button = null;
  if (h.phase === 'off' || h.phase === 'wait') {
    const home = !player.driving && player.action !== 'enter' && player.down < 0 && !state.chaos.held ? doorAt(player) : null;
    h.at = home?.id ?? null;
    if (home) button = h.owned.includes(home.id) ? 'enter' : 'buy';
    if (button) player.action = 'home';
  } else {
    if (h.phase === 'inside') {
      const { spots } = roomsOf(state);
      if (near(h.walker, spots.exit)) button = 'exit';
      else if (near(h.walker, spots.bed)) button = 'bed';
      else if (near(h.walker, spots.wardrobe)) button = 'wardrobe';
    }
    player.action = button ? 'home' : null;
  }
  h.button = button;
}
