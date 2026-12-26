import { config } from '../config.js';
import { createGrid } from './collision.js';
import { stepCar } from './car.js';

// Distance to a block's outline: negative inside. The corners are rounded.
export function blockDistance(block, x, z) {
  const hw = block.w / 2 - block.corner;
  const hd = block.d / 2 - block.corner;
  const dx = Math.abs(x - block.x) - hw;
  const dz = Math.abs(z - block.z) - hd;
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0) - block.corner;
}

export function createWorld(city) {
  return {
    grid: createGrid(city.solids, config.world.gridCell),
    groundHeight(x, z) {
      for (const block of city.blocks) if (blockDistance(block, x, z) < 0) return config.world.curb;
      return 0;
    },
  };
}

export function stepWorld(state, input, world, dt) {
  state.time += dt;
  for (const player of state.players) stepCar(state.cars[player.car], input, world, dt);
}

// Runs whole steps for the time that passed. Returns the time that is left over.
export function advance(state, input, world, time) {
  const { step, maxStepsPerFrame } = config;
  let left = Math.min(time, step * maxStepsPerFrame);
  while (left >= step - 1e-9) {
    stepWorld(state, input, world, step);
    left -= step;
  }
  return Math.max(0, left);
}
