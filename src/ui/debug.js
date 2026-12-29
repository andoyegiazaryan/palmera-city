import { lastErrors } from '../errors.js';
import { systemText } from '../homeScreen.js';
import { gameSize, turned } from './turn.js';

const HOLD_MS = 3000;

// Hold the version number for 3 seconds to open. Technical text, so it is not translated.
export function createDebugPanel({ version, stats }) {
  const label = document.getElementById('version');
  const panel = document.getElementById('debug');
  label.textContent = version;

  let hold = 0;
  let refresh = 0;
  const stop = () => clearTimeout(hold);
  const draw = () => {
    const rows = {
      version,
      system: systemText(navigator.userAgent),
      screen: `${innerWidth} x ${innerHeight} @${devicePixelRatio}`,
      game: `${gameSize().width} x ${gameSize().height}${turned() ? ', turned' : ''}`,
      ...stats(),
    };
    const lines = Object.entries(rows).map(([k, v]) => `${k}: ${v}`);
    panel.textContent = [...lines, 'errors:', ...(lastErrors().length ? lastErrors() : ['none'])].join('\n');
  };
  const toggle = () => {
    panel.hidden = !panel.hidden;
    clearInterval(refresh);
    if (!panel.hidden) { draw(); refresh = setInterval(draw, 500); }
  };

  label.addEventListener('pointerdown', () => { stop(); hold = setTimeout(toggle, HOLD_MS); });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) label.addEventListener(type, stop);
  panel.addEventListener('click', toggle);
}
