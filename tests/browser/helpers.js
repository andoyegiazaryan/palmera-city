import { mkdirSync } from 'node:fs';
import { webkit } from 'playwright';
import { serve } from '../../tools/serve.js';

export const LANDSCAPE = { width: 844, height: 390 };
export const SHOTS = new URL('../../screenshots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

export async function open({ query = '', viewport = LANDSCAPE, base = process.env.GAME_URL } = {}) {
  const local = base ? null : await serve();
  const browser = await webkit.launch();
  const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale: 'en-US' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto((base ?? local.url) + query);
  return {
    page, errors,
    async close() { await browser.close(); local?.server.close(); },
  };
}
