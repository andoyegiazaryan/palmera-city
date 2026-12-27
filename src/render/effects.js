// Tire marks and dust. Both use fixed pools, so nothing is created while driving.
import * as THREE from 'three';
import { config } from '../config.js';
import { typeOf } from '../sim/types.js';

// Places of the rear wheels: across and along. They change with the car.
const REAR = [[0.93, -1.315], [-0.93, -1.315]];
function useWheels(car) {
  const { track, axles } = typeOf(car);
  REAR[0][0] = track * 0.95;
  REAR[1][0] = -REAR[0][0];
  REAR[0][1] = REAR[1][1] = axles[1];
}

function createMarks() {
  const c = config.effects;
  const max = c.marks;
  const position = new Float32Array(max * 12);
  const color = new Float32Array(max * 16);
  const index = new Uint16Array(max * 6);
  for (let i = 0; i < max; i++) index.set([0, 1, 2, 1, 3, 2].map((v) => v + i * 4), i * 6);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(color, 4).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  const last = REAR.map(() => ({ on: false, x: 0, z: 0, ax: 0, az: 0, bx: 0, bz: 0 }));
  let next = 0;
  return {
    mesh,
    update(car, strength, hill) {
      const sin = Math.sin(car.heading);
      const cos = Math.cos(car.heading);
      let changed = false;
      for (let w = 0; w < 2; w++) {
        const x = car.x + cos * REAR[w][0] + sin * REAR[w][1];
        const z = car.z - sin * REAR[w][0] + cos * REAR[w][1];
        const l = last[w];
        if (strength <= 0) { l.on = false; continue; }
        const dx = x - l.x;
        const dz = z - l.z;
        const d = Math.hypot(dx, dz);
        if (l.on && d < c.markLength) continue;
        const wide = config.effects.markWidth / 2;
        const nx = d > 0.001 ? -dz / d : cos;
        const nz = d > 0.001 ? dx / d : -sin;
        const [ax, az, bx, bz] = [x + nx * wide, z + nz * wide, x - nx * wide, z - nz * wide];
        if (l.on && d < 3) {
          const base = car.y - hill(car.x, car.z) + 0.02;
          const y = (px, pz) => base + hill(px, pz);
          position.set([l.ax, y(l.ax, l.az), l.az, l.bx, y(l.bx, l.bz), l.bz, ax, y(ax, az), az, bx, y(bx, bz), bz], next * 12);
          for (let k = 0; k < 4; k++) color.set([0.012, 0.012, 0.012, strength], next * 16 + k * 4);
          next = (next + 1) % max;
          // Fade the oldest marks before they are used again.
          for (let k = 0; k < 4; k++) for (let f = 0; f < 40; f++) color[((next + f) % max) * 16 + k * 4 + 3] *= 0.93;
          changed = true;
        }
        Object.assign(l, { on: true, x, z, ax, az, bx, bz });
      }
      if (changed) g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
    },
  };
}

function createDust() {
  const max = config.effects.dust;
  const data = Array.from({ length: max }, () => ({ life: 0, span: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1, alpha: 0, tint: 1 }));
  const position = new Float32Array(max * 3);
  const look = new Float32Array(max * 3);              // size, alpha, tint
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('look', new THREE.BufferAttribute(look, 3).setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { height: { value: 800 } },
    vertexShader: `attribute vec3 look; varying vec2 vLook; uniform float height;
      void main() {
        vLook = look.yz;
        vec4 p = modelViewMatrix * vec4( position, 1.0 );
        gl_Position = projectionMatrix * p;
        gl_PointSize = min( 260.0, look.x * height / max( 0.5, -p.z ) );
      }`,
    fragmentShader: `varying vec2 vLook;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float lumps = 0.86 + 0.14 * sin( p.x * 7.0 + vLook.y * 40.0 ) * sin( p.y * 6.0 - vLook.y * 23.0 );
        float a = smoothstep( 1.0, 0.1, length( p ) / lumps ) * vLook.x;
        if ( a < 0.004 ) discard;
        gl_FragColor = vec4( mix( vec3( 0.36, 0.29, 0.2 ), vec3( 0.68, 0.68, 0.68 ), vLook.y ), a );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(g, material);
  points.frustumCulled = false;
  points.renderOrder = 6;
  let next = 0;
  return {
    points, material,
    // tint 0: brown dust, 1: white smoke
    puff(x, y, z, vx, vz, size, alpha, tint, span) {
      const d = data[next];
      next = (next + 1) % max;
      Object.assign(d, { life: span, span, x: x + (Math.random() - 0.5) * 0.4, y, z: z + (Math.random() - 0.5) * 0.4, vx, vy: 0.5 + Math.random() * 0.7, vz, size, alpha, tint });
    },
    update(dt) {
      for (let i = 0; i < max; i++) {
        const d = data[i];
        d.life = Math.max(0, d.life - dt);
        const t = 1 - d.life / d.span;
        const slow = Math.exp(-2.2 * dt);
        d.vx *= slow; d.vz *= slow; d.vy *= slow;
        d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
        position[i * 3] = d.x; position[i * 3 + 1] = d.y; position[i * 3 + 2] = d.z;
        look[i * 3] = d.size * (0.5 + t * 1.6);
        look[i * 3 + 1] = d.life > 0 ? d.alpha * (1 - t) * Math.min(1, t * 8) : 0;
        look[i * 3 + 2] = d.tint;
      }
      g.attributes.position.needsUpdate = g.attributes.look.needsUpdate = true;
    },
  };
}

export function createEffects(world) {
  const group = new THREE.Group();
  const marks = createMarks();
  const dust = createDust();
  group.add(marks.mesh, dust.points);
  let wait = 0;
  let smashed = 0;
  let landed = 0;
  return {
    group,
    setHeight(pixels) { dust.material.uniforms.height.value = pixels; },
    update(state, dt, amount) {
      const car = state.cars[state.players[0].car];
      useWheels(car);
      const speed = Math.hypot(car.vx, car.vz);
      const depth = car.air ? 0 : world.waterDepth(car.x, car.z);
      const sand = !car.air && world.onBeach(car.x, car.z);
      const soft = sand || (!car.air && world.onGrass(car.x, car.z));
      const sliding = car.slip > config.effects.slipForMarks;
      const strength = car.air || soft ? 0 : car.braking && speed > 7 ? 0.55 : sliding ? Math.min(0.75, car.slip * 0.13) : 0;
      if (dt > 0) marks.update(car, strength, world.hill);

      wait -= dt;
      const sin = Math.sin(car.heading);
      const cos = Math.cos(car.heading);
      if (depth > 0) {
        // Splashes at all wheels.
        if (wait <= 0 && speed > 1.5) {
          wait = 0.045 / amount;
          for (const [rx, rz] of REAR) dust.puff(car.x + cos * rx * 1.15 + sin * rz, car.y + depth + 0.1, car.z - sin * rx * 1.15 + cos * rz, car.vx * 0.5 + cos * rx * 1.6, car.vz * 0.5 - sin * rx * 1.6, 0.75, 0.42, 1.25, 0.55);
        }
      } else if (wait <= 0 && speed > 5 && (soft || strength > 0.3)) {
        wait = 0.055 / amount;
        for (const [rx, rz] of REAR) {
          dust.puff(car.x + cos * rx + sin * rz, car.y + 0.2, car.z - sin * rx + cos * rz, car.vx * 0.25, car.vz * 0.25, soft ? 1.3 : 1.05, soft ? 0.34 : 0.2, soft ? 0 : 1, soft ? 1.1 : 0.8);
        }
      }
      if (car.landed > landed + 0.2) {
        for (let i = 0; i < 10 * amount; i++) dust.puff(car.x, car.y + 0.15, car.z, Math.sin(i) * 4, Math.cos(i) * 4, 1.2, 0.3, 0.6, 0.8);
      }
      landed = car.landed;
      if (state.smashed > smashed) {
        for (let i = 0; i < 6 * amount; i++) dust.puff(car.x + sin * 2.2, car.y + 0.5, car.z + cos * 2.2, car.vx * 0.4 + Math.sin(i * 2) * 2, car.vz * 0.4 + Math.cos(i * 2) * 2, 0.8, 0.26, 0.35, 0.6);
      }
      smashed = state.smashed;
      dust.update(dt);
    },
  };
}
