// What a home shows on screen, see sim/home.js: the icon on the action button, the price beside it (it shakes when
// the coins are not enough), the dark when he goes in or out and the moon at night, the waiting sign, the happy
// moment after buying, and the two pictures at the wardrobe (screens.js fills them).
import { config } from '../config.js';
import { homeOf } from '../data/homes.js';
import { atHome } from '../sim/home.js';

const CHEER = 3;                         // seconds the happy moment is shown

export function createHomeUi() {
  const $ = (id) => document.getElementById(id);
  const action = $('action');
  const tag = $('home-price');
  const price = tag.querySelector('b');
  const dark = $('home-dark');
  const wait = $('home-wait');
  const yay = $('home-yay');
  const wardrobe = $('wardrobe');
  const shown = { button: '', price: -1, poor: false, dark: false, night: false, waiting: false, yay: false, choosing: false, inside: false };
  let bought = 0;
  let cheered = -99;
  let refused = 0;

  function set(name, value, apply) {
    if (shown[name] === value) return;
    shown[name] = value;
    apply(value);
  }

  return function update(state) {
    const h = state.home;
    set('button', h.button ?? '', (value) => { if (value) action.dataset.home = value; else delete action.dataset.home; });
    const cost = h.button === 'buy' ? homeOf(h.at).price : 0;
    set('price', cost, (value) => {
      tag.classList.toggle('on', value > 0);
      if (value > 0) price.textContent = value;
    });
    set('poor', cost > state.coins, (value) => tag.classList.toggle('poor', value));
    if (h.refused !== refused) {
      refused = h.refused;
      tag.classList.toggle('a', !tag.classList.contains('a'));
      tag.classList.toggle('b', !tag.classList.contains('a'));
    }
    if (h.bought > bought) { bought = h.bought; cheered = state.time; yay.classList.toggle('car', Boolean(h.at && homeOf(h.at).car)); }
    set('yay', state.time - cheered < CHEER, (value) => yay.classList.toggle('on', value));

    // Dark while he goes through the door, and for the night. It comes off again before the night is over.
    const night = h.phase === 'sleep' && h.t < config.home.sleep - config.home.fade;
    set('dark', h.phase === 'in' || h.phase === 'out' || night, (value) => dark.classList.toggle('on', value));
    set('night', h.phase === 'sleep', (value) => dark.classList.toggle('night', value));
    set('waiting', h.phase === 'wait', (value) => wait.classList.toggle('on', value));
    set('choosing', h.choosing, (value) => wardrobe.classList.toggle('on', value));
    set('inside', atHome(state), (value) => document.body.classList.toggle('at-home', value));
  };
}
