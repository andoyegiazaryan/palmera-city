// What the pizza shows on screen: the pizza on the button at the shop, during a delivery only pictures (the pizza,
// the time bar and the arrow), the picture over the head of the one who waits, and a short text at the start and at
// the end. See sim/mission.js.
import { config } from '../config.js';
import { bodyOf } from '../state.js';

export function createMissionUi() {
  const $ = (id) => document.getElementById(id);
  const exit = $('exit');
  const action = $('action');
  const panel = $('pizza-run');
  const bar = $('pizza-bar').firstElementChild;
  const arrow = $('pizza-arrow');
  const head = $('pizza-head');
  const texts = { start: $('pizza-start'), done: $('pizza-done'), late: $('pizza-late') };
  const over = { x: 0, y: 0, z: 0 };
  const place = { x: 0, y: 0, size: 0, seen: false };
  let driving = null;
  let inCar = false;
  let onFoot = false;
  let running = false;
  let showing = false;
  let cold = false;
  let hurry = false;
  let told = '';
  let share = -1;
  let turned = 0;
  let headShown = false;

  const toggle = (element, name, on) => element.classList.toggle(name, on);

  return function update(state, view, dt) {
    const m = state.mission;
    const player = state.players[0];
    // At the shop the button shows a pizza: in the car the one to get out, on foot the one for getting in.
    const car = m.ready && player.driving;
    const foot = m.ready && !player.driving;
    if (car !== inCar) { inCar = car; toggle(exit, 'pizza', car); }
    if (foot !== onFoot) { onFoot = foot; toggle(action, 'pizza', foot); }

    const on = m.phase === 'on';
    const after = state.time - m.ended < config.mission.show && (m.result === 'done' || m.result === 'late');
    if (on !== running) { running = on; driving = null; }
    if ((on || after) !== showing) {
      showing = on || after;
      toggle(panel, 'on', showing);
      toggle(document.body, 'delivering', showing);
    }
    const frozen = after && m.result === 'late';
    if (frozen !== cold) { cold = frozen; toggle(panel, 'cold', cold); }
    toggle(panel, 'over', !on);
    const tell = after ? m.result : on && state.time - m.began < config.mission.show ? 'start' : '';
    if (tell !== told) {
      told = tell;
      for (const name in texts) toggle(texts[name], 'on', name === tell);
    }

    let seen = false;
    if (on) {
      const part = Math.round((m.left / config.mission.time) * 200) / 200;
      if (part !== share) { share = part; bar.style.transform = `scaleX(${part})`; }
      const late = m.left <= config.mission.tick;
      if (late !== hurry) { hurry = late; toggle(panel, 'hurry', hurry); }
      // Up on the arrow is where he looks. A turn to the left is positive.
      const body = bodyOf(state, player);
      const facing = player.driving ? body.heading : player.view;
      const wanted = Math.atan2(m.aim.x - body.x, m.aim.z - body.z) - facing;
      // It turns softly, but not after getting in or out.
      const step = Math.atan2(Math.sin(wanted - turned), Math.cos(wanted - turned));
      turned = driving === player.driving ? turned + step * Math.min(1, dt * 10) : wanted;
      driving = player.driving;
      arrow.style.transform = `rotate(${(-turned).toFixed(3)}rad)`;
      const who = m.person;
      if (who && Math.hypot(who.x - body.x, who.z - body.z) < config.mission.near) {
        over.x = who.x; over.y = who.y + 2.15; over.z = who.z;
        view.locate(over, 1, place);
        seen = place.seen;
        if (seen) head.style.transform = `translate(${place.x.toFixed(0)}px, ${Math.max(48, place.y - 8).toFixed(0)}px)`;
      }
    }
    if (seen !== headShown) { headShown = seen; toggle(head, 'on', seen); }
  };
}
