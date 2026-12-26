// Random numbers from the game state, so that a test always plays the same way.
export function random(state) {
  state.seed = (state.seed * 16807) % 2147483647;
  return state.seed / 2147483647;
}
