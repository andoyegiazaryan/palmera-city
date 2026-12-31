// The aim mark: the shape and the color that the player chooses in the pause menu, see ui/aim.js. Each shape is drawn
// in a box of 100 by 100 with the target in the middle. The first of each list is used until somebody chooses.
// The sizes on the screen are in config.aim. label: a key in src/i18n/, read aloud by the phone.

const path = (d) => `<path d="${d}"/>`;

export const SHAPES = [
  { id: 'ring', label: 'aimRing', body: `<circle cx="50" cy="50" r="42"/>${path('M50 0v18M50 82v18M0 50h18M82 50h18')}` },
  { id: 'cross', label: 'aimCross', body: path('M50 3v31M50 66v31M3 50h31M66 50h31') },
  // .full: filled, not only a line.
  { id: 'dot', label: 'aimDot', body: '<circle class="full" cx="50" cy="50" r="15"/>' },
  { id: 'corners', label: 'aimCorners', body: path('M9 32V9h23M68 9h23v23M91 68v23H68M32 91H9V68') },
  { id: 'triangle', label: 'aimTriangle', body: path('M50 1L92.4 74.5H7.6z') },
  { id: 'star', label: 'aimStar', body: path('M50 0L61.8 33.8L97.6 34.5L69 56.2L79.4 90.5L50 70L20.6 90.5L31 56.2L2.4 34.5L38.2 33.8z') },
];

// hot: while he aims or shoots. The mark then also grows, gets thicker and beats (ui/aim.css), so that the moment
// can be seen without the colors.
export const COLORS = [
  { id: 'white', label: 'colorWhite', color: '#ffffff', hot: '#ffc52e' },
  { id: 'yellow', label: 'colorYellow', color: '#ffd500', hot: '#ffffff' },
  { id: 'red', label: 'colorRed', color: '#ff3b30', hot: '#ffc52e' },
  { id: 'green', label: 'colorGreen', color: '#3df25a', hot: '#ffc52e' },
  { id: 'blue', label: 'colorBlue', color: '#2f8cff', hot: '#ffc52e' },
];

const known = (list, id) => (list.some((one) => one.id === id) ? id : list[0].id);

// What was saved, as { shape, color }. Each of the two that is missing or unknown becomes the first of its list.
export const readAim = (saved) => ({ shape: known(SHAPES, saved?.shape), color: known(COLORS, saved?.color) });
