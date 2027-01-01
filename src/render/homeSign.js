// The entrance of a home that can be bought, and its sign. The entrance: a path of paving stones, a frame around
// the door, a roof over it and two lamps. The sign says without words that the home is for sale: a house, the coin
// and the price. When it is his, a house with a green check. One flat beside the door, and one that sticks out, so
// it can be seen from along the street.
import * as THREE from 'three';
import { config } from '../config.js';
import { HOMES } from '../data/homes.js';
import { MeshBuilder } from './mesh.js';

const SEEN = 220;                        // farther than this nothing of it is drawn
const WHITE = [0.95, 0.94, 0.9];
const TEAL = [0.05, 0.3, 0.34];
const IRON = [0.07, 0.09, 0.1];
const STONE = [0.92, 0.88, 0.8];
const JOINT = [0.3, 0.28, 0.25];
const INK = '#1d3f57';

// The picture on the sign, 512 x 400.
export function drawSign(g, owned, price) {
  g.fillStyle = owned ? '#f6f3ea' : '#ffc52e';
  g.fillRect(0, 0, 512, 400);
  g.lineWidth = 22;
  g.strokeStyle = INK;
  g.strokeRect(11, 11, 490, 378);
  // The house: a red roof, white walls, a door and two windows.
  const house = (x, y, s) => {
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    g.lineJoin = 'round';
    g.lineWidth = 12;
    g.strokeStyle = INK;
    g.fillStyle = '#fff';
    g.fillRect(-100, -20, 200, 110);
    g.strokeRect(-100, -20, 200, 110);
    g.beginPath();
    g.moveTo(-132, -14); g.lineTo(0, -112); g.lineTo(132, -14); g.closePath();
    g.fillStyle = '#c8362b';
    g.fill();
    g.stroke();
    g.fillStyle = INK;
    g.fillRect(-22, 28, 44, 62);
    g.fillRect(-78, 4, 36, 34);
    g.fillRect(42, 4, 36, 34);
    g.restore();
  };
  if (owned) {
    house(256, 196, 1.45);
    g.beginPath();
    g.arc(392, 296, 74, 0, 7);
    g.fillStyle = '#2fae4a';
    g.fill();
    g.lineWidth = 10;
    g.strokeStyle = '#fff';
    g.stroke();
    g.lineWidth = 26;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(358, 298); g.lineTo(384, 324); g.lineTo(428, 270);
    g.stroke();
    return;
  }
  house(256, 142, 1.05);
  const coin = (r, color) => { g.fillStyle = color; g.beginPath(); g.arc(128, 312, r, 0, 7); g.fill(); };
  coin(62, '#7a4f00'); coin(55, '#ffd86b'); coin(40, '#a56f00'); coin(34, '#ffdf86');
  g.fillStyle = '#a56f00';
  g.beginPath();
  g.moveTo(128, 290); g.lineTo(146, 312); g.lineTo(128, 334); g.lineTo(110, 312);
  g.closePath();
  g.fill();
  g.fillStyle = '#16120e';
  g.font = '900 136px -apple-system, system-ui, sans-serif';
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.fillText(String(price), 340, 318);
}

export function createHomeSigns(materials) {
  const group = new THREE.Group();
  const curb = config.world.curb;
  const iron = new THREE.MeshStandardMaterial({ color: 0x1f2a30, roughness: 0.5, metalness: 0.4 });
  const glow = new THREE.MeshBasicMaterial({ color: 0xffe3a6 });
  const list = HOMES.map((home) => {
    const { door } = home;
    // In the entrance's own places: x along the house front, z out of it.
    const entrance = new THREE.Group();
    entrance.position.set(door.x, curb, door.z);
    entrance.rotation.y = door.angle;

    const paving = new MeshBuilder();
    paving.floor(-1.15, 0, 1.15, 6.45, 0.02, 3, STONE);
    const trim = new MeshBuilder();
    // Large smooth slabs with a joint between them. Fine patterns would flicker from far away.
    for (let z = 1.29; z < 6.4; z += 1.29) trim.floor(-1.15, z - 0.025, 1.15, z + 0.025, 0.023, 1, JOINT);
    for (const x of [-1.25, 1.15]) trim.floor(x, 0, x + 0.1, 6.45, 0.024, 1, IRON);
    const solid = (b, x0, y0, z0, x1, y1, z1, tint) => b.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 0, 2, tint);
    // The frame of the door, the front edge of the roof over it, and what holds the lamps and the signs.
    solid(trim, -0.78, 0, 0, -0.62, 2.14, 0.1, WHITE);
    solid(trim, 0.62, 0, 0, 0.78, 2.14, 0.1, WHITE);
    solid(trim, -0.78, 2.14, 0, 0.78, 2.3, 0.1, WHITE);
    solid(trim, -1.45, 2.42, 1.12, 1.45, 2.64, 1.2, TEAL);
    for (const x of [-1.3, 1.24]) solid(trim, x, 2.36, 0, x + 0.06, 2.46, 1.1, IRON);
    for (const x of [-1.02, 0.98]) solid(trim, x, 1.96, 0, x + 0.04, 2.0, 0.16, IRON);
    const roof = new MeshBuilder();
    solid(roof, -1.45, 2.46, 0, 1.45, 2.6, 1.14, WHITE);
    for (const [builder, material, cast] of [[paving, materials.concrete, false], [trim, materials.frame, true], [roof, materials.concrete, true]]) {
      const mesh = new THREE.Mesh(builder.build(), material);
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      entrance.add(mesh);
    }
    const ball = new THREE.SphereGeometry(0.11, 12, 8);
    for (const x of [-1, 1]) {
      const lamp = new THREE.Mesh(ball, glow);
      lamp.position.set(x, 1.98, 0.18);
      entrance.add(lamp);
    }

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 400;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const face = new THREE.MeshStandardMaterial({ map, roughness: 0.5, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.3 });
    // Faces of a box: right, left, top, bottom, front, back.
    const flat = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.94, 0.05), [iron, iron, iron, iron, face, iron]);
    flat.position.set(-2.05, 1.7, 0.03);
    const out = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.25, 1.6), [face, face, iron, iron, iron, iron]);
    out.position.set(2.15, 3.3, 1.0);
    const rod = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.85), iron);
    rod.position.set(2.15, 3.99, 0.925);
    out.castShadow = rod.castShadow = true;
    entrance.add(flat, out, rod);

    entrance.updateMatrixWorld(true);
    entrance.traverse((o) => { o.matrixAutoUpdate = false; });
    group.add(entrance);
    drawSign(canvas.getContext('2d'), false, home.price);
    return { home, entrance, map, canvas, owned: false };
  });

  return {
    group,
    maps: list.map((one) => one.map),
    update(state, camera) {
      for (let i = 0; i < list.length; i++) {
        const one = list[i];
        const { door } = one.home;
        one.entrance.visible = Math.hypot(camera.position.x - door.x, camera.position.z - door.z) < SEEN;
        const owned = state.home.owned.includes(one.home.id);
        if (owned === one.owned) continue;
        one.owned = owned;
        drawSign(one.canvas.getContext('2d'), owned, one.home.price);
        one.map.needsUpdate = true;
      }
    },
  };
}
