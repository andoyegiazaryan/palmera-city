import * as THREE from 'three';

const AXLES = [[0.985, 1.49, true], [-0.985, 1.49, true], [0.985, -1.315, false], [-0.985, -1.315, false]];

// Soft dark spot under a car (a rounded box) or under a person (round). width and depth in meters
export function contactShadow(width, depth, round = false) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const image = g.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = Math.max(0, Math.abs(x / size - 0.5) - 0.24) / 0.26;
      const dy = Math.max(0, Math.abs(y / size - 0.5) - 0.34) / 0.16;
      const d = Math.min(1, round ? Math.hypot(x / size - 0.5, y / size - 0.5) * 2 : Math.hypot(dx, dy));
      image.data[(y * size + x) * 4 + 3] = (round ? 170 : 225) * (1 - d) ** 1.8;
    }
  }
  g.putImageData(image, 0, 0);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  }));
  mesh.renderOrder = 3;
  return mesh;
}

export function createCarView(model) {
  const car = new THREE.Group();
  const body = new THREE.Group();
  body.add(model.getObjectByName('body').clone());
  body.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.material.name === 'paint' || o.material.name === 'trim';
    o.receiveShadow = true;
    const m = o.material;
    if (m.name === 'paint') m.envMapIntensity = 1.25;
    if (m.name === 'glass') { m.envMapIntensity = 1.6; o.renderOrder = 5; }
  });
  // All four wheels are one instanced set, which saves many draw calls.
  const wheelMeshes = [];
  const wheelModel = model.getObjectByName('wheel');
  wheelModel.updateMatrixWorld(true);
  wheelModel.traverse((o) => {
    if (!o.isMesh) return;
    const mesh = new THREE.InstancedMesh(o.geometry, o.material, 4);
    mesh.castShadow = o.material.name === 'tyre';
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    car.add(mesh);
    wheelMeshes.push({ mesh, own: o.matrixWorld.clone() });
  });
  const place = new THREE.Matrix4();
  const turned = new THREE.Matrix4();
  const m = new THREE.Matrix4();
  const half = new THREE.Matrix4().makeRotationY(Math.PI);
  function placeWheels(steer, spin) {
    AXLES.forEach(([x, z, steers], i) => {
      place.makeRotationY(steers ? -steer : 0).setPosition(x, 0.385, z).multiply(turned.makeRotationX(spin));
      if (x < 0) place.multiply(half);                 // the outside of the wheel looks outwards
      for (const { mesh, own } of wheelMeshes) mesh.setMatrixAt(i, m.multiplyMatrices(place, own));
    });
    for (const { mesh } of wheelMeshes) mesh.instanceMatrix.needsUpdate = true;
  }
  const spot = contactShadow(3.3, 5.6);
  spot.position.set(0, 0.055, 0.24);
  car.add(body, spot);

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
      placeWheels(steer, spin);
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
