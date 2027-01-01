// Turns designs and a layout into pieces with positions in the city.
import { config } from '../config.js';
import { PIER, landmarkBox, landmarkSolids, onPier } from './landmarks.js';
import { boxOf, clip, clipLine, roundShape, shapeDistance } from './shape.js';

const LISTS = ['blocks', 'areas', 'buildings', 'containers', 'fountains', 'landmarks', 'ramps', 'walls', 'rails', 'hedges', 'pools', 'palms', 'trees', 'lamps', 'props', 'smash'];

// Other wall and awning colors for copies of a design.
const TINTS = [[0.93, 0.80, 0.62], [0.95, 0.94, 0.91], [0.84, 0.66, 0.54], [0.90, 0.87, 0.80], [0.80, 0.60, 0.50], [0.86, 0.72, 0.55], [0.82, 0.83, 0.80], [0.90, 0.76, 0.58]];
const AWNINGS = [[0.60, 0.14, 0.10], [0.12, 0.30, 0.42], [0.16, 0.36, 0.20], [0.72, 0.42, 0.10]];
const SIDES = ['s', 'e', 'n', 'w'];                  // in the order of quarter turns
const clean = (v) => Math.round(v * 1e4) / 1e4;

// A diagonal street through a block: the sidewalks get a new shape, and what stands in the way is taken out.
// cut: direction of the street. palms: with palms and benches beside it
const HALF = 8;                 // half the width of the street
const WALK = 4.5;               // its sidewalks
function cutPiece(piece, cut) {
  const { x, z } = piece;
  const line = { x, z, dx: cut.dx, dz: cut.dz };
  const [nx, nz] = [-cut.dz, cut.dx];
  const side = (px, pz) => (px - x) * nx + (pz - z) * nz;
  const halves = (r, free) => [1, -1].map((s) => clip(
    [[r.x + r.w / 2, r.z + r.d / 2], [r.x - r.w / 2, r.z + r.d / 2], [r.x - r.w / 2, r.z - r.d / 2], [r.x + r.w / 2, r.z - r.d / 2]],
    nx * s, nz * s, (x * nx + z * nz) * s + free,
  )).filter((points) => points.length > 2);
  piece.blocks = piece.blocks.flatMap((b) => halves(b, HALF).map((points) => ({ ...boxOf(points), shape: roundShape(points, (angle) => (angle < 1.2 ? 2.5 : b.corner)) })));
  piece.areas = piece.areas.flatMap((a) => halves(a, HALF + WALK).map((points) => ({ ...a, ...boxOf(points), points })));
  // Houses that are too close move back a little.
  for (const h of piece.buildings) {
    const s = side(h.x, h.z);
    const push = HALF + WALK + 1.5 + (h.w * Math.abs(nx) + h.d * Math.abs(nz)) / 2 - Math.abs(s);
    if (push > 0) { h.x += nx * Math.sign(s) * push; h.z += nz * Math.sign(s) * push; }
  }
  // free: distance to the curb of the new street
  const stays = (px, pz, free) => Math.abs(side(px, pz)) > HALF + free && piece.blocks.some((b) => shapeDistance(b.shape, px, pz) < -0.7);
  piece.stays = (px, pz, free) => stays(px, pz, free) || (Math.max(Math.abs(px - x), Math.abs(pz - z)) > 50 && Math.abs(side(px, pz)) > HALF + 14);
  const clear = (px, pz) => piece.buildings.every((h) => Math.abs(px - h.x) > h.w / 2 + 2.2 || Math.abs(pz - h.z) > h.d / 2 + 2.2);
  for (const name of ['palms', 'trees']) piece[name] = piece[name].filter(([px, pz]) => stays(px, pz, WALK + 1) && clear(px, pz));
  piece.lamps = piece.lamps.filter(([px, pz]) => stays(px, pz, 2));
  piece.props = piece.props.filter((p) => stays(p.x, p.z, 3));
  piece.containers = piece.containers.filter((c) => stays(c.x, c.z, WALK + 3.6));
  piece.ramps = piece.ramps.filter((r) => stays(r.x, r.z, WALK + 14));
  piece.hedges = piece.hedges.flatMap((h) => clipLine(h.from, h.to, line, HALF + WALK).map(([from, to]) => ({ ...h, from, to })));
  // New things beside the street. at: along it, and from its middle to one side
  const at = (along, across) => [clean(x + cut.dx * along + nx * across), clean(z + cut.dz * along + nz * across)];
  for (const s of [-1, 1]) {
    const face = Math.atan2(-nx * s, -nz * s);
    for (const a of [-39, -13, 13, 39]) piece.lamps.push([...at(a + s * 3, s * (HALF + 0.9)), face]);
    if (!cut.palms) continue;
    for (let i = 0; i < 6; i++) piece.palms.push([...at(-45 + i * 18, s * (HALF + 2.1)), 0.92 + ((i * 7) % 6) * 0.03, i * 1.7 + s]);
    for (const a of [-27, 27]) { const [px, pz] = at(a, s * (HALF + 3.6)); piece.props.push({ model: 'bench', x: px, z: pz, angle: face }); }
  }
  piece.diagonal = line;
}

// turn: quarter turns to the left, seen from above. mirror: left and right are swapped first.
// extra: adds to this one copy, or moves things in it. See the secrets in city.js.
function placePiece(design, { id, x, z, turn = 0, mirror = false, colors = 0, cut = null, extra = null }) {
  const at = (px, pz) => {
    let [a, b] = [mirror ? -px : px, pz];
    for (let i = 0; i < turn; i++) [a, b] = [b, -a];
    return [clean(a + x), clean(b + z)];
  };
  const angle = (a = 0) => (mirror ? -a : a) + (turn * Math.PI) / 2;
  const side = (name) => SIDES[(SIDES.indexOf(mirror && (name === 'e' || name === 'w') ? (name === 'e' ? 'w' : 'e') : name) + turn) % 4];
  const spot = (thing) => { const [px, pz] = at(thing.x, thing.z); return { ...thing, x: px, z: pz }; };
  const turned = (thing) => ({ ...spot(thing), angle: angle(thing.angle) });
  const box = (thing) => (turn % 2 ? { ...spot(thing), w: thing.d, d: thing.w } : spot(thing));
  const line = (thing) => ({ ...thing, from: at(...thing.from), to: at(...thing.to) });
  // Different corners move to their new places: [south-east, south-west, north-west, north-east].
  const corners = (list) => {
    let c = mirror ? [list[1], list[0], list[3], list[2]] : list;
    for (let i = 0; i < turn; i++) c = [c[1], c[2], c[3], c[0]];
    return c;
  };
  const all = (name, change) => (design[name] ?? []).map(change);

  const look = design.look + colors * 97;
  const g = design.ground;
  const [a, b] = g ? [at(g.x0, g.z0), at(g.x1, g.z1)] : [];
  const piece = {
    id, x, z, look,
    // Pieces outside the city have no part of its streets.
    ground: g ? { x0: Math.min(a[0], b[0]), z0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), z1: Math.max(a[1], b[1]) } : null,
    track: design.track ?? null,
    walk: design.walk ?? [0.66, 0.645, 0.61],           // color of the sidewalks
    blocks: all('blocks', (k) => (Array.isArray(k.corner) ? { ...box(k), corner: corners(k.corner) } : box(k))),
    areas: all('areas', box),
    pools: all('pools', box),
    ramps: all('ramps', turned),
    props: all('props', turned),
    containers: all('containers', turned),
    fountains: all('fountains', spot),
    landmarks: all('landmarks', spot),
    walls: all('walls', line),
    hedges: all('hedges', line),
    rails: all('rails', line),
    palms: all('palms', ([px, pz, ...rest]) => [...at(px, pz), ...rest]),
    trees: all('trees', ([px, pz, ...rest]) => [...at(px, pz), ...rest]),
    lamps: all('lamps', ([px, pz, a0]) => [...at(px, pz), angle(a0)]),
    // look: chooses the small random details of the house
    buildings: all('buildings', (h, i) => {
      const out = { ...box(h), look: look + i };
      for (const list of ['detail', 'balconies', 'shops', 'gates']) if (h[list]) out[list] = h[list].map(side);
      if (h.front) out.front = side(h.front);
      if (h.ridge && turn % 2) out.ridge = h.ridge === 'x' ? 'z' : 'x';
      if (colors && h.tint && h.style === 'plaster' && h.wall !== 'bricks') out.tint = TINTS[(i * 3 + colors * 2) % TINTS.length];
      if (colors && h.awning) out.awning = AWNINGS[(i + colors) % AWNINGS.length];
      return out;
    }),
  };
  if (cut) cutPiece(piece, cut);
  // Everything of this piece lies in here. Used to measure how far away it is.
  const all4 = piece.blocks.map((k) => ({ x0: k.x - k.w / 2, x1: k.x + k.w / 2, z0: k.z - k.d / 2, z1: k.z + k.d / 2 }));
  if (piece.ground) all4.push(piece.ground);
  for (const { from, to } of piece.walls) all4.push({ x0: Math.min(from[0], to[0]), x1: Math.max(from[0], to[0]), z0: Math.min(from[1], to[1]), z1: Math.max(from[1], to[1]) });
  all4.push(...piece.landmarks.map(landmarkBox));
  if (piece.track) for (const p of piece.track.line) all4.push({ x0: p.x - 10, x1: p.x + 10, z0: p.z - 10, z1: p.z + 10 });
  piece.bounds = {
    x0: Math.min(...all4.map((k) => k.x0)), x1: Math.max(...all4.map((k) => k.x1)),
    z0: Math.min(...all4.map((k) => k.z0)), z1: Math.max(...all4.map((k) => k.z1)),
  };
  // Things on the sidewalk stand higher than things on the road.
  const raised = (s) => piece.blocks.some((k) => (k.shape ? shapeDistance(k.shape, s.x, s.z) < 0 : Math.abs(s.x - k.x) < k.w / 2 && Math.abs(s.z - k.z) < k.d / 2));
  // Plants outside the sidewalks stand on the grass.
  piece.raised = raised;
  piece.smash = all('smash', turned).filter((s) => !cut || piece.stays(s.x, s.z, 1.5)).map((s) => ({ ...s, piece: id, y: (s.y ?? 0) + (raised(s) ? config.world.curb : 0) }));
  extra?.(piece);
  piece.solids = solidsOf(piece);
  return piece;
}

// Height of the sand. Only for places west of the shore line.
export function beachHeight({ shore, beach }, x) {
  const d = shore - x;
  const { slope } = beach;
  for (let i = 1; i < slope.length; i++) {
    const [d0, y0] = slope[i - 1];
    const [d1, y1] = slope[i];
    if (d <= d1) return y0 + ((y1 - y0) * (d - d0)) / (d1 - d0);
  }
  return slope[slope.length - 1][1];
}

// The clock tower stands in front of the church.
export function churchTower({ x, z, w, d, front = 's' }) {
  const size = 6.4;
  const [dx, dz] = { s: [0, 1], n: [0, -1], e: [1, 0], w: [-1, 0] }[front];
  return { x: x + dx * (w / 2 + size / 2), z: z + dz * (d / 2 + size / 2), w: size, d: size };
}

export function place({ designs, layout, ...rest }) {
  // middle: for designs whose places are already places in the city
  const pieces = layout.map((spot) => Object.assign(placePiece(designs[spot.design], spot), spot.middle && { x: spot.middle.x, z: spot.middle.z }));
  // Things on the beach stand on the sand.
  if (rest.beach) for (const s of pieces.flatMap((p) => p.smash)) if (s.x < rest.shore - 0.5) s.y += onPier(rest.pier, s.x, s.z) ? PIER.y : beachHeight(rest, s.x);
  const all = (name) => pieces.flatMap((p) => p[name]);
  return {
    ...rest, pieces,
    // The whole city in flat lists, for the simulation.
    ...Object.fromEntries([...LISTS, 'solids'].map((name) => [name, all(name)])),
    // Deep water stops everybody.
    ...(rest.beach ? { solids: [...all('solids'), ...deepWater(rest)] } : {}),
  };
}

// Walls in the deep water along the beach, open where the pier is.
function deepWater({ shore, beach, size, pier }) {
  const x = shore - beach.width - 2;
  const wall = (z0, z1) => ({ x, z: (z0 + z1) / 2, w: 4, d: z1 - z0, angle: 0 });
  const end = size + 100;
  return pier ? [wall(-end, pier.z - PIER.half), wall(pier.z + PIER.half, end)] : [wall(-end, end)];
}

// Solid things for the simulation, made from the same data.
function solidsOf(piece) {
  const line = (from, to, d) => {
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    return { x: (from[0] + to[0]) / 2, z: (from[1] + to[1]) / 2, w: Math.hypot(dx, dz) + d, d, angle: -Math.atan2(dz, dx) };
  };
  const size = {
    hydrant: { r: 0.25 }, utility: { w: 0.95, d: 0.45 }, bench: { w: 2.4, d: 0.7 }, planter: { w: 0.92, d: 0.42 }, covered_car: { w: 1.9, d: 4.5 }, barrier: { w: 1.6, d: 0.46 },
  };
  // Sides and back of a ramp. Cars on the ramp pass over them.
  const rampSides = (r) => {
    const at = (across, along, w, d, top = r.h) => ({
      x: r.x + Math.cos(r.angle) * across + Math.sin(r.angle) * along, z: r.z - Math.sin(r.angle) * across + Math.cos(r.angle) * along,
      w, d, angle: r.angle, top,
    });
    if (!r.deck) return [at(0, r.d / 2 - 0.1, r.w, 0.2), at(-r.w / 2 + 0.1, r.d / 4, 0.2, r.d / 2), at(r.w / 2 - 0.1, r.d / 4, 0.2, r.d / 2)];
    // The long ramp to the roof is much higher: its sides are walls in short steps, each as high as the ramp is
    // there. The low end stays open, like the edge of a jump ramp. It has no back: the house is there.
    const steps = 10;
    const long = r.d / steps;
    const sides = [];
    for (let i = 0; i < steps; i++) {
      if ((r.h * i) / steps < 1.2) continue;
      for (const side of [-1, 1]) sides.push(at(side * (r.w / 2 - 0.1), -r.d / 2 + (i + 0.5) * long, 0.2, long, (r.h * (i + 0.5)) / steps));
    }
    return sides;
  };
  return [
    // roof: the house is no wall for somebody who stands on it, see sim/collision.js.
    ...piece.buildings.map((b) => ({ x: b.x, z: b.z, w: b.w, d: b.d, angle: 0, tall: true, ...(b.deck ? { roof: b.deck } : {}) })),
    ...piece.buildings.filter((b) => b.style === 'church').map((b) => ({ ...churchTower(b), angle: 0, tall: true })),
    ...piece.containers.filter((c) => !c.level).map((c) => ({ x: c.x, z: c.z, w: 6.06, d: 2.44, angle: c.angle, tall: true })),
    ...piece.landmarks.flatMap(landmarkSolids),
    ...piece.fountains.map((f) => ({ x: f.x, z: f.z, r: f.r + 0.12 })),
    // rise: height of the top edge. The player can jump over low ones.
    ...piece.walls.map((w) => (w.sea || w.pier ? line(w.from, w.to, w.pier ? 1.8 : 0.4) : { ...line(w.from, w.to, 0.25), rise: config.world.curb + w.height })),
    ...piece.rails.map((r) => line(r.from, r.to, 0.3)),
    ...piece.hedges.map((h) => ({ ...line(h.from, h.to, 0.8), rise: config.world.curb + h.height })),
    ...piece.pools.map((p) => ({ x: p.x, z: p.z, w: p.w + 0.8, d: p.d + 0.8, angle: 0 })),
    ...piece.ramps.flatMap(rampSides),
    ...piece.palms.map(([x, z]) => ({ x, z, r: 0.24 })),
    ...piece.trees.map(([x, z, size]) => ({ x, z, r: 0.35 * size })),
    ...piece.lamps.map(([x, z]) => ({ x, z, r: 0.14 })),
    ...(piece.posts ?? []).map(([x, z]) => ({ x, z, r: 0.12 })),
    ...piece.props.map((p) => ({ x: p.x, z: p.z, angle: p.angle, ...size[p.model] })),
  ];
}
