// Keeps the coins, and that the first fight is over, on the phone. Changes are collected and written a moment
// later, and at once when the game goes away. Without storage the game plays the same.
import { config } from './config.js';
import { load, save } from './save.js';
import { mergeProgress, readProgress, VERSION } from './sim/progress.js';

const KEY = 'progress';
export const STORAGE_KEY = 'palmera-city.progress';       // as the browser sees it, see save.js

const storage = {
  read: () => load(KEY),
  write: (value) => save(KEY, value),
  later: (run, ms) => setTimeout(run, ms),
  cancel: (timer) => clearTimeout(timer),
};

export function createProgressStore(state, io = storage) {
  let synced = 0;                 // the coins as they were last read or written
  let fought = false;             // the storage knows that the first fight is over
  let timer = null;
  const over = () => state.fight.before || state.fight.won + state.fight.lost > 0;

  // Once, before the game starts.
  function restore() {
    const progress = readProgress(io.read());
    state.coins = synced = progress.coins;
    state.fight.before = fought = progress.firstFight;
  }

  function write() {
    if (timer !== null) { io.cancel(timer); timer = null; }
    const saved = io.read();
    if (readProgress(saved).newer) return;
    const next = mergeProgress(saved, { coins: state.coins, synced, firstFight: over() });
    const same = saved?.v === VERSION && saved.coins === next.coins && saved.firstFight === next.firstFight;
    const nothing = saved === null && next.coins === 0 && !next.firstFight;
    const written = same || nothing || io.write(next);
    // When it could not be written, what was earned stays to be added the next time.
    synced = written ? next.coins : next.coins - (state.coins - synced);
    state.coins = next.coins;
    if (next.firstFight) state.fight.before = true;
    if (written) fought = next.firstFight;
  }

  // After every picture: is there something that is not written yet?
  function changed() {
    if (timer === null && (state.coins !== synced || (!fought && over()))) timer = io.later(write, config.coins.saveAfter * 1000);
  }

  return { restore, write, changed };
}
