// The screen of the garage: the paint can instead of the button to get out, and inside eight color circles,
// a green check that buys, a red cross that leaves, and the price. Taps are counted into input, see sim/garage.js.
import { config } from '../config.js';
import { GARAGE, PAINTS } from '../data/cars.js';
import { inGarage, priceOf } from '../sim/garage.js';

// PAINTS are light values; the screen wants them brighter.
const onScreen = (color) => `rgb(${color.map((v) => Math.round(255 * v ** (1 / 2.2))).join(' ')})`;

// controls: lets go of the pedals when they disappear.
export function createGarageUi(input, controls) {
  const $ = (id) => document.getElementById(id);
  const panel = $('garage');
  const buy = $('buy');
  const price = $('price');
  const number = price.querySelector('b');
  const exit = $('exit');
  const circles = GARAGE.map((paint, i) => {
    const circle = document.createElement('button');
    circle.type = 'button';
    circle.style.background = onScreen(PAINTS[paint]);
    circle.setAttribute('aria-label', String(i + 1));
    circle.addEventListener('click', () => { input.pick = i; input.picks++; });
    $('colors').append(circle);
    return circle;
  });
  buy.addEventListener('click', () => { input.buys++; });
  $('leave').addEventListener('click', () => { input.leaves++; });

  let ready = false;
  let away = false;
  let open = false;
  let shown = '';
  let refused = 0;

  return function update(state) {
    const g = state.garage;
    if (g.ready !== ready) { ready = g.ready; exit.classList.toggle('paint', ready); }
    if (inGarage(state) !== away) {
      away = !away;
      document.body.classList.toggle('in-garage', away);
      controls.release();
    }
    if ((g.phase === 'choose') !== open) { open = !open; panel.classList.toggle('on', open); }
    if (!open) { refused = g.refused; return; }
    const cost = g.pick < 0 ? (state.freeColorUsed ? config.garage.price : 0) : priceOf(state);
    const can = g.pick >= 0 && cost <= state.coins;
    const now = `${g.pick} ${cost} ${can}`;
    if (now !== shown) {
      shown = now;
      circles.forEach((circle, i) => circle.setAttribute('aria-pressed', String(i === g.pick)));
      number.textContent = cost;
      buy.classList.toggle('off', !can);
    }
    // Too few coins: the coin shakes. a and b are the same move: the other name starts it again.
    if (g.refused !== refused) {
      refused = g.refused;
      price.className = price.className === 'a' ? 'b' : 'a';
    }
  };
}
