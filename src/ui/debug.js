import { lastErrors } from '../errors.js';

const HOLD_MS = 3000;

function iosVersion() {
  const m = navigator.userAgent.match(/OS (\d+[_\d]*) like Mac/);
  const safari = navigator.userAgent.match(/Version\/([\d.]+)/);
  return `iOS ${m ? m[1].replaceAll('_', '.') : '-'}, Safari ${safari ? safari[1] : '-'}`;
}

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
      system: iosVersion(),
      screen: `${innerWidth} x ${innerHeight} @${devicePixelRatio}`,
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
