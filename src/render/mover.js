// Plays the moves of one person: standing, walking, running, jumping and landing, blended by speed.
// People on the street also dance and duck.
import * as THREE from 'three';
import { config } from '../config.js';

// How far one round of a move goes, in meters. The leg swing was widened, see tools/build-people.js.
const ROUND = { walk: 1.55, walk_f: 1.8, run: 3.1 };
export const LAND = 0.34;

export function createMover(model, moves, female = false) {
  const mixer = new THREE.AnimationMixer(model);
  // The moves were recorded with the man. A smaller person has lower hips.
  const hips = model.getObjectByName('Root').position.y;
  const recorded = moves.find((m) => m.name === 'idle').tracks.find((t) => t.name === 'Root.position').values[1];
  const size = hips / recorded;
  const walking = female ? 'walk_f' : 'walk';
  const actions = {};
  for (const clip of moves) {
    if (clip.name.startsWith('walk') && clip.name !== walking) continue;
    const own = clip.clone();
    for (const track of own.tracks) if (track.name === 'Root.position') track.values = track.values.map((v) => (v * hips) / recorded);
    const name = clip.name === walking ? 'walk' : clip.name;
    actions[name] = mixer.clipAction(own).play();
    actions[name].paused = true;                     // the time is set by hand
  }
  const weight = { idle: 1, walk: 0, run: 0, jump: 0, land: 0, dance: 0, duck: 0 };
  let landing = LAND;
  let flying = 0;
  let phase = Math.random();
  let idle = 0;
  let dance = Math.random() * 3;

  return {
    stop() { mixer.stopAllAction(); },
    restart() { Object.assign(weight, { idle: 0, walk: 1, run: 0, jump: 0, land: 0, dance: 0, duck: 0 }); landing = LAND; },
    update(body, dt) {
      const speed = Math.hypot(body.vx, body.vz);
      const { walk, run } = config.walker;
      flying = body.air ? flying + dt : 0;
      if (body.air) landing = 0; else landing += dt;
      const air = body.air ? 1 : 0;
      const land = !body.air && landing < LAND ? 1 - (speed / run) * 0.75 : 0;
      const ground = 1 - Math.max(air, land);
      const running = THREE.MathUtils.clamp((speed - walk) / (run - walk) * 1.6, 0, 1);
      const moving = Math.min(1, speed / (walk * 0.6));
      // See sim/react.js. The player has no such marks.
      const still = body.duck > 0 ? 'duck' : body.dance > 0 ? 'dance' : 'idle';
      let sum = 0;
      for (const name in weight) {
        const wanted = name === still ? ground * (1 - moving) : name === 'idle' || name === 'dance' || name === 'duck' ? 0 : name === 'walk' ? ground * moving * (1 - running) : name === 'run' ? ground * moving * running : name === 'jump' ? air : land;
        const rate = name === 'jump' || name === 'land' ? 16 : 10;
        weight[name] += (wanted - weight[name]) * (1 - Math.exp(-rate * dt));
        if (weight[name] < 0.002) weight[name] = 0;
        sum += weight[name];
      }
      // Feet follow the ground: walking and running keep the same step.
      const round = (ROUND[walking] + (ROUND.run - ROUND[walking]) * running) * size;
      phase = (phase + (speed * dt) / round) % 1;
      idle = (idle + dt) % actions.idle.getClip().duration;
      actions.idle.time = idle;
      dance = (dance + dt) % actions.dance.getClip().duration;
      actions.dance.time = dance;
      actions.walk.time = phase * actions.walk.getClip().duration;
      actions.run.time = ((phase + 0.17) % 1) * actions.run.getClip().duration;
      actions.jump.time = Math.min(flying, actions.jump.getClip().duration);
      actions.land.time = Math.min(landing, LAND);
      for (const name in weight) actions[name].setEffectiveWeight(weight[name] / (sum || 1));
      mixer.update(0);
    },
  };
}
