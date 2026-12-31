import { config } from '../config.js';
import { hopCar } from './cheats.js';
import { distanceToCar, exitSpot, stepWalker } from './walker.js';

// One player: turns the camera, gets in and out of cars, and walks.
export function stepPlayer(state, player, input, world, dt) {
  const p = player.prev;
  p.x = player.x; p.y = player.y; p.z = player.z; p.heading = player.heading;
  p.look = player.look; p.view = player.view;

  turnCamera(player, input, dt);
  const pressed = input.actions > player.actions;
  player.actions = input.actions;

  if (player.driving) {
    player.jumps = input.jumps;
    const car = state.cars[player.car];
    // With super jump the button of getting out makes a driving car jump.
    if (pressed && state.cheats.hop) { if (!car.air) hopCar(state, car); }
    else if (pressed) player.leaving = true;
    if (player.leaving) getOut(state, player, world);
    return;
  }
  stepWalker(state, player, input, world, dt);
  lookForCar(state, player);
  if (pressed && player.action === 'enter') getIn(state, player);
}

// Dragging turns the camera. After 2 seconds without dragging it moves back behind the player.
export function turnCamera(player, input, dt) {
  const c = config.look;
  const drag = (input.turned - player.turned) * c.perPixel;
  player.turned = input.turned;
  player.rest = drag ? 0 : player.rest + dt;
  const back = player.rest > c.returnTime;
  if (player.driving) {
    player.look -= drag;
    if (back) player.look -= player.look * Math.min(1, c.returnRate * dt);
    return;
  }
  player.view -= drag;
  if (!back) return;
  const away = player.heading - player.view;
  const moving = Math.hypot(player.vx, player.vz) > 0.5;
  // While walking it turns with the sideways part only, so walking towards the camera does not spin it.
  if (moving) player.view += Math.sin(away) * c.followRate * dt;
  else player.view += Math.atan2(Math.sin(away), Math.cos(away)) * Math.min(1, c.returnRate * dt);
}

// What the button does for him on foot: beside a car that he can take, he gets in.
export function lookForCar(state, player) {
  player.action = nearestCar(state, player) >= 0 ? 'enter' : null;
}

function nearestCar(state, player) {
  let best = -1;
  let nearest = config.walker.enterReach;
  for (let i = 0; i < state.cars.length; i++) {
    const car = state.cars[i];
    if (!car.on || car.role === 'police' || car.role === 'wreck' || Math.abs(car.y - player.y) > 2) continue;
    const d = distanceToCar(car, player.x, player.z);
    if (d < nearest) { nearest = d; best = i; }
  }
  return best;
}

function getIn(state, player) {
  player.car = nearestCar(state, player);
  const car = state.cars[player.car];
  player.driving = true;
  player.action = null;
  car.role = 'player';
  // The camera swings from where it looks now to behind the car.
  const away = player.view - car.heading;
  player.look = player.prev.look = Math.atan2(Math.sin(away), Math.cos(away));
  player.rest = config.look.returnTime;
}

// The car brakes first. In the air the player waits for the landing.
function getOut(state, player, world) {
  const car = state.cars[player.car];
  if (car.air || Math.hypot(car.vx, car.vz) > config.walker.exitSpeed) return;
  player.leaving = false;
  const spot = exitSpot(state, car, world);
  if (!spot) return;
  car.vx = car.vz = car.steer = 0;
  car.role = 'parked';
  car.since = state.time;
  Object.assign(player, {
    driving: false, action: 'enter', x: spot.x, y: world.groundHeight(spot.x, spot.z, car.y), z: spot.z, heading: car.heading, view: car.heading + player.look,
    vx: 0, vy: 0, vz: 0, air: false, landed: 0, look: 0, rest: 0,
  });
  Object.assign(player.prev, { x: player.x, y: player.y, z: player.z, heading: player.heading, look: 0, view: player.view });
}
