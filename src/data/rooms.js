// The rooms of a home, in meters. x runs along the wall with the window, z from that wall into the house, so the
// view is towards -z. Read by the simulation (walls and furniture are solid) and by the picture.

// The flat by the sea: a living room, a bedroom and a balcony.
export const FLAT = {
  id: 'flat',
  height: 2.7,
  width: 10.8,
  depth: 5.6,
  balcony: 1.6,                          // how far the balcony comes out, over the first balconyWidth meters
  balconyWidth: 6.6,
  wall: 0.12,
  // [x0, z0, x1, z1]. Walls reach the ceiling; a hole in the picture (a window) is still solid.
  walls: [
    [0, 0, 1.7, 0], [4.9, 0, 10.8, 0],   // the wall to the sea, open at the sliding door
    [0, 5.6, 10.8, 5.6],                 // the back wall with the front door and the bathroom door
    [0, 0, 0, 5.6], [10.8, 0, 10.8, 5.6],
    [6.6, 0, 6.6, 2.2], [6.6, 4, 6.6, 5.6],
  ],
  rails: [[0, -1.6, 6.6, -1.6], [0, -1.6, 0, 0], [6.6, -1.6, 6.6, 0]],
  // In the walls above: from, to, and for doors the top; for the window the bottom too.
  openings: {
    slide: { wall: 'sea', from: 1.7, to: 4.9, top: 2.42 },
    window: { wall: 'sea', from: 7.7, to: 9.9, bottom: 0.95, top: 2.15 },
    door: { wall: 'back', from: 4.6, to: 5.6, top: 2.15 },
    bath: { wall: 'back', from: 7, to: 7.9, top: 2.15 },
  },
  // What stands in the rooms, each as a box [x0, z0, x1, z1] on the floor. tall: the camera does not look through it.
  furniture: [
    { name: 'plant', box: [0.1, 0.1, 0.75, 0.75] },
    { name: 'sofa', box: [0.08, 1.24, 1.16, 3.14] },
    { name: 'coffeeTable', box: [1.55, 1.6, 2.15, 2.8] },
    { name: 'table', box: [5.35, 0.45, 6.15, 1.65] },
    { name: 'chair', box: [4.58, 0.58, 5.02, 1.02] },
    { name: 'chair', box: [5.92, 0.58, 6.36, 1.02] },
    { name: 'kitchen', box: [0.2, 4.97, 3.2, 5.54], tall: true },
    { name: 'fridge', box: [3.26, 4.76, 3.94, 5.54], tall: true },
    { name: 'bed', box: [8.67, 1.55, 10.74, 3.25] },
    { name: 'bedside', box: [10.25, 0.9, 10.74, 1.45] },
    { name: 'wardrobe', box: [9.83, 4.6, 10.74, 5.54], tall: true },   // in the corner, its front across it
    { name: 'balconySet', box: [0.25, -1.3, 2.25, -0.4] },
    { name: 'flowers', box: [5.5, -1.5, 6.45, -1.1] },
  ],
  // Where the button does something.
  spots: { exit: [5.1, 5.15], bed: [8.1, 2.4], wardrobe: [9.45, 4.3] },
  // The trophy shelf on a wall, above the sofa: its middle, the way it faces and how wide it is.
  shelf: { x: 0.06, z: 2.2, turn: Math.PI / 2, width: 1.7 },
  // At the wardrobe he turns his back to it, so that the camera can see what he has on.
  wardrobeFace: (-3 * Math.PI) / 4,
  // Where he stands when he comes in, and where he looks.
  entry: { x: 5.1, z: 4.2, heading: Math.PI },
};

// The villa: living room, dining, kitchen, bedroom, and a terrace to the garden.
export const VILLA = {
  id: 'villa',
  height: 2.8,
  width: 12,
  depth: 7,
  balcony: 2,
  balconyWidth: 7.8,
  wall: 0.12,
  walls: [
    [0, 0, 1.4, 0], [6.4, 0, 12, 0],
    [0, 7, 12, 7],
    [0, 0, 0, 7], [12, 0, 12, 7],
    [7.8, 0, 7.8, 2.6], [7.8, 4.8, 7.8, 7],
  ],
  rails: [[0, -2, 7.8, -2], [0, -2, 0, 0], [7.8, -2, 7.8, 0]],
  openings: {
    slide: { wall: 'sea', from: 1.4, to: 6.4, top: 2.45 },
    window: { wall: 'sea', from: 8.6, to: 11.2, bottom: 0.85, top: 2.25 },
    door: { wall: 'back', from: 4.5, to: 5.5, top: 2.15 },
    bath: { wall: 'back', from: 8.5, to: 9.4, top: 2.15 },
  },
  furniture: [
    { name: 'plant', box: [0.1, 0.1, 0.75, 0.75] },
    { name: 'sofa', box: [0.1, 1.3, 1.22, 4.03] },
    { name: 'coffeeTable', box: [1.75, 1.9, 2.35, 3.1] },
    { name: 'armchair', box: [2.4, 3.6, 3.3, 4.55] },
    { name: 'table', box: [4.4, 2, 6.65, 3.4] },
    { name: 'chair', box: [4.8, 1.45, 5.25, 1.9] }, { name: 'chair', box: [5.8, 1.45, 6.25, 1.9] },
    { name: 'chair', box: [4.8, 3.5, 5.25, 3.95] }, { name: 'chair', box: [5.8, 3.5, 6.25, 3.95] },
    { name: 'kitchen', box: [0.2, 6.37, 3.2, 6.94], tall: true },
    { name: 'fridge', box: [3.26, 6.16, 3.94, 6.94], tall: true },
    { name: 'shelf', box: [6.2, 6.72, 7.7, 6.94] },
    { name: 'bed', box: [9.87, 1.75, 11.94, 3.45] },
    { name: 'bedside', box: [11.45, 1.1, 11.94, 1.65] },
    { name: 'wardrobe', box: [11.03, 6, 11.94, 6.94], tall: true },
    { name: 'gardenSet', box: [0.6, -1.6, 2.6, -0.55] },
  ],
  spots: { exit: [5, 6.45], bed: [9.3, 2.6], wardrobe: [10.65, 5.7] },
  shelf: { x: 6.95, z: 6.94, turn: Math.PI, width: 1.5 },
  wardrobeFace: (-3 * Math.PI) / 4,
  entry: { x: 5, z: 5.6, heading: Math.PI },
};

// The flat high in the tower: one big room with glass to the sea and to the south, and a bedroom.
export const TOWER_FLAT = {
  id: 'tower',
  height: 2.8,
  width: 13,
  depth: 7.5,
  balcony: 0,
  balconyWidth: 0,
  wall: 0.12,
  walls: [
    [0, 0, 13, 0],                       // glass
    [0, 7.5, 13, 7.5],
    [0, 0, 0, 7.5],                      // glass
    [13, 0, 13, 7.5],
    [9.2, 0, 9.2, 2.8], [9.2, 5, 9.2, 7.5],
  ],
  rails: [],
  openings: {
    glassFront: { wall: 'sea', kind: 'glass', from: 0.2, to: 9, top: 2.62 },
    glassSide: { wall: 'side', kind: 'glass', from: 0.2, to: 7.3, top: 2.62 },
    window: { wall: 'sea', from: 9.6, to: 12.6, bottom: 0.25, top: 2.62 },
    door: { wall: 'back', from: 4.6, to: 5.6, top: 2.15 },
    bath: { wall: 'back', from: 10.2, to: 11.1, top: 2.15 },
  },
  furniture: [
    { name: 'lounge', box: [1.15, 1.15, 2.15, 2.35] },
    { name: 'armchair', box: [3.35, 0.95, 4.2, 1.95] },
    { name: 'roundTable', box: [2.2, 2.4, 3.4, 3.6] },
    { name: 'sofa', box: [1.75, 3.85, 3.65, 4.95] },
    { name: 'diningTable', box: [6.05, 2.45, 7.15, 3.55] },
    { name: 'chair', box: [5.4, 2.75, 5.85, 3.2] }, { name: 'chair', box: [7.35, 2.75, 7.8, 3.2] },
    { name: 'kitchen', box: [1.2, 6.87, 4.2, 7.44], tall: true },
    { name: 'fridge', box: [4.3, 6.66, 4.98, 7.44], tall: true },
    { name: 'cabinet', box: [5.65, 6.9, 7.85, 7.44] },
    { name: 'shelf', box: [8.02, 7.22, 9.12, 7.44] },
    { name: 'bed', box: [10.9, 1.95, 12.94, 3.65] },
    { name: 'bedside', box: [12.45, 1.3, 12.94, 1.85] },
    { name: 'wardrobe', box: [12.03, 6.5, 12.94, 7.44], tall: true },
  ],
  spots: { exit: [5.1, 6.4], bed: [10.35, 2.8], wardrobe: [11.65, 6.2] },
  shelf: { x: 8.57, z: 7.44, turn: Math.PI, width: 1.1 },
  wardrobeFace: (-3 * Math.PI) / 4,
  entry: { x: 5.1, z: 5.4, heading: Math.PI },
};

export const ROOMS = { flat: FLAT, villa: VILLA, tower: TOWER_FLAT };
