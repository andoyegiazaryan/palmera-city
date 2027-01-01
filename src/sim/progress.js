// What is kept from one start of the game to the next, and how a saved copy is read. No storage here, see
// progressStore.js. Every value is checked alone, so one bad value does not throw away the rest.
import { config } from '../config.js';
import { HOMES } from '../data/homes.js';
import { CHOICES, LEVELS, OWN_TYPES, PARTS, STRIPE_COLORS } from '../data/tuning.js';
import { allOf, createTuning, owns } from './tuning.js';

// 4: the homes that he bought, and in which one he sleeps. 5: the cars that came with homes, which car he drove
// last, and that a pizza was delivered. A game of an earlier version must not write over them.
export const VERSION = 5;

// The cars besides the sports car, which has its own rules for old saves.
const MORE = OWN_TYPES.slice(1);

const isCoins = (v) => Number.isInteger(v) && v >= 0 && v <= config.coins.most;
const isChoice = (v, count) => Number.isInteger(v) && v >= 0 && v < count;
const strings = (v) => (Array.isArray(v) ? v.filter((s) => typeof s === 'string') : []);

// His own car of one type. color: from a save of version 1, which had only that.
function readCar(saved, type, color) {
  const { on, own } = createTuning(type);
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

// His cars, the last driven first: every type once.
const order = (list) => [...new Set([...strings(list).filter((type) => OWN_TYPES.includes(type)), OWN_TYPES[0]])];

// saved: what came out of the storage, or anything else. newer: a later game wrote it, so it must stay as it is.
// secrets: golden car, roof, tunnel, see sim/secrets.js. color: of his sports car, or null when he never had another
// one; it is also in car, and kept here for windows that still run version 1. more: his other cars, by type.
// homes: the ids that this game knows. bed: the home where the next start is, or null. last: see order().
export function readProgress(saved) {
  const s = saved && typeof saved === 'object' ? saved : {};
  const color = isChoice(s.color, CHOICES.color) ? s.color : null;
  const car = readCar(s.cars?.[OWN_TYPES[0]], OWN_TYPES[0], color);
  const homes = HOMES.map((home) => home.id).filter((id) => strings(s.homes).includes(id));
  return {
    newer: typeof s.v === 'number' && s.v > VERSION,
    coins: isCoins(s.coins) ? s.coins : 0,
    color: color === null && car.on.color === 0 ? null : car.on.color,
    freeColorUsed: s.freeColorUsed === true,
    secrets: [0, 1, 2].map((i) => Array.isArray(s.secrets) && s.secrets[i] === true),
    firstFight: s.firstFight === true,
    car,
    more: Object.fromEntries(MORE.map((type) => [type, readCar(s.cars?.[type], type)])),
    homes,
    bed: homes.includes(s.bed) ? s.bed : null,
    last: order(s.last),
    pizza: s.pizza === true,
  };
}

// One car, from what is saved and what this window has. changed: the choices that this window changed.
function mergeCar(next, car, changed, everything) {
  for (const part of PARTS) next.own[part] |= car.own[part];
  // With nothing in the storage, what this window knows is all there is.
  for (const part of everything ? Object.keys(car.on) : changed) next.on[part] = car.on[part];
  return next;
}

// What to write. Another window of the game may have written meanwhile, so only what this one earned or lost
// since it last looked is added to the saved coins. synced: the coins at that last look. The same for his cars:
// a choice is written only when this window changed it (changed), and what either window bought is his. bought:
// what this window paid for since then. What the other one had paid for already is given back. homes and paid: the
// same for homes. bed: only when this window has slept since then. last: only when he changed cars here. more:
// his other cars as { type: { on, own, changed, bought } }.
export function mergeProgress(saved, { coins, synced, firstFight, freeColorUsed = false, secrets = [], car = createTuning(), changed = [], bought = [], homes = [], paid = [], bed, more = {}, last, pizza = false }) {
  const old = readProgress(saved);
  const empty = !(saved && typeof saved === 'object');
  const base = isCoins(saved?.coins) ? saved.coins : synced;
  let back = 0;
  for (const one of bought) if (owns(old.car, one.part, one.choice)) back += one.price;
  for (const one of paid) if (strings(saved?.homes).includes(one.id)) back += one.price;
  const next = mergeCar(old.car, car, changed, empty);
  const painted = next.own.color !== 1 || old.color !== null;
  // Cars of types that this game does not know stay as they are, and so do homes.
  const cars = { ...saved?.cars, [OWN_TYPES[0]]: next };
  const allHomes = [...new Set([...strings(saved?.homes), ...homes])];
  for (const type of MORE) {
    const here = more[type];
    const his = HOMES.some((home) => home.car === type && allHomes.includes(home.id));
    if (!his && !saved?.cars?.[type]) continue;
    for (const one of here?.bought ?? []) if (owns(old.more[type], one.part, one.choice)) back += one.price;
    cars[type] = here ? mergeCar(old.more[type], here, here.changed ?? [], empty) : old.more[type];
  }
  const written = {
    v: VERSION,
    coins: Math.max(0, Math.min(config.coins.most, base + coins - synced + back)),
    color: painted ? next.on.color : null,
    freeColorUsed: old.freeColorUsed || freeColorUsed,
    secrets: old.secrets.map((found, i) => found || secrets[i] === true),
    firstFight: old.firstFight || firstFight,
    cars,
    homes: allHomes,
    bed: bed ?? (typeof saved?.bed === 'string' ? saved.bed : null),
  };
  // Left out while there is nothing to say, so a save of version 4 stays as it is until there is.
  const drove = last ?? old.last;
  if (drove.length > 1) written.last = drove;
  if (old.pizza || pizza) written.pizza = true;
  return written;
}
