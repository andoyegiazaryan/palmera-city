// What is shown on top of the picture while playing: the ring around the target, and the weapon in his hands.
import { config } from '../config.js';
import { nextWeapon } from '../sim/combat.js';

export function createHud() {
  const ring = document.getElementById('target');
  const place = { x: 0, y: 0, size: 0, seen: false };
  let shown = false;
  const button = document.getElementById('swap');
  const picture = button.firstElementChild;
  const fire = document.getElementById('fire');
  let weapon = null;
  let choice = false;

  // Only shown when there is another weapon to take.
  function showWeapon(player, ready) {
    const more = !player.driving && nextWeapon(player.weapon, ready) !== player.weapon;
    if (more !== choice) { choice = more; button.classList.toggle('on', more); }
    if (player.weapon === weapon) return;
    weapon = player.weapon;
    fire.classList.toggle('gun', Boolean(config.combat.weapons[weapon].gun));
    picture.src = `assets/ui/gun-${weapon}-1.webp`;
  }

  return {
    update(state, view, input) {
      const player = state.players[0];
      showWeapon(player, input.weapons);
      const enemy = player.driving ? null : state.drones[player.target];
      const seen = Boolean(enemy) && view.locate(enemy, 1.25, place) && place.seen;
      if (seen !== shown) { shown = seen; ring.classList.toggle('on', seen); }
      if (!seen) return;
      const size = Math.max(44, place.size);
      ring.style.transform = `translate(${(place.x - size / 2).toFixed(1)}px, ${(place.y - size / 2).toFixed(1)}px)`;
      ring.style.width = ring.style.height = `${size.toFixed(1)}px`;
      ring.classList.toggle('hot', player.aiming > 0);
    },
  };
}
