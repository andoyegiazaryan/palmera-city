import { config } from './config.js';
import { createDownloads } from './download.js';
import { readAim } from './data/aim.js';
import { city } from './data/city.js';
import { PEOPLE } from './data/people.js';
import { reportError, watchErrors } from './errors.js';
import { SOURCES, VENDOR } from './files.js';
import { chooseLanguage, setLanguage, setMissingHandler } from './i18n/index.js';
import { createProgressStore, STORAGE_KEY } from './progressStore.js';
import { createQuality } from './quality.js';
import { createSound } from './render/sound.js';
import { load, save } from './save.js';
import { advance, createWorld } from './sim/world.js';
import { createInput, createState } from './state.js';
import { createAimUi } from './ui/aim.js';
import { createControls } from './ui/controls.js';
import { createDebugPanel } from './ui/debug.js';
import { createHomeGuide } from './ui/homeGuide.js';
import { createHomeUi } from './ui/home.js';
import { createGarageUi } from './ui/garage.js';
import { createHud } from './ui/hud.js';
import { createMap } from './ui/map.js';
import { createPhone } from './ui/phone.js';
import { createMissionUi } from './ui/mission.js';
import { createSecretsUi } from './ui/secrets.js';
import { createScreens } from './ui/screens.js';
import { onResize, onTurn } from './ui/turn.js';
import { checkForUpdate } from './update.js';

watchErrors(window);
setMissingHandler(reportError);

const params = new URLSearchParams(location.search);
const fromLink = params.get('lang');
const language = chooseLanguage({
  fromLink, saved: load('language'), preferred: navigator.languages,
});
if (language === fromLink) save('language', language);
setLanguage(language);

const SETTINGS = ['auto', 'standard', 'high'];
const version = document.querySelector('meta[name="version"]').content;
const canvas = document.getElementById('view');
const input = createInput();
const state = createState(city);
const world = createWorld(city);
const controls = createControls(input);
const sound = createSound();
const progress = createProgressStore(state, undefined, world);
progress.restore();                                  // before the first picture and the first sound
const map = createMap(city);
const hud = createHud();
const garageUi = createGarageUi(input, controls);
const phone = createPhone({ state, sound, open: () => go('phone'), close: () => go('playing') });      // codes, see sim/cheats.js
const missionUi = createMissionUi();
const secretsUi = createSecretsUi();
const homeUi = createHomeUi();
// For tests: ?traffic=0&people=0&drones=0&police=0
const traffic = params.get('test') === '1' && params.has('traffic') ? Number(params.get('traffic')) : null;
const people = params.get('test') === '1' && params.has('people') ? Number(params.get('people')) : null;
const drones = params.get('test') === '1' && params.has('drones') ? Number(params.get('drones')) : 1;
const police = params.get('test') === '1' && params.has('police') ? Number(params.get('police')) : config.police.cars.at(-1);
const thieves = params.get('test') === '1' && params.has('thieves') ? Number(params.get('thieves')) : null;
// For tests: ?stall=4&refused=2 make the waits short.
const wait = (name) => (params.get('test') === '1' && params.has(name) ? Number(params.get(name)) : config.load[name]);
const downloads = createDownloads({ stall: wait('stall'), refused: wait('refused'), most: config.load.most });
const savedQuality = params.get('quality') ?? load('quality');
const quality = createQuality('auto');
const savedPerson = load('person');
let person = PEOPLE.some((p) => p.id === savedPerson) ? savedPerson : PEOPLE[0].id;
let weapon = load('weapon');
if (Object.hasOwn(config.combat.weapons, weapon)) state.players[0].weapon = weapon;
let screen = 'start';
let view = null;
let loading = null;
let wantsPlay = false;
let lastTime = 0;
let left = 0;
let fps = 0;

// Before the screens, so that they write the names of its buttons too.
const aimUi = createAimUi({ chosen: readAim(load('aim')), onChoose: (aim) => save('aim', aim) });
// Before the screens, so that they write its texts too. Reading it, he is not thrown into the game.
const guide = createHomeGuide({
  onOpen: () => { wantsPlay = false; screens.waiting(false); },
});
// Chrome on Android offers to install the game. The offer is kept for the button in the guide.
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); guide.offer(e); });
window.addEventListener('appinstalled', () => guide.offer(null));

const screens = createScreens({
  onPlay: play,
  onPause: () => go('paused'),
  onContinue: () => go('playing'),
  onLanguage: (code) => save('language', code),
  onQuality: (setting) => { save('quality', setting); setQuality(setting); },
  onSound: (on) => { save('sound', on); sound.setOn(on); },
  onPerson: choosePerson,
  onUpdate: reload,
});
screens.person(person);
sound.setOn(load('sound', true));
screens.sound(load('sound', true));
setQuality(SETTINGS.includes(savedQuality) ? savedQuality : 'auto');

// Nothing that was just earned may get lost on the way.
function reload() {
  progress.write();
  location.reload();
}

function setQuality(setting) {
  Object.defineProperties(quality, Object.getOwnPropertyDescriptors(createQuality(setting)));
  screens.quality(setting);
  view?.applyQuality();
  if (view && screen === 'paused') view.draw(state, 1, 0);
}

function choosePerson(id) {
  if (id === person) return;
  person = id;
  save('person', id);
  screens.person(id);
  // Before the city is loaded, the choice is used when it is ready.
  view?.setPerson(id).then(() => { if (screen !== 'playing') view.draw(state, 1, 0); }).catch((error) => reportError(error?.message ?? error));
}

function go(next) {
  screen = next;
  controls.release();
  aimUi.close();
  lastTime = 0;
  if (next === 'playing') sound.start();
  else {
    // On the phone all is quiet but its keys.
    if (next === 'phone') sound.hush(); else sound.pause();
    progress.write();
  }
  screens.show(next);
  if (next === 'paused') map.full(state);
}

function play() {
  sound.start();                                       // the tap unlocks sound, even while loading
  if (view) { go('playing'); return; }
  sound.pause();
  wantsPlay = true;
  screens.waiting(true);
  if (!loading) loadView();
}

// The view's modules go through the downloads first, so that one that stops coming is asked for again. After that
// the browser has them.
let modules = null;
async function importView() {
  if (!modules) {
    const addresses = [...SOURCES.map((file) => new URL(file, import.meta.url).href), ...VENDOR.map((file) => new URL(file, document.baseURI).href)];
    await Promise.all(addresses.map((address) => downloads.get(address)));
    addresses.forEach(downloads.release);
    modules = addresses.length;
  }
  return import('./render/index.js');
}

function loadView() {
  const first = person;
  screens.failed(false);
  loading = importView()
    .then(({ createView }) => createView({ canvas, city, world, state, quality, person: first, downloads, onProgress: screens.progress }))
    .then((created) => {
      view = created;
      if (person !== first) view.setPerson(person).catch((error) => reportError(error?.message ?? error));
      // The first picture prepares all shaders, before the player starts.
      view.draw(state, 1, 0);
      // A new size empties the picture. While the game stands still it is drawn again, and so is the full map.
      onResize(() => {
        if (screen !== 'playing') view.draw(state, 1, 0);
        if (screen === 'paused') map.full(state);
      });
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

function frame(now) {
  requestAnimationFrame(frame);
  if (screen !== 'playing') return;
  if (!lastTime) { lastTime = now; return; }
  const passed = (now - lastTime) / 1000;
  // The margin allows for timer jitter.
  if (passed < 1 / quality.fps - 0.004) return;
  lastTime = now;
  fps += (1 / passed - fps) * 0.08;
  useLevel();
  left = advance(state, input, world, left + passed);
  controls.setMode(state.players[0]);
  view.draw(state, left / config.step, Math.min(passed, 0.1));
  map.update(state, passed);
  hud.update(state, view, input);
  garageUi(state);
  phone();
  missionUi(state, view, passed);
  secretsUi(state);
  homeUi(state);
  sound.update(state, input, view.camera);
  if (quality.frame(passed)) view.applyQuality();
  progress.changed();
}

// How much traffic there is depends on the quality level. Only cars that are loaded can come.
// With stars there is a little less of it, so the police fit in.
function useLevel() {
  const level = config.quality[quality.level];
  if (state.players[0].weapon !== weapon) { ({ weapon } = state.players[0]); save('weapon', weapon); }
  const { stars } = state.chaos;
  const busy = stars ? level.chase : level;
  // Police and traffic together are not too many cars: the more police, the less traffic.
  input.cars = traffic ?? (stars ? Math.min(busy.traffic, busy.cars - Math.min(police, config.police.cars[stars - 1])) : busy.traffic);
  input.most = level.chase.cars;
  input.types = busy.types;
  input.models = view.fleet.ready;
  input.people = people ?? busy.people;
  input.police = view.fleet.ready.police ? police : 0;
  input.policeDrones = police && view.drones.ready ? config.police.drones.at(-1) : 0;
  input.looks = view.crowd.ready;
  input.weapons = view.gun.weapons;
  input.drones = view.drones.ready ? drones : 0;
  input.thieves = view.thief.ready ? thieves ?? level.thieves : 0;
  input.rooms = view.homes.ready;
}

// Also from the phone: nothing keeps him on it.
function pauseIfPlaying() {
  if (screen === 'playing' || screen === 'phone') go('paused');
}

async function lookForUpdate() {
  if (version !== 'dev' && await checkForUpdate(version)) screens.update(true);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseIfPlaying();
  else lookForUpdate();
  progress.write();                                  // hidden: keep it. Seen again: another window may have played
});
window.addEventListener('pagehide', () => { pauseIfPlaying(); progress.write(); });
window.addEventListener('storage', (e) => { if (e.key === STORAGE_KEY) progress.write(); });
// Once, after the first tap: please do not throw the saved game away. Nothing changes when the answer is no.
document.addEventListener('pointerup', () => { navigator.storage?.persist?.()?.catch(() => {}); }, { once: true });
// Turning the phone does not stop the game. The buttons move under the thumbs, so they are let go of.
onTurn(() => controls.release());
canvas.addEventListener('webglcontextlost', reload);

// Safari ignores user-scalable=no, so stop its own gestures here.
// A link that could not be copied can still be selected by hand.
const selectable = (node) => (node.closest ? node : node.parentElement)?.closest('.selectable');
for (const type of ['gesturestart', 'dblclick', 'contextmenu', 'selectstart']) {
  document.addEventListener(type, (e) => { if (!selectable(e.target)) e.preventDefault(); });
}
document.addEventListener('touchmove', (e) => {
  if (!e.target.closest?.('.scrolls')) e.preventDefault();
}, { passive: false });

createDebugPanel({ version, stats: () => ({ fps: fps.toFixed(0), ...view?.stats(), setting: quality.setting + (quality.trial ? ' (measuring)' : '') }) });
screens.progress(0);
go('start');
loadView();
lookForUpdate();

if (params.get('test') === '1') window.__game = { state, input, city, quality, step: config.step, get view() { return view; }, go, sound };
