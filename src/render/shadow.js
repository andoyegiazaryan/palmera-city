import * as THREE from 'three';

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
