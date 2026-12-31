// Aiming and shooting. Weapons only know enemies(): police cars and drones. People and thieves are never
// in that list, so nobody can aim at them. Shots of guns fly past them; paint makes them dance, see react.js.
import { config } from '../config.js';
import { addChaos, hitCar, hitPolice } from './chaos.js';
import { pushOut } from './collision.js';
import { hitDrone } from './drones.js';
import { painted, personAt, scare } from './react.js';
import { knock } from './smash.js';
import { typeOf } from './types.js';

const target = { x: 0, y: 0, z: 0 };
const push = { nx: 0, nz: 0, depth: 0 };
const wall = { solid: null, nx: 0, nz: 0, depth: 0 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Plain data for the state. Both lists have a fixed size and are used in a circle.
export function createCombat() {
  const c = config.combat;
  return {
    shots: Array.from({ length: c.shots }, () => ({ on: false, weapon: 'paint', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, target: -1, color: 0, prev: { x: 0, y: 0, z: 0 } })),
    fired: 0,
    // Paint and the marks of guns that stay. on: wall, ground, car or drone. owner: the car or drone it sticks to.
    splats: Array.from({ length: c.splats }, () => ({ on: null, weapon: 'paint', owner: null, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, color: 0 })),
    painted: 0,
    // Places where a shot ended, for the drops that fly around.
    hits: Array.from({ length: 16 }, () => ({ weapon: 'paint', x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, color: 0 })),
    ended: 0,
  };
}

// Everything a weapon may aim at. This is the only place that decides it. The practice drones come first, then
// the police drones, then the police cars. The list is used again every time.
const targets = [];
export function enemies(state) {
  targets.length = 0;
  for (let i = 0; i < state.drones.length; i++) targets.push(state.drones[i]);
  const { drones, units } = state.police;
  for (let i = 0; i < drones.length; i++) targets.push(drones[i]);
  for (let i = 0; i < units.length; i++) targets.push(units[i]);
  return targets;
}
const alive = (enemy) => enemy.on && enemy.down === 0 && !enemy.leaving;

// A hit on a drone. Police drones give points like police cars, one for each hit that counts.
function hurt(state, drone, strength) {
  const counted = hitDrone(drone, strength);
  if (drone.police && counted > 0) addChaos(state, counted);
}

// Paint all over a police car that is shut down. The picture finds the exact places on its body.
function cover(state, car, color) {
  const { splats } = state.combat;
  const type = typeOf(car);
  const sin = Math.sin(car.heading);
  const cos = Math.cos(car.heading);
  const { shut } = config.combat;
  for (let i = 0; i < shut.length; i++) {
    const [along, aside, up, na, ns, ny] = shut[i];
    const p = splats[state.combat.painted++ % splats.length];
    const a = type.middle + along * type.length * 0.5;
    const b = aside * type.half;
    p.on = 'car'; p.owner = car; p.weapon = 'paint'; p.color = (color + i) % config.combat.colors;
    p.x = car.x + sin * a + cos * b;
    p.y = car.y + up * type.height;
    p.z = car.z + cos * a - sin * b;
    p.nx = sin * na + cos * ns;
    p.ny = ny;
    p.nz = cos * na - sin * ns;
  }
}

// The solid thing at this point, with the way out of it, or null.
export function solidAt(world, x, y, z) {
  const { cell, cells } = world.grid;
  const list = cells.get(Math.floor(x / cell) * 4096 + Math.floor(z / cell));
  if (!list) return null;
  for (let i = 0; i < list.length; i++) {
    const solid = list[i];
    if (y >= solid.rise || (solid.top !== undefined && y > solid.top)) continue;
    if (!pushOut(solid, x, z, 0.04, push)) continue;
    wall.solid = solid;
    wall.nx = push.nx; wall.nz = push.nz; wall.depth = push.depth;
    return wall;
  }
  return null;
}

// True when nothing solid is between two points.
export function clear(world, x0, y0, z0, x1, y1, z1) {
  const steps = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.25);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (solidAt(world, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t)) return false;
  }
  return true;
}

// The nearest enemy in front of the player that is not behind a wall: its number, or -1.
export function findTarget(state, player, world) {
  const c = config.combat;
  const { range } = c.weapons[player.weapon];
  const list = enemies(state);
  const eye = player.y + c.muzzle.up;
  let best = -1;
  let nearest = Infinity;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (!alive(e)) continue;
    const dx = e.x - player.x;
    const dz = e.z - player.z;
    const d = Math.hypot(dx, e.y - eye, dz);
    if (d > range || Math.abs(wrap(Math.atan2(dx, dz) - player.view)) > c.cone) continue;
    // The one that is already marked stays marked, unless another one is clearly nearer.
    const cost = i === player.target ? d - c.keep : d;
    if (cost >= nearest || !clear(world, player.x, eye, player.z, e.x, e.y, e.z)) continue;
    nearest = cost;
    best = i;
  }
  return best;
}

// The weapon that a tap takes: the next one in the list that is loaded. The same one when there is no other.
// ready: names of the loaded weapons, or null for all
export function nextWeapon(weapon, ready) {
  const names = Object.keys(config.combat.weapons);
  const at = names.indexOf(weapon);
  for (let i = 1; i < names.length; i++) {
    const name = names[(at + i) % names.length];
    if (!ready || ready[name]) return name;
  }
  return weapon;
}

function swap(player, input) {
  const taps = input.swaps - player.swaps;
  player.swaps = input.swaps;
  if (player.driving || player.peace) return;
  const before = player.weapon;
  for (let i = 0; i < taps; i++) player.weapon = nextWeapon(player.weapon, input.weapons);
  if (player.weapon === before) return;
  player.wait = Math.max(player.wait, config.combat.swapTime);
  player.asked = false;
}

export function stepCombat(state, input, world, dt) {
  for (let i = 0; i < state.players.length; i++) aimAndFire(state, state.players[i], input, world, dt);
  const { shots } = state.combat;
  for (let i = 0; i < shots.length; i++) if (shots[i].on) fly(state, shots[i], world, dt);
}

function aimAndFire(state, player, input, world, dt) {
  const c = config.combat;
  swap(player, input);
  const weapon = c.weapons[player.weapon];
  // A tap that is shorter than one step still fires once.
  const tapped = input.fires > player.fires;
  player.fires = input.fires;
  player.wait = Math.max(0, player.wait - dt);
  // Next to a thief, after a fight while the other one is still near, or down, the button does not shoot.
  if (player.driving || player.fist || player.peace || player.down >= 0 || state.hideout === 'home') {
    player.target = -1; player.aiming = 0; player.asked = false;
    player.stale = input.fire;
    return;
  }
  // A button that was held all that time shoots only after it was let go.
  player.stale &&= input.fire;
  player.target = findTarget(state, player, world);
  if (tapped) player.asked = true;
  const loaded = !input.weapons || input.weapons[player.weapon];
  const firing = loaded && ((input.fire && !player.stale) || player.asked);
  player.aiming = firing ? c.aimTime : Math.max(0, player.aiming - dt);
  const enemy = enemies(state)[player.target];
  const up = player.y + c.muzzle.up;
  const wanted = enemy ? Math.atan2(enemy.y - up, Math.hypot(enemy.x - player.x, enemy.z - player.z)) : 0;
  player.pitch += (wanted - player.pitch) * Math.min(1, c.turnRate * dt);
  if (player.aiming === 0) return;

  // While shooting he looks at the target, or straight ahead, whichever way he walks.
  const to = enemy ? Math.atan2(enemy.x - player.x, enemy.z - player.z) : player.view;
  const turn = wrap(to - player.prev.heading);
  player.heading = player.prev.heading + turn * Math.min(1, c.turnRate * dt);
  if (!firing || player.wait > 0 || Math.abs(wrap(to - player.heading)) > c.ready) return;
  player.asked = false;
  player.wait = weapon.every;
  shoot(state, player, enemy, weapon);
  if (weapon.gun) scare(state, player.x, player.z, world);
}

function shoot(state, player, enemy, weapon) {
  const { muzzle, shots: count } = config.combat;
  const { combat } = state;
  const s = combat.shots[combat.fired % count];
  const sin = Math.sin(player.heading);
  const cos = Math.cos(player.heading);
  // Right of the player is (-cos, sin). Never starts behind a wall: the first step checks from the body on.
  s.x = player.x - cos * muzzle.right;
  s.y = player.y + muzzle.up;
  s.z = player.z + sin * muzzle.right;
  s.target = enemy ? player.target : -1;
  if (enemy) { target.x = enemy.x - s.x; target.y = enemy.y - s.y; target.z = enemy.z - s.z; }
  else {
    // Straight ahead, but not every time to exactly the same spot.
    const n = combat.fired;
    const aside = Math.sin(n * 2.4) * config.combat.scatter;
    target.x = sin - cos * aside;
    target.y = 0.015 + Math.cos(n * 3.7) * config.combat.scatter * 0.6;
    target.z = cos + sin * aside;
  }
  const length = Math.hypot(target.x, target.y, target.z) || 1;
  s.vx = (target.x / length) * weapon.speed;
  s.vy = (target.y / length) * weapon.speed;
  s.vz = (target.z / length) * weapon.speed;
  s.weapon = player.weapon;
  s.color = combat.fired % config.combat.colors;
  s.life = config.combat.life;
  s.on = true;
  s.prev.x = s.x; s.prev.y = s.y; s.prev.z = s.z;
  combat.fired++;
  player.shots++;
}

const PART = 0.18;                           // meters; a step has several parts, so nothing thin is jumped over

function fly(state, s, world, dt) {
  const c = config.combat;
  s.prev.x = s.x; s.prev.y = s.y; s.prev.z = s.z;
  s.life -= dt;
  if (s.life <= 0) { s.on = false; return; }
  const enemy = enemies(state)[s.target];
  if (enemy && alive(enemy)) {
    // Follows its target.
    const [dx, dy, dz] = [enemy.x - s.x, enemy.y - s.y, enemy.z - s.z];
    const d = Math.hypot(dx, dy, dz) || 1;
    const speed = Math.hypot(s.vx, s.vy, s.vz);
    const k = Math.min(1, c.follow * dt);
    s.vx += ((dx / d) * speed - s.vx) * k;
    s.vy += ((dy / d) * speed - s.vy) * k;
    s.vz += ((dz / d) * speed - s.vz) * k;
  } else s.vy -= c.gravity * dt;

  const parts = Math.ceil((Math.hypot(s.vx, s.vy, s.vz) * dt) / PART);
  for (let n = 0; n < parts; n++) {
    s.x += (s.vx * dt) / parts;
    s.y += (s.vy * dt) / parts;
    s.z += (s.vz * dt) / parts;
    if (touch(state, s, world)) { s.on = false; return; }
  }
}

// Returns true when the shot ends here.
function touch(state, s, world) {
  const c = config.combat;
  const weapon = c.weapons[s.weapon];
  if (!stops(state, s, world, c, weapon)) return false;
  if (weapon.blast) blast(state, s, weapon, world);
  return true;
}

function stops(state, s, world, c, weapon) {
  const list = enemies(state);
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    // A police car is not round: it is hit like any other car, see onCar().
    if (!e.on || e.leaving || e.kind === 'police') continue;
    const [dx, dy, dz] = [s.x - e.x, s.y - e.y, s.z - e.z];
    const d = Math.hypot(dx, dy, dz);
    if (d > config.drones.radius) continue;
    end(state, s, dx / (d || 1), dy / (d || 1), dz / (d || 1), 'drone', e);
    if (!weapon.blast) hurt(state, e, weapon.strength);
    return true;
  }
  if (!weapon.gun) {
    const person = personAt(state, s.x, s.y, s.z);
    if (person >= 0) { end(state, s, 0, 1, 0, null, null); painted(state.people[person]); return true; }
  }
  for (let i = 0; i < state.cars.length; i++) if (onCar(state, s, state.cars[i], weapon)) return true;

  const hit = solidAt(world, s.x, s.y, s.z);
  if (hit) {
    s.x += hit.nx * hit.depth;
    s.z += hit.nz * hit.depth;
    // On posts and trees, and high above low things, paint has no flat place to stay.
    end(state, s, hit.nx, 0, hit.nz, hit.solid.r === undefined && s.y < c.highest ? 'wall' : null, null);
    return true;
  }
  const thing = thingAt(state, s);
  if (thing >= 0) {
    end(state, s, 0, 1, 0, null, null);
    const speed = Math.hypot(s.vx, s.vz) || 1;
    if (weapon.gun && !weapon.blast) knock(state, thing, s.vx / speed, s.vz / speed, 0.9);
    return true;
  }
  const ground = world.groundHeight(s.x, s.z);
  if (s.y > ground) return false;
  s.y = ground;
  end(state, s, 0, 1, 0, world.waterDepth(s.x, s.z) > 0 ? null : 'ground', null);
  return true;
}

// A car is a box here. The picture finds the exact place on its body.
function onCar(state, s, car, weapon) {
  if (!car.on || Math.abs(s.x - car.x) > 6 || Math.abs(s.z - car.z) > 6) return false;
  const type = typeOf(car);
  if (s.y < car.y || s.y > car.y + type.height) return false;
  const sin = Math.sin(car.heading);
  const cos = Math.cos(car.heading);
  const along = (s.x - car.x) * sin + (s.z - car.z) * cos - type.middle;
  const across = (s.x - car.x) * cos - (s.z - car.z) * sin;
  if (Math.abs(along) > type.length / 2 || Math.abs(across) > type.half) return false;
  const speed = Math.hypot(s.vx, s.vy, s.vz) || 1;
  end(state, s, -s.vx / speed, -s.vy / speed, -s.vz / speed, weapon.gun ? null : 'car', car);
  // A blast counts for police by itself. A car that is shut down gives nothing more.
  if (car.role === 'police') {
    if (!weapon.blast && hitPolice(state, car, weapon.police, weapon.gun) && !weapon.gun) cover(state, car, s.color);
  } else if (car.role !== 'wreck') hitCar(state, car);
  return true;
}

// Drones and small things around the place that was hit. Nobody on the street is asked, they only hear it.
function blast(state, s, weapon, world) {
  const { x, z } = s;
  const y = s.y + 0.3;
  const list = enemies(state);
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    // A car is long: its middle can be farther from the place that was hit.
    const reach = weapon.blast + (e.kind === 'police' ? 1.8 : 0.3);
    if (!alive(e) || Math.hypot(e.x - x, e.y - y, e.z - z) >= reach || !clear(world, x, y, z, e.x, e.y, e.z)) continue;
    if (e.kind === 'police') hitPolice(state, state.cars[e.slot], weapon.police, weapon.gun);
    else hurt(state, e, weapon.strength);
  }
  const { smash, smashGroups } = state;
  const speed = Math.hypot(s.vx, s.vz) || 1;
  for (let g = 0; g < smashGroups.length; g++) {
    const { from, to, x0, x1, z0, z1 } = smashGroups[g];
    if (x < x0 - 8 || x > x1 + 8 || z < z0 - 8 || z > z1 + 8) continue;
    for (let i = from; i < to; i++) {
      const t = smash[i];
      const dx = t.x - x;
      const dz = t.z - z;
      const d = Math.hypot(dx, dz);
      if (d > weapon.blast || Math.abs(t.y - s.y) > weapon.blast || !clear(world, x, y, z, t.x, t.y + 0.3, t.z)) continue;
      const strength = 1.5 - (0.8 * d) / weapon.blast;
      if (d > 0.2) knock(state, i, dx / d, dz / d, strength);
      else knock(state, i, s.vx / speed, s.vz / speed, strength);
    }
  }
  scare(state, x, z, world);
}

// Boxes, cones and other small things stop every shot. The number of the thing, or -1.
function thingAt(state, s) {
  const { smash, smashGroups } = state;
  for (let g = 0; g < smashGroups.length; g++) {
    const { from, to, x0, x1, z0, z1 } = smashGroups[g];
    if (s.x < x0 - 1 || s.x > x1 + 1 || s.z < z0 - 1 || s.z > z1 + 1) continue;
    for (let i = from; i < to; i++) {
      const t = smash[i];
      const kind = config.smash.kinds[t.kind];
      if (kind.passable || s.y < t.y || s.y > t.y + kind.tall) continue;
      if ((s.x - t.x) ** 2 + (s.z - t.z) ** 2 < (kind.r * 0.8) ** 2) return i;
    }
  }
  return -1;
}

function end(state, s, nx, ny, nz, on, owner) {
  const { combat } = state;
  const hit = combat.hits[combat.ended++ % combat.hits.length];
  hit.x = s.x; hit.y = s.y; hit.z = s.z;
  hit.nx = nx; hit.ny = ny; hit.nz = nz;
  hit.color = s.color;
  hit.weapon = s.weapon;
  if (!on || (on === 'drone' && config.combat.weapons[s.weapon].gun)) return;
  const p = combat.splats[combat.painted++ % combat.splats.length];
  p.on = on; p.owner = owner; p.weapon = s.weapon;
  p.x = s.x; p.y = s.y; p.z = s.z;
  p.nx = nx; p.ny = ny; p.nz = nz;
  p.color = s.color;
}
