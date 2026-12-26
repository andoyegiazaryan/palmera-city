import { reportError, watchErrors } from './errors.js';
import { chooseLanguage, setLanguage, setMissingHandler } from './i18n/index.js';
import { load, save } from './save.js';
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
let screen = 'start';

const screens = createScreens({
  onPlay: () => go('playing'),
  onPause: () => go('paused'),
  onContinue: () => go('playing'),
  onLanguage: (code) => save('language', code),
});

function go(next) {
  screen = next;
  screens.show(next);
}

function pauseIfPlaying() {
  if (screen === 'playing') go('paused');
}

document.addEventListener('visibilitychange', () => { if (document.hidden) pauseIfPlaying(); });
window.addEventListener('pagehide', pauseIfPlaying);
portrait.addEventListener('change', () => { if (portrait.matches) pauseIfPlaying(); });

// Safari ignores user-scalable=no, so stop its own gestures here.
for (const type of ['gesturestart', 'dblclick', 'contextmenu', 'selectstart']) {
  document.addEventListener(type, (e) => e.preventDefault());
}
document.addEventListener('touchmove', (e) => {
  if (!e.target.closest?.('.scrolls')) e.preventDefault();
}, { passive: false });

createDebugPanel({ version, stats: () => ({}) });
screens.progress(1);
go('start');
