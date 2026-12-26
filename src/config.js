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
  },

  world: { curb: 0.14, gridCell: 10 },

  controls: { steerPixels: 64, deadZone: 0.06 },

  camera: {
    distance: 6.5,
    height: 2.4,
    lookAhead: 5,
    lookHeight: 0.95,
    fov: 60,                // seen across a 16:9 picture height, see render/camera.js
    follow: 5.5,
    speedPull: 0.9,
  },

  quality: {
    standard: { fps: 30, pixelRatio: 2, shadowMap: 1024, shadowRange: 40, anisotropy: 4 },
    high: { fps: 60, pixelRatio: 2, shadowMap: 2048, shadowRange: 60, anisotropy: 8 },
  },
};
