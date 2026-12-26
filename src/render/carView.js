import * as THREE from 'three';

const AXLES = [[0.985, 1.49, true], [-0.985, 1.49, true], [0.985, -1.315, false], [-0.985, -1.315, false]];

function contactShadow() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const image = g.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = Math.max(0, Math.abs(x / size - 0.5) - 0.24) / 0.26;
      const dy = Math.max(0, Math.abs(y / size - 0.5) - 0.34) / 0.16;
      const d = Math.min(1, Math.hypot(dx, dy));
      image.data[(y * size + x) * 4 + 3] = 225 * (1 - d) ** 1.8;
    }
  }
  g.putImageData(image, 0, 0);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 5.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  }));
  mesh.renderOrder = 3;
  mesh.position.set(0, 0.025, 0.24);
  return mesh;
}

export function createCarView(model) {
  const car = new THREE.Group();
  const body = new THREE.Group();
  body.add(model.getObjectByName('body').clone());
  body.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.material.name !== 'glass';
    o.receiveShadow = true;
    const m = o.material;
    if (m.name === 'paint') m.envMapIntensity = 1.25;
    if (m.name === 'glass') { m.envMapIntensity = 1.6; o.renderOrder = 5; }
  });
  const wheels = AXLES.map(([x, z, steers]) => {
    const holder = new THREE.Group();
    holder.position.set(x, 0.385, z);
    const wheel = model.getObjectByName('wheel').clone();
    const spin = new THREE.Group();
    // The outside of the wheel looks to the right side on the right of the car.
    if (x < 0) wheel.rotation.y = Math.PI;
    spin.add(wheel);
    holder.add(spin);
    holder.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
    car.add(holder);
    return { holder, spin, steers };
  });
  car.add(body, contactShadow());

  const lerp = THREE.MathUtils.lerp;
  let lastSpeed = 0;
  let pitch = 0;
  let roll = 0;
  return {
    object: car,
    update(state, alpha, dt) {
      const p = state.prev;
      car.position.set(lerp(p.x, state.x, alpha), lerp(p.y, state.y, alpha), lerp(p.z, state.z, alpha));
      car.rotation.y = lerp(p.heading, state.heading, alpha);
      const steer = lerp(p.steer, state.steer, alpha);
      const spin = lerp(p.wheelSpin, state.wheelSpin, alpha);
      for (const w of wheels) {
        w.spin.rotation.x = spin;
        if (w.steers) w.holder.rotation.y = -steer;
      }
      // The body leans a little in turns, and dips when braking.
      const speed = state.vx * Math.sin(state.heading) + state.vz * Math.cos(state.heading);
      if (dt > 0) {
        const push = THREE.MathUtils.clamp((speed - lastSpeed) / dt / 26, -1, 1);
        pitch += (-push * 0.028 - pitch) * Math.min(1, dt * 7);
        roll += (THREE.MathUtils.clamp(steer * speed * 0.028, -0.055, 0.055) - roll) * Math.min(1, dt * 7);
      }
      lastSpeed = speed;
      body.rotation.set(pitch, 0, -roll);
    },
  };
}
