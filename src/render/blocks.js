// The city in pieces, loaded and removed while driving. Every piece has two stages:
//   base   ground, lane lines, simple houses, street lamps and things to smash
//   close  the detailed houses, only near the player
// Farther away the simple city of render/distant.js is all there is. Building is cut into small
// steps and spread over many pictures, and so is sending the results to the graphics chip.
import * as THREE from 'three';
import { config } from '../config.js';
import { readFacade, writeBuildings } from './buildings.js';
import { buildFar, buildMiddle } from './distant.js';
import { splitStreets, writeGround, writeGroundDetails } from './ground.js';
import { MeshBuilder } from './mesh.js';
import { createProps, writeHedgeCores, writeHedges } from './props.js';
import { createSmashView } from './smashView.js';

const ORDER = { decal: 1, paint: 2 };
const CASTS = ['plaster', 'bricks', 'concrete', 'wood'];               // the rest is flat, thin, or has a caster next to it
const STAGES = ['base', 'close'];

// Distance on the ground to the outline of something: 0 inside.
const toBox = ({ min, max }, p) => Math.hypot(Math.max(min.x - p.x, 0, p.x - max.x), Math.max(min.z - p.z, 0, p.z - max.z));
const toBounds = (b, p) => Math.hypot(Math.max(b.x0 - p.x, 0, p.x - b.x1), Math.max(b.z0 - p.z, 0, p.z - b.z1));

export function createBlocks(city, state, assets, materials, light) {
  const group = new THREE.Group();
  const streets = splitStreets(city);
  const facade = readFacade(assets.models.facade);
  const props = createProps(assets, city);
  const smash = createSmashView(state, assets.models, materials);
  const far = buildFar(city);
  group.add(...far.meshes, props.group, smash.group);
  for (const o of [group, ...far.meshes, props.group, smash.group]) o.matrixAutoUpdate = false;

  const entries = city.pieces.map((piece) => ({ piece, base: null, close: null, shown: false }));
  const byId = new Map(entries.map((e) => [e.piece.id, e]));
  let job = null;                              // the stage that is being built
  let paused = null;                           // detailed houses that wait, because the ground of a block is needed first
  const later = [];                            // close stages that were finished in a hurry
  const warm = [];

  // Of each kind only one stage is built at a time, so all blocks share the same builders.
  const makeBuilders = (names) => Object.fromEntries(names.map((name) => [name, new MeshBuilder({ alpha: name === 'decal' })]));
  const baseBuilders = makeBuilders(['asphalt', 'sidewalk', 'grass', 'pavers', 'paint']);
  const closeBuilders = makeBuilders(['concrete', 'plaster', 'bricks', 'glass', 'tiles', 'pool', 'wood', 'decal', 'coat', 'glow']);
  closeBuilders.frames = [0, 1, 2, 3].map(() => new MeshBuilder());
  const emptied = (out) => {
    for (const builder of Object.values(out).flat()) builder.reset();
    return out;
  };

  function put(stage, geometry, material, { cast = false, order = 0 } = {}) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = order;
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    if (cast) {
      stage.casters.push(mesh);
      stage.box.union(geometry.boundingBox);
    }
    stage.group.add(mesh);
    return mesh;
  }

  function* finishBuilders(stage, out) {
    for (const [name, builder] of Object.entries(out)) {
      if (name === 'frames' || builder.empty) continue;
      // Tiled roofs have a flat underside that already casts the same shadow.
      put(stage, yield* builder.steps(), name === 'coat' ? props.hedge : materials[name], { cast: CASTS.includes(name), order: ORDER[name] });
      yield;
    }
  }

  const build = {
    * base(piece, stage) {
      const out = emptied(baseBuilders);
      yield* writeGround(piece, streets.get(piece.id), out);
      writeHedgeCores(piece, out.grass);
      yield* finishBuilders(stage, out);
      const middle = buildMiddle(piece, city.height);
      if (middle) stage.middle = put(stage, middle, far.material);
    },

    * close(piece, stage) {
      const out = emptied(closeBuilders);
      const bricks = { walls: new Map(), windows: [] };
      yield* writeGroundDetails(piece, streets.get(piece.id), out);
      yield* writeBuildings(piece, facade, out, bricks, stage.aircons, city.height, city.paintDoor && { ...city.paintDoor, ...config.garage.room });
      yield* writeHedges(piece, out.coat);
      yield* finishBuilders(stage, out);
      for (const builder of out.frames) {
        if (builder.empty) continue;
        const geometry = yield* builder.steps();
        stage.frames.push({ mesh: put(stage, geometry, materials.frame), box: geometry.boundingBox });
        yield;
      }
      for (const [material, builder] of bricks.walls) {
        put(stage, yield* builder.build(), material, { cast: !material.name.endsWith('_trim_01') });
        yield;
      }
      for (const { sides, far: simple, material } of bricks.windows) {
        const geometry = yield* simple.build();
        const windows = { box: geometry.boundingBox, far: put(stage, geometry, material), sides: [] };
        for (const { near, ...side } of sides) windows.sides.push({ ...side, mesh: put(stage, yield* near.build(), material) });
        stage.windows.push(windows);
        yield;
      }
    },
  };

  function start(entry, name) {
    const stage = { entry, name, group: new THREE.Group(), sent: 0, sending: false, ready: false, middle: null, frames: [], windows: [], casters: [], box: new THREE.Box3(), aircons: [] };
    stage.group.matrixAutoUpdate = false;
    stage.steps = build[name](entry.piece, stage);
    entry[name] = stage;
    return stage;
  }

  function drop(entry, name) {
    const stage = entry[name];
    if (!stage) return;
    entry[name] = null;
    if (job === stage) job = null;
    if (paused === stage) paused = null;
    if (later.includes(stage)) later.splice(later.indexOf(stage), 1);
    if (stage.ready) {
      if (name === 'base') { props.remove(entry.piece.id); smash.remove(entry.piece.id); } else props.removeAircons(entry.piece.id);
    }
    group.remove(stage.group);
    for (const mesh of stage.group.children) mesh.geometry.dispose();
  }

  // All parts are built. From now on the stage can be shown.
  function finish(stage) {
    const { piece } = stage.entry;
    stage.ready = true;
    group.add(stage.group);
    if (stage.name === 'base') {
      for (const mesh of stage.group.children) mesh.visible = true;
      props.add(piece);
      smash.add(piece.id);
    } else {
      stage.group.visible = false;
      for (const mesh of stage.group.children) mesh.visible = true;
      props.addAircons(piece.id, stage.aircons);
    }
  }

  // Draws a mesh with nothing in it for one picture. That sends it to the graphics chip, before it is needed.
  function send(stage) {
    const list = stage.group.children;
    if (!stage.group.parent) group.add(stage.group);
    for (let i = 0; i < config.blocks.uploads && stage.sent < list.length; i++) {
      const mesh = list[stage.sent++];
      warm.push(mesh);
      mesh.visible = true;
      mesh.frustumCulled = false;
      mesh.geometry.setDrawRange(0, 0);
    }
  }
  function coolDown() {
    for (const mesh of warm) {
      mesh.visible = false;
      mesh.frustumCulled = true;
      mesh.geometry.setDrawRange(0, Infinity);
    }
    warm.length = 0;
  }

  // The same for close stages that were finished in a hurry and are not on screen yet.
  function sendLater() {
    const [stage] = later;
    if (!stage.sending) {
      stage.sending = true;
      stage.group.visible = true;
      for (const mesh of stage.group.children) mesh.visible = false;
    }
    if (stage.sent < stage.group.children.length) send(stage);
    else stopSending(stage);
  }
  function stopSending(stage) {
    coolDown();
    stage.sending = false;
    stage.group.visible = false;
    for (const mesh of stage.group.children) mesh.visible = true;
    later.splice(later.indexOf(stage), 1);
  }

  // The most urgent stage that is missing. Blocks in the driving direction count as closer.
  // ground: only look for ground
  function next(place, level, ground = false) {
    let best = null;
    let first = Infinity;
    let stage = null;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (e.base && (ground || e.close)) continue;
      const d = toBounds(e.piece.bounds, place);
      const name = e.base ? 'close' : 'base';
      const limit = name === 'close' ? level.near[0] : level.load;
      if (d >= limit) continue;
      const [dx, dz] = [e.piece.x - place.x, e.piece.z - place.z];
      // What has to be there soonest comes first: the ground long before the detailed houses.
      const needed = name === 'close' ? level.detail : level.load * 0.7;
      const score = d - needed - ((dx * place.dx + dz * place.dz) / (Math.hypot(dx, dz) || 1)) * config.blocks.ahead;
      if (score < first) { first = score; best = e; stage = name; }
    }
    return best && start(best, stage);
  }

  function removeFar(place, level) {
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (!e.base) continue;
      const d = toBounds(e.piece.bounds, place);
      if (d > level.near[1]) drop(e, 'close');
      if (d > level.remove) drop(e, 'base');
    }
  }

  const blocks = {
    group,
    count: () => entries.reduce((n, e) => n + (e.base?.ready ? 1 : 0), 0),
    closeCount: () => entries.reduce((n, e) => n + (e.close?.ready ? 1 : 0), 0),
    // Memory of all loaded blocks on the graphics chip.
    megabytes() {
      let bytes = 0;
      for (const e of entries) for (const name of STAGES) for (const mesh of e[name]?.group.children ?? []) bytes += mesh.geometry.userData.bytes;
      return bytes / 1e6;
    },
    ready: (id, name = 'close') => byId.get(id)[name]?.ready ?? false,
    remove(id) {
      coolDown();
      for (const name of STAGES) drop(byId.get(id), name);
    },
    get busy() { return job !== null || paused !== null || later.length > 0; },

    // Loads and removes blocks around a place, for a few milliseconds. dx, dz: driving direction, 0 when standing.
    // Returns true when something new can be seen.
    follow(place, level, time = level.work) {
      coolDown();
      removeFar(place, level);
      const end = performance.now() + time;
      // Detailed houses can take a second to build. The ground of the next blocks does not wait for them.
      if (job?.name === 'close') {
        const ground = next(place, level, true);
        if (ground) { paused = job; job = ground; }
      }
      while (performance.now() < end) {
        if (!job) { job = paused; paused = null; }
        job ??= next(place, level);
        if (!job) break;
        if (job.steps) {
          if (!job.steps.next().done) continue;
          job.steps = null;
        }
        if (job.sent < job.group.children.length) { send(job); return false; }
        finish(job);
        job = null;
        return true;
      }
      if (!job && later.length) sendLater();
      return false;
    },

    // Loads everything around a place at once: at the start, and after a jump to another place.
    settle(place, level) {
      coolDown();
      removeFar(place, level);
      for (;;) {
        if (!job) { job = paused; paused = null; }
        job ??= next(place, level);
        if (!job) return;
        if (job.steps) while (!job.steps.next().done);
        job.steps = null;
        finish(job);
        if (job.name === 'close') { job.sent = 0; later.push(job); }
        job = null;
      }
    },

    update(seconds, eye, look, level, all) {
      const { detail, ground } = level;
      for (let n = 0; n < entries.length; n++) {
        const e = entries[n];
        if (!e.base?.ready) { e.shown = false; continue; }
        const { close, base } = e;
        const d = toBounds(e.piece.bounds, eye);
        e.shown = Boolean(close?.ready) && d < detail + (e.shown ? 6 : 0);
        // The simple city has the same ground in the same colors. Far away nobody sees the difference.
        const parts = base.group.children;
        for (let i = 0; i < parts.length; i++) parts[i].visible = parts[i] === base.middle ? !e.shown : d < ground;
        if (!close?.ready) continue;
        if (e.shown && later.includes(close)) stopSending(close);
        if (!close.sending) close.group.visible = e.shown;
        if (!e.shown) continue;
        const cast = light.reaches(close.box);
        for (let i = 0; i < close.casters.length; i++) close.casters[i].castShadow = cast;
        // Window frames and railings are too thin to see from far away.
        for (let i = 0; i < close.frames.length; i++) close.frames[i].mesh.visible = toBox(close.frames[i].box, eye) < detail;
        for (let i = 0; i < close.windows.length; i++) {
          const w = close.windows[i];
          const near = toBox(w.box, eye) < detail;
          w.far.visible = !near;
          for (let k = 0; k < w.sides.length; k++) {
            const s = w.sides[k];
            s.mesh.visible = near && (eye.x - s.x) * s.nx + (eye.z - s.z) * s.nz > 0;
          }
        }
      }
      props.update(seconds, eye, look, level, all);
      smash.update(eye, look);
    },
  };
  return blocks;
}
