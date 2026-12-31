import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../../src/config.js';
import { COLORS, readAim, SHAPES } from '../../src/data/aim.js';
import en from '../../src/i18n/en.js';
import hy from '../../src/i18n/hy.js';
import ru from '../../src/i18n/ru.js';
import { load, save } from '../../src/save.js';

const ids = (list) => list.map((one) => one.id);
const DEFAULT = { shape: 'ring', color: 'white' };

test('there are 6 shapes and 5 colors, and the ring in white comes first', () => {
  assert.deepEqual(ids(SHAPES), ['ring', 'cross', 'dot', 'corners', 'triangle', 'star']);
  assert.deepEqual(ids(COLORS), ['white', 'yellow', 'red', 'green', 'blue']);
  assert.equal(new Set(SHAPES.map((shape) => shape.body)).size, SHAPES.length);
  assert.equal(config.aim.least, 44);
});

test('the hot moment has another color, also when yellow is chosen', () => {
  for (const { id, color, hot } of COLORS) assert.notEqual(color, hot, id);
});

test('every shape, color and part of the choice has a name in all three languages', () => {
  const keys = ['aim', 'aimShape', 'aimColor', ...SHAPES.map((one) => one.label), ...COLORS.map((one) => one.label)];
  for (const [language, texts] of Object.entries({ en, ru, hy })) {
    for (const key of keys) assert.ok(texts[key]?.trim(), `${language}.${key}`);
    const names = keys.slice(3).map((key) => texts[key]);
    assert.equal(new Set(names).size, names.length, `${language}: two have the same name`);
  }
});

test('a saved choice is read, and what is missing or unknown becomes the default', () => {
  for (const bad of [null, undefined, '', 'star', 7, true, [], ['star', 'red'], {}, { shape: 'heart', color: 'pink' }, { shape: 3, color: null }]) {
    assert.deepEqual(readAim(bad), DEFAULT, JSON.stringify(bad));
  }
  for (const shape of ids(SHAPES)) for (const color of ids(COLORS)) assert.deepEqual(readAim({ shape, color }), { shape, color });
  assert.deepEqual(readAim({ shape: 'dot', color: 'pink' }), { shape: 'dot', color: 'white' });
  assert.deepEqual(readAim({ color: 'blue' }), { shape: 'ring', color: 'blue' });
  assert.deepEqual(readAim({ shape: 'star', color: 'red', more: 1 }), { shape: 'star', color: 'red' });
});

test('the choice is saved under the game\'s own name, and the game goes on when saving fails', (t) => {
  const kept = new Map();
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => { if (before) Object.defineProperty(globalThis, 'localStorage', before); else delete globalThis.localStorage; });
  const storage = (value) => Object.defineProperty(globalThis, 'localStorage', { configurable: true, value });

  storage({ getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) });
  assert.deepEqual(readAim(load('aim')), DEFAULT);
  assert.equal(save('aim', { shape: 'corners', color: 'green' }), true);
  assert.deepEqual([...kept.keys()], ['palmera-city.aim']);
  assert.deepEqual(readAim(load('aim')), { shape: 'corners', color: 'green' });
  kept.set('palmera-city.aim', '{broken');
  assert.deepEqual(readAim(load('aim')), DEFAULT);

  storage({ getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('full'); } });
  assert.deepEqual(readAim(load('aim')), DEFAULT);
  assert.equal(save('aim', DEFAULT), false);
});
