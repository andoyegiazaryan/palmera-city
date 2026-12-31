import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import en from '../../src/i18n/en.js';
import hy from '../../src/i18n/hy.js';
import { chooseLanguage, setLanguage, t } from '../../src/i18n/index.js';
import ru from '../../src/i18n/ru.js';

test('all languages have the same keys and no empty text', () => {
  for (const [name, texts] of Object.entries({ hy, ru })) {
    assert.deepEqual(Object.keys(texts).sort(), Object.keys(en).sort(), name);
  }
  for (const texts of [en, hy, ru]) {
    for (const [key, value] of Object.entries(texts)) assert.ok(value.trim(), key);
  }
});

test('the page only uses keys that exist', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const keys = [...html.matchAll(/data-(?:text|label)="(\w+)"/g)].map((m) => m[1]);
  assert.ok(keys.length > 5);
  for (const key of keys) assert.ok(en[key], key);
});

test('language order: link, saved, phone, English', () => {
  const all = { fromLink: 'hy', saved: 'ru', preferred: ['en-US'] };
  assert.equal(chooseLanguage(all), 'hy');
  assert.equal(chooseLanguage({ ...all, fromLink: 'xx' }), 'ru');
  assert.equal(chooseLanguage({ preferred: ['fr-FR', 'ru-RU', 'en'] }), 'ru');
  assert.equal(chooseLanguage({ preferred: ['fr'] }), 'en');
  assert.equal(chooseLanguage({}), 'en');
});

test('changing the language changes the text', () => {
  setLanguage('ru');
  assert.equal(t('play'), 'Играть');
  setLanguage('xx');
  assert.equal(t('play'), 'Играть');
});

// SPEC.md section 2 rule 6. The game's name is the same in all languages, and the credits are license texts.
test('the page has no words of its own', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const words = html.slice(html.indexOf('<body'))
    .replace(/<!--[\s\S]*?-->|<svg[\s\S]*?<\/svg>|<script[\s\S]*?<\/script>|<div id="credits"[\s\S]*?<\/div>|<h1>Palmera City<\/h1>/g, '')
    .replace(/<[^>]*>/g, '\n').split('\n').map((line) => line.trim()).filter(Boolean);
  assert.deepEqual(words, []);
});
