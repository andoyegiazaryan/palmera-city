// All tuning numbers. Units: meters, seconds, radians.
export const config = {
  step: 1 / 60,
  maxStepsPerFrame: 5,

  car: {
    topSpeed: 30,
    reverseSpeed: 10,
    acceleration: 12.5,
    brake: 26,
    reverseAcceleration: 9,
    coast: 3.2,
    wheelbase: 2.8,
    steerSlow: 0.6,         // front wheel angle when slow
    steerFast: 0.075,       // front wheel angle at top speed
    steerRate: 7,           // how fast the wheels follow the thumb
    grip: 9,                // how fast sideways sliding stops
    gripFast: 3.6,          // the same in a fast turn: light drift
    circles: [-0.9, 0.25, 1.4],
    radius: 1.02,
    wallFriction: 0.6,
    wallTurn: 2.2,
    heightRate: 14,
    gravity: 15,
    maxLift: 7,             // fastest climb when leaving a ramp
    leaveGround: 0.3,       // a drop deeper than this lifts the wheels off
    airSteer: 0.25,
    stuckTime: 3,
    stuckSpeed: 0.5,
  },

  world: { curb: 0.14, gridCell: 10, lookupCell: 40 },

  blocks: { workTime: 3 },    // milliseconds per picture for building new blocks

  smash: {
    minSpeed: 2.5,
    returnTime: 60,
    hiddenDistance: 55,     // far enough away to count as out of view
    gravity: 14,
    // r: size for hits. mass: speed the car loses. lift: how high it flies.
    kinds: {
      cone: { r: 0.3, half: 0.16, mass: 0.004, lift: 4.2 },
      box: { r: 0.36, half: 0.2, mass: 0.006, lift: 3.6 },
      crate: { r: 0.45, half: 0.2, mass: 0.018, lift: 3 },
      fruit: { r: 0.42, half: 0.15, mass: 0.012, lift: 4 },
      can: { r: 0.4, half: 0.28, mass: 0.02, lift: 3.2 },
      fence: { r: 0.85, half: 0.08, mass: 0.022, lift: 2.6 },
      table: { r: 0.9, half: 0.2, mass: 0.03, lift: 2.4 },
      cafe: { r: 0.8, half: 0.3, mass: 0.03, lift: 2.8 },
      canopy: { r: 1.2, half: 0.3, mass: 0.02, lift: 3.4 },
    },
  },

  effects: {
    marks: 700, markLength: 0.3, markWidth: 0.23, slipForMarks: 2.4,
    dust: 72,
  },

  sound: { volume: 0.5, idle: 46, top: 210 },

  controls: { steerPixels: 64, deadZone: 0.06 },

  camera: {
    distance: 6.5,
    nearest: 2.6,           // when a building is behind the car
    height: 2.4,
    lookAhead: 5,
    lookHeight: 0.95,
    fov: 60,                // seen across a 16:9 picture height, see render/camera.js
    follow: 5.5,
    speedPull: 0.9,
  },

  quality: {
    standard: { fps: 30, shadowMap: 1024, shadowRange: 40, detail: 60, bloom: false, dust: 0.6 },
    high: { fps: 60, shadowMap: 2048, shadowRange: 60, detail: 120, bloom: true, dust: 1 },
    anisotropy: 4,
    pixelRatio: 2,
    lowestPixelRatio: 1.5,
    pixelRatioStep: 0.25,
    trialTime: 10,          // Auto: first seconds of driving, measured without the 30 FPS lock
    slowTime: 3,            // seconds below the target before quality goes down
  },
};
