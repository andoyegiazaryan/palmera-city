// The guide "put the game on the Home Screen". These tests run in WebKit with another browser name:
// they check our cards, not how Chrome on Android behaves.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { open, SHOTS } from './helpers.js';

const APPLE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)';
const SAFARI = `${APPLE} Version/26.0 Mobile/15E148 Safari/604.1`;
const CHROME = `${ANDROID} Chrome/141.0.0.0 Mobile Safari/537.36`;
const UPRIGHT = { width: 390, height: 844 };
// Widths and heights of an iPhone 11 (with its notch), a small iPhone and a common Android phone.
const SIZES = [
  { width: 896, height: 414, notch: ':root{--left:48px;--right:48px;--bottom:21px}' },
  { width: 667, height: 375 },
  { width: 800, height: 360 },
];

const cards = (page) => page.$$eval('#guide ol:not([hidden]) li', (list) => list.length);
const names = (page) => page.$$eval('#guide ol:not([hidden]) .name', (list) => list.filter((el) => el.getClientRects().length).map((el) => `${el.lang}:${el.textContent}`));
// Which screen is in front in the middle of the phone.
const front = (page) => page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('#guide, #start')?.id);

// Every request of the page and of anything it opens, as "GET address".
const record = (page) => {
  const list = [];
  page.context().on('request', (r) => list.push(`${r.method()} ${r.url()}`));
  return list;
};
// Two pictures drawn: whatever a change on the screen needs has been asked for by then.
const drawn = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

// Each test has its own browser, so they can run side by side.
describe('home screen guide', { concurrency: 3 }, () => {

test('an iPhone gets the iPhone cards, the switch shows Android, and X goes back to Play', async () => {
  const { page, errors, close } = await open({ userAgent: SAFARI, query: '?lang=en' });
  try {
    await page.waitForLoadState('networkidle');
    assert.equal(await page.isVisible('#guide'), false);
    await page.tap('#home-add');
    assert.equal(await page.getAttribute('[data-system="ios"]', 'aria-pressed'), 'true');
    assert.equal(await cards(page), 6);
    assert.equal(await page.textContent('#guide-ios li:first-child p'), 'Open the game in Safari');
    assert.equal(await page.isVisible('#guide-ios li:first-child .copy'), true);
    assert.equal(await page.$eval('#guide-ios', (el) => el.classList.contains('wrong')), false);
    assert.equal(await page.isVisible('#guide-ios .language'), false);       // the game speaks the phone's language
    await page.tap('[data-system="android"]');
    assert.equal(await cards(page), 5);
    assert.equal(await page.isVisible('#guide-ios'), false);
    assert.equal(await page.isVisible('#guide-install'), false);             // no offer from Chrome
    await page.tap('[data-system="ios"]');
    assert.equal(await cards(page), 6);
    await page.tap('#guide-close');
    assert.equal(await page.isVisible('#guide'), false);
    await page.tap('#play');
    await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
    assert.equal(await page.isVisible('#home-add'), false);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('opening and using the cards asks the net for nothing', async () => {
  const { page, errors, close } = await open({ userAgent: SAFARI, query: '?lang=en' });
  try {
    // The game's 3D code is swapped for one that never builds a city. So no models of cars or people
    // can be loading in the meantime, however slow the computer is.
    await page.route('**/render/index.js', (route) => route.fulfill({ contentType: 'text/javascript', body: 'window.swapped = true; export const createView = () => new Promise(() => {});' }));
    const asked = record(page);
    await page.reload();
    // The game fetches that file ahead and imports it later, which may be after the page has loaded. Only when the
    // swapped file has run is the swap in place and the game's own loading over.
    await page.waitForFunction(() => window.swapped);
    await drawn(page);
    errors.length = 0;                       // the reload may cut off what the first load was fetching
    const before = asked.length;
    const own = new URL(page.url()).origin;
    assert.deepEqual(asked.filter((line) => !line.startsWith(`GET ${own}/`)), []);

    await page.tap('#home-add');
    for (const system of ['ios', 'android', 'ios']) {
      await page.tap(`[data-system="${system}"]`);
      await page.tap(`#guide-${system} .copy`);
      await page.$eval('#guide .cards', (el) => { el.scrollTop = el.scrollHeight; });
      await drawn(page);
    }
    await page.tap('#guide-close');
    await page.tap('#home-add');
    await page.tap('#guide-close');
    await drawn(page);
    // One request of the test's own, at the end. It must be the only one: that also shows that the
    // record works, and that everything asked before it has arrived.
    const last = new URL('manifest.webmanifest?after-the-cards', page.url()).href;
    await Promise.all([page.waitForResponse(last), page.evaluate((url) => fetch(url, { cache: 'no-store' }).then((r) => r.text()), last)]);
    assert.deepEqual(asked.slice(before), [`GET ${last}`]);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('opening the guide while the city still loads does not start the game', async () => {
  const { page, close } = await open({ userAgent: SAFARI, query: '?test=1' });
  try {
    let letGo;
    const held = new Promise((done) => { letGo = done; });
    await page.route('**/*.glb', async (route) => { await held; await route.continue(); });
    await page.reload();
    await page.tap('#play');
    await page.tap('#home-add');
    letGo();
    // A wanted start would happen in the same step as the city appears, so nothing more to wait for.
    await page.waitForFunction(() => window.__game?.view, null, { timeout: 45000 });
    assert.equal(await page.evaluate(() => document.body.dataset.screen), 'start');
    await page.tap('#guide-close');
    await page.tap('#play');
    await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
  } finally { await close(); }
});

test('an Android gets the Android cards, and Chrome\'s own offer becomes one button', async () => {
  const { page, errors, close } = await open({ userAgent: CHROME, query: '?lang=en' });
  try {
    await page.waitForLoadState('networkidle');
    await page.tap('#home-add');
    assert.equal(await page.getAttribute('[data-system="android"]', 'aria-pressed'), 'true');
    assert.equal(await cards(page), 5);
    assert.equal(await page.isVisible('#guide-install'), false);
    await page.evaluate(() => {
      const offer = new Event('beforeinstallprompt', { cancelable: true });
      window.asked = 0;
      offer.prompt = () => { window.asked++; return Promise.resolve(); };
      window.dispatchEvent(offer);
      window.stopped = offer.defaultPrevented;
    });
    assert.equal(await page.evaluate(() => window.stopped), true);           // Chrome shows no bar of its own
    await page.tap('[data-system="ios"]');
    assert.equal(await page.isVisible('#guide-install'), false);
    await page.tap('[data-system="android"]');
    await page.tap('#guide-install');
    assert.equal(await page.evaluate(() => window.asked), 1);
    assert.equal(await page.isVisible('#guide-install'), false);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('opened from the icon, or on a computer, there is no button', async () => {
  const apps = [
    { userAgent: SAFARI, init: () => Object.defineProperty(navigator, 'standalone', { get: () => true }) },
    ...['standalone', 'fullscreen'].map((mode) => ({
      userAgent: CHROME,
      init: `{ const real = window.matchMedia.bind(window); window.matchMedia = (q) => (q === '(display-mode: ${mode})' ? { matches: true, addEventListener() {} } : real(q)); }`,
    })),
    {},
  ];
  for (const options of apps) {
    const { page, errors, close } = await open(options);
    try {
      await page.waitForLoadState('networkidle');
      assert.equal(await page.isVisible('#home-add'), false);
      assert.equal(await page.isVisible('#play'), true);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  }
});

test('menu names are in the language of the phone, the steps in the language of the game', async () => {
  const phones = [
    { locale: 'ru-RU', userAgent: SAFARI, lang: 'hy', name: 'ru:На экран «Домой»', languageLine: true },
    { locale: 'hy-AM', userAgent: CHROME, lang: 'en', name: 'hy:Տեղադրել և ստեղծել դյուրանցում', languageLine: false },
    { locale: 'fr-FR', userAgent: SAFARI, lang: 'ru', name: 'en:Add to Home Screen', languageLine: true },
    { locale: 'ru-RU', userAgent: SAFARI, lang: 'ru', name: 'ru:На экран «Домой»', languageLine: false },
  ];
  for (const { locale, userAgent, lang, name, languageLine } of phones) {
    const { page, errors, close } = await open({ locale, userAgent, query: `?lang=${lang}` });
    try {
      await page.waitForLoadState('networkidle');
      await page.tap('#home-add');
      assert.ok((await names(page)).includes(name), `${locale} ${lang}: ${await names(page)}`);
      assert.equal(await page.evaluate(() => document.documentElement.lang), lang);
      assert.equal(await page.isVisible('#guide ol:not([hidden]) .language'), languageLine, `${locale} ${lang}`);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  }
});

test('in another browser only the first card counts', async () => {
  for (const [userAgent, list] of [[`${APPLE} CriOS/141.0.7390.96 Mobile/15E148 Safari/604.1`, '#guide-ios'], [`${ANDROID} SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36`, '#guide-android']]) {
    const { page, close } = await open({ userAgent });
    try {
      await page.waitForLoadState('networkidle');
      await page.tap('#home-add');
      assert.equal(await page.getAttribute(list, 'class'), 'wrong');
      assert.deepEqual(await page.$$eval(`${list} li`, (all) => all.slice(0, 3).map((li) => getComputedStyle(li).opacity)), ['1', '0.5', '0.5']);
      await page.screenshot({ path: `${SHOTS}guide-other-browser${list}.png` });
    } finally { await close(); }
  }
});

test('the copied link is the game and its language, nothing else', async () => {
  const { page, errors, close } = await open({
    userAgent: SAFARI, query: '?lang=hy&test=1',
    init: () => Object.defineProperty(navigator, 'clipboard', { get: () => ({ writeText: async (text) => { window.copied = text; } }) }),
  });
  try {
    await page.waitForLoadState('networkidle');
    await page.tap('#home-add');
    await page.tap('#guide-ios .copy');
    const address = new URL(page.url());
    await page.waitForFunction(() => window.copied);
    assert.equal(await page.evaluate(() => window.copied), `${address.origin}${address.pathname}?lang=hy`);
    assert.equal(await page.textContent('#guide-ios .copy span'), 'Պատճենվեց');
    assert.equal(await page.isVisible('#guide-ios .address'), false);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('when copying is refused, the link can be selected by hand', async () => {
  const { page, errors, close } = await open({
    userAgent: CHROME, query: '?lang=ru',
    init: () => Object.defineProperty(navigator, 'clipboard', { get: () => ({ writeText: () => Promise.reject(new Error('no')) }) }),
  });
  try {
    await page.waitForLoadState('networkidle');
    await page.tap('#home-add');
    await page.tap('#guide-android .copy');
    await page.waitForSelector('#guide-android .address', { state: 'visible' });
    assert.match(await page.textContent('#guide-android .address'), /\/\?lang=ru$/);
    const allowed = await page.evaluate(() => {
      const tried = (node, type) => { const e = new Event(type, { bubbles: true, cancelable: true }); node.dispatchEvent(e); return !e.defaultPrevented; };
      const address = document.querySelector('#guide-android .address');
      const step = document.querySelector('#guide-android li p');
      return {
        select: getComputedStyle(address).webkitUserSelect,
        link: [tried(address.firstChild, 'selectstart'), tried(address, 'contextmenu')],
        rest: [tried(step.firstChild, 'selectstart'), tried(step, 'contextmenu')],
      };
    });
    assert.deepEqual(allowed, { select: 'text', link: [true, true], rest: [false, false] });
    await page.screenshot({ path: `${SHOTS}guide-copy-refused.png` });
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('the button covers nothing on small and notched phones, and Play stays the biggest', async () => {
  for (const { width, height, notch } of SIZES) {
    for (const lang of ['hy', 'ru']) {
      const { page, errors, close } = await open({ userAgent: SAFARI, query: `?lang=${lang}`, viewport: { width, height } });
      try {
        if (notch) await page.addStyleTag({ content: notch });
        await page.waitForLoadState('networkidle');
        const found = await page.evaluate(() => {
          document.querySelector('#start .update').hidden = false;           // as after a new version
          const box = (el) => el.getBoundingClientRect();
          const mine = box(document.getElementById('home-add'));
          const others = [...document.querySelectorAll('#start button:not(#home-add)')];
          const over = others.filter((el) => { const r = box(el); return r.width && r.left < mine.right && r.right > mine.left && r.top < mine.bottom && r.bottom > mine.top; });
          const play = box(document.getElementById('play'));
          const inset = (name) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name).replace(/max\((\d+)px.*/, '$1'));
          return {
            over: over.map((el) => el.id || el.textContent),
            size: [Math.round(mine.width), Math.round(mine.height)],
            inside: mine.left >= inset('--left') && mine.right <= innerWidth - inset('--right') && mine.bottom <= innerHeight && mine.top >= 0,
            playBigger: play.width * play.height > 4 * mine.width * mine.height,
          };
        });
        assert.deepEqual(found, { over: [], size: [48, 48], inside: true, playBigger: true }, `${width}x${height} ${lang}`);
        // With the guide open the X is on screen, and the last card can be reached.
        await page.tap('#home-add');
        const reach = await page.evaluate(() => {
          const x = document.getElementById('guide-close').getBoundingClientRect();
          const list = document.querySelector('#guide .cards');
          list.scrollTop = list.scrollHeight;
          const last = document.querySelector('#guide-ios li:last-child').getBoundingClientRect();
          const wide = list.scrollWidth <= list.clientWidth;
          return { close: x.top >= 0 && x.right <= innerWidth, last: last.bottom <= innerHeight + 1, wide };
        });
        assert.deepEqual(reach, { close: true, last: true, wide: true }, `${width}x${height} ${lang}`);
        assert.deepEqual(errors, []);
      } finally { await close(); }
    }
  }
});

test('held upright the cards stay upright, they scroll, and X brings back the turned start screen', async () => {
  const { page, errors, close } = await open({ userAgent: SAFARI, query: '?lang=hy' });
  try {
    await page.waitForLoadState('networkidle');
    await page.tap('#home-add');
    await page.setViewportSize(UPRIGHT);
    assert.equal(await front(page), 'guide');
    // Not turned with the game: the guide covers the upright screen, and its title runs across it.
    const where = await page.evaluate(() => {
      const box = (selector) => { const r = document.querySelector(selector).getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); };
      const [, , wide, high] = box('#guide h2');
      return { guide: box('#guide'), title: wide > high };
    });
    assert.deepEqual(where, { guide: [0, 0, UPRIGHT.width, UPRIGHT.height], title: true });
    const scroll = await page.evaluate(() => {
      const move = (el) => { const e = new Event('touchmove', { bubbles: true, cancelable: true }); el.dispatchEvent(e); return !e.defaultPrevented; };
      const list = document.querySelector('#guide .cards');
      return { more: list.scrollHeight > list.clientHeight, cards: move(list.querySelector('li p')), page: move(document.querySelector('#guide h2')) };
    });
    assert.deepEqual(scroll, { more: true, cards: true, page: false });
    await page.screenshot({ path: `${SHOTS}guide-upright.png` });
    await page.tap('#guide-close');
    assert.equal(await front(page), 'start');
    assert.equal(await page.evaluate(() => Math.round(document.body.getBoundingClientRect().height)), UPRIGHT.height);
    assert.equal(await page.evaluate(() => document.body.clientWidth), UPRIGHT.height);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

});
