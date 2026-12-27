import * as THREE from 'three';
import { config } from '../config.js';
import { typeOf } from '../sim/types.js';

const STEP = 0.12;             // small enough not to cut a corner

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

  // How far the camera can go back before it reaches a building.
  // blocked: in a fight also walls, trees and cars keep it closer.
  function freeDistance(x, z, sin, cos, wanted, space, blocked) {
    for (let d = 0; ; d = Math.min(wanted, d + STEP)) {
      if (world.inBuilding(x - sin * d, z - cos * d, space) || (blocked && d > 0.5 && blocked(x - sin * d, z - cos * d))) return Math.max(0, d - STEP);
      if (d === wanted) return wanted;
    }
  }

  // Places the camera behind a point, and closer when there is no room.
  function place(position, from, wanted, space, dt, up, side, ahead, lookHeight, blocked) {
    const sin = Math.sin(from);
    const cos = Math.cos(from);
    const free = freeDistance(position.x, position.z, sin, cos, wanted, space, blocked);
    room = free < room ? free : room + (free - room) * Math.min(1, dt * 3);
    camera.position.set(position.x - sin * room, height + up + (wanted - room) * side, position.z - cos * room);
    // Next to a steep slope the camera stays above the grass.
    camera.position.y = Math.max(camera.position.y, world.hill(camera.position.x, camera.position.z) + 0.7);
    target.set(position.x + sin * ahead, height + lookHeight, position.z + cos * ahead);
  }

  return {
    camera,
    jump() { heading = null; },

    // position and heading of the car on screen. look: how far the player has turned the camera
    drive(position, carHeading, look, car, speed, dt) {
      if (heading === null) { heading = carHeading; height = position.y; }
      const turn = Math.atan2(Math.sin(carHeading - heading), Math.cos(carHeading - heading));
      heading += turn * (1 - Math.exp(-c.follow * dt));
      const type = typeOf(car);
      const fast = Math.min(1, Math.abs(speed) / type.topSpeed);
      // Behind a van or a truck the camera stands farther back and higher.
      if (drawn !== car) { drawn = car; more.distance = type.camera.distance; more.height = type.camera.height; }
      // Follows jumps softly, so the flight can be seen.
      height += (position.y - height) * (1 - Math.exp(-6 * dt));
      // Turned to the side it looks at the car, not past it.
      const ahead = c.lookAhead * Math.max(0, Math.cos(look));
      place(position, heading + look, c.distance + more.distance + fast * c.speedPull, c.space, dt, c.height + more.height, 0.18, ahead, c.lookHeight);
      const strength = Math.max(car.hit, car.landed * 0.8);
      const shake = strength * strength * 0.12;
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      camera.lookAt(target);
      setView(c.fov + fast * 5, 0.3);
    },

    // blocked: only in a fist fight, a function that says whether something stands at a place
    walk(position, view, dt, blocked = null) {
      const w = c.walk;
      const f = c.fight;
      fighting += ((blocked ? 1 : 0) - fighting) * Math.min(1, dt * f.ease);
      if (fighting < 0.002) fighting = 0;
      const distance = w.distance + (f.distance - w.distance) * fighting;
      const ahead = w.lookAhead + (f.lookAhead - w.lookAhead) * fighting;
      if (heading === null) height = position.y;
      heading = view;
      height += (position.y - height) * (1 - Math.exp(-9 * dt));
      place(position, view, distance, w.space, dt, w.height, 0.16, ahead, w.lookHeight, blocked);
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
