// The city as data. A design is one block with positions measured from its middle. The layout says
// where designs stand. x points east, z points south, y points up. Meters and radians.
import { config } from '../config.js';
import { homeOf, roofOf } from './homes.js';
import { BRIDGE, PIER, bridgeHeight } from './landmarks.js';
import { place } from './place.js';
import { createLane, createRing, cutRing } from './ring.js';
import { GOLDEN, ROOF, TUNNEL } from './secrets.js';
import { createTerrain } from './terrain.js';

const N = Math.PI;             // turned towards north (-z)
const E = Math.PI / 2;
const S = 0;
const W = -Math.PI / 2;

// Evenly spaced places along a line: [x, z] pairs.
const row = (from, to, count) => Array.from({ length: count }, (_, i) => {
  const t = count === 1 ? 0.5 : i / (count - 1);
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
});

const CREAM = [0.93, 0.80, 0.62];
const WHITE = [0.95, 0.94, 0.91];
const STONE = [0.90, 0.87, 0.80];
const SAND = [0.86, 0.72, 0.55];
const ROSE = [0.80, 0.60, 0.50];
const CLAY = [0.84, 0.66, 0.54];
const RED = [0.60, 0.14, 0.10];
const BLUE = [0.12, 0.30, 0.42];
const GREEN = [0.16, 0.36, 0.20];

// Houses between the city and the ring road. front: the sides with windows
const outerFloors = [3, 5, 2, 6, 4];
const outerTints = [CREAM, WHITE, CLAY, STONE, ROSE];
const outerHouse = (x, z, w, d, i, front = ['s']) => ({
  style: 'plaster', x, z, w, d, floors: outerFloors[i % 5], tint: outerTints[i % 5], roof: i % 3 === 1 ? 'tiles' : 'flat',
  detail: front, balconies: i % 2 ? front : [], shops: i % 4 === 0 ? front : [], awning: [BLUE, RED, GREEN][i % 3],
});

const fence = (from, to) => {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const angle = -Math.atan2(to[1] - from[1], to[0] - from[0]);
  const count = Math.round(length / 2);
  return row(from, to, count + 1).slice(0, -1).map(([x, z], i) => ({
    kind: 'fence', x: x + (to[0] - from[0]) / count / 2, z: z + (to[1] - from[1]) / count / 2, angle: angle + (i % 3 - 1) * 0.015,
  }));
};
const stand = (x, z, angle) => {
  const at = (side, y) => ({ x: x + Math.cos(angle) * side, z: z - Math.sin(angle) * side, y, angle });
  return [
    { kind: 'canopy', x, z, angle },
    { kind: 'table', x, z, angle },
    { kind: 'fruit', ...at(-0.72, 0.96) }, { kind: 'fruit', ...at(0, 0.96) }, { kind: 'fruit', ...at(0.72, 0.96) },
  ];
};
// A pile of boxes: 4 wide, 3 high.
const pile = (x, z, angle) => [4, 3, 2].flatMap((n, level) => Array.from({ length: n }, (_, i) => {
  const side = (i - (n - 1) / 2) * 0.72;
  return { kind: 'box', x: x + Math.cos(angle) * side, z: z - Math.sin(angle) * side, y: level * 0.51, angle: angle + ((i * 7 + level * 3) % 5 - 2) * 0.06 };
}));
const cones = (from, to, count) => row(from, to, count).map(([x, z], i) => ({ kind: 'cone', x, z, angle: i }));
const lamps = (from, to, count, angle) => row(from, to, count).map((p) => [...p, angle]);
// [x, z] places become [x, z, size, turn].
const palms = (places) => places.map(([x, z], i) => [x, z, 0.92 + ((i * 7) % 6) * 0.03, i * 1.7]);

// Parts of a design. Lists that are left out are empty.
//   blocks     raised sidewalks with a curb: { x, z, w, d, corner }. corner: radius, or one for each corner:
//              [south-east, south-west, north-west, north-east]
//   ground     the piece of road surface that belongs to it, half of the streets around the block
//   look       number that chooses the small random details
//   areas      flat areas on the block. style: grass, path, pavers or parking
//   buildings  style brick: made from the apartment facade parts, 3 m wide each. style plaster: see render/buildings.js
//              style glass: office tower. style hall: warehouse with gates. style church: its tower stands at the front
//   containers { x, z, angle, level, tint }. level 1 stands on level 0
//   fountains  { x, z, r }
//   ramps      wooden jumps. They rise towards their angle
//   walls      sea: the low wall at the beach. Nobody can climb over it. pier: thick stone wall down into the water
//   palms, trees [x, z, size, turn]   lamps [x, z, angle]
// Houses stand 5 m from the curb, palms 2 m and lamps 1 m.
const BLOCK = [{ x: 0, z: 0, w: 100, d: 100, corner: 5 }];
const GROUND = { x0: -60, z0: -60, x1: 60, z1: 60 };

// Palms and lamps along the four streets around a block.
const streetPalms = [
  ...row([-47.9, -40], [-47.9, 40], 6), ...row([-32, 47.9], [40, 47.9], 6), ...row([47.9, 40], [47.9, -40], 6), ...row([32, -47.9], [-40, -47.9], 6),
];
const streetLamps = [
  ...lamps([-49.1, -33], [-49.1, 33], 4, W), ...lamps([-36, 49.1], [30, 49.1], 4, S), ...lamps([49.1, -31], [49.1, 35], 4, E), ...lamps([-33, -49.1], [36, -49.1], 4, N),
];
// Houses wall to wall. list: [width, floors, color, more]
const houseRow = (from, z, d, list, common = {}) => {
  let x = from;
  return list.map(([w, floors, tint, more = {}]) => {
    x += w;
    return { style: 'plaster', x: x - w / 2, z, w, d, floors, tint, roof: 'flat', ...common, ...more };
  });
};
const houseColumn = (from, x, w, list, common = {}) => {
  let z = from;
  return list.map(([d, floors, tint, more = {}]) => {
    z += d;
    return { style: 'plaster', x, z: z - d / 2, w, d, floors, tint, roof: 'flat', ...common, ...more };
  });
};
const PLAZA = [1.42, 1.62, 1.66];                 // light gray stone, made from the brown photo
const SHEET = [0.62, 0.68, 0.72];
const BOX_TINTS = [[0.62, 0.22, 0.10], [0.12, 0.26, 0.42], [0.18, 0.36, 0.26], [0.60, 0.44, 0.14], [0.55, 0.56, 0.55], [0.42, 0.12, 0.10], [0.72, 0.72, 0.68]];
// Rows of containers, one to three high.
const stack = (x, z, high, first, angle = 0) => Array.from({ length: high }, (_, level) => ({ x, z, level, angle: angle + (level % 2) * 0.01, tint: BOX_TINTS[(first + level * 3) % 7] }));
const barrels = (places) => places.map(([x, z], i) => ({ kind: 'barrel', x, z, angle: i * 1.3 }));

// Parts of the strip between the outer streets and the ring road, 120 m long. gate: they end 10 m earlier at +x.
const strip = (gate, d) => ({
  end: gate ? 50 : 60,
  blocks: [{ x: gate ? -5 : 0, z: 0, w: gate ? 110 : 120, d, corner: gate ? [5, 0.05, 0.05, 5] : 0.05 }],
  ground: { x0: -60, z0: d / 2, x1: 60, z1: d / 2 + 10 },
});
// Houses with gardens, on the hill side.
function outerRow(gate) {
  const { end, blocks, ground } = strip(gate, 34);
  const wall = gate ? end - 4 : end;
  return {
    blocks, ground, look: 27,
    areas: [{ style: 'grass', x: (wall - 60) / 2, z: -10.1, w: wall + 60, d: 12.6 }],
    buildings: row([-48, 4.6], [48, 4.6], 5).slice(0, gate ? 4 : 5).map(([x, z], i) => outerHouse(x, z, 19, 15.5, i, ['s', 'n'])),
    walls: [{ from: [-60, 12.6], to: [wall, 12.6], height: 1.7 }, { from: [-60, -16.6], to: [wall, -16.6], height: 1.7 }, ...(gate ? [{ from: [wall, -16.6], to: [wall, 12.6], height: 1.7 }] : [])],
    trees: [[-36, -10.5, 0.62, 1.1], [-12, -9.6, 0.7, 2.6], [12, -11, 0.6, 4], ...(gate ? [] : [[36, -10, 0.68, 5.2]])],
    ...(gate ? { palms: palms([[47.6, 6], [47.6, -8]]) } : {}),
  };
}
// Green strip at the beach, with paths to the openings of the sea wall.
function lawn(gate) {
  const { end, blocks, ground } = strip(gate, 37);
  const fields = [[-56, -33], [-27, 27], ...(gate ? [[33, end - 4]] : [[33, 56]])];
  return {
    blocks, ground, look: 90,
    areas: [
      ...fields.map(([a, b]) => ({ style: 'grass', x: (a + b) / 2, z: 0, w: b - a, d: 29 })),
      { style: 'path', x: 0, z: 0, w: 5, d: 29 }, { style: 'pavers', x: 0, z: 0, w: 17, d: 15 },
    ],
    fountains: [{ x: 0, z: 0, r: 2.6 }],
    hedges: [[-26, -10], [10, 26]].flatMap(([a, b]) => [{ from: [a, 13.4], to: [b, 13.4], height: 0.8 }, { from: [a, -13.4], to: [b, -13.4], height: 0.8 }]),
    palms: palms([
      [-52, 8], [-47, -6], [-39, 9], [-37, -9], [-22, 7], [-17, -8], [-13, 10], [14, -10], [19, 8], [23, -5], [37, 9], [40, -8],
      ...[-54, -40, -21, -7, 7, 21, 40, 54].filter((x) => x < end - 6).map((x) => [x, 16.4]),
    ]),
    trees: [[-44, 2, 0.72, 0.4], [-20, 0, 0.66, 2.2], [20, 1, 0.7, 3.8]],
    lamps: [...lamps([-45, -17.4], [45, -17.4], 4, N), [-8.6, 9, E], [8.6, -9, W]],
    props: [
      { model: 'bench', x: -6.6, z: 0, angle: E }, { model: 'bench', x: 6.6, z: 0, angle: W }, { model: 'bench', x: -14, z: 16.8, angle: S }, { model: 'hydrant', x: 25, z: 17.3, angle: 1 },
    ],
    smash: [
      ...stand(-42, -11, N), { kind: 'can', x: -34, z: 15.4, angle: 1 }, { kind: 'can', x: 9.4, z: 9, angle: 2 },
      ...[[-5, 5.4], [5, 5.6], [-5.4, -5.4], [5, -5.6]].map(([x, z], i) => ({ kind: 'cafe', x, z, angle: i * 1.7 })),
    ],
  };
}
// Along the harbor. These houses look at the street and at the water.
function harborHouses(gate) {
  const { end, blocks, ground } = strip(gate, 37);
  const houses = [[-49, 20, 4, WHITE], [-27, 18, 3, CLAY], [-6, 20, 5, CREAM], [17, 20, 3, ROSE], ...(gate ? [] : [[46, 22, 4, STONE]])];
  return {
    blocks, ground, look: 110,
    areas: [{ style: 'pavers', x: (end - 60) / 2, z: -13.2, w: end + 56, d: 8.4, tint: PLAZA }],
    buildings: houses.map(([x, w, floors, tint], i) => ({
      style: 'plaster', x, z: 1.5, w, d: 15, floors, tint, roof: i % 2 ? 'tiles' : 'flat', detail: ['s', 'n'], balconies: i % 2 ? ['n'] : ['n', 's'], shops: ['n', 's'], awning: [BLUE, RED, GREEN][i % 3],
    })),
    palms: palms(row([-54, 16.4], [end - 8, 16.4], 6)),
    trees: [[31.5, 1, 0.66, 1.4]],
    lamps: lamps([-40, -17.4], [40, -17.4], 3, N),
    props: [{ model: 'bench', x: -38, z: -15.6, angle: N }, { model: 'bench', x: 6, z: -15.6, angle: N }, { model: 'planter', x: -16, z: -9.2, angle: S }, { model: 'hydrant', x: 30, z: 17.3, angle: 2 }],
    smash: [
      ...[-52, -46, -10, -3, 14, 20].map((x, i) => ({ kind: 'cafe', x, z: -11.6 - (i % 2) * 1.2, angle: i * 1.3 })), ...stand(-28, -12.4, N), ...stand(33, -12, N),
      { kind: 'can', x: -36, z: -9, angle: 1 }, { kind: 'can', x: 28.6, z: 15.6, angle: 2 },
    ],
  };
}
function harborHalls(gate) {
  const { end, blocks, ground } = strip(gate, 37);
  return {
    blocks, ground, look: 130,
    areas: [{ style: 'parking', plain: true, x: (end - 60) / 2, z: 0, w: end + 56, d: 33 }],
    buildings: [
      { style: 'hall', x: -36, z: 2, w: 36, d: 20, floors: 3, tint: SHEET, gates: ['s', 'n'], gateTint: [0.16, 0.25, 0.36] },
      { style: 'hall', wall: 'bricks', x: 10, z: 2, w: 30, d: 20, floors: 2, tint: [1, 1, 1], gates: ['s', 'n'], gateTint: [0.17, 0.3, 0.2] },
    ],
    containers: [...stack(-13.4, 3, 2, 1, E), ...stack(-10, 3, 1, 4, E), ...stack(34, 7, 3, 2), ...stack(34, 3.4, 1, 6), ...stack(38, -6, 2, 5, E)],
    lamps: lamps([-50, -17.4], [44, -17.4], 4, N),
    props: [{ model: 'barrier', x: -14, z: -13, angle: 0.1 }, { model: 'barrier', x: -12, z: -13.2, angle: -0.1 }, { model: 'utility', x: 27, z: 13.6, angle: N }, { model: 'hydrant', x: -57, z: 17.3, angle: 2 }],
    smash: [
      ...pile(-34, -12.6, 0), ...pile(4, -12.8, 0), ...barrels([[27.6, -4], [28.4, -4.8], [28.2, -3.2], [-55.6, -9], [-55.8, -8]]), ...cones([14, -14], [30, -14], 5),
    ],
  };
}

const TREES = (places) => places.map(([x, z], i) => [x, z, 0.62 + (i % 3) * 0.05, i * 1.9]);
// The square of the tallest tower
const towerPlaza = {
  blocks: BLOCK, ground: GROUND, look: 360,
  areas: [
    { style: 'pavers', x: 0, z: 0, w: 92, d: 92, tint: PLAZA },
    ...[[-35, -34], [35, -34], [-35, 0], [35, 0]].map(([x, z]) => ({ style: 'grass', x, z, w: 13, d: 22 })),
  ],
  landmarks: [{ kind: 'tower', x: 0, z: -8 }],
  fountains: [{ x: -22, z: 31, r: 5 }, { x: 22, z: 31, r: 5 }],
  hedges: [[-35, -34], [35, -34], [-35, 0], [35, 0]].flatMap(([x, z]) => [{ from: [x - 6, z + 11.6], to: [x + 6, z + 11.6], height: 0.8 }, { from: [x - 6, z - 11.6], to: [x + 6, z - 11.6], height: 0.8 }]),
  palms: palms([...row([47.9, 40], [47.9, -40], 6), ...row([-47.9, -40], [-47.9, 40], 6), ...row([-8, 24], [-8, 42], 3), ...row([8, 24], [8, 42], 3)]),
  trees: TREES([[-35, -40], [-35, -28], [35, -40], [35, -28], [-35, -6], [-35, 6], [35, -6], [35, 6]]),
  lamps: [...streetLamps, [-13, 22, E], [13, 22, W], [-13, 42, E], [13, 42, W], [-26, 14, S], [26, 14, S]],
  props: [
    ...[[-22, 23.5, N], [-22, 38.5, S], [22, 23.5, N], [22, 38.5, S], [-27.4, 0, E], [27.4, 0, W], [-27.4, -34, E], [27.4, -34, W]].map(([x, z, angle]) => ({ model: 'bench', x, z, angle })),
    { model: 'planter', x: -7, z: 13, angle: S }, { model: 'planter', x: 7, z: 13, angle: S }, { model: 'hydrant', x: 44, z: 48.8, angle: 0 },
  ],
  smash: [
    ...row([-40, 20], [-40, 42], 5).map(([x, z], i) => ({ kind: 'cafe', x: x + (i % 2) * 3.2, z, angle: i * 1.7 })), ...row([40, 20], [40, 42], 5).map(([x, z], i) => ({ kind: 'cafe', x: x - (i % 2) * 3.2, z, angle: i * 2.1 })),
    { kind: 'can', x: -13, z: 30, angle: 1 }, { kind: 'can', x: 13, z: 30, angle: 2 }, ...stand(-34, 17, N), ...stand(34, 17, N),
  ],
};
// The stadium takes two blocks. Its gates at both ends are open.
const stadium = {
  blocks: [{ x: 0, z: 0, w: 220, d: 100, corner: 5 }], ground: { x0: -120, z0: -60, x1: 120, z1: 60 }, look: 380,
  areas: [
    { style: 'pavers', x: 0, z: 0, w: 212, d: 92, tint: PLAZA },
    { style: 'grass', x: 0, z: 0, w: 99, d: 49 }, ...Array.from({ length: 5 }, (_, i) => ({ style: 'grass', mown: true, x: -36 + i * 18, z: 0, w: 9, d: 42 })),
    ...[[-91, -29], [-91, 29], [91, -29], [91, 29]].map(([x, z]) => ({ style: 'grass', x, z, w: 22, d: 26 })),
  ],
  landmarks: [{ kind: 'stadium', x: 0, z: 0 }],
  palms: palms([...row([107.9, 40], [107.9, -40], 6), ...row([-107.9, -40], [-107.9, 40], 6), ...row([78, -10], [102, -10], 3), ...row([78, 10], [102, 10], 3), ...row([-78, -10], [-102, -10], 3), ...row([-78, 10], [-102, 10], 3)]),
  trees: TREES([-1, 1].flatMap((s) => [[84, -36], [97, -34], [90, -24], [84, 36], [97, 34], [90, 24]].map(([x, z]) => [x * s, z]))),
  lamps: [...lamps([-90, 49.1], [90, 49.1], 7, S), ...lamps([90, -49.1], [-90, -49.1], 7, N), ...lamps([109.1, -31], [109.1, 35], 4, E), ...lamps([-109.1, -33], [-109.1, 33], 4, W)],
  props: [[80, -13, N], [80, 13, S], [-80, -13, N], [-80, 13, S], [98, -13, N], [-98, 13, S]].map(([x, z, angle]) => ({ model: 'bench', x, z, angle })),
  smash: [
    ...stand(86, -13.4, S), ...stand(92, 13.4, N), ...stand(-86, -13.4, S), ...stand(-92, 13.4, N),
    ...cones([74, -8], [74, -5.8], 2), ...cones([74, 5.8], [74, 8], 2), ...cones([-74, -8], [-74, -5.8], 2), ...cones([-74, 5.8], [-74, 8], 2),
    { kind: 'can', x: 77, z: 16, angle: 1 }, { kind: 'can', x: -77, z: -16, angle: 2 },
  ],
};

const designs = {
  tower: towerPlaza,
  stadium,
  downtown: {
    blocks: BLOCK, ground: GROUND, look: 0,
    areas: [{ style: 'grass', x: 0, z: -2, w: 26, d: 16 }],
    buildings: [
      { style: 'brick', x: -37, z: 37.5, w: 18, d: 15, floors: 4 },
      { style: 'plaster', x: -19.8, z: 38, w: 16, d: 14, floors: 2, tint: CREAM, shops: ['s'], roof: 'flat', awning: RED },
      { style: 'plaster', x: -3, z: 37, w: 17, d: 16, floors: 6, tint: [0.90, 0.88, 0.84], balconies: ['s', 'w'], roof: 'flat' },
      { style: 'plaster', x: 13.8, z: 36.5, w: 16, d: 17, floors: 4, tint: CLAY, balconies: ['s'], shops: ['s'], roof: 'flat', awning: BLUE },
      { style: 'plaster', x: 35, z: 34.5, w: 20, d: 21, floors: 10, tint: STONE, balconies: ['s', 'e'], roof: 'flat', solidRail: true },
      { style: 'plaster', x: -38, z: 20.5, w: 16, d: 18, floors: 3, tint: ROSE, balconies: ['w'], roof: 'tiles' },
      { style: 'plaster', x: -37, z: 1.5, w: 18, d: 18, floors: 7, tint: [0.88, 0.86, 0.80], balconies: ['w', 's'], roof: 'flat' },
      { style: 'brick', x: -37, z: -17.5, w: 18, d: 18, floors: 5 },
      { style: 'plaster', x: -36, z: -37, w: 20, d: 16, floors: 8, tint: SAND, balconies: ['w', 'n'], roof: 'flat' },
      { style: 'plaster', x: -13.5, z: -36.5, w: 21, d: 17, floors: 5, tint: WHITE, balconies: ['n'], shops: ['n'], roof: 'flat', awning: GREEN },
      { style: 'brick', x: 9.5, z: -36, w: 21, d: 18, floors: 6 },
      { style: 'plaster', x: 33.5, z: -33.5, w: 23, d: 23, floors: 11, tint: [0.80, 0.80, 0.80], balconies: ['n', 'e'], roof: 'flat' },
      { style: 'plaster', x: 36.5, z: 12, w: 17, d: 20, floors: 4, tint: ROSE, balconies: ['e'], roof: 'tiles' },
      { style: 'plaster', x: 36.5, z: -11, w: 17, d: 16, floors: 3, tint: CREAM, shops: ['e'], roof: 'flat', awning: RED },
    ],
    palms: palms([
      ...row([-47.9, 27], [-47.9, -40], 6), ...row([-31, 47.9], [40, 47.9], 6), ...row([47.9, -36], [47.9, 36], 5), ...row([-44.5, -47.9], [36, -47.9], 5),
    ]),
    trees: [[-5, -2, 0.72, 0.5], [6, -1, 0.7, 2.9]],
    lamps: [
      ...lamps([-49.1, 36], [-49.1, -38], 4, W), ...lamps([-38, 49.1], [38, 49.1], 4, S),
      ...lamps([49.1, -28], [49.1, 40], 3, E), ...lamps([-40, -49.1], [26, -49.1], 3, N),
    ],
    props: [
      { model: 'hydrant', x: -44.8, z: 48.9, angle: 0.4 }, { model: 'hydrant', x: 43, z: 48.8, angle: 1 },
      { model: 'utility', x: -46.7, z: 11, angle: W }, { model: 'utility', x: 44.4, z: -0.5, angle: E },
      { model: 'planter', x: -23, z: 45.6, angle: 0 }, { model: 'planter', x: -15.5, z: 45.6, angle: 0 }, { model: 'planter', x: 9.5, z: 45.8, angle: 0 },
    ],
    smash: [
      ...cones([4, 51.6], [22, 51.6], 7),                                 // road works
      ...row([-18, 12], [22, 12], 6).map(([x, z], i) => ({ kind: 'cafe', x, z: z + (i % 2) * 3, angle: i * 1.3 })),
      ...pile(-18, -18, 0), ...pile(20, -16, 0.4),
      ...row([-25, 26], [-25, -24], 6).map(([x, z], i) => ({ kind: i % 2 ? 'can' : 'crate', x, z, angle: i })),
      { kind: 'can', x: -27.2, z: 45.9, angle: 1 }, { kind: 'can', x: -25.9, z: 45.8, angle: 2.6 }, { kind: 'can', x: 4, z: 45.8, angle: 2 },
      { kind: 'can', x: 46.4, z: 23, angle: 0.5 }, { kind: 'can', x: -25.2, z: -45.9, angle: 4 },
    ],
  },

  // Hotel, market and car park
  market: {
    blocks: BLOCK, ground: GROUND, look: 14,
    areas: [{ style: 'grass', x: 30, z: 41.8, w: 28, d: 4.4 }, { style: 'parking', x: -17, z: -11, w: 58, d: 62 }],
    buildings: [
      { style: 'plaster', x: 30, z: 30, w: 30, d: 17, floors: 8, tint: WHITE, balconies: ['s', 'w', 'e'], roof: 'flat', solidRail: true },
      { style: 'plaster', x: 31, z: 10, w: 26, d: 18, floors: 3, tint: SAND, balconies: ['e'], roof: 'tiles' },
      { style: 'plaster', x: 33, z: -13, w: 22, d: 20, floors: 5, tint: STONE, balconies: ['e', 'w'], roof: 'flat' },
      { style: 'plaster', x: 31, z: -36, w: 28, d: 18, floors: 2, tint: CLAY, shops: ['n', 'w'], roof: 'flat', awning: BLUE },
    ],
    ramps: [
      { x: -4, z: 1, w: 5, d: 8, h: 1.45, angle: N },
      { x: -31, z: -24, w: 5, d: 8, h: 1.45, angle: S },
      { x: -20, z: 13, w: 6, d: 9, h: 1.9, angle: S },
    ],
    palms: palms([
      ...row([47.9, 40], [47.9, -40], 6), ...row([8, 47.9], [-42, 47.9], 5), ...row([-47.9, -40], [-47.9, 38.7], 6), ...row([-36, -47.9], [44.5, -47.9], 5),
      [41, 42.4], [35, 41.7], [26, 42], [19.5, 42.3],
    ]),
    lamps: [
      ...lamps([49.1, 34], [49.1, -37], 4, E), ...lamps([34, 49.1], [-38, 49.1], 4, S), ...lamps([-27, -49.1], [39, -49.1], 3, N),
    ],
    props: [
      { model: 'hydrant', x: -42, z: 48.8, angle: 3 }, { model: 'utility', x: 14.5, z: 27, angle: E },
      { model: 'covered_car', x: -43.4, z: 8, angle: E }, { model: 'covered_car', x: -43.4, z: -1.4, angle: E }, { model: 'covered_car', x: 9, z: -36, angle: W },
    ],
    smash: [
      ...row([3, 39.5], [-41, 39.5], 7).flatMap(([x, z]) => stand(x, z, S)),
      ...row([0, 29.5], [-38, 29.5], 6).flatMap(([x, z]) => stand(x, z, N)),
      ...row([5, 34], [-42, 34], 9).map(([x, z], i) => ({ kind: 'crate', x, z: z + (i % 2) * 1.6, angle: i })),
      ...pile(-4, -23, 0), ...pile(-10, -23, 0), ...pile(-32, -5, 0), ...pile(7, 10, E),
      ...row([-18, -38], [-18, -4], 9).map(([x, z], i) => ({ kind: 'cone', x: x + (i % 2 ? 1.2 : -1.2), z, angle: i })),
      ...cones([-42, 14], [-29, 14], 5),
      ...row([9, -9], [9, -28], 5).map(([x, z], i) => ({ kind: 'crate', x, z, angle: i * 2 })),
      { kind: 'can', x: 45, z: -1, angle: 1.7 },
    ],
  },

  park: {
    blocks: BLOCK, ground: GROUND, look: 18,
    areas: [
      { style: 'grass', x: 0, z: 0, w: 91, d: 91 },
      { style: 'path', x: 0, z: 0, w: 5, d: 91 }, { style: 'path', x: 0, z: -4, w: 91, d: 5 }, { style: 'path', x: 0, z: -3, w: 21, d: 21 },
    ],
    buildings: [
      { style: 'plaster', x: 0, z: 24, w: 14, d: 9, floors: 1, tint: WHITE, shops: ['n', 'e', 'w'], roof: 'tiles', awning: GREEN },
    ],
    ramps: [{ x: 19, z: -22, w: 5, d: 8, h: 1.45, angle: W }],
    hedges: [
      { from: [41.5, -41], to: [41.5, -29], height: 0.8 }, { from: [41.5, -22], to: [41.5, -9], height: 0.8 }, { from: [41.5, 3], to: [41.5, 37], height: 0.8 },
      { from: [-10, -43], to: [-40, -43], height: 0.8 }, { from: [-42, 4], to: [-42, 37], height: 0.8 },
    ],
    palms: palms([
      ...row([47.9, -30], [47.9, 37], 5), ...row([39, -47.9], [-42, -47.9], 6), ...row([-47.9, -39], [-47.9, 40], 6), ...row([-36, 47.9], [44.5, 47.9], 5),
    ]),
    trees: [
      [38, -33, 0.95, 0.4], [29, -37, 1.05, 2.0], [18, -38, 0.9, 3.7], [30, -26, 1.1, 5.1], [37, -18, 0.92, 4.4], [30, -12, 1.05, 0.9],
      [8, -35, 1.0, 1.9], [-11, -37, 1.08, 4.0], [-26, -33, 0.95, 0.2], [-37, -36, 1.0, 2.7], [-19, -22, 1.1, 5.5], [-34, -17, 1.0, 1.4],
      [-14, -15, 0.9, 3.1], [33, 6, 1.0, 2.3], [21, 11, 1.1, 0.1], [37, 20, 0.95, 5.2], [22, 28, 1.05, 3.8], [33, 38, 1.0, 1.1],
      [14, 38, 0.92, 4.7], [-20, 8, 1.05, 2.1], [-34, 13, 0.98, 0.7], [-22, 26, 1.1, 3.4], [-37, 32, 0.95, 5.8], [-15, 39, 1.0, 1.6],
    ],
    lamps: [
      ...lamps([49.1, -36], [49.1, 36], 4, E), ...lamps([34, -49.1], [-38, -49.1], 4, N), ...lamps([-27, 49.1], [39, 49.1], 3, S),
      [8, -1.5, S], [-8, -1.5, S], [0, -22, S], [0, 40, S],
    ],
    props: [
      { model: 'hydrant', x: 48.9, z: -42.5, angle: 2 },
      ...row([37, -44.9], [15, -44.9], 3).map(([x, z]) => ({ model: 'bench', x, z, angle: N })),
      { model: 'bench', x: 43.8, z: -26, angle: E }, { model: 'bench', x: 8, z: -11.5, angle: S }, { model: 'bench', x: -8, z: -11.5, angle: S },
      { model: 'bench', x: 12.5, z: 2, angle: W }, { model: 'bench', x: -12.5, z: 2, angle: E },
    ],
    smash: [
      ...cones([-51.6, -30], [-51.6, -12], 7),                            // road works
      ...row([-9, 14], [9, 14], 5).map(([x, z], i) => ({ kind: 'cafe', x, z: z + (i % 2) * 2.4, angle: i * 2.1 })),
      { kind: 'can', x: 43.4, z: -43.6, angle: 0.3 }, { kind: 'can', x: -45, z: -45, angle: 2 },
    ],
  },

  homes: {
    blocks: BLOCK, ground: GROUND, look: 19,
    areas: [
      { style: 'grass', x: 0, z: 0, w: 90, d: 90 },
      { style: 'path', x: -24, z: -38, w: 5, d: 13 }, { style: 'path', x: 20.5, z: -38, w: 5, d: 13 },
      { style: 'path', x: -24, z: 38.5, w: 5, d: 12 }, { style: 'path', x: 20.5, z: 38.5, w: 5, d: 12 },
    ],
    buildings: [
      { style: 'plaster', x: -34, z: -25.5, w: 17, d: 12, floors: 2, tint: [0.95, 0.90, 0.80], balconies: ['n'], roof: 'tiles', solidRail: true },
      { style: 'plaster', x: -13.5, z: -26, w: 18, d: 11, floors: 2, tint: [0.88, 0.76, 0.66], balconies: ['n'], roof: 'tiles' },
      { style: 'plaster', x: 8.5, z: -25.5, w: 17, d: 12, floors: 2, tint: WHITE, balconies: ['n', 's'], roof: 'flat', solidRail: true },
      { style: 'plaster', x: 33, z: -25.5, w: 18, d: 12, floors: 3, tint: ROSE, balconies: ['n', 'e'], roof: 'tiles' },
      { style: 'plaster', x: -33.8, z: 26.5, w: 18, d: 12, floors: 2, tint: CLAY, balconies: ['s', 'w'], roof: 'tiles' },
      { style: 'plaster', x: -11.5, z: 26.5, w: 16, d: 12, floors: 2, tint: WHITE, balconies: ['s', 'n'], roof: 'flat', solidRail: true },
      { style: 'plaster', x: 9, z: 26.5, w: 18, d: 12, floors: 2, tint: CREAM, balconies: ['s'], roof: 'tiles' },
      { style: 'plaster', x: 33, z: 26.5, w: 18, d: 13, floors: 3, tint: STONE, balconies: ['s', 'e'], roof: 'tiles' },
    ],
    walls: [
      { from: [-44, -44], to: [-26.6, -44], height: 0.9 }, { from: [-44, -44], to: [-44, -30], height: 0.9 },
      { from: [-21.4, -44], to: [-3, -44], height: 0.9 }, { from: [-1, -44], to: [17.9, -44], height: 0.9 },
      { from: [23.1, -44], to: [44, -44], height: 0.9 }, { from: [44, -44], to: [44, -18], height: 0.9 },
      { from: [-44, 44], to: [-26.6, 44], height: 0.9 }, { from: [-21.4, 44], to: [17.9, 44], height: 0.9 }, { from: [23.1, 44], to: [44, 44], height: 0.9 },
    ],
    hedges: [
      { from: [-43, -43], to: [-27, -43], height: 1.35 }, { from: [-21, -43], to: [-4, -43], height: 1.2 }, { from: [0, -43], to: [17.4, -43], height: 1.2 },
    ],
    pools: [{ x: -34, z: 2, w: 9, d: 5 }, { x: -12.5, z: -3, w: 10, d: 5 }, { x: 9, z: 2, w: 8, d: 5 }, { x: 33, z: -2, w: 10, d: 6 }],
    palms: palms([
      ...row([-47.9, -41], [-47.9, 40], 7), ...row([-33, -47.9], [40, -47.9], 6), ...row([47.9, -36], [47.9, 36], 5), ...row([-44.5, 47.9], [36, 47.9], 5),
      [-41, -39.5], [-28.5, -39], [-19.2, -5], [-6, 1.5], [26.6, 3], [40, -7], [-40.5, 8], [15.5, -4],
    ]),
    trees: [
      [-32, -37, 0.62, 3.3], [-9, -37.5, 0.66, 1.7], [12, -37.5, 0.6, 5.5], [36, -37, 0.62, 2.2], [-28, -8, 0.7, 0.8], [1.5, 8, 0.68, 4.1], [25, 8, 0.7, 2.6],
      [-29, 39, 0.6, 1.2], [0.5, 39, 0.62, 3.6], [38, 39, 0.6, 5.0],
    ],
    lamps: [
      ...lamps([-49.1, -35], [-49.1, 36], 4, W), ...lamps([-40, -49.1], [36, -49.1], 4, N),
      ...lamps([49.1, -40], [49.1, 26], 3, E), ...lamps([-40, 49.1], [26, 49.1], 3, S),
    ],
    props: [{ model: 'hydrant', x: -48.8, z: 43, angle: 5 }, { model: 'utility', x: -28.2, z: -44.8, angle: N }],
    smash: [
      ...cones([-51.6, 0], [-51.6, 18], 7),                               // road works
      { kind: 'can', x: -45.4, z: -2, angle: 5 },
      // Garden fences
      ...fence([-23.8, -30], [-23.8, 30]), ...fence([-2, -42.4], [-2, 42.4]), ...fence([20.7, -30], [20.7, 30]),
      ...fence([-43.5, 11], [-24.4, 11]), ...fence([-23.2, 11], [-2.6, 11]), ...fence([-1.4, 11], [20.1, 11]), ...fence([21.3, 11], [44, 11]),
    ],
  },

  // ---------- Downtown
  offices: {
    blocks: BLOCK, ground: GROUND, look: 100,
    areas: [{ style: 'pavers', x: 0, z: 0, w: 90, d: 90, tint: PLAZA }, { style: 'grass', x: 1, z: -22, w: 9, d: 30 }, { style: 'grass', x: -26, z: -4, w: 26, d: 14 }],
    buildings: [
      { style: 'glass', x: -25, z: 25, w: 30, d: 30, floors: 14 },
      { style: 'glass', x: 26, z: -24, w: 27, d: 33, floors: 10 },
      { style: 'glass', x: 27, z: 28, w: 30, d: 21, floors: 4 },
      { style: 'brick', x: -28, z: -29, w: 24, d: 21, floors: 6 },
    ],
    palms: palms(streetPalms),
    trees: [[1, -34, 0.66, 0.2], [1, -24, 0.7, 2.1], [1, -14, 0.64, 4.4], [-35, -4, 0.68, 1.1], [-26, -4, 0.72, 3.0], [-17, -4, 0.66, 5.2], [2, 40, 0.6, 0.9]],
    lamps: [...streetLamps, [6, 4, S], [2, 20, W], [-12, 4, S], [30, 9, S]],
    props: [
      { model: 'bench', x: -4.6, z: -30, angle: W }, { model: 'bench', x: -4.6, z: -18, angle: W }, { model: 'bench', x: 6.6, z: -24, angle: E },
      { model: 'bench', x: -31, z: 4.4, angle: S }, { model: 'bench', x: -21, z: 4.4, angle: S },
      { model: 'planter', x: 20, z: 15.6, angle: 0 }, { model: 'planter', x: 34, z: 15.6, angle: 0 }, { model: 'hydrant', x: -45, z: 48.8, angle: 1 }, { model: 'utility', x: -14.6, z: -30, angle: E },
    ],
    smash: [
      ...row([16, 3], [38, 3], 5).map(([x, z], i) => ({ kind: 'cafe', x, z: z + (i % 2) * 3.4, angle: i * 1.9 })),
      ...cones([26, 51.6], [42, 51.6], 6),
      { kind: 'can', x: 8, z: 10, angle: 1 }, { kind: 'can', x: -7.6, z: 12, angle: 2 }, { kind: 'can', x: 44, z: 6, angle: 3 }, { kind: 'can', x: -44, z: -12, angle: 4 },
    ],
  },

  // Shops on all four sides, with a car park and two jumps inside
  shopping: {
    blocks: BLOCK, ground: GROUND, look: 120,
    areas: [{ style: 'parking', x: 0, z: 0, w: 59, d: 59 }],
    buildings: [
      ...houseRow(-45, 37.5, 15, [[18, 2, CREAM, { awning: RED }], [20, 3, WHITE, { awning: BLUE }], [16, 2, CLAY, { awning: GREEN }], [22, 4, STONE, { awning: RED, balconies: ['s'] }], [14, 2, SAND, { awning: BLUE }]], { shops: ['s'] }),
      ...houseRow(-45, -37.5, 15, [[22, 3, ROSE, { awning: GREEN }], [14, 2, WHITE, { awning: RED }], [20, 4, CREAM, { awning: BLUE, balconies: ['n'] }], [16, 2, STONE, { awning: RED }], [18, 3, CLAY, { awning: GREEN }]], { shops: ['n'] }),
      ...houseColumn(-30, -37.5, 15, [[22, 2, SAND, { awning: BLUE }]], { shops: ['w'] }), ...houseColumn(4, -37.5, 15, [[26, 3, STONE, { awning: RED }]], { shops: ['w'] }),
      ...houseColumn(-30, 37.5, 15, [[26, 3, WHITE, { awning: GREEN }]], { shops: ['e'] }), ...houseColumn(8, 37.5, 15, [[22, 2, CLAY, { awning: RED }]], { shops: ['e'] }),
    ],
    ramps: [{ x: 5, z: -17, w: 5, d: 8, h: 1.45, angle: E }, { x: -5, z: 18, w: 5, d: 8, h: 1.45, angle: W }],
    palms: palms(streetPalms),
    lamps: [...streetLamps, [-12, 0, W], [12, 0, E]],
    props: [
      { model: 'hydrant', x: -44, z: 48.8, angle: 2 }, { model: 'hydrant', x: 44, z: -48.8, angle: 5 }, { model: 'covered_car', x: -26.6, z: -24, angle: E }, { model: 'covered_car', x: 26.4, z: 24.6, angle: W },
      { model: 'planter', x: -20, z: 45.7, angle: 0 }, { model: 'planter', x: 14, z: 45.7, angle: 0 }, { model: 'planter', x: -8, z: -45.7, angle: 0 }, { model: 'utility', x: -28.6, z: 20, angle: E },
    ],
    smash: [
      ...pile(20, -17, E), ...pile(-20, 18, E), ...cones([-20, -6], [-6, -6], 5), ...cones([6, 7], [20, 7], 5),
      ...row([-24, -27], [-10, -27], 4).map(([x, z], i) => ({ kind: 'crate', x, z, angle: i })),
      { kind: 'can', x: -4, z: 46, angle: 1 }, { kind: 'can', x: 26, z: 46, angle: 2 }, { kind: 'can', x: -30, z: -46, angle: 3 }, { kind: 'can', x: 46, z: -10, angle: 4 }, { kind: 'can', x: -46, z: 12, angle: 0 },
    ],
  },

  // Open square with a large fountain
  square: {
    blocks: BLOCK, ground: GROUND, look: 140,
    areas: [{ style: 'pavers', x: 0, z: 0, w: 92, d: 92, tint: PLAZA }],
    fountains: [{ x: 8, z: 9, r: 6.5 }],
    buildings: [
      ...houseRow(-45, -38, 14, [[18, 5, STONE], [18, 4, CREAM], [18, 5, WHITE], [18, 4, ROSE], [18, 5, SAND]], { shops: ['s', 'n'], balconies: ['s'], awning: RED }),
      ...houseColumn(-31, -38, 14, [[25, 4, WHITE], [26, 5, CLAY], [25, 4, STONE]], { shops: ['e', 'w'], balconies: ['e'], awning: GREEN }),
    ],
    palms: palms([...row([47.9, 40], [47.9, -40], 6), ...row([-32, 47.9], [40, 47.9], 6)]),
    trees: [
      ...row([-18, 39], [30, 39], 5).map(([x, z], i) => [x, z, 0.62 + (i % 2) * 0.05, i * 1.4]), ...row([39, 30], [39, -18], 5).map(([x, z], i) => [x, z, 0.62 + (i % 2) * 0.05, i * 2.2]),
    ],
    lamps: [...streetLamps, [-4, -3, S], [20, -3, S], [-4, 21, N], [20, 21, N], [-20, 10, E], [8, 31, N]],
    props: [
      { model: 'bench', x: 8, z: -3, angle: N }, { model: 'bench', x: 8, z: 21, angle: S }, { model: 'bench', x: -4, z: 9, angle: W }, { model: 'bench', x: 20, z: 9, angle: E },
      ...row([-12, 35.6], [24, 35.6], 4).map(([x, z]) => ({ model: 'bench', x, z, angle: N })), { model: 'hydrant', x: 44, z: 48.8, angle: 0 },
    ],
    smash: [
      ...row([-24, -24], [36, -24], 8).map(([x, z], i) => ({ kind: 'cafe', x, z: z + (i % 2) * 4, angle: i * 1.7 })),
      ...row([-25, -10], [-25, 34], 6).map(([x, z], i) => ({ kind: 'cafe', x: x + (i % 2) * 3.4, z, angle: i * 2.3 })),
      { kind: 'can', x: -8, z: 28, angle: 1 }, { kind: 'can', x: 28, z: 28, angle: 2 }, { kind: 'can', x: 30, z: -10, angle: 3 },
    ],
  },

  // ---------- Beach. The sea is on the side of -x.
  beachhotels: {
    blocks: BLOCK, ground: GROUND, look: 160,
    areas: [
      { style: 'grass', x: -8, z: 0, w: 74, d: 90 }, { style: 'pavers', x: 0, z: -22, w: 26, d: 17, tint: PLAZA }, { style: 'pavers', x: 0, z: 22, w: 26, d: 21, tint: PLAZA },
      { style: 'path', x: -14, z: 1.5, w: 62, d: 6 }, { style: 'parking', x: 35, z: -16, w: 19, d: 56 },
    ],
    buildings: [
      { style: 'plaster', x: -30, z: -23, w: 17, d: 41, floors: 9, tint: WHITE, balconies: ['w', 'e'], roof: 'flat', solidRail: true },
      { style: 'plaster', x: -30, z: 25, w: 17, d: 38, floors: 12, tint: [0.92, 0.88, 0.8], balconies: ['w', 'e'], roof: 'flat', solidRail: true },
      { style: 'plaster', x: 34, z: 32, w: 21, d: 25, floors: 2, tint: CREAM, shops: ['s', 'w', 'e'], roof: 'tiles', awning: BLUE },
    ],
    pools: [{ x: 0, z: -22, w: 16, d: 8 }, { x: 0, z: 22, w: 14, d: 12 }],
    hedges: [{ from: [20, -42], to: [20, -8], height: 1.2 }, { from: [-17, 42], to: [18, 42], height: 0.8 }, { from: [-17, -42], to: [16, -42], height: 0.8 }],
    palms: palms([...streetPalms, [-14, -34], [-16, -10], [13, -35], [15.5, -8], [-15, 10], [-15, 34], [15.6, 9], [16.6, 36], [0, -36], [0, 37], [-6, 8.4], [6, -7], [17, 24]]),
    lamps: [...streetLamps, [-14, -4, S], [12, 6.4, N], [-14, 22, E]],
    props: [
      { model: 'covered_car', x: 40.6, z: -30, angle: W }, { model: 'covered_car', x: 40.6, z: -8, angle: W }, { model: 'bench', x: -46.6, z: 0, angle: W }, { model: 'bench', x: -9, z: 5.4, angle: N }, { model: 'bench', x: 3, z: 5.4, angle: N },
      { model: 'hydrant', x: 48.8, z: 16, angle: 0 }, { model: 'planter', x: 26, z: 44.9, angle: 0 }, { model: 'planter', x: 42, z: 44.9, angle: 0 },
    ],
    smash: [
      ...row([-11, -28], [-11, -16], 3).map(([x, z], i) => ({ kind: 'cafe', x, z, angle: i })), ...row([11, -28], [11, -16], 3).map(([x, z], i) => ({ kind: 'cafe', x, z, angle: i * 2 })),
      ...row([11, 15], [11, 29], 3).map(([x, z], i) => ({ kind: 'cafe', x, z, angle: i * 1.4 })), ...cones([30, 9], [40, 9], 4), ...pile(33, -38, 0),
      { kind: 'can', x: -19, z: 1, angle: 1 }, { kind: 'can', x: 22, z: 16, angle: 2 }, { kind: 'can', x: -45.6, z: -4, angle: 3 },
    ],
  },

  // Small cafes under palms, and a place to jump
  cafes: {
    blocks: BLOCK, ground: GROUND, look: 170,
    areas: [
      { style: 'grass', x: 0, z: 0, w: 91, d: 91 }, { style: 'pavers', x: -28, z: 0, w: 34, d: 91, tint: PLAZA }, { style: 'path', x: 17, z: 0, w: 56, d: 7 }, { style: 'pavers', x: 22, z: -26, w: 44, d: 30, tint: PLAZA },
    ],
    buildings: [
      { style: 'plaster', x: -22, z: -32, w: 15, d: 11, floors: 1, tint: WHITE, shops: ['w', 's', 'n'], roof: 'tiles', awning: RED },
      { style: 'plaster', x: -22, z: -10, w: 13, d: 13, floors: 2, tint: CREAM, shops: ['w', 's', 'n'], balconies: ['w'], roof: 'flat', awning: BLUE },
      { style: 'plaster', x: -22, z: 13, w: 15, d: 11, floors: 1, tint: ROSE, shops: ['w', 's', 'n'], roof: 'tiles', awning: GREEN },
      { style: 'plaster', x: -22, z: 34, w: 13, d: 12, floors: 2, tint: WHITE, shops: ['w', 's', 'n'], balconies: ['w'], roof: 'tiles', awning: RED },
    ],
    ramps: [{ x: 14, z: -32, w: 5, d: 8, h: 1.45, angle: E }, { x: 30, z: -21, w: 6, d: 9, h: 1.9, angle: W }],
    palms: palms([
      ...streetPalms, ...row([8, 10], [40, 10], 5), ...row([12, 22], [38, 22], 4), ...row([8, 34], [40, 34], 5), [-8, -22], [-8, 2], [-8, 24], [-36, -21], [-36, 1.5], [-36, 24],
    ]),
    lamps: [...streetLamps, [-32, -21, W], [-32, 24, W], [0, 5, S], [30, 5, S]],
    props: [
      ...row([-44, -36], [-44, 36], 5).map(([x, z]) => ({ model: 'bench', x, z, angle: W })), { model: 'bench', x: 16, z: 5, angle: N }, { model: 'bench', x: 24, z: 28, angle: S }, { model: 'hydrant', x: 48.8, z: 20, angle: 1 },
    ],
    smash: [
      ...[-32, -10, 13, 34].flatMap((z, k) => [[-33, z - 3], [-33.6, z + 3], [-37.4, z + 1]].map(([x, zz], i) => ({ kind: 'cafe', x, z: zz, angle: i * 2 + k }))),
      ...stand(8, -9.5, S), ...stand(36, -8.6, S), ...cones([4, -15], [4, -36], 6),
      { kind: 'can', x: -30, z: 2, angle: 1 }, { kind: 'can', x: 3, z: 8, angle: 2 }, { kind: 'can', x: 42, z: -8, angle: 3 },
    ],
  },

  // ---------- Villas
  villas: {
    blocks: BLOCK, ground: GROUND, look: 180,
    areas: [
      { style: 'grass', x: 0, z: 0, w: 90, d: 90 }, { style: 'path', x: -36, z: -37.6, w: 5, d: 14 }, { style: 'path', x: 38, z: -38, w: 5, d: 13 }, { style: 'path', x: -38, z: 39, w: 5, d: 12 }, { style: 'path', x: 36.5, z: 39.6, w: 5, d: 11 },
      { style: 'pavers', x: -28, z: -7, w: 22, d: 14, tint: PLAZA }, { style: 'pavers', x: 26, z: -2, w: 24, d: 13, tint: PLAZA }, { style: 'pavers', x: -25, z: 14.5, w: 20, d: 12, tint: PLAZA }, { style: 'pavers', x: 24, z: 14, w: 18, d: 11, tint: PLAZA },
    ],
    buildings: [
      { style: 'plaster', x: -28, z: -24.5, w: 22, d: 13, floors: 2, tint: WHITE, balconies: ['s', 'n'], roof: 'tiles', solidRail: true },
      { style: 'plaster', x: -12.5, z: -23, w: 9, d: 9, floors: 1, tint: WHITE, balconies: [], roof: 'flat' },
      { style: 'plaster', x: 26, z: -25, w: 24, d: 13, floors: 3, tint: [0.93, 0.92, 0.9], balconies: ['s', 'e', 'w'], roof: 'flat', solidRail: true },
      { style: 'plaster', x: 20, z: -14, w: 10, d: 9, floors: 1, tint: [0.93, 0.92, 0.9], shops: ['s'], roof: 'flat', awning: SAND },
      { style: 'plaster', x: -25, z: 28, w: 26, d: 13, floors: 2, tint: CREAM, balconies: ['n', 's'], roof: 'tiles' },
      { style: 'plaster', x: 24, z: 28, w: 20, d: 14, floors: 3, tint: CLAY, balconies: ['n', 's'], roof: 'tiles', solidRail: true },
    ],
    pools: [{ x: -28, z: -7, w: 14, d: 6 }, { x: 27, z: -2, w: 15, d: 6 }, { x: -25, z: 14.5, w: 12, d: 5 }, { x: 24, z: 14, w: 11, d: 5 }],
    walls: [
      { from: [-44, -44], to: [-39, -44], height: 0.9 }, { from: [-33, -44], to: [35, -44], height: 0.9 }, { from: [41, -44], to: [44, -44], height: 0.9 },
      { from: [-44, 44], to: [-41, 44], height: 0.9 }, { from: [-35, 44], to: [33.5, 44], height: 0.9 }, { from: [39.5, 44], to: [44, 44], height: 0.9 },
      { from: [-44, -44], to: [-44, 44], height: 0.9 }, { from: [44, -44], to: [44, 44], height: 0.9 },
    ],
    hedges: [
      { from: [0, -42.8], to: [0, -6], height: 1.35 }, { from: [0, 8], to: [0, 42.8], height: 1.35 }, { from: [-42.8, 3.5], to: [-8, 3.5], height: 1.2 }, { from: [8, 5.5], to: [42.8, 5.5], height: 1.2 },
      { from: [-32, -42.6], to: [-4, -42.6], height: 1.2 }, { from: [4, 42.6], to: [32, 42.6], height: 1.2 },
    ],
    palms: palms([
      ...streetPalms, [-41, -14], [-15, -13], [-12, -4], [-41, -2], [10, -8], [40.6, -9], [40.6, 2], [12, 2], [-40, 12], [-40, 20], [-11, 12], [-10, 20], [11, 12], [12, 20], [38, 12], [40, 21],
    ]),
    trees: [[-8, -34, 0.68, 1.0], [8, -36, 0.66, 2.7], [-6, 32, 0.7, 4.2], [7, 34, 0.68, 5.6], [40, 32, 0.6, 0.4]],
    lamps: streetLamps,
    props: [{ model: 'hydrant', x: -44, z: 48.8, angle: 1 }, { model: 'utility', x: 32, z: -45, angle: N }, { model: 'covered_car', x: 38, z: -39.4, angle: S }, { model: 'bench', x: -28, z: -1.4, angle: S }],
    smash: [
      { kind: 'cafe', x: -19.4, z: -6, angle: 1 }, { kind: 'cafe', x: 16.6, z: -2, angle: 2 }, { kind: 'cafe', x: -33.6, z: 15, angle: 3 }, { kind: 'cafe', x: 31.6, z: 14, angle: 4 },
      { kind: 'can', x: -39.6, z: -46, angle: 1 }, { kind: 'can', x: 41.4, z: -46, angle: 2 }, { kind: 'can', x: -34.6, z: 46, angle: 3 }, { kind: 'can', x: 33, z: 46, angle: 0 },
    ],
  },

  // Narrow town houses with long gardens
  terraces: {
    blocks: BLOCK, ground: GROUND, look: 200,
    areas: [{ style: 'grass', x: 0, z: 0, w: 90, d: 61 }, { style: 'path', x: 0, z: 0, w: 90, d: 7 }],
    buildings: [-1, 1].flatMap((k) => houseRow(-45, k * 36.5, 11,
      Array.from({ length: 10 }, (_, i) => [9, 3 - ((i + (k > 0 ? 1 : 0)) % 4 === 3 ? 1 : 0), [WHITE, STONE, CREAM, WHITE, ROSE][(i * 2 + (k > 0 ? 1 : 0)) % 5], (i + (k > 0 ? 1 : 0)) % 3 === 0 ? { wall: 'bricks', tint: [1, 1, 1] } : {}]),
      { roof: 'gable', ridge: 'x' })),
    palms: palms([...row([-47.9, -24], [-47.9, 24], 4), ...row([47.9, 24], [47.9, -24], 4)]),
    trees: [
      ...row([-40, -20], [40, -20], 7).map(([x, z], i) => [x, z + (i % 3) * 3, 0.5 + (i % 3) * 0.07, i * 1.9]), ...row([-34, 18], [36, 18], 6).map(([x, z], i) => [x, z + (i % 3) * 3, 0.5 + (i % 3) * 0.06, i * 2.7]),
      ...row([-36, 47.7], [36, 47.7], 6).map(([x, z], i) => [x, z, 0.5, i]), ...row([-36, -47.7], [36, -47.7], 6).map(([x, z], i) => [x, z, 0.5, i * 1.3]),
    ],
    lamps: [...streetLamps, [-30, 4.2, N], [0, 4.2, N], [30, 4.2, N]],
    props: [{ model: 'hydrant', x: 44, z: 48.8, angle: 3 }, { model: 'utility', x: -45.2, z: 4.6, angle: W }, { model: 'bench', x: -14, z: 4.6, angle: N }, { model: 'bench', x: 14, z: -4.6, angle: S }],
    smash: [
      ...[-27, -9, 9, 27].flatMap((x) => [...fence([x, -30.6], [x, -6.4]), ...fence([x, 6.4], [x, 30.6])]),
      ...[[-44, -28], [-26, -10], [-8, 8], [10, 26], [28, 44]].flatMap(([a, b]) => [...fence([a, -6], [b - 4, -6]), ...fence([a + 4, 6], [b, 6])]),
      ...row([-36, 45.6], [40, 45.6], 6).map(([x, z], i) => ({ kind: 'can', x, z, angle: i })), ...row([-40, -45.6], [36, -45.6], 6).map(([x, z], i) => ({ kind: 'can', x, z, angle: i * 2 })),
      { kind: 'table', x: -18, z: -14, angle: 1 }, { kind: 'cafe', x: 18, z: -12, angle: 2 }, { kind: 'cafe', x: 0, z: 14, angle: 0 }, { kind: 'table', x: 34, z: 12, angle: 2 },
    ],
  },

  // ---------- Old town
  alleys: {
    blocks: BLOCK, ground: GROUND, look: 230,
    areas: [{ style: 'pavers', x: 0, z: 0, w: 94, d: 94 }],
    buildings: [
      ...[
        [-36, 18, [[-35, 20, 3], [-10, 20, 2], [14, 18, 4], [37, 16, 3]]], [-12, 20, [[-37, 16, 2], [-15, 18, 3], [10, 22, 2], [36, 18, 4]]],
        [11, 16, [[-34, 22, 4], [-8, 20, 3], [17, 18, 3], [38, 14, 2]]], [35, 20, [[-36, 18, 3], [-12, 20, 4], [12, 18, 2], [36, 18, 3]]],
      ].flatMap(([x, w, list], c) => list.map(([z, d, floors], r) => {
        const i = c * 4 + r;
        const street = [...(c === 0 ? ['w'] : []), ...(c === 3 ? ['e'] : []), ...(r === 0 ? ['n'] : []), ...(r === 3 ? ['s'] : [])];
        return {
          style: 'plaster', x, z, w, d, floors, tint: [SAND, CREAM, ROSE, CLAY, WHITE][(i * 3) % 5], roof: i % 3 === 0 ? 'tiles' : 'gable', shops: i % 2 ? street : i % 4 === 0 ? ['s'] : [],
          balconies: i % 5 === 2 ? street : [], awning: [RED, GREEN, BLUE][i % 3],
        };
      })),
    ],
    lamps: [...streetLamps, [-26.2, -22.5, E], [-23, 2.6, W], [-1.2, -26.4, E], [-1.4, 4, E], [2.4, 28.6, W], [22, -22, E], [22, 25, W], [-24.6, 26, E]],
    trees: [[22, 0.6, 0.55, 1.2], [-24.6, -45.6, 0.5, 2.2]],
    props: [{ model: 'bench', x: -25.6, z: -5, angle: E }, { model: 'bench', x: 20.4, z: 14, angle: E }, { model: 'planter', x: 0.4, z: 14, angle: E }, { model: 'planter', x: -23, z: 34, angle: E }, { model: 'hydrant', x: 45, z: 48.8, angle: 2 }],
    smash: [
      ...stand(-24.4, -26, E), ...stand(22, 4, E), ...stand(0.6, 24.6, S),
      ...barrels([[-26, 10], [-25.2, 10.6], [20, -14], [20.2, -13], [1.8, -32], [24, 34], [-0.8, 38]]),
      ...row([-22.8, 10], [-22.8, 20], 4).map(([x, z], i) => ({ kind: 'crate', x, z, angle: i })), ...row([24, -30], [24, -40], 4).map(([x, z], i) => ({ kind: 'crate', x: x - (i % 2), z, angle: i * 2 })),
      { kind: 'cafe', x: 0.6, z: -16, angle: 1 }, { kind: 'cafe', x: 0.4, z: -11, angle: 2 }, { kind: 'cafe', x: 22, z: 40, angle: 3 }, { kind: 'can', x: -26, z: -40, angle: 1 }, { kind: 'can', x: 2.2, z: 42, angle: 2 },
    ],
  },

  church: {
    blocks: BLOCK, ground: GROUND, look: 260,
    areas: [
      { style: 'pavers', x: 0, z: 0, w: 92, d: 92 }, { style: 'grass', x: 31, z: -15, w: 26, d: 58 }, { style: 'grass', x: -17, z: -20, w: 18, d: 46 },
    ],
    buildings: [
      { style: 'church', x: 5, z: -14, w: 16, d: 36, floors: 3, tint: [0.95, 0.94, 0.9], roof: 'gable', front: 's' },
      ...houseColumn(-45, -37, 16, [[24, 3, CREAM, { roof: 'gable', ridge: 'z' }], [22, 2, ROSE, { roof: 'gable', ridge: 'z' }]], { shops: ['w'], awning: GREEN }),
      ...houseColumn(9, -37, 16, [[18, 3, SAND, { roof: 'tiles' }], [18, 4, CLAY, { roof: 'gable', ridge: 'z' }]], { shops: ['w', 'e'], awning: RED }),
    ],
    fountains: [{ x: 5, z: 31, r: 3.4 }],
    hedges: [{ from: [19, 13.4], to: [43, 13.4], height: 0.8 }, { from: [19, -43], to: [43, -43], height: 0.8 }, { from: [-9, -42.6], to: [-25, -42.6], height: 0.8 }],
    palms: palms([[-16, 6], [26, 20]]),
    trees: [
      [24, -36, 1.0, 0.3], [37, -30, 1.05, 1.7], [26, -20, 0.95, 3.3], [38, -13, 1.0, 5.0], [25, -4, 0.98, 2.2], [37, 5, 0.9, 4.1], [-17, -34, 0.8, 0.9], [-18, -20, 0.85, 2.8], [-16, -6, 0.75, 4.8],
      [-14, 22, 0.6, 1.0], [-14, 38, 0.6, 2.0], [24, 26, 0.62, 3.0], [24, 38, 0.6, 4.0],
    ],
    lamps: [...streetLamps, [-3, 17, S], [13, 17, S], [-3, 40, N], [13, 40, N], [18, -14, E]],
    props: [
      { model: 'bench', x: -3.4, z: 26, angle: W }, { model: 'bench', x: -3.4, z: 35, angle: W }, { model: 'bench', x: 13.4, z: 26, angle: E }, { model: 'bench', x: 13.4, z: 35, angle: E }, { model: 'bench', x: 31, z: -8, angle: S },
      { model: 'hydrant', x: 48.8, z: 30, angle: 1 },
    ],
    smash: [
      ...stand(32, 24, W), ...stand(32, 33, W), ...stand(39, 28, E), ...row([-25, 14], [-25, 40], 5).map(([x, z], i) => ({ kind: 'cafe', x: x + (i % 2) * 3, z, angle: i * 1.6 })),
      { kind: 'can', x: 17, z: 20, angle: 1 }, { kind: 'can', x: -8, z: 44, angle: 2 }, { kind: 'can', x: 40, z: 42, angle: 3 },
    ],
  },

  // Brick market hall with stalls around it
  coveredmarket: {
    blocks: BLOCK, ground: GROUND, look: 280,
    areas: [{ style: 'pavers', x: 0, z: 0, w: 93, d: 93 }],
    buildings: [
      { style: 'hall', wall: 'bricks', x: 0, z: 0, w: 48, d: 22, floors: 3, tint: [1, 1, 1], gates: ['n', 's'], gateTint: [0.09, 0.2, 0.14] },
      ...houseRow(-45, -38, 14, [[16, 3, CREAM, { roof: 'gable', awning: RED }], [20, 2, CLAY, { roof: 'tiles', awning: GREEN }], [18, 4, WHITE, { roof: 'gable', awning: BLUE }], [20, 3, ROSE, { roof: 'tiles', awning: RED }], [16, 2, SAND, { roof: 'gable', awning: GREEN }]], { shops: ['n', 's'] }),
    ],
    palms: palms([...row([-32, 47.9], [40, 47.9], 6)]),
    trees: [[-38, -20, 0.7, 1], [38, -20, 0.7, 2], [-38, 40, 0.66, 3], [38, 40, 0.66, 4], [-38, 4, 0.7, 5], [38, 4, 0.7, 0]],
    lamps: [...streetLamps, [-28, 14.6, N], [28, 14.6, N], [-28, -14.6, S], [28, -14.6, S], [0, 37.6, N]],
    props: [{ model: 'bench', x: -36, z: 12, angle: E }, { model: 'bench', x: 36, z: 12, angle: W }, { model: 'utility', x: -25, z: 7, angle: W }, { model: 'hydrant', x: -44, z: 48.8, angle: 4 }],
    smash: [
      ...row([-24, 21], [24, 21], 7).flatMap(([x, z]) => stand(x, z, S)), ...row([-27, 32], [27, 32], 8).flatMap(([x, z]) => stand(x, z, N)), ...row([-20, -21], [20, -21], 5).flatMap(([x, z]) => stand(x, z, S)),
      ...row([-28, 26.5], [28, 26.5], 10).map(([x, z], i) => ({ kind: 'crate', x, z: z + (i % 2) * 1.2, angle: i })), ...barrels([[25.4, -6], [26.2, -5.2], [25.6, 5], [-25.6, -4], [-26.4, -4.8]]),
      ...pile(-34, 24, E), ...pile(34, 26, E), { kind: 'can', x: -16, z: 14, angle: 1 }, { kind: 'can', x: 16, z: 14, angle: 2 }, { kind: 'can', x: 0, z: -14.6, angle: 3 },
    ],
  },

  // ---------- Port and industry
  warehouses: {
    blocks: BLOCK, ground: GROUND, look: 300,
    areas: [{ style: 'parking', plain: true, x: 0, z: 0, w: 95, d: 95 }],
    buildings: [
      { style: 'hall', x: -24, z: -27, w: 36, d: 26, floors: 3, tint: SHEET, gates: ['s', 'n'], gateTint: [0.16, 0.25, 0.36] },
      { style: 'hall', wall: 'bricks', x: 24, z: -27, w: 34, d: 26, floors: 3, tint: [1, 1, 1], gates: ['s', 'n'], gateTint: [0.32, 0.12, 0.07] },
      { style: 'hall', x: -26, z: 29, w: 34, d: 24, floors: 2, tint: [0.78, 0.74, 0.64], gates: ['n', 's'], gateTint: [0.17, 0.3, 0.2] },
      { style: 'plaster', wall: 'bricks', x: 31, z: 33, w: 20, d: 14, floors: 2, tint: [1, 1, 1], roof: 'flat' },
    ],
    ramps: [{ x: 6, z: 2, w: 6, d: 9, h: 1.9, angle: E }, { x: 4, z: 30, w: 5, d: 8, h: 1.45, angle: N }],
    lamps: [...streetLamps, [0, -12, S], [-44, 2, E], [44, 6, W], [16, 40, W]],
    props: [
      { model: 'barrier', x: -8, z: -6, angle: 0.1 }, { model: 'barrier', x: -10, z: -6.2, angle: -0.1 }, { model: 'barrier', x: 38, z: 12, angle: 0.4 }, { model: 'barrier', x: 40, z: 11.4, angle: 0.1 },
      { model: 'covered_car', x: 24, z: 20, angle: E }, { model: 'covered_car', x: -42, z: 8, angle: S }, { model: 'utility', x: 0, z: -30, angle: S }, { model: 'hydrant', x: 44, z: 48.8, angle: 2 },
    ],
    smash: [
      ...pile(20, 2, E), ...pile(28, 5, E), ...pile(-34, 12, 0), ...pile(-20, -10, 0),
      ...barrels([[-4, -36], [-3.2, -36.6], [-2.4, -36], [-3.4, -35], [16, 24], [16.8, 24.6], [17.4, 23.8], [-6.6, 20], [-6.4, 21], [40, -10], [40.8, -9.2]]),
      ...row([-14, 6], [-30, 6], 6).map(([x, z], i) => ({ kind: 'crate', x, z: z + (i % 3), angle: i })), ...cones([14, -8], [34, -8], 6), ...cones([-26, 44.6], [-8, 44.6], 5),
      ...row([4, 14], [4, 18], 2).map(([x, z], i) => ({ kind: 'crate', x: x + i, z, angle: i })),
    ],
  },

  containers: {
    blocks: BLOCK, ground: GROUND, look: 320,
    areas: [{ style: 'parking', plain: true, x: 0, z: 0, w: 95, d: 95 }],
    buildings: [{ style: 'plaster', x: 37, z: 1, w: 14, d: 9, floors: 2, tint: [0.88, 0.88, 0.85], roof: 'flat' }],
    containers: [-38, -14, 15, 38].flatMap((z, r) => [-38, -31, -24, -17, 10, 17, 24, 31, 38].flatMap((x, i) => ((i * 5 + r * 3) % 7 === 0 ? [] : stack(x, z, 1 + ((i * 3 + r * 5) % 3), i + r * 2))))
      .concat(stack(-41, 0, 2, 3, E), stack(-36.6, 0, 1, 5, E), stack(-4, -36, 1, 1, E), stack(-4, 36, 2, 4, E)),
    ramps: [{ x: 4, z: -26, w: 5, d: 8, h: 1.45, angle: E }, { x: -8, z: 26.5, w: 5, d: 8, h: 1.45, angle: W }],
    lamps: [...streetLamps, [-3, -14, S], [-3, 15, S], [26, 0, W]],
    props: [
      { model: 'barrier', x: 3, z: 44, angle: 0 }, { model: 'barrier', x: 5, z: 44, angle: 0 }, { model: 'barrier', x: 28, z: 6, angle: E }, { model: 'barrier', x: 28, z: -4, angle: E }, { model: 'utility', x: 29.6, z: 2, angle: W }, { model: 'hydrant', x: -44, z: 48.8, angle: 1 },
      { model: 'covered_car', x: 20, z: 3, angle: S },
    ],
    smash: [
      ...barrels([[-10, -9], [-9.2, -9.6], [-10.4, -8], [6, 20], [6.8, 20.6], [30, -8.6], [-22, 32], [-21.2, 32.6], [40, 30]]),
      ...pile(20, -26, E), ...pile(-24, 26.5, E), ...pile(-16, 2, 0.3), ...cones([-20, -3], [8, -3], 8),
      ...row([-34, -26], [-18, -26], 5).map(([x, z], i) => ({ kind: 'crate', x, z: z + (i % 2), angle: i })), ...row([14, 26], [36, 26], 5).map(([x, z], i) => ({ kind: 'crate', x, z: z + (i % 2), angle: i * 2 })),
    ],
  },

  // Between the outer streets and the ring road. All of these look towards +z, where the city is. The ones with
  // a gate leave room at +x for a street that leads to the ring road.
  edge: outerRow(false),
  edgeGate: outerRow(true),
  lawn: lawn(false),
  lawnGate: lawn(true),
  harborHouses: harborHouses(false),
  harborHousesGate: harborHouses(true),
  // Next to the inlet under the bridge: two houses, and a path behind the water
  harborInlet: {
    blocks: [{ x: -26.5, z: 0, w: 67, d: 37, corner: 0.05 }, { x: 33.5, z: 13.5, w: 53, d: 10, corner: 0.05 }], ground: { x0: -60, z0: 18.5, x1: 60, z1: 28.5 }, look: 150,
    areas: [{ style: 'pavers', x: -27, z: -13.2, w: 62, d: 8.4, tint: PLAZA }],
    buildings: [[-47, 20, 4, CREAM], [-24, 18, 3, WHITE]].map(([x, w, floors, tint], i) => ({ style: 'plaster', x, z: 1.5, w, d: 15, floors, tint, roof: i ? 'tiles' : 'flat', detail: ['s', 'n'], balconies: ['n', 's'], shops: ['n', 's'], awning: i ? BLUE : GREEN })),
    walls: [{ from: [7, -16.8], to: [7, 7.7], height: 0.6, pier: true }, { from: [7, 7.7], to: [60, 7.7], height: 0.6, pier: true }],
    palms: palms([[-54, 16.4], [-36, 16.4], [-10, 16.4], [14, 15.6], [28, 15.6], [42, 15.6], [56, 15.6], [0, 10], [0, -4]]),
    lamps: [...lamps([-40, -17.4], [-6, -17.4], 2, N), ...lamps([10, 17.4], [52, 17.4], 3, S)],
    props: [{ model: 'bench', x: -36, z: -15.6, angle: N }, { model: 'bench', x: 4, z: 3, angle: E }, { model: 'bench', x: 4, z: -8, angle: E }, { model: 'bench', x: 21, z: 11, angle: N }, { model: 'bench', x: 49, z: 11, angle: N }],
    smash: [...[-50, -44, -27, -21].map((x, i) => ({ kind: 'cafe', x, z: -11.6 - (i % 2) * 1.2, angle: i * 1.3 })), ...stand(-9, -12, N), { kind: 'can', x: -34, z: -9, angle: 1 }],
  },
  harborHalls: harborHalls(false),
  harborHallsGate: harborHalls(true),
  corner: {
    blocks: [{ x: 0, z: -5, w: 44, d: 34, corner: 0.05 }, { x: 5, z: 17, w: 34, d: 10, corner: 0.05 }], ground: { x0: -22, z0: 12, x1: -12, z1: 22 }, look: 33,
    buildings: [outerHouse(0.8, -0.8, 15.5, 15.5, 4, ['s', 'w', 'n', 'e'])],
    walls: [{ from: [-22, 7.6], to: [-7.6, 7.6], height: 1.7 }, { from: [-7.6, 7.6], to: [-7.6, 22], height: 1.7 }],
  },
  // Corner of the hills: open, because a lane begins there. Walls close the gardens at both sides.
  cornerHill: {
    ground: { x0: -22, z0: 12, x1: -12, z1: 22 }, look: 33,
    walls: [{ from: [-21.8, 7.6], to: [-21.8, -21.6], height: 1.7 }, { from: [-7.6, 21.8], to: [21.6, 21.8], height: 1.7 }],
    trees: [[-13, -13, 0.85, 1.2], [13, 13.5, 0.9, 3.1]], palms: palms([[-17, -3], [3, 17]]),
  },
  // Corner of the coast: a small green place. The street corner is at +x and +z.
  cornerLawn: {
    blocks: [{ x: -5, z: -5, w: 20, d: 20, corner: [0.05, 0.05, 5, 0.05] }, { x: 10, z: -5, w: 10, d: 20, corner: 0.05 }, { x: -5, z: 10, w: 20, d: 10, corner: 0.05 }],
    ground: { x0: 5, z0: 5, x1: 15, z1: 15 }, look: 41,
    areas: [{ style: 'grass', x: -5, z: -5, w: 15, d: 15 }],
    palms: palms([[-9, -8], [-4, -10], [-10, -2]]), trees: [[-4, -3, 0.75, 1.2]], props: [{ model: 'bench', x: 4.2, z: -5, angle: E }],
  },

  // The beach side of the ring road
  promenade: {
    blocks: [{ x: 0, z: 0, w: 10, d: 120, corner: 0.05 }], look: 70,
    // Two openings, 8 m wide, lead to the beach.
    walls: [[-60, -34], [-26, 26], [34, 60]].map(([a, b]) => ({ from: [-4.6, a], to: [-4.6, b], height: 0.7, sea: true })),
    palms: palms([...row([1.8, -52], [1.8, 52], 8), [-10, -47], [-12.5, -44], [-9.6, -12], [-13, 6], [-10.4, 47], [-14, 50]]),
    lamps: lamps([4, -45], [4, 45], 4, E),
    props: row([-2.4, -40], [-2.4, 40], 4).map(([x, z]) => ({ model: 'bench', x, z, angle: W })),
    smash: [
      { kind: 'can', x: 3, z: -19, angle: 0 }, { kind: 'can', x: -6.4, z: 37, angle: 2 }, ...stand(-11, 20, E), ...stand(-11, -20, E),
      ...row([-15, -8], [-15, 14], 4).map(([x, z], i) => ({ kind: 'cafe', x: x - (i % 2) * 3, z, angle: i * 1.8 })),
      ...barrels([[-14, -34], [-14.8, -33.2]]), ...cones([-17, 34], [-17, 52], 5),
    ],
  },
  // Where the pier begins. The wall is open at +z.
  promenadeGate: {
    blocks: [{ x: 0, z: 0, w: 10, d: 120, corner: 0.05 }], look: 72,
    walls: [[-60, -34], [-26, 26], [34, 49.6]].map(([a, b]) => ({ from: [-4.6, a], to: [-4.6, b], height: 0.7, sea: true })),
    palms: palms([...row([1.8, -52], [1.8, 44], 7), [-10, -47], [-12.5, -44], [-9.6, -12], [-13, 6]]),
    lamps: lamps([4, -45], [4, 45], 4, E),
    props: row([-2.4, -40], [-2.4, 40], 4).map(([x, z]) => ({ model: 'bench', x, z, angle: W })),
    smash: [{ kind: 'can', x: 3, z: -19, angle: 0 }, ...stand(-11, 20, E), ...stand(-11, -20, E), ...barrels([[-14, -34], [-14.8, -33.2]])],
  },
  // Wooden pier over the beach and the sea. The big wheel gets its place on the wide end.
  pier: {
    look: 155, landmarks: [{ kind: 'pier', x: 0, z: 0 }],
    buildings: [[-22, -6.6, WHITE, RED], [-46, 6.6, CREAM, BLUE], [-66, -6.6, STONE, GREEN]].map(([x, z, tint, awning]) => ({
      style: 'plaster', x, z, w: 8, d: 5, floors: 1, tint, awning, roof: 'tiles', detail: ['n', 's'], shops: [z < 0 ? 's' : 'n'],
    })),
    lamps: [...row([-8, 9], [-80, 9], 4).map(([x, z]) => [x, z, N]), ...row([-14, -9], [-78, -9], 3).map(([x, z]) => [x, z, S]), [-88, 23, N], [-88, -23, S], [-128, 23, N], [-128, -23, S]],
    props: [[-30, 8.4, S], [-60, 8.4, S], [-12, -8.4, N], [-56, -8.4, N], [-98, 23.4, S], [-116, 23.4, S], [-98, -23.4, N], [-116, -23.4, N], [-130.4, -8, W], [-130.4, 8, W]].map(([x, z, angle]) => ({ model: 'bench', x, z, angle })),
    smash: [
      ...[[-22, -2.6], [-26, -2.4], [-46, 2.6], [-42, 2.4], [-66, -2.6], [-70, -2.4], [-90, 16], [-90, -16], [-126, 16], [-126, -16]].map(([x, z], i) => ({ kind: 'cafe', x, z, angle: i * 1.3 })),
      { kind: 'can', x: -36, z: 8.6, angle: 1 }, { kind: 'can', x: -86, z: 12, angle: 2 }, ...stand(-90, -21, S),
    ],
  },
  // Along the harbor: a stone wall down into the water
  quay: {
    blocks: [{ x: 0, z: 0, w: 10, d: 120, corner: 0.05 }], look: 75,
    walls: [{ from: [-4.6, -60], to: [-4.6, 60], height: 0.6, pier: true }],
    palms: palms(row([1.8, -48], [1.8, 48], 5)),
    lamps: lamps([4, -45], [4, 45], 4, E),
    props: row([-2.4, -36], [-2.4, 36], 3).map(([x, z]) => ({ model: 'bench', x, z, angle: W })),
    smash: [{ kind: 'can', x: 3, z: -13, angle: 0 }, { kind: 'can', x: 3, z: 25, angle: 1 }, ...barrels([[-2.6, 14], [-2.8, 15], [-2.2, 14.6]])],
  },
  quayInlet: {
    blocks: [{ x: 0, z: 26.5, w: 10, d: 67, corner: 0.05 }], look: 76,
    walls: [{ from: [-4.6, -7], to: [-4.6, 60], height: 0.6, pier: true }, { from: [3.3, -7], to: [-4.6, -7], height: 0.6, pier: true }],
    palms: palms(row([-1.4, 4], [-1.4, 48], 3)), lamps: lamps([-2.6, 12], [-2.6, 45], 2, E),
    props: [{ model: 'bench', x: -2.4, z: 20, angle: W }, { model: 'bench', x: -2.4, z: 36, angle: W }], smash: [{ kind: 'can', x: -2, z: 28, angle: 1 }],
  },
};

// The city is a square of blocks, 120 m from middle to middle. In the west lies the beach, in the middle
// downtown, in the north-east the villas, in the south-west the old town and in the south-east the port.
// size: from the middle of the city to the middle line of the outer streets.
const size = 480;
// The blocks, from the north-west to the south-east. After the name: quarter turns, and m for mirrored.
// \ and / at the end: a diagonal street goes through this block.
// Rules: a block is never next to its copy, and two downtown blocks do not even touch at a corner,
// because their brick houses have the most details. The two western columns look at the sea.
// The stadium takes two places in the first row.
const plan = [
  ['beachhotels 0', 'cafes 2m', 'stadium 0', '', 'villas 0', 'homes 3m', 'terraces 2', 'villas 1m'],
  ['market 2m', 'beachhotels 0', 'downtown 1', 'shopping 0m', 'offices 3', 'park 0m\\', 'villas 3', 'homes 2m'],
  ['cafes 0', 'market 0', 'shopping 2', 'offices 1m', 'downtown 0', 'terraces 1m', 'park 0\\', 'villas 3m'],
  ['beachhotels 2m', 'cafes 0', 'downtown 3', 'tower 0', 'park 3', 'homes 2m', 'terraces 1', 'park 0m\\'],
  ['market 0', 'beachhotels 2m', 'offices 2', 'shopping 1m', 'downtown 0', 'square 3m', 'homes 2', 'terraces 1m'],
  ['cafes 2m', 'market 2m', 'alleys 3', 'square 2m', 'church 1', 'coveredmarket 0m', 'warehouses 3', 'containers 2m/'],
  ['alleys 2', 'church 1m', 'coveredmarket 0', 'alleys 3m', 'containers 2', 'warehouses 1m', 'containers 0/', 'warehouses 3m'],
  ['square 3', 'coveredmarket 2m', 'alleys 1', 'church 0m', 'warehouses 3', 'containers 2m/', 'warehouses 1', 'containers 0m'],
];
const steps = plan.map((_, i) => -size + 60 + i * 120);

// The ring road. doors: where streets of the city lead to it. On the hill sides it winds between them.
const doors = { west: [-240, 240], north: [-360, 0, 360], east: [-360, 0, 360], south: [-240, 240] };
const ring = createRing({ west: -size - 55, north: -size - 110, east: size + 110, south: size + 55, radius: [110, 110, 75, 55], doors, wave: { radius: 60, lead: 50 }, middle: 1, width: 16 });
// A lane winds from the north-east corner of the city up to the ring road.
const turn = ring.points.find((p) => p.door && p.x > size && p.z < -size && Math.abs(p.x + p.z) < 1);
const lane = createLane({ from: [size, -size], to: [turn.x, turn.z], swing: 11, width: 11 });
const shore = -size - 72.6;
const pier = { x: shore, z: -240 };                       // at the end of a street that leads to the beach
const quay = size + 72.6;
const straight = { west: size, south: size + 35 };        // there the corners of the ring begin

// What is on the outside of the ring: a guard rail on the hill sides, and pavers around the harbor corner.
const RAIL = 10;
const railed = (p) => p.z < 0.01 - straight.west || p.x > straight.south - 0.01;
const paved = (p) => p.x < 0.01 - size && p.z > size - 0.01;
// The heights of the ring road: 0 at the sea, low where streets come in, and high between them.
const wayOf = (x, z) => ring.points.reduce((best, p) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(best.x - x, best.z - z) ? p : best)).s;
const [hillStart, hillEnd] = [wayOf(-size - 55, -size), wayOf(size + 35, size + 55)];
const stops = [...doors.north.map((v) => wayOf(v, -size - 110)), turn.s, ...doors.east.map((v) => wayOf(size + 110, v))];
const levels = [3, 3, 3, 5, 3, 3, 3];
// Hilltops between two stops: [part of the way, height]. They are where the road is far from the city, so the
// slope down to the gardens does not get too steep.
const tops = [[0.38, 10.3], [0.62, 9.6], null, null, [0.38, 10.3], [0.62, 10.3]];
const profile = [[hillStart, 0], ...stops.flatMap((s, i) => (tops[i] ? [[s, levels[i]], [s + (stops[i + 1] - s) * tops[i][0], tops[i][1]]] : [[s, levels[i]]])), [hillEnd, 0]];
// Here the ground is flat: the city and the strips around it.
const flats = [
  { x0: -size - 10, x1: size + 10, z0: -size - 10, z1: size + 10 }, { x0: -size, x1: size, z0: -size - 44, z1: size },
  { x0: -size - 47, x1: size + 44, z0: -size, z1: size }, { x0: -size - 30, x1: size + 44, z0: size, z1: size + 47 }, { x0: -size - 30, x1: -size, z0: -size - 30, z1: -size },
];
ring.slopes = [hillStart, hillEnd];
const terrain = createTerrain({
  points: ring.points, profile, flats, hill: 24, from: hillStart, to: hillEnd,
  // The hill keeps away from the sea, the harbor and the flat parts of the ring.
  low: [
    { x0: -Infinity, x1: shore + 22, z0: -Infinity, z1: Infinity }, { x0: -Infinity, x1: -size, z0: -size, z1: Infinity },
    { x0: -Infinity, x1: size + 44, z0: size + 60, z1: Infinity }, { x0: size, x1: Infinity, z0: size + 55, z1: Infinity },
  ],
});
// The bridge stands in the middle of the southern side. There the ring road rises by itself.
const bridgeAt = size + 55;
const height = (x, z) => (z > bridgeAt - BRIDGE.side && z < bridgeAt + BRIDGE.side && x > -BRIDGE.foot && x < BRIDGE.foot ? bridgeHeight(x) : terrain(x, z));
const beside = (p, side) => [p.x + p.rx * side, p.z + p.rz * side];
const pairs = (list) => list.slice(1).map((p, i) => [list[i], p]);

// Trees on the slopes on both sides of the road, in places that always stay the same.
function hillTrees(line, number) {
  const list = [];
  const chance = (k) => { const v = Math.sin(number * 91.7 + k * 47.3) * 43758.5453; return v - Math.floor(v); };
  for (let k = 0; k < 26 && list.length < 9; k++) {
    const p = line[Math.floor(chance(k) * line.length)];
    const inside = chance(k + 40) < 0.4;
    const [x, z] = beside(p, inside ? 13 + chance(k + 80) * 40 : -15 - chance(k + 80) * 50);
    if (!railed(p) || (inside && Math.max(x, -z) < size + 50)) continue;
    // Not on the beach, on the quay or in the water
    if (x < shore + 4 || (z > size && x < size + 46)) continue;
    if (ring.points.some((q) => Math.hypot(q.x - x, q.z - z) < 12.5) || list.some((t) => Math.hypot(t[0] - x, t[1] - z) < 7)) continue;
    if (lane.points.some((q) => Math.hypot(q.x - x, q.z - z) < 10)) continue;
    // Streets to the ring stay free.
    if (doors.north.some((v) => z < 0 && Math.abs(x - v) < 16 && z > -size - 110) || doors.east.some((v) => x > 0 && Math.abs(z - v) < 16 && x < size + 110)) continue;
    list.push([Math.round(x * 10) / 10, Math.round(z * 10) / 10, 0.8 + chance(k + 120) * 0.5, k]);
  }
  return list;
}

// One part of the ring as a design. Its places are already places in the city.
function ringPart(line, i) {
  // Rails need fewer points than the road. The ones on the city side leave the streets open.
  const high = line.filter(railed);
  const rails = pairs(high.filter((p, k) => k % 2 === 0 || k === high.length - 1));
  const closed = rails.filter(([a, b]) => height(a.x, a.z) > 1.2 && ![...stops].some((s) => a.s < s + 21 && b.s > s - 21));
  const pavers = pairs(line).filter(([a, b]) => paved(a) && paved(b));
  const middle = line[Math.floor(line.length / 2)];
  const inside = (s) => s >= line[0].s && s < line.at(-1).s;
  return {
    middle,
    design: {
      look: 140 + i,
      track: {
        line, height, width: ring.width, paved: pavers,
        // Streets that end here. dx, dz: direction into the city. length: from the middle of the ring to the outer street
        doors: line.filter((p) => p.door).map((p) => {
          if (p === turn) return { x: p.x, z: p.z, s: p.s, dx: p.rx, dz: p.rz, half: lane.width / 2, length: 0, open: true };
          return { x: p.x, z: p.z, s: p.s, dx: Math.round(p.rx), dz: Math.round(p.rz), half: 10, length: Math.max(Math.abs(p.x), Math.abs(p.z)) - size - 10, open: railed(p) };
        }),
        zebras: steps.map((v) => size - (v - 30)).filter(inside),
      },
      rails: [...rails.map(([a, b]) => ({ from: beside(a, -RAIL), to: beside(b, -RAIL) })), ...closed.map(([a, b]) => ({ from: beside(b, RAIL), to: beside(a, RAIL) }))],
      walls: pavers.map(([a, b]) => ({ from: beside(a, -17.6), to: beside(b, -17.6), height: 0.6, pier: true })),
      trees: hillTrees(line, i),
    },
  };
}
const hilly = (p) => railed(p) || (p.z > size && Math.abs(p.x) < BRIDGE.foot);
const parts = cutRing(ring, hilly).map(ringPart);
parts.forEach(({ design }, i) => { designs[`ring${i + 1}`] = design; });
// The lane, from the crossing in the city to the edge of the ring road
designs.lane = { look: 83, track: { line: lane.points.filter((p, i) => p.s > 5 && p.s < lane.length - ring.width / 2 + 2.1 && (i % 2 === 0 || p.s > lane.length - ring.width / 2 - 2)), height, width: lane.width, paved: [], doors: [], zebras: [], mouth: 27 } };
// Walls at both ends of the beach, and the end of the quay in the east.
designs.beachNorth = { look: 80, walls: [{ from: [shore - 38, -size - 0.4], to: [-size - 55 - RAIL, -size - 0.4], height: 1.5, pier: true }] };
designs.beachSouth = { look: 81, walls: [{ from: [shore - 38, size + 0.4], to: [shore, size + 0.4], height: 1.5, pier: true }] };
designs.quayEnd = {
  look: 82, blocks: [{ x: size + 18, z: size + 68, w: 36, d: 10, corner: 0.05 }],
  walls: [
    { from: [size, quay], to: [size + 36, quay], height: 0.6, pier: true }, { from: [size + 36, quay], to: [size + 36, size + 55 + RAIL], height: 0.6, pier: true },
    { from: [size + 36, quay], to: [size + 36, quay + 150], height: 0.2, pier: true },
  ],
};

// Guard rails on the bridge. The road is on the right of them.
const steps8 = Array.from({ length: 33 }, (_, i) => -128 + i * 8);
designs.bridge = {
  look: 84, landmarks: [{ kind: 'bridge', x: 0, z: 0 }],
  rails: pairs(steps8).flatMap(([a, b]) => [{ from: [a, -8.7], to: [b, -8.7] }, { from: [b, 8.7], to: [a, 8.7] }]),
};

// The strip along one side. sign: +1 when +x of the design points to larger numbers.
const along = (name, side, design, sign, colors, at) => steps.map((v, i) => {
  const gate = [v + 60, v - 60].find((d) => doors[side].includes(d));
  const kind = design(v);
  return { id: `${name}-${i + 1}`, design: gate === undefined ? kind : `${kind}Gate`, ...at(v), mirror: gate !== undefined && (gate > v ? 1 : -1) !== sign, colors: colors + i };
});

// Park Avenue goes through three parks from the villas down to the ring road, Harbor Road through the port.
const cutOf = (how, design) => {
  const way = how.endsWith('\\') ? 1 : how.endsWith('/') ? -1 : 0;
  return way && { dx: Math.SQRT1_2 * way, dz: Math.SQRT1_2, palms: design === 'park' };
};
const diagonals = [
  { from: [120, -360], to: [size, 0], width: 16, kind: 'diagonal' },
  { from: [size, 120], to: [120, size], width: 16, kind: 'diagonal' },
];

// Every district has sidewalks in its own color: warm sand at the beach, clean gray downtown, light stone at the
// villas, red stone in the old town, and dark concrete in the port.
const DISTRICTS = {
  beach: { walk: [0.78, 0.7, 0.57], designs: ['beachhotels', 'cafes', 'market', 'lawn', 'lawnGate', 'promenade', 'promenadeGate', 'cornerLawn'] },
  downtown: { walk: [0.62, 0.63, 0.64], designs: ['downtown', 'offices', 'shopping', 'tower', 'stadium'] },
  villas: { walk: [0.72, 0.69, 0.62], designs: ['villas', 'homes', 'terraces', 'park', 'edge', 'edgeGate', 'corner'] },
  oldtown: { walk: [0.74, 0.54, 0.42], designs: ['alleys', 'church', 'coveredmarket', 'square', 'harborHouses', 'harborHousesGate', 'harborInlet', 'quayInlet', 'quay'] },
  port: { walk: [0.47, 0.46, 0.45], designs: ['warehouses', 'containers', 'harborHalls', 'harborHallsGate', 'quayEnd'] },
};
for (const { walk, designs: names } of Object.values(DISTRICTS)) for (const name of names) designs[name].walk = walk;

const copies = {};
const layout = [
  ...plan.flatMap((line, j) => line.map((text, i) => ({ text, i })).filter(({ text }) => text).map(({ text, i }) => {
    const [design, how] = text.split(' ');
    // Every copy has other wall colors and small details.
    const colors = copies[design] ?? 0;
    copies[design] = colors + 1;
    return { id: `${design}-${colors + 1}`, design, x: steps[i] + (design === 'stadium' ? 60 : 0), z: steps[j], turn: Number(how[0]), mirror: how[1] === 'm', colors, cut: cutOf(how, design) };
  })),
  ...along('north', 'north', () => 'edge', 1, 0, (v) => ({ x: v, z: -size - 27, turn: 0 })),
  ...along('east', 'east', () => 'edge', 1, 2, (v) => ({ x: size + 27, z: v, turn: 3 })),
  ...along('west', 'west', () => 'lawn', -1, 0, (v) => ({ x: -size - 28.5, z: v, turn: 1 })),
  ...along('south', 'south', (v) => (Math.abs(v) < 120 ? 'harborInlet' : v < 120 ? 'harborHouses' : 'harborHalls'), -1, 1, (v) => ({ x: v, z: size + 28.5, turn: 2 }))
    .map((spot) => (spot.x === -60 ? { ...spot, mirror: true } : spot)),
  ...steps.flatMap((v, i) => [
    // North of the pier the open end of the wall is at +z, south of it at -z.
    { id: `promenade-${i + 1}`, design: Math.abs(v - pier.z) < 61 ? 'promenadeGate' : 'promenade', x: -size - 68, z: v, ...(v === pier.z + 60 ? { mirror: true, turn: 2 } : {}) },
    { id: `quay-${i + 1}`, design: Math.abs(v) < 120 ? 'quayInlet' : 'quay', x: v, z: size + 68, ...(v === -60 ? { mirror: true, turn: 3 } : { turn: 1 }) },
  ]),
  { id: 'corner-ne', design: 'cornerHill', x: size + 22, z: -size - 22 },
  { id: 'lane', design: 'lane', x: 0, z: 0, middle: lane.points[Math.round(lane.points.length / 2)] },
  { id: 'corner-se', design: 'corner', x: size + 22, z: size + 22, turn: 3, colors: 2 },
  { id: 'corner-nw', design: 'cornerLawn', x: -size - 15, z: -size - 15 },
  { id: 'corner-sw', design: 'cornerLawn', x: -size - 15, z: size + 15, turn: 1 },
  ...parts.map(({ middle }, i) => ({ id: `ring-${i + 1}`, design: `ring${i + 1}`, x: 0, z: 0, middle })),
  { id: 'pier', design: 'pier', x: pier.x, z: pier.z },
  { id: 'bridge', design: 'bridge', x: 0, z: bridgeAt },
  ...['beachNorth', 'beachSouth', 'quayEnd'].map((design) => ({ id: design, design, x: 0, z: 0 })),
];

// Center lines and widths of the roads. Crossings are where they meet. Some streets go on to the ring road.
const lines = [-size, ...steps.map((v) => v + 60)];
const roads = lines.flatMap((v) => [
  { from: [doors.west.includes(v) ? -size - 55 : -size, v], to: [doors.east.includes(v) ? size + 110 : size, v], width: 20, kind: 'street' },
  // The street through the stadium is gone.
  { from: [v, v === -120 ? 120 - size : doors.north.includes(v) ? -size - 110 : -size], to: [v, doors.south.includes(v) ? size + 55 : size], width: 20, kind: 'street' },
]).concat(diagonals, ring.roads, lane.roads);

// The pizza shop, on a house of the old town square. door: the middle of its front, angle: the way it looks.
// stop: where he stands in the street to get a pizza. See sim/mission.js and render/pizzaSign.js.
const pizza = { door: { x: -24, z: 225 }, angle: S, stop: { x: -24, z: 234 } };

// The secrets, see secrets.js. They are built into one copy of a block each.
const curb = config.world.curb;
const BOX = { w: 6.06, d: 2.44, h: 2.59 };                  // a container
const roofY = curb + 2 * 3 + 0.02;                          // the flat roof of a house with two floors
const secrets = { golden: GOLDEN };

// The ramp leans on the east side of the house. What stands where it goes moves a few meters.
function buildRoof(piece) {
  const house = piece.buildings.find((h) => Math.abs(h.x - ROOF.house.x) < 0.5 && Math.abs(h.z - ROOF.house.z) < 0.5);
  house.deck = roofY;                                       // no wall around the roof, and one can stand on it
  const { w, d } = ROOF.ramp;
  const ramp = { x: house.x + house.w / 2 + d / 2, z: house.z, w, d, h: roofY - curb, angle: W, deck: true };
  piece.ramps.push(ramp);
  for (const s of piece.smash) if (s.x > ramp.x - d / 2 && s.x < ramp.x + d / 2 + 4 && Math.abs(s.z - ramp.z) < w / 2 + 1) s.z -= w;
  secrets.roof = { x: house.x, z: house.z, w: house.w, d: house.d, y: roofY, ramp };
}

function buildTunnel(piece) {
  const { from, z, boxes, width, hide } = TUNNEL;
  const to = from + boxes * BOX.w;
  const side = width / 2 + BOX.d / 2;
  const box = (x, bz, level, angle, tint, more) => piece.containers.push({ x, z: bz, level, angle, tint: BOX_TINTS[tint % 7], ...more });
  for (let i = 0; i < boxes; i++) {
    const x = from + (i + 0.5) * BOX.w;
    // inner: which long side looks into the tunnel, so it is painted darker.
    for (const s of [-1, 1]) for (let level = 0; level < 2; level++) box(x, z + s * side, level, 0, i * 3 + level * 2 + (s > 0 ? 1 : 0), { inner: -s });
  }
  // The roof: containers across the way, with narrow gaps between them.
  const across = Math.floor((to - from) / BOX.d);
  for (let i = 0; i < across; i++) box(from + (i + 0.5) * ((to - from) / across), z, 2, E, i * 2 + 3);
  for (let level = 0; level < 2; level++) box(hide.x, hide.z, level, E, 4 + level);
  // The ways in are free for a long car and a giant one: what stands there moves to the side.
  const inside = (x, bz) => x > from - 14 && x < to + 16 && Math.abs(bz - z) < side + 1.5;
  for (const s of piece.smash) if (inside(s.x, s.z)) s.z = z + 9;
  for (const p of piece.props) if (inside(p.x, p.z)) p.z = z + 8;
  for (const lamp of piece.lamps) if (inside(lamp[0], lamp[1])) lamp[1] = z + 8;
  piece.tunnel = { x0: from, x1: to, z0: z - width / 2, z1: z + width / 2, ceil: curb + 2 * BOX.h, x: (from + to) / 2, z };
  secrets.tunnel = piece.tunnel;
}
// The car places of the villa and the tower flat, see data/homes.js: posts of their roofs, and the way to the
// street. The villa's garden wall gets a gap there, and a lamp of the tower's square steps aside.
function buildVillaDrive(piece) {
  const { x0, x1, posts } = roofOf(homeOf('villa'));
  const end = (w) => Math.max(w.from[1], w.to[1]) === Math.min(w.from[1], w.to[1]) && Math.min(w.from[0], w.to[0]) < x0 && Math.max(w.from[0], w.to[0]) > x1;
  const street = piece.walls.filter((w) => end(w)).sort((a, b) => b.from[1] - a.from[1])[0];
  piece.walls.splice(piece.walls.indexOf(street), 1, { ...street, to: [x0 - 0.1, street.from[1]] }, { ...street, from: [x1 + 0.1, street.from[1]] });
  piece.posts = posts;
}
function buildTowerDrive(piece) {
  const { x0, x1, z0, z1, posts } = roofOf(homeOf('tower'));
  for (const lamp of piece.lamps) if (lamp[0] > x0 - 0.5 && lamp[0] < x1 + 0.5 && lamp[1] > z0 - 0.5 && lamp[1] < z1 + 0.5) lamp[0] = x0 - 1.4;
  piece.posts = posts;
}
layout.find((spot) => spot.id === 'villas-1').extra = buildVillaDrive;
layout.find((spot) => spot.id === 'tower-1').extra = buildTowerDrive;

layout.find((spot) => spot.id === ROOF.piece).extra = buildRoof;
layout.find((spot) => spot.id === TUNNEL.piece).extra = buildTunnel;

export const city = place({
  secrets,
  pizza,
  spawn: { x: 40, z: -5.4, heading: W },
  // Here the player comes back after the police caught him: at the curb, near the middle of the city.
  garage: { x: -8.7, z: 60, heading: S },
  // The roller door of the garage, on a house front. angle: the way it looks, out of the house.
  paintDoor: { x: -15, z: 61, angle: E },
  // His own car stands here when it has come back, on the sidewalk to both sides of the garage, see sim/garage.js.
  ownSpots: [{ x: -13.4, z: 69, heading: S }, { x: -13.4, z: 50, heading: S }],
  size, ring, lane, height, flats, pier,
  // The beach lies west of this line and slopes down into the sea. slope: [distance from the line, height].
  shore,
  beach: { slope: [[0, 0.05], [16.4, -0.75], [32.4, -1.65], [53.4, -3.2]], sea: -1.35, width: 33 },
  // Water in the south. from the quay to the other shore. east: where it ends
  harbor: { corner: { x: -size, z: size, r: 72.6 }, quay, east: size + 36, other: size + 400, inlet: { half: 53, z: size + 20 } },
  limits: { x0: shore - PIER.length - PIER.head.length - 3, x1: size + 146, z0: -size - 146, z1: quay },      // walls around the city, and deep water
  roads, designs, layout,
});

// Its house is painted warm yellow and gets red awnings, so it stands out, whatever color the copy of the block has.
for (const house of city.buildings) {
  if (Math.abs(house.x - pizza.door.x) < 0.1 && Math.abs(house.z + house.d / 2 - pizza.door.z) < 0.1) Object.assign(house, { awning: RED, tint: [0.95, 0.72, 0.38] });
}
