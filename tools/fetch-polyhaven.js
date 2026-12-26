// Downloads CC0 source files from polyhaven.com into .cache/ and checks their MD5.
// node tools/fetch-polyhaven.js texture <1k|2k> <id>...   (color, normal, roughness as jpg)
// node tools/fetch-polyhaven.js model   <1k|2k> <id>...   (glTF with its textures)
// node tools/fetch-polyhaven.js hdri    <1k|2k|4k> <id>...
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

const HEADERS = { 'User-Agent': 'asset-fetch/1.0' };
const [kind, size, ...ids] = process.argv.slice(2);
const md5 = (data) => createHash('md5').update(data).digest('hex');

async function get(entry, root, name) {
  const file = resolve(root, name);
  if (!file.startsWith(root + sep)) throw new Error(`Unsafe path ${name}`);
  const old = await readFile(file).catch(() => null);
  if (old && md5(old) === entry.md5) return;
  const res = await fetch(entry.url, { headers: HEADERS });
  if (!res.ok) throw new Error(`${res.status} ${entry.url}`);
  const data = Buffer.from(await res.arrayBuffer());
  if (md5(data) !== entry.md5) throw new Error(`Wrong MD5: ${entry.url}`);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, data);
}

for (const id of ids) {
  const root = resolve('.cache/polyhaven', id);
  const info = await (await fetch(`https://api.polyhaven.com/files/${id}`, { headers: HEADERS })).json();
  const jobs = [];
  if (kind === 'texture') {
    const maps = { color: 'Diffuse', normal: 'nor_gl', rough: 'Rough', ao: 'AO' };
    for (const [name, key] of Object.entries(maps)) {
      if (info[key]) jobs.push([info[key][size].jpg, `${name}.jpg`]);
    }
  } else if (kind === 'model') {
    const main = info.gltf[size].gltf;
    jobs.push([main, `${id}.gltf`]);
    for (const [name, entry] of Object.entries(main.include)) jobs.push([entry, name]);
  } else if (kind === 'hdri') {
    jobs.push([info.hdri[size].hdr, `${id}_${size}.hdr`]);
  } else throw new Error('First argument: texture, model or hdri');
  await Promise.all(jobs.map(([entry, name]) => get(entry, root, name)));
  console.log(id, (jobs.reduce((n, [e]) => n + e.size, 0) / 1e6).toFixed(1), 'MB');
}
