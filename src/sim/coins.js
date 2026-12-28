// Coins. A won fight and getting away from the police give some, each thing that the player smashes one. A lost
// fight (sim/thief.js) and being caught (sim/chaos.js) take a share. There are never less than none.
import { config } from '../config.js';

export function earn(state, coins) {
  state.coins = Math.min(config.coins.most, state.coins + coins);
}

export function pay(state, share) {
  state.coins -= Math.round(state.coins * share);
}

// state.smashed counts only what the player knocked over or shot himself, see sim/smash.js.
export function stepCoins(state) {
  const smashed = state.smashed - state.paid;
  state.paid = state.smashed;
  if (smashed > 0) earn(state, smashed * config.coins.smash);
}
