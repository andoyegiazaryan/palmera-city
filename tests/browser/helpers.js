import { mkdirSync } from 'node:fs';
import { launch } from '../../tools/browser.js';
import { serve } from '../../tools/serve.js';

export const LANDSCAPE = { width: 844, height: 390 };
// An iPhone 11 held upright, opened from its icon, and what its notch and home bar take there.
export const UPRIGHT = { width: 414, height: 896 };
export const NOTCH = ':root{--notch-top:48px;--notch-bottom:34px}';
export const SHOTS = new URL('../../screenshots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

// userAgent, locale and init (a script that runs before the page's own) are only for tests that need another phone.
// before: gets the page before the game is asked for, to make the server answer differently.
// The browser is silent (tools/browser.js). realSound: it plays through the computer's output.
export async function open({ query = '', viewport = LANDSCAPE, base = process.env.GAME_URL, userAgent, locale = 'en-US', init, before, realSound } = {}) {
  const local = base ? null : await serve();
  let browser = null;
  const close = async () => { await browser?.close(); local?.server.close(); };
  // A browser that stays open would keep the test run alive for ever.
  try {
    browser = await launch({ realSound });
    const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale, userAgent });
    const page = await context.newPage();
    if (init) await page.addInitScript(init);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
    await before?.(page);
    await page.goto((base ?? local.url) + query);
    return { page, errors, close };
  } catch (error) {
    await close();
    throw error;
  }
}

// Opens the game and brings it to where a test starts. When that fails the browser is closed too.
export async function openReady(options, ready) {
  const game = await open(options);
  try {
    await ready(game.page);
    return game;
  } catch (error) {
    await game.close();
    throw error;
  }
}

// The city and the rooms go to the graphics chip a few shapes at a time, frame after frame, so a count of what it holds
// means something only when it has stopped changing: here, the same through this many drawn frames.
export const settled = (page, frames = 60) => page.evaluate((frames) => new Promise((done) => {
  const { info } = window.__game.view.renderer;
  let last = '';
  let since = 0;
  const look = () => {
    const { geometries, textures } = info.memory;
    const now = `${geometries} ${textures}`;
    if (now !== last) { last = now; since = info.render.frame; }
    if (info.render.frame - since >= frames) done({ geometries, textures });
    else requestAnimationFrame(look);
  };
  look();
}), frames);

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
