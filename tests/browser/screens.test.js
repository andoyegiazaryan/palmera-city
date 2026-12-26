import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { open, SHOTS } from './helpers.js';

const cutTexts = () => [...document.querySelectorAll('button, h1, h2, p, #version')]
  .filter((el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed')
  .filter((el) => el.getClientRects().length)
  .filter((el) => {
    const r = el.getBoundingClientRect();
    return r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || el.scrollWidth > el.clientWidth + 1;
  }).map((el) => el.id || el.textContent);

// Each test has its own browser, so they can run side by side.
describe('screens', { concurrency: 2 }, () => {

for (const lang of ['hy', 'ru', 'en']) {
  test(`start, pause and rotate screens: ${lang}`, async () => {
    const { page, errors, close } = await open({ query: `?lang=${lang}` });
    try {
      assert.equal(await page.evaluate(() => document.documentElement.lang), lang);
      await page.waitForLoadState('networkidle');
      await page.screenshot({ path: `${SHOTS}start-${lang}.png` });
      assert.deepEqual(await page.evaluate(cutTexts), []);
      await page.tap('#play');
      await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
      await page.tap('#pause');
      await page.waitForSelector('#continue', { state: 'visible' });
      await page.screenshot({ path: `${SHOTS}pause-${lang}.png` });
      assert.deepEqual(await page.evaluate(cutTexts), []);
      await page.tap('#continue');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForSelector('#rotate', { state: 'visible' });
      await page.waitForSelector('body[data-screen="paused"]', { timeout: 3000 });
      await page.screenshot({ path: `${SHOTS}rotate-${lang}.png` });
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
}

test('language switch is immediate and saved', async () => {
  const { page, close } = await open();
  try {
    assert.equal(await page.textContent('#play span'), 'Play');
    await page.tap('#start [data-lang="hy"]');
    assert.equal(await page.textContent('#play span'), 'Խաղալ');
    await page.reload();
    assert.equal(await page.textContent('#play span'), 'Խաղալ');
  } finally { await close(); }
});

});
