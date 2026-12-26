// The pieces of the city that are on screen. Each one can be loaded and removed while driving.
// Loading is cut into small steps, so it can be spread over many pictures.
import * as THREE from 'three';
import { readFacade, writeBuildings } from './buildings.js';
import { splitStreets, writeGround } from './ground.js';
import { MeshBuilder } from './mesh.js';
import { createProps, writeHedges } from './props.js';
import { createSmashView } from './smashView.js';

const ORDER = { decal: 1, paint: 2 };
const CASTS = ['plaster', 'concrete', 'grass', 'wood'];      // the rest is flat, thin, or has a caster next to it

// Distance on the ground to the outline of something: 0 inside.
const distanceTo = ({ min, max }, eye) => Math.hypot(Math.max(min.x - eye.x, 0, eye.x - max.x), Math.max(min.z - eye.z, 0, eye.z - max.z));

export function createBlocks(city, state, assets, materials, light) {
  const group = new THREE.Group();
  const pieces = new Map(city.pieces.map((p) => [p.id, p]));
  const streets = splitStreets(city);
  const facade = readFacade(assets.models.facade);
  const props = createProps(assets);
  const smash = createSmashView(state, assets.models, materials);
  group.add(props.group, smash.group);
  group.matrixAutoUpdate = false;

  const live = new Map();                      // id: finished block, or one that is being built
  const queue = [];

  // Builds one block. Nothing is shown before all of it is ready.
  function* build(piece, block) {
    const out = {};
    for (const name of ['asphalt', 'sidewalk', 'concrete', 'grass', 'paint', 'plaster', 'glass', 'tiles', 'pool', 'wood', 'coat']) out[name] = new MeshBuilder();
    out.decal = new MeshBuilder({ alpha: true });
    out.frames = [0, 1, 2, 3].map(() => new MeshBuilder());
    const bricks = { walls: new Map(), windows: [] };
    const aircons = [];
    const add = (geometry, material, { cast = false, order = 0 } = {}) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = cast;
      if (cast) {
        block.casters.push(mesh);
        block.box.union(geometry.boundingBox);
      }
      mesh.receiveShadow = true;
      mesh.renderOrder = order;
      mesh.matrixAutoUpdate = false;
      block.group.add(mesh);
      return mesh;
    };

    yield* writeGround(piece, streets.get(piece.id), out);
    yield* writeBuildings(piece, facade, out, bricks, aircons);
    yield* writeHedges(piece, out.grass, out.coat);
    for (const [name, builder] of Object.entries(out)) {
      if (name === 'frames' || !builder.i.length) continue;
      const material = name === 'coat' ? props.hedge : materials[name];
      // Tiled roofs have a flat underside that already casts the same shadow.
      add(builder.build(), material, { cast: CASTS.includes(name), order: ORDER[name] });
      yield;
    }
    for (const builder of out.frames) {
      if (!builder.i.length) continue;
      const geometry = builder.build();
      block.frames.push({ mesh: add(geometry, materials.frame), box: geometry.boundingBox });
      yield;
    }
    for (const [material, builder] of bricks.walls) {
      add(yield* builder.build(), material, { cast: !material.name.endsWith('_trim_01') });
      yield;
    }
    for (const { sides, far, material } of bricks.windows) {
      const geometry = yield* far.build();
      const windows = { box: geometry.boundingBox, far: add(geometry, material), sides: [] };
      for (const { near, ...side } of sides) windows.sides.push({ ...side, mesh: add(yield* near.build(), material) });
      block.windows.push(windows);
      yield;
    }
    props.add(piece, aircons);
    smash.add(piece.id);
    group.add(block.group);
    block.ready = true;
  }

  return {
    group,
    count: () => live.size,
    ready: (id) => live.get(id)?.ready ?? false,

    load(id) {
      if (live.has(id)) return;
      const block = { group: new THREE.Group(), frames: [], windows: [], casters: [], box: new THREE.Box3(), ready: false, steps: null };
      block.group.matrixAutoUpdate = false;
      block.steps = build(pieces.get(id), block);
      live.set(id, block);
      queue.push(block);
    },

    // Also works for a block that is not finished yet.
    remove(id) {
      const block = live.get(id);
      if (!block) return;
      live.delete(id);
      if (queue.includes(block)) queue.splice(queue.indexOf(block), 1);
      props.remove(id);
      smash.remove(id);
      group.remove(block.group);
      for (const mesh of block.group.children) mesh.geometry.dispose();
    },

    // Builds waiting blocks for this many milliseconds. Returns true when a block was finished.
    work(time) {
      if (!queue.length) return false;
      const end = performance.now() + time;
      let finished = false;
      while (queue.length && performance.now() < end) {
        if (!queue[0].steps.next().done) continue;
        queue.shift().steps = null;
        finished = true;
      }
      return finished;
    },

    update(seconds, eye, look, detail, all) {
      for (const { frames, windows, casters, box } of live.values()) {
        const cast = light.reaches(box);
        for (let i = 0; i < casters.length; i++) casters[i].castShadow = cast;
        // Window frames and railings are too thin to see from far away.
        for (let i = 0; i < frames.length; i++) {
          const f = frames[i];
          f.mesh.visible = distanceTo(f.box, eye) < detail;
        }
        for (let i = 0; i < windows.length; i++) {
          const w = windows[i];
          const near = distanceTo(w.box, eye) < detail;
          w.far.visible = !near;
          for (let k = 0; k < w.sides.length; k++) {
            const s = w.sides[k];
            s.mesh.visible = near && (eye.x - s.x) * s.nx + (eye.z - s.z) * s.nz > 0;
          }
        }
      }
      props.update(seconds, eye, look, detail, all);
      smash.update(eye, look);
    },
  };
}
