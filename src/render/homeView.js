// The rooms of a home: their own picture, with their own light and camera. The walls come from data/rooms.js. The
// files are fetched when he comes near the door, and freed when he is far again.
import * as THREE from 'three';
import { config } from '../config.js';
import { HOMES, homeOf } from '../data/homes.js';
import { ROOMS } from '../data/rooms.js';
import { atHome } from '../sim/home.js';
import { MeshBuilder } from './mesh.js';
import { freeBehind, HEAD, placeRoomCamera } from './roomCamera.js';

// The paint of the walls.
const WARM = [0.8, 0.73, 0.6];
const BLUE = [0.5, 0.64, 0.74];
const CEILING = [0.88, 0.86, 0.82];
const DOOR = [0.82, 0.8, 0.75];
const PANEL = [0.7, 0.68, 0.63];
const DECK = [1.5, 1.2, 0.9];             // the warm boards of the balcony
const FRAME = [0.93, 0.92, 0.89];
const DARK = [0.16, 0.13, 0.11];
const METAL = [0.35, 0.36, 0.38];
const RUG = [0.5, 0.16, 0.12];
const RUG_EDGE = [0.86, 0.74, 0.5];
const CURTAIN = [0.9, 0.82, 0.62];
// The picture seen from the window stands this far out: tools/make-home-view.js took it so wide (degrees).
const VIEW = { far: 40, wide: 120, eye: [4.6, 1.7, 0] };

// What stands where: [name in assets/models/home-1.glb, x, y, z, turn, size]. A thing that the file does not have is
// left out, and its place stays empty.
const PLACES = {
  flat: [
    ['plant', 0.42, 0, 0.42, 0],
    ['coffeeTable', 1.85, 0, 2.2, 0],
    ['shell', 1.82, 0.39, 2.45, 0.8],
    ['chair', 4.8, 0, 0.8, Math.PI / 2],
    ['chair', 6.14, 0, 1.3, -Math.PI / 2],
    ['vase', 5.75, 0.76, 1.25, 0],
    ['basket', 5.75, 0.76, 0.75, 0.3],
    ['apple', 5.7, 0.79, 0.72, 0],
    ['apple', 5.8, 0.79, 0.78, 2],
    ['lamp', 3.2, 3.04, 2.2, 0, 0.7],
    ['lamp', 8.9, 3.04, 2.4, 0, 0.7],
    ['bedside', 10.48, 0, 1.17, 0],
    ['frame', 10.5, 0.45, 1.17, Math.PI],
    ['bed', 9.7, 0, 2.4, -Math.PI / 2],
    ['sofa', 0.62, 0, 2.19, Math.PI / 2],
    ['pillows', 0.66, 0.42, 1.74, Math.PI / 2, 0.75],
    ['kitchen', 1.7, 0, 5.26, Math.PI],
    ['fridge', 3.6, 0, 5.15, Math.PI / 2],
    ['wardrobe', 10.29, 0, 5.07, Math.PI],
  ],
};
// Things that lie on another one: left out without it.
const ON = { pillows: 'sofa' };

export function createHomeView({ renderer, state, assets, materials, person, sky }) {
  const camera = new THREE.PerspectiveCamera(config.home.camera.fov, 2, 0.08, 120);
  const eye = {};
  const ready = [];                      // the rooms that can be shown, read by the simulation
  const rooms = {};                      // id: { scene, dispose }, or a promise while it loads
  let distance = config.home.camera.distance;
  let turnedTo = null;
  let swinging = false;                  // the camera is on its way round him, to the wardrobe or back
  let again = 0;
  let outside = null;                    // where the person was before he came in

  function build(room, files) {
    const scene = new THREE.Scene();
    // Below the picture of the view, seen from the edge of the balcony, goes on the grey of its road.
    scene.background = new THREE.Color(0x67676b);
    scene.environment = sky.environment;
    scene.environmentIntensity = 0.5;
    const own = [];                      // geometries, materials and textures that go when the rooms go
    const keep = (thing) => { own.push(thing); return thing; };
    const add = (builder, material, cast = true) => {
      if (builder.empty) return;
      const mesh = new THREE.Mesh(keep(builder.build()), material);
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      scene.add(mesh);
    };
    const builders = () => new MeshBuilder();
    const plaster = builders();
    const frame = builders();
    const floor = builders();
    const balcony = builders();
    const cloth = builders();
    const glass = builders();
    const box = (b, x0, y0, z0, x1, y1, z1, tint, scale = 2) => b.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 0, scale, tint);
    const { width, depth, height, wall } = room;
    const half = wall / 2;

    // The floors and the ceiling. The box has no bottom, so the ceiling is one face that looks down.
    floor.floor(0, 0, width, depth, 0, 2, [1, 1, 1]);
    balcony.floor(0, -room.balcony, room.balconyWidth, 0, -0.01, 1.6, DECK);
    // It and the walls reach a little past each other, so that no sun comes through the corners.
    const over = 0.3;
    plaster.quad([-over, height, -over], [width + over, height, -over], [width + over, height, depth + over], [-over, height, depth + over], [0, -1, 0], [0, 0, width / 2, 0, width / 2, depth / 2, 0, depth / 2], CEILING);

    // The walls, cut where a door or a window is. The bedroom is blue.
    const holes = { sea: [], back: [] };
    for (const hole of Object.values(room.openings)) holes[hole.wall].push(hole);
    const piece = (x0, z0, x1, z1, y0, y1) => {
      const [ax, bx] = [Math.min(x0, x1) - half, Math.max(x0, x1) + half];
      const [az, bz] = [Math.min(z0, z1) - half, Math.max(z0, z1) + half];
      // A long wall that runs through both rooms has both colors.
      const parts = ax < 6.6 - wall && bx > 6.6 + wall ? [[ax, 6.6], [6.6, bx]] : [[ax, bx]];
      for (const [from, to] of parts) box(plaster, from, y0, az, to, y1, bz, (from + to) / 2 > 6.7 ? BLUE : WARM);
    };
    const top = height + 0.15;
    for (const [x0, z0, x1, z1] of room.walls) {
      const line = z0 === z1 ? (z0 === 0 ? holes.sea : z0 === depth ? holes.back : []) : [];
      let from = x0;
      for (const hole of line.filter((h) => h.from >= x0 - 0.01 && h.to <= x1 + 0.01).sort((a, b) => a.from - b.from)) {
        piece(from, z0, hole.from - half, z1, 0, top);
        const [ax, bx] = [hole.from + half, hole.to - half];
        if (hole.bottom) piece(ax, z0, bx, z1, 0, hole.bottom);
        piece(ax, z0, bx, z1, hole.top, top);
        from = hole.to + half;
      }
      piece(from, z0, x1, z1, 0, top);
    }
    // The sliding door's two holes in the wall end at the walls beside them: close above it.
    const { slide, window: pane, door, bath } = room.openings;
    box(plaster, slide.from, slide.top, -half, slide.to, top, half, WARM);
    // The house goes on above: seen from the balcony.
    box(plaster, -half, top, -half, width + half, 5, half, WARM);

    // Frames around the holes, leaves in the doors.
    const around = (from, to, bottom, top, z, out) => {
      const [a, b] = [z - half - out, z + half + out];
      box(frame, from - 0.05, bottom, a, from + 0.02, top, b, FRAME);
      box(frame, to - 0.02, bottom, a, to + 0.05, top, b, FRAME);
      box(frame, from - 0.05, top, a, to + 0.05, top + 0.07, b, FRAME);
      if (bottom > 0) box(frame, from - 0.08, bottom - 0.05, a - 0.05, to + 0.08, bottom, b + 0.05, FRAME);
    };
    around(slide.from, slide.to, 0, slide.top, 0, 0.01);
    around(pane.from, pane.to, pane.bottom, pane.top, 0, 0.01);
    for (const hole of [door, bath]) {
      around(hole.from, hole.to, 0, hole.top, depth, 0.01);
      box(frame, hole.from, 0, depth - 0.02, hole.to, hole.top, depth + 0.03, DOOR);
      for (const [low, top] of [[0.2, 0.86], [1.18, hole.top - 0.2]]) box(frame, hole.from + 0.16, low, depth - 0.035, hole.to - 0.22, top, depth - 0.02, PANEL);
      box(frame, hole.to - 0.17, 1.02, depth - 0.08, hole.to - 0.07, 1.06, depth - 0.02, METAL);
    }
    // The window is closed; the sliding door is open, its two panes pushed to one side.
    const mid = (pane.from + pane.to) / 2;
    box(frame, mid - 0.025, pane.bottom, -0.02, mid + 0.025, pane.top, 0.02, FRAME);
    glass.quad([pane.from, pane.bottom, 0], [pane.to, pane.bottom, 0], [pane.to, pane.top, 0], [pane.from, pane.top, 0], [0, 0, 1], [0, 0, 1, 0, 1, 1, 0, 1]);
    const leaf = (slide.to - slide.from) / 3;
    for (const [from, z] of [[slide.from, -0.035], [slide.from + 0.08, 0.035]]) {
      for (const x of [from, from + leaf - 0.05]) box(frame, x, 0, z - 0.02, x + 0.05, slide.top, z + 0.02, FRAME);
      for (const y of [0, slide.top - 0.05]) box(frame, from, y, z - 0.02, from + leaf, y + 0.05, z + 0.02, FRAME);
      glass.quad([from, 0, z], [from + leaf, 0, z], [from + leaf, slide.top, z], [from, slide.top, z], [0, 0, 1], [0, 0, 1, 0, 1, 1, 0, 1]);
    }

    // The railing of the balcony.
    for (const [x0, z0, x1, z1] of room.rails) {
      const [ax, bx, az, bz] = [Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1)];
      box(frame, ax - 0.03, 1.02, az - 0.03, bx + 0.03, 1.08, bz + 0.03, METAL);
      const count = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.16);
      for (let i = 0; i <= count; i++) {
        const [x, z] = [ax + ((bx - ax) * i) / count, az + ((bz - az) * i) / count];
        box(frame, x - 0.012, 0, z - 0.012, x + 0.012, 1.02, z + 0.012, METAL);
      }
    }
    // Dark strips along the foot of the walls.
    for (const [x0, z0, x1, z1] of room.walls) {
      const [ax, bx] = [Math.min(x0, x1) - half - 0.012, Math.max(x0, x1) + half + 0.012];
      const [az, bz] = [Math.min(z0, z1) - half - 0.012, Math.max(z0, z1) + half + 0.012];
      if (az < depth - 0.2 || z0 !== z1) box(frame, ax, 0, az, bx, 0.07, bz, DARK);
    }

    // Two rugs and two curtains. A curtain falls in folds.
    for (const [x0, z0, x1, z1] of [[1.05, 1.1, 2.9, 3.3], [7.7, 1.2, 9.6, 3.6]]) {
      cloth.floor(x0, z0, x1, z1, 0.008, 0.6, RUG_EDGE);
      cloth.floor(x0 + 0.14, z0 + 0.14, x1 - 0.14, z1 - 0.14, 0.012, 0.6, RUG);
    }
    for (const [from, to] of [[slide.to + 0.02, slide.to + 0.55], [pane.from - 0.5, pane.from - 0.02], [pane.to + 0.02, pane.to + 0.5]]) {
      const folds = 8;
      for (let i = 0; i < folds; i++) {
        const [a, b] = [from + ((to - from) * i) / folds, from + ((to - from) * (i + 1)) / folds];
        const [za, zb] = i % 2 ? [0.2, 0.1] : [0.1, 0.2];
        const n = [(za - zb) * 2, 0, 1];
        cloth.quad([a, 0.02, za], [b, 0.02, zb], [b, 2.5, zb], [a, 2.5, za], n, [i / 4, 0, (i + 1) / 4, 0, (i + 1) / 4, 4, i / 4, 4], CURTAIN, i % 2 ? [1, 0.82, 0.82, 1] : [0.82, 1, 1, 0.82]);
      }
    }
    box(frame, slide.from - 0.1, 2.51, 0.11, slide.to + 0.6, 2.54, 0.14, METAL);
    box(frame, pane.from - 0.55, 2.51, 0.11, pane.to + 0.55, 2.54, 0.14, METAL);

    for (const texture of [...Object.values(files.floor), ...Object.values(files.cloth), files.view]) keep(texture);
    const floorMaterial = keep(new THREE.MeshStandardMaterial({ map: files.floor.color, normalMap: files.floor.normal, roughnessMap: files.floor.data, aoMap: files.floor.data, vertexColors: true, metalness: 0 }));
    const clothMaterial = keep(new THREE.MeshStandardMaterial({ normalMap: files.cloth.normal, roughnessMap: files.cloth.data, vertexColors: true, metalness: 0, side: THREE.DoubleSide }));
    const glassMaterial = keep(new THREE.MeshStandardMaterial({ color: 0xbfd6e0, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide }));
    // Smooth paint: only the grain of the plaster of the city, without its stains.
    const paint = keep(new THREE.MeshStandardMaterial({ normalMap: materials.plaster.normalMap, vertexColors: true, roughness: 0.92, metalness: 0 }));
    paint.normalScale.set(0.3, 0.3);
    add(plaster, paint);
    add(frame, materials.frame);
    add(floor, floorMaterial, false);
    add(balcony, materials.wood, false);
    add(cloth, clothMaterial);
    add(glass, glassMaterial, false);

    // The sea, as the game saw it from this balcony. To both sides it goes on, mirrored so that the edges fit: three
    // of these pictures close the circle, whichever way he looks along the balcony.
    const wide = 2 * VIEW.far * Math.tan((VIEW.wide * Math.PI) / 360);
    const front = keep(new THREE.PlaneGeometry(wide, wide / 2));
    const mirrored = keep(front.clone());
    const uv = mirrored.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    const picture = keep(new THREE.MeshBasicMaterial({ map: files.view, toneMapped: false, fog: false }));
    for (const side of [0, 1, -1]) {
      const turn = (side * VIEW.wide * Math.PI) / 180;
      const view = new THREE.Mesh(side ? mirrored : front, picture);
      view.position.set(VIEW.eye[0] - Math.sin(turn) * VIEW.far, VIEW.eye[1], VIEW.eye[2] - Math.cos(turn) * VIEW.far);
      view.rotation.y = turn;
      scene.add(view);
    }

    const lamps = furnish(scene, room, files, keep);

    const sun = new THREE.DirectionalLight(new THREE.Color(1, 0.93, 0.82), 3.2);
    sun.position.set(2.5, 6.5, -5.5);
    sun.target.position.set(5.2, 0, 2.4);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(1024);
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 20 });
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 3;
    // Nothing in the rooms moves but he, who has his spot under his feet as outside: the shadows are drawn once.
    sun.shadow.autoUpdate = false;
    scene.add(sun, sun.target, new THREE.HemisphereLight(0xfff6ea, 0x8f8272, 0.9));
    for (const [x, z] of [[3.2, 2.6], [8.8, 2.8]]) {
      const lamp = new THREE.PointLight(0xffe2b8, 5, 9);
      lamp.position.set(x, 2.1, z);
      scene.add(lamp);
    }
    scene.updateMatrixWorld(true);
    scene.traverse((o) => { o.matrixAutoUpdate = false; });
    return {
      scene,
      sun,
      baked: false,
      lamps,
      dispose() {
        sun.shadow.map?.dispose();
        own.forEach((thing) => thing.dispose());
      },
    };
  }

  function furnish(scene, room, files, keep) {
    const things = new Map(files.model.children.map((node) => [node.name, node]));
    files.model.traverse((o) => {
      if (!o.isMesh) return;
      keep(o.geometry);
      keep(o.material);
      for (const value of Object.values(o.material)) if (value?.isTexture) keep(value);
      // The glass balls of the lamps are on.
      if (o.material.name.includes('ceiling_lamp')) { o.material.emissive.setRGB(1, 0.86, 0.62); o.material.emissiveIntensity = 0.35; o.material.emissiveMap = o.material.map; }
    });
    // In a holder: the model file keeps small whole numbers, with their own scale on the node.
    const place = (node, x, y, z, turn, scale = [1, 1, 1], borrowed = false) => {
      const holder = new THREE.Group();
      holder.position.set(x, y, z);
      holder.rotation.set(0, turn, 0);
      holder.scale.set(...scale);
      holder.add(node.clone(true));
      holder.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = o.receiveShadow = true;
        // The city draws its things many at once, some with leaves that move: here each has a plain copy.
        if (borrowed) o.material = keep(o.material.clone());
      });
      scene.add(holder);
      return holder;
    };
    const lamps = [];
    for (const [name, x, y, z, turn, size = 1] of PLACES[room.id]) {
      if (!things.has(name) || (ON[name] && !things.has(ON[name]))) continue;
      const thing = place(things.get(name), x, y, z, turn, [size, size, size]);
      if (name === 'lamp') lamps.push(thing);
    }
    // Things of the city that are loaded already: the dining table, the set on the balcony and the flowers.
    const { table, cafe, planter, shrub } = assets.models;
    place(table, 5.75, 0, 1.05, Math.PI / 2, [0.5, 0.79, 0.7], true);
    place(cafe, 1.25, 0, -0.85, Math.PI / 2, [1, 1, 1], true);
    place(planter, 5.97, 0, -1.3, 0, [1, 1, 1], true);
    place(shrub, 5.97, 0.34, -1.3, 0, [1.3, 1.6, 1.6], true);
    return lamps;
  }

  async function load(room) {
    rooms[room.id] = { loading: true };
    try {
      const files = await assets.loadHome();
      const built = build(room, files);
      // Now, not at the first picture inside: then he does not see it stop.
      await renderer.compileAsync(built.scene, camera);
      rooms[room.id] = built;
      ready.push(room.id);
    } catch {
      rooms[room.id] = null;                 // asked again in a moment
      again = state.time + 5;
    }
  }

  // Loads the rooms of a home that he comes near, and frees them when he has gone far. Not before he has played for a
  // moment, unless he is on foot: a game that starts at his home loads no more than any other before he drives.
  function look(x, z) {
    const { load: near, far, after } = config.home;
    const wanted = state.time >= after || !state.players[0].driving;
    for (let i = 0; i < HOMES.length; i++) {
      const { door, rooms: id } = HOMES[i];
      const d = Math.hypot(x - door.x, z - door.z);
      if (d < near && wanted && !rooms[id] && state.time >= again) load(ROOMS[id]);
      else if (d > far && rooms[id]?.scene && !atHome(state)) {
        rooms[id].dispose();
        rooms[id] = null;
        ready.splice(ready.indexOf(id), 1);
      }
    }
  }

  // The person moves into the rooms, or back into the city.
  function move(scene) {
    if (scene) {
      outside ??= person.object.parent;
      if (person.object.parent !== scene) scene.add(person.object);
    } else if (outside) {
      outside.add(person.object);
      outside = null;
      turnedTo = null;
    }
  }

  return {
    ready, camera, look,
    // For tools/measure.js.
    sceneOf: (id) => rooms[id]?.scene,
    leave: () => move(null),
    // Draws the rooms he is in. False when he is in the city.
    draw(renderer, current, alpha, dt) {
      if (!atHome(current)) { move(null); return false; }
      const home = homeOf(current.home.at);
      const built = rooms[home.rooms];
      if (!built?.scene) return false;
      const room = ROOMS[home.rooms];
      const w = current.home.walker;
      const p = w.prev;
      const x = p.x + (w.x - p.x) * alpha;
      const y = p.y + (w.y - p.y) * alpha;
      const z = p.z + (w.z - p.z) * alpha;
      move(built.scene);
      if (!built.baked) {
        // The first picture, without him, only to make the shadows. It is drawn over at once.
        built.baked = true;
        built.sun.shadow.needsUpdate = true;
        person.object.visible = false;
        renderer.render(built.scene, camera);
      }
      person.object.matrixAutoUpdate = true;
      person.update(w, alpha, dt);
      // At the wardrobe the camera is in front of him, to see what he has on.
      const wanted = current.home.choosing ? w.heading + Math.PI : p.view + (w.view - p.view) * alpha;
      const first = turnedTo === null;
      if (first) turnedTo = wanted;
      const off = Math.atan2(Math.sin(wanted - turnedTo), Math.cos(wanted - turnedTo));
      if (current.home.choosing) swinging = true;
      else if (Math.abs(off) < 0.05) swinging = false;
      turnedTo += off * (swinging ? Math.min(1, dt * 6) : 1);
      const free = freeBehind(room, x, z, turnedTo);
      distance = first || free < distance ? free : distance + (free - distance) * Math.min(1, dt * config.home.camera.ease);
      placeRoomCamera(x, y, z, turnedTo, distance, eye);
      camera.position.set(eye.x, eye.y, eye.z);
      camera.lookAt(eye.tx, eye.ty, eye.tz);
      person.object.visible = Math.hypot(distance, eye.y - y - HEAD) > 0.75;
      // A lamp that hangs between the camera and him is left out.
      const { lamps } = built;
      const [ax, az] = [x - eye.x, z - eye.z];
      const length = ax * ax + az * az || 1;
      for (let i = 0; i < lamps.length; i++) {
        const { position } = lamps[i];
        const t = Math.max(0, Math.min(1, ((position.x - eye.x) * ax + (position.z - eye.z) * az) / length));
        // So is one that is so near the camera that it would fill the picture.
        lamps[i].visible = Math.hypot(eye.x + ax * t - position.x, eye.z + az * t - position.z) > 0.55
          && Math.hypot(position.x - eye.x, position.z - eye.z) > 1.8;
      }
      const aspect = renderer.domElement.width / renderer.domElement.height;
      if (camera.aspect !== aspect) { camera.aspect = aspect; camera.updateProjectionMatrix(); }
      renderer.info.reset();
      renderer.render(built.scene, camera);
      return true;
    },
  };
}
