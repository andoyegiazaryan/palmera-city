// The way along the streets to a place, for the big arrow. roads: see sim/roads.js. Streets count in both
// directions, because the arrow is about where to go, not about lanes.
// to() looks once how far every crossing is from the goal. aim() is cheap and creates nothing.
export function createRoute(roads) {
  const { nodes, edges } = roads;
  // Every piece of street is there twice. One of the two is enough here.
  const pieces = edges.filter((e) => e.from < e.to);
  const links = nodes.map(() => []);
  for (const e of pieces) {
    links[e.from].push(e.to, e.length);
    links[e.to].push(e.from, e.length);
  }
  const far = new Float64Array(nodes.length);     // meters from this crossing to the goal
  const next = new Int32Array(nodes.length);      // the next crossing on the way, -1 on the piece of the goal
  const open = new Uint8Array(nodes.length);
  const near = { edge: null, s: 0 };
  let goal = null;                                // { edge, s, x, z }

  // The piece of street next to a place, and how far along it that place is.
  function nearest(x, z) {
    let best = Infinity;
    for (let i = 0; i < pieces.length; i++) {
      const e = pieces[i];
      const s = Math.max(0, Math.min(e.length, (x - e.x) * e.dx + (z - e.z) * e.dz));
      const d = Math.hypot(x - e.x - e.dx * s, z - e.z - e.dz * s);
      if (d < best) { best = d; near.edge = e; near.s = s; }
    }
    return near;
  }

  function put(edge, s, out) {
    out.x = edge.x + edge.dx * s;
    out.z = edge.z + edge.dz * s;
    return out;
  }

  return {
    to(x, z) {
      const { edge, s } = nearest(x, z);
      goal = { edge, s, x, z };
      far.fill(Infinity);
      next.fill(-1);
      open.fill(1);
      far[edge.from] = s;
      far[edge.to] = edge.length - s;
      for (;;) {
        let at = -1;
        for (let i = 0; i < nodes.length; i++) if (open[i] && far[i] < Infinity && (at < 0 || far[i] < far[at])) at = i;
        if (at < 0) return;
        open[at] = 0;
        const list = links[at];
        for (let k = 0; k < list.length; k += 2) {
          const other = list[k];
          const d = far[at] + list[k + 1];
          if (d < far[other]) { far[other] = d; next[other] = at; }
        }
      }
    },

    // How far it is by street from this place to the goal.
    length(x, z) {
      const { edge, s } = nearest(x, z);
      const around = Math.min(s + far[edge.from], edge.length - s + far[edge.to]);
      return edge === goal.edge ? Math.min(around, Math.abs(goal.s - s)) : around;
    },

    // Writes the place that lies look meters ahead on the way from here, and returns out. At the end of the way
    // it is the goal itself. From a lane of a street the place is moved to the side like the lane, so the arrow
    // points straight along the street and not at its middle line.
    aim(x, z, look, out) {
      const { edge, s } = nearest(x, z);
      let sideX = x - edge.x - edge.dx * s;
      let sideZ = z - edge.z - edge.dz * s;
      if (Math.hypot(sideX, sideZ) > edge.half) sideX = sideZ = 0;
      ahead(edge, s, look, out);
      if (out.x !== goal.x || out.z !== goal.z) { out.x += sideX; out.z += sideZ; }
      return out;
    },
  };

  // The place on the middle line, look meters on the way from s on this piece.
  function ahead(edge, s, look, out) {
    let left = look;
    const straight = edge === goal.edge ? Math.abs(goal.s - s) : Infinity;
    const back = s + far[edge.from];
    const on = edge.length - s + far[edge.to];
    if (straight <= back && straight <= on) {
      if (straight <= left) { out.x = goal.x; out.z = goal.z; return out; }
      return put(edge, s + Math.sign(goal.s - s) * left, out);
    }
    let at = back <= on ? edge.from : edge.to;
    const first = back <= on ? s : edge.length - s;
    if (left <= first) return put(edge, back <= on ? s - left : s + left, out);
    left -= first;
    while (next[at] >= 0) {
      const after = next[at];
      const length = far[at] - far[after];
      if (left <= length) {
        const share = left / length;
        out.x = nodes[at].x + (nodes[after].x - nodes[at].x) * share;
        out.z = nodes[at].z + (nodes[after].z - nodes[at].z) * share;
        return out;
      }
      left -= length;
      at = after;
    }
    // On the last piece: from its end towards the goal.
    const g = goal.edge;
    const from = at === g.from ? 0 : g.length;
    if (left >= Math.abs(goal.s - from)) { out.x = goal.x; out.z = goal.z; return out; }
    return put(g, from + Math.sign(goal.s - from) * left, out);
  }
}
