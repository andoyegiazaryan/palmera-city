// Game state: plain data only.
export function createCar(spawn) {
  return {
    x: spawn.x, y: 0, z: spawn.z, heading: spawn.heading,
    vx: 0, vz: 0, steer: 0, wheelSpin: 0, hit: 0,
    prev: { x: spawn.x, y: 0, z: spawn.z, heading: spawn.heading, steer: 0, wheelSpin: 0 },
  };
}

export function createState(city) {
  return { time: 0, players: [{ car: 0 }], cars: [createCar(city.spawn)] };
}

export const createInput = () => ({ steer: 0, gas: false, brake: false });
