// What is chosen for his own car in the garage, and what he has bought for it. See data/tuning.js for the parts
// and sim/garage.js for buying.
import { config } from '../config.js';
import { CHOICES, LEVELS, OWN_COLORS, PARTS } from '../data/tuning.js';

// on: the choice of every part, 0 is as the car comes. own: a bit for every choice that is his. The color of the
// stripes costs nothing. bought: what was paid and is not saved yet, see sim/progress.js.
export function createTuning(type = 'sports') {
  const on = { stripeColor: 0 };
  const own = {};
  for (const part of PARTS) { on[part] = 0; own[part] = 1; }
  on.color = OWN_COLORS[type];
  own.color = 1 << on.color;
  return { on, own, bought: [] };
}

export const owns = (tuning, part, choice) => ((tuning.own[part] >> choice) & 1) === 1;

// An engine or tire level can be had when the one below it is his.
export const canHave = (tuning, part, choice) => !LEVELS.includes(part) || choice === 0 || owns(tuning, part, choice - 1);

// What it costs to have this choice. His own ones are free, and so is the first new color.
export function priceOfChoice(tuning, part, choice, freeColorUsed) {
  if (owns(tuning, part, choice) || (part === 'color' && !freeColorUsed)) return 0;
  const price = config.garage.prices[part];
  return LEVELS.includes(part) ? price[choice - 1] : price;
}

// The bits of every choice of a part.
export const allOf = (part) => (1 << CHOICES[part]) - 1;
