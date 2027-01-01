import { config } from '../config.js';
import { beachHeight } from '../data/place.js';
import { stepCaught, stepChaos } from './chaos.js';
import { offerHop, stepCheats } from './cheats.js';
import { stepCoins } from './coins.js';
import { stepGarage } from './garage.js';
import { stepOwnCars } from './owncars.js';
import { offerHome, stepHome } from './home.js';
import { offerPizza, stepMission } from './mission.js';
import { createRoute } from './route.js';
import { PIER, onPier } from '../data/landmarks.js';
import { shapeDistance } from '../data/shape.js';
import { ROOF_STEP, createGrid, createLookup, findDeepest } from './collision.js';
import { stepCombat } from './combat.js';
import { stepDrones, stepPoliceDrones } from './drones.js';
import { createPaths } from './paths.js';
import { stepPeople } from './people.js';
import { stepPlayer } from './player.js';
import { stepSecrets, where } from './secrets.js';
import { drivePolice, placePolice, stepPolice } from './police.js';
import { stepCar } from './car.js';
import { stepCrashes } from './crash.js';
import { createRoads } from './roads.js';
import { stepSmash } from './smash.js';
import { stepThief, stillDown } from './thief.js';
import { driveTraffic, stepTraffic } from './traffic.js';

// Distance to a block's outline: negative inside. The corners are rounded.
export function blockDistance(block, x, z) {
  if (block.shape) return shapeDistance(block.shape, x, z);
  const corner = typeof block.corner === 'number' ? block.corner : block.corner[z > block.z ? (x > block.x ? 0 : 1) : x > block.x ? 3 : 2];
  const hw = block.w / 2 - corner;
  const hd = block.d / 2 - corner;
  const dx = Math.abs(x - block.x) - hw;
  const dz = Math.abs(z - block.z) - hd;
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0) - corner;
}

// Height of a ramp under a point, or -1 when the point is next to it. It rises along its local z.
export function rampHeight(ramp, x, z) {
  const cos = Math.cos(ramp.angle);
  const sin = Math.sin(ramp.angle);
  const dx = x - ramp.x;
  const dz = z - ramp.z;
  const across = dx * cos - dz * sin;
  const along = dx * sin + dz * cos;
  if (Math.abs(across) > ramp.w / 2 || Math.abs(along) > ramp.d / 2) return -1;
  return (along / ramp.d + 0.5) * ramp.h;
}

// True when a point is in a shape without dents.
function inShape(points, x, z) {
  for (let i = 0; i < points.length; i++) {
    const [p, q] = [points[i], points[(i + 1) % points.length]];
    if ((q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]) < 0) return false;
  }
  return true;
}

// True when a point is in a turned box {x, z, w, d, angle}.
function inBox(box, x, z) {
  const cos = Math.cos(box.angle);
  const sin = Math.sin(box.angle);
  const dx = x - box.x;
  const dz = z - box.z;
  return Math.abs(dx * cos - dz * sin) < box.w / 2 && Math.abs(dx * sin + dz * cos) < box.d / 2;
}

export function createWorld(city) {
  const grid = createGrid(city.solids, config.world.gridCell);
  const tall = createGrid(city.solids.filter((s) => s.tall), config.world.gridCell);
  const blocksAt = createLookup(city.blocks, config.world.lookupCell);
  const rampsAt = createLookup(city.ramps ?? [], config.world.gridCell);
  const areasAt = createLookup(city.areas ?? [], config.world.lookupCell);
  // The roads outside the outer streets of the city. Next to them is grass.
  const inner = city.size + 10;
  const outside = (x, z) => Math.abs(x) > inner || Math.abs(z) > inner;
  const roadsAt = createLookup((city.ring ? city.roads : []).map(({ from, to, width }) => ({
    x: (from[0] + to[0]) / 2, z: (from[1] + to[1]) / 2, w: width, d: Math.hypot(to[0] - from[0], to[1] - from[1]) + 4, angle: Math.atan2(to[0] - from[0], to[1] - from[1]),
  })).filter((r) => outside(r.x, r.z) || r.d > inner * 2), config.world.lookupCell);
  const onRoad = (x, z) => {
    const list = roadsAt(x, z);
    for (let i = 0; i < list.length; i++) if (inBox(list[i], x, z)) return true;
    return false;
  };
  const spot = { nx: 0, nz: 0, depth: 0 };
  const push = { nx: 0, nz: 0, depth: 0 };
  const streets = createRoads(city.roads);

  const { beach, shore } = city;
  // The hills outside the city. 0 where the ground is flat
  const hill = city.height ?? (() => 0);
  // z is needed only for the pier, which stands over the beach.
  const onDeck = (x, z) => z !== undefined && x < shore + 1 && onPier(city.pier, x, z);
  const onBeach = (x, z) => beach !== undefined && x < shore - 0.4 && !onDeck(x, z);

  const flat = (x, z) => {
    if (onDeck(x, z)) return PIER.y;
    if (onBeach(x)) return beachHeight(city, x);
    const blocks = blocksAt(x, z);
    for (let i = 0; i < blocks.length; i++) if (blockDistance(blocks[i], x, z) < 0) return config.world.curb;
    return 0;
  };
  const ramp = (x, z) => {
    const ramps = rampsAt(x, z);
    let top = -1;
    for (let i = 0; i < ramps.length; i++) top = Math.max(top, rampHeight(ramps[i], x, z));
    return top;
  };

  const pushWalker = (x, z, radius, feet) => (findDeepest(grid, x, z, radius, push, feet, feet) ? push : null);

  // The roof that one can stand on, and the tunnel, see data/secrets.js. Without them nothing changes.
  const { roof = null, tunnel = null } = city.secrets ?? {};
  const overRoof = (x, z) => roof !== null && Math.abs(x - roof.x) <= roof.w / 2 && Math.abs(z - roof.z) <= roof.d / 2;
  const upThere = (y) => roof !== null && y !== undefined && y >= roof.y - ROOF_STEP;
  const inTunnel = (x, z) => tunnel !== null && x > tunnel.x0 && x < tunnel.x1 && z > tunnel.z0 && z < tunnel.z1;
  // y: how high the one who asks is. Only for him on the roof the roof is the ground.
  const groundHeight = (x, z, y) => (upThere(y) && overRoof(x, z) ? roof.y : flat(x, z) + hill(x, z) + Math.max(0, ramp(x, z)));
  // On the upper half of the ramp a car is as good as on the roof: its front may already be over the house.
  const lifted = (car) => upThere(car.y) || (roof !== null && car.y > roof.y / 2 && rampHeight(roof.ramp, car.x, car.z) >= 0);

  return {
    size: city.size,
    grid,
    paths: createPaths(city.blocks, pushWalker, city.roads),
    garage: city.garage ?? city.spawn,
    paintDoor: city.paintDoor ?? null,
    ownSpots: city.ownSpots ?? null,
    roads: streets,
    pizza: city.pizza ?? null,
    route: createRoute(streets),
    hill,
    groundHeight,
    secrets: city.secrets ?? null,
    roof,
    tunnel,
    // The ground under a car. On the roof it stays up as long as one of its bumper circles is over the roof, so
    // it does not dive into the house as it drives over the edge.
    carGround(car, circles) {
      const ground = groundHeight(car.x, car.z, car.y);
      if (!upThere(car.y) || ramp(car.x, car.z) >= 0) return ground;
      const [sin, cos] = [Math.sin(car.heading), Math.cos(car.heading)];
      for (let i = 0; i < circles.length; i++) if (overRoof(car.x + sin * circles[i], car.z + cos * circles[i])) return roof.y;
      return ground;
    },
    // How high a part of a car at this point is, for walls.
    wallHeight: (car, x, z) => (lifted(car) ? Math.max(car.y, roof.y) : Math.max(car.y, groundHeight(x, z, car.y))),
    // What is over the head here: the roof of the tunnel.
    ceiling: (x, z) => (inTunnel(x, z) ? tunnel.ceil : Infinity),
    // Which hiding place this is: 'roof', 'tunnel' or null. Nobody finds him there.
    hideout: (body) => (upThere(body.y) && overRoof(body.x, body.z) ? 'roof' : inTunnel(body.x, body.z) && body.y < tunnel.ceil ? 'tunnel' : null),
    // On slopes the car follows the ground exactly, not softly as over a curb.
    onRamp: (x, z) => ramp(x, z) >= 0 || hill(x, z) > 0.001,
    onBeach,
    // How deep the water is here, in meters. 0 on land.
    waterDepth: (x, z) => (onBeach(x, z) ? Math.max(0, beach.sea - beachHeight(city, x)) : 0),
    // True on grass that has no path or parking on top of it.
    onGrass(x, z) {
      const areas = areasAt(x, z);
      let grass = false;
      for (let i = 0; i < areas.length; i++) {
        const a = areas[i];
        if (Math.abs(x - a.x) >= a.w / 2 || Math.abs(z - a.z) >= a.d / 2 || (a.points && !inShape(a.points, x, z))) continue;
        if (a.style !== 'grass') return false;
        grass = true;
      }
      if (grass || !city.ring || !outside(x, z) || onBeach(x)) return grass;
      return z < city.harbor.quay - 10 && flat(x, z) === 0 && !onRoad(x, z);
    },
    blocked: (x, z) => findDeepest(grid, x, z, 0.15, spot, 0),
    // Writes the push that frees somebody on foot, or returns null. feet: height of the feet
    pushWalker,
    // True when a building is at this point. Used by the camera.
    inBuilding: (x, z, radius, y = 0) => findDeepest(tall, x, z, radius, spot, y),

    // The nearest free place on a road, in the right-hand lane that fits the direction best.
    nearestRoad(x, z, heading) {
      let best = null;
      for (const road of city.roads) {
        const dx = road.to[0] - road.from[0];
        const dz = road.to[1] - road.from[1];
        const len = Math.hypot(dx, dz);
        // Not on a crossing. The short pieces of the ring road have none.
        const free = Math.min(len / 2, road.width / 2 + 2);
        const at = Math.max(free, Math.min(len - free, ((x - road.from[0]) * dx + (z - road.from[1]) * dz) / len));
        const cx = road.from[0] + (dx / len) * at;
        const cz = road.from[1] + (dz / len) * at;
        const distance = Math.hypot(x - cx, z - cz);
        if (best && distance >= best.distance) continue;
        let direction = Math.atan2(dx, dz);
        if (Math.cos(direction - heading) < 0) direction += Math.PI;
        // Right of the direction is (-cos, sin).
        const lane = road.width >= 16 ? 5.4 : 2.9;
        best = { distance, x: cx - Math.cos(direction) * lane, z: cz + Math.sin(direction) * lane, heading: direction };
      }
      if (best) best.y = flat(best.x, best.z) + hill(best.x, best.z);
      return best;
    },
  };
}

const EMPTY = { steer: 0, gas: false, brake: false };
const STOPPING = { steer: 0, gas: false, brake: false, stop: true };
// What the player holds does nothing while he is brought to the garage.
const still = {};

// The player drives his own car. It brakes by itself when he wants to get out.
function pedalsOf(state, car, input, world, dt) {
  if (state.cars[car].role === 'traffic') return driveTraffic(state, car, world, dt);
  if (state.cars[car].role === 'police') return drivePolice(state, car, world, dt);
  if (state.cars[car].role === 'wreck') return STOPPING;
  for (let i = 0; i < state.players.length; i++) {
    const player = state.players[i];
    if (player.driving && player.car === car) return player.leaving || state.chaos.held ? STOPPING : input;
  }
  return EMPTY;
}

export function stepWorld(state, input, world, dt) {
  state.time += dt;
  if (state.chaos.held) input = Object.assign(still, input, { moveX: 0, moveY: 0, gas: false, brake: false, fire: false });
  input = stillDown(state, input);
  input = stepHome(state, input, world, dt);            // the button at a door and in the rooms
  state.hideout = where(state, world);                   // before them: police, drones and the thief ask for it
  stepGarage(state, input, world, dt);                  // before the players: it takes over the button
  stepMission(state, input, world, dt);                 // the same at the pizza shop
  stepCheats(state, world, dt);
  for (let i = 0; i < state.players.length; i++) stepPlayer(state, state.players[i], input, world, dt);
  stepTraffic(state, input, world, dt);
  stepPolice(state, input, world, dt);
  for (let i = 0; i < state.cars.length; i++) if (state.cars[i].on && !state.cars[i].ghost) stepCar(state.cars[i], pedalsOf(state, i, input, world, dt), world, dt);
  stepCrashes(state);
  placePolice(state);
  stepPeople(state, input, world, dt);
  stepSmash(state, world, dt);
  stepDrones(state, input, world, dt);
  stepPoliceDrones(state, input, world, dt);
  stepThief(state, input, world, dt);
  stepCombat(state, input, world, dt);
  stepSecrets(state, world);
  stepOwnCars(state, world);
  stepCoins(state);
  stepChaos(state, dt);
  stepCaught(state, world, dt);
  offerPizza(state, world);                             // last: it looks at where everybody is now
  offerHop(state);                                      // after it: the pizza comes before the jump
  offerHome(state);                                     // the same button: at a door and in the rooms
}

// Runs whole steps for the time that passed. Returns the time that is left over.
export function advance(state, input, world, time) {
  const { step, maxStepsPerFrame } = config;
  let left = Math.min(time, step * maxStepsPerFrame);
  while (left >= step - 1e-9) {
    stepWorld(state, input, world, step);
    left -= step;
  }
  return Math.max(0, left);
}
