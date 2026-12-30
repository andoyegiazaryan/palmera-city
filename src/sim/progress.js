// What is kept from one start of the game to the next, and how a saved copy is read. No storage here, see
// progressStore.js. Every value is checked alone, so one bad value does not throw away the rest.
import { config } from '../config.js';

export const VERSION = 1;

const isCoins = (v) => Number.isInteger(v) && v >= 0 && v <= config.coins.most;

// saved: what came out of the storage, or anything else. newer: a later game wrote it, so it must stay as it is.
// secrets: golden car, roof, tunnel, see sim/secrets.js.
export function readProgress(saved) {
  const s = saved && typeof saved === 'object' ? saved : {};
  return {
    newer: typeof s.v === 'number' && s.v > VERSION,
    coins: isCoins(s.coins) ? s.coins : 0,
    color: Number.isInteger(s.color) && s.color >= 0 && s.color < 100 ? s.color : null,
    freeColorUsed: s.freeColorUsed === true,
    secrets: [0, 1, 2].map((i) => Array.isArray(s.secrets) && s.secrets[i] === true),
    firstFight: s.firstFight === true,
  };
}

// What to write. Another window of the game may have written meanwhile, so only what this one earned or lost
// since it last looked is added to the saved coins. synced: the coins at that last look. The same for the color:
// it is written only when this window changed it.
export function mergeProgress(saved, { coins, synced, firstFight, color = null, painted = false, freeColorUsed = false, secrets = [] }) {
  const old = readProgress(saved);
  const base = isCoins(saved?.coins) ? saved.coins : synced;
  return {
    v: VERSION,
    coins: Math.max(0, Math.min(config.coins.most, base + coins - synced)),
    color: painted ? color : old.color,
    freeColorUsed: old.freeColorUsed || freeColorUsed,
    secrets: old.secrets.map((found, i) => found || secrets[i] === true),
    firstFight: old.firstFight || firstFight,
  };
}
