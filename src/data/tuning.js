// What he can choose for his own car in the garage, see sim/tuning.js. The order of the parts is the order of the
// icons there. The first choice of every part is the car as it comes, and it is free. Prices are in config.js.
export const PARTS = ['color', 'paint', 'stripes', 'tint', 'wheels', 'wing', 'horn', 'engine', 'tires'];

export const PAINT_KINDS = ['shiny', 'metallic', 'matte', 'pearl'];
export const STRIPES = ['none', 'one', 'two', 'side'];
export const TINTS = ['clear', 'mirror', 'black'];
// Wheels 0 are those of the car as it comes, 1 to 4 and the wings are in assets/models/parts-1.glb.
export const WHEELS = 5;
export const WINGS = ['none', 'small', 'big'];
// Horn 0 is the plain one that every car has. The sounds are horn0 to horn5 in config.sfx.
export const HORNS = 6;

// How many choices every part has. The colors are GARAGE in data/cars.js.
export const CHOICES = { color: 16, paint: PAINT_KINDS.length, stripes: STRIPES.length, tint: TINTS.length, wheels: WHEELS, wing: WINGS.length, horn: HORNS, engine: 4, tires: 4 };
// These are bought one level after the other.
export const LEVELS = ['engine', 'tires'];

// The colors of the stripes, as light values like PAINTS: white, black, red, yellow, blue, green, orange, silver.
export const STRIPE_COLORS = [
  [0.8, 0.8, 0.78], [0.012, 0.012, 0.014], [0.45, 0.012, 0.012], [0.82, 0.55, 0.006],
  [0.008, 0.075, 0.55], [0.025, 0.3, 0.035], [0.8, 0.19, 0.004], [0.22, 0.245, 0.28],
];

// The car types that can be his own: the sports car that he starts with, and one that comes with a home, see
// data/homes.js. Each has its own tuning.
export const OWN_TYPES = ['sports', 'suv', 'limo'];
// The color of each as it comes, a place in GARAGE of data/cars.js: red, blue, black.
export const OWN_COLORS = { sports: 0, suv: 4, limo: 7 };
// A rear wing fits only here.
export const WING_TYPES = ['sports'];
