import { config } from '../config.js';
import { gamePoint } from './turn.js';

const PEDALS = ['gas', 'brake', 'fire'];     // held down
// Counted, so a short tap is never lost. The horn is also held down.
const TAPS = { exit: 'actions', action: 'actions', jump: 'jumps', swap: 'swaps', horn: 'honks' };

// Writes to the input object. Every finger is followed by its pointerId, so no button gets stuck.
export function createControls(input) {
  const $ = (id) => document.getElementById(id);
  const box = $('controls');
  const zone = $('steer-zone');
  const base = $('steer');
  const knob = base.firstElementChild;
  const { steerPixels, walkPixels, deadZone } = config.controls;
  const buttons = Object.fromEntries([...PEDALS, ...Object.keys(TAPS)].map((name) => [name, $(name)]));
  const held = Object.fromEntries(Object.keys(buttons).map((name) => [name, new Set()]));
  const keys = new Set();
  let mode = 'drive';
  let finger = null;
  let start = null;
  let point = null;
  let looking = null;
  let lookX = 0;
  box.dataset.mode = mode;

  const limit = (v) => Math.max(-1, Math.min(1, v));
  const key = (...codes) => codes.some((code) => keys.has(code));

  const update = () => {
    const right = (key('ArrowRight', 'KeyD') ? 1 : 0) - (key('ArrowLeft', 'KeyA') ? 1 : 0);
    const up = (key('ArrowUp', 'KeyW') ? 1 : 0) - (key('ArrowDown', 'KeyS') ? 1 : 0);
    input.steer = input.moveX = input.moveY = 0;
    let knobX = 0;
    let knobY = 0;
    if (mode === 'drive') {
      if (finger !== null) {
        const pull = limit((point.x - start.x) / steerPixels);
        input.steer = Math.abs(pull) < deadZone ? 0 : pull;
        knobX = pull * 38;
      } else input.steer = right;
    } else {
      let x = finger !== null ? (point.x - start.x) / walkPixels : right;
      let y = finger !== null ? (start.y - point.y) / walkPixels : up;
      const long = Math.max(1, Math.hypot(x, y)) / (finger === null && key('ShiftLeft', 'ShiftRight') ? 0.5 : 1);
      x /= long;
      y /= long;
      input.moveX = x;
      input.moveY = y;
      if (finger !== null) { knobX = x * 32; knobY = -y * 32; }
    }
    knob.style.transform = finger === null ? '' : `translate(${knobX}px, ${knobY}px)`;
    input.gas = mode === 'drive' && (held.gas.size > 0 || up > 0);
    input.brake = mode === 'drive' && (held.brake.size > 0 || up < 0 || key('Space'));
    input.fire = mode === 'walk' && (held.fire.size > 0 || key('KeyF'));
    input.horn = mode === 'drive' && (held.horn.size > 0 || key('KeyH'));
    for (const [name, button] of Object.entries(buttons)) button.classList.toggle('held', held[name].size > 0 || (PEDALS.includes(name) && input[name]));
  };

  const endSteer = (e) => {
    if (e && e.pointerId !== finger) return;
    finger = null;
    base.classList.remove('active');
    base.style.left = base.style.top = '';
    update();
  };
  zone.addEventListener('pointerdown', (e) => {
    if (finger !== null) return;
    finger = e.pointerId;
    start = point = gamePoint(e);
    zone.setPointerCapture(finger);
    base.classList.add('active');
    base.style.left = `${start.x}px`;
    base.style.top = `${start.y}px`;
    update();
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger) return;
    point = gamePoint(e);
    update();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(type, endSteer);

  // Dragging on the empty right half turns the camera.
  const view = $('look-zone');
  view.addEventListener('pointerdown', (e) => {
    if (looking !== null) return;
    looking = e.pointerId;
    lookX = gamePoint(e).x;
    view.setPointerCapture(looking);
  });
  view.addEventListener('pointermove', (e) => {
    if (e.pointerId !== looking) return;
    const { x } = gamePoint(e);
    input.turned += x - lookX;
    lookX = x;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    view.addEventListener(type, (e) => { if (e.pointerId === looking) looking = null; });
  }

  // Dragging from the shoot button turns the camera too, so one thumb can do both.
  let fireX = 0;
  buttons.fire.addEventListener('pointerdown', (e) => { if (held.fire.size === 0) fireX = gamePoint(e).x; input.fires++; });
  buttons.fire.addEventListener('pointermove', (e) => {
    if (!held.fire.has(e.pointerId) || held.fire.values().next().value !== e.pointerId) return;
    const { x } = gamePoint(e);
    input.turned += x - fireX;
    fireX = x;
  });

  for (const [name, el] of Object.entries(buttons)) {
    el.addEventListener('pointerdown', (e) => {
      held[name].add(e.pointerId);
      if (TAPS[name]) input[TAPS[name]]++;
      update();
      el.setPointerCapture(e.pointerId);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      el.addEventListener(type, (e) => { held[name].delete(e.pointerId); update(); });
    }
  }
  window.addEventListener('keydown', (e) => {
    if (!e.repeat && e.code === 'KeyE') input.actions++;
    if (!e.repeat && e.code === 'KeyQ') input.swaps++;
    if (!e.repeat && e.code === 'KeyF') input.fires++;
    if (!e.repeat && e.code === 'KeyH') input.honks++;
    if (!e.repeat && e.code === 'Space' && mode === 'walk') input.jumps++;
    keys.add(e.code);
    update();
  });
  window.addEventListener('keyup', (e) => { keys.delete(e.code); update(); });

  const letGo = () => { for (const fingers of Object.values(held)) fingers.clear(); };
  return {
    // Shows the buttons for driving or walking. The left thumb can stay where it is.
    setMode(player) {
      const next = player.driving ? 'drive' : 'walk';
      buttons.action.classList.toggle('ready', player.action !== null);
      if (next === mode) return;
      mode = next;
      box.dataset.mode = mode;
      letGo();
      if (finger !== null) start = point;
      update();
    },
    // Lets go of everything: on pause, phone calls, app switches and when the picture turns.
    release() {
      letGo();
      keys.clear();
      looking = null;
      endSteer();
    },
  };
}
