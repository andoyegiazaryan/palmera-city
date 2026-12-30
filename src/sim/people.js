// People on the street. They walk like the player does, with an input that is made here.
// Nobody can hurt them: they jump away from cars.
import { config } from '../config.js';
import { LOOKS } from '../data/people.js';
import { bodyOf, createWalker } from '../state.js';
import { random } from './random.js';
import { standsStill } from './react.js';
import { hidden } from './sight.js';
import { typeOf } from './types.js';
import { distanceToCar, stepWalker } from './walker.js';

const steps = { moveX: 0, moveY: 0, jumps: 0 };

export function stepPeople(state, input, world, dt) {
  const { crowd } = state;
  crowd.wait -= dt;
  if (crowd.wait <= 0) {
    crowd.wait = config.people.every;
    comeAndGo(state, input, world);
  }
  for (let i = 0; i < state.people.length; i++) {
    const p = state.people[i];
    if (!p.on) continue;
    Object.assign(p.prev, { x: p.x, y: p.y, z: p.z, heading: p.heading });
    decide(state, p, world, dt);
    stepWalker(state, p, steps, world, dt);
    keepApart(state, p, dt);
    escape(state, p, world);
  }
}

function comeAndGo(state, input, world) {
  const c = config.people;
  const { x, z } = bodyOf(state, state.players[0]);
  let count = 0;
  for (const p of state.people) {
    if (!p.on) continue;
    if (p.waiting) { count++; continue; }                        // he stays, however far the player is
    const d = Math.hypot(p.x - x, p.z - z);
    if (d > c.far + 25 || ((d > c.leave || count >= input.people) && hidden(state, world, p.x, p.z, 0.5))) p.on = false;
    else count++;
  }
  if (count >= input.people) return;
  findNear(world, x, z);
  for (let i = 0; i < (state.time < 1 ? 90 : 24) && count < input.people; i++) if (appear(state, input, world, x, z)) count++;
}

// The sidewalks where somebody could come, so a big city does not have emptier streets than a small one.
const near = [];
function findNear(world, x, z) {
  const { points, ways } = world.paths;
  const reach = config.people.far + 18;
  near.length = 0;
  for (let i = 0; i < ways.length; i++) {
    if (ways[i].street) continue;
    const a = points[ways[i].from];
    const b = points[ways[i].to];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    if (Math.hypot(a.x + dx * t - x, a.z + dz * t - z) < reach) near.push(i);
  }
}

function appear(state, input, world, x, z) {
  const c = config.people;
  const { points, ways } = world.paths;
  if (!near.length) return false;
  const number = near[Math.floor(random(state) * near.length)];
  const way = ways[number];
  const [a, b] = [points[way.from], points[way.to]];
  const t = random(state);
  const px = a.x + (b.x - a.x) * t;
  const pz = a.z + (b.z - a.z) * t;
  const d = Math.hypot(px - x, pz - z);
  if (state.time < 1 ? d < 14 || d > c.leave : d < c.appear || d > c.far + 18) return false;
  if (state.time >= 1 && d < c.far && !hidden(state, world, px, pz, 0.5)) return false;
  if (world.pushWalker(px, pz, 0.5, config.world.curb)) return false;
  const used = (look) => state.people.filter((p) => p.on && p.look === look).length;
  let best = null;
  const start = Math.floor(random(state) * LOOKS.length);
  for (let i = 0; i < LOOKS.length; i++) {
    const look = LOOKS[(start + i) % LOOKS.length].id;
    if (input.looks && !input.looks[look]) continue;
    if (best === null || used(look) < used(best)) best = look;
  }
  if (best === null) return false;
  let slot = state.people.findIndex((p) => !p.on);
  if (slot < 0) slot = state.people.push(null) - 1;
  const heading = Math.atan2(b.x - a.x, b.z - a.z);
  const y = world.groundHeight(px, pz);
  state.people[slot] = { ...createWalker(px, y, pz, heading), on: true, look: best, way: number, pace: c.pace[0] + random(state) * (c.pace[1] - c.pace[0]), beside: (random(state) - 0.5) * 1.6, flee: 0, fleeX: 0, fleeZ: 0, still: 0, tries: 0, turn: 0, turnFor: 0 };
  return true;
}

// Writes the steps of one person: walk on, wait at the curb, or run away.
function decide(state, p, world, dt) {
  const c = config.people;
  const { points, ways } = world.paths;
  steps.moveX = steps.moveY = 0;
  steps.jumps = p.jumps;
  const car = danger(state, p);
  if (car && !p.air && p.flee < c.flee - c.again) leap(state, p, car, world);
  if (p.flee > 0) {
    p.flee -= dt;
    // Runs a little, then stands and looks at the car.
    if (p.flee > c.look) { p.view = Math.atan2(p.fleeX, p.fleeZ); steps.moveY = 1; }
    else turnTo(p, Math.atan2(-p.fleeX, -p.fleeZ), dt);
    return;
  }
  if (standsStill(p, dt)) return;
  if (p.waiting) { wait(state, p, dt); return; }

  let way = ways[p.way];
  let to = points[way.to];
  const from = points[way.from];
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  const dx = (to.x - from.x) / length;
  const dz = (to.z - from.z) / length;
  const left = (to.x - p.x) * dx + (to.z - p.z) * dz;
  if (left < 0.6) {
    // Another way, but not back.
    const { out } = to;
    let next = out[Math.floor(random(state) * out.length)];
    if (ways[next].to === way.from && out.length > 1) next = out[(out.indexOf(next) + 1) % out.length];
    p.way = next;
    way = ways[next];
    to = points[way.to];
    return;
  }
  if (way.street && length - left < 1.2 && !streetIsClear(state, p, from, to)) return;       // waits at the curb
  // Everybody keeps a little to one side, so they do not walk in one line.
  const beside = way.street ? p.beside * 0.6 : p.beside;
  const ahead = Math.min(left, 3);
  const tx = p.x + dx * ahead;
  const tz = p.z + dz * ahead;
  const off = (tx - from.x) * -dz + (tz - from.z) * dx - beside;
  let wanted = Math.atan2(tx + dz * off - p.x, tz - dx * off - p.z);
  // Something is in the way: walk around it. Still no way: turn back.
  const moving = Math.hypot(p.vx, p.vz) > 0.5;
  p.still = moving ? Math.max(0, p.still - dt * 2) : p.still + dt;
  p.tries = moving ? Math.max(0, p.tries - dt * 0.3) : p.tries;
  if (p.turnFor > 0) { p.turnFor -= dt; wanted += p.turn; }
  else if (p.still > 0.35) {
    p.turn = p.turn > 0 ? -1.15 : 1.15;
    p.turnFor = 0.8;
    p.tries++;
    p.still = 0;
    if (p.tries > 5) { p.tries = 0; p.way = ways.findIndex((w) => w.from === way.to && w.to === way.from); }
  }
  p.view = wanted;
  steps.moveY = (way.street ? 1.15 : 1) * p.pace;
}

// The one who waits for a pizza is one of the people: he jumps away from cars, dances when painted, and then goes
// back to his place. He looks at the player when that one comes near.
function wait(state, p, dt) {
  const { home } = p;
  if (Math.hypot(home.x - p.x, home.z - p.z) > 0.35) {
    p.view = Math.atan2(home.x - p.x, home.z - p.z);
    steps.moveY = 0.5;
    return;
  }
  const body = bodyOf(state, state.players[0]);
  const near = Math.hypot(body.x - p.x, body.z - p.z) < 25;
  turnTo(p, near ? Math.atan2(body.x - p.x, body.z - p.z) : home.heading, dt);
}

// Puts the person who waits for a pizza at this place. A look that is loaded is taken.
export function addWaiter(state, input, world, { x, z, heading }) {
  const ready = LOOKS.filter((look) => !input.looks || input.looks[look.id]);
  const look = (ready.length ? ready : LOOKS)[Math.floor(random(state.mission) * (ready.length || LOOKS.length))].id;
  // Afterwards he walks on along the nearest sidewalk.
  const { points, ways } = world.paths;
  let way = 0;
  let best = Infinity;
  for (let i = 0; i < ways.length; i++) {
    if (ways[i].street) continue;
    const a = points[ways[i].from];
    const b = points[ways[i].to];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    const d = Math.hypot(a.x + dx * t - x, a.z + dz * t - z);
    if (d < best) { best = d; way = i; }
  }
  const person = {
    ...createWalker(x, world.groundHeight(x, z), z, heading), on: true, look, way, pace: config.people.pace[0], beside: 0.5,
    flee: 0, fleeX: 0, fleeZ: 0, still: 0, tries: 0, turn: 0, turnFor: 0, waiting: true, home: { x, z, heading },
  };
  const slot = state.people.findIndex((p) => !p.on);
  if (slot < 0) state.people.push(person);
  else state.people[slot] = person;
  return person;
}

// He goes back to being somebody on the street. glad: seconds that he dances first.
export function releaseWaiter(person, glad = 0) {
  if (!person) return;
  person.waiting = false;
  if (glad) person.dance = glad;
}

function turnTo(p, heading, dt) {
  const turn = heading - p.heading;
  p.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, 6 * dt);
}

// The first car that will come too close in a moment.
export function danger(state, p) {
  const c = config.people;
  for (let i = 0; i < state.cars.length; i++) {
    const car = state.cars[i];
    if (!car.on || Math.abs(car.y - p.y) > 2) continue;          // one on the roof is no danger
    const speed = Math.hypot(car.vx, car.vz);
    if (speed < c.fast) continue;
    const dx = p.x - car.x;
    const dz = p.z - car.z;
    const along = (dx * car.vx + dz * car.vz) / speed;
    const type = typeOf(car);
    if (along < -type.reach || along > type.reach + speed * c.warning) continue;
    if (Math.abs(dx * car.vz - dz * car.vx) / speed < type.half + c.space) return car;
  }
  return null;
}

export function leap(state, p, car, world) {
  const c = config.people;
  const speed = Math.hypot(car.vx, car.vz);
  // Sideways, away from the way of the car. To the other side when a wall is there.
  let nx = car.vz / speed;
  let nz = -car.vx / speed;
  if ((p.x - car.x) * nx + (p.z - car.z) * nz < 0) { nx = -nx; nz = -nz; }
  const feet = p.y + 0.4;
  if (world.pushWalker(p.x + nx * 1.6, p.z + nz * 1.6, 0.3, feet) && !world.pushWalker(p.x - nx * 1.6, p.z - nz * 1.6, 0.3, feet)) { nx = -nx; nz = -nz; }
  Object.assign(p, { flee: c.flee, fleeX: nx, fleeZ: nz, vx: nx * c.leap, vz: nz * c.leap, vy: c.up, air: true, heading: Math.atan2(nx, nz), still: 0, turnFor: 0 });
}

const streetIsClear = (state, p, from, to) => {
  const x = (from.x + to.x) / 2;
  const z = (from.z + to.z) / 2;
  for (const car of state.cars) {
    if (!car.on) continue;
    const speed = Math.hypot(car.vx, car.vz);
    const dx = x - car.x;
    const dz = z - car.z;
    if (Math.hypot(dx, dz) < 9) return false;
    if (speed < 2) continue;
    const along = (dx * car.vx + dz * car.vz) / speed;
    if (along > 0 && along < speed * 2.6 + 6 && Math.abs(dx * car.vz - dz * car.vx) / speed < 11) return false;
  }
  return true;
};

// People step aside for the player and for each other.
function keepApart(state, p, dt) {
  const aside = (x, z, room) => {
    const dx = p.x - x;
    const dz = p.z - z;
    const d = Math.hypot(dx, dz);
    if (d >= room || d < 1e-6) return;
    const push = Math.min(room - d, 3 * dt);
    p.x += (dx / d) * push;
    p.z += (dz / d) * push;
  };
  for (const player of state.players) if (!player.driving && Math.abs(player.y - p.y) < 1.5) aside(player.x, player.z, 0.62);
  for (const other of state.people) if (other !== p && other.on) aside(other.x, other.z, 0.6);
}

// The last way out: whoever is still inside a car stands next to it or behind it.
function escape(state, p, world) {
  for (const car of state.cars) {
    const type = typeOf(car);
    if (!car.on || Math.abs(car.x - p.x) > type.reach + 1 || Math.abs(car.z - p.z) > type.reach + 1) continue;
    if (p.y > car.y + type.height || p.y < car.y - 2 || distanceToCar(car, p.x, p.z) > 0.12) continue;
    const sin = Math.sin(car.heading);
    const cos = Math.cos(car.heading);
    const along = Math.max(-type.reach, Math.min(type.reach, (p.x - car.x) * sin + (p.z - car.z) * cos));
    const side = (p.x - car.x) * cos - (p.z - car.z) * sin < 0 ? -1 : 1;
    const out = type.half + 0.45;
    const back = -Math.sign(car.vx * sin + car.vz * cos || 1) * (type.reach + 0.6);
    for (const [across, a] of [[side * out, along], [-side * out, along], [0, back], [0, -back]]) {
      const x = car.x + cos * across + sin * a;
      const z = car.z - sin * across + cos * a;
      const y = world.groundHeight(x, z);
      if (Math.abs(y - p.y) > 1.5 || world.pushWalker(x, z, 0.25, Math.max(y, p.y))) continue;
      p.x = x;
      p.z = z;
      p.y = Math.max(p.y, y);
      break;
    }
  }
}
