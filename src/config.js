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
    waterSpeed: 5,          // faster than this, water brakes the car
    waterDrag: 2.6,
    stuckTime: 3,
    stuckSpeed: 0.5,
  },

  walker: {
    walk: 2,
    run: 6,
    runFrom: 0.72,          // how far the joystick must be pushed to run
    response: 11,           // how fast the speed follows the thumb
    airResponse: 2.5,
    turnRate: 12,
    wade: 0.55,             // speed in the water
    radius: 0.3,
    jump: 6,                // speed upwards: 1.2 m high with this gravity
    gravity: 15,
    step: 0.42,             // higher edges stop the player
    enterReach: 2.4,        // from the outline of a car
    exitSpeed: 1.5,         // the car brakes to this before the player gets out
  },

  look: {
    perPixel: 0.0065,
    returnTime: 2,          // seconds until the camera moves back
    returnRate: 3.2,
    followRate: 1.5,        // how fast it follows a walking player
  },

  world: { curb: 0.14, gridCell: 10, lookupCell: 40 },

  blocks: {
    uploads: 3,             // finished meshes per picture that go to the graphics chip
    ahead: 60,              // blocks in the driving direction count as this much closer
  },

  smash: {
    minSpeed: 2.5,
    returnTime: 60,
    hiddenDistance: 55,     // far enough away to count as out of view
    gravity: 14,
    // r: size for hits. mass: speed the car loses. lift: how high it flies.
    // For somebody on foot: tall: height to jump over. solid: size of things that stand in the way.
    kinds: {
      cone: { r: 0.3, half: 0.16, mass: 0.004, lift: 4.2, tall: 0.7 },
      box: { r: 0.36, half: 0.2, mass: 0.006, lift: 3.6, tall: 0.5 },
      crate: { r: 0.45, half: 0.2, mass: 0.018, lift: 3, tall: 0.5 },
      fruit: { r: 0.42, half: 0.15, mass: 0.012, lift: 4, tall: 0.3 },
      can: { r: 0.4, half: 0.28, mass: 0.02, lift: 3.2, tall: 0.9 },
      barrel: { r: 0.42, half: 0.28, mass: 0.026, lift: 3, tall: 0.95 },
      fence: { r: 0.85, half: 0.08, mass: 0.022, lift: 2.6, tall: 1.08, solid: [2.02, 0.1] },
      table: { r: 0.9, half: 0.2, mass: 0.03, lift: 2.4, tall: 0.95, solid: [2, 0.9] },
      cafe: { r: 0.8, half: 0.3, mass: 0.03, lift: 2.8, tall: 0.9, solid: [0.8, 0.8] },
      canopy: { r: 1.2, half: 0.3, mass: 0.02, lift: 3.4, tall: 2, passable: true },
    },
  },

  effects: {
    marks: 700, markLength: 0.3, markWidth: 0.23, slipForMarks: 2.4,
    dust: 72,
  },

  sound: { volume: 0.5, idle: 46, top: 210 },

  controls: { steerPixels: 64, walkPixels: 50, deadZone: 0.06 },

  camera: {
    distance: 6.5,
    space: 0.55,            // free room around the camera
    height: 2.4,
    lookAhead: 5,
    lookHeight: 0.95,
    fov: 60,                // seen across a 16:9 picture height, see render/camera.js
    follow: 5.5,
    speedPull: 0.9,
    walk: { distance: 3.3, space: 0.28, height: 1.95, lookHeight: 1.3, lookAhead: 1.6 },
  },

  quality: {
    // load, remove: distance to the edge of a block. near: the same for its close-up models,
    // which are shown closer than detail. plants: how far palms and trees are drawn.
    // work: milliseconds per picture for building new blocks
    standard: { fps: 30, shadowMap: 1024, shadowRange: 40, detail: 60, near: [160, 195], load: 180, remove: 240, plants: 240, work: 6, bloom: false, dust: 0.6 },
    high: { fps: 60, shadowMap: 2048, shadowRange: 60, detail: 120, near: [220, 260], load: 280, remove: 350, plants: 330, work: 4, bloom: true, dust: 1 },
    anisotropy: 4,
    pixelRatio: 2,
    lowestPixelRatio: 1.5,
    pixelRatioStep: 0.25,
    trialTime: 10,          // Auto: first seconds of driving, measured without the 30 FPS lock
    slowTime: 3,            // seconds below the target before quality goes down
  },
};
