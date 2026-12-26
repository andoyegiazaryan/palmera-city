// Game state: plain data only.
export function createCar(spawn) {
  return {
    x: spawn.x, y: 0, z: spawn.z, heading: spawn.heading,
    vx: 0, vy: 0, vz: 0, climb: 0, steer: 0, wheelSpin: 0, hit: 0, landed: 0,
    air: false, slip: 0, braking: false, stuck: 0, rescues: 0,
    prev: { x: spawn.x, y: 0, z: spawn.z, heading: spawn.heading, steer: 0, wheelSpin: 0 },
  };
}

export function createState(city) {
  return {
    time: 0,
    players: [{ car: 0 }],
    cars: [createCar(city.spawn)],
    // Things that can be smashed. home: where they stand. away: seconds since the hit, or -1.
    smash: city.smash.map((s) => ({
      kind: s.kind, x: s.x, y: s.y ?? 0, z: s.z, angle: s.angle ?? 0, tilt: 0, roll: 0,
      vx: 0, vy: 0, vz: 0, spin: 0, tumble: 0, away: -1,
      home: { x: s.x, y: s.y ?? 0, z: s.z, angle: s.angle ?? 0 },
    })),
    smashed: 0,
  };
}

export const createInput = () => ({ steer: 0, gas: false, brake: false });
