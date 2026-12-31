// What tools/build-cars.js and tools/build-parts.js both need of the nine cars of Daniel Zhabotinsky (CC BY 4.0).
export const CARS_DIR = '.cache/cars';
// The original file of every type of the game. See assets/LICENSES.md.
export const SOURCES = {
  sedan: 'kiri10', limo: 'carter98', classic: 'kiri86', hatch: 'milano95', wagon: 'fairheaven84',
  suv: 'urban10', pickup: 'conquer89', van: 'shvan92', truck: 'lct07',
};

// Pictures that repeat: every triangle moves into the first copy of the picture.
export function insideTile(prim) {
  const uv = prim.getAttribute('TEXCOORD_0').getArray();
  if (uv.every((v) => v >= -0.001 && v <= 1.001)) return;
  const index = prim.getIndices().getArray();
  for (const semantic of ['POSITION', 'NORMAL', 'TEXCOORD_0']) {
    const a = prim.getAttribute(semantic);
    const n = a.getElementSize();
    const from = a.getArray();
    const out = new Float32Array(index.length * n);
    index.forEach((v, i) => { for (let k = 0; k < n; k++) out[i * n + k] = from[v * n + k]; });
    if (n === 2) {
      for (let t = 0; t < index.length; t += 3) {
        for (let k = 0; k < 2; k++) {
          const shift = Math.floor((out[t * 2 + k] + out[t * 2 + 2 + k] + out[t * 2 + 4 + k]) / 3);
          for (let j = 0; j < 3; j++) out[(t + j) * 2 + k] = Math.min(1, Math.max(0, out[(t + j) * 2 + k] - shift));
        }
      }
    }
    a.setArray(out);
  }
  prim.getIndices().setArray(Uint32Array.from(index, (_, i) => i));
}
