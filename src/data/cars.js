// Car types that drive around, and their paint. Their numbers are in config.js.
export const TYPES = ['sports', 'sedan', 'limo', 'classic', 'hatch', 'wagon', 'suv', 'pickup', 'van', 'truck'];

// Colors as light values from 0 to 1. The first one is the player's first car.
export const PAINTS = [
  [0.45, 0.012, 0.012], [0.66, 0.66, 0.64], [0.3, 0.31, 0.33], [0.09, 0.095, 0.1], [0.012, 0.012, 0.014],
  [0.02, 0.05, 0.16], [0.045, 0.1, 0.18], [0.2, 0.02, 0.025], [0.42, 0.36, 0.25], [0.03, 0.1, 0.075], [0.5, 0.17, 0.02], [0.24, 0.36, 0.38],
  // Only from the garage: orange, yellow, green, blue, purple, white.
  [0.8, 0.19, 0.004], [0.82, 0.55, 0.006], [0.025, 0.3, 0.035], [0.008, 0.075, 0.55], [0.17, 0.012, 0.4], [0.8, 0.8, 0.78],
  // Gold, only for the golden car of the secrets. It shines like metal, see render/fleet.js.
  [0.83, 0.55, 0.14],
  // Only from the garage as well: pink, bordeaux, bronze, turquoise, light blue, navy, silver, anthracite.
  [0.72, 0.1, 0.27], [0.15, 0.005, 0.022], [0.24, 0.12, 0.042], [0.004, 0.3, 0.3], [0.17, 0.42, 0.68], [0.005, 0.014, 0.085], [0.22, 0.245, 0.28], [0.06, 0.066, 0.077],
];
// The colors of the garage, as places in PAINTS: red, orange, yellow, green, blue, purple, white, black, and then
// those of the second row. A saved game keeps the place in this list, so new ones only go to its end.
export const GARAGE = [0, 12, 13, 14, 15, 16, 17, 4, 19, 20, 21, 22, 23, 24, 25, 26];
const ALL = PAINTS.map((_, i) => i).slice(0, 12);      // the other cars in the city
const LIGHT = [1, 2, 8, 11];
export const paintsOf = (type) => (type === 'truck' ? LIGHT : type === 'limo' ? [1, 2, 3, 4, 5, 7, 8] : ALL);
