// Solid things are boxes {x, z, w, d, angle} (w along local x, d along local z) and circles {x, z, r}.

export function createGrid(solids, cell) {
  const cells = new Map();
  solids.forEach((solid) => {
    const reach = solid.r ?? Math.hypot(solid.w, solid.d) / 2;
    for (let i = Math.floor((solid.x - reach) / cell); i <= Math.floor((solid.x + reach) / cell); i++) {
      for (let j = Math.floor((solid.z - reach) / cell); j <= Math.floor((solid.z + reach) / cell); j++) {
        const key = i * 4096 + j;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(solid);
      }
    }
  });
  return { cell, cells };
}

const NOTHING = [];

// Finds the boxes {x, z, w, d, angle} around a point, without looking at the whole city.
export function createLookup(boxes, cell) {
  const cells = new Map();
  for (const box of boxes) {
    const cos = Math.abs(Math.cos(box.angle ?? 0));
    const sin = Math.abs(Math.sin(box.angle ?? 0));
    const hw = (box.w * cos + box.d * sin) / 2;
    const hd = (box.w * sin + box.d * cos) / 2;
    for (let i = Math.floor((box.x - hw) / cell); i <= Math.floor((box.x + hw) / cell); i++) {
      for (let j = Math.floor((box.z - hd) / cell); j <= Math.floor((box.z + hd) / cell); j++) {
        const key = i * 4096 + j;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(box);
      }
    }
  }
  return (x, z) => cells.get(Math.floor(x / cell) * 4096 + Math.floor(z / cell)) ?? NOTHING;
}

// Writes the push that moves a circle out of one solid. Returns false when they do not touch.
export function pushOut(solid, x, z, radius, out) {
  if (solid.r !== undefined) {
    const dx = x - solid.x;
    const dz = z - solid.z;
    const dist = Math.hypot(dx, dz);
    const depth = radius + solid.r - dist;
    if (depth <= 0) return false;
    out.nx = dist > 1e-6 ? dx / dist : 1;
    out.nz = dist > 1e-6 ? dz / dist : 0;
    out.depth = depth;
    return true;
  }
  const cos = Math.cos(solid.angle ?? 0);
  const sin = Math.sin(solid.angle ?? 0);
  const dx = x - solid.x;
  const dz = z - solid.z;
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const hw = solid.w / 2;
  const hd = solid.d / 2;
  const cx = Math.max(-hw, Math.min(hw, lx));
  const cz = Math.max(-hd, Math.min(hd, lz));
  let nx = lx - cx;
  let nz = lz - cz;
  const dist = Math.hypot(nx, nz);
  if (dist > radius) return false;
  if (dist > 1e-6) {
    nx /= dist;
    nz /= dist;
    out.depth = radius - dist;
  } else if (hw - Math.abs(lx) < hd - Math.abs(lz)) {
    // The center is inside: leave through the nearest side.
    nx = Math.sign(lx) || 1;
    nz = 0;
    out.depth = radius + hw - Math.abs(lx);
  } else {
    nx = 0;
    nz = Math.sign(lz) || 1;
    out.depth = radius + hd - Math.abs(lz);
  }
  out.nx = nx * cos + nz * sin;
  out.nz = -nx * sin + nz * cos;
  return out.depth > 0;
}

const push = { nx: 0, nz: 0, depth: 0 };

// Somebody who is at most this much under a roof stands on it.
export const ROOF_STEP = 0.35;

// Finds the deepest push for a circle among all solids. Returns true when there was one.
// height: solids with a top (ramps) do not stop a car that is higher than half of them.
// feet: a jumping player passes over solids that end below the feet.
// A house with a roof to stand on does not stop what is as high as the roof.
export function findDeepest(grid, x, z, radius, out, height = 0, feet = -1) {
  let found = false;
  out.depth = 0;
  const c = grid.cell;
  for (let i = Math.floor((x - radius) / c); i <= Math.floor((x + radius) / c); i++) {
    for (let j = Math.floor((z - radius) / c); j <= Math.floor((z + radius) / c); j++) {
      const list = grid.cells.get(i * 4096 + j);
      if (!list) continue;
      for (let k = 0; k < list.length; k++) {
        if (list[k].top !== undefined && height > list[k].top * 0.5) continue;
        if (feet >= list[k].rise) continue;
        if (height >= list[k].roof - ROOF_STEP) continue;
        if (pushOut(list[k], x, z, radius, push) && push.depth > out.depth) {
          out.nx = push.nx;
          out.nz = push.nz;
          out.depth = push.depth;
          found = true;
        }
      }
    }
  }
  return found;
}
