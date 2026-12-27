// The ring road around the city as a line of points, and the straight pieces that cars follow.
// It runs north along the coast in the west, then along the hills in the north and east, and back
// along the harbor in the south. Right of it is always the city.

const FINE = 2;                 // meters between two points of the exact line

// An S-curve made of circle arcs and one straight piece in the middle. It begins and ends in a straight line.
// Returns [way along the side, distance outwards] pairs. length: how long it is, measured along the side.
function sCurve(length, radius) {
  const used = (a) => 6 * radius * Math.sin(a) + (2 * radius * (1 - Math.cos(a))) / Math.tan(a);
  let [low, high] = [0.01, 1];
  for (let i = 0; i < 40; i++) { const a = (low + high) / 2; if (used(a) < length) low = a; else high = a; }
  const slope = (2 * radius * (1 - Math.cos(low))) / Math.sin(low);
  // The turn at every step: out, over the top, down through the middle, and back again.
  const parts = [[1, 1], [-1, 2], [0, 0], [1, 2], [-1, 1]];
  const list = [[0, 0]];
  let [x, y, angle] = [0, 0, 0];
  for (const [turn, times] of parts) {
    const way = turn ? radius * low * times : slope;
    const count = Math.ceil(way / FINE);
    for (let i = 0; i < count; i++) {
      const next = angle + (turn * low * times) / count;
      x += (Math.cos((angle + next) / 2) * way) / count;
      y += (Math.sin((angle + next) / 2) * way) / count;
      angle = next;
      list.push([x, y]);
    }
  }
  return list;
}

// west, north, east, south: the four sides. radius: of the corners [north-west, north-east, south-east, south-west].
// doors: where streets of the city meet the ring, on every side. wave: S-curves between the doors of the
// hill sides. lead: straight road next to a door. middle: number of the corner that has a door in its middle.
export function createRing({ west, north, east, south, radius, doors, wave, middle, width }) {
  const points = [];
  const add = (x, z, door = false) => {
    const last = points.at(-1);
    if (last && Math.hypot(last.x - x, last.z - z) < 0.5) { last.door ||= door; return; }
    points.push({ x, z, door });
  };
  // One side from a to b. put: makes a point from the way along the side and the distance outwards.
  const side = (a, b, stops, put, curved) => {
    const way = Math.sign(b - a);
    const cuts = [a, ...stops.filter((v) => (v - a) * way > 0 && (b - v) * way > 0).sort((p, q) => (p - q) * way), b];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [from, to] = [cuts[i], cuts[i + 1]];
      const length = Math.abs(to - from);
      const marks = [[0, 0]];
      if (curved && stops.includes(from) && stops.includes(to)) for (const [d, out] of sCurve(length - wave.lead * 2, wave.radius)) marks.push([wave.lead + d, i % 2 ? out : -out]);
      marks.push([length, 0]);
      for (let k = 1; k < marks.length; k++) {
        const [[d0, out0], [d1, out1]] = [marks[k - 1], marks[k]];
        const count = Math.ceil(Math.abs(d1 - d0) / FINE - 0.1);
        for (let j = k === 1 ? 0 : 1; j <= count; j++) {
          const t = j / count;
          put(from + (d0 + (d1 - d0) * t) * way, out0 + (out1 - out0) * t, (k === 1 && j === 0 && i > 0) || (k === marks.length - 1 && j === count && i + 2 < cuts.length));
        }
      }
    }
  };
  const corner = (x, z, r, start, number) => {
    const count = Math.ceil((r * Math.PI) / 4 / FINE) * 2;
    for (let k = 0; k <= count; k++) add(x + Math.cos(start + (k / count) * (Math.PI / 2)) * r, z + Math.sin(start + (k / count) * (Math.PI / 2)) * r, number === middle && k === count / 2);
  };
  const [nw, ne, se, sw] = radius;
  side(south - sw, north + nw, doors.west, (v, out, door) => add(west - out, v, door), false);
  corner(west + nw, north + nw, nw, Math.PI, 0);
  side(west + nw, east - ne, doors.north, (v, out, door) => add(v, north - out, door), true);
  corner(east - ne, north + ne, ne, -Math.PI / 2, 1);
  side(north + ne, south - se, doors.east, (v, out, door) => add(east + out, v, door), true);
  corner(east - se, south - se, se, 0, 2);
  side(east - se, west + sw, doors.south, (v, out, door) => add(v, south + out, door), false);
  corner(west + sw, south - sw, sw, Math.PI / 2, 3);
  if (Math.hypot(points[0].x - points.at(-1).x, points[0].z - points.at(-1).z) < 0.5) points.pop();

  const length = measure(points, true);
  return { points, length, width, roads: chain(points, width) };
}

// Adds to every point s: the way along the line. rx, rz: direction to the right. bend: 1 / radius
function measure(points, closed) {
  const n = points.length;
  const next = (i) => (closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i)));
  let s = 0;
  points.forEach((p, i) => {
    const [a, b] = [points[next(i - 1)], points[next(i + 1)]];
    const [ax, az, bx, bz] = [p.x - a.x, p.z - a.z, b.x - p.x, b.z - p.z];
    const [la, lb] = [Math.hypot(ax, az) || 1e-9, Math.hypot(bx, bz) || 1e-9];
    const [tx, tz] = [ax / la + bx / lb, az / la + bz / lb];
    const l = Math.hypot(tx, tz);
    Object.assign(p, { s, rx: -tz / l, rz: tx / l, bend: Math.abs(Math.asin((ax * bz - az * bx) / (la * lb))) / ((la + lb) / 2) });
    s += lb;
  });
  return s;
}

// A winding lane from one place to another. swing: how far it goes to both sides.
export function createLane({ from, to, swing, width }) {
  const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
  const straight = Math.hypot(dx, dz);
  const count = Math.round(straight / FINE);
  const points = Array.from({ length: count + 1 }, (_, i) => {
    const t = i / count;
    const side = (swing * Math.sin(t * Math.PI * 2) * Math.sin(t * Math.PI) ** 1.5) / straight;
    return { x: from[0] + dx * t - dz * side, z: from[1] + dz * t + dx * side, door: false };
  });
  const length = measure(points, false);
  const pieces = Math.floor(length / (SHORT + 2));
  const at = (k) => { const p = points[Math.round((k / pieces) * count)]; return [p.x, p.z]; };
  return { points, length, width, roads: Array.from({ length: pieces }, (_, k) => ({ from: at(k), to: at(k + 1), width, kind: 'lane' })) };
}

// Cars drive on a chain of straight pieces. Pieces shorter than 20 m jam the traffic, and the last
// 45 m before a crossing are one piece, so cars can stop there in a straight line. In a corner 30 m.
const SHORT = 20;
const LEAD = 45;
const OFF = 0.35;               // so far may a long piece lie beside the real line
function chain(points, width) {
  const n = points.length;
  const at = (i) => points[i % n];
  const doors = points.map((p, i) => (p.door ? i : -1)).filter((i) => i >= 0);
  const stops = [];
  const length = (a, b) => Math.hypot(at(a).x - at(b).x, at(a).z - at(b).z);
  const fits = (a, b) => {
    const [p, q] = [at(a), at(b)];
    const l = length(a, b);
    for (let i = a + 1; i < b; i++) if (Math.abs((at(i).x - p.x) * (q.z - p.z) - (at(i).z - p.z) * (q.x - p.x)) / l > OFF) return false;
    return true;
  };
  const lead = (i) => (at(i).bend > 0.002 ? 30 : LEAD);
  doors.forEach((from, k) => {
    const to = k + 1 < doors.length ? doors[k + 1] : doors[0] + n;
    let first = from;
    while (length(from, first) < lead(from)) first++;
    let last = to;
    while (length(to, last) < lead(to)) last--;
    const list = [from, first];
    while (list.at(-1) < last) {
      const a = list.at(-1);
      let b = a + 1;
      while (b < last && (length(a, b) < SHORT || (fits(a, b + 1) && length(a, b) < 110))) b++;
      list.push(b);
    }
    // The rest at the end is too short for a piece: share it between the last ones.
    if (length(list.at(-2), last) < SHORT && list.length > 3) {
      const count = Math.min(5, list.length - 3);
      const a = list.at(-2 - count);
      list.splice(-1 - count);
      const pieces = Math.max(count, Math.floor(((last - a) * FINE) / (SHORT + 2)));
      for (let i = 1; i <= pieces; i++) list.push(Math.round(a + ((last - a) * i) / pieces));
    }
    stops.push(...list);
  });
  return stops.map((i, k) => {
    const [p, q] = [at(i), at(stops[(k + 1) % stops.length])];
    return { from: [p.x, p.z], to: [q.x, q.z], width, kind: 'ring' };
  });
}

// Cuts the ring into parts of about 120 m, which load like the blocks. No cut is close to a crossing.
// Every part has fewer points on straight road than in curves and on hills. hilly: tells if a point is on a hill
export function cutRing({ points, length }, hilly, size = 120) {
  const n = points.length;
  const count = Math.round(length / size);
  const doors = points.filter((p) => p.door).map((p) => p.s);
  const cuts = Array.from({ length: count }, (_, i) => {
    let s = (i / count) * length;
    for (const d of doors) if (Math.abs(s - d) < 35) s = d + (s < d ? -35 : 35);
    return points.findIndex((p) => p.s >= s);
  });
  return cuts.map((from, k) => {
    const to = k + 1 < count ? cuts[k + 1] : cuts[0] + n;
    const line = [];
    let since = Infinity;
    let before = false;
    for (let i = from; i <= to; i++) {
      const p = points[i % n];
      const curved = p.bend > 0.002;
      if (since >= (curved ? 4 : hilly(p) ? 8 : 24) || curved !== before || i === to || p.door) {
        line.push(i >= n ? { ...p, s: p.s + length } : p);
        since = 0;
      }
      since += FINE;
      before = curved;
    }
    return line;
  });
}
