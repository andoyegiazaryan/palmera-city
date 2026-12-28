// The two signs of the pizza shop, one mesh: a round board flat on the house, and one that sticks out, so it can
// be seen from along the street. Both show the picture assets/ui/pizza-sign-1.webp (tools/make-pizza.js). Its corner
// is dark and gives the rims and the arm their color.
import * as THREE from 'three';
import { config } from '../config.js';
import { MeshBuilder } from './mesh.js';

const SEEN = 150;                        // farther away the house is a simple box, and the sign is not drawn
const SIDES = 28;
const WHITE = [1, 1, 1];
const DARK = [0.01, 0.01];

export function createPizzaSign(city, picture) {
  const { door, angle } = city.pizza;
  const [nx, nz] = [Math.sin(angle), Math.cos(angle)];          // out of the house
  const [tx, tz] = [nz, -nx];                                  // along the house front, rightwards seen from outside
  // A point: along the front from the door, up from the sidewalk, and out of the house.
  const at = (along, y, out) => [door.x + tx * along + nx * out, config.world.curb + y, door.z + tz * along + nz * out];
  const builder = new MeshBuilder();

  // A round board. middle: [along, y, out]. right, up: its two directions. face: where it looks.
  function disc(middle, right, up, face, radius) {
    const point = (i) => {
      const a = (i * 2 * Math.PI) / SIDES;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      return {
        at: at(...middle.map((v, k) => v + (right[k] * c + up[k] * s) * radius)),
        u: 0.5 + c / 2, v: 0.5 + s / 2,
      };
    };
    const normal = [tx * face[0] + nx * face[2], face[1], tz * face[0] + nz * face[2]];
    const points = Array.from({ length: SIDES }, (_, i) => point(i));
    builder.polygon(points.map((p) => p.at), normal, points.map((p) => [p.u, p.v]), WHITE);
  }
  // The rim around a board of this thickness.
  function rim(middle, right, up, face, radius, thick) {
    const point = (i, depth) => {
      const a = (i * 2 * Math.PI) / SIDES;
      return at(...middle.map((v, k) => v + (right[k] * Math.cos(a) + up[k] * Math.sin(a)) * radius + face[k] * depth));
    };
    for (let i = 0; i < SIDES; i++) {
      const a = ((i + 0.5) * 2 * Math.PI) / SIDES;
      const out = [0, 1, 2].map((k) => right[k] * Math.cos(a) + up[k] * Math.sin(a));
      const normal = [tx * out[0] + nx * out[2], out[1], tz * out[0] + nz * out[2]];
      builder.quad(point(i, 0), point(i + 1, 0), point(i + 1, thick), point(i, thick), normal, [...DARK, ...DARK, ...DARK, ...DARK], WHITE);
    }
  }
  function box(along0, along1, y0, y1, out0, out1) {
    const uv = [...DARK, ...DARK, ...DARK, ...DARK];
    const face = (a, b, c, d, n) => builder.quad(at(...a), at(...b), at(...c), at(...d), [tx * n[0] + nx * n[2], n[1], tz * n[0] + nz * n[2]], uv, WHITE);
    face([along0, y0, out1], [along1, y0, out1], [along1, y1, out1], [along0, y1, out1], [0, 0, 1]);
    face([along1, y0, out0], [along0, y0, out0], [along0, y1, out0], [along1, y1, out0], [0, 0, -1]);
    face([along1, y0, out1], [along1, y0, out0], [along1, y1, out0], [along1, y1, out1], [1, 0, 0]);
    face([along0, y0, out0], [along0, y0, out1], [along0, y1, out1], [along0, y1, out0], [-1, 0, 0]);
    face([along0, y1, out1], [along1, y1, out1], [along1, y1, out0], [along0, y1, out0], [0, 1, 0]);
    face([along0, y0, out0], [along1, y0, out0], [along1, y0, out1], [along0, y0, out1], [0, -1, 0]);
  }

  // Flat on the wall, between two windows, above the awning.
  const flat = [-5.4, 4.12, 0];
  rim(flat, [1, 0, 0], [0, 1, 0], [0, 0, 1], 1.06, 0.12);
  disc([flat[0], flat[1], 0.121], [1, 0, 0], [0, 1, 0], [0, 0, 1], 1.06);
  // Sticking out on the other side of the door: a board on an arm, with a picture on both sides.
  const [along, y, out, radius, half] = [5.4, 4.15, 1.3, 1.0, 0.06];
  disc([along + half, y, out], [0, 0, -1], [0, 1, 0], [1, 0, 0], radius);
  disc([along - half, y, out], [0, 0, 1], [0, 1, 0], [-1, 0, 0], radius);
  rim([along - half, y, out], [0, 0, -1], [0, 1, 0], [1, 0, 0], radius, half * 2);
  box(along - 0.04, along + 0.04, y + radius + 0.1, y + radius + 0.18, 0, out + radius);
  for (const d of [out - 0.4, out + 0.4]) box(along - 0.02, along + 0.02, y + Math.sqrt(radius * radius - 0.16) - 0.02, y + radius + 0.1, d - 0.02, d + 0.02);
  box(along - 0.07, along + 0.07, y + radius - 0.02, y + radius + 0.3, 0, 0.05);

  const geometry = builder.build();
  geometry.deleteAttribute('color');
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    name: 'pizzaSign', map: picture, roughness: 0.5, metalness: 0,
    emissive: 0xffffff, emissiveMap: picture, emissiveIntensity: 0.12,        // readable in the shade too
  }));
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  const middle = new THREE.Vector3(...at(0, 4, 0));

  return {
    mesh,
    update(camera) { mesh.visible = camera.position.distanceTo(middle) < SEEN; },
  };
}
