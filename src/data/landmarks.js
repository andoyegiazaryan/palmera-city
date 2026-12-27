// Shapes of the landmarks, used for drawing and for the solid things of the simulation.
// Places are measured from the middle of the landmark. Meters and radians.

// Walls of a shape: from corner to corner, counter-clockwise seen from above, the same form as in render/sides.js.
export function wallsOf(points) {
  return points.map(([x, z], i) => {
    const [px, pz] = points[(i + 1) % points.length];
    const len = Math.hypot(px - x, pz - z);
    const [tx, tz] = [(px - x) / len, (pz - z) / len];
    return { x, z, tx, tz, nx: -tz, nz: tx, len };
  });
}

// The tallest tower: a square with cut corners that gets thinner twice.
// half: half of its width. from, to: floors of 3 m
export const TOWER = {
  tiers: [{ half: 17, from: 3, to: 23 }, { half: 14.2, from: 23, to: 40 }, { half: 11.2, from: 40, to: 53 }],
  crown: 16, mast: 34,
};
export const towerPlan = (half) => {
  const c = half * 0.32;
  return [[-half + c, half], [half - c, half], [half, half - c], [half, -half + c], [half - c, -half], [-half + c, -half], [-half, -half + c], [-half, half - c]];
};

// The stadium: stands around a pitch. half: from the middle to the front wall of the stands. depth: of the stands.
// gate: half the width of the openings at both ends, high enough for a truck
export const STADIUM = { half: [50, 25], round: 6, depth: 19, gate: 5, gateHeight: 5.2, rows: 14, wall: 13.4, masts: [[67, 43], [67, -43], [-67, -43], [-67, 43]] };
// Points along the front wall, with the direction to the outside. gate: true between the two points of an opening
export function stadiumLine() {
  const { half: [hx, hz], round: r, gate } = STADIUM;
  const list = [];
  const side = (from, to, nx, nz, stops) => stops.forEach((t) => list.push({ x: from[0] + (to[0] - from[0]) * t, z: from[1] + (to[1] - from[1]) * t, nx, nz }));
  const corner = (cx, cz, start) => { for (let i = 1; i < 6; i++) { const a = start - (i / 6) * (Math.PI / 2); list.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, nx: Math.cos(a), nz: Math.sin(a) }); } };
  const long = Array.from({ length: 15 }, (_, i) => i / 14);
  const end = hz - r;
  const short = [0, 0.18, (end - gate) / (end * 2), (end + gate) / (end * 2), 0.82, 1].sort((a, b) => a - b);
  side([-hx + r, hz], [hx - r, hz], 0, 1, long);
  corner(hx - r, hz - r, Math.PI / 2);
  side([hx, hz - r], [hx, -hz + r], 1, 0, short);
  corner(hx - r, -hz + r, 0);
  side([hx - r, -hz], [-hx + r, -hz], 0, -1, long);
  corner(-hx + r, -hz + r, -Math.PI / 2);
  side([-hx, -hz + r], [-hx, hz - r], -1, 0, short);
  corner(-hx + r, hz - r, -Math.PI);
  return list.map((p, i) => { const q = list[(i + 1) % list.length]; return { ...p, gate: Math.abs(p.x) === hx && Math.abs(q.x) === hx && Math.abs(p.z + q.z) < 0.01 }; });
}

// The bridge: the ring road rises over an inlet of the harbor. half: of the water. foot: here the road begins to rise.
export const BRIDGE = { half: 52, foot: 132, top: 5, side: 9.4, pylon: 36, high: 44, cables: 7 };
export const bridgeHeight = (x) => (Math.abs(x) >= BRIDGE.foot ? 0 : (BRIDGE.top * (1 + Math.cos((Math.PI * x) / BRIDGE.foot))) / 2);

// The pier: a wooden deck over the beach and the sea. It goes to -x. head: the wide place at its end
export const PIER = { length: 84, half: 10, head: { length: 48, half: 25 }, y: 0.14 };

// The place that a landmark covers, for measuring how far away it is.
export function landmarkBox(l) {
  const [x0, x1, z] = { bridge: [-BRIDGE.foot, BRIDGE.foot, 13], pier: [-PIER.length - PIER.head.length, 0, PIER.head.half], tower: [-20, 20, 20], stadium: [-70, 70, 46] }[l.kind];
  return { x0: l.x + x0, x1: l.x + x1, z0: l.z - z, z1: l.z + z };
}
// True on the deck of the pier.
export function onPier(pier, x, z) {
  if (!pier) return false;
  const along = pier.x - x;
  const across = Math.abs(z - pier.z);
  return along > -1 && (along < PIER.length ? across < PIER.half : along < PIER.length + PIER.head.length && across < PIER.head.half);
}

const boxAt = (l, x, z, w, d, angle = 0, more = {}) => ({ x: l.x + x, z: l.z + z, w, d, angle, ...more });
const wall = (l, from, to, d, more) => boxAt(l, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, Math.hypot(to[0] - from[0], to[1] - from[1]) + d, d, -Math.atan2(to[1] - from[1], to[0] - from[0]), more);

export function landmarkSolids(l) {
  if (l.kind === 'tower') {
    const h = TOWER.tiers[0].half;
    const c = h * 0.32;
    const across = (2 * h - c) * Math.SQRT2;
    return [
      boxAt(l, 0, 0, 2 * h, 2 * (h - c), 0, { tall: true }), boxAt(l, 0, 0, 2 * (h - c), 2 * h, 0, { tall: true }),
      ...[1, -1].map((s) => boxAt(l, 0, 0, c * Math.SQRT2, across, (s * Math.PI) / 4, { tall: true })),
    ];
  }
  if (l.kind === 'stadium') {
    const { depth, gate, half, masts } = STADIUM;
    const line = stadiumLine();
    const at = (p, out) => [p.x + p.nx * out, p.z + p.nz * out];
    return [
      ...line.flatMap((p, i) => {
        const q = line[(i + 1) % line.length];
        return p.gate ? [] : [wall(l, at(p, 0.4), at(q, 0.4), 0.8, { tall: true }), wall(l, at(p, depth - 0.8), at(q, depth - 0.8), 1.6, { tall: true })];
      }),
      ...[1, -1].flatMap((sx) => [1, -1].map((sz) => wall(l, [sx * half[0], sz * (gate + 0.4)], [sx * (half[0] + depth), sz * (gate + 0.4)], 0.8, { tall: true }))),
      ...masts.map(([x, z]) => ({ x: l.x + x, z: l.z + z, r: 0.9 })),
      ...[45, -45].flatMap((x) => [3.66, -3.66].map((z) => ({ x: l.x + x, z: l.z + z, r: 0.12 }))),
    ];
  }
  if (l.kind === 'bridge') {
    // The stone walls beside the ramps. The guard rails on the bridge are solid by themselves.
    return [1, -1].flatMap((sx) => [1, -1].map((sz) => boxAt(l, (sx * (BRIDGE.half + BRIDGE.foot - 8)) / 2, sz * 9.05, BRIDGE.foot - 8 - BRIDGE.half, 0.5)));
  }
  if (l.kind === 'pier') {
    const { length, half, head } = PIER;
    const end = length + head.length;
    const rail = [[[0, half], [-length, half]], [[-length, half], [-length, head.half]], [[-length, head.half], [-end, head.half]], [[-end, head.half], [-end, -head.half]],
      [[-end, -head.half], [-length, -head.half]], [[-length, -head.half], [-length, -half]], [[-length, -half], [0, -half]]];
    return rail.map(([a, b]) => wall(l, a, b, 0.35));
  }
  return [];
}
