// Game state: plain data only.
import { config } from './config.js';
import { createChaos } from './sim/chaos.js';
import { createCheats } from './sim/cheats.js';
import { createCombat } from './sim/combat.js';
import { createFight } from './sim/thief.js';
import { createGarage } from './sim/garage.js';
import { createHome } from './sim/home.js';
import { createMission } from './sim/mission.js';
import { createPolice } from './sim/police.js';
import { createGolden } from './sim/secrets.js';
import { createTuning } from './sim/tuning.js';

// type: see config.carTypes. paint: number of the color in data/cars.js. on: false when the place in the list is free.
// role: player, parked, traffic or police. scored: when it gave chaos points last.
// The lines with edge are only used by sim/traffic.js and sim/police.js.
export function createCar(spawn, type = 'sports', paint = 0) {
  return {
    // born: when this place got a new car, so old paint is not drawn on it. broken: 'paint' or 'gun' when shut down.
    type, paint, on: true, role: 'player', since: 0, shock: 0, scored: -99, born: 0, broken: null,
    x: spawn.x, y: 0, z: spawn.z, heading: spawn.heading,
    vx: 0, vy: 0, vz: 0, climb: 0, steer: 0, wheelSpin: 0, hit: 0, landed: 0,
    air: false, slip: 0, braking: false, stuck: 0, rescues: 0,
    ghost: false,               // the garage moves it, see sim/garage.js
    // own: the car he starts with, it is never removed. tune: what is chosen for it in the garage, see sim/tuning.js.
    own: false, tune: null,
    giant: false, grow: 0, hop: false,       // codes of the phone, see sim/cheats.js. grow: 0 to 1, for the picture
    edge: 0, next: -1, lane: 0, pace: 0, cross: -1, came: 0, passing: 0, waiting: 0, caught: 0, reverse: 0, lost: 0,
    prev: { x: spawn.x, y: 0, z: spawn.z, heading: spawn.heading, steer: 0, wheelSpin: 0 },
  };
}

// The player is in a car (driving is true) or walks. Position and speed here are for walking.
export function createPlayer(car) {
  return {
    car, driving: true, leaving: false, action: null,
    x: 0, y: 0, z: 0, heading: 0, vx: 0, vy: 0, vz: 0, air: false, landed: 0, steps: 0,
    // look: how far the camera is turned away. view: where it looks while walking. rest: seconds since the last drag
    look: 0, view: 0, rest: 99,
    jumps: 0, actions: 0, turned: 0, fires: 0, swaps: 0, // how much of the counted input was already used
    // target: number of the enemy that is marked, or -1. aiming: seconds left. wait: until the next shot. shots: fired so far.
    weapon: 'paint', target: -1, aiming: 0, wait: 0, pitch: 0, asked: false, shots: 0,
    // The fist fight, see sim/thief.js. fist: the shoot button is a fist. punch, hurt, down, cheer: seconds since it
    // began, or -1. peace: no weapon, because somebody who has given up, or won, is still near. stale: the button has
    // been held since then, so it does not shoot yet.
    fist: false, punch: -1, punches: 0, queued: false, landedPunch: false, hurt: -1, down: -1, taps: 0, peace: false, stale: false, cheer: -1,
    prev: { x: 0, y: 0, z: 0, heading: 0, look: 0, view: 0 },
  };
}

// Somebody on the street: moves like a player on foot, see sim/people.js.
export function createWalker(x, y, z, heading) {
  return {
    x, y, z, heading, view: heading, vx: 0, vy: 0, vz: 0, air: false, landed: 0, steps: 0, jumps: 0, driving: false,
    prev: { x, y, z, heading },
  };
}

// What moves with the player: the car, or the player on foot.
export const bodyOf = (state, player) => (player.driving ? state.cars[player.car] : player);

// Smashable things of one block follow each other in the list. A group is one block's part of it,
// with the area it covers, so blocks far away cost nothing.
function groupSmash(list) {
  const groups = [];
  list.forEach((s, i) => {
    let g = groups.at(-1);
    if (!g || g.piece !== s.piece) {
      g = { piece: s.piece, from: i, to: i, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
      groups.push(g);
    }
    g.to = i + 1;
    g.x0 = Math.min(g.x0, s.x); g.x1 = Math.max(g.x1, s.x);
    g.z0 = Math.min(g.z0, s.z); g.z1 = Math.max(g.z1, s.z);
  });
  return groups;
}

export function createState(city) {
  const smashGroups = groupSmash(city.smash);
  const tunings = { sports: createTuning(), suv: createTuning('suv'), limo: createTuning('limo') };
  const tuning = tunings.sports;
  const car = createCar(city.spawn);
  car.own = true;
  car.tune = tuning.on;
  return {
    time: 0,
    players: [createPlayer(0)],
    // The second one is the golden car of the first secret, see sim/secrets.js.
    cars: [car, ...(city.secrets ? [createGolden(createCar, city.secrets.golden)] : [])],
    // Things that can be smashed. home: where they stand. away: seconds since the hit, or -1.
    smash: city.smash.map((s, i) => ({
      kind: s.kind, x: s.x, y: s.y ?? 0, z: s.z, angle: s.angle ?? 0, tilt: 0, roll: 0,
      vx: 0, vy: 0, vz: 0, spin: 0, tumble: 0, away: -1,
      group: smashGroups.findIndex((g) => i < g.to),
      home: { x: s.x, y: s.y ?? 0, z: s.z, angle: s.angle ?? 0 },
    })),
    smashGroups,
    loose: [],               // numbers of the things that do not stand at home
    smashed: 0,
    coins: 0,                // see sim/coins.js. Kept from one start to the next, see progressStore.js
    paid: 0,                 // how many smashed things have given a coin already
    tuning,                  // of his sports car, which is the first one
    tunings,                 // of every car that can be his, by type, see sim/owncars.js
    last: ['sports'],        // the types of his cars, the last driven first. Kept from one start to the next
    pizzaDone: false,        // a pizza was delivered once, for the trophy. Kept as well
    freeColorUsed: false,
    secrets: [false, false, false],          // golden car, roof, tunnel: found. Kept like the coins
    found: 0,                // how many were found in this game, for the sound and the text
    hideout: null,           // 'roof', 'tunnel' or 'home' while he is there, see sim/secrets.js
    home: createHome(),      // the homes that he bought, see sim/home.js
    garage: createGarage(),
    cheats: createCheats(),
    mission: createMission(),
    marks: [],               // dots on the maps: { x, z, kind }
    seed: 7,
    // types: the types of cars that can come now. crossings: which car may use a crossing, or -1.
    traffic: { wait: 0, change: config.traffic.newType, types: [], last: null, crossings: [] },
    people: [],
    crowd: { wait: 0 },
    combat: createCombat(),
    fight: createFight(),
    chaos: createChaos(),
    police: createPolice(),
    drones: [],
    flight: { wait: 1, seed: 23 },             // own random numbers, so the traffic stays the same
  };
}

// jumps, actions, turned, fires and swaps only ever grow. So a very short tap is never lost, and nothing gets stuck.
// cars, types and people: how many the quality level allows. models, looks and weapons: what is loaded, or null for all.
// police: how many police cars may drive, 0 until their model is loaded. rooms: of the homes, what is loaded.
export const createInput = () => ({ cars: 0, types: 0, people: 0, models: null, looks: null, weapons: null, steer: 0, gas: false, brake: false, horn: false, honks: 0, moveX: 0, moveY: 0, jumps: 0, actions: 0, turned: 0, fire: false, fires: 0, swaps: 0, drones: 0, police: 0, policeDrones: 0, thieves: 0, most: 99, pick: -1, picks: 0, part: 0, parts: 0, tone: 0, tones: 0, buys: 0, leaves: 0, rooms: null });
