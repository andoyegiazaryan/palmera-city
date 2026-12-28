// What the Home Screen guide needs to know about the phone. No DOM, so it is unit tested.
// It reads only what the browser says about itself. It does not recognize the phone model, and nothing is sent.

// 'ios', 'android' or null (a computer). An iPad can call itself a Mac, but it has touch.
export function systemOf({ userAgent = '', maxTouchPoints = 0 }) {
  if (/Android/.test(userAgent)) return 'android';
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'ios';
  if (/Macintosh/.test(userAgent) && maxTouchPoints > 1) return 'ios';
  return null;
}

// Safari on an iPhone, Chrome on Android. Other browsers and the windows inside chat apps are
// guessed from their names. Some look exactly like Safari or Chrome and cannot be noticed.
const INSIDE_APPS = /FBAN|FBAV|Instagram|Line\/|Snapchat|MicroMessenger|Telegram|DuckDuckGo|GSA\//;
const OTHER = {
  ios: /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser/,
  android: /SamsungBrowser|Firefox|EdgA|OPR\/|YaBrowser|MiuiBrowser|HuaweiBrowser|UCBrowser|; wv\)/,
};

export function isRightBrowser(system, userAgent) {
  if (!OTHER[system] || INSIDE_APPS.test(userAgent) || OTHER[system].test(userAgent)) return false;
  // A window inside an iPhone app usually leaves out "Version" and "Safari".
  return system === 'ios' ? /Version\/.*Safari\//.test(userAgent) : /Chrome\//.test(userAgent);
}

// True when the game was opened from its icon. matches: (query) => boolean.
export function openedAsApp({ standalone, matches }) {
  return standalone === true || matches('(display-mode: standalone)') || matches('(display-mode: fullscreen)');
}

// The language of the phone itself, for the names of its menu entries. Not the language of the game.
export function phoneLanguage(preferred = []) {
  const code = String(preferred[0] ?? '').toLowerCase().split('-')[0];
  return ['en', 'ru', 'hy'].includes(code) ? code : 'en';
}

// The address to copy: the game itself and its language, nothing else.
export function gameLink(address, lang) {
  const url = new URL(address);
  return `${url.origin}${url.pathname.replace(/index\.html$/, '')}?lang=${lang}`;
}

// For the debug panel. Chrome on Android hides the real Android version, so only its own is shown.
export function systemText(userAgent) {
  const find = (pattern) => userAgent.match(pattern)?.[1].replaceAll('_', '.') ?? '-';
  if (/Android/.test(userAgent)) return `Android, Chrome ${find(/Chrome\/([\d.]+)/)}`;
  return `iOS ${find(/OS (\d+[_\d]*) like Mac/)}, Safari ${find(/Version\/([\d.]+)/)}`;
}
