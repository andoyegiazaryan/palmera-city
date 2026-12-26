// Step 1A: one street corner. x points east, z points south, y points up. Meters and radians.
// Blocks are raised sidewalks with a curb. Everything between them is road.
const N = Math.PI;             // turned towards north (-z)
const E = Math.PI / 2;
const S = 0;
const W = -Math.PI / 2;

export const city = {
  spawn: { x: 40, z: -2.9, heading: W },

  blocks: [
    { id: 'ne', x: 56, z: -56, w: 100, d: 100, corner: 5 },
    { id: 'nw', x: -28, z: -56, w: 44, d: 100, corner: 5 },
    { id: 'sw', x: -28, z: 56, w: 44, d: 100, corner: 5 },
    { id: 'se', x: 56, z: 56, w: 100, d: 100, corner: 5 },
    { id: 'promenade', x: -67, z: 0, w: 10, d: 220, corner: 0.5 },
  ],

  // Center lines and widths of the roads, for the paint and the wear marks.
  roads: [
    { from: [-49, 0], to: [106, 0], width: 12 },
    { from: [0, -106], to: [0, 106], width: 12 },
    { from: [-56, -106], to: [-56, 106], width: 12 },
  ],
  crossings: [
    { x: 9.2, z: 0, angle: 0 }, { x: -9.2, z: 0, angle: 0 },
    { x: 0, z: 9.2, angle: E }, { x: 0, z: -9.2, angle: E },
  ],

  grass: [
    { x: -28, z: 34, w: 35, d: 46 },
    { x: 22.5, z: 19.5, w: 21, d: 15 },
    { x: 46, z: 19.5, w: 22, d: 15 },
    { x: -29, z: -14.2, w: 28, d: 4.4 },
  ],

  // style brick: made from the apartment facade parts, 3 m wide each. style plaster: see render/buildings.js
  buildings: [
    { style: 'brick', x: 19, z: -18.5, w: 18, d: 15, floors: 4 },
    { style: 'plaster', x: 37, z: -18, w: 16, d: 14, floors: 2, tint: [0.93, 0.80, 0.62], shops: ['s'], roof: 'flat', awning: [0.60, 0.14, 0.10] },
    { style: 'plaster', x: 54.5, z: -19, w: 17, d: 16, floors: 6, tint: [0.90, 0.88, 0.84], balconies: ['s', 'w'], roof: 'flat' },
    { style: 'plaster', x: 18, z: -37, w: 16, d: 18, floors: 3, tint: [0.80, 0.60, 0.50], balconies: ['w'], roof: 'tiles' },
    { style: 'plaster', x: 19, z: -58, w: 18, d: 18, floors: 7, tint: [0.88, 0.86, 0.80], balconies: ['w', 's'], roof: 'flat' },
    { style: 'plaster', x: -29, z: -26, w: 30, d: 17, floors: 8, tint: [0.95, 0.94, 0.91], balconies: ['s', 'w', 'e'], roof: 'flat', solidRail: true },
    { style: 'plaster', x: -28, z: -48, w: 26, d: 18, floors: 3, tint: [0.86, 0.72, 0.55], balconies: ['e'], roof: 'tiles' },
    { style: 'plaster', x: 23, z: 33, w: 17, d: 12, floors: 2, tint: [0.95, 0.90, 0.80], balconies: ['n'], roof: 'tiles', solidRail: true },
    { style: 'plaster', x: 46, z: 32.5, w: 18, d: 11, floors: 2, tint: [0.88, 0.76, 0.66], balconies: ['n'], roof: 'tiles' },
    { style: 'plaster', x: 20, z: 56, w: 18, d: 20, floors: 5, tint: [0.87, 0.83, 0.74], balconies: ['w', 'n'], roof: 'flat' },
    { style: 'plaster', x: -28, z: 70, w: 30, d: 16, floors: 4, tint: [0.92, 0.82, 0.70], balconies: ['n'], roof: 'tiles' },
    { style: 'plaster', x: 74, z: -20, w: 18, d: 18, floors: 4, tint: [0.84, 0.66, 0.54], balconies: ['s'], roof: 'flat' },
    { style: 'plaster', x: 70, z: 24, w: 18, d: 20, floors: 5, tint: [0.90, 0.87, 0.80], balconies: ['n', 'w'], roof: 'flat' },
  ],

  walls: [
    { from: [12, 12], to: [33, 12], height: 0.9 },
    { from: [12, 12], to: [12, 27], height: 0.9 },
    { from: [35, 12], to: [57, 12], height: 0.9 },
    { from: [34, 12], to: [34, 38], height: 1.6 },
    { from: [57, 12], to: [57, 38], height: 1.6 },
    // Edge of the corner, between the road blocks.
    { from: [10, -72], to: [68, -72], height: 1.7 }, { from: [-46, -72], to: [-10, -72], height: 1.7 },
    { from: [10, 72], to: [68, 72], height: 1.7 }, { from: [-46, 72], to: [-10, 72], height: 1.7 },
    { from: [68, -72], to: [68, -10], height: 1.7 }, { from: [68, 10], to: [68, 72], height: 1.7 },
  ],
  hedges: [
    { from: [13, 13], to: [32.5, 13], height: 1.35 },
    { from: [36, 13], to: [56, 13], height: 1.2 },
    { from: [-14.5, 15], to: [-14.5, 28], height: 0.8 },
    { from: [-14.5, 36], to: [-14.5, 54], height: 0.8 },
  ],
  seaWall: { x: -71.6, from: -110, to: 110 },

  // [x, z, size, turn]
  palms: [
    [8.1, -31, 1.02, 0.4], [8.1, -47, 0.95, 2.1], [8.1, -64, 1.05, 4.0], [27, -8.1, 0.92, 1.2], [45, -8.1, 1.04, 3.3],
    [63, -8.1, 0.97, 5.1], [8.1, 15, 1.0, 0.9], [8.1, 31, 0.93, 2.7], [8.1, 48, 1.06, 4.4], [25, 8.1, 1.03, 5.6],
    [42, 8.1, 0.95, 1.9], [59, 8.1, 1.0, 0.2], [-8.1, -16, 1.05, 3.9], [-8.1, -33, 0.96, 5.0], [-8.1, -50, 1.0, 0.7],
    [-18, -13.6, 0.86, 2.2], [-24, -14.3, 1.0, 4.9], [-33, -14, 0.9, 1.1], [-40, -13.7, 1.02, 3.0],
    [-15.5, 13.5, 1.1, 1.6], [-36, 13.5, 1.08, 5.9], [-43, 27, 0.98, 0.5], [-34, 42, 1.05, 2.4], [15.5, 16.5, 0.72, 1.4], [30, 17, 0.8, 3.9], [39, 17, 0.75, 5.2],
    ...[-92, -76, -60, -44, -28, -12, 4, 20, 36, 52, 68, 84].map((z, i) => [-65.2, z, 0.95 + ((i * 7) % 5) * 0.035, i * 1.7]),
  ],
  trees: [
    [-17.5, 24, 0.95, 0.4], [-29, 20, 1.05, 2.0], [-40, 19, 0.9, 3.7], [-27, 31, 1.1, 5.1], [-38, 35, 1.0, 1.2],
    [-19, 38, 0.92, 4.4], [-28, 47, 1.05, 0.9], [-41, 48, 0.95, 2.9], [27.5, 21, 0.62, 3.3], [51, 20, 0.66, 1.7], [38, 23, 0.55, 5.5],
  ],
  lamps: [
    [6.9, -22, W], [6.9, -56, W], [-6.9, -24, E], [-6.9, -58, E], [6.9, 23, W], [6.9, 57, W], [-6.9, 22, E], [-6.9, 56, E],
    [20, -6.9, S], [54, -6.9, S], [18, 6.9, N], [51, 6.9, N], [-24, -6.9, S], [-24, 6.9, N],
    [-63, -36, E], [-63, -4, E], [-63, 28, E], [-63, 60, E],
  ],
  props: [
    { model: 'hydrant', x: 11.2, z: -7.1, angle: 0.4 },
    { model: 'hydrant', x: -7.1, z: 13.5, angle: 2 },
    { model: 'utility', x: 9.3, z: -25, angle: W },
    { model: 'utility', x: 31, z: 11.2, angle: N },
    { model: 'can', x: 28.8, z: -10.1, angle: 1 },
    { model: 'can', x: 30.1, z: -10.2, angle: 2.6 },
    { model: 'can', x: -13, z: 12.4, angle: 0.3 },
    { model: 'bench', x: -20, z: 11.4, angle: N },
    { model: 'bench', x: -30, z: 11.4, angle: N },
    { model: 'bench', x: -12.2, z: 32, angle: E },
    { model: 'bench', x: -69.4, z: -20, angle: W },
    { model: 'bench', x: -69.4, z: 12, angle: W },
    { model: 'planter', x: 33, z: -10.4, angle: 0 },
    { model: 'planter', x: 41, z: -10.4, angle: 0 },
  ],
  barriers: [
    { x: 0, z: -72, w: 20, angle: 0 }, { x: 0, z: 72, w: 20, angle: 0 }, { x: 68, z: 0, w: 20, angle: E },
    { x: -59, z: -72, w: 26, angle: 0 }, { x: -59, z: 72, w: 26, angle: 0 },
  ],
};

// Solid things for the simulation, made from the same data.
export function solidsOf(data) {
  const line = (from, to, d) => {
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    return { x: (from[0] + to[0]) / 2, z: (from[1] + to[1]) / 2, w: Math.hypot(dx, dz) + d, d, angle: -Math.atan2(dz, dx) };
  };
  const size = { hydrant: { r: 0.25 }, utility: { w: 0.95, d: 0.45 }, can: { r: 0.33 }, bench: { w: 2.4, d: 0.7 }, planter: { w: 0.92, d: 0.42 } };
  return [
    ...data.buildings.map((b) => ({ x: b.x, z: b.z, w: b.w, d: b.d, angle: 0 })),
    ...data.walls.map((w) => line(w.from, w.to, 0.25)),
    ...data.hedges.map((h) => line(h.from, h.to, 0.8)),
    ...data.barriers.map((b) => ({ x: b.x, z: b.z, w: b.w, d: 0.7, angle: b.angle })),
    line([data.seaWall.x, data.seaWall.from], [data.seaWall.x, data.seaWall.to], 0.4),
    ...data.palms.map(([x, z]) => ({ x, z, r: 0.24 })),
    ...data.trees.map(([x, z, size]) => ({ x, z, r: 0.35 * size })),
    ...data.lamps.map(([x, z]) => ({ x, z, r: 0.14 })),
    ...data.props.map((p) => ({ x: p.x, z: p.z, angle: p.angle, ...size[p.model] })),
  ];
}
city.solids = solidsOf(city);
