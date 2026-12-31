// The player's own aim mark: what the mark on the target looks like, the small button in the pause menu that shows
// it, and the choice that opens from it. The mark is placed and shown by ui/hud.js. Where the game aims has nothing
// to do with it.
import { COLORS, SHAPES } from '../data/aim.js';

const PICTURE = 'assets/ui/aim-drone-1.webp';        // made by tools/make-aim-picture.js

// Drawn twice: a wider dark line under the colored one, so that it is seen on a white wall and on the sky.
const mark = ({ body }) => `<svg class="aim-mark" viewBox="0 0 100 100" aria-hidden="true"><g class="edge">${body}</g><g class="line">${body}</g></svg>`;

// chosen: { shape, color }, see readAim. onChoose gets the new one, to save it.
export function createAimUi({ chosen, onChoose }) {
  const $ = (id) => document.getElementById(id);
  const panel = $('aim');
  const picture = panel.querySelector('img');
  let aim = chosen;

  const button = (box, label, key, value) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.dataset.label = label;              // screens.js writes it, in the language of the game
    el.dataset[key] = value;
    el.addEventListener('click', () => choose(key === 'shape' ? { shape: value } : { color: value }));
    box.append(el);
    return el;
  };
  const shapes = SHAPES.map((shape) => {
    const el = button($('aim-shapes'), shape.label, 'shape', shape.id);
    el.innerHTML = mark(shape);
    return el;
  });
  const colors = COLORS.map((color) => {
    const el = button($('aim-colors'), color.label, 'color', color.id);
    el.style.background = color.color;
    return el;
  });

  function show() {
    const shape = SHAPES.find((one) => one.id === aim.shape);
    const color = COLORS.find((one) => one.id === aim.color);
    // Every mark on the page takes its color from here.
    document.documentElement.style.setProperty('--aim', color.color);
    document.documentElement.style.setProperty('--aim-hot', color.hot);
    for (const id of ['target', 'aim-open', 'aim-mark']) $(id).innerHTML = mark(shape);
    for (const el of shapes) el.setAttribute('aria-pressed', String(el.dataset.shape === aim.shape));
    for (const el of colors) el.setAttribute('aria-pressed', String(el.dataset.color === aim.color));
  }

  function choose(part) {
    aim = { ...aim, ...part };
    show();
    onChoose(aim);
  }

  const close = () => { panel.hidden = true; };
  $('aim-open').addEventListener('click', () => {
    // Asked for only now: it is not part of what loads before driving.
    if (!picture.getAttribute('src')) picture.src = PICTURE;
    panel.hidden = false;
  });
  $('aim-close').addEventListener('click', close);
  show();
  return { close };
}
