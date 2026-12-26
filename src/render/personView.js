// The player on foot. All people share one set of moves, because their skeletons have the same bones.
import * as THREE from 'three';
import { config } from '../config.js';
import { contactShadow } from './carView.js';

// How far one round of a move goes, in meters. The leg swing was widened, see tools/build-people.js.
const ROUND = { walk: 1.55, run: 3.1 };
const LAND = 0.34;

export function createPersonView(first, moves) {
  const object = new THREE.Group();
  const spot = contactShadow(1.15, 1.15, true);
  object.add(spot);
  let model = null;
  let mixer = null;
  let actions = {};
  const weight = { idle: 1, walk: 0, run: 0, jump: 0, land: 0 };
  let landing = LAND;
  let flying = 0;
  let phase = 0;
  let idle = 0;
  let size = 1;

  function dispose(old) {
    old.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      o.skeleton?.dispose();
      for (const value of Object.values(o.material)) if (value?.isTexture) value.dispose();
      o.material.dispose();
    });
  }

  function setModel(next) {
    if (model) { mixer.stopAllAction(); object.remove(model); dispose(model); }
    model = next;
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;                       // the moves can leave the box of the standing person
      if (o.material.alphaTest > 0) o.material.alphaToCoverage = true;
    });
    object.add(model);
    mixer = new THREE.AnimationMixer(model);
    // The moves were recorded with the man. A smaller person has lower hips.
    const hips = model.getObjectByName('Root').position.y;
    const recorded = moves.find((m) => m.name === 'idle').tracks.find((t) => t.name === 'Root.position').values[1];
    actions = {};
    for (const clip of moves) {
      const own = clip.clone();
      for (const track of own.tracks) if (track.name === 'Root.position') track.values = track.values.map((v) => (v * hips) / recorded);
      actions[clip.name] = mixer.clipAction(own).play();
      actions[clip.name].paused = true;              // the time is set by hand
    }
    size = hips / recorded;
  }
  setModel(first);

  return {
    object, setModel, dispose,
    update(player, alpha, dt) {
      if (player.driving) return;
      const p = player.prev;
      const turn = Math.atan2(Math.sin(player.heading - p.heading), Math.cos(player.heading - p.heading));
      object.position.set(p.x + (player.x - p.x) * alpha, p.y + (player.y - p.y) * alpha, p.z + (player.z - p.z) * alpha);
      object.rotation.y = p.heading + turn * alpha;
      spot.position.y = 0.03;
      spot.visible = !player.air;

      const speed = Math.hypot(player.vx, player.vz);
      const { walk, run } = config.walker;
      flying = player.air ? flying + dt : 0;
      if (player.air) landing = 0; else landing += dt;
      const air = player.air ? 1 : 0;
      const land = !player.air && landing < LAND ? 1 - (speed / run) * 0.75 : 0;
      const ground = 1 - Math.max(air, land);
      const running = THREE.MathUtils.clamp((speed - walk) / (run - walk) * 1.6, 0, 1);
      const moving = Math.min(1, speed / (walk * 0.6));
      const wanted = { idle: ground * (1 - moving), walk: ground * moving * (1 - running), run: ground * moving * running, jump: air, land };
      let sum = 0;
      for (const name in weight) {
        const rate = name === 'jump' || name === 'land' ? 16 : 10;
        weight[name] += (wanted[name] - weight[name]) * (1 - Math.exp(-rate * dt));
        sum += weight[name];
      }
      // Feet follow the ground: walking and running keep the same step.
      const round = (ROUND.walk + (ROUND.run - ROUND.walk) * running) * size;
      phase = (phase + (speed * dt) / round) % 1;
      idle = (idle + dt) % actions.idle.getClip().duration;
      actions.idle.time = idle;
      actions.walk.time = phase * actions.walk.getClip().duration;
      actions.run.time = ((phase + 0.17) % 1) * actions.run.getClip().duration;
      actions.jump.time = Math.min(flying, actions.jump.getClip().duration);
      actions.land.time = Math.min(landing, LAND);
      for (const name in weight) actions[name].setEffectiveWeight(weight[name] / sum);
      mixer.update(0);
    },
  };
}
