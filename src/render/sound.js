// Engine, tires and hits, made with Web Audio, so there are no sound files to download.
import { config } from '../config.js';
import { typeOf } from '../sim/types.js';

export function createSound() {
  const Context = window.AudioContext ?? window.webkitAudioContext;
  if (!Context) return { start() {}, update() {}, pause() {}, setOn() {} };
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

  function build() {
    ctx = new Context();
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
    engine.gain.value = 0.25;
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
  }

  function thump(low, level, length, bright) {
    const t = ctx.currentTime;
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
    // Must be called from a tap: phones only allow sound after one.
    start() {
      if (!ctx) build();
      ctx.resume();
      nodes.master.gain.setTargetAtTime(on ? config.sound.volume : 0, ctx.currentTime, 0.08);
    },
    pause() { if (ctx) nodes.master.gain.setTargetAtTime(0, ctx.currentTime, 0.03); },
    setOn(value) { on = value; },
    update(state, input) {
      if (!ctx || ctx.state !== 'running') return;
      const player = state.players[0];
      const car = state.cars[player.car];
      const speed = Math.hypot(car.vx, car.vz);
      const t = ctx.currentTime;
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
      nodes.engine.gain.setTargetAtTime(player.driving ? 0.16 + gas * 0.16 + share * 0.06 : 0, t, 0.08);
      nodes.road.gain.gain.setTargetAtTime(car.air ? 0 : share * 0.22, t, 0.1);
      const skid = car.air ? 0 : Math.max(car.braking && speed > 7 ? 0.16 : 0, Math.min(0.24, Math.max(0, car.slip - 2) * 0.06));
      nodes.skid.gain.gain.setTargetAtTime(skid, t, 0.05);
      if (state.smashed > smashed) thump(130, 0.5, 0.22, 1700);
      if (car.hit > hit + 0.25) thump(58, 0.4 + car.hit * 0.5, 0.35, 600);
      if (car.landed > landed + 0.2) thump(48, 0.5, 0.3, 320);
      // Steps on the ground, a little louder when running.
      const run = Math.hypot(player.vx, player.vz) / config.walker.run;
      const step = Math.floor(player.steps / (0.62 + run * 1.05));
      if (!player.driving && step !== steps && run > 0.1) thump(95, 0.05 + run * 0.09, 0.09, 850);
      if (!player.driving && player.landed > touched + 0.2) thump(75, 0.2, 0.14, 700);
      steps = step;
      touched = player.landed;
      if (player.driving !== inside) thump(110, 0.35, 0.16, 520);      // car door
      inside = player.driving;
      smashed = state.smashed;
      hit = car.hit;
      landed = car.landed;
    },
  };
}
