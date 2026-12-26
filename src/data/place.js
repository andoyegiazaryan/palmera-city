// Turns designs and a layout into pieces with positions in the city.
import { config } from '../config.js';

const LISTS = ['areas', 'buildings', 'ramps', 'walls', 'hedges', 'pools', 'palms', 'trees', 'lamps', 'props', 'smash'];

function placePiece(design, { id, x, z }) {
  const move = (thing) => {
    if (Array.isArray(thing)) return [thing[0] + x, thing[1] + z, ...thing.slice(2)];
    if (thing.from) return { ...thing, from: move(thing.from), to: move(thing.to) };
    return { ...thing, x: thing.x + x, z: thing.z + z };
  };
  const { block, ground: g, seaWall } = design;
  const piece = {
    id, x, z, look: design.look,
    block: { id, x, z, ...block },
    ground: { x0: g.x0 + x, z0: g.z0 + z, x1: g.x1 + x, z1: g.z1 + z },
    seaWall: seaWall ? { x: seaWall.x + x, from: seaWall.from + z, to: seaWall.to + z } : null,
  };
  // Everything of this piece lies in here. Used to measure how far away it is.
  piece.bounds = {
    x0: Math.min(x - block.w / 2, piece.ground.x0), x1: Math.max(x + block.w / 2, piece.ground.x1),
    z0: Math.min(z - block.d / 2, piece.ground.z0), z1: Math.max(z + block.d / 2, piece.ground.z1),
  };
  for (const name of LISTS) piece[name] = (design[name] ?? []).map(move);
  // The number of a house chooses its small random details.
  piece.buildings.forEach((b, i) => { b.look = design.look + i; });
  // Things on the sidewalk stand higher than things on the road.
  const raised = (s) => Math.abs(s.x - x) < block.w / 2 && Math.abs(s.z - z) < block.d / 2;
  piece.smash = piece.smash.map((s) => ({ ...s, piece: id, y: (s.y ?? 0) + (raised(s) ? config.world.curb : 0) }));
  piece.solids = solidsOf(piece);
  return piece;
}

export function place({ designs, layout, ...rest }) {
  const pieces = layout.map((spot) => placePiece(designs[spot.design], spot));
  const all = (name) => pieces.flatMap((p) => p[name]);
  return {
    ...rest, pieces,
    // The whole city in flat lists, for the simulation.
    blocks: pieces.map((p) => p.block),
    ...Object.fromEntries([...LISTS, 'solids'].map((name) => [name, all(name)])),
  };
}

// Solid things for the simulation, made from the same data.
function solidsOf(piece) {
  const line = (from, to, d) => {
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    return { x: (from[0] + to[0]) / 2, z: (from[1] + to[1]) / 2, w: Math.hypot(dx, dz) + d, d, angle: -Math.atan2(dz, dx) };
  };
  const size = {
    hydrant: { r: 0.25 }, utility: { w: 0.95, d: 0.45 }, bench: { w: 2.4, d: 0.7 }, planter: { w: 0.92, d: 0.42 }, covered_car: { w: 1.9, d: 4.5 },
  };
  // Sides and back of a ramp. Cars on the ramp pass over them.
  const rampSides = (r) => {
    const at = (across, along, w, d) => ({
      x: r.x + Math.cos(r.angle) * across + Math.sin(r.angle) * along, z: r.z - Math.sin(r.angle) * across + Math.cos(r.angle) * along,
      w, d, angle: r.angle, top: r.h,
    });
    return [at(0, r.d / 2 - 0.1, r.w, 0.2), at(-r.w / 2 + 0.1, r.d / 4, 0.2, r.d / 2), at(r.w / 2 - 0.1, r.d / 4, 0.2, r.d / 2)];
  };
  const s = piece.seaWall;
  return [
    ...piece.buildings.map((b) => ({ x: b.x, z: b.z, w: b.w, d: b.d, angle: 0, tall: true })),
    // rise: height of the top edge. The player can jump over low ones.
    ...piece.walls.map((w) => ({ ...line(w.from, w.to, 0.25), rise: config.world.curb + w.height })),
    ...piece.hedges.map((h) => ({ ...line(h.from, h.to, 0.8), rise: config.world.curb + h.height })),
    ...piece.pools.map((p) => ({ x: p.x, z: p.z, w: p.w + 0.8, d: p.d + 0.8, angle: 0 })),
    ...piece.ramps.flatMap(rampSides),
    ...(s ? [line([s.x, s.from], [s.x, s.to], 0.4)] : []),
    ...piece.palms.map(([x, z]) => ({ x, z, r: 0.24 })),
    ...piece.trees.map(([x, z, size]) => ({ x, z, r: 0.35 * size })),
    ...piece.lamps.map(([x, z]) => ({ x, z, r: 0.14 })),
    ...piece.props.map((p) => ({ x: p.x, z: p.z, angle: p.angle, ...size[p.model] })),
  ];
}
