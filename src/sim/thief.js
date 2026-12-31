// Thieves: the only people who can be fought, and only with fists. One comes now and then while the player walks,
// shows his fist, and lifts his arm before every hit. After five punches he sits down, dizzy, then runs away.
// Nobody lies down and nobody is hurt: the player only loses some coins and is up again at once.
import { config } from '../config.js';
import { createWalker } from '../state.js';
import { earn, pay } from './coins.js';
import { danger, leap } from './people.js';
import { random } from './random.js';
import { hidden } from './sight.js';
import { distanceToCar, stepWalker } from './walker.js';

const steps = { moveX: 0, moveY: 0, jumps: 0 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const TRAIL = { step: 1.5, most: 60 };

// wait: seconds on foot until a thief may come. rest: seconds in which none comes. on: a fight is going on.
// aside: which side the camera is on, 0 when it stays behind. dragged: the player turned the camera himself.
// trail: where the player walked, so a thief can follow him around a corner. Own random numbers.
// before: a fight was won or lost at an earlier start of the game, see progressStore.js.
export const createFight = () => ({
  thieves: [], wait: -1, rest: 0, hearts: config.thief.hearts, since: 0, on: false, aside: 0, blocked: 0,
  dragged: false, trail: [], seed: 77, won: 0, lost: 0, before: false,
});

// mode: come, taunt, stand, windup, swing, reel, sit, dizzy, getup, run. t: seconds in it.
export const createThief = (x, y, z, heading) => ({
  ...createWalker(x, y, z, heading), on: true, kind: 'thief', mode: 'come', t: 0, age: 0, hits: 0, safe: 0,
  next: 0, done: false, taunted: false, dodged: false, struck: false, far: 0, flee: 0, fleeX: 0, fleeZ: 0, fleeing: 0,
  to: { x, z }, look: 0, stuck: 0, turn: 0,
});

const FIGHTING = { stand: true, windup: true, swing: true, reel: true };

// Called before the player moves: while he is down after a lost fight, nothing he holds or taps counts.
const still = {};
export function stillDown(state, input) {
  const player = state.players[0];
  if (player.down < 0) return input;
  player.jumps = input.jumps;
  player.actions = input.actions;
  player.fires = player.taps = input.fires;
  return Object.assign(still, input, { moveX: 0, moveY: 0, fire: false });
}

// input.thieves: how many may be there at once, 0 until his model is loaded
export function stepThief(state, input, world, dt) {
  const c = config.thief;
  const { fight } = state;
  const player = state.players[0];
  if (state.hideout === 'home') { allGone(fight, player); return; }
  // No thief while a pizza is on the way, see sim/mission.js, and none comes up on the roof of the secret.
  const calm = !state.chaos.stars && !state.chaos.held && state.mission.phase !== 'on' && state.hideout !== 'roof';
  const onFoot = !player.driving;
  remember(fight, player);
  comeAlong(state, input, world, dt, calm && onFoot);
  let near = null;
  let nearest = Infinity;
  for (let i = 0; i < fight.thieves.length; i++) {
    const thief = fight.thieves[i];
    if (!thief.on) continue;
    const p = thief.prev;
    p.x = thief.x; p.y = thief.y; p.z = thief.z; p.heading = thief.heading;
    step(state, thief, world, dt, calm && onFoot && inside(world, player, c.edge));
    if (!thief.on) continue;
    state.marks.push(thief);
    const d = Math.hypot(thief.x - player.x, thief.z - player.z);
    if (FIGHTING[thief.mode] && Math.abs(thief.y - player.y) < 1.5 && d < nearest) { nearest = d; near = thief; }
  }
  punches(state, input, near, nearest, dt);
  player.peace = keepsPeace(state);
  if (player.peace) player.queued = false;
  // Glad for a moment, unless he drives off or another one is already at him.
  const another = near !== null && FIGHTING[near.mode] && nearest <= c.fist[1];
  if (player.cheer >= 0 && (player.driving || another || (player.cheer += dt) >= c.cheer)) player.cheer = -1;
  if (player.hurt >= 0 && (player.hurt += dt) >= c.reel) player.hurt = -1;
  if (player.down >= 0 && (player.down += dt) >= c.down) player.down = -1;
  fight.since += dt;
  if (fight.since >= c.heal) fight.hearts = c.hearts;
  camera(state, input, world, dt);
}

// At home there is nobody: whoever was after him is gone when he comes out.
function allGone(fight, player) {
  for (let i = 0; i < fight.thieves.length; i++) fight.thieves[i].on = false;
  Object.assign(fight, { on: false, aside: 0, hearts: config.thief.hearts, wait: -1 });
  fight.trail.length = 0;
  Object.assign(player, { fist: false, punch: -1, queued: false, hurt: -1, cheer: -1, peace: false });
}

function remember(fight, player) {
  const { trail } = fight;
  if (player.driving) { trail.length = 0; return; }
  const last = trail.at(-1);
  if (last && Math.hypot(player.x - last.x, player.z - last.z) < TRAIL.step) return;
  trail.push({ x: player.x, z: player.z });
  if (trail.length > TRAIL.most) trail.shift();
}

const inside = (world, at, edge) => Math.abs(at.x) <= world.size + edge && Math.abs(at.z) <= world.size + edge && world.hill(at.x, at.z) < 0.001;

// ---------- coming

function comeAlong(state, input, world, dt, may) {
  const c = config.thief;
  const { fight } = state;
  if (fight.thieves.some((t) => t.on)) return;
  fight.rest = Math.max(0, fight.rest - dt);
  if (!may || !input.thieves || fight.rest > 0 || state.time < c.first) return;
  if (fight.wait < 0) fight.wait = c.wait[0] + random(fight) * (c.wait[1] - c.wait[0]);
  fight.wait -= dt;
  if (fight.wait > 0) return;
  fight.wait = 1;                                              // no place for him now: again in a second
  const player = state.players[0];
  if (!inside(world, player, c.edge) || !bring(state, world, 0)) return;
  // The first fight is always against one: until one fight has been won or lost, no second one comes.
  if (input.thieves > 1 && (fight.before || fight.won + fight.lost > 0) && random(fight) < c.pair) bring(state, world, 1);
  fight.wait = -1;
}

// Puts a thief on a free place out of view, from which he can walk straight to the player.
function bring(state, world, slot) {
  const c = config.thief;
  const { fight } = state;
  const player = state.players[0];
  for (let n = 0; n < 30; n++) {
    const a = player.view + Math.PI + (random(fight) - 0.5) * Math.PI * 1.7;
    const far = c.appear[0] + random(fight) * (c.appear[1] - c.appear[0]);
    const spot = { x: player.x + Math.sin(a) * far, z: player.z + Math.cos(a) * far };
    if (!inside(world, spot, c.edge)) continue;
    const y = world.groundHeight(spot.x, spot.z);
    if (world.pushWalker(spot.x, spot.z, 0.5, y) || world.waterDepth(spot.x, spot.z) > 0) continue;
    if (state.cars.some((car) => car.on && distanceToCar(car, spot.x, spot.z) < 1)) continue;
    if (fight.thieves.some((t) => t.on && Math.hypot(t.x - spot.x, t.z - spot.z) < 6)) continue;
    if (!hidden(state, world, spot.x, spot.z, 0.6) || !open(world, spot, player, y)) continue;
    fight.thieves[slot] = createThief(spot.x, y, spot.z, Math.atan2(player.x - spot.x, player.z - spot.z));
    return true;
  }
  return false;
}

// True when somebody can walk straight from one place to the other.
function open(world, from, to, feet) {
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  for (let d = 0.6; d < length; d += 0.6) {
    const x = from.x + ((to.x - from.x) * d) / length;
    const z = from.z + ((to.z - from.z) * d) / length;
    if (world.pushWalker(x, z, 0.28, feet)) return false;
  }
  return true;
}

// ---------- what he does

const to = (thief, mode) => { thief.mode = mode; thief.t = 0; };

function leave(fight, thief) {
  if (thief.mode === 'run') return;
  // A dizzy one stands up first.
  if (thief.mode === 'sit' || thief.mode === 'dizzy') { to(thief, 'getup'); return; }
  if (thief.mode === 'getup') return;
  to(thief, 'run');
  fight.rest = config.thief.rest;
}

function step(state, thief, world, dt, may) {
  const c = config.thief;
  const { fight } = state;
  const player = state.players[0];
  const dx = player.x - thief.x;
  const dz = player.z - thief.z;
  const far = Math.hypot(dx, dz);
  const facing = Math.atan2(dx, dz);
  thief.t += dt;
  thief.age += dt;
  thief.safe = Math.max(0, thief.safe - dt);
  if (!may) leave(fight, thief);
  steps.moveX = steps.moveY = 0;
  steps.jumps = thief.jumps;

  // Cars do not hurt him: he jumps out of the way.
  const car = danger(state, thief);
  if (car && !thief.air && thief.flee < config.people.flee - config.people.again) {
    leap(state, thief, car, world);
    if (thief.mode === 'windup' || thief.mode === 'swing') to(thief, 'stand');
    thief.next = Math.max(thief.next, c.attack[0]);
  }
  if (thief.flee > 0) {
    thief.flee -= dt;
    if (thief.flee > config.people.look) { thief.view = Math.atan2(thief.fleeX, thief.fleeZ); steps.moveY = 1; }
    stepWalker(state, thief, steps, world, dt);
    if (thief.flee <= 0) thief.flee = 0;
    return;
  }

  // Far away for too long: he gives up.
  if (thief.mode !== 'run') {
    thief.far = far > c.far[0] && thief.mode !== 'come' ? thief.far + dt : 0;
    if (far > c.lost || thief.far > c.far[1] || (thief.age > c.patience && thief.mode === 'come')) leave(fight, thief);
  }

  if (thief.mode === 'run') { flee(state, thief, world, dt, facing, far); return; }
  if (thief.mode === 'come') come(state, thief, world, dt, facing, far);
  else if (thief.mode === 'taunt') {
    turn(thief, facing, dt, 8);
    if (thief.t >= c.taunt[1] || far < c.close) to(thief, 'come');
  } else if (thief.mode === 'stand') stand(state, thief, world, dt, facing, far);
  else if (thief.mode === 'windup') {
    // He does not move while his arm is up, so a step back is enough. He only turns, and slowly.
    turn(thief, facing, dt, 2.5);
    thief.dodged ||= player.air;
    if (thief.t >= c.windup) { to(thief, 'swing'); thief.struck = false; }
  } else if (thief.mode === 'swing') {
    thief.dodged ||= player.air;
    if (!thief.struck && thief.t >= c.swing.impact) { thief.struck = true; strike(state, thief, facing, far); }
    if (thief.mode === 'swing' && thief.t >= c.swing.time) to(thief, 'stand');
  } else if (thief.mode === 'reel') {
    turn(thief, facing, dt, 6);
    // Thrown back in the first part of it.
    if (thief.t < 0.22) shift(state, thief, world, (-dx / (far || 1)) * (c.push / 0.22) * dt, (-dz / (far || 1)) * (c.push / 0.22) * dt);
    if (thief.t >= c.reel) to(thief, 'stand');
  } else if (thief.mode === 'sit') { if (thief.t >= c.sit) to(thief, 'dizzy'); }
  else if (thief.mode === 'dizzy') { if (thief.t >= c.dizzy) to(thief, 'getup'); }
  else if (thief.mode === 'getup' && thief.t >= c.getup) { to(thief, 'run'); fight.rest = c.rest; }

  // Nobody stands inside the other one.
  if (FIGHTING[thief.mode] && far < c.room && far > 0.01 && !player.driving) {
    const [x, z] = [(dx / far) * (c.room - far), (dz / far) * (c.room - far)];
    // With a wall behind him, the player makes room.
    if (!shift(state, thief, world, -x, -z)) shift(state, player, world, x, z);
  }
  stepWalker(state, thief, steps, world, dt);
}

function turn(thief, heading, dt, rate) {
  thief.heading += wrap(heading - thief.heading) * Math.min(1, rate * dt);
  thief.view = thief.heading;
}

// A small step without turning around. Not into walls or cars: then it returns false.
function shift(state, body, world, x, z) {
  const nx = body.x + x;
  const nz = body.z + z;
  if (world.pushWalker(nx, nz, 0.28, body.y) || world.groundHeight(nx, nz) - body.y > config.walker.step) return false;
  if (state.cars.some((car) => car.on && distanceToCar(car, nx, nz) < 0.3)) return false;
  body.x = nx;
  body.z = nz;
  return true;
}

// Walks straight to the player, or to the last place of his way that can be reached straight.
function come(state, thief, world, dt, facing, far) {
  const c = config.thief;
  const player = state.players[0];
  if (far < c.close && !thief.air) { to(thief, 'stand'); thief.next = c.attack[0]; return; }
  if (!thief.taunted && far < c.taunt[0] && open(world, thief, player, thief.y)) { thief.taunted = true; to(thief, 'taunt'); return; }
  thief.look -= dt;
  if (thief.look <= 0) {
    thief.look = 0.3;
    const { trail } = state.fight;
    let next = open(world, thief, player, thief.y) ? player : null;
    for (let i = trail.length - 1; !next && i >= 0; i--) if (open(world, thief, trail[i], thief.y)) next = trail[i];
    if (next) Object.assign(thief.to, { x: next.x, z: next.z });
  }
  walkTo(state, thief, world, dt, Math.atan2(thief.to.x - thief.x, thief.to.z - thief.z), c.walk);
}

// Walks this way. Something in the way: around it.
function walkTo(state, thief, world, dt, heading, push) {
  if (thief.turn) {
    heading += thief.turn;
    thief.stuck -= dt;
    if (thief.stuck <= 0) thief.turn = thief.stuck = 0;
  } else {
    thief.stuck = Math.hypot(thief.vx, thief.vz) < 0.4 ? thief.stuck + dt : Math.max(0, thief.stuck - dt);
    if (thief.stuck > 0.5) { thief.turn = random(state.fight) < 0.5 ? 1.2 : -1.2; thief.stuck = 0.8; }
  }
  thief.view = heading;
  steps.moveY = push;
}

// With his fists up. He keeps his distance and waits for the moment.
function stand(state, thief, world, dt, facing, far) {
  const c = config.thief;
  const player = state.players[0];
  turn(thief, facing, dt, 8);
  if (far > c.close + 0.6) { to(thief, 'come'); thief.look = 0; return; }
  const off = far - c.gap;
  if (Math.abs(off) > 0.08) {
    const pace = Math.sign(off) * Math.min(c.step * dt, Math.abs(off));
    shift(state, thief, world, Math.sin(facing) * pace, Math.cos(facing) * pace);
  }
  thief.next -= dt;
  // Only one of two lifts his arm at a time, and never while the player is down.
  const busy = state.fight.thieves.some((t) => t.on && (t.mode === 'windup' || t.mode === 'swing'));
  if (thief.next > 0 || busy || player.down >= 0 || far > c.swing.reach) return;
  thief.next = c.attack[1] + random(state.fight) * (c.attack[2] - c.attack[1]);
  thief.dodged = player.air;
  to(thief, 'windup');
}

// The moment his fist arrives.
function strike(state, thief, facing, far) {
  const c = config.thief;
  const { fight } = state;
  const player = state.players[0];
  if (thief.dodged || player.air || player.down >= 0 || far > c.swing.reach || Math.abs(wrap(facing - thief.heading)) > c.swing.angle) return;
  fight.since = 0;
  player.hurt = 0;
  player.punch = -1;
  player.queued = false;
  if (--fight.hearts > 0) return;
  // Lost: he takes some coins and runs.
  pay(state, c.fine);
  fight.hearts = c.hearts;
  fight.lost++;
  player.down = 0;
  player.hurt = -1;
  for (const other of fight.thieves) if (other.on) { to(other, 'run'); other.done = true; fight.rest = c.rest; }
}

// The fight is over: nobody points a weapon at somebody who has given up, or goes after the winner with one. Only
// when he is far enough is it back. With stars it is needed, so then only right next to him it is not.
function keepsPeace(state) {
  const c = config.thief;
  const player = state.players[0];
  const near = state.chaos.stars ? c.fist[1] : c.away;
  return state.fight.thieves.some((t) => t.on && t.done && Math.hypot(t.x - player.x, t.z - player.z) < near);
}

// Away from the player, until nobody sees him any more.
function flee(state, thief, world, dt, facing, far) {
  const c = config.thief;
  thief.fleeing += dt;
  walkTo(state, thief, world, dt, facing + Math.PI, 1);
  stepWalker(state, thief, steps, world, dt);
  if (far > c.lost || thief.fleeing > 20 || (far > c.gone && hidden(state, world, thief.x, thief.z, 0.5))) thief.on = false;
}

// ---------- the player's fists

// Each tap is one punch. He turns to the thief by himself.
function punches(state, input, thief, far, dt) {
  const c = config.thief;
  const player = state.players[0];
  const tapped = input.fires > player.taps;
  player.taps = input.fires;
  const may = !player.driving && player.down < 0 && thief !== null;
  player.fist = may && far <= c.fist[player.fist ? 1 : 0];
  if (player.driving || player.down >= 0) { player.punch = -1; player.queued = false; return; }
  if (tapped && player.fist) {
    if (player.punch < 0) { player.punch = 0; player.punches++; player.landedPunch = false; }
    else player.queued = true;
  }
  if (player.punch < 0) return;
  player.punch += dt;
  if (thief) {
    const facing = Math.atan2(thief.x - player.x, thief.z - player.z);
    player.heading += wrap(facing - player.heading) * Math.min(1, 18 * dt);
    if (!player.landedPunch && player.punch >= c.punch.impact) {
      player.landedPunch = true;
      if (thief.safe <= 0 && far <= c.punch.reach && Math.abs(wrap(facing - player.heading)) < c.punch.angle) hit(state, thief);
    }
  }
  if (player.punch < c.punch.time) return;
  player.punch = -1;
  if (player.queued && player.fist) { player.queued = false; player.punch = 0; player.punches++; player.landedPunch = false; }
}

function hit(state, thief) {
  const c = config.thief;
  const { fight } = state;
  thief.safe = c.punch.again;
  if (++thief.hits >= c.hits) {
    to(thief, 'sit');
    thief.done = true;
    state.players[0].cheer = 0;
    fight.won++;
    earn(state, c.coins);
    return;
  }
  // While his arm is up he does not let it down.
  if (thief.mode !== 'windup' && thief.mode !== 'swing') to(thief, 'reel');
}

// ---------- the camera

// In a fight the camera goes round to the side. It does this by turning the player's view, so "up" on the
// joystick stays "away from the camera". One side is chosen for the whole fight. While the player pushes the
// joystick it holds still, or he would walk in a curve; when he drags it himself, it is his again.
function camera(state, input, world, dt) {
  const c = config.thief.camera;
  const { fight } = state;
  const player = state.players[0];
  let thief = null;
  let nearest = Infinity;
  for (let i = 0; i < fight.thieves.length; i++) {
    const t = fight.thieves[i];
    if (!t.on || t.mode === 'run' || t.mode === 'come' || t.mode === 'taunt') continue;
    const d = Math.hypot(t.x - player.x, t.z - player.z);
    if (d < nearest) { nearest = d; thief = t; }
  }
  // Once begun, the fight goes on while he is near, also between his steps.
  const still = fight.on && fight.thieves.some((t) => t.on && t.mode !== 'run' && Math.hypot(t.x - player.x, t.z - player.z) < 7);
  const on = !player.driving && (thief !== null || still);
  if (!on) { fight.on = false; fight.aside = 0; fight.dragged = false; fight.blocked = 0; return; }
  if (!fight.on) { fight.on = true; fight.aside = 0; fight.blocked = c.blocked; }
  if (player.rest === 0) fight.dragged = true;
  if (fight.dragged) return;
  if (!thief || Math.hypot(input.moveX, input.moveY) > 0.3) { player.view = player.prev.view; return; }
  const line = Math.atan2(thief.x - player.x, thief.z - player.z);
  fight.blocked = fight.aside && free(state, world, line + fight.aside * c.side) ? 0 : fight.blocked + dt;
  if (fight.blocked >= c.blocked) {
    // The side that is nearer to where the camera looks now, else the other one, else it stays behind.
    const near = wrap(player.view - line) >= 0 ? 1 : -1;
    const side = [near, -near].find((s) => free(state, world, line + s * c.side)) ?? 0;
    if (side !== fight.aside) { fight.aside = side; fight.blocked = 0; } else fight.blocked = 0;
  }
  const wanted = line + fight.aside * c.side;
  // From where it was, so the camera's own way back does not pull against it.
  const gap = wrap(wanted - player.prev.view);
  player.view = player.prev.view + Math.sign(gap) * Math.min(Math.abs(gap) * c.ease, c.turn) * dt;
}

// True where the camera must not be: in a wall, a tree or a car. Houses are checked apart.
export function somethingAt(state, world, x, z) {
  if (world.blocked(x, z)) return true;
  for (let i = 0; i < state.cars.length; i++) if (state.cars[i].on && distanceToCar(state.cars[i], x, z) < 0.5) return true;
  return false;
}

// Room for the camera behind the player when it looks this way.
function free(state, world, view) {
  const player = state.players[0];
  for (let d = 0.4; d <= config.camera.fight.distance + 0.3; d += 0.4) {
    const x = player.x - Math.sin(view) * d;
    const z = player.z - Math.cos(view) * d;
    if (world.inBuilding(x, z, config.camera.walk.space) || somethingAt(state, world, x, z)) return false;
  }
  return true;
}
