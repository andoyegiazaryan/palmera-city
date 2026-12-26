import { config } from '../config.js';
import { findDeepest } from './collision.js';

const contact = { nx: 0, nz: 0, depth: 0 };
const mix = (a, b, t) => a + (b - a) * t;

// Heading 0 looks along +z. A positive heading turns towards +x, which is the driver's left.
export function stepCar(car, input, world, dt) {
  const c = config.car;
  const p = car.prev;
  p.x = car.x; p.y = car.y; p.z = car.z; p.heading = car.heading;
  p.steer = car.steer; p.wheelSpin = car.wheelSpin;

  let sin = Math.sin(car.heading);
  let cos = Math.cos(car.heading);
  let forward = car.vx * sin + car.vz * cos;
  let side = car.vx * cos - car.vz * sin;

  if (input.gas && !input.brake) {
    const power = forward < 0 ? c.brake : c.acceleration * Math.min(1, (c.topSpeed - forward) / 4);
    forward = Math.min(c.topSpeed, forward + power * dt);
  } else if (input.brake) {
    if (forward > 0.5) forward = Math.max(0, forward - c.brake * dt);
    else forward = Math.max(-c.reverseSpeed, forward - c.reverseAcceleration * dt);
  } else {
    forward -= Math.sign(forward) * Math.min(Math.abs(forward), c.coast * dt);
  }

  const fast = Math.min(1, Math.abs(forward) / c.topSpeed);
  const maxSteer = mix(c.steerSlow, c.steerFast, Math.sqrt(fast));
  car.steer += (input.steer * maxSteer - car.steer) * Math.min(1, c.steerRate * dt);

  const turn = (forward * Math.tan(car.steer)) / c.wheelbase;
  // Velocity keeps its direction while the body turns. Grip then pulls it back in line.
  car.vx = forward * sin + side * cos;
  car.vz = forward * cos - side * sin;
  car.heading -= turn * dt;
  sin = Math.sin(car.heading);
  cos = Math.cos(car.heading);
  forward = car.vx * sin + car.vz * cos;
  side = car.vx * cos - car.vz * sin;
  side *= Math.exp(-mix(c.grip, c.gripFast, fast * Math.min(1, Math.abs(car.steer) / 0.06)) * dt);
  car.vx = forward * sin + side * cos;
  car.vz = forward * cos - side * sin;

  car.x += car.vx * dt;
  car.z += car.vz * dt;
  car.wheelSpin += (forward * dt) / 0.385;
  car.hit = Math.max(0, car.hit - dt * 3);

  collide(car, world.grid, dt);
  car.y += (world.groundHeight(car.x, car.z) - car.y) * Math.min(1, c.heightRate * dt);
}

function collide(car, grid, dt) {
  const c = config.car;
  for (let pass = 0; pass < 4; pass++) {
    let touched = false;
    for (let i = 0; i < c.circles.length; i++) {
      const sin = Math.sin(car.heading);
      const cos = Math.cos(car.heading);
      const at = c.circles[i];
      if (!findDeepest(grid, car.x + sin * at, car.z + cos * at, c.radius, contact)) continue;
      touched = true;
      car.x += contact.nx * contact.depth;
      car.z += contact.nz * contact.depth;
      const into = car.vx * contact.nx + car.vz * contact.nz;
      if (into >= 0) continue;
      // Remove only the speed into the wall, so the car slides along it.
      car.vx -= into * contact.nx;
      car.vz -= into * contact.nz;
      const keep = 1 - c.wallFriction * dt;
      car.vx *= keep;
      car.vz *= keep;
      car.hit = Math.max(car.hit, Math.min(1, -into / 12));
      // Turn the touching end away from the wall.
      const lever = at * (contact.nx * cos - contact.nz * sin);
      car.heading += lever * c.wallTurn * Math.min(1, 0.25 - into / 8) * dt;
    }
    if (!touched) return;
  }
}

export const forwardSpeed = (car) => car.vx * Math.sin(car.heading) + car.vz * Math.cos(car.heading);
