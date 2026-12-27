import { config } from '../config.js';

// The numbers of every car type: config.car with the differences of the type.
// circles: places of the round bumpers along the car, for hits.
const table = {};
for (const [name, own] of Object.entries({ ...config.carTypes, police: config.police.car })) {
  const type = { middle: 0, ...config.car, ...own, name };
  type.radius = type.half;
  const reach = type.length / 2 - type.radius;
  const count = Math.max(3, Math.ceil((reach * 2) / 1.15) + 1);
  type.circles = Array.from({ length: count }, (_, i) => type.middle - reach + (reach * 2 * i) / (count - 1));
  type.wheelbase = type.axles[0] - type.axles[1];
  type.reach = reach + type.radius + Math.abs(type.middle);           // nothing of the car is farther from its origin
  table[name] = type;
}

export const carType = (name) => table[name];
export const typeOf = (car) => table[car.type];
