// The garage: the car stands at the door, the door rolls up, the car drives in by itself, the player chooses, the
// car drives out and the door closes. While the game moves the car it is a ghost: nothing pushes it. The house
// stays solid, the car is put inside it. His own car gets everything there, see data/tuning.js. Another car gets
// a color, and drives out at once.
import { config } from '../config.js';
import { GARAGE } from '../data/cars.js';
import { homeOf } from '../data/homes.js';
import { CHOICES, PARTS, STRIPE_COLORS } from '../data/tuning.js';
import { canHave, createTuning, owns, priceOfChoice } from './tuning.js';
import { bodyOf } from '../state.js';
import { hidden } from './sight.js';
import { typeOf } from './types.js';

// phase: off, open, in, choose, out, close. door: 0 closed, 1 open. from: where the car stood. way: 1 nose first,
// -1 backwards. old: the paint of another car before. mine: it is his own car. part: which icon is open, as a
// place in PARTS. pick: the choice he touched there, or -1. draft: what his own car shows while he tries. bought,
// refused, honks (a horn that he touched): counted, for the sounds and the shaking coin. picks, tones, parts, buys, leaves: how much of the counted
// input was used. since: bought as it was when he drove in. homes: how often the police had brought him home then.
export const createGarage = () => ({
  phase: 'off', t: 0, door: 0, ready: false, car: 0, from: null, way: 1, seconds: 0, old: 0, mine: false, part: 0, pick: -1,
  draft: createTuning().on,
  since: 0, bought: 0, refused: 0, honks: 0, picks: 0, tones: 0, parts: 0, buys: 0, leaves: 0, homes: 0,
  // there: the golden car stands at the door. gold: how often it did, for the sign that it cannot be painted.
  there: false, gold: 0,
});

// The player does not drive: the game shows the garage.
export const inGarage = (state) => ['open', 'in', 'choose', 'out'].includes(state.garage.phase);

// What the choice that he touched costs. What he has already costs nothing, and so does the first new color.
export function priceOf(state) {
  const { pick, old, mine, part } = state.garage;
  if (pick < 0) return 0;
  if (mine) return priceOfChoice(state.tuning, PARTS[part], pick, state.freeColorUsed);
  return GARAGE[pick] === old || !state.freeColorUsed ? 0 : config.garage.prices.color;
}

// His car stands still in front of the door, and the police are not after him.
function atDoor(state, world) {
  const c = config.garage;
  const player = state.players[0];
  const car = state.cars[player.car];
  const door = world.paintDoor;
  if (!door || !player.driving || player.leaving || state.chaos.stars || state.chaos.held || car.air) return false;
  if (Math.hypot(car.vx, car.vz) > c.slow) return false;
  const [nx, nz] = [Math.sin(door.angle), Math.cos(door.angle)];
  const out = (car.x - door.x) * nx + (car.z - door.z) * nz;
  const along = (car.x - door.x) * nz - (car.z - door.z) * nx;
  return out > 0 && out < c.reach.out && Math.abs(along) < c.reach.along;
}

// The way in is a curve from where the car stands, in the direction it points, to straight through the door.
// u: 0 to 1. Gives the place and the direction of the curve.
function curve(state, world, u) {
  const c = config.garage;
  const { from, way } = state.garage;
  const door = world.paintDoor;
  const [nx, nz] = [Math.sin(door.angle), Math.cos(door.angle)];
  const end = [door.x - nx * c.inside, door.z - nz * c.inside];
  const p = [
    [from.x, from.z],
    [from.x + Math.sin(from.heading) * way * c.turn, from.z + Math.cos(from.heading) * way * c.turn],
    [end[0] + nx * (c.inside + c.turn), end[1] + nz * (c.inside + c.turn)],
    end,
  ];
  const v = 1 - u;
  const at = (i) => v * v * v * p[0][i] + 3 * v * v * u * p[1][i] + 3 * v * u * u * p[2][i] + u * u * u * p[3][i];
  const to = (i) => v * v * (p[1][i] - p[0][i]) + 2 * v * u * (p[2][i] - p[1][i]) + u * u * (p[3][i] - p[2][i]);
  return { x: at(0), z: at(1), dx: to(0), dz: to(1) };
}

// Puts the car on the curve. u: 0 outside, 1 inside.
function place(state, world, u, dt) {
  const car = state.cars[state.garage.car];
  const { way } = state.garage;
  const at = curve(state, world, u);
  const heading = Math.atan2(at.dx * way, at.dz * way);
  const [mx, mz] = [at.x - car.x, at.z - car.z];
  const turn = Math.atan2(Math.sin(heading - car.heading), Math.cos(heading - car.heading));
  // Speed and wheels, for the picture and the engine.
  car.vx = mx / dt;
  car.vz = mz / dt;
  car.wheelSpin += (mx * Math.sin(heading) + mz * Math.cos(heading)) / typeOf(car).wheel;
  car.steer = Math.max(-0.5, Math.min(0.5, turn / dt / 3));
  car.x = at.x;
  car.z = at.z;
  car.heading += turn;
  car.y += (world.groundHeight(at.x, at.z) - car.y) * Math.min(1, dt * 12);
}

const soft = (u) => u * u * (3 - 2 * u);

function enter(state, world) {
  const c = config.garage;
  const g = state.garage;
  g.car = state.players[0].car;
  const car = state.cars[g.car];
  g.from = { x: car.x, z: car.z, heading: car.heading };
  g.old = car.paint;
  g.homes = state.chaos.homes;
  g.since = g.bought;
  g.mine = Boolean(car.own);
  g.part = 0;
  g.pick = -1;
  if (g.mine) {
    Object.assign(g.draft, state.tuning.on);
    car.tune = g.draft;
  }
  g.phase = 'open';
  g.t = 0;
  // Nose first when the door is ahead of it, backwards when it points away.
  const door = world.paintDoor;
  g.way = (door.x - car.x) * Math.sin(car.heading) + (door.z - car.z) * Math.cos(car.heading) >= 0 ? 1 : -1;
  let length = 0;
  let last = curve(state, world, 0);
  for (let i = 1; i <= 16; i++) {
    const next = curve(state, world, i / 16);
    length += Math.hypot(next.x - last.x, next.z - last.z);
    last = next;
  }
  g.seconds = Math.max(c.least, length / c.speed);
  car.ghost = true;
  car.vx = car.vy = car.vz = car.steer = 0;
}

function go(g, phase) {
  g.phase = phase;
  g.t = 0;
}

// Gives back what was there before he began to try.
function back(state, car) {
  const g = state.garage;
  if (!g.mine) { car.paint = g.old; return; }
  Object.assign(g.draft, state.tuning.on);
  car.paint = GARAGE[state.tuning.on.color];
}

// He is done: the car wears what is his.
function drive(state, car) {
  if (state.garage.mine) car.tune = state.tuning.on;
  go(state.garage, 'out');
}

// The car shows a choice as soon as he touches it.
function tried(state, input, car) {
  const g = state.garage;
  if (g.mine && input.parts > g.parts && PARTS[input.part] && input.part !== g.part) {
    back(state, car);
    g.part = input.part;
    g.pick = -1;
  }
  const part = PARTS[g.part];
  if (input.picks > g.picks && input.pick >= 0 && input.pick < CHOICES[part]) {
    // A level that is too high for now is refused.
    if (g.mine && !canHave(state.tuning, part, input.pick)) g.refused++;
    else {
      g.pick = input.pick;
      if (g.mine) g.draft[part] = g.pick;
      if (part === 'color') car.paint = GARAGE[g.pick];
      if (part === 'horn') g.honks++;                 // every touch is heard
    }
  }
  if (g.mine && part === 'stripes' && input.tones > g.tones && STRIPE_COLORS[input.tone]) {
    g.draft.stripeColor = input.tone;
    // A color without a stripe would show nothing.
    if (!g.draft.stripes) g.draft.stripes = 1;
    g.pick = g.draft.stripes;
  }
}

// The check: what he sees becomes his. True when there was something to do.
function buy(state) {
  const g = state.garage;
  const { on, own, bought } = state.tuning;
  const part = PARTS[g.part];
  const choice = g.draft[part];
  if (choice === on[part] && (part !== 'stripes' || g.draft.stripeColor === on.stripeColor)) return false;
  const had = owns(state.tuning, part, choice);
  const price = priceOfChoice(state.tuning, part, choice, state.freeColorUsed);
  if (price > state.coins) {
    g.refused++;
    return true;
  }
  if (!had) {
    state.coins -= price;
    own[part] |= 1 << choice;
    if (price) bought.push({ part, choice, price });
    if (part === 'color') state.freeColorUsed = true;
  }
  on[part] = choice;
  if (part === 'stripes') on.stripeColor = g.draft.stripeColor;
  g.bought++;
  return true;
}

// The cross leaves, and gives back what he only tried. The check keeps what he sees: on his own car he stays for
// more, and a check with nothing new drives out. Another car drives out at once.
function choose(state, input) {
  const g = state.garage;
  const car = state.cars[g.car];
  tried(state, input, car);
  if (input.leaves > g.leaves || state.chaos.stars) {
    back(state, car);
    drive(state, car);
    return;
  }
  if (input.buys <= g.buys) return;
  if (g.mine) {
    if (!buy(state)) drive(state, car);
    return;
  }
  if (g.pick < 0) return;
  const price = priceOf(state);
  if (price > state.coins) {
    g.refused++;
    return;
  }
  if (car.paint !== g.old) {
    state.coins -= price;
    state.freeColorUsed = true;
    g.bought++;
  }
  drive(state, car);
}

export function stepGarage(state, input, world, dt) {
  const c = config.garage;
  const g = state.garage;
  const player = state.players[0];
  if (g.phase === 'off') {
    const there = atDoor(state, world);
    // The golden car stays as it is: there is only a sign, and it costs nothing.
    const golden = there && Boolean(state.cars[player.car].golden);
    if (golden && !g.there) g.gold++;
    g.there = golden;
    g.ready = there && !golden;
    // The button of getting out is the paint can here.
    if (g.ready && input.actions > player.actions) {
      player.actions = input.actions;
      g.ready = false;
      enter(state, world);
    }
  } else {
    const car = state.cars[g.car];
    const p = car.prev;
    g.t += dt;
    // Caught while he is here. It cannot happen as the game is now, but it must never keep him in: the police
    // take him home, and the garage only closes.
    if (g.phase !== 'close' && (state.chaos.held || state.chaos.homes !== g.homes)) {
      if (g.phase === 'choose') back(state, car);
      if (g.mine) car.tune = state.tuning.on;
      car.ghost = false;
      go(g, 'close');
    }
    if (g.phase !== 'close') {
      p.x = car.x; p.y = car.y; p.z = car.z; p.heading = car.heading; p.steer = car.steer; p.wheelSpin = car.wheelSpin;
      player.actions = input.actions;                  // pressed here, it does nothing
    }
    if (g.phase === 'open') {
      g.door = Math.min(1, g.t / c.open);
      if (g.door === 1) go(g, 'in');
    } else if (g.phase === 'in') {
      place(state, world, soft(Math.min(1, g.t / g.seconds)), dt);
      if (g.t >= g.seconds) { car.vx = car.vz = car.steer = 0; go(g, 'choose'); }
    } else if (g.phase === 'choose') choose(state, input);
    else if (g.phase === 'out') {
      place(state, world, 1 - soft(Math.min(1, g.t / g.seconds)), dt);
      if (g.t >= g.seconds) {
        car.vx = car.vz = car.steer = 0;
        car.ghost = false;
        go(g, 'close');
      }
    } else {
      g.door = Math.max(0, 1 - g.t / c.open);
      if (g.door === 0) go(g, 'off');
    }
  }
  g.picks = input.picks;
  g.tones = input.tones;
  g.parts = input.parts;
  g.buys = input.buys;
  g.leaves = input.leaves;
}

// Puts his own car on its place beside the garage, as it was bought.
export function park(car, spot, world) {
  const { x, z, heading } = spot;
  const y = world.groundHeight(x, z);
  Object.assign(car, { x, y, z, heading, on: true, role: 'parked', vx: 0, vy: 0, vz: 0, climb: 0, steer: 0, hit: 0, landed: 0, air: false, hop: false, giant: false, grow: 0, slip: 0, braking: false, stuck: 0 });
  Object.assign(car.prev, { x, y, z, heading, steer: 0 });
}

// A place beside the garage where no other car stands.
export function freeSpot(state, world, car, spots = world.ownSpots) {
  return spots?.find((spot) => state.cars.every((other) => other === car || !other.on || Math.hypot(other.x - spot.x, other.z - spot.z) > typeOf(car).length + 1));
}

// He must not lose what he paid for: when he has left his car far away and does not see it, it comes back.
export function stepOwnCar(state, world) {
  const car = state.cars[0];
  if (!car.own || car.ghost || car.air || !world.ownSpots) return;
  const { away, moved } = config.tune;
  // Beside his home when he has slept in one, beside the garage until then.
  const spots = homeOf(state.home.bed)?.cars ?? world.ownSpots;
  if (spots.some((spot) => Math.hypot(car.x - spot.x, car.z - spot.z) <= moved)) return;
  if (state.players.some((p) => p.driving && state.cars[p.car] === car)) return;
  const body = bodyOf(state, state.players[0]);
  if (Math.hypot(car.x - body.x, car.z - body.z) < away) return;
  const spot = freeSpot(state, world, car, spots);
  if (!spot || Math.hypot(spot.x - body.x, spot.z - body.z) < config.secrets.golden.away) return;
  if (!hidden(state, world, car.x, car.z) || !hidden(state, world, spot.x, spot.z)) return;
  park(car, spot, world);
}
