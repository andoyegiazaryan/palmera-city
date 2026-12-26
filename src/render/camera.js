import * as THREE from 'three';
import { config } from '../config.js';

export function createFollowCamera(world) {
  const c = config.camera;
  const camera = new THREE.PerspectiveCamera(c.fov, 2, 0.3, 4000);
  const target = new THREE.Vector3();
  let heading = null;
  let room = c.distance;
  let height = 0;

  // How far the camera can go back before it reaches a building.
  function freeDistance(x, z, sin, cos, wanted) {
    for (let d = 1.5; d < wanted; d += 0.5) {
      if (world.inBuilding(x - sin * d, z - cos * d, 0.55)) return Math.max(c.nearest, d - 0.5);
    }
    return wanted;
  }

  return {
    camera,
    jump() { heading = null; },
    // position and heading of the car on screen
    update(position, carHeading, car, speed, dt) {
      if (heading === null) { heading = carHeading; height = position.y; }
      const turn = Math.atan2(Math.sin(carHeading - heading), Math.cos(carHeading - heading));
      heading += turn * (1 - Math.exp(-c.follow * dt));
      const fast = Math.min(1, Math.abs(speed) / config.car.topSpeed);
      const sin = Math.sin(heading);
      const cos = Math.cos(heading);
      const free = freeDistance(position.x, position.z, sin, cos, c.distance + fast * c.speedPull);
      room = free < room ? free : room + (free - room) * Math.min(1, dt * 3);
      // Follows jumps softly, so the flight can be seen.
      height += (position.y - height) * (1 - Math.exp(-6 * dt));
      const strength = Math.max(car.hit, car.landed * 0.8);
      const shake = strength * strength * 0.12;
      camera.position.set(
        position.x - sin * room + (Math.random() - 0.5) * shake,
        height + c.height + (c.distance - Math.min(room, c.distance)) * 0.18 + (Math.random() - 0.5) * shake,
        position.z - cos * room,
      );
      target.set(position.x + sin * c.lookAhead, height + c.lookHeight, position.z + cos * c.lookAhead);
      camera.lookAt(target);
      camera.fov = c.fov + fast * 5;
      camera.updateProjectionMatrix();
    },
  };
}
