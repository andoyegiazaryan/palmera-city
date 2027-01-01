// Draws all cars. Cars of one type are drawn together, and all types share one atlas and two materials.
// Close cars have glass and turning wheels. Cars farther away are one simple mesh.
import * as THREE from 'three';
import { config } from '../config.js';
import { PAINTS } from '../data/cars.js';
import { GOLDEN } from '../data/secrets.js';
import { OWN_TYPES, WHEELS, WINGS } from '../data/tuning.js';
import { carType, scaleOf, typeOf } from '../sim/types.js';
import { contactShadow } from './shadow.js';
import { createPool } from './crowd.js';
import { addCarLook, addCarSpace, dyed, lookOf, markWheels, wheelless } from './carLook.js';
import { addLamps } from './policeView.js';

// Cars that can be there at the same time: the player's, those he left, the traffic with High, the police, and the
// police cars that were shut down in one chase. It can get more, when cars that nobody may remove pile up in view:
// then the ones over this number are not drawn.
const ROOM = 1 + config.traffic.parked + config.quality.high.traffic + config.police.cars.at(-1) * 2;
const RETRY = 5000;                          // milliseconds until a car that could not be loaded is tried again
const VIEW = Math.cos(1.12);
const lerp = THREE.MathUtils.lerp;

// The gold paint is metal: it mirrors the sky.
const GOLD = PAINTS[GOLDEN.paint].map((v) => v.toFixed(4)).join(', ');

// The color of a vertex says where the paint is (red), and how open it is to the sky (green).
function carMaterial(textures, options) {
  const material = new THREE.MeshStandardMaterial({ map: textures.color, roughnessMap: textures.data, metalnessMap: textures.data, metalness: 1, roughness: 1, ...options });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 color;\nvarying float vSky;\nvarying float vGold;')
      .replace('#include <color_vertex>', `#include <color_vertex>
        vSky = color.g;
        vGold = 0.0;
        #ifdef USE_INSTANCING_COLOR
          vGold = color.r * ( 1.0 - step( 0.01, distance( instanceColor.rgb, vec3( ${GOLD} ) ) ) );
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSky;\nvarying float vGold;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.3, vGold );')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix( metalnessFactor, 1.0, vGold );')
      // Polished metal throws the sun back so hard that it glows like a lamp on High: the gold stays gold.
      .replace('#include <opaque_fragment>', 'outgoingLight = mix( outgoingLight, min( outgoingLight, vec3( 1.7, 1.2, 0.5 ) ), vGold );\n#include <opaque_fragment>')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= vSky;\nreflectedLight.indirectSpecular *= vSky;');
    addCarLook(shader);              // last but one: it takes the color of the copy apart
    addLamps(shader);
  };
  material.customProgramCacheKey = () => 'car';
  return material;
}

// height: of the ground outside the city, so cars tilt on slopes
export function createFleet(assets, state, height) {
  const group = new THREE.Group();
  const solid = carMaterial(assets.cars, { name: 'car', envMapIntensity: 1.25 });
  const glass = carMaterial(assets.cars, { name: 'carGlass', envMapIntensity: 1.6, transparent: true, opacity: 0.78 });
  glass.defines.CAR_GLASS = '';
  const models = new Map();                  // type: its meshes, or null while it loads
  const ready = {};                          // types that can be drawn, read by the simulation
  const leans = [];                          // how much each car leans at the moment
  const paints = PAINTS.map((c) => new THREE.Color(...c));
  const spots = createPool(contactShadow(1, 1), (mesh) => { mesh.renderOrder = 3; });
  spots.reserve(ROOM);
  group.add(spots.group);

  function build(type, scene) {
    const model = { group: new THREE.Group(), near: 0, far: 0, wheels: 0, pools: [] };
    const part = (name, material, cast, room) => {
      const mesh = scene.getObjectByName(name);
      let found = null;
      mesh.traverse((o) => { if (o.isMesh && (o.material.name === 'glass') === (material === glass)) found = o; });
      // Stripes need to know where a point is on the car. Only a car that can be his own gets that.
      if (name !== 'wheel' && material === solid && OWN_TYPES.includes(type)) addCarSpace(found.geometry, found.matrixWorld);
      if (name === 'far' && OWN_TYPES.includes(type)) markWheels(found.geometry, found.matrixWorld, carType(type));
      const pool = createPool({ geometry: found.geometry, material }, (m) => {
        m.castShadow = cast;
        m.receiveShadow = true;
        if (material === glass) m.renderOrder = 5;
        // The shader needs a color for every copy, also for parts without paint.
        m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3).fill(1), 3);
      });
      pool.reserve(room);
      model.group.add(pool.group);
      model.pools.push(pool);
      return { pool, own: found.matrixWorld.clone() };
    };
    scene.updateMatrixWorld(true);
    model.body = part('near', solid, true, ROOM);
    // Police cars have dark windows that nobody looks through: they are part of the body.
    model.glass = type === 'police' ? null : part('near', glass, false, ROOM);
    model.wheel = part('wheel', solid, true, ROOM * 4);
    // Police cars far away cast no real shadow, only the soft one on the ground.
    model.simple = part('far', solid, type !== 'police', ROOM);
    model.cold = type === 'police';          // not on the graphics card yet
    group.add(model.group);
    models.set(type, model);
    ready[type] = true;
  }

  function load(type) {
    models.set(type, null);
    assets.loadCar(type).then((scene) => build(type, scene)).catch(() => { setTimeout(() => models.delete(type), RETRY); });
  }

  function drop(type) {
    const model = models.get(type);
    group.remove(model.group);
    for (const { mesh } of model.pools) { mesh.geometry.dispose(); mesh.dispose(); }
    models.delete(type);
    delete ready[type];
  }

  const wanted = new Set();
  function chooseModels() {
    wanted.clear();
    wanted.add('police');                    // loaded early, so the first one is there in time
    for (const type of state.traffic.types) wanted.add(type);
    for (const car of state.cars) if (car.on) wanted.add(car.type);
    for (const type of wanted) if (!models.has(type)) load(type);
    for (const [type, model] of models) if (model && !wanted.has(type)) drop(type);
  }
  // The car that he starts in is loaded with the city, see assets.js.
  for (const type of OWN_TYPES) if (assets.models[type]) build(type, assets.models[type]);

  // The wheels and wings that he chose for his own car, from their own file. Until it has come, the car has the
  // wheels that it came with and no wing.
  const chrome = carMaterial(assets.cars, { name: 'carParts', envMapIntensity: 1.25 });
  chrome.defines.CAR_PARTS = '';
  let parts = null;                          // null until asked for
  function loadParts() {
    parts = { wheels: [], wings: [], ready: false };
    assets.loadParts().then((scene) => {
      scene.updateMatrixWorld(true);
      const piece = (name, room) => {
        let found = null;
        scene.getObjectByName(name).traverse((o) => { if (o.isMesh) found = o; });
        const pool = createPool({ geometry: found.geometry, material: chrome }, (m) => {
          m.castShadow = m.receiveShadow = true;
          m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3).fill(1), 3);
        });
        pool.reserve(room);
        group.add(pool.group);
        return { pool, own: found.matrixWorld.clone(), geometry: found.geometry, count: 0 };
      };
      for (let i = 1; i < WHEELS; i++) parts.wheels.push(piece(`wheel-${i}`, 4 * OWN_TYPES.length));
      for (let i = 1; i < WINGS.length; i++) {
        const wing = piece(`wing-${i}`, 1);
        addCarSpace(wing.geometry, wing.own);                  // stripes run on over the wing
        parts.wings.push(wing);
      }
      parts.ready = true;
    }).catch(() => { setTimeout(() => { parts = null; }, RETRY); });
  }

  const own = new THREE.Matrix4();
  const body = new THREE.Matrix4();
  const m = new THREE.Matrix4();
  const w = new THREE.Matrix4();
  const spin = new THREE.Matrix4();
  const half = new THREE.Matrix4().makeRotationY(Math.PI);
  const fit = new THREE.Matrix4();
  const sportsWheel = carType('sports').wheel;
  const tilt = new THREE.Euler();
  const white = new THREE.Color(1, 1, 1);
  const tinted = new THREE.Color();
  const stripped = new THREE.Color();
  const tintedGlass = new THREE.Color();
  const flat = new THREE.Quaternion();
  const spot = new THREE.Vector3();
  const size = new THREE.Vector3();
  const set = ({ pool, own: place }, i, matrix, color) => {
    pool.mesh.setMatrixAt(i, m.multiplyMatrices(matrix, place));
    if (color) pool.mesh.setColorAt(i, color);
  };

  // All four wheels stand on the ground.
  const slope = new THREE.Euler(0, 0, 0, 'YXZ');
  function slopeOf(type, x, z, heading) {
    slope.set(0, heading, 0);
    if (height(x, z) === 0) return;
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    const [front, rear] = type.axles;
    const [forward, back] = [height(x + sin * front, z + cos * front), height(x + sin * rear, z + cos * rear)];
    const [left, right] = [height(x + cos * type.track, z - sin * type.track), height(x - cos * type.track, z + sin * type.track)];
    slope.set(-Math.atan2(forward - back, front - rear), heading, Math.atan2(left - right, type.track * 2));
  }

  // The number of the police car nearest to the camera, or -1.
  function nearestPolice(eye) {
    let best = -1;
    let least = Infinity;
    for (let i = 0; i < state.cars.length; i++) {
      const car = state.cars[i];
      if (!car.on || car.type !== 'police') continue;
      const d = (car.x - eye.x) ** 2 + (car.z - eye.z) ** 2;
      if (d < least) { least = d; best = i; }
    }
    return best;
  }

  const screen = { position: new THREE.Vector3(), heading: 0 };
  return {
    group, ready, screen,
    // How many types are loaded, for the debug panel.
    count: () => Object.keys(ready).filter((type) => type !== 'police').length,
    // eye and look: position and direction of the camera
    update(alpha, dt, eye, look, level) {
      chooseModels();
      const mine = state.cars[state.players[0].car];
      const closest = nearestPolice(eye);
      let dark = 0;
      for (const model of models.values()) if (model) model.near = model.far = model.wheels = 0;
      // The garage needs the parts for his own car; on the road only when one of them is on it.
      const trying = state.garage.phase !== 'off' && state.garage.mine;
      let worn = false;
      for (let i = 0; i < OWN_TYPES.length; i++) {
        const { on } = state.tunings[OWN_TYPES[i]];
        if (on.wheels || on.wing) worn = true;
      }
      if (!parts && (trying || worn)) loadParts();
      if (parts?.ready) {
        for (const piece of parts.wheels) piece.count = 0;
        for (const piece of parts.wings) piece.count = 0;
        parts.shadow = false;
      }
      for (let i = 0; i < state.cars.length; i++) {
        const car = state.cars[i];
        const model = models.get(car.type);
        if (!car.on || !model) continue;
        const p = car.prev;
        const x = lerp(p.x, car.x, alpha);
        const y = lerp(p.y, car.y, alpha);
        const z = lerp(p.z, car.z, alpha);
        const heading = lerp(p.heading, car.heading, alpha);
        const lean = leans[i] ??= { car: null, pitch: 0, roll: 0, speed: 0 };
        const speed = car.vx * Math.sin(car.heading) + car.vz * Math.cos(car.heading);
        if (lean.car !== car) Object.assign(lean, { car, pitch: 0, roll: 0, speed });
        const steer = lerp(p.steer, car.steer, alpha);
        // The body leans a little in turns, and dips when braking.
        if (dt > 0) {
          const push = THREE.MathUtils.clamp((speed - lean.speed) / dt / 26, -1, 1);
          lean.pitch += (-push * 0.028 - lean.pitch) * Math.min(1, dt * 7);
          lean.roll += (THREE.MathUtils.clamp(steer * speed * 0.028, -0.055, 0.055) - lean.roll) * Math.min(1, dt * 7);
        }
        lean.speed = speed;

        const dx = x - eye.x;
        const dz = z - eye.z;
        const d = Math.hypot(dx, dz);
        if (car !== mine && (d > level.load || (d > 30 && dx * look.x + dz * look.z < d * VIEW))) continue;
        // A giant car is the same model, drawn bigger. It grows and shrinks softly. The wheels and the parts are
        // placed as on the car of normal size, and all of it is scaled from the ground under its middle.
        const type = carType(car.type);
        const scale = scaleOf(car);
        slopeOf(typeOf(car), x, z, heading);
        own.makeRotationFromEuler(slope).setPosition(x, y, z);
        flat.setFromEuler(slope);
        spot.set(0, 0.055, type.middle * scale).applyMatrix4(own);
        spots.mesh.setMatrixAt(dark++, m.compose(spot, flat, size.set(type.half * 3.2 * scale, 1, type.length * 1.29 * scale)));
        if (scale !== 1) own.scale(size.setScalar(scale));
        const chosen = lookOf(car.tune);
        const paint = chosen ? dyed(tinted, paints[car.paint], chosen) : paints[car.paint];
        const wheels = parts?.ready ? parts.wheels[(car.tune?.wheels ?? 0) - 1] : undefined;
        const wing = parts?.ready ? parts.wings[(car.tune?.wing ?? 0) - 1] : undefined;
        // Of the police cars only the nearest one is drawn in detail: the others are simple, also up close. His own
        // wheels and wing are there also on the simple model, whose own wheels are then left out of the picture. Its
        // shadow still has them, so the parts cast none of their own there, and cost two draw calls as up close.
        if (car !== mine && (d > level.carDetail || (car.type === 'police' && i !== closest))) {
          set(model.simple, model.far++, own, wheels ? wheelless(stripped, paint) : paint);
          if (car.type !== 'police' && d < level.shadowRange + 12) model.shadow = true;
          if (wing) set(wing, wing.count++, own, paint);
          if (!wheels) continue;
        } else {
          body.makeRotationFromEuler(tilt.set(lean.pitch, 0, -lean.roll)).premultiply(own);
          set(model.body, model.near, body, paint);
          if (model.glass) set(model.glass, model.near, body, chosen ? dyed(tintedGlass, white, chosen) : white);
          model.near++;
          if (wing) set(wing, wing.count++, body, paint);
          if (wheels || wing) parts.shadow = true;
        }
        const turn = lerp(p.wheelSpin, car.wheelSpin, alpha);
        for (let k = 0; k < 4; k++) {
          const s = k % 2 ? -1 : 1;
          w.makeRotationY(k < 2 ? -steer : 0).setPosition(s * type.track, type.wheel, type.axles[k < 2 ? 0 : 1]).multiply(spin.makeRotationX(turn));
          if (s < 0) w.multiply(half);       // the outside of the wheel looks outwards
          w.premultiply(own);
          // The wheels that he can buy have the size of those of the sports car.
          if (wheels) set(wheels, wheels.count++, car.type === 'sports' ? w : w.multiply(fit.makeScale(1, type.wheel / sportsWheel, type.wheel / sportsWheel)), null);
          else set(model.wheel, model.wheels++, w, null);
        }
      }
      show(spots, dark);
      if (parts?.ready) {
        for (const piece of [...parts.wheels, ...parts.wings]) {
          show(piece.pool, piece.count);
          piece.pool.mesh.castShadow = parts.shadow;
        }
      }
      for (const model of models.values()) {
        if (!model) continue;
        // With the first crime the police cars are drawn once, too small to see, so that the picture does not
        // stop when the first one comes.
        if (model.cold && state.chaos.points > 0) {
          model.cold = false;
          if (!model.near && !model.far) { model.pools.forEach(prepare); continue; }
        }
        show(model.body.pool, model.near);
        if (model.glass) show(model.glass.pool, model.near);
        show(model.wheel.pool, model.wheels);
        show(model.simple.pool, model.far);
        model.simple.pool.mesh.castShadow = Boolean(model.shadow);
        model.shadow = false;
      }
      const p = mine.prev;
      screen.position.set(lerp(p.x, mine.x, alpha), lerp(p.y, mine.y, alpha), lerp(p.z, mine.z, alpha));
      screen.heading = lerp(p.heading, mine.heading, alpha);
    },
  };

  function prepare({ mesh }) {
    mesh.setMatrixAt(0, m.makeScale(0, 0, 0));
    mesh.count = 1;
    mesh.visible = true;
    mesh.instanceMatrix.needsUpdate = true;
  }

  function show({ mesh }, count) {
    // Never more than there is room for, or the graphics card draws none of them.
    mesh.count = Math.min(count, mesh.instanceMatrix.count);
    mesh.visible = count > 0;
    if (!count) return;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}
