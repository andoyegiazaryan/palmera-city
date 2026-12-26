// Game state: plain data only.
export function createCar(spawn) {
  return {
    x: spawn.x, y: 0, z: spawn.z, heading: spawn.heading,
    vx: 0, vy: 0, vz: 0, climb: 0, steer: 0, wheelSpin: 0, hit: 0, landed: 0,
    air: false, slip: 0, braking: false, stuck: 0, rescues: 0,
    prev: { x: spawn.x, y: 0, z: spawn.z, heading: spawn.heading, steer: 0, wheelSpin: 0 },
  };
}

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
  return {
    time: 0,
    players: [{ car: 0 }],
    cars: [createCar(city.spawn)],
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
  };
}

export const createInput = () => ({ steer: 0, gas: false, brake: false });
