import * as THREE from 'three';
import { config } from '../config.js';

export function createFollowCamera() {
  const c = config.camera;
  const camera = new THREE.PerspectiveCamera(c.fov, 2, 0.3, 4000);
  const target = new THREE.Vector3();
  let heading = null;
  return {
    camera,
    // view: position and heading of the car on screen
    update(position, carHeading, speed, hit, dt) {
      if (heading === null) heading = carHeading;
      const turn = Math.atan2(Math.sin(carHeading - heading), Math.cos(carHeading - heading));
      heading += turn * (1 - Math.exp(-c.follow * dt));
      const fast = Math.min(1, Math.abs(speed) / config.car.topSpeed);
      const distance = c.distance + fast * c.speedPull;
      const sin = Math.sin(heading);
      const cos = Math.cos(heading);
      const shake = hit * hit * 0.12;
      camera.position.set(
        position.x - sin * distance + (Math.random() - 0.5) * shake,
        position.y + c.height + (Math.random() - 0.5) * shake,
        position.z - cos * distance,
      );
      target.set(position.x + sin * c.lookAhead, position.y + c.lookHeight, position.z + cos * c.lookAhead);
      camera.lookAt(target);
      camera.fov = c.fov + fast * 5;
      camera.updateProjectionMatrix();
    },
  };
}
