// The flashing roof lights of the police cars. The cars themselves are drawn like all others, see fleet.js.
// A corner of a car is a lamp when the blue of its color says so: half for red, full for blue.
import { config } from '../config.js';

// How bright red (x) and blue (y) are now. Plain numbers, so the unit tests can load this file without three.js.
const lamps = { value: { x: 0, y: 0 } };

export function addLamps(shader) {
  shader.uniforms.lamps = lamps;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying float vLamp;')
    // A car that is shut down has a lighter paint than the black one of the police: its lamps are off.
    .replace('#include <color_vertex>', '#include <color_vertex>\nvLamp = color.b;\n#ifdef USE_INSTANCING_COLOR\nvLamp *= step( instanceColor.r, 0.05 );\n#endif');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec2 lamps;\nvarying float vLamp;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif ( vLamp > 0.75 ) totalEmissiveRadiance += vec3( 0.03, 0.12, 1.0 ) * lamps.y;\nelse if ( vLamp > 0.25 ) totalEmissiveRadiance += vec3( 0.26, 0.0, 0.0 ) * lamps.x;');
}

// Red and blue flash in turn, in the same rhythm on every police car. Off when nobody is chased.
export function flashLamps(state) {
  const c = config.police;
  const now = lamps.value;
  now.x = now.y = 0;
  if (!state.chaos.stars) return now;
  const at = state.time * c.flashes;
  const on = at % 1 < 0.6 ? c.glow : 0;
  const red = Math.floor(at) % 2 === 0;
  if (red) now.x = on;
  else now.y = on;
  return now;
}
