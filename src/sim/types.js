import { config } from '../config.js';

// The numbers of every car type: config.car with the differences of the type.
// circles: places of the round bumpers along the car, for hits.
function make(name, type) {
  type.name = name;
  type.radius = type.half;
  const reach = type.length / 2 - type.radius;
  const count = Math.max(3, Math.ceil((reach * 2) / 1.15) + 1);
  type.circles = Array.from({ length: count }, (_, i) => type.middle - reach + (reach * 2 * i) / (count - 1));
  type.reach = reach + type.radius + Math.abs(type.middle);           // nothing of the car is farther from its origin
  return type;
}

const table = {};
const giants = {};
const big = config.cheats.giant;
for (const [name, own] of Object.entries({ ...config.carTypes, police: config.police.car })) {
  const type = { middle: 0, ...config.car, ...own };
  type.wheelbase = type.axles[0] - type.axles[1];
  table[name] = make(name, type);
  // The same car with the code for giant cars: bigger and heavier, but it steers and drives as before.
  const size = Math.min(big.size, big.tall / type.height);
  const times = (key) => type[key] * size;
  giants[name] = make(name, {
    ...type, size, length: times('length'), half: times('half'), height: times('height'), middle: times('middle'), track: times('track'), wheel: times('wheel'),
    axles: type.axles.map((v) => v * size), mass: type.mass * big.weight, pitch: type.pitch * big.pitch,
    camera: { distance: type.camera.distance + (size - 1) * big.camera.distance, height: type.camera.height + (size - 1) * big.camera.height },
  });
}

export const carType = (name) => table[name];
export const giantType = (name) => giants[name];
export const typeOf = (car) => (car.giant ? giants : table)[car.type];
// How many times its own size a car is drawn right now: it grows and shrinks softly.
export const scaleOf = (car) => (car.grow ? 1 + (giants[car.type].size - 1) * car.grow * car.grow * (3 - 2 * car.grow) : 1);
