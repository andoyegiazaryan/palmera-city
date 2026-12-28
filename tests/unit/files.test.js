import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { test } from 'node:test';
import { SOURCES, VENDOR } from '../../src/files.js';

const root = new URL('../../', import.meta.url);

// Every file that this one imports, and theirs. Dynamic imports come later and are not counted.
function graph(entry, seen = new Set()) {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  const code = readFileSync(new URL(entry, root), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, a, b] of code.matchAll(/^[ \t]*(?:(?:import|export)[^'"=();]*?from[ \t]*['"]([^'"]+)['"]|import[ \t]*['"]([^'"]+)['"])/gm)) {
    const from = a ?? b;
    graph(from === 'three' ? 'vendor/three.module.js' : from.startsWith('three/addons/') ? `vendor/addons/${from.slice(13)}` : posix.join(posix.dirname(entry), from), seen);
  }
  return seen;
}

test('the list of modules to fetch is what the view imports and main.js does not', () => {
  const main = graph('src/main.js');
  const needed = [...graph('src/render/index.js')].filter((file) => !main.has(file)).sort();
  assert.deepEqual([...SOURCES.map((file) => `src/${file}`), ...VENDOR].sort(), needed);
});
