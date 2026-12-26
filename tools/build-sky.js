// Makes the sky from one HDRI: four sharp tiles for the upper half, a small HDR for light and
// reflections (without the sun, which is a real light), and the sun direction.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { FloatType } from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

const NAME = 'kloofendal_48d_partly_cloudy_puresky';
const SKY_SCALE = 1.6;           // linear light value that becomes white in the tiles
const loader = new HDRLoader();
loader.type = FloatType;
const file = await readFile(`.cache/polyhaven/${NAME}/${NAME}_4k.hdr`);
const { data, width, height } = loader.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
await mkdir('assets/sky', { recursive: true });

// Sun: the brightest spot.
let best = 0, sunX = 0, sunY = 0;
for (let i = 0; i < width * height; i++) {
  const l = data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2];
  if (l > best) { best = l; sunX = i % width; sunY = Math.floor(i / width); }
}
const phi = (sunX / width) * Math.PI * 2;
const theta = (sunY / height) * Math.PI;
// Same mapping as an equirectangular map in Three.js.
const sun = [-Math.sin(theta) * Math.cos(phi), Math.cos(theta), -Math.sin(theta) * Math.sin(phi)].map((v) => +v.toFixed(4));

const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const half = Buffer.alloc(width * (height / 2) * 3);
for (let i = 0; i < half.length / 3; i++) {
  for (let c = 0; c < 3; c++) half[i * 3 + c] = Math.min(255, 255 * toSrgb(Math.min(1, data[i * 4 + c] / SKY_SCALE)));
}
const upper = sharp(half, { raw: { width, height: height / 2, channels: 3 } });
for (let t = 0; t < 4; t++) {
  await upper.clone().extract({ left: (t * width) / 4, top: 0, width: width / 4, height: height / 2 })
    .webp({ quality: 88 }).toFile(`assets/sky/sky-${t}-1.webp`);
}

// Small light map, 512 x 256, in the Radiance format.
const W = 512, H = 256, step = width / W;
const body = Buffer.alloc(W * H * 4);
const horizon = [0, 0, 0];
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    let rgb = [0, 0, 0];
    if (y < H / 2) {
      for (let j = 0; j < step; j++) for (let i = 0; i < step; i++) {
        const at = ((y * step + j) * width + x * step + i) * 4;
        for (let c = 0; c < 3; c++) rgb[c] += Math.min(6, data[at + c]) / (step * step);
      }
      if (y === H / 2 - 4) for (let c = 0; c < 3; c++) horizon[c] += rgb[c] / W;
    } else {
      // Below the horizon: sunny street, so shadows get warm light from the ground.
      const depth = Math.min(1, (y - H / 2) / 14);
      const ground = [0.36, 0.34, 0.31];
      rgb = ground.map((g, c) => horizon[c] * (1 - depth) + g * depth);
    }
    const max = Math.max(...rgb, 1e-9);
    const e = Math.ceil(Math.log2(max));
    const scale = 256 / 2 ** e;
    const at = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) body[at + c] = Math.min(255, rgb[c] * scale);
    body[at + 3] = e + 128;
  }
}
const head = Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${H} +X ${W}\n`);
await writeFile('assets/sky/light-1.hdr', Buffer.concat([head, body]));
await writeFile('src/data/sky.js', `// Written by tools/build-sky.js
export const sky = {
  sun: ${JSON.stringify(sun)},
  scale: ${SKY_SCALE},
  horizon: ${JSON.stringify(horizon.map((v) => +v.toFixed(3)))},
};
`);
console.log(sun, horizon);
