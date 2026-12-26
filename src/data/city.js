// Step 1B: four street blocks. x points east, z points south, y points up. Meters and radians.
// Blocks are raised sidewalks with a curb. Everything between them is road.
const N = Math.PI;             // turned towards north (-z)
const E = Math.PI / 2;
const S = 0;
const W = -Math.PI / 2;

// Evenly spaced places along a line: [x, z] pairs.
const row = (from, to, count) => Array.from({ length: count }, (_, i) => {
  const t = count === 1 ? 0.5 : i / (count - 1);
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
});

// Roads are 12 m wide, at -120, 0 and 120.
const onRoad = (v) => Math.abs(v) < 6 || Math.abs(Math.abs(v) - 120) < 6;

const CREAM = [0.93, 0.80, 0.62];
const WHITE = [0.95, 0.94, 0.91];
const STONE = [0.90, 0.87, 0.80];
const SAND = [0.86, 0.72, 0.55];
const ROSE = [0.80, 0.60, 0.50];
const CLAY = [0.84, 0.66, 0.54];

// Houses on the far side of the ring road. Only the front has windows.
const outerFloors = [3, 5, 2, 6, 4, 3, 7, 4, 2, 5, 3, 6];
const outerTints = [CREAM, WHITE, CLAY, STONE, ROSE, SAND, WHITE];
const outerHouse = (x, z, w, d, front, i) => ({
  style: 'plaster', x, z, w, d, floors: outerFloors[i % 12], tint: outerTints[i % 7], roof: i % 3 === 1 ? 'tiles' : 'flat',
  detail: [front], balconies: i % 2 ? [front] : [], shops: i % 4 === 0 ? [front] : [], awning: [[0.12, 0.30, 0.42], [0.60, 0.14, 0.10], [0.16, 0.36, 0.20]][i % 3],
});
const outer = [
  ...row([-112, -138.4], [138, -138.4], 12).map(([x, z], i) => outerHouse(x, z, 19, 15.5, 's', i)),
  ...row([-112, 138.4], [138, 138.4], 12).map(([x, z], i) => outerHouse(x, z, 19, 15.5, 'n', i + 5)),
  ...row([138.4, -112], [138.4, 112], 11).map(([x, z], i) => outerHouse(x, z, 15.5, 18.5, 'w', i + 9)),
];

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

export const city = {
  spawn: { x: 40, z: -2.9, heading: W },
  ground: { x0: -126, x1: 126, z0: -126, z1: 126 },

  blocks: [
    { id: 'downtown', x: 60, z: -60, w: 108, d: 108, corner: 5 },
    { id: 'market', x: -60, z: -60, w: 108, d: 108, corner: 5 },
    { id: 'park', x: -60, z: 60, w: 108, d: 108, corner: 5 },
    { id: 'homes', x: 60, z: 60, w: 108, d: 108, corner: 5 },
    { id: 'promenade', x: -131, z: 0, w: 10, d: 330, corner: 0.5 },
    { id: 'north', x: 17, z: -143, w: 286, d: 34, corner: 0.5 },
    { id: 'south', x: 17, z: 143, w: 286, d: 34, corner: 0.5 },
    { id: 'east', x: 143, z: 0, w: 34, d: 252, corner: 0.5 },
  ],

  // Center lines and widths of the roads. Crossings are where they meet.
  roads: [
    { from: [-120, 0], to: [120, 0], width: 12 },
    { from: [0, -120], to: [0, 120], width: 12 },
    { from: [-120, -120], to: [-120, 120], width: 12 },
    { from: [120, -120], to: [120, 120], width: 12 },
    { from: [-120, -120], to: [120, -120], width: 12 },
    { from: [-120, 120], to: [120, 120], width: 12 },
  ],

  // Flat areas on the blocks. style: grass, path or parking
  areas: [
    { style: 'grass', x: -60, z: 60, w: 99, d: 99 },
    { style: 'grass', x: 60, z: 60.5, w: 98, d: 98 },
    { style: 'grass', x: -29, z: -14.2, w: 28, d: 4.4 },
    { style: 'grass', x: 60, z: -62, w: 26, d: 16 },
    { style: 'path', x: -60, z: 60, w: 5, d: 99 },
    { style: 'path', x: -60, z: 56, w: 99, d: 5 },
    { style: 'path', x: -60, z: 57, w: 21, d: 21 },
    { style: 'path', x: 34.6, z: 19, w: 5, d: 15 },
    { style: 'path', x: 82.5, z: 19, w: 5, d: 15 },
    { style: 'path', x: 36, z: 102, w: 5, d: 15 },
    { style: 'path', x: 83, z: 102, w: 5, d: 15 },
    { style: 'parking', x: -78, z: -72, w: 64, d: 68 },
  ],

  // style brick: made from the apartment facade parts, 3 m wide each. style plaster: see render/buildings.js
  buildings: [
    // Downtown
    { style: 'brick', x: 19, z: -18.5, w: 18, d: 15, floors: 4 },
    { style: 'plaster', x: 37, z: -18, w: 16, d: 14, floors: 2, tint: CREAM, shops: ['s'], roof: 'flat', awning: [0.60, 0.14, 0.10] },
    { style: 'plaster', x: 54.5, z: -19, w: 17, d: 16, floors: 6, tint: [0.90, 0.88, 0.84], balconies: ['s', 'w'], roof: 'flat' },
    { style: 'plaster', x: 73, z: -19, w: 16, d: 17, floors: 4, tint: CLAY, balconies: ['s'], shops: ['s'], roof: 'flat', awning: [0.12, 0.30, 0.42] },
    { style: 'plaster', x: 98.5, z: -21, w: 22, d: 21, floors: 10, tint: STONE, balconies: ['s', 'e'], roof: 'flat', solidRail: true },
    { style: 'plaster', x: 18, z: -37, w: 16, d: 18, floors: 3, tint: ROSE, balconies: ['w'], roof: 'tiles' },
    { style: 'plaster', x: 19, z: -62, w: 18, d: 18, floors: 7, tint: [0.88, 0.86, 0.80], balconies: ['w', 's'], roof: 'flat' },
    { style: 'brick', x: 19, z: -82, w: 18, d: 18, floors: 5 },
    { style: 'plaster', x: 20, z: -101.5, w: 20, d: 16, floors: 8, tint: SAND, balconies: ['w', 'n'], roof: 'flat' },
    { style: 'plaster', x: 46, z: -101, w: 21, d: 17, floors: 5, tint: WHITE, balconies: ['n'], shops: ['n'], roof: 'flat', awning: [0.16, 0.36, 0.20] },
    { style: 'brick', x: 72, z: -101, w: 21, d: 18, floors: 6 },
    { style: 'plaster', x: 97.5, z: -98, w: 24, d: 23, floors: 11, tint: [0.80, 0.80, 0.80], balconies: ['n', 'e'], roof: 'flat' },
    { style: 'plaster', x: 101, z: -48, w: 17, d: 20, floors: 4, tint: ROSE, balconies: ['e'], roof: 'tiles' },
    { style: 'plaster', x: 101, z: -72, w: 17, d: 16, floors: 3, tint: CREAM, shops: ['e'], roof: 'flat', awning: [0.60, 0.14, 0.10] },
    // Hotel and market
    { style: 'plaster', x: -29, z: -26, w: 30, d: 17, floors: 8, tint: WHITE, balconies: ['s', 'w', 'e'], roof: 'flat', solidRail: true },
    { style: 'plaster', x: -28, z: -48, w: 26, d: 18, floors: 3, tint: SAND, balconies: ['e'], roof: 'tiles' },
    { style: 'plaster', x: -25, z: -74, w: 22, d: 20, floors: 5, tint: STONE, balconies: ['e', 'w'], roof: 'flat' },
    { style: 'plaster', x: -26, z: -100, w: 28, d: 18, floors: 2, tint: CLAY, shops: ['n', 'w'], roof: 'flat', awning: [0.12, 0.30, 0.42] },
    // Park cafe
    { style: 'plaster', x: -60, z: 84, w: 14, d: 9, floors: 1, tint: WHITE, shops: ['n', 'e', 'w'], roof: 'tiles', awning: [0.16, 0.36, 0.20] },
    // Homes
    { style: 'plaster', x: 23, z: 33, w: 17, d: 12, floors: 2, tint: [0.95, 0.90, 0.80], balconies: ['n'], roof: 'tiles', solidRail: true },
    { style: 'plaster', x: 46, z: 32.5, w: 18, d: 11, floors: 2, tint: [0.88, 0.76, 0.66], balconies: ['n'], roof: 'tiles' },
    { style: 'plaster', x: 70, z: 33, w: 17, d: 12, floors: 2, tint: WHITE, balconies: ['n', 's'], roof: 'flat', solidRail: true },
    { style: 'plaster', x: 95, z: 33, w: 18, d: 12, floors: 3, tint: ROSE, balconies: ['n', 'e'], roof: 'tiles' },
    { style: 'plaster', x: 23, z: 88, w: 18, d: 12, floors: 2, tint: CLAY, balconies: ['s', 'w'], roof: 'tiles' },
    { style: 'plaster', x: 48, z: 88, w: 16, d: 12, floors: 2, tint: WHITE, balconies: ['s', 'n'], roof: 'flat', solidRail: true },
    { style: 'plaster', x: 70, z: 88, w: 18, d: 12, floors: 2, tint: CREAM, balconies: ['s'], roof: 'tiles' },
    { style: 'plaster', x: 95, z: 88, w: 18, d: 13, floors: 3, tint: STONE, balconies: ['s', 'e'], roof: 'tiles' },
    ...outer,
  ],

  // Wooden jumps. They rise towards their angle.
  ramps: [
    { x: -64, z: -58, w: 5, d: 8, h: 1.45, angle: N },
    { x: -92, z: -88, w: 5, d: 8, h: 1.45, angle: S },
    { x: -80, z: -44, w: 6, d: 9, h: 1.9, angle: S },
    { x: -40, z: 37, w: 5, d: 8, h: 1.45, angle: W },
  ],

  walls: [
    { from: [12, 12], to: [32, 12], height: 0.9 },
    { from: [12, 12], to: [12, 27], height: 0.9 },
    { from: [37.2, 12], to: [57, 12], height: 0.9 },
    { from: [59, 12], to: [79.8, 12], height: 0.9 },
    { from: [85.2, 12], to: [108, 12], height: 0.9 },
    { from: [108, 12], to: [108, 40], height: 0.9 },
    { from: [12, 108], to: [33.2, 108], height: 0.9 },
    { from: [38.7, 108], to: [80.2, 108], height: 0.9 },
    { from: [85.8, 108], to: [108, 108], height: 0.9 },
    // Far side of the ring road.
    { from: [-126, -130.4], to: [130.4, -130.4], height: 1.7 },
    { from: [-126, 130.4], to: [130.4, 130.4], height: 1.7 },
    { from: [130.4, -130.4], to: [130.4, 130.4], height: 1.7 },
    { from: [-135.6, -130.4], to: [-126, -130.4], height: 1.7 },
    { from: [-135.6, 130.4], to: [-126, 130.4], height: 1.7 },
  ],
  hedges: [
    { from: [13, 13], to: [31.5, 13], height: 1.35 },
    { from: [38, 13], to: [56, 13], height: 1.2 },
    { from: [60, 13], to: [79, 13], height: 1.2 },
    { from: [-14.5, 15], to: [-14.5, 28], height: 0.8 },
    { from: [-14.5, 36], to: [-14.5, 50], height: 0.8 },
    { from: [-14.5, 63], to: [-14.5, 100], height: 0.8 },
    { from: [-70, 13], to: [-104, 13], height: 0.8 },
    { from: [-106, 64], to: [-106, 100], height: 0.8 },
  ],
  pools: [
    { x: 23, z: 62, w: 9, d: 5 }, { x: 47, z: 56, w: 10, d: 5 }, { x: 70, z: 62, w: 8, d: 5 }, { x: 96, z: 57, w: 10, d: 6 },
  ],
  seaWall: { x: -135.6, from: -165, to: 165 },

  // [x, z, size, turn]
  palms: [
    ...row([8.1, -31], [8.1, -104], 6), ...row([27, -8.1], [104, -8.1], 6), ...row([8.1, 15], [8.1, 104], 7),
    ...row([25, 8.1], [104, 8.1], 6), ...row([-8.1, -16], [-8.1, -104], 6), ...row([-8.1, 28], [-8.1, 100], 5),
    ...row([-52, -8.1], [-106, -8.1], 5), ...row([-18, 8.1], [-106, 8.1], 6),
    ...row([-111.9, -104], [-111.9, 104], 13), ...row([111.9, -100], [111.9, 100], 11),
    ...row([-100, -111.9], [100, -111.9], 10), ...row([-100, 111.9], [100, 111.9], 10),
    ...row([-129.2, -118], [-129.2, 118], 17),
    [-18, -13.6], [-24, -14.3], [-33, -14], [-40, -13.7], [15.5, 16.5], [30, 17], [41, 55], [53, 61], [90, 63], [103, 52], [17, 68], [76, 56],
  ].map(([x, z], i) => [x, z, 0.92 + ((i * 7) % 6) * 0.03, i * 1.7]),
  trees: [
    [-17.5, 24, 0.95, 0.4], [-29, 20, 1.05, 2.0], [-40, 19, 0.9, 3.7], [-27, 31, 1.1, 5.1], [-19, 40, 0.92, 4.4], [-28, 47, 1.05, 0.9],
    [-52, 22, 1.0, 1.9], [-72, 20, 1.08, 4.0], [-88, 24, 0.95, 0.2], [-100, 21, 1.0, 2.7], [-80, 36, 1.1, 5.5], [-97, 42, 1.0, 1.4],
    [-74, 45, 0.9, 3.1], [-24, 66, 1.0, 2.3], [-38, 72, 1.1, 0.1], [-20, 82, 0.95, 5.2], [-36, 90, 1.05, 3.8], [-24, 101, 1.0, 1.1],
    [-46, 101, 0.92, 4.7], [-82, 68, 1.05, 2.1], [-97, 74, 0.98, 0.7], [-84, 88, 1.1, 3.4], [-100, 95, 0.95, 5.8], [-76, 102, 1.0, 1.6],
    [27.5, 21, 0.62, 3.3], [51, 20, 0.66, 1.7], [73, 20, 0.6, 5.5], [99, 21, 0.62, 2.2], [31, 52, 0.7, 0.8], [61, 70, 0.68, 4.1], [86, 72, 0.7, 2.6],
    [31, 101, 0.6, 1.2], [60, 101, 0.62, 3.6], [101, 101, 0.6, 5.0], [55, -62, 0.72, 0.5], [66, -61, 0.7, 2.9],
  ],
  lamps: [
    ...row([6.9, -22], [6.9, -100], 4).map((p) => [...p, W]), ...row([-6.9, -24], [-6.9, -100], 4).map((p) => [...p, E]),
    ...row([6.9, 23], [6.9, 98], 4).map((p) => [...p, W]), ...row([-6.9, 22], [-6.9, 98], 4).map((p) => [...p, E]),
    ...row([20, -6.9], [100, -6.9], 4).map((p) => [...p, S]), ...row([18, 6.9], [98, 6.9], 4).map((p) => [...p, N]),
    ...row([-24, -6.9], [-100, -6.9], 4).map((p) => [...p, S]), ...row([-24, 6.9], [-100, 6.9], 4).map((p) => [...p, N]),
    ...row([-127, -108], [-127, 108], 8).map((p) => [...p, E]), ...row([113.1, -88], [113.1, 88], 6).map((p) => [...p, E]),
    ...row([-88, -113.1], [88, -113.1], 6).map((p) => [...p, N]), ...row([-88, 113.1], [88, 113.1], 6).map((p) => [...p, S]),
    [-52, 58.5, S], [-68, 58.5, S], [-60, 38, S], [-60, 104, S],
  ],
  props: [
    { model: 'hydrant', x: 11.2, z: -7.1, angle: 0.4 }, { model: 'hydrant', x: -7.1, z: 13.5, angle: 2 },
    { model: 'hydrant', x: 107, z: -7.2, angle: 1 }, { model: 'hydrant', x: -106, z: -7.2, angle: 3 }, { model: 'hydrant', x: 7.2, z: 107, angle: 5 },
    { model: 'utility', x: 9.3, z: -49, angle: W }, { model: 'utility', x: 33.4, z: 11.2, angle: N }, { model: 'utility', x: -44.5, z: -36, angle: E },
    { model: 'utility', x: 109.4, z: -60, angle: E },
    ...row([-20, 11.4], [-44, 11.4], 3).map(([x, z]) => ({ model: 'bench', x, z, angle: N })),
    ...row([-133.4, -100], [-133.4, 100], 9).map(([x, z]) => ({ model: 'bench', x, z, angle: W })),
    { model: 'bench', x: -12.2, z: 32, angle: E }, { model: 'bench', x: -52, z: 48.5, angle: S }, { model: 'bench', x: -68, z: 48.5, angle: S },
    { model: 'bench', x: -47.5, z: 62, angle: W }, { model: 'bench', x: -72.5, z: 62, angle: E },
    { model: 'planter', x: 33, z: -10.4, angle: 0 }, { model: 'planter', x: 41, z: -10.4, angle: 0 }, { model: 'planter', x: 69, z: -10.2, angle: 0 },
    { model: 'covered_car', x: -108, z: -52, angle: E }, { model: 'covered_car', x: -108, z: -61.4, angle: E }, { model: 'covered_car', x: -48.4, z: -99, angle: W },
  ],

  smash: [
    // Market in front of the car park
    ...row([-56, -17], [-104, -17], 7).flatMap(([x, z]) => stand(x, z, S)),
    ...row([-60, -27], [-100, -27], 6).flatMap(([x, z]) => stand(x, z, N)),
    ...row([-54, -22], [-106, -22], 9).map(([x, z], i) => ({ kind: 'crate', x, z: z + (i % 2) * 1.6, angle: i })),
    // Car park
    ...pile(-64, -84, 0), ...pile(-70, -84, 0), ...pile(-92, -64, 0), ...pile(-54, -50, E),
    ...row([-78, -100], [-78, -62], 9).map(([x, z], i) => ({ kind: 'cone', x: x + (i % 2 ? 1.2 : -1.2), z, angle: i })),
    ...row([-104, -44], [-90, -44], 5).map(([x, z], i) => ({ kind: 'cone', x, z, angle: i })),
    ...row([-50, -70], [-50, -90], 5).map(([x, z], i) => ({ kind: 'crate', x, z, angle: i * 2 })),
    // Road works on two streets
    ...row([64, -4.9], [82, -4.9], 7).map(([x, z], i) => ({ kind: 'cone', x, z, angle: i })),
    ...row([4.9, 60], [4.9, 78], 7).map(([x, z], i) => ({ kind: 'cone', x, z, angle: i })),
    ...row([-115.1, 30], [-115.1, 48], 7).map(([x, z], i) => ({ kind: 'cone', x, z, angle: i })),
    // Downtown yard
    ...row([42, -48], [82, -48], 6).map(([x, z], i) => ({ kind: 'cafe', x, z: z + (i % 2) * 3, angle: i * 1.3 })),
    ...pile(40, -78, 0), ...pile(80, -80, 0.4),
    ...row([31, -31], [31, -88], 6).map(([x, z], i) => ({ kind: i % 2 ? 'can' : 'crate', x, z, angle: i })),
    { kind: 'can', x: 28.8, z: -10.1, angle: 1 }, { kind: 'can', x: 30.1, z: -10.2, angle: 2.6 }, { kind: 'can', x: 64, z: -10.2, angle: 2 },
    { kind: 'can', x: 110.4, z: -38, angle: 0.5 }, { kind: 'can', x: 33.8, z: -110, angle: 4 }, { kind: 'can', x: -13, z: 12.4, angle: 0.3 },
    { kind: 'can', x: -12, z: -61, angle: 1.7 }, { kind: 'can', x: -109, z: 11, angle: 2 }, { kind: 'can', x: 10.8, z: 58, angle: 5 },
    { kind: 'can', x: -128, z: -30, angle: 0 }, { kind: 'can', x: -128, z: 52, angle: 3 },
    // Park cafe
    ...row([-69, 74], [-51, 74], 5).map(([x, z], i) => ({ kind: 'cafe', x, z: z + (i % 2) * 2.4, angle: i * 2.1 })),
    // Garden fences
    ...fence([34.6, 27.5], [34.6, 92]), ...fence([58.4, 13.5], [58.4, 106]), ...fence([82.6, 27.5], [82.6, 92]),
    ...fence([12.5, 71], [34, 71]), ...fence([35, 71], [58, 71]), ...fence([59, 71], [82, 71]), ...fence([83, 71], [108, 71]),
  ].map((s) => ({ ...s, y: (s.y ?? 0) + (onRoad(s.x) || onRoad(s.z) ? 0 : 0.14) })),
};

// Solid things for the simulation, made from the same data.
export function solidsOf(data) {
  const line = (from, to, d) => {
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    return { x: (from[0] + to[0]) / 2, z: (from[1] + to[1]) / 2, w: Math.hypot(dx, dz) + d, d, angle: -Math.atan2(dz, dx) };
  };
  const size = {
    hydrant: { r: 0.25 }, utility: { w: 0.95, d: 0.45 }, bench: { w: 2.4, d: 0.7 }, planter: { w: 0.92, d: 0.42 }, covered_car: { w: 1.9, d: 4.5 },
  };
  // Sides and back of a ramp. Cars on the ramp pass over them.
  const rampSides = (r) => {
    const at = (across, along, w, d) => ({
      x: r.x + Math.cos(r.angle) * across + Math.sin(r.angle) * along, z: r.z - Math.sin(r.angle) * across + Math.cos(r.angle) * along,
      w, d, angle: r.angle, top: r.h,
    });
    return [at(0, r.d / 2 - 0.1, r.w, 0.2), at(-r.w / 2 + 0.1, r.d / 4, 0.2, r.d / 2), at(r.w / 2 - 0.1, r.d / 4, 0.2, r.d / 2)];
  };
  return [
    ...data.buildings.map((b) => ({ x: b.x, z: b.z, w: b.w, d: b.d, angle: 0, tall: true })),
    ...data.walls.map((w) => line(w.from, w.to, 0.25)),
    ...data.hedges.map((h) => line(h.from, h.to, 0.8)),
    ...data.pools.map((p) => ({ x: p.x, z: p.z, w: p.w + 0.8, d: p.d + 0.8, angle: 0 })),
    ...data.ramps.flatMap(rampSides),
    line([data.seaWall.x, data.seaWall.from], [data.seaWall.x, data.seaWall.to], 0.4),
    ...data.palms.map(([x, z]) => ({ x, z, r: 0.24 })),
    ...data.trees.map(([x, z, size]) => ({ x, z, r: 0.35 * size })),
    ...data.lamps.map(([x, z]) => ({ x, z, r: 0.14 })),
    ...data.props.map((p) => ({ x: p.x, z: p.z, angle: p.angle, ...size[p.model] })),
  ];
}
city.solids = solidsOf(city);
