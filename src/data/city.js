// The city as data. A design is one block with positions measured from its middle. The layout says
// where designs stand. x points east, z points south, y points up. Meters and radians.
import { place } from './place.js';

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

// Houses on the far side of the ring road. Only the front has windows.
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
//   blocks     raised sidewalks with a curb: { x, z, w, d, corner }
//   ground     the piece of road surface that belongs to it, half of the streets around the block
//   look       number that chooses the small random details
//   areas      flat areas on the block. style: grass, path or parking
//   buildings  style brick: made from the apartment facade parts, 3 m wide each. style plaster: see render/buildings.js
//   ramps      wooden jumps. They rise towards their angle
//   walls      sea: the low wall at the beach. Nobody can climb over it
//   palms, trees [x, z, size, turn]   lamps [x, z, angle]
// Houses stand 5 m from the curb, palms 2 m and lamps 1 m.
const BLOCK = [{ x: 0, z: 0, w: 100, d: 100, corner: 5 }];
const GROUND = { x0: -60, z0: -60, x1: 60, z1: 60 };

const designs = {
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

  // The far side of the ring road. All of these look towards +z, or towards the corner at -x and +z.
  edge: {
    blocks: [{ x: 0, z: 0, w: 120, d: 34, corner: 0.05 }], ground: { x0: -60, z0: 17, x1: 60, z1: 27 }, look: 27,
    buildings: row([-48, 4.6], [48, 4.6], 5).map(([x, z], i) => outerHouse(x, z, 19, 15.5, i)),
    walls: [{ from: [-60, 12.6], to: [60, 12.6], height: 1.7 }],
  },
  corner: {
    blocks: [{ x: 0, z: -5, w: 44, d: 34, corner: 0.05 }, { x: 5, z: 17, w: 34, d: 10, corner: 0.05 }], ground: { x0: -22, z0: 12, x1: -12, z1: 22 }, look: 33,
    buildings: [outerHouse(0.8, -0.8, 15.5, 15.5, 4, ['s', 'w'])],
    walls: [{ from: [-22, 7.6], to: [-7.6, 7.6], height: 1.7 }, { from: [-7.6, 7.6], to: [-7.6, 22], height: 1.7 }],
  },
  promenade: {
    blocks: [{ x: 0, z: 0, w: 10, d: 120, corner: 0.05 }], ground: { x0: 5, z0: -60, x1: 15, z1: 60 }, look: 70,
    walls: [{ from: [-4.6, -60], to: [-4.6, 60], height: 0.7, sea: true }],
    palms: palms(row([1.8, -52], [1.8, 52], 8)),
    lamps: lamps([4, -45], [4, 45], 4, E),
    props: row([-2.4, -40], [-2.4, 40], 4).map(([x, z]) => ({ model: 'bench', x, z, angle: W })),
    smash: [{ kind: 'can', x: 3, z: -30, angle: 0 }],
  },
  promenadeEnd: {
    blocks: [{ x: 0, z: -5, w: 20, d: 34, corner: 0.05 }, { x: -5, z: 17, w: 10, d: 10, corner: 0.05 }], ground: { x0: 0, z0: 12, x1: 10, z1: 22 }, look: 80,
    walls: [{ from: [-9.6, 7.6], to: [10, 7.6], height: 1.7 }, { from: [-9.6, 7.6], to: [-9.6, 22], height: 0.7, sea: true }],
    palms: palms([[-3.2, 12]]),
  },
};

// The city is a square of blocks, 120 m from middle to middle. size: from the middle of the city to the
// middle of the ring road. A block is never next to its copy. Each copy is turned or mirrored and has other colors.
const size = 240;
const plan = [
  ['downtown 1 1', 'park 1 1', 'homes 1 1', 'market 1 1'],
  ['homes 2 2', 'market 0 0', 'downtown 0 0', 'park 2 2'],
  ['market 2 2', 'park 0 0', 'homes 0 0', 'downtown 2 2'],
  ['park 3 3', 'downtown 3 3', 'market 3 3', 'homes 3 3'],
];
const steps = plan.map((_, i) => -size + 60 + i * 120);
const layout = [
  ...plan.flatMap((line, j) => line.map((text, i) => {
    const [design, turn, colors] = text.split(' ');
    return { id: `${design}-${Number(colors) + 1}`, design, x: steps[i], z: steps[j], turn: Number(turn), mirror: colors % 2 === 1, colors: Number(colors) };
  })),
  ...steps.flatMap((v, i) => [
    { id: `north-${i + 1}`, design: 'edge', x: v, z: -size - 27, turn: 0, colors: i },
    { id: `south-${i + 1}`, design: 'edge', x: v, z: size + 27, turn: 2, colors: i + 1 },
    { id: `east-${i + 1}`, design: 'edge', x: size + 27, z: v, turn: 3, colors: i + 2 },
    { id: `promenade-${i + 1}`, design: 'promenade', x: -size - 15, z: v },
  ]),
  { id: 'corner-ne', design: 'corner', x: size + 22, z: -size - 22, turn: 0 },
  { id: 'corner-se', design: 'corner', x: size + 22, z: size + 22, turn: 3, colors: 2 },
  { id: 'corner-nw', design: 'promenadeEnd', x: -size - 10, z: -size - 22 },
  { id: 'corner-sw', design: 'promenadeEnd', x: -size - 10, z: size + 22, turn: 2, mirror: true },
];

// Center lines and widths of the roads. Crossings are where they meet.
const lines = [-size, ...steps.map((v) => v + 60)];
const roads = lines.flatMap((v) => [
  { from: [-size, v], to: [size, v], width: 20 },
  { from: [v, -size], to: [v, size], width: 20 },
]);

export const city = place({
  spawn: { x: 40, z: -5.4, heading: W },
  size,
  shore: -size - 19.6,         // the sea begins west of this line
  limits: { x0: -size - 19.6, x1: size + 14.4, z0: -size - 14.4, z1: size + 14.4 },      // walls around the city
  roads, designs, layout,
});
