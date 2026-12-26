import { config } from './config.js';
import { city } from './data/city.js';
import { reportError, watchErrors } from './errors.js';
import { chooseLanguage, setLanguage, setMissingHandler } from './i18n/index.js';
import { load, save } from './save.js';
import { advance, createWorld } from './sim/world.js';
import { createInput, createState } from './state.js';
import { createControls } from './ui/controls.js';
import { createDebugPanel } from './ui/debug.js';
import { createScreens } from './ui/screens.js';

watchErrors(window);
setMissingHandler(reportError);

const params = new URLSearchParams(location.search);
const fromLink = params.get('lang');
const language = chooseLanguage({
  fromLink, saved: load('language'), preferred: navigator.languages,
});
if (language === fromLink) save('language', language);
setLanguage(language);

const version = document.querySelector('meta[name="version"]').content;
const portrait = matchMedia('(orientation: portrait)');
const canvas = document.getElementById('view');
const input = createInput();
const state = createState(city);
const world = createWorld(city);
const controls = createControls(input);
const qualityName = params.get('quality') === 'high' ? 'high' : 'standard';
let screen = 'start';
let view = null;
let loading = null;
let wantsPlay = false;

const screens = createScreens({
  onPlay: play,
  onPause: () => go('paused'),
  onContinue: () => go('playing'),
  onLanguage: (code) => save('language', code),
});

function go(next) {
  screen = next;
  controls.release();
  lastTime = 0;
  screens.show(next);
}

function play() {
  if (view) { go('playing'); return; }
  wantsPlay = true;
  screens.waiting(true);
  if (!loading) loadView();
}

function loadView() {
  screens.failed(false);
  loading = import('./render/index.js')
    .then(({ createView }) => createView({ canvas, city, qualityName, onProgress: screens.progress }))
    .then((created) => {
      view = created;
      // The first picture prepares all shaders, before the player starts.
      view.draw(state, 1, 0);
      screens.waiting(false);
      requestAnimationFrame(frame);
      if (wantsPlay) go('playing');
    })
    .catch((error) => {
      reportError(error?.message ?? error);
      loading = null;
      wantsPlay = false;
      screens.waiting(false);
      screens.failed(true);
    });
}

const { step } = config;
const frameTime = 1 / config.quality[qualityName].fps;
let lastTime = 0;
let left = 0;
let fps = 0;

function frame(now) {
  requestAnimationFrame(frame);
  if (screen === 'start') return;
  if (!lastTime) { lastTime = now; return; }
  const passed = (now - lastTime) / 1000;
  // Standard quality is locked to 30 pictures per second. The margin allows for timer jitter.
  if (passed < frameTime - 0.004) return;
  lastTime = now;
  fps += (1 / passed - fps) * 0.08;
  if (screen !== 'playing') return;
  left = advance(state, input, world, left + passed);
  view.draw(state, left / step, Math.min(passed, 0.1));
}

function pauseIfPlaying() {
  if (screen === 'playing') go('paused');
}

document.addEventListener('visibilitychange', () => { if (document.hidden) pauseIfPlaying(); });
window.addEventListener('pagehide', pauseIfPlaying);
portrait.addEventListener('change', () => { if (portrait.matches) pauseIfPlaying(); });
canvas.addEventListener('webglcontextlost', () => location.reload());

// Safari ignores user-scalable=no, so stop its own gestures here.
for (const type of ['gesturestart', 'dblclick', 'contextmenu', 'selectstart']) {
  document.addEventListener(type, (e) => e.preventDefault());
}
document.addEventListener('touchmove', (e) => {
  if (!e.target.closest?.('.scrolls')) e.preventDefault();
}, { passive: false });

createDebugPanel({ version, stats: () => ({ fps: fps.toFixed(0), ...view?.stats() }) });
screens.progress(0);
go('start');
loadView();

if (params.get('test') === '1') window.__game = { state, input, city, step, get view() { return view; }, go };
