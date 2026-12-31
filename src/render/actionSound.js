// The sounds of the weapons, drones, police, thief, people and coins, all made in code, so there are no sound files.
// createListener() decides from the game state what is heard. It needs no Web Audio, so it can be tested alone.
// createActionSound() plays it with a fixed number of voices: nothing is created while the game runs.
// Every tone and level is in config.sfx.
import { config } from '../config.js';
import { bodyOf } from '../state.js';

const HIT = { paint: 'splat', zapper: 'zapHit', thumper: 'blast' };

// The second that is counted down aloud, or 0.
const secondOf = (mission) => (mission.phase === 'on' && mission.left <= config.mission.tick ? Math.ceil(mission.left) : 0);

// Returns listen(state). Its answer is the same object every time:
// events[0 .. count - 1]: a sound that starts now. own: the player's own, else it is at x, z.
// siren, drones: what goes on making a sound, and where. catching: the ring of the police, 0 to 1.
export function createListener() {
  const heard = {
    events: Array.from({ length: 24 }, () => ({ name: '', own: true, x: 0, z: 0, rate: 1 })), count: 0,
    siren: { on: false, x: 0, z: 0 }, drones: Array.from({ length: config.sfx.hum.count }, () => ({ on: false, x: 0, z: 0, far: 0 })),
    catching: 0,
  };
  const was = { down: new Map(), wreck: new Map(), dance: new Map(), thief: [null, null], warned: [false, false], hits: [0, 0] };
  let state = null;
  let time = 0;

  function add(name, at = null, rate = 1) {
    if (heard.count === heard.events.length) return;
    const e = heard.events[heard.count++];
    e.name = name;
    e.own = !at;
    e.x = at?.x ?? 0;
    e.z = at?.z ?? 0;
    e.rate = rate;
  }

  // What is counted already. Nothing of it makes a sound later.
  function remember(now) {
    const { combat, chaos, fight } = now;
    const player = now.players[0];
    Object.assign(was, {
      fired: combat.fired, ended: combat.ended, weapon: player.weapon, punches: player.punches,
      stars: chaos.stars, held: chaos.held, escaped: chaos.escaped, hearts: fight.hearts, won: fight.won, lost: fight.lost,
      coins: now.coins, garage: now.garage.phase, honks: now.garage.honks, pick: now.garage.pick, bought: now.garage.bought, refused: now.garage.refused, gold: now.garage.gold, found: now.found,
      home: now.home.phase, homes: now.home.bought, poor: now.home.refused,
      hops: now.cheats.hops, grown: now.cheats.grown, shrunk: now.cheats.shrunk,
      started: now.mission.started, delivered: now.mission.delivered, late: now.mission.late, second: secondOf(now.mission),
    });
  }

  // The two nearest drones hum.
  function hum(drone, body) {
    if (!drone.on) return;
    if (drone.down > 0) return;
    const far = Math.hypot(drone.x - body.x, drone.z - body.z);
    let worst = heard.drones[0];
    for (let i = 1; i < heard.drones.length; i++) if (worst.on && (!heard.drones[i].on || heard.drones[i].far > worst.far)) worst = heard.drones[i];
    if (worst.on && worst.far <= far) return;
    worst.on = true; worst.x = drone.x; worst.z = drone.z; worst.far = far;
  }

  function fallen(drone, first) {
    if (drone.on && drone.down > 0 && !first && !was.down.get(drone)) add('droneDown', drone);
    was.down.set(drone, drone.on && drone.down > 0);
  }

  return function listen(now) {
    heard.count = 0;
    const first = now !== state || now.time < time;
    if (first) {
      state = now;
      was.down.clear(); was.wreck.clear(); was.dance.clear();
      remember(now);
    }
    time = now.time;
    const player = now.players[0];
    const body = bodyOf(now, player);
    const { combat, chaos, fight, police } = now;

    // Weapons.
    for (let n = Math.max(was.fired, combat.fired - combat.shots.length); n < combat.fired; n++) add(combat.shots[n % combat.shots.length].weapon);
    for (let n = Math.max(was.ended, combat.ended - combat.hits.length); n < combat.ended; n++) {
      const hit = combat.hits[n % combat.hits.length];
      add(HIT[hit.weapon], hit);
    }
    if (player.weapon !== was.weapon && !player.driving) add('swap');

    // Drones.
    for (let i = 0; i < heard.drones.length; i++) heard.drones[i].on = false;
    for (let i = 0; i < now.drones.length; i++) { fallen(now.drones[i], first); hum(now.drones[i], body); }
    for (let i = 0; i < police.drones.length; i++) { fallen(police.drones[i], first); hum(police.drones[i], body); }

    // Police.
    heard.siren.on = false;
    let nearest = Infinity;
    if (chaos.stars > 0) {
      for (let i = 0; i < police.units.length; i++) {
        const unit = police.units[i];
        const car = unit.on ? now.cars[unit.slot] : null;
        if (!car?.on || car.role !== 'police') continue;
        const far = Math.hypot(car.x - body.x, car.z - body.z);
        if (far >= nearest) continue;
        nearest = far;
        heard.siren.on = true; heard.siren.x = car.x; heard.siren.z = car.z;
      }
    }
    for (let i = 0; i < now.cars.length; i++) {
      const car = now.cars[i];
      const wreck = car.on && car.role === 'wreck';
      if (wreck && !first && !was.wreck.get(car)) add('policeDown', car);
      was.wreck.set(car, wreck);
    }
    if (chaos.stars > was.stars) add('star', null, 1 + (chaos.stars - 1) * config.sfx.starStep);
    heard.catching = chaos.stars > 0 && !chaos.held ? Math.min(1, chaos.grip / config.police.caught.time) : 0;
    if (chaos.held && !was.held) add('caught');
    if (chaos.escaped !== was.escaped) add('escape');

    // Thieves and the fight.
    for (let i = 0; i < was.thief.length; i++) {
      const thief = fight.thieves[i];
      if (!thief?.on) continue;
      if (was.thief[i] !== thief) { was.thief[i] = thief; was.warned[i] = false; was.hits[i] = first ? thief.hits : 0; }
      if (!was.warned[i] && thief.mode === 'come' && Math.hypot(thief.x - body.x, thief.z - body.z) < config.sfx.warn) {
        was.warned[i] = true;
        add('warn', thief);
      }
      if (thief.hits > was.hits[i]) add('punch', thief);
      was.hits[i] = thief.hits;
    }
    if (player.punches > was.punches) add('swish');
    if (fight.lost > was.lost) { add('hurt'); add('loss'); }
    else if (fight.hearts < was.hearts) { add('hurt'); add('heart'); }
    else if (fight.hearts > was.hearts && fight.on) add('hearts');
    if (fight.won > was.won) add('win');

    // People who begin to dance are glad.
    for (let i = 0; i < now.people.length; i++) {
      const p = now.people[i];
      const dancing = p.on && p.dance > 0;
      if (dancing && !first && !was.dance.get(p)) add('yay', p);
      was.dance.set(p, dancing);
    }

    // The garage.
    const { garage } = now;
    if (garage.phase !== was.garage && (garage.phase === 'open' || garage.phase === 'close')) add('door');
    if (garage.honks > was.honks) add(`horn${garage.draft.horn}`);
    else if (garage.phase === 'choose' && garage.pick !== was.pick && garage.pick >= 0) add('spray');
    if (garage.refused > was.refused || garage.gold > was.gold) add('nope');
    const paid = garage.bought > was.bought;
    if (paid) add('bought');

    // A home: the door, the night, buying it, and too few coins.
    const { home } = now;
    if (home.phase !== was.home && (home.phase === 'in' || home.phase === 'out')) add('latch');
    if (home.phase !== was.home && home.phase === 'sleep') add('lullaby');
    if (home.refused > was.poor) add('nope');
    const moved = home.bought > was.homes;
    if (moved) add('magic');

    // The codes: a super jump, and a car that grows or shrinks.
    if (now.cheats.hops > was.hops) add('boing');
    if (now.cheats.grown > was.grown) add('grow');
    if (now.cheats.shrunk > was.shrunk) add('shrink');

    // The pizza, and the last seconds of its time.
    const { mission } = now;
    if (mission.started > was.started) add('pizzaGo');
    const delivered = mission.delivered > was.delivered;
    if (delivered) add('delivered');
    if (mission.late > was.late) add('tooLate');
    const second = secondOf(mission);
    if (second && second !== was.second) add('tick');

    // A secret has a sound of its own.
    const secret = now.found > was.found;
    if (secret) add('secret');

    // Coins. Many at once are one sound. A color that is bought has its own, and so has a delivery and a secret.
    if (now.coins > was.coins && !delivered && !secret) add('coin');
    else if (now.coins < was.coins && !paid && !moved) add('coinLost');
    remember(now);
    return heard;
  };
}

const WAVES = ['sine', 'triangle', 'square'];

// context: an AudioContext or OfflineAudioContext. output: where the sounds go. noise: a buffer with white noise.
function createSpeaker(context, output, noise) {
  const c = config.sfx;
  const gain = (value = 0, to = null) => {
    const node = context.createGain();
    node.gain.value = value;
    if (to) node.connect(to);
    return node;
  };
  const filter = (type, frequency, q, to) => {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    node.connect(to);
    return node;
  };
  const panner = (to) => {
    if (!context.createStereoPanner) return { pan: null, input: to };
    const node = context.createStereoPanner();
    node.connect(to);
    return { pan: node.pan, input: node };
  };
  const tone = (type, frequency, to, start = true) => {
    const node = context.createOscillator();
    node.type = type;
    node.frequency.value = frequency;
    node.connect(to);
    if (start) node.start();
    return node;
  };
  const hiss = (to) => {
    const node = context.createBufferSource();
    node.buffer = noise;
    node.loop = true;
    node.connect(to);
    node.start(0, Math.random());
    return node;
  };

  // Short sounds. Every voice has its three waves and its noise running all the time, silent.
  const voices = Array.from({ length: c.voices }, () => {
    const place = panner(output);
    const level = gain(0, place.input);
    const waves = Object.fromEntries(WAVES.map((type) => {
      const amp = gain(0, level);
      return [type, { amp, frequency: tone(type, 440, amp).frequency }];
    }));
    const amp = gain(0, level);
    const band = filter('bandpass', 1000, 1, amp);
    hiss(band);
    return { pan: place.pan, level, waves, noise: { amp, frequency: band.frequency, q: band.Q }, name: '', priority: 0, since: 0, until: 0 };
  });
  const last = {};                           // name: when it started last
  const params = (v) => [v.level.gain, v.noise.amp.gain, v.noise.frequency, ...WAVES.flatMap((w) => [v.waves[w].amp.gain, v.waves[w].frequency])];

  // Everything that was planned for a voice goes away.
  function hush(v, at) {
    for (const p of params(v)) (p.cancelAndHoldAtTime ?? p.cancelScheduledValues).call(p, at);
    for (const p of [v.noise.amp.gain, ...WAVES.map((w) => v.waves[w].amp.gain)]) p.setTargetAtTime(0, at, 0.003);
  }

  // A free voice, or the least important and oldest one that may be taken.
  function choose(sound, name, at) {
    let free = null;
    let victim = null;
    let same = 0;
    for (let i = 0; i < voices.length; i++) {
      const v = voices[i];
      if (v.until <= at) { free ??= v; continue; }
      if (v.name === name) same++;
      if (v.priority <= sound.priority && (!victim || v.priority < victim.priority || (v.priority === victim.priority && v.since < victim.since))) victim = v;
    }
    if (same >= sound.most) return null;
    return free ?? victim;
  }

  let importantUntil = 0;
  function play(name, at, loud = 1, pan = 0, rate = 1) {
    const sound = c.sounds[name];
    if (at - (last[name] ?? -9) < sound.gap) return null;
    const v = choose(sound, name, at);
    if (!v) return null;
    last[name] = at;
    const taken = v.until > at;
    hush(v, at);
    const start = at + (taken ? 0.015 : 0.001);
    // Small changes in tone, so fast shooting does not sound like a machine.
    const pitch = rate * (1 + (Math.random() - 0.5) * sound.vary);
    let end = start;
    v.level.gain.setValueAtTime(loud * sound.level, start);
    v.pan?.setValueAtTime(pan, start);
    for (const [wave, from, length, low, high, level] of sound.tones) {
      const { amp, frequency } = v.waves[wave];
      const t = start + from;
      amp.gain.setValueAtTime(0.0001, t);
      amp.gain.linearRampToValueAtTime(level, t + c.attack[sound.priority === 2 ? 1 : 0]);
      if (sound.hold) amp.gain.setValueAtTime(level, t + length * sound.hold);
      amp.gain.exponentialRampToValueAtTime(0.0001, t + length);
      frequency.setValueAtTime(low * pitch, t);
      frequency.exponentialRampToValueAtTime(high * pitch, t + length * 0.9);
      amp.gain.setValueAtTime(0, t + length + 0.001);
      end = Math.max(end, t + length);
    }
    for (const [from, length, low, high, q, level] of sound.noise ?? []) {
      const { amp, frequency } = v.noise;
      const t = start + from;
      v.noise.q.setValueAtTime(q, t);
      frequency.setValueAtTime(low * pitch, t);
      frequency.exponentialRampToValueAtTime(high * pitch, t + length);
      amp.gain.setValueAtTime(0.0001, t);
      amp.gain.linearRampToValueAtTime(level, t + 0.006);
      amp.gain.exponentialRampToValueAtTime(0.0001, t + length);
      amp.gain.setValueAtTime(0, t + length + 0.001);
      end = Math.max(end, t + length);
    }
    v.name = name;
    v.priority = sound.priority;
    v.since = at;
    v.until = end;
    if (sound.priority === 2) importantUntil = Math.max(importantUntil, end);
    return v;
  }

  // What goes on: siren, humming drones, the ring. All of it goes down under an important sound.
  const long = gain(1, output);
  const loop = (to) => {
    const place = panner(to);
    return { pan: place.pan, amp: gain(0, place.input), now: 0 };
  };

  const siren = loop(long);
  {
    const s = c.siren;
    const soft = filter('lowpass', s.bright, 0.5, siren.amp);
    const main = tone('triangle', (s.low + s.high) / 2, soft);
    const deep = gain(s.deep, soft);
    const under = tone('sine', (s.low + s.high) / 4, deep);
    // The tone slides up and down slowly, smooth like a song.
    for (const [osc, share] of [[main, 1], [under, 0.5]]) {
      const swing = gain(((s.high - s.low) / 2) * share);
      swing.connect(osc.frequency);
      tone('sine', s.rate, swing);
    }
  }
  const hums = Array.from({ length: c.hum.count }, (_, i) => {
    const voice = loop(long);
    const h = c.hum;
    const soft = filter('lowpass', h.bright, 0.7, voice.amp);
    const shake = gain(1 - h.shake / 2, soft);
    const swing = gain(h.shake / 2);
    swing.connect(shake.gain);
    tone('sine', h.beat + i * 1.3, swing);
    tone('sawtooth', h.tone + i * 7, shake);
    tone('sawtooth', (h.tone + i * 7) * 1.031, shake);
    return voice;
  });
  // The plain horn: two tones together, as long as it is held.
  const horn = loop(long);
  {
    const h = c.horn;
    const soft = filter('lowpass', h.bright, 0.7, horn.amp);
    tone('triangle', h.high, soft);
    tone('square', h.low, gain(h.deep, soft));
  }
  const ring = loop(long);
  const pulse = gain(0.5, ring.amp);
  const pulseDepth = gain(0.5);
  pulseDepth.connect(pulse.gain);
  const beat = tone('sine', c.catch.beat[0], pulseDepth);
  const note = tone('triangle', c.catch.low, pulse);

  const move = (param, value, at, ease) => param?.setTargetAtTime(value, at, ease);
  function level(voice, value, at, ease = 0.12) {
    if (Math.abs(value - voice.now) < 0.002 && value !== 0) return;
    if (value === 0 && voice.now === 0) return;
    voice.now = value;
    move(voice.amp.gain, value, at, ease);
  }

  let sirenSince = -1;
  let ducked = 1;
  return {
    voices, siren, hums, ring,
    play,
    get honking() { return horn.now; },
    horn(held, at) { level(horn, held ? c.horn.level : 0, at, held ? 0.01 : 0.03); },
    // where(x, z, range) gives { level, pan } as heard from the camera.
    loops(heard, at, where) {
      const s = c.siren;
      if (!heard.siren.on) { sirenSince = -1; level(siren, 0, at, 0.1); }
      else {
        if (sirenSince < 0) sirenSince = at;
        // Full only for the first seconds, then quieter: a chase can take minutes.
        const quiet = 1 - (1 - s.after) * Math.min(1, Math.max(0, at - sirenSince - s.full) / s.fade);
        const from = where(heard.siren.x, heard.siren.z, s);
        level(siren, s.level * quiet * from.level, at, 0.25);
        move(siren.pan, from.pan, at, 0.2);
      }
      for (let i = 0; i < hums.length; i++) {
        const drone = heard.drones[i];
        if (!drone.on) { level(hums[i], 0, at); continue; }
        const from = where(drone.x, drone.z, c.hum);
        level(hums[i], c.hum.level * from.level, at);
        move(hums[i].pan, from.pan, at, 0.1);
      }
      level(ring, heard.catching > 0 ? c.catch.level * (0.5 + heard.catching / 2) : 0, at, 0.05);
      if (heard.catching > 0) {
        move(note.frequency, c.catch.low + (c.catch.high - c.catch.low) * heard.catching, at, 0.05);
        move(beat.frequency, c.catch.beat[0] + (c.catch.beat[1] - c.catch.beat[0]) * heard.catching, at, 0.05);
      }
      const under = at < importantUntil ? c.duck.loops : 1;
      if (under !== ducked) { ducked = under; move(long.gain, under, at, 0.06); }
    },
    // How loud the engine and the road may be now, 0 to 1.
    engine(at) {
      if (at < importantUntil) return c.duck.important;
      return siren.now > 0 ? c.duck.siren : 1;
    },
    // Everything is quiet at once, and nothing that was planned comes later.
    stop(at) {
      for (const v of voices) { hush(v, at); v.until = 0; }
      for (const voice of [siren, ...hums, ring, horn]) {
        voice.amp.gain.cancelScheduledValues(at);
        voice.amp.gain.setTargetAtTime(0, at, 0.01);
        voice.now = 0;
      }
      long.gain.cancelScheduledValues(at);
      long.gain.setTargetAtTime(1, at, 0.01);
      ducked = 1;
      importantUntil = 0;
      sirenSince = -1;
    },
  };
}

export function createActionSound() {
  const c = config.sfx;
  const listen = createListener();
  let speaker = null;
  const ear = { x: 0, z: 0, rx: 1, rz: 0 };
  const from = { level: 1, pan: 0 };

  // How loud and on which side a place is heard. range: { near, far } in meters
  function where(x, z, range) {
    const dx = x - ear.x;
    const dz = z - ear.z;
    const d = Math.hypot(dx, dz);
    const share = Math.max(0, Math.min(1, (range.far - d) / (range.far - range.near)));
    from.level = share ** 1.6;
    from.pan = Math.max(-1, Math.min(1, (dx * ear.rx + dz * ear.rz) / Math.max(d, 3))) * c.pan;
    return from;
  }

  return {
    attach(context, output, noise) { speaker = createSpeaker(context, output, noise); },
    get speaker() { return speaker; },
    // camera: its matrixWorld says where it is and where its right side is. at: the time to play at, or null when
    // nothing can be heard, so it is only noticed.
    update(state, camera, at) {
      const heard = listen(state);
      if (!speaker || at === null) return;
      if (camera) {
        const m = camera.matrixWorld.elements;
        ear.x = m[12]; ear.z = m[14]; ear.rx = m[0]; ear.rz = m[2];
      }
      for (let i = 0; i < heard.count; i++) {
        const e = heard.events[i];
        if (e.own) { speaker.play(e.name, at, 1, 0, e.rate); continue; }
        const sound = c.sounds[e.name];
        const place = where(e.x, e.z, c);
        const loud = Math.max(sound.floor ?? 0, place.level);
        if (loud > 0.02) speaker.play(e.name, at, loud, place.pan, e.rate);
      }
      speaker.loops(heard, at, where);
    },
    engine: (at) => (speaker ? speaker.engine(at) : 1),
    stop(at) { speaker?.stop(at); },
  };
}
