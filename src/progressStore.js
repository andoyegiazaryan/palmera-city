// Keeps the coins, his own car with what he bought for it, his homes, the secrets that he found, and that the first
// fight is over, on the phone. Changes are collected and written a moment later, and at once when the game goes away.
// Without storage the game plays the same.
import { config } from './config.js';
import { GARAGE } from './data/cars.js';
import { homeOf } from './data/homes.js';
import { PARTS } from './data/tuning.js';
import { load, save } from './save.js';
import { mergeProgress, readProgress } from './sim/progress.js';

const KEY = 'progress';
export const STORAGE_KEY = 'palmera-city.progress';       // as the browser sees it, see save.js
const CHOSEN = [...PARTS, 'stripeColor'];

const storage = {
  read: () => load(KEY),
  write: (value) => save(KEY, value),
  later: (run, ms) => setTimeout(run, ms),
  cancel: (timer) => clearTimeout(timer),
};

export function createProgressStore(state, io = storage) {
  let synced = 0;                 // the coins as they were last read or written
  let fought = false;             // the storage knows that the first fight is over
  let kept = null;                // his car as it was last read or written
  let found = [];                 // the secrets as they were last read or written
  let slept = 0;                  // how often he had slept at the last write
  let failed = false;             // the last write did not work: then it waits for the timer
  let timer = null;
  const over = () => state.fight.before || state.fight.won + state.fight.lost > 0;
  const newSecret = () => state.secrets.some((here, i) => here && !found[i]);
  const newHome = () => state.home.paid.length > 0 || state.home.slept !== slept;
  const rechosen = () => CHOSEN.filter((part) => state.tuning.on[part] !== kept.on[part]);
  const newCar = () => CHOSEN.some((part) => state.tuning.on[part] !== kept.on[part] || state.tuning.own[part] !== kept.own[part]);

  // His own car wears what is chosen for it. In the garage it shows what he is trying, see sim/garage.js.
  function dress() {
    const { garage } = state;
    if (garage.phase === 'off' || garage.car !== 0) state.cars[0].paint = GARAGE[state.tuning.on.color];
  }

  function take({ on, own }) {
    Object.assign(state.tuning.on, on);
    Object.assign(state.tuning.own, own);
    dress();
  }

  // Once, before the game starts.
  function restore() {
    const progress = readProgress(io.read());
    state.coins = synced = progress.coins;
    state.fight.before = fought = progress.firstFight;
    state.freeColorUsed = progress.freeColorUsed;
    state.secrets = [...progress.secrets];
    found = progress.secrets;
    take(progress.car);
    kept = progress.car;
    state.home.owned = [...progress.homes];
    state.home.bed = progress.bed;
    if (progress.bed) startAt(homeOf(progress.bed));
  }

  // He slept there: the game starts in his car outside its door.
  function startAt({ cars }) {
    const car = state.cars[0];
    const { x, z, heading } = cars[0];
    Object.assign(car, { x, z, heading });
    Object.assign(car.prev, { x, z, heading });
  }

  function write() {
    if (timer !== null) { io.cancel(timer); timer = null; }
    const saved = io.read();
    if (readProgress(saved).newer) { failed = true; return; }
    const { on, own, bought } = state.tuning;
    const { owned, paid } = state.home;
    const next = mergeProgress(saved, {
      coins: state.coins, synced, firstFight: over(), freeColorUsed: state.freeColorUsed, secrets: state.secrets,
      car: { on, own }, changed: rechosen(), bought, homes: owned, paid, bed: state.home.slept !== slept ? state.home.bed : undefined,
    });
    const car = readProgress(next).car;
    // Only what is new is written: an older save stays as it is until there is something to add.
    const same = saved !== null && JSON.stringify(next) === JSON.stringify(mergeProgress(saved, { coins: 0, synced: 0, firstFight: false }));
    const nothing = saved === null && next.coins === 0 && !next.firstFight && next.color === null && !next.secrets.includes(true) && !newCar() && !next.homes.length;
    const written = same || nothing || io.write(next);
    failed = !written;
    // When it could not be written, what was earned stays to be added the next time.
    synced = written ? next.coins : next.coins - (state.coins - synced);
    state.coins = next.coins;
    if (next.firstFight) state.fight.before = true;
    state.freeColorUsed = next.freeColorUsed;
    state.secrets = [...next.secrets];
    take(car);
    const { homes, bed } = readProgress(next);
    state.home.owned = homes;
    state.home.bed = bed;
    if (!written) return;
    slept = state.home.slept;
    paid.length = 0;
    found = next.secrets;
    fought = next.firstFight;
    kept = readProgress(next).car;
    bought.length = 0;
  }

  // After every picture: is there something that is not written yet? Something new for his car is written at once,
  // unless the phone has just refused: it is not asked again in every picture.
  function changed() {
    const car = newCar();
    const secret = newSecret() || newHome();
    if ((car || secret) && !failed) { write(); return; }
    if (timer === null && (car || secret || state.coins !== synced || (!fought && over()))) timer = io.later(write, config.coins.saveAfter * 1000);
  }

  return { restore, write, changed };
}
