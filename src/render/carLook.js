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

// For a car with other wheels that is drawn as the simple model: the color of its copy, with 2 added to the blue
// part, which is at most 1. Then the wheels that the model has are left out.
export function wheelless(out, color) {
  out.copy(color);
  out.b += 2;
  return out;
}

// Marks the points of the four wheels in the simple model, where each wheel is a piece of its own.
export function markWheels(geometry, matrix, { track, wheel, axles }) {
  const { position } = geometry.attributes;
  const index = geometry.index.array;
  const piece = Array.from({ length: position.count }, (_, i) => i);
  const of = (i) => { while (piece[i] !== i) i = piece[i] = piece[piece[i]]; return i; };
  const join = (a, b) => { piece[of(a)] = of(b); };
  for (let t = 0; t < index.length; t += 3) { join(index[t], index[t + 1]); join(index[t + 1], index[t + 2]); }
  const v = new THREE.Vector3();
  const at = [];
  const same = new Map();                    // points at one place belong together
  for (let i = 0; i < position.count; i++) {
    at.push(v.fromBufferAttribute(position, i).applyMatrix4(matrix).toArray());
    const key = at[i].map((c) => Math.round(c * 1000)).join();
    if (same.has(key)) join(i, same.get(key));
    else same.set(key, i);
  }
  // A piece is a wheel when all of it is at one of the four places.
  const outside = new Set();
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = at[i];
    const near = Math.abs(Math.abs(x) - track) < 0.2 && y < 2 * wheel + 0.03 && axles.some((axle) => Math.abs(z - axle) < wheel + 0.03);
    if (!near) outside.add(of(i));
  }
  const marks = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) marks[i] = outside.has(of(i)) ? 0 : 1;
  geometry.setAttribute('wheelPoint', new THREE.BufferAttribute(marks, 1));
}

// A number of JavaScript as one of the shader.
const num = (v) => v.toFixed(4);
const vec = (color) => `vec3( ${color.map(num).join(', ')} )`;

const VERTEX_HEAD = `attribute vec4 at;
attribute float wheelPoint;
varying vec4 vAt;
varying float vLook;
varying float vPaint;`;

const VERTEX_COLOR = `vec3 paint = vec3( 1.0 );
float look = 0.0;
float bare = 0.0;
#ifdef USE_INSTANCING_COLOR
  look = floor( instanceColor.r / 2.0 );
  bare = step( 1.5, instanceColor.b );
  paint = vec3( instanceColor.r - 2.0 * look, instanceColor.g, instanceColor.b - 2.0 * bare );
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
float carBright = 0.0;
int code = int( vLook + 0.5 ) - 1;
if ( code >= 0 ) {
  int kind = code % ${PAINT_KINDS.length};
  int stripes = ( code / ${PAINT_KINDS.length} ) % ${STRIPES.length};
  int tone = ( code / ${PAINT_KINDS.length * STRIPES.length} ) % ${STRIPE_COLORS.length};
  int tint = code / ${PAINT_KINDS.length * STRIPES.length * STRIPE_COLORS.length};
#ifdef CAR_GLASS
  // The glass of the car as it comes is dark already, so the two tints also change how it mirrors.
  if ( tint == 1 ) {
    // A smoky mirror film.
    diffuseColor = vec4( 0.23, 0.29, 0.36, 0.97 );
    metalnessFactor = 0.9;
    roughnessFactor = 0.1;
  } else if ( tint == 2 ) {
    diffuseColor = vec4( 0.003, 0.003, 0.004, 0.99 );
    metalnessFactor = 0.0;
    carMatte = 1.0;
  }
#else
  if ( vPaint > 0.5 ) {
    if ( stripes > 0 ) {
      float side = abs( vAt.x );
      float mark = stripes == 1 ? band( side, -1.0, 0.2 ) : stripes == 2 ? band( side, 0.075, 0.235 )
        // Along the side, between the wheels: it fades out before the rear one, so no pieces are left at the corners.
        : band( vAt.y, 0.47, 0.6 ) * step( 0.55, side ) * step( 0.5, vAt.w ) * smoothstep( -0.95, -0.45, vAt.z ) * ( 1.0 - step( 1.3, vAt.z ) );
      diffuseColor.rgb = mix( diffuseColor.rgb, STRIPE_COLORS[ tone ], mark );
    }
    if ( kind == 1 ) {
      // Metallic: bright where it looks at him, dark towards the edges. No grain: a flake of paint is smaller than a
      // pixel from every camera in the game, and drawn larger it looks like sand and flickers.
      float facing = abs( dot( normal, normalize( vViewPosition ) ) );
      float grey = dot( diffuseColor.rgb, vec3( 0.3, 0.6, 0.1 ) );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( grey + 0.2 ), 0.12 ) * mix( 0.4, 1.5, facing * facing );
      metalnessFactor = 0.92;
      roughnessFactor = 0.3;
      carBright = 1.0;
    } else if ( kind == 2 ) {
      metalnessFactor = 0.0;
      roughnessFactor = 0.82;
      carMatte = 1.0;
    } else if ( kind == 3 ) {
      // Pearl: seen from the side, a soft second color shines through.
      float side = 1.0 - abs( dot( normal, normalize( vViewPosition ) ) );
      vec3 other = mix( diffuseColor.rgb, diffuseColor.gbr, 0.5 ) + vec3( 0.09, 0.05, 0.17 );
      diffuseColor.rgb = mix( diffuseColor.rgb + vec3( 0.025 ), other, 0.65 * smoothstep( 0.2, 0.8, side ) );
      metalnessFactor = 0.4;
      roughnessFactor = 0.2;
      carBright = 1.0;
    }
  }
#endif
}`;

export function addCarLook(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${VERTEX_HEAD}`)
    .replace('#include <color_vertex>', `#include <color_vertex>\n${VERTEX_COLOR}`)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed *= 1.0 - bare * wheelPoint;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${HEAD}`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FRAGMENT}`)
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectSpecular *= 1.0 - 0.7 * carMatte;\nreflectedLight.directSpecular *= 1.0 - 0.7 * carMatte;')
    // Like the gold car: paint that mirrors the sun must not glow like a lamp on High. So the chrome of the wheels
    // and the wings, which have CAR_PARTS.
    .replace('#include <opaque_fragment>', '#ifdef CAR_PARTS\ncarBright = 1.0;\n#endif\noutgoingLight = mix( outgoingLight, min( outgoingLight, vec3( 1.15 ) ), carBright );\n#include <opaque_fragment>');
}
