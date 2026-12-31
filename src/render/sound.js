// Engine, tires and hits, made with Web Audio, so there are no sound files to download. The sounds of weapons,
// police, thieves and the rest come from actionSound.js, through the same output.
import { config } from '../config.js';
import { atHome } from '../sim/home.js';
import { typeOf } from '../sim/types.js';
import { createActionSound } from './actionSound.js';

// make: gives the audio context. The sound test gives one that renders into a file, and tells update() the time.
export function createSound(make = null) {
  const Context = globalThis.window?.AudioContext ?? globalThis.window?.webkitAudioContext;
  if (!make && !Context) return { start() {}, update() {}, pause() {}, hush() {}, tap() {}, setOn() {} };
  const action = createActionSound();
  let ctx = null;
  let nodes = null;
  let on = true;
  let gear = 1;
  let smashed = 0;
  let hit = 0;
  let landed = 0;
  let steps = 0;
  let touched = 0;
  let inside = true;
  let honked = 0;
  let hornUntil = 0;

  function build() {
    ctx = make ? make() : new Context();
    const master = ctx.createGain();
    master.gain.value = 0;
    const limit = ctx.createDynamicsCompressor();
    master.connect(limit).connect(ctx.destination);

    // White noise for exhaust, tires and hits.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const loop = (type, frequency, q) => {
      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      Object.assign(filter, { type });
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(master);
      source.start();
      return { filter, gain };
    };

    // Engine: three detuned tones through a soft distortion and a filter that opens with the gas.
    const shape = ctx.createWaveShaper();
    shape.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 2.4));
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 300;
    filter.Q.value = 0.8;
    const engine = ctx.createGain();
    engine.gain.value = 0;                           // until the game says how fast the car goes
    const tones = [[0.5, 'sawtooth', 0.5], [1, 'sawtooth', 0.38], [1.502, 'square', 0.14]].map(([ratio, type, level]) => {
      const tone = ctx.createOscillator();
      tone.type = type;
      const gain = ctx.createGain();
      gain.gain.value = level;
      tone.connect(gain).connect(shape);
      tone.start();
      return { tone, ratio };
    });
    shape.connect(filter).connect(engine).connect(master);
    nodes = { master, noise, tones, filter, engine, road: loop('lowpass', 420, 0.3), skid: loop('bandpass', 1150, 2.2) };
    action.attach(ctx, master, noise);
  }

  function thump(t, low, level, length, bright) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    gain.connect(nodes.master);
    const tone = ctx.createOscillator();
    tone.frequency.setValueAtTime(low * 2, t);
    tone.frequency.exponentialRampToValueAtTime(low, t + length * 0.6);
    tone.connect(gain);
    tone.start(t);
    tone.stop(t + length);
    const crack = ctx.createBufferSource();
    crack.buffer = nodes.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = bright;
    filter.Q.value = 0.7;
    crack.connect(filter).connect(gain);
    crack.start(t, Math.random(), length);
  }

  return {
    action,
    // Must be called from a tap: phones only allow sound after one.
    start() {
      // A browser that refuses the sound must not stop the game.
      try {
        if (!ctx) build();
        ctx.resume()?.catch(() => {});
      } catch { nodes = null; }
      if (!nodes) return;
      nodes.master.gain.setTargetAtTime(on ? config.sound.volume : 0, ctx.currentTime, 0.08);
    },
    pause() {
      hornUntil = 0;
      if (!nodes) return;
      nodes.master.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      action.stop(ctx.currentTime);
    },
    setOn(value) { on = value; },
    // The phone: all that goes on stops, and single sounds can still be played.
    hush() {
      hornUntil = 0;
      if (!nodes) return;
      for (const gain of [nodes.engine.gain, nodes.road.gain.gain, nodes.skid.gain.gain]) gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      action.stop(ctx.currentTime);
    },
    tap(name) { if (nodes && on) action.speaker.play(name, ctx.currentTime, 1, 0); },
    // camera: where the sounds are heard from. at: only for the sound test, the time in the file.
    update(state, input, camera, at) {
      const time = at ?? (nodes && ctx.state === 'running' ? ctx.currentTime : null);
      action.update(state, camera, time);
      if (!nodes || time === null) return;
      const player = state.players[0];
      const car = state.cars[player.car];
      const speed = Math.hypot(car.vx, car.vz);
      const t = time;
      const type = typeOf(car);
      // Five gears: the tone climbs, drops at each shift and climbs again.
      const share = Math.min(0.999, speed / type.topSpeed);
      const wanted = Math.floor(share * 5) + 1;
      if (wanted > gear || share * 5 < gear - 1.25) gear = wanted;
      const inGear = Math.min(1.1, Math.max(0, share * 5 - (gear - 1)));
      const rev = gear === 1 ? inGear : 0.45 + inGear * 0.55;
      const gas = input.gas && player.driving ? 1 : 0;
      const pitch = config.sound.idle + (config.sound.top - config.sound.idle) * (rev * 0.75 + (car.air ? gas * 0.25 : 0) + share * 0.15);
      for (const { tone, ratio } of nodes.tones) tone.frequency.setTargetAtTime(pitch * ratio * type.pitch, t, 0.05);
      nodes.filter.frequency.setTargetAtTime(260 + rev * 900 + gas * 700, t, 0.08);
      // The engine makes room for a siren and for important sounds.
      const under = action.engine(t);
      // The horn of his own car is the one he chose, and it plays once. The plain one sounds as long as he
      // holds the button, and a short touch is heard too.
      const horn = car.own ? state.tuning.on.horn : 0;
      if (input.honks > honked && player.driving) {
        if (horn) action.speaker?.play(`horn${horn}`, t, 1, 0);
        else hornUntil = t + config.sfx.horn.least;
      }
      honked = input.honks;
      action.speaker?.horn(player.driving && !horn && (input.horn || t < hornUntil), t);
      nodes.engine.gain.setTargetAtTime(player.driving ? (0.16 + gas * 0.16 + share * 0.06) * under : 0, t, 0.08);
      nodes.road.gain.gain.setTargetAtTime(car.air ? 0 : share * 0.22 * under, t, 0.1);
      const skid = car.air ? 0 : Math.max(car.braking && speed > 7 ? 0.16 : 0, Math.min(0.24, Math.max(0, car.slip - 2) * 0.06));
      nodes.skid.gain.gain.setTargetAtTime(skid, t, 0.05);
      if (state.smashed > smashed) thump(t, 130, 0.5, 0.22, 1700);
      if (car.hit > hit + 0.25) thump(t, 58, 0.4 + car.hit * 0.5, 0.35, 600);
      if (car.landed > landed + 0.2) thump(t, 48, 0.5, 0.3, 320);
      // Steps on the ground, a little louder when running.
      // At home it is the one who walks in the rooms.
      const feet = atHome(state) ? state.home.walker : player;
      const run = Math.hypot(feet.vx, feet.vz) / config.walker.run;
      const step = Math.floor(feet.steps / (0.62 + run * 1.05));
      if (!player.driving && step !== steps && run > 0.1) thump(t, 95, 0.05 + run * 0.09, 0.09, 850);
      if (!player.driving && feet.landed > touched + 0.2) thump(t, 75, 0.2, 0.14, 700);
      steps = step;
      touched = feet.landed;
      if (player.driving !== inside) thump(t, 110, 0.35, 0.16, 520);   // car door
      inside = player.driving;
      smashed = state.smashed;
      hit = car.hit;
      landed = car.landed;
    },
  };
}
