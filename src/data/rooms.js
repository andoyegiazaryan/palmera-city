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
  // At the wardrobe he turns his back to it, so that the camera can see what he has on.
  wardrobeFace: (-3 * Math.PI) / 4,
  // Where he stands when he comes in, and where he looks.
  entry: { x: 5.1, z: 4.2, heading: Math.PI },
};

export const ROOMS = { flat: FLAT };
