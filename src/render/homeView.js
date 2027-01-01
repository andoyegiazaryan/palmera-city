// The rooms of a home: their own picture, with their own light and camera. The walls come from data/rooms.js. The
// files are fetched when he comes near the door, and freed when he is far again.
import * as THREE from 'three';
import { config } from '../config.js';
import { PAINTS } from '../data/cars.js';
import { HOMES, homeOf } from '../data/homes.js';
import { ROOMS } from '../data/rooms.js';
import { GOLDEN } from '../data/secrets.js';
import { atHome } from '../sim/home.js';
import { MeshBuilder } from './mesh.js';
import { freeBehind, HEAD, placeRoomCamera } from './roomCamera.js';
import { createTrophies } from './trophies.js';

// The paint of the walls.
const WARM = [0.8, 0.73, 0.6];
const BLUE = [0.5, 0.64, 0.74];
const SAGE = [0.55, 0.66, 0.52];
const CHALK = [0.86, 0.85, 0.82];
const SLATE = [0.34, 0.42, 0.52];
const CEILING = [0.88, 0.86, 0.82];
const DOOR = [0.82, 0.8, 0.75];
const PANEL = [0.7, 0.68, 0.63];
const DECK = [1.5, 1.2, 0.9];             // the warm boards of the balcony
const FRAME = [0.93, 0.92, 0.89];
const DARK = [0.16, 0.13, 0.11];
const METAL = [0.35, 0.36, 0.38];
const FINE = [0.12, 0.12, 0.13];          // the thin frames of the tower's glass
const RUG = [0.5, 0.16, 0.12];
const RUG_EDGE = [0.86, 0.74, 0.5];
const GREY_RUG = [0.2, 0.22, 0.26];
const GREY_EDGE = [0.62, 0.62, 0.6];
const CURTAIN = [0.9, 0.82, 0.62];
// The pictures seen from the windows stand this far out, see tools/make-home-view.js.
const FAR = 40;

// How each home looks. paint and bedroom: the walls left and right of split. rugs: [x0, z0, x1, z1, middle, edge].
// views: [picture, turn in degrees, how wide in degrees, mirrored], seen from eye. A picture of 120 degrees and its
// two mirrored copies close the circle.
const round = (name) => [[name, 0, 120], [name, 120, 120, true], [name, -120, 120, true]];
const LOOKS = {
  flat: {
    paint: WARM, bedroom: BLUE, split: 6.6, curtains: true,
    rugs: [[1.05, 1.1, 2.9, 3.3, RUG, RUG_EDGE], [7.7, 1.2, 9.6, 3.6, RUG, RUG_EDGE]],
    lights: [[3.2, 2.6], [8.8, 2.8]],
    eye: [4.6, 1.7, 0], views: round('home-view-1'),
  },
  villa: {
    paint: WARM, bedroom: SAGE, split: 7.8, curtains: true, own: 'home-villa-1',
    rugs: [[1.3, 1.1, 3.8, 4.4, RUG, RUG_EDGE], [8.9, 1.2, 10.8, 4.2, GREY_RUG, GREY_EDGE]],
    lights: [[2.6, 3], [5.6, 4.4], [9.9, 3.2]],
    eye: [4.6, 1.7, 0], views: round('home-view-villa-1'),
  },
  tower: {
    paint: CHALK, bedroom: SLATE, split: 9.2, curtains: false, own: 'home-tower-1', stone: 'marble',
    rugs: [[1.4, 1.3, 4.3, 4.7, GREY_RUG, GREY_EDGE], [10.1, 1.3, 12.2, 4.4, GREY_RUG, GREY_EDGE]],
    lights: [[2.8, 3], [6.6, 4], [11, 3.4]],
    // Room -z looks west, -x south and +x north of the tower.
    eye: [4.5, 1.7, 2], views: [['home-view-tower-west-1', 0, 90], ['home-view-tower-south-1', 90, 90], ['home-view-tower-north-1', -90, 90]],
  },
};

// What stands where: [name in assets/models/home-2.glb or in the home's own file, x, y, z, turn, size]. A thing that the file does not have is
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
  villa: [
    ['plant', 0.42, 0, 0.42, 0],
    ['bigSofa', 0.62, 0, 2.66, Math.PI / 2],
    ['armchair', 2.85, 0, 4.1, -2.67],
    ['coffeeTable', 2.05, 0, 2.5, 0],
    ['shell', 2.02, 0.39, 2.75, 0.8],
    ['diningTable', 5.52, 0, 2.7, 0],
    ['diningChair', 5.02, 0, 1.85, 0],
    ['diningChair', 6.02, 0, 1.85, 0],
    ['diningChair', 5.02, 0, 3.55, Math.PI],
    ['diningChair', 6.02, 0, 3.55, Math.PI],
    ['vase', 5.52, 0.79, 2.7, 0],
    ['basket', 5.0, 0.79, 2.7, 0.3],
    ['apple', 4.96, 0.82, 2.68, 0],
    ['apple', 5.06, 0.82, 2.74, 2],
    ['gardenSet', 1.6, 0, -1.07, Math.PI / 2],
    ['lamp', 2.4, 3.14, 2.6, 0, 0.7],
    ['lamp', 5.55, 3.14, 2.7, 0, 0.7],
    ['lamp', 9.9, 3.14, 2.9, 0, 0.7],
    ['bedside', 11.68, 0, 1.37, 0],
    ['frame', 11.7, 0.45, 1.37, Math.PI],
    ['bed', 10.9, 0, 2.6, -Math.PI / 2],
    ['kitchen', 1.7, 0, 6.66, Math.PI],
    ['fridge', 3.6, 0, 6.55, Math.PI / 2],
    ['wardrobe', 11.48, 0, 6.47, Math.PI],
  ],
  tower: [
    ['plant', 8.6, 0, 0.45, 0],
    ['lounge', 1.68, 0, 1.75, 0.75],
    ['clubChair', 3.78, 0, 1.45, -0.56],
    ['lowTable', 2.8, 0, 3, 0],
    ['shell', 2.62, 0.37, 2.8, 0.8],
    ['sofa', 2.7, 0, 4.4, Math.PI],
    ['pillows', 3.15, 0.42, 4.36, Math.PI, 0.75],
    ['chair', 5.62, 0, 2.97, Math.PI / 2],
    ['chair', 7.58, 0, 2.97, -Math.PI / 2],
    ['vase', 6.6, 0.76, 3, 0],
    ['cabinet', 6.75, 0, 7.17, Math.PI, 0.9],
    ['vase', 6.1, 0.61, 7.17, 1],
    ['lamp', 2.8, 3.04, 3, 0, 0.8],
    ['lamp', 6.6, 3.04, 3, 0, 0.8],
    ['lamp', 11, 3.04, 3.2, 0, 0.7],
    ['bedside', 12.68, 0, 1.57, 0],
    ['frame', 12.7, 0.45, 1.57, Math.PI],
    ['bed', 11.9, 0, 2.8, -Math.PI / 2],
    ['kitchen', 2.7, 0, 7.16, Math.PI],
    ['fridge', 4.64, 0, 7.05, Math.PI / 2],
    ['wardrobe', 12.48, 0, 6.97, Math.PI],
  ],
};
// Things that lie on another one: left out without it.
const ON = { pillows: 'sofa' };
// Things of the city: [model, x, y, z, turn, size].
const CITY = {
  flat: ({ table, cafe, planter, shrub }) => [
    [table, 5.75, 0, 1.05, Math.PI / 2, [0.5, 0.79, 0.7]],
    [cafe, 1.25, 0, -0.85, Math.PI / 2, [1, 1, 1]],
    [planter, 5.97, 0, -1.3, 0, [1, 1, 1]],
    [shrub, 5.97, 0.34, -1.3, 0, [1.3, 1.6, 1.6]],
  ],
  villa: ({ planter, shrub }) => [
    [planter, 7.3, 0, -1.6, 0, [1, 1, 1]],
    [shrub, 7.3, 0.34, -1.6, 0, [1.3, 1.6, 1.6]],
    [planter, 0.4, 0, -1.6, Math.PI / 2, [1, 1, 1]],
    [shrub, 0.4, 0.34, -1.6, 0, [1.3, 1.6, 1.6]],
  ],
  tower: ({ table }) => [[table, 6.6, 0, 3, 0, [0.5, 0.79, 0.9]]],
};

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
    const fine = builders();
    const look = LOOKS[room.id];
    const box = (b, x0, y0, z0, x1, y1, z1, tint, scale = 2) => b.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 0, scale, tint);
    const { width, depth, height, wall } = room;
    const half = wall / 2;

    // The floors and the ceiling. The box has no bottom, so the ceiling is one face that looks down.
    floor.floor(0, 0, width, depth, 0, 2, [1, 1, 1]);
    if (room.balcony) balcony.floor(0, -room.balcony, room.balconyWidth, 0, -0.01, 1.6, DECK);
    // It and the walls reach a little past each other, so that no sun comes through the corners.
    const over = 0.3;
    plaster.quad([-over, height, -over], [width + over, height, -over], [width + over, height, depth + over], [-over, height, depth + over], [0, -1, 0], [0, 0, width / 2, 0, width / 2, depth / 2, 0, depth / 2], CEILING);

    // The walls, cut where a door or a window is. The bedroom has a color of its own.
    const holes = { sea: [], back: [], side: [] };
    for (const hole of Object.values(room.openings)) holes[hole.wall].push(hole);
    const piece = (x0, z0, x1, z1, y0, y1) => {
      const [ax, bx] = [Math.min(x0, x1) - half, Math.max(x0, x1) + half];
      const [az, bz] = [Math.min(z0, z1) - half, Math.max(z0, z1) + half];
      // A long wall that runs through both rooms has both colors.
      const { split } = look;
      const parts = ax < split - wall && bx > split + wall ? [[ax, split], [split, bx]] : [[ax, bx]];
      for (const [from, to] of parts) box(plaster, from, y0, az, to, y1, bz, (from + to) / 2 > split + 0.1 ? look.bedroom : look.paint);
    };
    const top = height + 0.15;
    for (const [x0, z0, x1, z1] of room.walls) {
      const across = z0 === z1;              // it runs along x
      const line = across ? (z0 === 0 ? holes.sea : z0 === depth ? holes.back : []) : x0 === 0 ? holes.side : [];
      const [start, end] = across ? [x0, x1] : [z0, z1];
      const part = (a, b, y0, y1) => (across ? piece(a, z0, b, z1, y0, y1) : piece(x0, a, x1, b, y0, y1));
      let from = start;
      for (const hole of line.filter((h) => h.from >= start - 0.01 && h.to <= end + 0.01).sort((a, b) => a.from - b.from)) {
        part(from, hole.from - half, 0, top);
        const [a, b] = [hole.from + half, hole.to - half];
        if (hole.bottom) part(a, b, 0, hole.bottom);
        part(a, b, hole.top, top);
        from = hole.to + half;
      }
      part(from, end, 0, top);
    }
    const { slide, window: pane, door, bath } = room.openings;
    // The sliding door's two holes in the wall end at the walls beside them: close above it.
    if (slide) box(plaster, slide.from, slide.top, -half, slide.to, top, half, look.paint);
    // The house goes on above: seen from the balcony.
    if (room.balcony) box(plaster, -half, top, -half, width + half, 5, half, look.paint);

    // Frames around the holes, leaves in the doors.
    const around = (from, to, bottom, top, z, out) => {
      const [a, b] = [z - half - out, z + half + out];
      box(frame, from - 0.05, bottom, a, from + 0.02, top, b, FRAME);
      box(frame, to - 0.02, bottom, a, to + 0.05, top, b, FRAME);
      box(frame, from - 0.05, top, a, to + 0.05, top + 0.07, b, FRAME);
      if (bottom > 0) box(frame, from - 0.08, bottom - 0.05, a - 0.05, to + 0.08, bottom, b + 0.05, FRAME);
    };
    if (slide) around(slide.from, slide.to, 0, slide.top, 0, 0.01);
    if (pane) around(pane.from, pane.to, pane.bottom, pane.top, 0, 0.01);
    for (const hole of [door, bath]) {
      around(hole.from, hole.to, 0, hole.top, depth, 0.01);
      box(frame, hole.from, 0, depth - 0.02, hole.to, hole.top, depth + 0.03, DOOR);
      for (const [low, top] of [[0.2, 0.86], [1.18, hole.top - 0.2]]) box(frame, hole.from + 0.16, low, depth - 0.035, hole.to - 0.22, top, depth - 0.02, PANEL);
      box(frame, hole.to - 0.17, 1.02, depth - 0.08, hole.to - 0.07, 1.06, depth - 0.02, METAL);
    }
    // The window is closed.
    if (pane) {
      const mid = (pane.from + pane.to) / 2;
      box(frame, mid - 0.025, pane.bottom, -0.02, mid + 0.025, pane.top, 0.02, FRAME);
      glass.quad([pane.from, pane.bottom, 0], [pane.to, pane.bottom, 0], [pane.to, pane.top, 0], [pane.from, pane.top, 0], [0, 0, 1], [0, 0, 1, 0, 1, 1, 0, 1]);
    }
    // The sliding door is open, its two panes pushed to one side.
    if (slide) {
      const leaf = (slide.to - slide.from) / 3;
      for (const [from, z] of [[slide.from, -0.035], [slide.from + 0.08, 0.035]]) {
        for (const x of [from, from + leaf - 0.05]) box(frame, x, 0, z - 0.02, x + 0.05, slide.top, z + 0.02, FRAME);
        for (const y of [0, slide.top - 0.05]) box(frame, from, y, z - 0.02, from + leaf, y + 0.05, z + 0.02, FRAME);
        glass.quad([from, 0, z], [from + leaf, 0, z], [from + leaf, slide.top, z], [from, slide.top, z], [0, 0, 1], [0, 0, 1, 0, 1, 1, 0, 1]);
      }
    }
    // Glass from the floor to the ceiling, with thin dark frames.
    for (const hole of Object.values(room.openings)) {
      if (hole.kind !== 'glass') continue;
      const side = hole.wall === 'side';
      const count = Math.max(1, Math.round((hole.to - hole.from) / 1.8));
      const at = (a, y) => (side ? [0, y, a] : [a, y, 0]);
      glass.quad(at(side ? hole.to : hole.from, 0), at(side ? hole.from : hole.to, 0), at(side ? hole.from : hole.to, hole.top), at(side ? hole.to : hole.from, hole.top), side ? [1, 0, 0] : [0, 0, 1], [0, 0, 1, 0, 1, 1, 0, 1]);
      const post = (a, y0, y1, w) => (side ? box(fine, -0.03, y0, a - w, 0.03, y1, a + w, FINE) : box(fine, a - w, y0, -0.03, a + w, y1, 0.03, FINE));
      for (let i = 0; i <= count; i++) post(hole.from + ((hole.to - hole.from) * i) / count, 0, hole.top, 0.025);
      for (const y of [0, hole.top - 0.05]) post((hole.from + hole.to) / 2, y, y + 0.05, (hole.to - hole.from) / 2);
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
      const glassWall = Object.values(room.openings).some((o) => o.kind === 'glass' && (o.wall === 'side' ? x0 === 0 && x1 === 0 : z0 === 0 && z1 === 0));
      if (!glassWall && (az < depth - 0.2 || z0 !== z1)) box(frame, ax, 0, az, bx, 0.07, bz, DARK);
    }

    // Rugs, and curtains that fall in folds.
    for (const [x0, z0, x1, z1, middle, edge] of look.rugs) {
      cloth.floor(x0, z0, x1, z1, 0.008, 0.6, edge);
      cloth.floor(x0 + 0.14, z0 + 0.14, x1 - 0.14, z1 - 0.14, 0.012, 0.6, middle);
    }
    if (look.curtains) {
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
    }

    for (const texture of [...Object.values(files.floor), ...Object.values(files.cloth), ...Object.values(files.stone ?? {}), ...files.views.values()]) keep(texture);
    const surface = (maps) => keep(new THREE.MeshStandardMaterial({ map: maps.color, normalMap: maps.normal, roughnessMap: maps.data, aoMap: maps.data, vertexColors: true, metalness: 0 }));
    const wood = surface(files.floor);
    // Polished stone shines more than wood.
    const floorMaterial = files.stone ? surface(files.stone) : wood;
    if (files.stone) floorMaterial.roughness = 0.75;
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
    add(fine, materials.frame);

    // What the game saw from there, on flat pictures far outside. A mirrored one fits on to its neighbor.
    for (const [name, degrees, wide, mirrored] of look.views) {
      const across = 2 * FAR * Math.tan((wide * Math.PI) / 360);
      const flat = keep(new THREE.PlaneGeometry(across, across / 2));
      if (mirrored) {
        const uv = flat.getAttribute('uv');
        for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
      }
      const picture = keep(new THREE.MeshBasicMaterial({ map: files.views.get(name), toneMapped: false, fog: false }));
      const view = new THREE.Mesh(flat, picture);
      const turn = (degrees * Math.PI) / 180;
      view.position.set(look.eye[0] - Math.sin(turn) * FAR, look.eye[1], look.eye[2] - Math.cos(turn) * FAR);
      view.rotation.y = turn;
      scene.add(view);
    }

    const lamps = furnish(scene, room, files, keep);

    const sun = new THREE.DirectionalLight(new THREE.Color(1, 0.93, 0.82), 3.2);
    sun.position.set(width / 2 - 2.9, 6.5, -5.5);
    sun.target.position.set(width / 2 - 0.2, 0, depth / 2 - 0.4);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(1024);
    const reach = Math.max(8, width * 0.7);
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 24 });
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 3;
    // Nothing in the rooms moves but he, who has his spot under his feet as outside: the shadows are drawn once.
    sun.shadow.autoUpdate = false;
    scene.add(sun, sun.target, new THREE.HemisphereLight(0xfff6ea, 0x8f8272, 0.9));
    for (const [x, z] of look.lights) {
      const lamp = new THREE.PointLight(0xffe2b8, 5, 9);
      lamp.position.set(x, 2.1, z);
      scene.add(lamp);
    }
    const trophies = createTrophies(room.shelf, { assets, materials, wood, pizza: files.model.getObjectByName('pizza'), gold: PAINTS[GOLDEN.paint], keep });
    scene.add(trophies.group);
    scene.updateMatrixWorld(true);
    scene.traverse((o) => { o.matrixAutoUpdate = false; });
    return {
      scene,
      sun,
      baked: false,
      lamps,
      trophies,
      dispose() {
        sun.shadow.map?.dispose();
        own.forEach((thing) => thing.dispose());
      },
    };
  }

  // The same thing at several places, drawn at once.
  function together(scene, keep, node, at) {
    const one = node.clone(true);
    one.updateMatrixWorld(true);
    const holder = new THREE.Object3D();
    one.traverse((o) => {
      if (!o.isMesh) return;
      const copies = keep(new THREE.InstancedMesh(o.geometry, o.material, at.length));
      copies.castShadow = copies.receiveShadow = true;
      at.forEach(([x, y, z, turn, size], i) => {
        holder.position.set(x, y, z);
        holder.rotation.set(0, turn, 0);
        holder.scale.setScalar(size);
        holder.updateMatrix();
        copies.setMatrixAt(i, holder.matrix.clone().multiply(o.matrixWorld));
      });
      scene.add(copies);
    });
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
    const several = new Map();             // name: where else it stands, for things that are there more than once
    for (const [name, x, y, z, turn, size = 1] of PLACES[room.id]) {
      if (!things.has(name) || (ON[name] && !things.has(ON[name]))) continue;
      // A lamp can be left out alone, see draw.
      if (name === 'lamp') lamps.push(place(things.get(name), x, y, z, turn, [size, size, size]));
      else several.set(name, [...(several.get(name) ?? []), [x, y, z, turn, size]]);
    }
    for (const [name, at] of several) {
      if (at.length === 1) place(things.get(name), ...at[0].slice(0, 4), [at[0][4], at[0][4], at[0][4]]);
      else together(scene, keep, things.get(name), at);
    }
    // Things of the city that are loaded already: tables, garden chairs and flowers.
    const { table, cafe, planter, shrub } = assets.models;
    for (const [thing, x, y, z, turn, scale] of CITY[room.id]({ table, cafe, planter, shrub })) place(thing, x, y, z, turn, scale, true);
    return lamps;
  }

  function free(id) {
    rooms[id].dispose();
    rooms[id] = null;
    ready.splice(ready.indexOf(id), 1);
  }

  async function load(room) {
    rooms[room.id] = { loading: true };
    try {
      const { views, own, stone } = LOOKS[room.id];
      const files = await assets.loadHome({ views: [...new Set(views.map(([name]) => name))], own, stone });
      const built = build(room, files);
      // Now, not at the first picture inside: then he does not see it stop.
      await renderer.compileAsync(built.scene, camera);
      // Only one home's rooms at a time.
      for (const id of [...ready]) free(id);
      rooms[room.id] = built;
      ready.push(room.id);
    } catch {
      rooms[room.id] = null;                 // asked again in a moment
      again = state.time + 5;
    }
  }

  // Loads the rooms of a home that he comes near, and frees them when he has gone far. Only on foot, or nearly
  // standing after he has played for a moment: a drive past loads nothing, and a game that starts at his home loads
  // no more than any other before he drives.
  function look(x, z) {
    const { load: near, far, after, slow } = config.home;
    const player = state.players[0];
    const car = state.cars[player.car];
    const wanted = !player.driving || (state.time >= after && Math.hypot(car.vx, car.vz) < slow);
    for (let i = 0; i < HOMES.length; i++) {
      const { door, rooms: id } = HOMES[i];
      const d = Math.hypot(x - door.x, z - door.z);
      if (d < near && wanted && !rooms[id] && state.time >= again) load(ROOMS[id]);
      else if (d > far && rooms[id]?.scene && !atHome(state)) free(id);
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
      built.trophies.show(current);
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
