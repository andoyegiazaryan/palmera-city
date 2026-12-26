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
const outerFloors = [3, 5, 2, 6, 4, 3, 7, 4, 2, 5, 3, 6];
const outerTints = [CREAM, WHITE, CLAY, STONE, ROSE, SAND, WHITE];
const outerHouse = (x, z, w, d, front, i) => ({
  style: 'plaster', x, z, w, d, floors: outerFloors[i % 12], tint: outerTints[i % 7], roof: i % 3 === 1 ? 'tiles' : 'flat',
  detail: [front], balconies: i % 2 ? [front] : [], shops: i % 4 === 0 ? [front] : [], awning: [BLUE, RED, GREEN][i % 3],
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
//   block      raised sidewalk with a curb: { w, d, corner }
//   ground     the piece of road surface that belongs to it, half of the streets around the block
//   look       number that chooses the small random details, so they stay the same wherever it stands
//   areas      flat areas on the block. style: grass, path or parking
//   buildings  style brick: made from the apartment facade parts, 3 m wide each. style plaster: see render/buildings.js
//   ramps      wooden jumps. They rise towards their angle
//   palms, trees [x, z, size, turn]   lamps [x, z, angle]
const BLOCK = { w: 108, d: 108, corner: 5 };
const GROUND = { x0: -60, z0: -60, x1: 60, z1: 60 };

const designs = {
  downtown: {
    block: BLOCK, ground: GROUND, look: 0,
    areas: [{ style: 'grass', x: 0, z: -2, w: 26, d: 16 }],
    buildings: [
      { style: 'brick', x: -41, z: 41.5, w: 18, d: 15, floors: 4 },
      { style: 'plaster', x: -23, z: 42, w: 16, d: 14, floors: 2, tint: CREAM, shops: ['s'], roof: 'flat', awning: RED },
      { style: 'plaster', x: -5.5, z: 41, w: 17, d: 16, floors: 6, tint: [0.90, 0.88, 0.84], balconies: ['s', 'w'], roof: 'flat' },
      { style: 'plaster', x: 13, z: 41, w: 16, d: 17, floors: 4, tint: CLAY, balconies: ['s'], shops: ['s'], roof: 'flat', awning: BLUE },
      { style: 'plaster', x: 38.5, z: 39, w: 22, d: 21, floors: 10, tint: STONE, balconies: ['s', 'e'], roof: 'flat', solidRail: true },
      { style: 'plaster', x: -42, z: 23, w: 16, d: 18, floors: 3, tint: ROSE, balconies: ['w'], roof: 'tiles' },
      { style: 'plaster', x: -41, z: -2, w: 18, d: 18, floors: 7, tint: [0.88, 0.86, 0.80], balconies: ['w', 's'], roof: 'flat' },
      { style: 'brick', x: -41, z: -22, w: 18, d: 18, floors: 5 },
      { style: 'plaster', x: -40, z: -41.5, w: 20, d: 16, floors: 8, tint: SAND, balconies: ['w', 'n'], roof: 'flat' },
      { style: 'plaster', x: -14, z: -41, w: 21, d: 17, floors: 5, tint: WHITE, balconies: ['n'], shops: ['n'], roof: 'flat', awning: GREEN },
      { style: 'brick', x: 12, z: -41, w: 21, d: 18, floors: 6 },
      { style: 'plaster', x: 37.5, z: -38, w: 24, d: 23, floors: 11, tint: [0.80, 0.80, 0.80], balconies: ['n', 'e'], roof: 'flat' },
      { style: 'plaster', x: 41, z: 12, w: 17, d: 20, floors: 4, tint: ROSE, balconies: ['e'], roof: 'tiles' },
      { style: 'plaster', x: 41, z: -12, w: 17, d: 16, floors: 3, tint: CREAM, shops: ['e'], roof: 'flat', awning: RED },
    ],
    palms: palms([
      ...row([-51.9, 29], [-51.9, -44], 6), ...row([-33, 51.9], [44, 51.9], 6), ...row([51.9, -40], [51.9, 40], 5), ...row([-48.9, -51.9], [40, -51.9], 5),
    ]),
    trees: [[-5, -2, 0.72, 0.5], [6, -1, 0.7, 2.9]],
    lamps: [
      ...lamps([-53.1, 38], [-53.1, -40], 4, W), ...lamps([-40, 53.1], [40, 53.1], 4, S),
      ...lamps([53.1, -28], [53.1, 42.4], 3, E), ...lamps([-42.4, -53.1], [28, -53.1], 3, N),
    ],
    props: [
      { model: 'hydrant', x: -48.8, z: 52.9, angle: 0.4 }, { model: 'hydrant', x: 47, z: 52.8, angle: 1 },
      { model: 'utility', x: -50.7, z: 11, angle: W }, { model: 'utility', x: 49.4, z: 0, angle: E },
      { model: 'planter', x: -27, z: 49.6, angle: 0 }, { model: 'planter', x: -19, z: 49.6, angle: 0 }, { model: 'planter', x: 9, z: 49.8, angle: 0 },
    ],
    smash: [
      ...cones([4, 55.1], [22, 55.1], 7),                                 // road works
      ...row([-18, 12], [22, 12], 6).map(([x, z], i) => ({ kind: 'cafe', x, z: z + (i % 2) * 3, angle: i * 1.3 })),
      ...pile(-20, -18, 0), ...pile(20, -20, 0.4),
      ...row([-29, 29], [-29, -28], 6).map(([x, z], i) => ({ kind: i % 2 ? 'can' : 'crate', x, z, angle: i })),
      { kind: 'can', x: -31.2, z: 49.9, angle: 1 }, { kind: 'can', x: -29.9, z: 49.8, angle: 2.6 }, { kind: 'can', x: 4, z: 49.8, angle: 2 },
      { kind: 'can', x: 50.4, z: 22, angle: 0.5 }, { kind: 'can', x: -26.2, z: -50, angle: 4 },
    ],
  },

  // Hotel, market and car park
  market: {
    block: BLOCK, ground: GROUND, look: 14,
    areas: [{ style: 'grass', x: 31, z: 45.8, w: 28, d: 4.4 }, { style: 'parking', x: -18, z: -12, w: 64, d: 68 }],
    buildings: [
      { style: 'plaster', x: 31, z: 34, w: 30, d: 17, floors: 8, tint: WHITE, balconies: ['s', 'w', 'e'], roof: 'flat', solidRail: true },
      { style: 'plaster', x: 32, z: 12, w: 26, d: 18, floors: 3, tint: SAND, balconies: ['e'], roof: 'tiles' },
      { style: 'plaster', x: 35, z: -14, w: 22, d: 20, floors: 5, tint: STONE, balconies: ['e', 'w'], roof: 'flat' },
      { style: 'plaster', x: 34, z: -40, w: 28, d: 18, floors: 2, tint: CLAY, shops: ['n', 'w'], roof: 'flat', awning: BLUE },
    ],
    ramps: [
      { x: -4, z: 2, w: 5, d: 8, h: 1.45, angle: N },
      { x: -32, z: -28, w: 5, d: 8, h: 1.45, angle: S },
      { x: -20, z: 16, w: 6, d: 9, h: 1.9, angle: S },
    ],
    palms: palms([
      ...row([51.9, 44], [51.9, -44], 6), ...row([8, 51.9], [-46, 51.9], 5), ...row([-51.9, -44], [-51.9, 42.7], 6), ...row([-40, -51.9], [48.9, -51.9], 5),
      [42, 46.4], [36, 45.7], [27, 46], [20, 46.3],
    ]),
    lamps: [
      ...lamps([53.1, 36], [53.1, -40], 4, E), ...lamps([36, 53.1], [-40, 53.1], 4, S), ...lamps([-28, -53.1], [42.4, -53.1], 3, N),
    ],
    props: [
      { model: 'hydrant', x: -46, z: 52.8, angle: 3 }, { model: 'utility', x: 15.5, z: 24, angle: E },
      { model: 'covered_car', x: -48, z: 8, angle: E }, { model: 'covered_car', x: -48, z: -1.4, angle: E }, { model: 'covered_car', x: 11.6, z: -39, angle: W },
    ],
    smash: [
      ...row([4, 43], [-44, 43], 7).flatMap(([x, z]) => stand(x, z, S)),
      ...row([0, 33], [-40, 33], 6).flatMap(([x, z]) => stand(x, z, N)),
      ...row([6, 38], [-46, 38], 9).map(([x, z], i) => ({ kind: 'crate', x, z: z + (i % 2) * 1.6, angle: i })),
      ...pile(-4, -24, 0), ...pile(-10, -24, 0), ...pile(-32, -4, 0), ...pile(6, 10, E),
      ...row([-18, -40], [-18, -2], 9).map(([x, z], i) => ({ kind: 'cone', x: x + (i % 2 ? 1.2 : -1.2), z, angle: i })),
      ...cones([-44, 16], [-30, 16], 5),
      ...row([10, -10], [10, -30], 5).map(([x, z], i) => ({ kind: 'crate', x, z, angle: i * 2 })),
      { kind: 'can', x: 48, z: -1, angle: 1.7 },
    ],
  },

  park: {
    block: BLOCK, ground: GROUND, look: 18,
    areas: [
      { style: 'grass', x: 0, z: 0, w: 99, d: 99 },
      { style: 'path', x: 0, z: 0, w: 5, d: 99 }, { style: 'path', x: 0, z: -4, w: 99, d: 5 }, { style: 'path', x: 0, z: -3, w: 21, d: 21 },
    ],
    buildings: [
      { style: 'plaster', x: 0, z: 24, w: 14, d: 9, floors: 1, tint: WHITE, shops: ['n', 'e', 'w'], roof: 'tiles', awning: GREEN },
    ],
    ramps: [{ x: 20, z: -23, w: 5, d: 8, h: 1.45, angle: W }],
    hedges: [
      { from: [45.5, -45], to: [45.5, -32], height: 0.8 }, { from: [45.5, -24], to: [45.5, -10], height: 0.8 }, { from: [45.5, 3], to: [45.5, 40], height: 0.8 },
      { from: [-10, -47], to: [-44, -47], height: 0.8 }, { from: [-46, 4], to: [-46, 40], height: 0.8 },
    ],
    palms: palms([
      ...row([51.9, -32], [51.9, 40], 5), ...row([42, -51.9], [-46, -51.9], 6), ...row([-51.9, -42.7], [-51.9, 44], 6), ...row([-40, 51.9], [48.9, 51.9], 5),
    ]),
    trees: [
      [42.5, -36, 0.95, 0.4], [31, -40, 1.05, 2.0], [20, -41, 0.9, 3.7], [33, -29, 1.1, 5.1], [41, -20, 0.92, 4.4], [32, -13, 1.05, 0.9],
      [8, -38, 1.0, 1.9], [-12, -40, 1.08, 4.0], [-28, -36, 0.95, 0.2], [-40, -39, 1.0, 2.7], [-20, -24, 1.1, 5.5], [-37, -18, 1.0, 1.4],
      [-14, -15, 0.9, 3.1], [36, 6, 1.0, 2.3], [22, 12, 1.1, 0.1], [40, 22, 0.95, 5.2], [24, 30, 1.05, 3.8], [36, 41, 1.0, 1.1],
      [14, 41, 0.92, 4.7], [-22, 8, 1.05, 2.1], [-37, 14, 0.98, 0.7], [-24, 28, 1.1, 3.4], [-40, 35, 0.95, 5.8], [-16, 42, 1.0, 1.6],
    ],
    lamps: [
      ...lamps([53.1, -38], [53.1, 38], 4, E), ...lamps([36, -53.1], [-40, -53.1], 4, N), ...lamps([-28, 53.1], [42.4, 53.1], 3, S),
      [8, -1.5, S], [-8, -1.5, S], [0, -22, S], [0, 44, S],
    ],
    props: [
      { model: 'hydrant', x: 52.9, z: -46.5, angle: 2 },
      ...row([40, -48.6], [16, -48.6], 3).map(([x, z]) => ({ model: 'bench', x, z, angle: N })),
      { model: 'bench', x: 47.8, z: -28, angle: E }, { model: 'bench', x: 8, z: -11.5, angle: S }, { model: 'bench', x: -8, z: -11.5, angle: S },
      { model: 'bench', x: 12.5, z: 2, angle: W }, { model: 'bench', x: -12.5, z: 2, angle: E },
    ],
    smash: [
      ...cones([-55.1, -30], [-55.1, -12], 7),                            // road works
      ...row([-9, 14], [9, 14], 5).map(([x, z], i) => ({ kind: 'cafe', x, z: z + (i % 2) * 2.4, angle: i * 2.1 })),
      { kind: 'can', x: 47, z: -47.6, angle: 0.3 }, { kind: 'can', x: -49, z: -49, angle: 2 },
    ],
  },

  homes: {
    block: BLOCK, ground: GROUND, look: 19,
    areas: [
      { style: 'grass', x: 0, z: 0.5, w: 98, d: 98 },
      { style: 'path', x: -25.4, z: -41, w: 5, d: 15 }, { style: 'path', x: 22.5, z: -41, w: 5, d: 15 },
      { style: 'path', x: -24, z: 42, w: 5, d: 15 }, { style: 'path', x: 23, z: 42, w: 5, d: 15 },
    ],
    buildings: [
      { style: 'plaster', x: -37, z: -27, w: 17, d: 12, floors: 2, tint: [0.95, 0.90, 0.80], balconies: ['n'], roof: 'tiles', solidRail: true },
      { style: 'plaster', x: -14, z: -27.5, w: 18, d: 11, floors: 2, tint: [0.88, 0.76, 0.66], balconies: ['n'], roof: 'tiles' },
      { style: 'plaster', x: 10, z: -27, w: 17, d: 12, floors: 2, tint: WHITE, balconies: ['n', 's'], roof: 'flat', solidRail: true },
      { style: 'plaster', x: 35, z: -27, w: 18, d: 12, floors: 3, tint: ROSE, balconies: ['n', 'e'], roof: 'tiles' },
      { style: 'plaster', x: -37, z: 28, w: 18, d: 12, floors: 2, tint: CLAY, balconies: ['s', 'w'], roof: 'tiles' },
      { style: 'plaster', x: -12, z: 28, w: 16, d: 12, floors: 2, tint: WHITE, balconies: ['s', 'n'], roof: 'flat', solidRail: true },
      { style: 'plaster', x: 10, z: 28, w: 18, d: 12, floors: 2, tint: CREAM, balconies: ['s'], roof: 'tiles' },
      { style: 'plaster', x: 35, z: 28, w: 18, d: 13, floors: 3, tint: STONE, balconies: ['s', 'e'], roof: 'tiles' },
    ],
    walls: [
      { from: [-48, -48], to: [-28, -48], height: 0.9 }, { from: [-48, -48], to: [-48, -33], height: 0.9 },
      { from: [-22.8, -48], to: [-3, -48], height: 0.9 }, { from: [-1, -48], to: [19.8, -48], height: 0.9 },
      { from: [25.2, -48], to: [48, -48], height: 0.9 }, { from: [48, -48], to: [48, -20], height: 0.9 },
      { from: [-48, 48], to: [-26.8, 48], height: 0.9 }, { from: [-21.3, 48], to: [20.2, 48], height: 0.9 }, { from: [25.8, 48], to: [48, 48], height: 0.9 },
    ],
    hedges: [
      { from: [-47, -47], to: [-28.5, -47], height: 1.35 }, { from: [-22, -47], to: [-4, -47], height: 1.2 }, { from: [0, -47], to: [19, -47], height: 1.2 },
    ],
    pools: [{ x: -37, z: 2, w: 9, d: 5 }, { x: -13, z: -4, w: 10, d: 5 }, { x: 10, z: 2, w: 8, d: 5 }, { x: 36, z: -3, w: 10, d: 6 }],
    palms: palms([
      ...row([-51.9, -45], [-51.9, 44], 7), ...row([-35, -51.9], [44, -51.9], 6), ...row([51.9, -40], [51.9, 40], 5), ...row([-48.9, 51.9], [40, 51.9], 5),
      [-44.5, -43.5], [-30, -43], [-19, -5], [-7, 1], [30, 3], [43, -8], [-43, 8], [16, -4],
    ]),
    trees: [
      [-32.5, -39, 0.62, 3.3], [-9, -40, 0.66, 1.7], [13, -40, 0.6, 5.5], [39, -39, 0.62, 2.2], [-29, -8, 0.7, 0.8], [1, 10, 0.68, 4.1], [26, 12, 0.7, 2.6],
      [-29, 41, 0.6, 1.2], [0, 41, 0.62, 3.6], [41, 41, 0.6, 5.0],
    ],
    lamps: [
      ...lamps([-53.1, -37], [-53.1, 38], 4, W), ...lamps([-42, -53.1], [38, -53.1], 4, N),
      ...lamps([53.1, -42.4], [53.1, 28], 3, E), ...lamps([-42.4, 53.1], [28, 53.1], 3, S),
    ],
    props: [{ model: 'hydrant', x: -52.8, z: 47, angle: 5 }, { model: 'utility', x: -26.6, z: -48.8, angle: N }],
    smash: [
      ...cones([-55.1, 0], [-55.1, 18], 7),                               // road works
      { kind: 'can', x: -49.2, z: -2, angle: 5 },
      // Garden fences
      ...fence([-25.4, -32.5], [-25.4, 32]), ...fence([-1.6, -46.5], [-1.6, 46]), ...fence([22.6, -32.5], [22.6, 32]),
      ...fence([-47.5, 11], [-26, 11]), ...fence([-25, 11], [-2, 11]), ...fence([-1, 11], [22, 11]), ...fence([23, 11], [48, 11]),
    ],
  },

  // The edges of the city, on the far side of the ring road.
  promenade: {
    block: { w: 10, d: 330, corner: 0.5 }, ground: { x0: 4, z0: -120, x1: 11, z1: 120 }, look: 70,
    seaWall: { x: -4.6, from: -165, to: 165 },
    palms: palms(row([1.8, -118], [1.8, 118], 17)),
    lamps: lamps([4, -108], [4, 108], 8, E),
    props: row([-2.4, -100], [-2.4, 100], 9).map(([x, z]) => ({ model: 'bench', x, z, angle: W })),
    smash: [{ kind: 'can', x: 3, z: -30, angle: 0 }, { kind: 'can', x: 3, z: 52, angle: 3 }],
  },
  north: {
    block: { w: 286, d: 34, corner: 0.5 }, ground: { x0: -144, z0: 16, x1: 110, z1: 23 }, look: 27,
    buildings: row([-129, 4.6], [121, 4.6], 12).map(([x, z], i) => outerHouse(x, z, 19, 15.5, 's', i)),
    walls: [{ from: [-143, 12.6], to: [113.4, 12.6], height: 1.7 }, { from: [-152.6, 12.6], to: [-143, 12.6], height: 1.7 }],
  },
  south: {
    block: { w: 286, d: 34, corner: 0.5 }, ground: { x0: -144, z0: -23, x1: 110, z1: -16 }, look: 39,
    buildings: row([-129, -4.6], [121, -4.6], 12).map(([x, z], i) => outerHouse(x, z, 19, 15.5, 'n', i + 5)),
    walls: [{ from: [-143, -12.6], to: [113.4, -12.6], height: 1.7 }, { from: [-152.6, -12.6], to: [-143, -12.6], height: 1.7 }],
  },
  east: {
    block: { w: 34, d: 252, corner: 0.5 }, ground: { x0: -23, z0: -120, x1: -16, z1: 120 }, look: 51,
    buildings: row([-4.6, -112], [-4.6, 112], 11).map(([x, z], i) => outerHouse(x, z, 15.5, 18.5, 'w', i + 9)),
    walls: [{ from: [-12.6, -130.4], to: [-12.6, 130.4], height: 1.7 }],
  },
};

export const city = place({
  spawn: { x: 40, z: -2.9, heading: W },
  shore: -135.6,               // the sea begins west of this line

  // Center lines and widths of the roads. Crossings are where they meet.
  roads: [
    { from: [-120, 0], to: [120, 0], width: 12 },
    { from: [0, -120], to: [0, 120], width: 12 },
    { from: [-120, -120], to: [-120, 120], width: 12 },
    { from: [120, -120], to: [120, 120], width: 12 },
    { from: [-120, -120], to: [120, -120], width: 12 },
    { from: [-120, 120], to: [120, 120], width: 12 },
  ],

  designs,
  layout: [
    { id: 'downtown', design: 'downtown', x: 60, z: -60 },
    { id: 'market', design: 'market', x: -60, z: -60 },
    { id: 'park', design: 'park', x: -60, z: 60 },
    { id: 'homes', design: 'homes', x: 60, z: 60 },
    { id: 'promenade', design: 'promenade', x: -131, z: 0 },
    { id: 'north', design: 'north', x: 17, z: -143 },
    { id: 'south', design: 'south', x: 17, z: 143 },
    { id: 'east', design: 'east', x: 143, z: 0 },
  ],
});
