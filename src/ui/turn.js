// The turned picture. On an upright phone style.css turns the whole page by 90 degrees, so the game is always wider
// than high: its top is at the right edge of the phone, its left at the top of the phone. Turned to the left, as
// most people turn a phone, it is then the right way up, also with the rotation lock on.
// Everything that needs a position or a size on the screen asks here, in the game's own coordinates.

const upright = matchMedia('(orientation: portrait)');          // the same question as in style.css
const size = { width: 0, height: 0 };
const listeners = [];
let last = '';

// The page is the game: its own width and height, turned or not.
function measure() {
  size.width = document.body.clientWidth;
  size.height = document.body.clientHeight;
  const now = `${size.width} ${size.height} ${window.devicePixelRatio}`;
  if (now === last) return;
  last = now;
  listeners.forEach((listener) => listener());
}
measure();
window.addEventListener('resize', measure);
new ResizeObserver(measure).observe(document.body);              // a phone may tell its new size late

export const turned = () => upright.matches;

// The size of the game in CSS pixels. Always the same object, so it can be asked for in every picture.
export const gameSize = () => size;

// Where a finger or the mouse is, in the game. event: with clientX and clientY, which count from the upright phone.
export function gamePoint({ clientX, clientY }) {
  return upright.matches ? { x: clientY, y: size.height - clientX } : { x: clientX, y: clientY };
}

// Called when the game gets another size. Turning a phone does not always change it.
export const onResize = (listener) => { listeners.push(listener); };

// Called when the picture is turned or turned back.
export const onTurn = (listener) => { upright.addEventListener('change', listener); };
