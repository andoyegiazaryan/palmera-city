import { mkdirSync } from 'node:fs';
import { webkit } from 'playwright';
import { serve } from '../../tools/serve.js';

export const LANDSCAPE = { width: 844, height: 390 };
export const SHOTS = new URL('../../screenshots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

// userAgent, locale and init (a script that runs before the page's own) are only for tests that need another phone.
export async function open({ query = '', viewport = LANDSCAPE, base = process.env.GAME_URL, userAgent, locale = 'en-US', init } = {}) {
  const local = base ? null : await serve();
  const browser = await webkit.launch();
  const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale, userAgent });
  const page = await context.newPage();
  if (init) await page.addInitScript(init);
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

// Runs in the page: one made-up finger. [type, id, selector, dx, dy]
export const finger = ([type, id, selector, dx, dy]) => {
  const el = document.querySelector(selector);
  const r = el.getBoundingClientRect();
  el.setPointerCapture = () => {};                 // made-up fingers cannot be captured
  el.dispatchEvent(new PointerEvent(type, {
    pointerId: id, pointerType: 'touch', bubbles: true, cancelable: true,
    clientX: r.left + r.width / 2 + (dx ?? 0), clientY: r.top + r.height / 2 + (dy ?? 0),
  }));
};
