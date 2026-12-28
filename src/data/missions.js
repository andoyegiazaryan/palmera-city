// Where the pizzas go, see sim/mission.js: six places on a sidewalk, each 300 to 700 m from the shop by street.
// heading: the way the person there looks, towards the street.
const N = Math.PI;
const E = Math.PI / 2;
const S = 0;
const W = -Math.PI / 2;

export const DELIVERIES = [
  { x: 300, z: 228, heading: S },        // port
  { x: -300, z: 132, heading: N },       // market
  { x: 60, z: 468, heading: S },         // harbor
  { x: -60, z: -108, heading: N },       // tower square
  { x: 252, z: -60, heading: W },        // park side
  { x: -348, z: 180, heading: W },       // beach side
];
