// The modules of the 3D view that main.js has not loaded already. They are fetched like the other files before
// the view is imported, so that a download that stops is noticed (download.js). A test checks that none is missing.
export const SOURCES = [                     // next to this file
  'data/sky.js',
  ...['assets', 'blocks', 'buildings', 'camera', 'carLook', 'crowd', 'crowdView', 'distant', 'droneView', 'effects', 'fleet', 'garageHouse', 'garageView', 'ground', 'gunView',
    'homeSign', 'homeView', 'roomCamera', 'index', 'landmarks', 'materials', 'mesh', 'mover', 'personView', 'pizzaSign', 'policeView', 'props', 'ring', 'shadow', 'shots',
    'sides', 'smashView', 'special', 'surroundings', 'thiefView', 'trophies', 'wave'].map((name) => `render/${name}.js`),
];
export const VENDOR = [                      // next to the page
  ...['libs/ktx-parse.module', 'libs/meshopt_decoder.module', 'libs/zstddec.module', 'loaders/GLTFLoader', 'loaders/HDRLoader',
    'loaders/KTX2Loader', 'math/ColorSpaces', 'utils/BufferGeometryUtils', 'utils/SkeletonUtils', 'utils/WorkerPool'].map((name) => `vendor/addons/${name}.js`),
  'vendor/three.core.js', 'vendor/three.module.js',
];
