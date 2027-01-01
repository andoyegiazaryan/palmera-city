// The trophy shelf of a home: two wooden boards on a wall. On the lower one stand four things, for the three secrets
// and the pizza: a small golden car, the ramp to the roof, a container of the tunnel and a pizza. What he has not
// earned yet is an empty round stand. The upper board waits for the story.
import * as THREE from 'three';
import { config } from '../config.js';
import { MeshBuilder } from './mesh.js';
import { CONTAINER, container } from './special.js';

const DEEP = 0.24;                        // how far the boards come out of the wall
const LOW = 1.42;
const HIGH = 1.9;
const THICK = 0.035;
const WOOD = [1.05, 0.95, 0.85];
const PALE = [1.5, 1.35, 1.1];
const SIDE = [0.55, 0.45, 0.36];
const YELLOW = [1.7, 1.05, 0.12];
const IRON = [0.07, 0.08, 0.09];
const RED = [0.62, 0.13, 0.07];
// In the order of the places: the three secrets as in the saved game, then the pizza.
export const earned = (state) => [...state.secrets, state.pizzaDone];

// shelf: of data/rooms.js. wood: the smooth wood of the rooms' floor. gold: the paint of the golden car. keep: what
// to free with the rooms.
export function createTrophies(shelf, { assets, materials, wood, pizza, gold, keep }) {
  const group = new THREE.Group();
  group.position.set(shelf.x, 0, shelf.z);
  group.rotation.y = shelf.turn;
  const add = (into, builder, material, cast = false) => {
    const mesh = new THREE.Mesh(keep(builder.build()), material);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    into.add(mesh);
  };
  const solid = (b, x0, y0, z0, x1, y1, z1, tint) => b.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 0, 0.6, tint);

  // The boards and what holds them, in the shelf's own places: x along the wall, z out of it.
  const half = shelf.width / 2;
  const boards = new MeshBuilder();
  const iron = new MeshBuilder();
  for (const y of [LOW, HIGH]) {
    solid(boards, -half, y - THICK, 0, half, y, DEEP, WOOD);
    for (const x of [-half + 0.14, half - 0.14]) {
      solid(iron, x - 0.012, y - THICK - 0.16, 0, x + 0.012, y - THICK, 0.018, IRON);
      solid(iron, x - 0.012, y - THICK - 0.018, 0, x + 0.012, y - THICK, DEEP - 0.04, IRON);
    }
  }
  add(group, boards, wood, true);
  add(group, iron, materials.frame, true);

  const dark = keep(new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.35, metalness: 0.3 }));
  const brass = keep(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.62, 0.43, 0.14), roughness: 0.3, metalness: 1 }));
  const radius = Math.min(0.15, shelf.width / 8 - 0.012);
  const disc = keep(new THREE.CylinderGeometry(radius, radius * 1.06, 0.022, 24));
  const rim = keep(new THREE.TorusGeometry(radius * 0.86, 0.005, 6, 32).rotateX(Math.PI / 2));

  // Each thing in a group of its own, standing on its stand; long is along the wall. The stands are drawn at once.
  const long = radius * 2.15;
  const things = [golden(), ramp(), box(), dish()];
  const stands = keep(new THREE.InstancedMesh(disc, dark, things.length));
  const rings = keep(new THREE.InstancedMesh(rim, brass, things.length));
  stands.receiveShadow = true;
  group.add(stands, rings);
  const at = new THREE.Matrix4();
  const places = things.map((thing, i) => {
    const x = (i - 1.5) * (shelf.width / 4);
    stands.setMatrixAt(i, at.makeTranslation(x, LOW + 0.011, DEEP / 2));
    rings.setMatrixAt(i, at.makeTranslation(x, LOW + 0.024, DEEP / 2));
    thing.position.set(x, LOW + 0.028, DEEP / 2);
    thing.visible = false;
    group.add(thing);
    return thing;
  });

  // The sports car, small and all of gold.
  function golden() {
    const holder = new THREE.Group();
    const model = assets.models.sports?.getObjectByName('far');
    if (!model) return holder;
    const paint = keep(new THREE.MeshStandardMaterial({ color: new THREE.Color(...gold), roughness: 0.28, metalness: 1 }));
    const car = model.clone(true);
    car.traverse((o) => { if (o.isMesh) { o.material = paint; o.receiveShadow = true; } });
    car.matrixAutoUpdate = true;
    const small = new THREE.Group();
    small.add(car);
    small.scale.setScalar(long / config.carTypes.sports.length);
    small.rotation.y = Math.PI / 2 - 0.5;
    holder.add(small);
    return holder;
  }

  // The wooden jump: planks on top, dark sides, a yellow edge at the high end.
  function ramp() {
    const holder = new THREE.Group();
    const b = new MeshBuilder();
    const [w, d, h] = [long * 0.3, long / 2, long * 0.42];
    const length = Math.hypot(2 * d, h);
    const up = [-h / length, (2 * d) / length, 0];
    b.quad([-d, 0, w], [d, h, w], [d, h, -w], [-d, 0, -w], up, [0, 0, 1, 0, 1, 0.6, 0, 0.6], PALE);
    b.quad([d, 0, w], [d, 0, -w], [d, h, -w], [d, h, w], [1, 0, 0], [0, 0, 0.6, 0, 0.6, 0.3, 0, 0.3], SIDE);
    b.quad([-d, 0, w], [d, 0, w], [d, h, w], [-d, 0, w], [0, 0, 1], [0, 0, 1, 0, 1, 0.3, 0, 0], SIDE);
    b.quad([d, 0, -w], [-d, 0, -w], [-d, 0, -w], [d, h, -w], [0, 0, -1], [0, 0, 1, 0, 1, 0, 0, 0.3], SIDE);
    add(holder, b, wood);
    const edge = new MeshBuilder();
    const at = (t, across) => [-d + 2 * d * t, h * t + 0.002, across];
    edge.quad(at(0.82, w), at(1, w), at(1, -w), at(0.82, -w), up, [0, 0, 1, 0, 1, 0.1, 0, 0.1], YELLOW);
    add(holder, edge, materials.frame);
    holder.rotation.y = 0.35;
    return holder;
  }

  // A container of the tunnel, with its real folds.
  function box() {
    const holder = new THREE.Group();
    const walls = new MeshBuilder();
    const frame = new MeshBuilder();
    container({ x: 0, z: 0, angle: 0, tint: RED }, { plaster: walls, frame });
    const small = new THREE.Group();
    const paint = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.3 }));
    add(small, walls, paint);
    add(small, frame, materials.frame);
    small.scale.setScalar(long / CONTAINER.w);
    // It is built as high as the ground of the city.
    small.position.y = -config.world.curb * (long / CONTAINER.w);
    holder.add(small);
    holder.rotation.y = 0.4;
    return holder;
  }

  // The pizza, from the file of the rooms.
  function dish() {
    const holder = new THREE.Group();
    if (!pizza) return holder;
    const one = pizza.clone(true);
    one.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
    const small = new THREE.Group();
    small.add(one);
    small.scale.setScalar(long);
    // Tipped up a little, so that he sees what it is; its front edge stays on the stand.
    small.rotation.x = 0.4;
    small.position.y = (long / 2) * Math.sin(0.4);
    holder.add(small);
    return holder;
  }

  return {
    group,
    // Nothing of them casts a shadow, so the shadows of the room need no new drawing when one comes.
    show(state) {
      const has = earned(state);
      for (let i = 0; i < places.length; i++) places[i].visible = has[i];
    },
  };
}
