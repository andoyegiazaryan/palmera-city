// What is shown on top of the picture while playing: the mark on the target (its look: ui/aim.js), the weapon in his hands,
// the police stars, the ring that fills while the police have him, the texts after an escape or a catch, the
// coins, and in a fist fight the hearts and the icon that shows where the thief is.
import { config } from '../config.js';
import { enemies, nextWeapon } from '../sim/combat.js';
import { gameSize } from './turn.js';

export function createHud() {
  const mark = document.getElementById('target');
  const place = { x: 0, y: 0, size: 0, seen: false };
  let shown = false;
  const button = document.getElementById('swap');
  const picture = button.firstElementChild;
  const fire = document.getElementById('fire');
  let weapon = null;
  let choice = false;
  let punching = false;
  let away = false;

  // Only shown when there is another weapon to take.
  function showWeapon(player, ready) {
    const more = !player.driving && !player.fist && !player.peace && nextWeapon(player.weapon, ready) !== player.weapon;
    if (more !== choice) { choice = more; button.classList.toggle('on', more); }
    if (player.fist !== punching) { punching = player.fist; fire.classList.toggle('fist', punching); }
    // After a fight there is nothing to shoot at for a moment, so there is no button.
    const peace = !player.driving && !player.fist && player.peace;
    if (peace !== away) { away = peace; fire.classList.toggle('away', away); }
    if (player.weapon === weapon) return;
    weapon = player.weapon;
    fire.classList.toggle('gun', Boolean(config.combat.weapons[weapon].gun));
    picture.src = `assets/ui/gun-${weapon}-1.webp`;
  }

  const stars = document.getElementById('stars');
  const banner = document.getElementById('banner');
  let count = 0;
  let blinking = false;
  let told = false;

  // The stars blink while the player is escaping.
  function showChaos({ chaos, time }) {
    if (chaos.stars !== count) {
      count = chaos.stars;
      stars.classList.toggle('on', count > 0);
      [...stars.children].forEach((star, i) => star.classList.toggle('earned', i < count));
    }
    if (chaos.away > 0 !== blinking) { blinking = !blinking; stars.classList.toggle('blink', blinking); }
    const tell = time - chaos.escaped < config.chaos.banner;
    if (tell !== told) { told = tell; banner.classList.toggle('on', tell); }
  }

  const alarm = document.getElementById('alarm');
  const catcher = document.getElementById('catch');
  const arc = catcher.querySelector('.arc');
  const fade = document.getElementById('fade');
  const got = document.getElementById('caught');
  let filled = 0;
  let dark = false;
  let gotYou = false;

  // The ring fills while the police have him. It empties when he drives or walks away.
  function showCaught({ chaos, time }) {
    const part = Math.min(1, chaos.grip / config.police.caught.time);
    if (part !== filled) {
      if (part > 0 !== filled > 0) {
        catcher.classList.toggle('on', part > 0);
        alarm.classList.toggle('on', part > 0);
      }
      filled = part;
      arc.style.strokeDashoffset = (100 - part * 100).toFixed(1);
      alarm.style.opacity = (0.25 + part * 0.75).toFixed(2);
    }
    if (chaos.held !== dark) { dark = chaos.held; fade.classList.toggle('on', dark); }
    const tell = time - chaos.caughtAt < config.chaos.banner;
    if (tell !== gotYou) { gotYou = tell; got.classList.toggle('on', tell); }
  }

  const purse = document.getElementById('coins');
  const number = purse.querySelector('b');
  const gain = document.getElementById('gain');
  gain.style.animationDuration = `${config.coins.fly}s`;
  // Or it would fly again when the screen comes back after a pause.
  gain.addEventListener('animationend', () => gain.removeAttribute('class'));
  let coins = null;
  let flying = -99;          // when the "+1" that is in the air started
  let fresh = 0;             // what it shows
  let move = 'b';            // the move of the last "+". a and b are the same one: the other name starts it again
  let red = -99;
  let reddened = false;

  // The number, a "+1" that flies to it, and red for a moment after a loss. Coins that come while one is in the
  // air join it, so smashing many things does not fill the screen.
  function showCoins({ coins: now, time }) {
    if (now !== coins) {
      if (coins !== null && now > coins) {
        const joins = time - flying < config.coins.fly;
        fresh = (joins ? fresh : 0) + now - coins;
        if (!joins) {
          flying = time;
          // Also after the class is gone: the browser may not have seen yet that it was.
          move = move === 'a' ? 'b' : 'a';
          gain.className = move;
        }
        gain.textContent = `+${fresh}`;
      } else if (coins !== null) red = time;
      coins = now;
      number.textContent = now;
    }
    const lost = time - red < config.coins.red;
    if (lost !== reddened) { reddened = lost; purse.classList.toggle('lost', lost); }
  }

  const hearts = document.getElementById('hearts');
  const icons = [...document.querySelectorAll('.thief-icon')];
  let life = -1;
  const head = { x: 0, y: 0, z: 0 };

  function showFight(state, view) {
    const { fight } = state;
    const player = state.players[0];
    // The hearts are only there in a fight.
    const now = fight.on || player.down >= 0 ? (player.down >= 0 ? 0 : fight.hearts) : -1;
    if (now !== life) {
      life = now;
      hearts.classList.toggle('on', now >= 0);
      [...hearts.children].forEach((heart, i) => heart.classList.toggle('full', i < now));
    }
    icons.forEach((icon, i) => {
      const thief = fight.thieves[i];
      let show = Boolean(thief?.on) && thief.mode !== 'run' && !player.driving;
      let edge = false;
      if (show) {
        const far = Math.hypot(thief.x - player.x, thief.z - player.z);
        head.x = thief.x; head.y = thief.y + 2.35; head.z = thief.z;
        view.locate(head, 1, place);
        edge = !place.seen;
        // Right in front of him it would only be in the way.
        show = edge || far > 3.5;
        if (edge) {
          // Which way he is, seen from where the player looks. A turn to the left is positive.
          const turn = Math.atan2(thief.x - player.x, thief.z - player.z) - player.view;
          place.x = gameSize().width * (0.5 - Math.sin(turn) * 0.3);
          place.y = gameSize().height * (0.38 - Math.cos(turn) * 0.2);
          icon.firstElementChild.style.transform = `rotate(${(-turn).toFixed(2)}rad)`;
        }
        // Above his head, clear of a raised fist.
        if (show) icon.style.transform = `translate(${place.x.toFixed(0)}px, ${Math.max(30, place.y - (edge ? 0 : 24)).toFixed(0)}px)`;
      }
      if (show !== icon.classList.contains('on')) icon.classList.toggle('on', show);
      if (edge !== icon.classList.contains('edge')) icon.classList.toggle('edge', edge);
    });
  }

  return {
    update(state, view, input) {
      const player = state.players[0];
      showWeapon(player, input.weapons);
      showChaos(state);
      showCaught(state);
      showCoins(state);
      showFight(state, view);
      const enemy = player.driving ? null : enemies(state)[player.target];
      const wide = enemy?.kind === 'police' ? config.aim.police : config.aim.wide;
      const seen = Boolean(enemy) && view.locate(enemy, wide, place) && place.seen;
      if (seen !== shown) { shown = seen; mark.classList.toggle('on', seen); }
      if (!seen) return;
      const size = Math.max(config.aim.least, place.size);
      mark.style.transform = `translate(${(place.x - size / 2).toFixed(1)}px, ${(place.y - size / 2).toFixed(1)}px)`;
      mark.style.width = mark.style.height = `${size.toFixed(1)}px`;
      mark.classList.toggle('hot', player.aiming > 0);
    },
  };
}
