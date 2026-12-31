// The homes that he can buy. A new one is a new entry here, see sim/home.js.
// id: kept in the saved game, so never change it. door: on a house front, angle: the way it faces (0 is +z).
// cars: where his own car waits when he sleeps here, on the road beside the door; the first one is where a start
// of the game finds him. rooms: see data/rooms.js.
import { config } from '../config.js';

export const HOMES = [
  {
    id: 'beach',
    price: config.home.price.beach,
    door: { x: -450, z: -16.5, angle: 0 },          // beach apartments, on the street where the game starts
    cars: [{ x: -438, z: -8.4, heading: -Math.PI / 2 }, { x: -427, z: -8.4, heading: -Math.PI / 2 }],
    rooms: 'flat',
  },
];

export const homeOf = (id) => HOMES.find((home) => home.id === id) ?? null;
