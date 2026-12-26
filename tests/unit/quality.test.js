import assert from 'node:assert/strict';
import test from 'node:test';
import { config } from '../../src/config.js';
import { createQuality } from '../../src/quality.js';
import { checkForUpdate, isNewer } from '../../src/update.js';

const run = (q, fps, seconds) => { let changes = 0; for (let t = 0; t < seconds; t += 1 / fps) if (q.frame(1 / fps)) changes++; return changes; };

test('auto switches to high after 10 fast seconds, and a slower phone stays on standard', () => {
  const fast = createQuality('auto');
  assert.equal(fast.level, 'standard');
  run(fast, 60, 9);
  assert.equal(fast.level, 'standard');
  run(fast, 60, 2);
  assert.equal(fast.level, 'high');
  assert.equal(fast.fps, 60);

  const slow = createQuality('auto');
  run(slow, 45, 11);
  assert.equal(slow.level, 'standard');
  assert.equal(slow.fps, 30);
});

test('too slow: first fewer pixels in small steps, then standard, and never up again', () => {
  const q = createQuality('auto');
  run(q, 60, 11);
  const seen = [];
  for (let i = 0; i < 6; i++) { run(q, 40, 3.2); seen.push(`${q.level} ${q.pixelRatio}`); }
  assert.deepEqual(seen.slice(0, 3), ['high 1.75', 'high 1.5', 'standard 1.5']);
  assert.equal(run(q, 60, 60), 0);
  assert.equal(q.level, 'standard');
  assert.ok(q.pixelRatio >= config.quality.lowestPixelRatio);
});

test('steady 30 FPS on standard changes nothing, and pauses do not count', () => {
  const q = createQuality('standard');
  assert.equal(run(q, 30, 60), 0);
  assert.equal(q.frame(40), false);
  assert.equal(q.pixelRatio, 2);
});

test('update check: only a different version counts, and offline is fine', async () => {
  const answer = (version) => async (file, options) => {
    assert.equal(options.cache, 'no-store');
    return { ok: true, json: async () => ({ version }) };
  };
  assert.equal(await checkForUpdate('aaa', answer('bbb')), true);
  assert.equal(await checkForUpdate('aaa', answer('aaa')), false);
  assert.equal(await checkForUpdate('aaa', async () => { throw new Error('offline'); }), false);
  assert.equal(isNewer('dev', 'bbb'), false);
  assert.equal(isNewer('aaa', undefined), false);
});
