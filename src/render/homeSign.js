// The entrance of a home that can be bought, its sign, and the roof over its car places. The entrance: a path of
// paving stones, a frame around the door, a roof over it and two lamps. The sign says without words that the home is for sale: a house, the coin
// and the price. When it is his, a house with a green check. One flat beside the door, and one that sticks out, so
// it can be seen from along the street.
import * as THREE from 'three';
import { config } from '../config.js';
import { HOMES, roofOf } from '../data/homes.js';
import { MeshBuilder } from './mesh.js';

const SEEN = 220;                        // farther than this nothing of it is drawn
const WHITE = [0.95, 0.94, 0.9];
const TEAL = [0.05, 0.3, 0.34];
const IRON = [0.07, 0.09, 0.1];
const STONE = [0.92, 0.88, 0.8];
const JOINT = [0.3, 0.28, 0.25];
const DARK = [0.06, 0.09, 0.1];
const HIGH = 3;                          // the roof over the cars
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
  g.font = `900 ${price > 999 ? 108 : 136}px -apple-system, system-ui, sans-serif`;
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.fillText(String(price), 340, 318);
}

const solid = (b, x0, y0, z0, x1, y1, z1, tint) => b.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 0, 2, tint);
const PICTURE = [0, 0, 1, 0, 1, 1, 0, 1];

export function createHomeSigns(materials) {
  const group = new THREE.Group();
  const curb = config.world.curb;
  const glow = new THREE.MeshBasicMaterial({ color: 0xffe3a6 });
  const ball = new THREE.SphereGeometry(0.11, 12, 8);
  const at = new THREE.Matrix4();
  const mesh = (into, builder, material, cast) => {
    if (builder.empty) return;
    const m = new THREE.Mesh(builder.build(), material);
    m.castShadow = cast;
    m.receiveShadow = true;
    into.add(m);
  };

  const list = HOMES.map((home) => {
    const { door } = home;
    const all = new THREE.Group();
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
    // The frame of the door, the front edge of the roof over it, and what holds the lamps and the signs.
    solid(trim, -0.78, 0, 0, -0.62, 2.14, 0.1, WHITE);
    solid(trim, 0.62, 0, 0, 0.78, 2.14, 0.1, WHITE);
    solid(trim, -0.78, 2.14, 0, 0.78, 2.3, 0.1, WHITE);
    solid(trim, -1.45, 2.42, 1.12, 1.45, 2.64, 1.2, TEAL);
    for (const x of [-1.3, 1.24]) solid(trim, x, 2.36, 0, x + 0.06, 2.46, 1.1, IRON);
    for (const x of [-1.02, 0.98]) solid(trim, x, 1.96, 0, x + 0.04, 2.0, 0.16, IRON);
    // The signs: their dark bodies, the rod of the one that sticks out, and posts where there is no wall.
    solid(trim, -2.65, 1.23, 0, -1.45, 2.17, 0.055, DARK);
    solid(trim, 2.115, 2.675, 0.2, 2.185, 3.925, 1.8, DARK);
    solid(trim, 2.12, 3.96, 0, 2.18, 4.02, 1.85, DARK);
    if (home.free) {
      solid(trim, -2.09, 0, 0, -2.01, 1.23, 0.06, DARK);
      solid(trim, 2.11, 0, 0.96, 2.19, 2.675, 1.04, DARK);
    }
    const roof = new MeshBuilder();
    solid(roof, -1.45, 2.46, 0, 1.45, 2.6, 1.14, WHITE);
    mesh(entrance, paving, materials.concrete, false);
    mesh(entrance, trim, materials.frame, true);
    mesh(entrance, roof, materials.concrete, true);
    const lamps = new THREE.InstancedMesh(ball, glow, 2);
    [-1, 1].forEach((x, i) => lamps.setMatrixAt(i, at.makeTranslation(x, 1.98, 0.18)));
    entrance.add(lamps);

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 400;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const face = new THREE.MeshStandardMaterial({ map, roughness: 0.5, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.3 });
    // The three pictures of the sign: beside the door, and both sides of the one that sticks out.
    const faces = new MeshBuilder();
    faces.quad([-2.65, 1.23, 0.058], [-1.45, 1.23, 0.058], [-1.45, 2.17, 0.058], [-2.65, 2.17, 0.058], [0, 0, 1], PICTURE);
    faces.quad([2.188, 2.675, 1.8], [2.188, 2.675, 0.2], [2.188, 3.925, 0.2], [2.188, 3.925, 1.8], [1, 0, 0], PICTURE);
    faces.quad([2.112, 2.675, 0.2], [2.112, 2.675, 1.8], [2.112, 3.925, 1.8], [2.112, 3.925, 0.2], [-1, 0, 0], PICTURE);
    mesh(entrance, faces, face, false);
    all.add(entrance);

    if (home.roofed) all.add(carRoof(home));

    all.updateMatrixWorld(true);
    all.traverse((o) => { o.matrixAutoUpdate = false; });
    group.add(all);
    drawSign(canvas.getContext('2d'), false, home.price);
    return { home, all, map, canvas, owned: false };
  });

  // The roof over the car places, in the places of the city: four posts, a floor with the places marked, and the
  // drive to the street where there is none yet.
  function carRoof(home) {
    const { x0, x1, z0, z1, posts } = roofOf(home);
    const part = new THREE.Group();
    part.position.y = curb;
    const floor = new MeshBuilder();
    floor.floor(x0, z0, x1, z1, 0.021, 3, STONE);
    if (home.drive) floor.floor(x0, z1, x1, home.drive, 0.021, 3, STONE);
    const marks = new MeshBuilder();
    for (const car of home.cars) for (const side of [-1.6, 1.6]) marks.floor(car.x + side - 0.04, z0 + 0.5, car.x + side + 0.04, z1 - 0.5, 0.025, 1, WHITE);
    for (const [x, z] of posts) solid(marks, x - 0.07, 0, z - 0.07, x + 0.07, HIGH, z + 0.07, DARK);
    // A dark edge around the roof.
    for (const z of [z0, z1]) solid(marks, x0 - 0.15, HIGH - 0.02, z - 0.08, x1 + 0.15, HIGH + 0.18, z + 0.08, TEAL);
    for (const x of [x0, x1]) solid(marks, x - 0.08, HIGH - 0.02, z0, x + 0.08, HIGH + 0.18, z1, TEAL);
    const top = new MeshBuilder();
    solid(top, x0, HIGH, z0, x1, HIGH + 0.14, z1, WHITE);
    // The box has no bottom: seen from the car below.
    top.quad([x0, HIGH, z0], [x1, HIGH, z0], [x1, HIGH, z1], [x0, HIGH, z1], [0, -1, 0], [0, 0, (x1 - x0) / 2, 0, (x1 - x0) / 2, (z1 - z0) / 2, 0, (z1 - z0) / 2], WHITE);
    mesh(part, floor, materials.concrete, false);
    mesh(part, marks, materials.frame, true);
    mesh(part, top, materials.concrete, true);
    return part;
  }

  return {
    group,
    maps: list.map((one) => one.map),
    update(state, camera) {
      for (let i = 0; i < list.length; i++) {
        const one = list[i];
        const { door } = one.home;
        one.all.visible = Math.hypot(camera.position.x - door.x, camera.position.z - door.z) < SEEN;
        const owned = state.home.owned.includes(one.home.id);
        if (owned === one.owned) continue;
        one.owned = owned;
        drawSign(one.canvas.getContext('2d'), owned, one.home.price);
        one.map.needsUpdate = true;
      }
    },
  };
}
