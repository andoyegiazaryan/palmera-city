// The small map while playing, and the full map in the pause menu. Both use one picture of the
// city, drawn once from the city data. North (-z) is up.
import { config } from '../config.js';
import { HOMES } from '../data/homes.js';
import { PIER, stadiumLine, towerPlan } from '../data/landmarks.js';
import { shapeOutline } from '../data/shape.js';
import { goalOf } from '../sim/mission.js';
import { bodyOf } from '../state.js';

const COLORS = {
  sea: '#79b4cb', shallow: '#a5cfd6', sand: '#e7d6a9', land: '#a9bd84', road: '#64676a', line: '#d9b64a', block: '#ddd8cb',
  grass: '#9dbb78', pavers: '#cfc3b0', path: '#d9cfba', parking: '#a5a6a5', pool: '#62b9d2', tree: '#6f9a55', hedge: '#7da35f',
  plaster: '#c49f80', brick: '#b0765c', glass: '#8ea5b5', hall: '#a39c92', church: '#c98f5f', container: '#7f8f98', tower: '#4f86ab', stadium: '#e9e6de', pier: '#b08d63', edge: '#00000038',
};

// Everything that does not move. scale: pixels per meter
function drawCity(city, scale) {
  const side = Math.max(city.limits.x1 - city.limits.x0, city.limits.z1 - city.limits.z0) + 60;
  const x0 = (city.limits.x0 + city.limits.x1 - side) / 2;
  const z0 = (city.limits.z0 + city.limits.z1 - side) / 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.round(side * scale);
  const g = canvas.getContext('2d');
  g.scale(scale, scale);
  g.translate(-x0, -z0);
  const fill = (color, x, z, w, d) => { g.fillStyle = color; g.fillRect(x - w / 2, z - d / 2, w, d); };
  const dots = (color, list, size) => {
    g.fillStyle = color;
    g.beginPath();
    for (const [x, z, s = 1] of list) { g.moveTo(x + size * s, z); g.arc(x, z, size * s, 0, 7); }
    g.fill();
  };

  fill(COLORS.land, x0 + side / 2, z0 + side / 2, side, side);
  if (city.beach) {
    const { shore, beach } = city;
    fill(COLORS.sea, (x0 + shore) / 2, z0 + side / 2, shore - x0, side);
    fill(COLORS.shallow, shore - beach.width / 2, z0 + side / 2, beach.width, side);
    // The sand ends where it is as low as the water.
    const [near, far] = beach.slope.slice(1, 3);
    const dry = near[0] + ((far[0] - near[0]) * (beach.sea - near[1])) / (far[1] - near[1]);
    fill(COLORS.sand, shore - dry / 2, z0 + side / 2, dry, side);
  }
  if (city.harbor) {
    const { corner, quay, east, other, inlet } = city.harbor;
    fill(COLORS.sea, 0, (inlet.z + quay) / 2, inlet.half * 2, quay - inlet.z + 1);
    fill(COLORS.sea, (corner.x + east) / 2, (quay + other) / 2, east - corner.x, other - quay);
    // Water around the round corner of the harbor
    g.fillStyle = COLORS.sea;
    g.beginPath();
    g.moveTo(corner.x, quay);
    g.arc(corner.x, corner.z, corner.r, Math.PI / 2, Math.PI);
    g.lineTo(x0, corner.z);
    g.lineTo(x0, z0 + side);
    g.lineTo(corner.x, z0 + side);
    g.fill();
  }
  g.lineCap = 'round';
  const roads = (color, width) => {
    g.strokeStyle = color;
    for (const r of city.roads) {
      g.lineWidth = width ?? r.width;
      g.beginPath();
      g.moveTo(...r.from);
      g.lineTo(...r.to);
      g.stroke();
    }
  };
  roads(COLORS.road);
  roads(COLORS.line, 0.7);
  const shape = (points) => { g.beginPath(); points.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.fill(); };
  g.fillStyle = COLORS.block;
  for (const b of city.blocks) {
    if (b.shape) { shape(shapeOutline(b.shape, 0, 4)); continue; }
    g.beginPath();
    g.roundRect ? g.roundRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d, typeof b.corner === 'number' ? b.corner : [2, 3, 0, 1].map((i) => b.corner[i])) : g.rect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d);
    g.fill();
  }
  for (const a of city.areas) {
    g.fillStyle = COLORS[a.style] ?? COLORS.path;
    if (a.points) shape(a.points);
    else fill(g.fillStyle, a.x, a.z, a.w, a.d);
  }
  for (const p of city.pools) fill(COLORS.pool, p.x, p.z, p.w, p.d);
  dots(COLORS.pool, city.fountains.map((f) => [f.x, f.z, f.r]), 1);
  g.strokeStyle = COLORS.hedge;
  g.lineWidth = 1;
  for (const h of city.hedges) { g.beginPath(); g.moveTo(...h.from); g.lineTo(...h.to); g.stroke(); }
  dots(COLORS.tree, city.trees, 3.2);
  g.strokeStyle = COLORS.edge;
  g.lineWidth = 0.8;
  for (const b of city.buildings) {
    fill(COLORS[b.style] ?? COLORS.plaster, b.x, b.z, b.w, b.d);
    g.strokeRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d);
  }
  for (const c of city.containers) {
    g.save();
    g.translate(c.x, c.z);
    g.rotate(-(c.angle ?? 0));
    fill(COLORS.container, 0, 0, 6, 2.4);
    g.restore();
  }
  for (const l of city.landmarks) {
    const at = (points) => points.map(([x, z]) => [l.x + x, l.z + z]);
    if (l.kind === 'tower') { g.fillStyle = COLORS.tower; shape(at(towerPlan(17))); g.stroke(); }
    if (l.kind === 'stadium') {
      const line = stadiumLine();
      for (const [out, color] of [[19, COLORS.stadium], [0, COLORS.grass]]) { g.fillStyle = color; shape(at(line.map((p) => [p.x + p.nx * out, p.z + p.nz * out]))); g.stroke(); }
    }
    if (l.kind === 'pier') {
      fill(COLORS.pier, l.x - PIER.length / 2, l.z, PIER.length, PIER.half * 2);
      fill(COLORS.pier, l.x - PIER.length - PIER.head.length / 2, l.z, PIER.head.length, PIER.head.half * 2);
    }
  }
  dots(COLORS.tree, city.palms, 1.5);
  return { canvas, x0, z0, side };
}

// The garage: the can of paint of its sign, on a white dot.
function paintCan(g, size) {
  g.beginPath();
  g.arc(0, 0, size, 0, 7);
  g.fillStyle = '#fff';
  g.fill();
  g.lineWidth = size * 0.22;
  g.strokeStyle = '#2b2622';
  g.stroke();
  g.fillStyle = '#6b7178';
  g.fillRect(-size * 0.48, -size * 0.2, size * 0.96, size * 0.82);
  g.fillStyle = '#c3261f';
  g.fillRect(-size * 0.54, -size * 0.3, size * 1.08, size * 0.24);
  g.fillRect(-size * 0.3, -size * 0.1, size * 0.2, size * 0.5);
  g.beginPath();
  g.arc(0, -size * 0.24, size * 0.4, Math.PI, 0);
  g.lineWidth = size * 0.14;
  g.stroke();
}

// The pizza shop: its pizza, on a white dot.
const pie = new Image();
pie.src = 'assets/ui/pizza-1.webp';
function pizza(g, size) {
  g.beginPath();
  g.arc(0, 0, size, 0, 7);
  g.fillStyle = '#fff';
  g.fill();
  g.lineWidth = size * 0.22;
  g.strokeStyle = '#2b2622';
  g.stroke();
  if (pie.complete && pie.naturalWidth) g.drawImage(pie, -size * 0.82, -size * 0.82, size * 1.64, size * 1.64);
}
// Where the pizza goes.
const GOAL = '#ff6a00';

// A secret that he found: a star.
function secretStar(g, size) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5;
    const r = i % 2 ? size * 0.5 : size * 1.15;
    g.lineTo(Math.sin(a) * r, -Math.cos(a) * r);
  }
  g.closePath();
  g.lineWidth = size * 0.34;
  g.lineJoin = 'round';
  g.strokeStyle = '#2b2622';
  g.stroke();
  g.fillStyle = '#ffd23f';
  g.fill();
}

// A home: a house on a dot. Yellow while it is for sale, like its sign; white with a green check when it is his.
// Its yellow is not the one of the arrow: the tests find the arrow by its color.
function houseIcon(g, size, owned) {
  g.beginPath();
  g.arc(0, 0, size, 0, 7);
  g.fillStyle = owned ? '#fff' : '#ffb81c';
  g.fill();
  g.lineWidth = size * 0.22;
  g.strokeStyle = '#2b2622';
  g.stroke();
  g.beginPath();
  g.moveTo(-size * 0.7, -size * 0.02);
  g.lineTo(0, -size * 0.68);
  g.lineTo(size * 0.7, -size * 0.02);
  g.lineTo(size * 0.46, -size * 0.02);
  g.lineTo(size * 0.46, size * 0.56);
  g.lineTo(-size * 0.46, size * 0.56);
  g.lineTo(-size * 0.46, -size * 0.02);
  g.closePath();
  g.fillStyle = '#1d3f57';
  g.fill();
  if (!owned) return;
  g.beginPath();
  g.arc(size * 0.55, size * 0.5, size * 0.48, 0, 7);
  g.fillStyle = '#2fae4a';
  g.fill();
  g.beginPath();
  g.moveTo(size * 0.33, size * 0.52);
  g.lineTo(size * 0.5, size * 0.68);
  g.lineTo(size * 0.8, size * 0.34);
  g.lineWidth = size * 0.17;
  g.strokeStyle = '#fff';
  g.stroke();
}

// The player: an arrow that points along +y of the canvas turned by the heading.
function arrow(g, size) {
  g.beginPath();
  g.moveTo(0, size);
  g.lineTo(size * 0.72, -size * 0.8);
  g.lineTo(0, -size * 0.38);
  g.lineTo(-size * 0.72, -size * 0.8);
  g.closePath();
  g.lineWidth = size * 0.34;
  g.lineJoin = 'round';
  g.strokeStyle = '#2b2622';
  g.stroke();
  g.fillStyle = '#ffc52e';
  g.fill();
}

// Dots for others: the simulation can put them into state.marks as { x, z, kind }.
const MARKS = { police: '#2f6fe0', drone: '#d43c3c', thief: '#8a3fc0' };
const markDot = (kind) => (g, size) => carDot(g, size, MARKS[kind]);

// The player's own car, while he walks.
function carDot(g, size, color = '#fff') {
  g.beginPath();
  g.arc(0, 0, size, 0, 7);
  g.lineWidth = size * 0.55;
  g.strokeStyle = '#2b2622';
  g.stroke();
  g.fillStyle = color;
  g.fill();
}

export function createMap(city) {
  const c = config.map;
  const small = document.getElementById('minimap');
  const large = document.getElementById('map');
  const g = small.getContext('2d');
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  let picture = null;
  let wait = 0;
  const need = () => { picture ??= drawCity(city, c.detail); };
  // Where the secrets are, in the order of the saved game. Only the found ones are on the map.
  const { golden, roof, tunnel } = city.secrets ?? {};
  const places = city.secrets ? [golden, roof, tunnel] : [];

  return {
    // Turns with the player: what is in front of him is up.
    update(state, dt) {
      wait -= dt;
      if (wait > 0) return;
      wait = 1 / c.perSecond;
      need();
      const player = state.players[0];
      const body = bodyOf(state, player);
      const facing = player.driving ? body.heading : player.view;
      const size = Math.round(c.size * ratio);
      if (small.width !== size) small.width = small.height = size;
      const scale = size / (c.radius * 2);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = COLORS.land;
      g.fillRect(0, 0, size, size);
      g.translate(size / 2, size * c.below);
      g.rotate(facing - Math.PI);
      g.scale(scale, scale);
      // Sea and land go on where the picture of the city ends.
      if (city.beach) {
        g.fillStyle = COLORS.sea;
        g.fillRect(city.shore - city.beach.width - 400 - body.x, -400, 400, 800);
        if (city.harbor) g.fillRect(city.shore - 400 - body.x, city.harbor.quay - body.z, 400 + city.harbor.east - city.shore, 400);
      }
      // Only the part around the player is copied.
      const reach = c.radius * 1.75;
      const from = (v, start) => Math.max(0, (v - reach - start) * c.detail);
      const [sx, sz] = [from(body.x, picture.x0), from(body.z, picture.z0)];
      const w = Math.min(picture.canvas.width - sx, reach * 2 * c.detail);
      const h = Math.min(picture.canvas.height - sz, reach * 2 * c.detail);
      g.drawImage(picture.canvas, sx, sz, w, h, picture.x0 + sx / c.detail - body.x, picture.z0 + sz / c.detail - body.z, w / c.detail, h / c.detail);
      if (city.paintDoor) {
        g.save();
        g.translate(city.paintDoor.x - body.x, city.paintDoor.z - body.z);
        g.rotate(Math.PI - facing);                                        // upright, however he turns
        paintCan(g, (7 * ratio) / scale);
        g.restore();
      }
      if (city.pizza) {
        g.save();
        g.translate(city.pizza.door.x - body.x, city.pizza.door.z - body.z);
        g.rotate(Math.PI - facing);
        pizza(g, (7 * ratio) / scale);
        g.restore();
      }
      for (let i = 0; i < HOMES.length; i++) {
        g.save();
        g.translate(HOMES[i].door.x - body.x, HOMES[i].door.z - body.z);
        g.rotate(Math.PI - facing);
        houseIcon(g, (7 * ratio) / scale, state.home.owned.includes(HOMES[i].id));
        g.restore();
      }
      for (let i = 0; i < places.length; i++) {
        if (!state.secrets[i]) continue;
        g.save();
        g.translate(places[i].x - body.x, places[i].z - body.z);
        g.rotate(Math.PI - facing);
        secretStar(g, (6 * ratio) / scale);
        g.restore();
      }
      for (const m of state.marks ?? []) {
        g.save();
        g.translate(m.x - body.x, m.z - body.z);
        markDot(m.kind)(g, (4.5 * ratio) / scale);
        g.restore();
      }
      const car = state.cars[player.car];
      // Far away it stays at the edge, so he always finds his car, or where the pizza goes. The middle of the map is
      // ahead of him.
      const atEdge = (thing, size, color) => {
        const ahead = (c.below - 0.5) * 2 * c.radius;
        const [mx, mz] = [Math.sin(facing) * ahead, Math.cos(facing) * ahead];
        const [dx, dz] = [thing.x - body.x - mx, thing.z - body.z - mz];
        const k = Math.min(1, (c.radius * 0.84) / (Math.hypot(dx, dz) || 1));
        g.save();
        g.translate(mx + dx * k, mz + dz * k);
        carDot(g, (size * ratio) / scale, color);
        g.restore();
      };
      if (!player.driving) atEdge(car, 5);
      if (goalOf(state)) atEdge(goalOf(state), 6, GOAL);
      g.rotate(-body.heading);
      arrow(g, (9 * ratio) / scale);
    },

    // The whole city, north up.
    full(state) {
      need();
      // Not getBoundingClientRect: on a turned picture its width is the height.
      const { offsetWidth: width, offsetHeight: height } = large;
      if (!width) return;
      large.width = Math.round(width * ratio);
      large.height = Math.round(height * ratio);
      const f = large.getContext('2d');
      const scale = Math.min(large.width, large.height) / picture.side;
      f.drawImage(picture.canvas, 0, 0, large.width, large.height);
      const mark = (body, draw) => {
        f.save();
        f.translate((body.x - picture.x0) * scale, (body.z - picture.z0) * scale);
        f.rotate(-body.heading);
        draw(f, (draw === arrow ? 10 : 5) * ratio);
        f.restore();
      };
      const player = state.players[0];
      const dot = (m) => mark({ x: m.x, z: m.z, heading: 0 }, markDot(m.kind));
      if (city.paintDoor) mark({ ...city.paintDoor, heading: 0 }, (g2, size) => paintCan(g2, size * 1.7));
      if (city.pizza) mark({ ...city.pizza.door, heading: 0 }, (g2, size) => pizza(g2, size * 1.7));
      for (const home of HOMES) mark({ ...home.door, heading: 0 }, (g2, size) => houseIcon(g2, size * 1.7, state.home.owned.includes(home.id)));
      places.forEach((p, i) => { if (state.secrets[i]) mark({ x: p.x, z: p.z, heading: 0 }, (g2, size) => secretStar(g2, size * 1.5)); });
      const goal = goalOf(state);
      if (goal) mark({ x: goal.x, z: goal.z, heading: 0 }, (g2, size) => carDot(g2, size * 1.3, GOAL));
      for (const m of state.marks ?? []) if (m.kind !== 'thief') dot(m);
      if (!player.driving) mark(state.cars[player.car], carDot);
      mark(bodyOf(state, player), arrow);
      // A thief is always close to the player, so his dot lies on top of the arrow.
      for (const m of state.marks ?? []) if (m.kind === 'thief') dot(m);
    },
  };
}
