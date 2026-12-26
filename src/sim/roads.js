// The streets as a network: crossings (nodes) and directed lanes between them (edges).
// x, z of an edge: where it starts. dx, dz: its direction. Right of it is (-dz, dx).
export function createRoads(roads) {
  const nodes = [];
  const edges = [];
  const nodeAt = (x, z) => {
    let i = nodes.findIndex((n) => Math.hypot(n.x - x, n.z - z) < 1);
    if (i < 0) i = nodes.push({ x, z, out: [] }) - 1;
    return i;
  };
  for (const road of roads) {
    const dx = road.to[0] - road.from[0];
    const dz = road.to[1] - road.from[1];
    const cuts = [0, 1];
    for (const other of roads) {
      const ox = other.to[0] - other.from[0];
      const oz = other.to[1] - other.from[1];
      const cross = dx * oz - dz * ox;
      if (other === road || Math.abs(cross) < 1e-6) continue;
      const px = other.from[0] - road.from[0];
      const pz = other.from[1] - road.from[1];
      const t = (px * oz - pz * ox) / cross;
      const u = (px * dz - pz * dx) / cross;
      if (t > -1e-6 && t < 1 + 1e-6 && u > -1e-6 && u < 1 + 1e-6) cuts.push(t);
    }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const length = (cuts[i + 1] - cuts[i]) * Math.hypot(dx, dz);
      if (length < 1) continue;
      const a = nodeAt(road.from[0] + dx * cuts[i], road.from[1] + dz * cuts[i]);
      const b = nodeAt(road.from[0] + dx * cuts[i + 1], road.from[1] + dz * cuts[i + 1]);
      for (const [from, to] of [[a, b], [b, a]]) {
        const [n, m] = [nodes[from], nodes[to]];
        const edge = {
          from, to, length, half: road.width / 2, x: n.x, z: n.z, dx: (m.x - n.x) / length, dz: (m.z - n.z) / length,
          // The lane next to the curb, and the one next to the middle line. Narrow roads have only one.
          lane: road.width >= 16 ? 5.4 : 2.9, inner: road.width >= 16 ? 1.8 : 2.9, next: [],
        };
        n.out.push(edges.push(edge) - 1);
      }
    }
  }
  // Where a car can go at the end of an edge. at: place on this edge where the two lanes cross. begin: the same on the next one.
  for (const e of edges) {
    for (const i of nodes[e.to].out) {
      const n = edges[i];
      if (n.to === e.from) continue;
      const cross = e.dx * n.dz - e.dz * n.dx;
      const straight = Math.abs(cross) < 0.05;
      const px = n.x - n.dz * n.lane - (e.x - e.dz * e.lane);
      const pz = n.z + n.dx * n.lane - (e.z + e.dx * e.lane);
      e.next.push({
        edge: i, straight,
        at: straight ? e.length : (px * n.dz - pz * n.dx) / cross,
        begin: straight ? 0 : (px * e.dz - pz * e.dx) / cross,
      });
    }
  }
  return { nodes, edges };
}
