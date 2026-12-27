// Flying shots, the drops and sparks when they land, and the paint and marks that stay. Three fixed pools, one draw call each.
import * as THREE from 'three';
import { config } from '../config.js';
import { typeOf } from '../sim/types.js';

export const PAINTS = [0x00a8c6, 0xe5007e, 0xff8a00, 0x7cc200, 0xffcf00, 0x6a35c9].map((hex) => new THREE.Color(hex));
const SMOKE = new THREE.Color(0x4a4a4a);
const DARK_SMOKE = new THREE.Color(0x242424);            // of a whole car
const DROPS = 200;
const MARK = new THREE.Color(0x1d1916);
const SPARK = new THREE.Color(4, 1.9, 0.4);
const FIRE = new THREE.Color(3.4, 1.15, 0.2);
// What flies: long and thin for a bolt. The colors of guns are brighter than white, so they shine in daylight.
const FLYING = {
  paint: { size: [1, 1, 2.6] },
  zapper: { size: [0.34, 0.34, 8], color: new THREE.Color(0.9, 4, 12), flash: new THREE.Color(1, 3, 7) },
  thumper: { size: [0.95, 0.95, 1.9], color: new THREE.Color(3, 1.1, 0.2), flash: FIRE },
};
const FRONT = new THREE.Vector3(0, 0, 1);
const lerp = THREE.MathUtils.lerp;
// Small fixed variety, so a splash does not change its shape while it is seen.
const vary = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

// Four different splashes and, in the last third, two dark marks in one picture.
function splashPicture() {
  const size = 512;
  const wide = 768;
  const canvas = document.createElement('canvas');
  canvas.width = wide;
  canvas.height = size;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  const dot = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  for (let i = 0; i < 4; i++) {
    const cx = (i % 2) * 256 + 128;
    const cy = Math.floor(i / 2) * 256 + 128;
    const v = (k) => vary(i * 50 + k + 1);
    dot(cx, cy, 46);
    // Big lumps make the outline uneven, small drops lie around it.
    for (let k = 0; k < 11; k++) {
      const a = k * 0.57 + v(k) * 0.5;
      const far = 26 + v(k + 11) * 36;
      dot(cx + Math.cos(a) * far, cy + Math.sin(a) * far, 16 + v(k + 22) * 20);
    }
    for (let k = 0; k < 16; k++) {
      const a = v(k + 33) * 6.28;
      const far = 78 + v(k + 49) * 38;
      dot(cx + Math.cos(a) * far, cy + Math.sin(a) * far, 1.5 + v(k + 65) ** 2 * 9);
    }
    // A few long drops that still hang together with the middle.
    for (let k = 0; k < 3; k++) {
      const a = v(k + 81) * 6.28;
      for (let n = 0; n < 9; n++) dot(cx + Math.cos(a) * (50 + n * 6), cy + Math.sin(a) * (50 + n * 6), 9 - n * 0.7 + (n === 8 ? 4 : 0));
    }
  }
  // Marks: dark in the middle, with a torn edge.
  for (let i = 0; i < 2; i++) {
    const v = (k) => vary(i * 90 + k + 300);
    for (let k = 0; k < 70; k++) {
      // Dense in the middle, thin and torn outside.
      const a = v(k) * 6.28;
      const far = v(k + 80) ** 1.5 * 92;
      const r = 8 + v(k + 160) * 26;
      const [x, y] = [640 + Math.cos(a) * far, i * 256 + 128 + Math.sin(a) * far];
      const soft = g.createRadialGradient(x, y, 0, x, y, r);
      soft.addColorStop(0, 'rgba(255,255,255,0.3)');
      soft.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = soft;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }
  // Only the alpha of the picture is used, so its edges must not be black.
  const image = g.getImageData(0, 0, wide, size);
  for (let k = 0; k < image.data.length; k += 4) image.data[k] = image.data[k + 1] = image.data[k + 2] = 255;
  g.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

function createSplats() {
  const max = config.combat.splats;
  const material = new THREE.MeshStandardMaterial({
    map: splashPicture(), roughness: 0.32, metalness: 0, transparent: true, depthWrite: false, name: 'splat',
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 place;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = uv * vec2( 0.33333, 0.5 ) + place;');
  };
  material.customProgramCacheKey = () => 'splat';
  const geometry = new THREE.PlaneGeometry(1, 1);
  const place = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2);
  geometry.setAttribute('place', place);
  const mesh = new THREE.InstancedMesh(geometry, material, max);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = 4;
  mesh.visible = false;
  return { mesh, place };
}

function createDrops() {
  const data = Array.from({ length: DROPS }, () => ({ life: 0, span: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, fall: 12, alpha: 1 }));
  const position = new Float32Array(DROPS * 3);
  const color = new Float32Array(DROPS * 3);
  const look = new Float32Array(DROPS * 2);              // size, alpha
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('tint', new THREE.BufferAttribute(color, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('look', new THREE.BufferAttribute(look, 2).setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { height: { value: 800 } },
    vertexShader: `attribute vec3 tint; attribute vec2 look; varying vec4 vLook; uniform float height;
      void main() {
        vLook = vec4( tint, look.y );
        vec4 p = modelViewMatrix * vec4( position, 1.0 );
        gl_Position = projectionMatrix * p;
        gl_PointSize = min( 200.0, look.x * height / max( 0.4, -p.z ) );
      }`,
    fragmentShader: `varying vec4 vLook;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float d = length( p );
        float a = vLook.a * ( vLook.a < 0.6 ? smoothstep( 1.0, 0.1, d ) : smoothstep( 1.0, 0.75, d ) );
        if ( a < 0.01 ) discard;
        gl_FragColor = vec4( vLook.rgb * ( 1.1 - 0.5 * ( p.y * 0.5 + 0.5 ) ), a );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(g, material);
  points.frustumCulled = false;
  points.renderOrder = 7;
  points.visible = false;
  let next = 0;
  return {
    points, material,
    add(x, y, z, vx, vy, vz, size, span, tint, alpha = 1, fall = 12) {
      Object.assign(data[next], { life: span, span, x, y, z, vx, vy, vz, size, fall, alpha });
      color.set([tint.r, tint.g, tint.b], next * 3);
      next = (next + 1) % DROPS;
    },
    update(dt) {
      let alive = 0;
      for (let i = 0; i < DROPS; i++) {
        const d = data[i];
        d.life = Math.max(0, d.life - dt);
        if (d.life > 0) alive++;
        d.vy -= d.fall * dt;
        d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
        const t = 1 - d.life / d.span;
        const smoke = d.alpha < 0.6;
        position[i * 3] = d.x; position[i * 3 + 1] = d.y; position[i * 3 + 2] = d.z;
        look[i * 2] = d.size * (smoke ? 0.6 + t * 1.6 : 1 - t * 0.6);
        look[i * 2 + 1] = d.life > 0 ? d.alpha * (smoke ? (1 - t) * Math.min(1, t * 6) : 1) : 0;
      }
      points.visible = alive > 0;
      if (alive) for (const a of Object.values(g.attributes)) a.needsUpdate = true;
    },
  };
}

// cars and drones: groups with the meshes that paint can stick to
export function createShots(cars, drones) {
  const group = new THREE.Group();
  const balls = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.07, 1), new THREE.MeshStandardMaterial({ roughness: 0.25, name: 'paint' }), config.combat.shots);
  balls.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(config.combat.shots * 3), 3);
  balls.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  balls.frustumCulled = false;
  balls.visible = false;
  const splats = createSplats();
  const drops = createDrops();
  group.add(balls, splats.mesh, drops.points);

  const stuck = Array.from({ length: config.combat.splats }, () => ({ owner: null, on: null, matrix: new THREE.Matrix4() }));
  const ray = new THREE.Raycaster();
  const found = [];
  const [p, n, s] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const [q, twist] = [new THREE.Quaternion(), new THREE.Quaternion()];
  const [m, own] = [new THREE.Matrix4(), new THREE.Matrix4()];
  const tilt = new THREE.Euler();
  let painted = 0;
  let ended = 0;
  let smoke = 0;
  let fired = 0;
  const v = (wide) => (Math.random() - 0.5) * wide;

  function burst(hit, amount) {
    if (hit.weapon === 'paint') {
      for (let i = 0; i < 9 * amount; i++) drops.add(hit.x, hit.y, hit.z, hit.nx * 2.2 + v(3.4), hit.ny * 2.2 + 1 + v(3.4), hit.nz * 2.2 + v(3.4), 0.05 + Math.random() * 0.09, 0.3 + Math.random() * 0.3, PAINTS[hit.color]);
      return;
    }
    const big = hit.weapon === 'thumper';
    if (big) for (let i = 0; i < 6; i++) drops.add(hit.x + v(1.1), hit.y + 0.3 + v(0.9), hit.z + v(1.1), 0, 0.5, 0, 1.2, 0.24, FIRE, 0.58, 0);
    for (let i = 0; i < (big ? 26 : 12) * amount; i++) {
      const push = big ? 5 : 3;
      drops.add(hit.x, hit.y, hit.z, hit.nx * push + v(push * 2), hit.ny * push + 1.5 + v(push * 1.4), hit.nz * push + v(push * 2), 0.03 + Math.random() * 0.04, 0.2 + Math.random() * 0.35, SPARK);
    }
    for (let i = 0; i < (big ? 11 : 2) * amount; i++) drops.add(hit.x + hit.nx * 0.2 + v(big ? 1.6 : 0.1), hit.y + 0.15 + v(big ? 0.8 : 0.1), hit.z + hit.nz * 0.2 + v(big ? 1.6 : 0.1), hit.nx * 0.5 + v(big ? 2 : 0.4), 0.9 + Math.random() * 0.6, hit.nz * 0.5 + v(big ? 2 : 0.4), big ? 1 : 0.28, big ? 1.1 + Math.random() * 0.5 : 0.7, SMOKE, 0.42, -0.3);
  }

  // Where a car or a drone is drawn in this picture.
  function placeOf(thing, on, alpha) {
    const a = thing.prev;
    const turn = Math.atan2(Math.sin(thing.heading - a.heading), Math.cos(thing.heading - a.heading));
    if (on === 'car') return own.makeRotationY(lerp(a.heading, thing.heading, alpha)).setPosition(lerp(a.x, thing.x, alpha), lerp(a.y, thing.y, alpha), lerp(a.z, thing.z, alpha));
    return own.makeRotationFromEuler(tilt.set(0, a.heading + turn * alpha, 0)).setPosition(lerp(a.x, thing.x, alpha), lerp(a.y, thing.y, alpha), lerp(a.z, thing.z, alpha));
  }

  // The exact place on the body: a ray against the meshes that are drawn now.
  function onBody(splat, targets) {
    const reach = splat.on === 'car' ? 1.6 : 1;
    ray.ray.origin.set(splat.x, splat.y, splat.z).addScaledVector(n.set(splat.nx, splat.ny, splat.nz), reach);
    ray.ray.direction.copy(n).negate();
    ray.far = reach + (splat.on === 'car' ? typeOf(splat.owner).half * 2 : 1);
    found.length = 0;
    targets.traverse((o) => { if (o.isInstancedMesh && o.visible && !o.material.transparent) { o.boundingSphere = null; ray.intersectObject(o, false, found); } });
    if (!found.length) return false;
    const first = found.reduce((a, b) => (b.distance < a.distance ? b : a));
    first.object.getMatrixAt(first.instanceId, m);
    p.copy(first.point);
    n.copy(first.face.normal).transformDirection(m);
    if (n.dot(ray.ray.direction) > 0) n.negate();
    return true;
  }

  function stick(state, number, alpha) {
    const { length } = state.combat.splats;
    const splat = state.combat.splats[number % length];
    const place = stuck[number % length];
    const moving = splat.on === 'car' || splat.on === 'drone';
    place.on = null;
    if (moving) { if (!onBody(splat, splat.on === 'car' ? cars : drones)) return; }
    else { p.set(splat.x, splat.y, splat.z); n.set(splat.nx, splat.ny, splat.nz); }
    q.setFromUnitVectors(FRONT, n).multiply(twist.setFromAxisAngle(FRONT, vary(number) * 6.28));
    const gun = splat.weapon !== 'paint';
    const size = splat.weapon === 'zapper' ? 0.2 + vary(number + 5) * 0.08 : splat.weapon === 'thumper' ? 1.4 + vary(number + 5) * 0.4 : splat.on === 'drone' ? 0.42 + vary(number + 5) * 0.2 : splat.on === 'car' ? 0.4 + vary(number + 5) * 0.25 : 0.7 + vary(number + 5) * 0.55;
    place.matrix.compose(p.addScaledVector(n, 0.014), q, s.set(size, size, size));
    if (moving) place.matrix.premultiply(m.copy(placeOf(splat.owner, splat.on, alpha)).invert());
    place.on = splat.on;
    place.owner = splat.owner;
    place.born = splat.owner?.born;
    splats.mesh.setColorAt(number % length, gun ? MARK : PAINTS[splat.color]);
    splats.place.setXY(number % length, gun ? 2 / 3 : (number % 2) / 3, (Math.floor(number / 2) % 2) * 0.5);
    splats.place.needsUpdate = splats.mesh.instanceColor.needsUpdate = true;
  }

  return {
    group,
    setHeight(pixels) { drops.material.uniforms.height.value = pixels; },
    update(state, alpha, dt, amount) {
      const { combat } = state;
      let count = 0;
      for (const shot of combat.shots) {
        if (!shot.on) continue;
        p.set(lerp(shot.prev.x, shot.x, alpha), lerp(shot.prev.y, shot.y, alpha), lerp(shot.prev.z, shot.z, alpha));
        q.setFromUnitVectors(FRONT, n.set(shot.vx, shot.vy, shot.vz).normalize());
        const { size, color } = FLYING[shot.weapon] ?? FLYING.paint;
        balls.setMatrixAt(count, m.compose(p, q, s.set(...size)));
        balls.setColorAt(count++, color ?? PAINTS[shot.color]);
        if (shot.weapon === 'thumper' && dt > 0) drops.add(p.x, p.y, p.z, v(0.3), 0.3, v(0.3), 0.16, 0.45, SMOKE, 0.35, 0);
      }
      balls.count = count;
      balls.visible = count > 0;
      if (count) balls.instanceMatrix.needsUpdate = balls.instanceColor.needsUpdate = true;

      // Another game or a jump back: start again.
      if (combat.painted < painted) painted = 0;
      if (combat.ended < ended) ended = 0;
      if (combat.fired < fired) fired = 0;
      // A short flash in front of a gun.
      for (fired = Math.max(fired, combat.fired - combat.shots.length); fired < combat.fired; fired++) {
        const shot = combat.shots[fired % combat.shots.length];
        const { flash } = FLYING[shot.weapon] ?? FLYING.paint;
        if (!flash) continue;
        n.set(shot.vx, shot.vy, shot.vz).normalize();
        drops.add(shot.prev.x + n.x * 0.95, shot.prev.y - 0.08 + n.y * 0.95, shot.prev.z + n.z * 0.95, 0, 0, 0, shot.weapon === 'thumper' ? 0.5 : 0.3, 0.09, flash, 0.58, 0);
      }
      for (painted = Math.max(painted, combat.painted - combat.splats.length); painted < combat.painted; painted++) stick(state, painted, alpha);
      for (ended = Math.max(ended, combat.ended - combat.hits.length); ended < combat.ended; ended++) burst(combat.hits[ended % combat.hits.length], amount);

      // What is shut down smokes a little: drones, and police cars that guns stopped, with a spark now and then.
      smoke -= dt;
      if (smoke <= 0) {
        smoke = 0.09 / amount;
        const { drones } = state.police;
        for (let i = 0; i < state.drones.length + drones.length; i++) {
          const d = i < state.drones.length ? state.drones[i] : drones[i - state.drones.length];
          if (d.on && d.down > 0) drops.add(d.x, d.y + 0.35, d.z, v(0.5), 1.1, v(0.5), 0.65, 1.1, SMOKE, 0.4, -0.3);
        }
        for (let i = 0; i < state.cars.length; i++) {
          const car = state.cars[i];
          if (!car.on || car.role !== 'wreck' || car.broken !== 'gun') continue;
          const x = car.x + Math.sin(car.heading) * 1.3;
          const z = car.z + Math.cos(car.heading) * 1.3;
          // Thicker than the smoke of a small drone, so it is seen over a whole car.
          for (let n = 0; n < 2; n++) drops.add(x + v(0.8), car.y + 0.9, z + v(0.8), v(0.4), 0.8 + Math.random() * 0.6, v(0.4), 1.1, 1.6, DARK_SMOKE, 0.58, -0.3);
          if (Math.random() < 0.3) for (let n = 0; n < 6; n++) drops.add(x + v(1), car.y + 0.9, z + v(1), v(4), 2 + v(2), v(4), 0.07, 0.35, SPARK);
        }
      }
      drops.update(dt);

      let any = false;
      for (let i = 0; i < stuck.length; i++) {
        const place = stuck[i];
        if (place.owner && (!place.owner.on || place.owner.born !== place.born)) place.on = null;
        if (!place.on) splats.mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
        else {
          any = true;
          splats.mesh.setMatrixAt(i, place.owner ? m.multiplyMatrices(placeOf(place.owner, place.on, alpha), place.matrix) : place.matrix);
        }
      }
      splats.mesh.visible = any;
      if (any) splats.mesh.instanceMatrix.needsUpdate = true;
    },
    count: () => stuck.filter((one) => one.on).length,
  };
}
