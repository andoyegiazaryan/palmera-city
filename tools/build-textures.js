// Photo textures for ground and walls, as KTX2: color, normal and ARM (occlusion, roughness, metal).
// node tools/build-textures.js              everything, a few jobs at a time
// node tools/build-textures.js asphalt:color  one map
import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { toKTX2 } from './lib/ktx.js';

const SETS = {
  asphalt: { from: 'asphalt_02', size: 2048, color: (i) => i.modulate({ saturation: 0.45 }).linear(0.62, 30), normalSize: 1024 },
  patch: { from: 'asphalt_04', size: 1024, color: (i) => i.modulate({ saturation: 0.5, brightness: 0.8 }) },
  sidewalk: { from: 'concrete_pavement', size: 1024, color: (i) => i.modulate({ saturation: 0.45, brightness: 1.35 }) },
  concrete: { from: 'concrete_floor_worn_001', size: 512, color: (i) => i.modulate({ saturation: 0.6, brightness: 2 }) },
  plaster: { from: 'painted_plaster_wall', size: 1024, color: (i) => i.modulate({ saturation: 0.35, brightness: 1.22 }) },
  wood: { from: 'wood_planks_grey', size: 512, color: (i) => i.modulate({ saturation: 0.7, brightness: 1.35 }) },
  tiles: { from: 'clay_roof_tiles_02', size: 1024, color: (i) => i.modulate({ saturation: 0.62, brightness: 1.0 }) },
  bricks: { from: 'red_brick', size: 1024, color: (i) => i.modulate({ saturation: 0.88, brightness: 0.82 }), normalSize: 512 },
  pavers: { from: 'square_concrete_pavers', size: 1024, color: (i) => i.modulate({ saturation: 0.6, brightness: 1.15 }), normalSize: 512 },
  grass: { from: 'leafy_grass', size: 1024, color: (i) => i.modulate({ saturation: 0.9, brightness: 0.95, hue: 8 }) },
  // The rooms of a home, see src/render/homeView.js. The floor is ambientCG's WoodFloor051.
  floor: {
    dir: '.cache/home/WoodFloor051', size: 1024, normalSize: 512, color: (i) => i.modulate({ brightness: 1.08 }),
    files: { color: 'WoodFloor051_1K-JPG_Color', normal: 'WoodFloor051_1K-JPG_NormalGL', ao: 'WoodFloor051_1K-JPG_AmbientOcclusion', rough: 'WoodFloor051_1K-JPG_Roughness' },
  },
  cloth: { from: 'fabric_pattern_05', size: 512, only: ['normal', 'data'] },
  // The floor of the tower flat: ambientCG's Marble012.
  marble: {
    dir: '.cache/home/Marble012', size: 1024, normalSize: 512, color: (i) => i.modulate({ brightness: 1.05 }),
    files: { color: 'Marble012_1K-JPG_Color', normal: 'Marble012_1K-JPG_NormalGL', rough: 'Marble012_1K-JPG_Roughness' },
  },
};

const KINDS = ['color', 'normal', 'data'];

async function build(name, kind) {
  const set = SETS[name];
  const dir = set.dir ?? `.cache/polyhaven/${set.from}`;
  const { size } = set;
  const load = (file) => sharp(`${dir}/${set.files?.[file] ?? file}.jpg`).resize(size, size, { fit: 'fill' });
  let image;
  if (kind === 'color') image = set.color(load('color'));
  else if (kind === 'normal') image = load('normal').resize(set.normalSize ?? size);
  else {
    const grey = (file) => load(file).greyscale().raw().toBuffer();
    const ao = await grey('ao').catch(() => Buffer.alloc(size * size, 255));
    const rough = await grey('rough');
    const arm = Buffer.alloc(size * size * 3);
    for (let i = 0; i < size * size; i++) { arm[i * 3] = ao[i]; arm[i * 3 + 1] = rough[i]; }
    const small = Math.min(size, 1024);
    image = sharp(arm, { raw: { width: size, height: size, channels: 3 } }).resize(small, small);
  }
  const data = await toKTX2(await image.png().toBuffer(), kind, { sharpNormal: set.sharpNormal });
  const file = `assets/textures/${name}-${kind}-1.ktx2`;
  await writeFile(file, data);
  console.log(file, (data.length / 1024).toFixed(0), 'KB');
}

await mkdir('assets/textures', { recursive: true });
const only = process.argv.slice(2);
if (only.length === 1 && only[0].includes(':')) {
  await build(...only[0].split(':'));
} else {
  // Every map is its own process. Leave some cores free for the rest of the computer.
  const names = only.length ? only : Object.keys(SETS);
  const jobs = names.flatMap((name) => (SETS[name].only ?? KINDS).map((kind) => `${name}:${kind}`));
  const run = promisify(execFile);
  const self = fileURLToPath(import.meta.url);
  const worker = async () => {
    while (jobs.length) {
      const { stdout } = await run(process.execPath, [self, jobs.shift()], { maxBuffer: 1e8 });
      console.log(stdout.split('\n').filter((line) => line.startsWith('assets/')).join('\n'));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(8, availableParallelism() - 4)) }, worker));
}
