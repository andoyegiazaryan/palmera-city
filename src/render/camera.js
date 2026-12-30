import * as THREE from 'three';
import { config } from '../config.js';
import { ROOF_STEP } from '../sim/collision.js';
import { carType, giantType, scaleOf, typeOf } from '../sim/types.js';

const STEP = 0.12;             // small enough not to cut a corner
const BY = 0.35;               // how near the camera may come to a grown car

// True when a point on the ground is under a grown car, or this near to it.
function under(car, x, z) {
  const type = carType(car.type);
  const scale = scaleOf(car);
  const [sin, cos] = [Math.sin(car.heading), Math.cos(car.heading)];
  const [dx, dz] = [x - car.x, z - car.z];
  return Math.abs(dx * sin + dz * cos - type.middle * scale) < (type.length * scale) / 2 + BY && Math.abs(dx * cos - dz * sin) < type.half * scale + BY;
}

export function createFollowCamera(world) {
  const c = config.camera;
  const camera = new THREE.PerspectiveCamera(c.fov, 2, 0.3, 4000);
  const target = new THREE.Vector3();
  let heading = null;
  let room = c.distance;
  let height = 0;
  let drawn = null;
  const more = { distance: 0, height: 0 };
  let fighting = 0;
  let cars = [];
  let fought = null;
  let low = 0;                  // 1: in the tunnel, the camera stays under its roof
  let lid = Infinity;
  // A grown car is as high as the camera of somebody on foot, or higher: it keeps it closer, as a wall does.
  const bigAt = (x, z) => {
    for (let i = 0; i < cars.length; i++) if (cars[i].grow && under(cars[i], x, z)) return cars[i];
    return null;
  };
  const inTheWay = (x, z) => bigAt(x, z) !== null || (fought !== null && fought(x, z));

  // How far the camera can go back before it reaches a building.
  // blocked: in a fight also walls, trees and cars keep it closer.
  // y: how high he is, or lower: a house with a roof under him is not in the way.
  function freeDistance(x, z, sin, cos, wanted, space, blocked, y) {
    for (let d = 0; ; d = Math.min(wanted, d + STEP)) {
      if (world.inBuilding(x - sin * d, z - cos * d, space, y) || (blocked && d > 0.5 && blocked(x - sin * d, z - cos * d))) return Math.max(0, d - STEP);
      if (d === wanted) return wanted;
    }
  }

  // Places the camera behind a point, and closer when there is no room. over: not lower than this when it is
  // nearer than near, so it does not end up inside a big car.
  function place(position, from, wanted, space, dt, up, side, ahead, lookHeight, blocked, near = 0, over = 0) {
    const sin = Math.sin(from);
    const cos = Math.cos(from);
    // Over a house the camera has to be clearly above its roof too, also while it follows a jump a little late.
    const free = freeDistance(position.x, position.z, sin, cos, wanted, space, blocked, Math.min(position.y, height + up - ROOF_STEP - 0.3));
    room = free < room ? free : room + (free - room) * Math.min(1, dt * 3);
    camera.position.set(position.x - sin * room, height + up + (wanted - room) * side, position.z - cos * room);
    if (room < near) camera.position.y = Math.max(camera.position.y, height + over);
    // In the tunnel, or with him in it, the camera comes down under its roof, softly.
    const over0 = Math.min(world.ceiling(position.x, position.z), world.ceiling(camera.position.x, camera.position.z));
    if (over0 < Infinity) lid = over0;
    low += ((over0 < Infinity ? 1 : 0) - low) * Math.min(1, dt * 6);
    if (lid < Infinity) camera.position.y -= Math.max(0, camera.position.y - (lid - 0.3)) * low;
    // Next to a steep slope the camera stays above the grass.
    camera.position.y = Math.max(camera.position.y, world.hill(camera.position.x, camera.position.z) + 0.7);
    target.set(position.x + sin * ahead, height + lookHeight, position.z + cos * ahead);
  }

  return {
    camera,
    jump() { heading = null; low = 0; lid = Infinity; },

    // position and heading of the car on screen. look: how far the player has turned the camera
    drive(position, carHeading, look, car, speed, dt) {
      if (heading === null) { heading = carHeading; height = position.y; }
      const turn = Math.atan2(Math.sin(carHeading - heading), Math.cos(carHeading - heading));
      heading += turn * (1 - Math.exp(-c.follow * dt));
      const type = typeOf(car);
      const fast = Math.min(1, Math.abs(speed) / type.topSpeed);
      // Behind a van or a truck the camera stands farther back and higher, and behind a giant car more so. It goes
      // there softly when the car grows.
      const ease = drawn === car ? Math.min(1, dt * 4) : 1;
      drawn = car;
      more.distance += (type.camera.distance - more.distance) * ease;
      more.height += (type.camera.height - more.height) * ease;
      // Follows jumps softly, so the flight can be seen.
      height += (position.y - height) * (1 - Math.exp(-6 * dt));
      // Turned to the side it looks at the car, not past it.
      // Over a giant car it looks farther ahead, or from high up it would look straight down on it. Next to houses it
      // goes up, not into the car: a giant one needs much of that. All of it changes as softly as the car grows.
      const big = giantType(car.type);
      const ahead = (c.lookAhead + car.grow * big.reach) * Math.max(0, Math.cos(look));
      const rise = 0.18 + (config.cheats.giant.camera.rise - 0.18) * car.grow;
      const small = carType(car.type).height;
      place(position, heading + look, c.distance + more.distance + fast * c.speedPull, c.space, dt, c.height + more.height,
        rise, ahead, c.lookHeight, null, car.grow ? big.reach + 1.5 : 0, small + (big.height - small) * car.grow + 1.2);
      const strength = Math.max(car.hit, car.landed * 0.8);
      const shake = strength * strength * 0.12;
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      camera.lookAt(target);
      setView(c.fov + fast * 5, 0.3);
    },

    // blocked: only in a fist fight, a function that says whether something stands at a place. others: the cars
    walk(position, view, dt, blocked = null, others = []) {
      cars = others;
      fought = blocked;
      const w = c.walk;
      const f = c.fight;
      fighting += ((blocked ? 1 : 0) - fighting) * Math.min(1, dt * f.ease);
      if (fighting < 0.002) fighting = 0;
      const distance = w.distance + (f.distance - w.distance) * fighting;
      const ahead = w.lookAhead + (f.lookAhead - w.lookAhead) * fighting;
      if (heading === null) height = position.y;
      heading = view;
      height += (position.y - height) * (1 - Math.exp(-9 * dt));
      place(position, view, distance, w.space, dt, w.height, 0.16, ahead, w.lookHeight, inTheWay);
      // Right beside it there is no room to come closer: then the camera looks over it.
      const car = bigAt(camera.position.x, camera.position.z);
      if (car) camera.position.y = Math.max(camera.position.y, car.y + carType(car.type).height * scaleOf(car) + 0.6);
      camera.lookAt(target);
      // Close to a wall also the picture has to begin closer.
      setView(c.fov, room < 1.6 ? 0.12 : 0.3);
    },
    // Distance to the player. Very close, the person is not drawn.
    get room() { return room; },
  };

  function setView(fov, near) {
    if (Math.abs(camera.fov - fov) < 0.01 && camera.near === near) return;
    camera.fov = fov;
    camera.near = near;
    camera.updateProjectionMatrix();
  }
}
