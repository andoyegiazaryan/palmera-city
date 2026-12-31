// What is kept from one start of the game to the next, and how a saved copy is read. No storage here, see
// progressStore.js. Every value is checked alone, so one bad value does not throw away the rest.
import { config } from '../config.js';
import { CHOICES, LEVELS, OWN_TYPES, PARTS, STRIPE_COLORS } from '../data/tuning.js';
import { allOf, createTuning, owns } from './tuning.js';

// 3: wheels, wing and horn. A game of an earlier version must not write over them.
export const VERSION = 3;

const isCoins = (v) => Number.isInteger(v) && v >= 0 && v <= config.coins.most;
const isChoice = (v, count) => Number.isInteger(v) && v >= 0 && v < count;

// His own car of one type. color: from a save of version 1, which had only that.
function readCar(saved, color) {
  const { on, own } = createTuning();
  for (const part of PARTS) {
    const bits = saved?.own?.[part];
    if (Number.isInteger(bits) && bits >= 0) own[part] |= bits & allOf(part);
    const choice = saved?.on?.[part] ?? (part === 'color' ? color : undefined);
    if (isChoice(choice, CHOICES[part])) {
      on[part] = choice;
      own[part] |= 1 << choice;            // what is on the car is his
    }
    // A level is only his with those below it.
    if (LEVELS.includes(part)) while (own[part] & (own[part] + 1)) own[part] |= own[part] >> 1;
  }
  if (isChoice(saved?.on?.stripeColor, STRIPE_COLORS.length)) on.stripeColor = saved.on.stripeColor;
  return { on, own };
}

// saved: what came out of the storage, or anything else. newer: a later game wrote it, so it must stay as it is.
// secrets: golden car, roof, tunnel, see sim/secrets.js. color: of his own car, or null when he never had another
// one; it is also in car, and kept here for windows that still run version 1.
export function readProgress(saved) {
  const s = saved && typeof saved === 'object' ? saved : {};
  const color = isChoice(s.color, CHOICES.color) ? s.color : null;
  const car = readCar(s.cars?.[OWN_TYPES[0]], color);
  return {
    newer: typeof s.v === 'number' && s.v > VERSION,
    coins: isCoins(s.coins) ? s.coins : 0,
    color: color === null && car.on.color === 0 ? null : car.on.color,
    freeColorUsed: s.freeColorUsed === true,
    secrets: [0, 1, 2].map((i) => Array.isArray(s.secrets) && s.secrets[i] === true),
    firstFight: s.firstFight === true,
    car,
  };
}

// What to write. Another window of the game may have written meanwhile, so only what this one earned or lost
// since it last looked is added to the saved coins. synced: the coins at that last look. The same for his car:
// a choice is written only when this window changed it (changed), and what either window bought is his. bought:
// what this window paid for since then. What the other one had paid for already is given back.
export function mergeProgress(saved, { coins, synced, firstFight, freeColorUsed = false, secrets = [], car = createTuning(), changed = [], bought = [] }) {
  const old = readProgress(saved);
  const base = isCoins(saved?.coins) ? saved.coins : synced;
  let back = 0;
  for (const paid of bought) if (owns(old.car, paid.part, paid.choice)) back += paid.price;
  const next = old.car;
  for (const part of PARTS) next.own[part] |= car.own[part];
  // With nothing in the storage, what this window knows is all there is.
  for (const part of saved && typeof saved === 'object' ? changed : Object.keys(car.on)) next.on[part] = car.on[part];
  const painted = next.own.color !== 1 || old.color !== null;
  return {
    v: VERSION,
    coins: Math.max(0, Math.min(config.coins.most, base + coins - synced + back)),
    color: painted ? next.on.color : null,
    freeColorUsed: old.freeColorUsed || freeColorUsed,
    secrets: old.secrets.map((found, i) => found || secrets[i] === true),
    firstFight: old.firstFight || firstFight,
    // Cars of types that this game does not know stay as they are.
    cars: { ...saved?.cars, [OWN_TYPES[0]]: next },
  };
}
