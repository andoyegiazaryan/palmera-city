// Draws the people on the street. Everybody has an own skeleton; pictures and shapes are shared.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { LOOKS } from '../data/people.js';
import { createMover } from './mover.js';
import { createPool } from './crowd.js';
import { contactShadow } from './shadow.js';
import { createWave } from './wave.js';

const ROOM = 14;
const RETRY = 5000;                          // milliseconds, after a failed download
const VIEW = Math.cos(1.12);
const lerp = THREE.MathUtils.lerp;

export function createCrowdView(assets, state) {
  const group = new THREE.Group();
  const models = {};                         // look: the loaded model
  const free = {};                           // look: figures that nobody uses at the moment
  const ready = {};                          // looks that can be drawn, read by the simulation
  const figures = [];                        // the figure of every place in state.people
  const spots = createPool(contactShadow(1.15, 1.15, true), (mesh) => { mesh.renderOrder = 3; });
  spots.reserve(ROOM);
  group.add(spots.group);
  const place = new THREE.Matrix4();
  let made = 0;

  // One after the other, while the player already drives.
  async function load() {
    for (const { id } of LOOKS) {
      let scene = null;
      while (!scene) {
        scene = await assets.loadWalker(id).catch(() => null);
        if (!scene) await new Promise((done) => { setTimeout(done, RETRY); });
      }
      scene.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = o.name === 'far';                // the simple shape is enough for a shadow
        o.receiveShadow = true;
        o.frustumCulled = false;                        // the moves can leave the box of the standing person
        o.material.alphaToCoverage = true;
      });
      models[id] = scene;
      free[id] = [];
      ready[id] = true;
    }
  }
  load();

  function figureFor(look) {
    const old = free[look].pop();
    if (old) return old;
    const object = clone(models[look]);
    const figure = { look, object, near: object.getObjectByName('near'), far: object.getObjectByName('far'), move: createMover(object, assets.moves, LOOKS.find((l) => l.id === look).female) };
    // Both shapes move with the same bones.
    figure.far.bind(figure.near.skeleton, figure.far.bindMatrix);
    group.add(object);
    made++;
    return figure;
  }

  return {
    group, ready,
    // eye and look: position and direction of the camera
    update(alpha, dt, eye, look, level) {
      let dark = 0;
      for (let i = 0; i < state.people.length; i++) {
        const p = state.people[i];
        let figure = figures[i];
        if (figure && (!p.on || figure.person !== p)) {
          figure.object.visible = false;
          free[figure.look].push(figure);
          figures[i] = figure = null;
        }
        if (!p.on || !models[p.look]) continue;
        const x = lerp(p.prev.x, p.x, alpha);
        const y = lerp(p.prev.y, p.y, alpha);
        const z = lerp(p.prev.z, p.z, alpha);
        const d = Math.hypot(x - eye.x, z - eye.z);
        const seen = d < 95 && (d < 8 || (x - eye.x) * look.x + (z - eye.z) * look.z > d * VIEW);
        if (figure) figure.object.visible = seen;
        if (!seen) continue;
        if (!figure) { figures[i] = figure = figureFor(p.look); figure.person = p; figure.object.visible = true; figure.move.restart(); }
        const turn = Math.atan2(Math.sin(p.heading - p.prev.heading), Math.cos(p.heading - p.prev.heading));
        figure.object.position.set(x, y, z);
        figure.object.rotation.y = p.prev.heading + turn * alpha;
        // Close by the detailed shape. Its shadow comes from itself, so that both fit together.
        const close = d < level.personDetail;
        figure.near.visible = close;
        figure.near.castShadow = close;
        figure.far.visible = !close;
        figure.far.castShadow = d < level.shadowRange;
        figure.wave?.restore();
        figure.move.update(p, dt);
        // The one who waits for a pizza waves, while nothing else is going on.
        if (p.waiting && !(p.flee > 0) && !(p.dance > 0) && !(p.duck > 0) && Math.hypot(p.vx, p.vz) < 0.3) (figure.wave ??= createWave(figure.object)).pose(dt);
        if (!p.air && dark < ROOM) spots.mesh.setMatrixAt(dark++, place.makeTranslation(x, y + 0.03, z));
      }
      spots.mesh.count = dark;
      spots.mesh.visible = dark > 0;
      spots.mesh.instanceMatrix.needsUpdate = true;
    },
    // Figures are used again, so there are only as many as were needed at the same time.
    made: () => made,
    count: () => figures.filter((f) => f?.object.visible).length,
  };
}
