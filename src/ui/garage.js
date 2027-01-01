// The screen of the garage: the paint can instead of the button to get out, and inside the icons of what can be
// changed, the choices, a green check that buys, a red cross that leaves, and the price. Another car than his own
// has only the eight colors it always had. Taps are counted into input, see sim/garage.js.
import { config } from '../config.js';
import { GARAGE, PAINTS } from '../data/cars.js';
import { PARTS, STRIPE_COLORS, WING_TYPES } from '../data/tuning.js';
import { t } from '../i18n/index.js';
import { inGarage, priceOf } from '../sim/garage.js';
import { tuningOf } from '../sim/owncars.js';
import { canHave, owns, priceOfChoice } from '../sim/tuning.js';

// PAINTS are light values; the screen wants them brighter.
const onScreen = (color) => `rgb(${color.map((v) => Math.round(255 * v ** (1 / 2.2))).join(' ')})`;
const OTHER = 8;                  // colors for a car that is not his own
// The names of the colors, in the order of GARAGE and of STRIPE_COLORS.
const COLORS = ['colorRed', 'colorOrange', 'colorYellow', 'colorGreen', 'colorBlue', 'colorPurple', 'colorWhite', 'colorBlack',
  'colorPink', 'colorBordeaux', 'colorBronze', 'colorTurquoise', 'colorLightBlue', 'colorNavy', 'colorSilver', 'colorGray'];
const TONES = ['colorWhite', 'colorBlack', 'colorRed', 'colorYellow', 'colorBlue', 'colorGreen', 'colorOrange', 'colorSilver'];

function circle(box, color, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.style.background = onScreen(color);
  button.dataset.label = label;              // screens.js writes it, in the language of the game
  box.append(button);
}

// controls: lets go of the pedals when they disappear.
export function createGarageUi(input, controls) {
  const $ = (id) => document.getElementById(id);
  const panel = $('garage');
  const buy = $('buy');
  const price = $('price');
  const number = price.querySelector('b');
  const exit = $('exit');
  const leave = $('leave');
  GARAGE.forEach((paint, i) => circle($('colors'), PAINTS[paint], COLORS[i]));
  STRIPE_COLORS.forEach((color, i) => circle($('tones'), color, TONES[i]));
  const icons = [...$('parts').children];
  const boxes = PARTS.map((part) => panel.querySelector(`#choices [data-part="${part}"]`));
  const choices = boxes.map((box) => [...box.firstElementChild.children]);
  const tones = [...$('tones').children];
  icons.forEach((button, i) => button.addEventListener('click', () => { input.part = i; input.parts++; }));
  choices.forEach((list) => list.forEach((button, i) => button.addEventListener('click', () => { input.pick = i; input.picks++; })));
  tones.forEach((button, i) => button.addEventListener('click', () => { input.tone = i; input.tones++; }));
  buy.addEventListener('click', () => { input.buys++; });
  leave.addEventListener('click', () => { input.leaves++; });

  // The pictures of the wheels load when the garage shows his own car for the first time.
  const pictures = [...panel.querySelectorAll('img[data-src]')];
  let loaded = false;

  let ready = false;
  let away = false;
  let open = false;
  let refused = 0;
  // What the screen shows now.
  const shown = { part: -1, pick: -1, picks: -1, tones: -1, parts: -1, bought: -1, coins: -1, mine: false };

  function changed(state) {
    const g = state.garage;
    const now = shown.part !== g.part || shown.pick !== g.pick || shown.picks !== g.picks || shown.tones !== g.tones || shown.parts !== g.parts || shown.bought !== g.bought || shown.coins !== state.coins || shown.mine !== g.mine;
    if (now) Object.assign(shown, { part: g.part, pick: g.pick, picks: g.picks, tones: g.tones, parts: g.parts, bought: g.bought, coins: state.coins, mine: g.mine });
    return now;
  }

  function draw(state) {
    const g = state.garage;
    const { freeColorUsed, coins } = state;
    const part = PARTS[g.part];
    const car = state.cars[g.car];
    const tuning = g.mine ? tuningOf(state, car) : null;
    panel.style.setProperty('--car', onScreen(PAINTS[car.paint]));
    panel.style.setProperty('--tone', onScreen(STRIPE_COLORS[g.draft.stripeColor]));
    $('parts').hidden = !g.mine;
    // After he has bought something here, leaving is driving out: what is bought stays.
    const done = g.mine && g.bought > g.since;
    leave.classList.toggle('done', done);
    leave.dataset.label = done ? 'driveOut' : 'close';
    leave.setAttribute('aria-label', t(leave.dataset.label));
    icons.forEach((button, i) => {
      // No rear wing fits the other cars.
      button.hidden = PARTS[i] === 'wing' && !WING_TYPES.includes(car.type);
      button.setAttribute('aria-pressed', String(i === g.part));
    });
    boxes.forEach((box, i) => box.classList.toggle('on', i === g.part));
    choices[g.part].forEach((button, i) => {
      button.hidden = !g.mine && i >= OTHER;
      button.setAttribute('aria-pressed', String(i === (g.mine ? g.draft[part] : g.pick)));
      const his = g.mine && owns(tuning, part, i);
      button.classList.toggle('own', his);
      button.classList.toggle('try', g.mine && !his && i === g.draft[part]);
      button.classList.toggle('locked', g.mine && !canHave(tuning, part, i));
    });
    tones.forEach((button, i) => button.setAttribute('aria-pressed', String(Boolean(g.draft.stripes) && i === g.draft.stripeColor)));
    // His own car: the price of what it shows, or a check when that is his already. Another car: as ever.
    let cost;
    let paid = false;
    if (g.mine) {
      paid = owns(tuning, part, g.draft[part]);
      cost = priceOfChoice(tuning, part, g.draft[part], freeColorUsed);
    } else cost = g.pick < 0 ? (freeColorUsed ? config.garage.prices.color : 0) : priceOf(state);
    number.textContent = cost;
    price.classList.toggle('own', paid);
    buy.classList.toggle('off', cost > coins || (!g.mine && g.pick < 0));
  }

  return function update(state) {
    const g = state.garage;
    if (g.ready !== ready) { ready = g.ready; exit.classList.toggle('paint', ready); }
    if (inGarage(state) !== away) {
      away = !away;
      document.body.classList.toggle('in-garage', away);
      controls.release();
    }
    if ((g.phase === 'choose') !== open) { open = !open; panel.classList.toggle('on', open); shown.part = -1; }
    if (!open) { refused = g.refused; return; }
    if (g.mine && !loaded) {
      loaded = true;
      for (const img of pictures) img.src = img.dataset.src;
    }
    if (changed(state)) draw(state);
    // Too few coins, or a level too high: the price shakes. a and b are the same move: the other name starts it again.
    if (g.refused !== refused) {
      refused = g.refused;
      price.classList.toggle('a', !price.classList.contains('a'));
      price.classList.toggle('b', !price.classList.contains('a'));
    }
  };
}
