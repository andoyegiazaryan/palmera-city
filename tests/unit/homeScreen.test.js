import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gameLink, isRightBrowser, openedAsApp, phoneLanguage, systemOf, systemText } from '../../src/homeScreen.js';

// Made after the browsers' published forms, not taken from real phones.
const APPLE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const SAFARI = `${APPLE} Version/26.0 Mobile/15E148 Safari/604.1`;
const CHROME = `${ANDROID} Chrome/141.0.0.0 Mobile Safari/537.36`;

test('the system comes from the browser name', () => {
  assert.equal(systemOf({ userAgent: SAFARI }), 'ios');
  assert.equal(systemOf({ userAgent: SAFARI.replace('iPhone;', 'iPad;') }), 'ios');
  assert.equal(systemOf({ userAgent: MAC, maxTouchPoints: 5 }), 'ios');   // iPad
  assert.equal(systemOf({ userAgent: MAC, maxTouchPoints: 0 }), null);    // a computer
  assert.equal(systemOf({ userAgent: CHROME }), 'android');
  assert.equal(systemOf({ userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/141.0.0.0 Safari/537.36' }), null);
});

test('Safari and Chrome are the right browsers', () => {
  assert.equal(isRightBrowser('ios', SAFARI), true);
  assert.equal(isRightBrowser('android', CHROME), true);
});

test('other browsers and windows inside apps are noticed', () => {
  const ios = [
    `${APPLE} CriOS/141.0.7390.96 Mobile/15E148 Safari/604.1`,
    `${APPLE} FxiOS/143.0 Mobile/15E148 Safari/605.1.15`,
    `${APPLE} EdgiOS/141.0 Version/26.0 Mobile/15E148 Safari/604.1`,
    `${APPLE} Mobile/15E148`,                                   // a window inside an app
    `${APPLE} Mobile/15E148 Instagram 401.0.0`,
    `${SAFARI} [FBAN/FBIOS;FBAV/500.0]`,
  ];
  for (const ua of ios) assert.equal(isRightBrowser('ios', ua), false, ua);
  const android = [
    `${ANDROID} SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36`,
    'Mozilla/5.0 (Android 15; Mobile; rv:143.0) Gecko/143.0 Firefox/143.0',
    `${CHROME} EdgA/141.0.0.0`,
    'Mozilla/5.0 (Linux; Android 15; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0.0.0 Mobile Safari/537.36',
    `${CHROME} Instagram 401.0.0`,
  ];
  for (const ua of android) assert.equal(isRightBrowser('android', ua), false, ua);
  assert.equal(isRightBrowser(null, SAFARI), false);
});

test('each of the three signs means: opened from the icon', () => {
  const none = () => false;
  assert.equal(openedAsApp({ standalone: undefined, matches: none }), false);
  assert.equal(openedAsApp({ standalone: false, matches: none }), false);
  assert.equal(openedAsApp({ standalone: true, matches: none }), true);
  assert.equal(openedAsApp({ matches: (q) => q === '(display-mode: standalone)' }), true);
  assert.equal(openedAsApp({ matches: (q) => q === '(display-mode: fullscreen)' }), true);
});

test('menu names are in the first language of the phone', () => {
  assert.equal(phoneLanguage(['ru-RU', 'hy-AM']), 'ru');
  assert.equal(phoneLanguage(['hy-AM']), 'hy');
  assert.equal(phoneLanguage(['en-GB']), 'en');
  assert.equal(phoneLanguage(['fr-FR', 'ru']), 'en');          // the menus are in French: show English
  assert.equal(phoneLanguage([]), 'en');
});

test('the copied link has the language and nothing else', () => {
  assert.equal(gameLink('https://example.test/palmera-city/', 'hy'), 'https://example.test/palmera-city/?lang=hy');
  assert.equal(gameLink('https://example.test/palmera-city/index.html?test=1&lang=en#x', 'ru'), 'https://example.test/palmera-city/?lang=ru');
  assert.equal(gameLink('http://127.0.0.1:8123/', 'en'), 'http://127.0.0.1:8123/?lang=en');
});

test('the debug panel names the system', () => {
  assert.equal(systemText(SAFARI), 'iOS 18.6, Safari 26.0');
  assert.equal(systemText(CHROME), 'Android, Chrome 141.0.0.0');
});

test('the icon starts at the game, wide and without browser bars', () => {
  const manifest = JSON.parse(readFileSync(new URL('../../manifest.webmanifest', import.meta.url), 'utf8'));
  assert.equal(manifest.start_url, './');                      // also right under /palmera-city/
  assert.equal(manifest.display, 'fullscreen');
  assert.equal(manifest.orientation, 'landscape');
  assert.deepEqual(manifest.icons.map((i) => i.sizes), ['192x192', '512x512']);
});
