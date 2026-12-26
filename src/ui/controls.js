import { config } from '../config.js';

// Writes to the input object. Every finger is followed by its pointerId, so no button gets stuck.
export function createControls(input) {
  const zone = document.getElementById('steer-zone');
  const base = document.getElementById('steer');
  const knob = base.firstElementChild;
  const { steerPixels, deadZone } = config.controls;
  const buttons = { gas: document.getElementById('gas'), brake: document.getElementById('brake') };
  const held = { gas: new Set(), brake: new Set() };
  const keys = new Set();
  let finger = null;
  let startX = 0;
  let touchSteer = 0;

  const update = () => {
    const left = keys.has('ArrowLeft') || keys.has('KeyA');
    const right = keys.has('ArrowRight') || keys.has('KeyD');
    input.steer = finger !== null ? touchSteer : (right ? 1 : 0) - (left ? 1 : 0);
    input.gas = held.gas.size > 0 || keys.has('ArrowUp') || keys.has('KeyW');
    input.brake = held.brake.size > 0 || keys.has('ArrowDown') || keys.has('KeyS') || keys.has('Space');
    for (const name of ['gas', 'brake']) buttons[name].classList.toggle('held', input[name]);
  };

  const endSteer = (e) => {
    if (e && e.pointerId !== finger) return;
    finger = null;
    touchSteer = 0;
    base.classList.remove('active');
    base.style.left = base.style.top = '';
    knob.style.transform = '';
    update();
  };
  zone.addEventListener('pointerdown', (e) => {
    if (finger !== null) return;
    finger = e.pointerId;
    startX = e.clientX;
    zone.setPointerCapture(finger);
    base.classList.add('active');
    base.style.left = `${e.clientX}px`;
    base.style.top = `${e.clientY}px`;
    update();
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger) return;
    const pull = Math.max(-1, Math.min(1, (e.clientX - startX) / steerPixels));
    touchSteer = Math.abs(pull) < deadZone ? 0 : pull;
    knob.style.transform = `translateX(${pull * 38}px)`;
    update();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(type, endSteer);

  for (const [name, el] of Object.entries(buttons)) {
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); held[name].add(e.pointerId); update(); });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      el.addEventListener(type, (e) => { held[name].delete(e.pointerId); update(); });
    }
  }
  window.addEventListener('keydown', (e) => { keys.add(e.code); update(); });
  window.addEventListener('keyup', (e) => { keys.delete(e.code); update(); });

  return {
    // Lets go of everything: on pause, phone calls and app switches.
    release() {
      held.gas.clear();
      held.brake.clear();
      keys.clear();
      endSteer();
    },
  };
}
