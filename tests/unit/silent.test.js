// The browser tests and the tools make no sound: they open their browsers only through tools/browser.js.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);
const files = ['tests', 'tools'].flatMap((folder) => readdirSync(new URL(folder, root), { recursive: true })
  .filter((name) => /\.[cm]?js$/.test(name)).map((name) => `${folder}/${name}`))
  .filter((file) => file !== 'tests/unit/silent.test.js');
const code = (file) => readFileSync(new URL(file, root), 'utf8');
const holding = (pattern) => files.filter((file) => pattern.test(code(file))).sort();

test('only tools/browser.js starts a browser', () => {
  assert.ok(files.includes('tests/browser/helpers.js') && files.includes('tools/measure.js'), 'the files are not found');
  // A browser library, by import or require, and the way from a context back to its browser.
  assert.deepEqual(holding(/['"`](playwright|puppeteer|@playwright)[-\w/]*['"`]/), ['tools/browser.js']);
  assert.deepEqual(holding(/\.browser\(\)/), []);
});

test('only one test asks for the real sound output, once', () => {
  assert.deepEqual(holding(/realSound/), ['tests/browser/helpers.js', 'tests/browser/sound.test.js', 'tools/browser.js']);
  assert.equal(code('tests/browser/sound.test.js').match(/realSound/g).length, 1);
  assert.doesNotMatch(code('tests/browser/helpers.js'), /realSound\s*[:=]\s*true/);
});
