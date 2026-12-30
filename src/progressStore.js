// Keeps the coins, the color of his car, the secrets that he found, and that the first fight is over, on the phone.
// Changes are collected and written a moment later, and at once when the game goes away. Without storage the game
// plays the same.
import { config } from './config.js';
import { GARAGE } from './data/cars.js';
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
  let colored = null;             // the color as it was last read or written
  let kept = [];                  // the secrets as they were last read or written
  let failed = false;             // the last write did not work: then it waits for the timer
  let timer = null;
  const over = () => state.fight.before || state.fight.won + state.fight.lost > 0;
  const newSecret = () => state.secrets.some((found, i) => found && !kept[i]);

  // Once, before the game starts.
  function restore() {
    const progress = readProgress(io.read());
    state.coins = synced = progress.coins;
    state.fight.before = fought = progress.firstFight;
    state.freeColorUsed = progress.freeColorUsed;
    state.secrets = [...progress.secrets];
    kept = progress.secrets;
    state.color = colored = GARAGE[progress.color] === undefined ? null : progress.color;
    if (state.color !== null) state.cars[0].paint = GARAGE[state.color];
  }

  function write() {
    if (timer !== null) { io.cancel(timer); timer = null; }
    const saved = io.read();
    if (readProgress(saved).newer) { failed = true; return; }
    const next = mergeProgress(saved, { coins: state.coins, synced, firstFight: over(), color: state.color, painted: state.color !== colored, freeColorUsed: state.freeColorUsed, secrets: state.secrets });
    const same = saved?.v === VERSION && saved.coins === next.coins && saved.firstFight === next.firstFight && saved.color === next.color && saved.freeColorUsed === next.freeColorUsed && next.secrets.every((found, i) => saved.secrets?.[i] === found);
    const nothing = saved === null && next.coins === 0 && !next.firstFight && next.color === null && !next.secrets.includes(true);
    const written = same || nothing || io.write(next);
    failed = !written;
    // When it could not be written, what was earned stays to be added the next time.
    synced = written ? next.coins : next.coins - (state.coins - synced);
    state.coins = next.coins;
    if (next.firstFight) state.fight.before = true;
    state.freeColorUsed = next.freeColorUsed;
    state.secrets = [...next.secrets];
    if (written) {
      kept = next.secrets;
      fought = next.firstFight;
      state.color = colored = GARAGE[next.color] === undefined ? null : next.color;
    }
  }

  // After every picture: is there something that is not written yet? A new color is written at once, unless the
  // phone has just refused: it is not asked again in every picture.
  function changed() {
    const recolored = state.color !== colored;
    const found = newSecret();
    if ((recolored || found) && !failed) { write(); return; }
    if (timer === null && (recolored || found || state.coins !== synced || (!fought && over()))) timer = io.later(write, config.coins.saveAfter * 1000);
  }

  return { restore, write, changed };
}
