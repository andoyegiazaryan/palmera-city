// The flashing roof lights of the police cars. The cars themselves are drawn like all others, see fleet.js.
// A corner of a car is a lamp when the blue of its color says so: half for red, full for blue.
import * as THREE from 'three';
import { config } from '../config.js';

const lamps = { value: new THREE.Vector2() };          // how bright red and blue are now

export function addLamps(shader) {
  shader.uniforms.lamps = lamps;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying float vLamp;')
    .replace('#include <color_vertex>', '#include <color_vertex>\nvLamp = color.b;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec2 lamps;\nvarying float vLamp;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif ( vLamp > 0.75 ) totalEmissiveRadiance += vec3( 0.03, 0.12, 1.0 ) * lamps.y;\nelse if ( vLamp > 0.25 ) totalEmissiveRadiance += vec3( 0.26, 0.0, 0.0 ) * lamps.x;');
}

// Red flashes twice, then blue twice. Off when nobody is chased.
export function flashLamps(state) {
  const c = config.police;
  if (!state.chaos.stars) { lamps.value.set(0, 0); return; }
  const at = (state.time * c.lamps) % 1;
  const on = (at * 4) % 1 < 0.6 ? c.glow : 0;
  lamps.value.set(at < 0.5 ? on : 0, at < 0.5 ? 0 : on);
}
