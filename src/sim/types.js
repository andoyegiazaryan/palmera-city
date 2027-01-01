import { config } from '../config.js';
import { OWN_TYPES } from '../data/tuning.js';

// The numbers of every car type: config.car with the differences of the type.
// circles: places of the round bumpers along the car, for hits.
// corner: steering and grip change with the speed up to this one. A better engine does not move it, so his car
// handles the same, however fast it is.
function make(name, type) {
  type.name = name;
  type.corner = type.topSpeed;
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

// His own car with a better engine or better tires, see car.tune: normal and giant, by engine and tire level.
// They are all made here, so the game makes no new objects while it runs.
const { engine, tires } = config.tune;
const tuned = {};
for (const name of OWN_TYPES) {
  tuned[name] = [table, giants].map((from) => engine.topSpeed.map((_, e) => tires.grip.map((_, t) => {
    if (!e && !t) return from[name];
    const type = { ...from[name] };
    for (const key in engine) type[key] *= engine[key][e];
    for (const key in tires) type[key] *= tires[key][t];
    return type;
  })));
}

export const carType = (name) => table[name];
export const giantType = (name) => giants[name];
export const typeOf = (car) => {
  const { tune } = car;
  if (tune && (tune.engine || tune.tires)) return tuned[car.type][car.giant ? 1 : 0][tune.engine][tune.tires];
  return (car.giant ? giants : table)[car.type];
};
// How fast the police and the drones think his car is: a better engine helps him only partly.
export const chaseSpeed = (car) => {
  const stock = (car.giant ? giants : table)[car.type].topSpeed;
  // His own limousine is slow to pull away from a corner: the police drive a little slower after it.
  return (stock + (typeOf(car).topSpeed - stock) * config.tune.police) * (car.own ? config.police.own[car.type] ?? 1 : 1);
};
// How many times its own size a car is drawn right now: it grows and shrinks softly.
export const scaleOf = (car) => (car.grow ? 1 + (giants[car.type].size - 1) * car.grow * car.grow * (3 - 2 * car.grow) : 1);
