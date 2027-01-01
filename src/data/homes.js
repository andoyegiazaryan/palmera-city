// The homes that he can buy. A new one is a new entry here, see sim/home.js.
// id: kept in the saved game, so never change it. door: on a house front, angle: the way it faces (0 is +z).
// cars: the places where his own cars wait; the first one is where a start of the game finds him. garage: how many
// of them stand here. car: the type that comes with the home, or none. roofed: a roof is built over the places.
// rooms: see data/rooms.js.
import { config } from '../config.js';

export const HOMES = [
  {
    id: 'beach',
    price: config.home.price.beach,
    door: { x: -450, z: -16.5, angle: 0 },          // beach apartments, on the street where the game starts
    cars: [{ x: -438, z: -8.4, heading: -Math.PI / 2 }, { x: -427, z: -8.4, heading: -Math.PI / 2 }],
    garage: 1,                                       // on the road: only the car that he drove last
    rooms: 'flat',
  },
  {
    id: 'villa',
    price: config.home.price.villa,
    door: { x: 35, z: -385.5, angle: 0 },           // the white house with red tiles in the north, in its garden
    cars: [{ x: 50.3, z: -380.6, heading: 0 }, { x: 53.7, z: -380.6, heading: 0 }],
    garage: 2,
    roofed: true,
    drive: -370,                                     // the curb of the street that its drive leads to
    car: 'suv',
    rooms: 'villa',
  },
  {
    id: 'tower',
    price: config.home.price.tower,
    door: { x: -60, z: -51, angle: 0 },             // the tallest tower, from its square
    free: true,                                      // no house wall beside the door: the signs stand on posts
    cars: [{ x: -48.3, z: -14.4, heading: 0 }, { x: -44.9, z: -14.4, heading: 0 }, { x: -41.5, z: -14.4, heading: 0 }],
    garage: 3,
    roofed: true,
    car: 'limo',
    rooms: 'tower',
  },
];

export const homeOf = (id) => HOMES.find((home) => home.id === id) ?? null;

// The roof over the car places of a home: its corners and its four posts. Posts are solid.
export function roofOf({ cars }) {
  const xs = cars.map((c) => c.x);
  const [x0, x1] = [Math.min(...xs) - 1.75, Math.max(...xs) + 1.75];
  const [z0, z1] = [cars[0].z - 3.7, cars[0].z + 3.7];
  return { x0, x1, z0, z1, posts: [[x0, z0], [x1, z0], [x0, z1], [x1, z1]] };
}
