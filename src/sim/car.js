import { findDeepest } from './collision.js';
import { typeOf } from './types.js';

const contact = { nx: 0, nz: 0, depth: 0 };
const mix = (a, b, t) => a + (b - a) * t;

// gas, brake and stop are true, false or a strength from 0 to 1.
// Heading 0 looks along +z. A positive heading turns towards +x, which is the driver's left.
export function stepCar(car, input, world, dt) {
  const c = typeOf(car);
  const p = car.prev;
  p.x = car.x; p.y = car.y; p.z = car.z; p.heading = car.heading;
  p.steer = car.steer; p.wheelSpin = car.wheelSpin;

  let sin = Math.sin(car.heading);
  let cos = Math.cos(car.heading);
  let forward = car.vx * sin + car.vz * cos;
  let side = car.vx * cos - car.vz * sin;

  car.braking = (input.brake || input.stop) && forward > 1 && !car.air;
  if (car.air) {
    // In the air there is nothing to push against.
  } else if (input.stop) {
    forward -= Math.sign(forward) * Math.min(Math.abs(forward), c.brake * input.stop * dt);
  } else if (input.gas && !input.brake) {
    const power = forward < 0 ? c.brake : c.acceleration * input.gas * Math.min(1, (c.topSpeed - forward) / 4);
    forward = Math.min(c.topSpeed, forward + power * dt);
  } else if (input.brake) {
    if (forward > 0.5) forward = Math.max(0, forward - c.brake * input.brake * dt);
    else forward = Math.max(-c.reverseSpeed, forward - c.reverseAcceleration * input.brake * dt);
  } else {
    forward -= Math.sign(forward) * Math.min(Math.abs(forward), c.coast * dt);
  }

  const fast = Math.min(1, Math.abs(forward) / c.topSpeed);
  const maxSteer = mix(c.steerSlow, c.steerFast, Math.sqrt(fast));
  car.steer += (input.steer * maxSteer - car.steer) * Math.min(1, c.steerRate * dt);

  const turn = (car.air ? c.airSteer : 1) * (forward * Math.tan(car.steer)) / c.wheelbase;
  // Velocity keeps its direction while the body turns. Grip then pulls it back in line.
  car.vx = forward * sin + side * cos;
  car.vz = forward * cos - side * sin;
  car.heading -= turn * dt;
  sin = Math.sin(car.heading);
  cos = Math.cos(car.heading);
  forward = car.vx * sin + car.vz * cos;
  side = car.vx * cos - car.vz * sin;
  car.slip = car.air ? 0 : Math.abs(side);
  if (!car.air) side *= Math.exp(-mix(c.grip, c.gripFast, fast * Math.min(1, Math.abs(car.steer) / 0.06)) * dt);
  car.vx = forward * sin + side * cos;
  car.vz = forward * cos - side * sin;

  // Water slows the car down, but it can always drive out again.
  const depth = car.air ? 0 : world.waterDepth(car.x, car.z);
  if (depth > 0) {
    const speed = Math.hypot(car.vx, car.vz);
    const slower = speed > c.waterSpeed ? Math.exp(-c.waterDrag * dt) : 1;
    car.vx *= slower;
    car.vz *= slower;
  }

  car.x += car.vx * dt;
  car.z += car.vz * dt;
  car.wheelSpin += (forward * dt) / c.wheel;
  car.hit = Math.max(0, car.hit - dt * 3);

  car.landed = Math.max(0, car.landed - dt * 3);

  collide(car, world, dt);
  moveUpDown(car, world, dt);
  rescue(car, input, world, dt);
}

// The car follows the ground, and flies when the ground drops away under it.
function moveUpDown(car, world, dt) {
  const c = typeOf(car);
  const ground = world.carGround(car, c.circles);
  if (!car.air && car.y - ground > c.leaveGround) {
    car.air = true;
    car.vy = Math.min(c.maxLift, Math.max(0, car.climb));
  }
  if (car.air) {
    car.vy -= c.gravity * dt;
    car.y += car.vy * dt;
    if (car.y <= ground) {
      // Always back on the wheels.
      car.landed = Math.min(1, -car.vy / 8);
      car.y = ground;
      car.vy = 0;
      car.climb = 0;
      car.air = false;
      car.hop = false;
    }
    underCeiling(car, c, world);
    return;
  }
  const before = car.y;
  const slope = world.onRamp(car.x, car.z);
  car.y = slope ? ground : car.y + (ground - car.y) * Math.min(1, c.heightRate * dt);
  car.climb = slope ? mix(car.climb, (car.y - before) / dt, 0.4) : 0;
}

// A jump in the tunnel ends at its roof.
function underCeiling(car, c, world) {
  const most = world.ceiling(car.x, car.z) - c.height - 0.05;
  if (car.y <= most) return;
  car.y = most;
  car.vy = Math.min(0, car.vy);
}

// Pressing gas without moving for 3 seconds puts the car back on the nearest road.
function rescue(car, input, world, dt) {
  const c = typeOf(car);
  const still = input.gas && Math.hypot(car.vx, car.vz) < c.stuckSpeed && !car.air;
  car.stuck = still ? car.stuck + dt : 0;
  if (car.stuck < c.stuckTime) return;
  const spot = world.nearestRoad(car.x, car.z, car.heading);
  Object.assign(car, { x: spot.x, y: spot.y, z: spot.z, heading: spot.heading, vx: 0, vy: 0, vz: 0, steer: 0, stuck: 0, climb: 0 });
  Object.assign(car.prev, { x: car.x, y: car.y, z: car.z, heading: car.heading, steer: 0 });
  car.rescues++;
}

function collide(car, world, dt) {
  const c = typeOf(car);
  for (let pass = 0; pass < 4; pass++) {
    let touched = false;
    for (let i = 0; i < c.circles.length; i++) {
      const sin = Math.sin(car.heading);
      const cos = Math.cos(car.heading);
      const at = c.circles[i];
      const x = car.x + sin * at;
      const z = car.z + cos * at;
      const height = world.wallHeight(car, x, z);
      // After a jump by code it flies over walls and hedges that end below it.
      if (!findDeepest(world.grid, x, z, c.radius, contact, height, car.hop ? car.y : -1)) continue;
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
