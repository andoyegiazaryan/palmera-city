// Keeps the coins, his own car with what he bought for it, his homes, the secrets that he found, and that the first
// fight is over, on the phone. Changes are collected and written a moment later, and at once when the game goes away.
// Without storage the game plays the same.
import { config } from './config.js';
import { GARAGE } from './data/cars.js';
import { homeOf } from './data/homes.js';
import { OWN_TYPES, PARTS } from './data/tuning.js';
import { load, save } from './save.js';
import { giveCar, ownCarOf, park } from './sim/owncars.js';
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

// world: the height of the ground, where his cars are put at a start.
const FLAT_GROUND = { groundHeight: () => 0 };

export function createProgressStore(state, io = storage, world = FLAT_GROUND) {
  let synced = 0;                 // the coins as they were last read or written
  let fought = false;             // the storage knows that the first fight is over
  let kept = null;                // his cars as they were last read or written, by type
  let found = [];                 // the secrets as they were last read or written
  let slept = 0;                  // how often he had slept at the last write
  let order = '';                 // which car he drove last, as it was last read or written
  let pizza = false;              // and that a pizza was delivered
  let failed = false;             // the last write did not work: then it waits for the timer
  let timer = null;
  const over = () => state.fight.before || state.fight.won + state.fight.lost > 0;
  const newSecret = () => state.secrets.some((here, i) => here && !found[i]) || (state.pizzaDone && !pizza);
  const newHome = () => state.home.paid.length > 0 || state.home.slept !== slept;
  const rechosen = (type) => CHOSEN.filter((part) => state.tunings[type].on[part] !== kept[type].on[part]);
  const newCar = () => OWN_TYPES.some((type) => CHOSEN.some((part) => state.tunings[type].on[part] !== kept[type].on[part] || state.tunings[type].own[part] !== kept[type].own[part]));
  const drove = () => state.last.join() !== order;

  // His own cars wear what is chosen for them. In the garage one shows what he is trying, see sim/garage.js.
  function dress() {
    const { garage } = state;
    for (const type of OWN_TYPES) {
      const car = ownCarOf(state, type);
      if (car && (garage.phase === 'off' || state.cars[garage.car] !== car)) car.paint = GARAGE[state.tunings[type].on.color];
    }
  }

  function take(cars) {
    for (const type of OWN_TYPES) {
      Object.assign(state.tunings[type].on, cars[type].on);
      Object.assign(state.tunings[type].own, cars[type].own);
    }
    dress();
  }

  const carsOf = ({ car, more }) => ({ [OWN_TYPES[0]]: car, ...more });

  // Once, before the game starts.
  function restore() {
    const progress = readProgress(io.read());
    state.coins = synced = progress.coins;
    state.fight.before = fought = progress.firstFight;
    state.freeColorUsed = progress.freeColorUsed;
    state.secrets = [...progress.secrets];
    found = progress.secrets;
    state.pizzaDone = pizza = progress.pizza;
    state.home.owned = [...progress.homes];
    state.home.bed = progress.bed;
    state.last = [...progress.last];
    for (const id of progress.homes) { const type = homeOf(id).car; if (type) giveCar(state, type); }
    order = state.last.join();
    kept = carsOf(progress);
    take(kept);
    if (progress.bed) startAt(homeOf(progress.bed));
  }

  // He slept there: his cars wait at its door, as many as it has places for, and the game starts in the one that
  // he drove last. The others wait out of the city until he comes to a home of his.
  function startAt(home) {
    for (const type of OWN_TYPES) {
      const car = ownCarOf(state, type);
      if (car) Object.assign(car, { on: false, role: 'parked' });
    }
    let place = 0;
    for (const type of state.last) {
      const car = ownCarOf(state, type);
      if (!car || place >= home.garage) continue;
      park(car, home.cars[place], world);
      if (!place++) {
        car.role = 'player';
        state.players[0].car = state.cars.indexOf(car);
      }
    }
  }

  function write() {
    if (timer !== null) { io.cancel(timer); timer = null; }
    const saved = io.read();
    if (readProgress(saved).newer) { failed = true; return; }
    const { on, own, bought } = state.tuning;
    const { owned, paid } = state.home;
    const more = Object.fromEntries(OWN_TYPES.slice(1).map((type) => {
      const tuning = state.tunings[type];
      return [type, { on: tuning.on, own: tuning.own, bought: tuning.bought, changed: rechosen(type) }];
    }));
    const next = mergeProgress(saved, {
      coins: state.coins, synced, firstFight: over(), freeColorUsed: state.freeColorUsed, secrets: state.secrets,
      car: { on, own }, changed: rechosen(OWN_TYPES[0]), bought, more, homes: owned, paid,
      bed: state.home.slept !== slept ? state.home.bed : undefined, last: drove() ? state.last : undefined, pizza: state.pizzaDone,
    });
    // Only what is new is written: an older save stays as it is until there is something to add.
    const same = saved !== null && JSON.stringify(next) === JSON.stringify(mergeProgress(saved, { coins: 0, synced: 0, firstFight: false }));
    const nothing = saved === null && next.coins === 0 && !next.firstFight && next.color === null && !next.secrets.includes(true) && !newCar() && !next.homes.length && !next.pizza;
    const written = same || nothing || io.write(next);
    failed = !written;
    // When it could not be written, what was earned stays to be added the next time.
    synced = written ? next.coins : next.coins - (state.coins - synced);
    state.coins = next.coins;
    if (next.firstFight) state.fight.before = true;
    state.freeColorUsed = next.freeColorUsed;
    state.secrets = [...next.secrets];
    const now = readProgress(next);
    state.home.owned = now.homes;
    state.home.bed = now.bed;
    state.pizzaDone = now.pizza;
    // A home that another window bought brings its car here too.
    for (const id of now.homes) { const type = homeOf(id).car; if (type) giveCar(state, type); }
    take(carsOf(now));
    if (!written) return;
    slept = state.home.slept;
    paid.length = 0;
    found = next.secrets;
    pizza = now.pizza;
    order = state.last.join();
    fought = next.firstFight;
    kept = carsOf(readProgress(next));
    for (const type of OWN_TYPES) state.tunings[type].bought.length = 0;
  }

  // After every picture: is there something that is not written yet? Something new for his car is written at once,
  // unless the phone has just refused: it is not asked again in every picture.
  function changed() {
    const car = newCar();
    const secret = newSecret() || newHome();
    if ((car || secret) && !failed) { write(); return; }
    if (timer === null && (car || secret || drove() || state.coins !== synced || (!fought && over()))) timer = io.later(write, config.coins.saveAfter * 1000);
  }

  return { restore, write, changed };
}
