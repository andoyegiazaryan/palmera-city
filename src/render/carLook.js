// How the paint, the stripes and the window tint of his own car are drawn: a part of the shared car materials, so
// it costs no draw call and no picture. What is chosen travels in the paint color of the car: its red part is at
// most 1, and 2 times the number of the look is added to it. A car without a look is drawn as ever.
import * as THREE from 'three';
import { PAINT_KINDS, STRIPE_COLORS, STRIPES } from '../data/tuning.js';

// The number of a look, 0 for the car as it comes. The color of the stripes counts only with stripes.
export function lookOf(tune) {
  if (!tune || !(tune.paint || tune.stripes || tune.tint)) return 0;
  const tone = tune.stripes ? tune.stripeColor : 0;
  return 1 + tune.paint + PAINT_KINDS.length * (tune.stripes + STRIPES.length * (tone + STRIPE_COLORS.length * tune.tint));
}

// out: the color to give the copy of a car with this paint and this look.
export function dyed(out, paint, look) {
  out.copy(paint);
  out.r += 2 * look;
  return out;
}

// Where every point of the car is, for the stripes: in the car's own space, and how much it looks to the side.
export function addCarSpace(geometry, matrix) {
  const { position, normal } = geometry.attributes;
  const at = new Float32Array(position.count * 4);
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i).applyMatrix4(matrix).toArray(at, i * 4);
    at[i * 4 + 3] = Math.abs(v.fromBufferAttribute(normal, i).transformDirection(matrix).x);
  }
  geometry.setAttribute('at', new THREE.BufferAttribute(at, 4));
}

// A number of JavaScript as one of the shader.
const num = (v) => v.toFixed(4);
const vec = (color) => `vec3( ${color.map(num).join(', ')} )`;

const VERTEX_HEAD = `attribute vec4 at;
varying vec4 vAt;
varying float vLook;
varying float vPaint;`;

const VERTEX_COLOR = `vec3 paint = vec3( 1.0 );
float look = 0.0;
#ifdef USE_INSTANCING_COLOR
  look = floor( instanceColor.r / 2.0 );
  paint = vec3( instanceColor.r - 2.0 * look, instanceColor.gb );
#endif
vColor.rgb = mix( vec3( 1.0 ), paint, color.r );
vLook = look;
vPaint = color.r;
vAt = at;`;

const HEAD = `varying vec4 vAt;
varying float vLook;
varying float vPaint;
const vec3 STRIPE_COLORS[ ${STRIPE_COLORS.length} ] = vec3[ ${STRIPE_COLORS.length} ]( ${STRIPE_COLORS.map(vec).join(', ')} );
// 1 between the two values, with a soft edge of one pixel.
float band( float v, float from, float to ) {
  float soft = max( fwidth( v ), 0.0005 );
  return smoothstep( from - soft, from + soft, v ) * ( 1.0 - smoothstep( to - soft, to + soft, v ) );
}`;

// After the color, the roughness, the metalness and the normal are known, before the light is counted.
const FRAGMENT = `float carMatte = 0.0;
int code = int( vLook + 0.5 ) - 1;
if ( code >= 0 ) {
  int kind = code % ${PAINT_KINDS.length};
  int stripes = ( code / ${PAINT_KINDS.length} ) % ${STRIPES.length};
  int tone = ( code / ${PAINT_KINDS.length * STRIPES.length} ) % ${STRIPE_COLORS.length};
  int tint = code / ${PAINT_KINDS.length * STRIPES.length * STRIPE_COLORS.length};
#ifdef CAR_GLASS
  if ( tint > 0 ) {
    diffuseColor.rgb *= tint == 1 ? 0.22 : 0.02;
    diffuseColor.a = tint == 1 ? 0.9 : 0.975;
  }
#else
  if ( vPaint > 0.5 ) {
    if ( stripes > 0 ) {
      float side = abs( vAt.x );
      float mark = stripes == 1 ? band( side, -1.0, 0.2 ) : stripes == 2 ? band( side, 0.075, 0.235 )
        : band( vAt.y, 0.47, 0.6 ) * step( 0.55, side ) * step( 0.5, vAt.w );
      diffuseColor.rgb = mix( diffuseColor.rgb, STRIPE_COLORS[ tone ], mark );
    }
    if ( kind == 1 ) {
      // Metallic: small flakes in the paint catch the light.
      float flake = fract( sin( dot( floor( vAt.xyz * 180.0 ), vec3( 12.99, 78.23, 37.72 ) ) ) * 43758.5 );
      metalnessFactor = 0.82;
      roughnessFactor = 0.3 + 0.16 * flake;
    } else if ( kind == 2 ) {
      metalnessFactor = 0.0;
      roughnessFactor = 0.82;
      carMatte = 1.0;
    } else if ( kind == 3 ) {
      // Pearl: seen from the side, another color shines through.
      float side = 1.0 - abs( dot( normal, normalize( vViewPosition ) ) );
      vec3 other = diffuseColor.brg * 0.55 + vec3( 0.16, 0.1, 0.34 );
      diffuseColor.rgb = mix( diffuseColor.rgb * 0.85 + vec3( 0.06 ), other, smoothstep( 0.08, 0.75, side ) );
      metalnessFactor = 0.45;
      roughnessFactor = 0.22;
    }
  }
#endif
}`;

export function addCarLook(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${VERTEX_HEAD}`)
    .replace('#include <color_vertex>', `#include <color_vertex>\n${VERTEX_COLOR}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${HEAD}`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FRAGMENT}`)
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectSpecular *= 1.0 - 0.7 * carMatte;\nreflectedLight.directSpecular *= 1.0 - 0.7 * carMatte;');
}
