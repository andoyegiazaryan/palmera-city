// The three secrets: the golden car, the roof with its ramp and the tunnel. Each one gives coins once. See
// data/secrets.js for where they are and sim/world.js for the roof and the tunnel.
import { config } from '../config.js';
import { bodyOf } from '../state.js';
import { earn } from './coins.js';
import { atHome } from './home.js';
import { hidden } from './sight.js';

// The order in the saved game and in the pause menu.
export const SECRETS = ['golden', 'roof', 'tunnel'];

// The golden car is a parked car that nobody removes. home: the place in its alley. make: createCar of state.js
export function createGolden(make, home) {
  const car = make(home, 'sports', home.paint);
  car.role = 'parked';
  car.golden = true;
  car.y = car.prev.y = config.world.curb;
  return car;
}

// Where he hides now, or null. Asked at the start of a step: police, drones and the thief look at it.
export function where(state, world) {
  if (atHome(state)) return 'home';
  return world.hideout(bodyOf(state, state.players[0]));
}

// The golden car is in its alley again, as new.
export function sendHome(car, home) {
  const { x, z, heading } = home;
  const y = config.world.curb;
  Object.assign(car, { x, y, z, heading, on: true, role: 'parked', vx: 0, vy: 0, vz: 0, climb: 0, steer: 0, hit: 0, landed: 0, air: false, hop: false, giant: false, grow: 0, slip: 0, braking: false, stuck: 0 });
  Object.assign(car.prev, { x, y, z, heading, steer: 0 });
}

function driven(state, car) {
  return state.players.some((p) => p.driving && state.cars[p.car] === car);
}

// He left it somewhere else: when he cannot see it or its alley, it is back there.
function goHome(state, world, car, home) {
  const c = config.secrets.golden;
  if (driven(state, car) || car.ghost || car.air) return;
  if (Math.hypot(car.x - home.x, car.z - home.z) <= c.moved) return;
  const body = bodyOf(state, state.players[0]);
  const near = (x, z) => Math.hypot(x - body.x, z - body.z) < c.away;
  if (near(car.x, car.z) || near(home.x, home.z) || !hidden(state, world, car.x, car.z) || !hidden(state, world, home.x, home.z)) return;
  sendHome(car, home);
}

// Has he just found this one?
function finds(state, world, secret) {
  const player = state.players[0];
  const body = bodyOf(state, player);
  if (secret === 'golden') return player.driving && body.golden === true;
  if (secret === 'roof') return state.hideout === 'roof' && !body.air;
  // In the tunnel: its middle.
  return state.hideout === 'tunnel' && Math.abs(body.x - world.tunnel.x) < config.secrets.middle;
}

export function stepSecrets(state, world) {
  const places = world.secrets;
  if (!places) return;
  for (let i = 0; i < state.cars.length; i++) if (state.cars[i].golden) goHome(state, world, state.cars[i], places.golden);
  // Where he is after this step, not before it.
  state.hideout = where(state, world);
  for (let i = 0; i < SECRETS.length; i++) {
    if (state.secrets[i] || !finds(state, world, SECRETS[i])) continue;
    state.secrets[i] = true;
    state.found++;
    earn(state, config.secrets.coins);
  }
}
