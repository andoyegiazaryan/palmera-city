// Plays the moves of one person: standing, walking, running, jumping and landing, blended by speed.
// People on the street also dance and duck. The player and the thief also fight: there the legs and the upper body
// are blended apart, so the feet go on walking under a punch.
import * as THREE from 'three';
import { config } from '../config.js';

// How far one round of a move goes, in meters. The leg swing was widened, see tools/build-people.js.
const ROUND = { walk: 1.55, walk_f: 1.8, run: 3.1 };
export const LAND = 0.34;

// The moves of a fist fight, see tools/build-action.js. They come after the start, for everybody who can fight.
let fight = null;
export const learnFight = (clips) => { fight = clips; };
const LEGS = /^(Root|Pelvis|[LR]_(Thigh|Calf|Foot|Toe0))\./;
const WHOLE = { sit: true, dizzy: true, getup: true };       // the legs do these also while the body slides
const LOOPS = { guard: true, dizzy: true, threat: true };

// What somebody does in a fight: the name of a move and the second of it, or null. See sim/thief.js.
function actOf(body, clock) {
  const c = config.thief;
  if (body.kind === 'thief') {
    const { mode, t } = body;
    if (mode === 'come' || mode === 'taunt') return { name: 'threat', time: clock, upper: mode === 'come' };
    if (mode === 'stand') return { name: 'guard', time: clock };
    if (mode === 'reel') return { name: 'hit', time: t };
    return mode === 'run' ? null : { name: mode, time: t };
  }
  if (body.down >= 0) {
    const half = c.down / 2;
    return body.down < half ? { name: 'sit', time: (body.down / half) * c.sit } : { name: 'getup', time: ((body.down - half) / half) * c.getup };
  }
  if (body.hurt >= 0) return { name: 'hit', time: body.hurt };
  if (body.punch >= 0) {
    const name = body.punches % 2 ? 'punch_l' : 'punch_r';
    return { name, time: body.punch, stretch: c.punch.time };
  }
  if (body.fist) return { name: 'guard', time: clock };
  // Glad after a win, once the last punch is over.
  return body.cheer >= 0 ? { name: 'cheer', time: Math.max(0, body.cheer - (c.punch.time - c.punch.impact)), upper: true } : null;
}

export function createMover(model, moves, female = false) {
  const mixer = new THREE.AnimationMixer(model);
  // The moves were recorded with the man. A smaller person has lower hips.
  const hips = model.getObjectByName('Root').position.y;
  const recorded = moves.find((m) => m.name === 'idle').tracks.find((t) => t.name === 'Root.position').values[1];
  const size = hips / recorded;
  const walking = female ? 'walk_f' : 'walk';
  // Every move twice: once for the legs and once for the upper body.
  function split(clip) {
    const own = clip.clone();
    for (const track of own.tracks) if (track.name === 'Root.position') track.values = track.values.map((v) => (v * hips) / recorded);
    return [true, false].map((legs) => {
      const part = new THREE.AnimationClip(`${own.name}-${legs ? 'legs' : 'body'}`, own.duration, own.tracks.filter((t) => LEGS.test(t.name) === legs));
      const action = mixer.clipAction(part).play();
      action.paused = true;                            // the time is set by hand
      action.setEffectiveWeight(0);
      return action;
    });
  }
  const actions = {};
  for (const clip of moves) {
    if (clip.name.startsWith('walk') && clip.name !== walking) continue;
    actions[clip.name === walking ? 'walk' : clip.name] = split(clip);
  }
  const set = (name, time) => { for (const action of actions[name]) action.time = time; };
  const acts = {};                                     // name: { pair, weight, time }
  let fighting = 0;
  let legged = 0;
  let clock = Math.random() * 2;
  const weight = { idle: 1, walk: 0, run: 0, jump: 0, land: 0, dance: 0, duck: 0 };
  let landing = LAND;
  let flying = 0;
  let phase = Math.random();
  let idle = 0;
  let dance = Math.random() * 3;

  // The fight move of this moment, blended with the last ones. moving: 0 to 1, how much he walks.
  function fightStep(body, moving, dt) {
    const act = fight ? actOf(body, clock) : null;
    if (act && !acts[act.name]) acts[act.name] = { pair: split(fight.find((m) => m.name === act.name)), weight: 0, time: 0 };
    let sum = 0;
    for (const name in acts) {
      const one = acts[name];
      const now = act?.name === name;
      one.weight += ((now ? 1 : 0) - one.weight) * (1 - Math.exp(-18 * dt));
      if (one.weight < 0.002) one.weight = 0;
      sum += one.weight;
      if (!now) continue;
      const length = one.pair[0].getClip().duration;
      const time = act.stretch ? (act.time / act.stretch) * length : act.time;
      one.time = LOOPS[name] ? time % length : Math.min(time, length - 1e-4);
    }
    fighting += ((act ? 1 : 0) - fighting) * (1 - Math.exp(-14 * dt));
    if (fighting < 0.002) fighting = 0;
    // Under a punch or a raised fist the legs keep walking. Sitting down uses the whole body.
    const legs = !act || act.upper ? 0 : WHOLE[act.name] ? 1 : 1 - moving;
    legged += (legs - legged) * (1 - Math.exp(-12 * dt));
    if (legged < 0.002) legged = 0;
    for (const name in acts) {
      const { pair, weight, time } = acts[name];
      const share = sum ? weight / sum : 0;
      pair[0].setEffectiveWeight(share * Math.min(legged, fighting));
      pair[1].setEffectiveWeight(share * fighting);
      for (const action of pair) action.time = time;
    }
  }

  return {
    // How much of him fights, 0 to 1. The hands close with it.
    get fighting() { return fighting; },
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
      // Feet follow the ground: walking and running keep the same step. A step backwards plays it backwards.
      const round = (ROUND[walking] + (ROUND.run - ROUND[walking]) * running) * size;
      phase = (phase + ((body.back ? -speed : speed) * dt) / round + 1) % 1;
      const long = (name) => actions[name][0].getClip().duration;
      idle = (idle + dt) % long('idle');
      set('idle', idle);
      dance = (dance + dt) % long('dance');
      set('dance', dance);
      set('walk', phase * long('walk'));
      set('run', ((phase + 0.17) % 1) * long('run'));
      set('jump', Math.min(flying, long('jump')));
      set('land', Math.min(landing, LAND));
      clock += dt;
      fightStep(body, Math.min(1, speed / 0.7), dt);
      for (const name in weight) {
        const share = weight[name] / (sum || 1);
        actions[name][0].setEffectiveWeight(share * (1 - Math.min(legged, fighting)));
        actions[name][1].setEffectiveWeight(share * (1 - fighting));
      }
      mixer.update(0);
    },
  };
}
