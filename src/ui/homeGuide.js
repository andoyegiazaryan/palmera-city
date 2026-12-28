// The guide "put the game on the Home Screen": a small button on the start screen and picture cards.
// Only pictures and texts. All icons are drawn here; nothing is sent anywhere.
import { gameLink, isRightBrowser, openedAsApp, phoneLanguage, systemOf } from '../homeScreen.js';
import { chooseLanguage, getLanguage, LANGUAGES, onLanguageChange, t } from '../i18n/index.js';

const draw = (body) => `<svg viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;
const phone = '<rect x="12" y="3" width="24" height="42" rx="5"/>';

const ICONS = {
  // A browser window with a link in it.
  browser: draw('<rect x="4" y="8" width="40" height="32" rx="5"/><path d="M4 17h40"/><path class="hot" d="M21 32h-3a4.500 4.500 0 0 1 0-9h4M27 23h3a4.500 4.500 0 0 1 0 9h-4M20 27.500h8"/>'),
  pageMenu: draw('<circle cx="24" cy="24" r="19"/><g class="dot"><circle cx="15" cy="24" r="3"/><circle cx="24" cy="24" r="3"/><circle cx="33" cy="24" r="3"/></g>'),
  share: draw('<path d="M16 19h-5v24h26V19h-5"/><path class="hot" d="M24 31V6M16 13l8-8 8 8"/>'),
  addBox: draw('<rect x="7" y="7" width="34" height="34" rx="8"/><path class="hot" d="M24 15v18M15 24h18"/>'),
  switchOn: draw('<rect class="on" x="4" y="13" width="40" height="22" rx="11"/><circle class="knob" cx="33" cy="24" r="8.500"/>'),
  // The word button at the top right of the small window.
  topRight: draw('<rect x="6" y="5" width="36" height="38" rx="6"/><rect class="fill" x="26" y="10" width="12" height="8" rx="4"/><path d="M12 27h24M12 35h16"/>'),
  menu: draw('<g class="dot"><circle cx="24" cy="10" r="4"/><circle cx="24" cy="24" r="4"/><circle cx="24" cy="38" r="4"/></g>'),
  install: draw(`${phone}<path class="hot" d="M24 12v18M17 24l7 7 7-7M18 37h12"/>`),
  dialog: draw('<rect x="4" y="11" width="40" height="27" rx="5"/><path d="M11 19h26M11 31h7"/><rect class="fill" x="23" y="26" width="16" height="9" rx="4.500"/>'),
  // The game's own icon on a screen of grey squares.
  game: `<span class="screen" aria-hidden="true"><i></i><i></i><img src="assets/icons/icon-192.png" alt=""><i></i><i></i></span>`,
};

const CARDS = {
  ios: [
    { text: 'homeSafari', icons: ['browser'], copy: true },
    { text: 'homeTap', icons: ['pageMenu', 'share'], names: ['iosPageMenu', 'iosShare'] },
    { text: 'homeScroll', icons: ['addBox'], names: ['iosAddHome'], more: { text: 'homeMissing', name: 'iosEditActions' } },
    { text: 'homeKeepOn', icons: ['switchOn'], names: ['iosWebApp'] },
    { text: 'homeTap', icons: ['topRight'], names: ['iosAdd'] },
    // On an iPhone the icon has its own save, so the game may start in another language.
    { text: 'homeIcon', icons: ['game'], language: true },
  ],
  android: [
    { text: 'homeChrome', icons: ['browser'], copy: true },
    { text: 'homeTap', icons: ['menu'] },
    // Newer and older Chrome name it differently.
    { text: 'homeChoose', icons: ['install'], names: ['andInstallShortcut', 'andAddHome'], either: true },
    { text: 'homeTap', icons: ['dialog'], names: ['andInstall'] },
    { text: 'homeIcon', icons: ['game'] },
  ],
};

// Between two buttons of one card: first this one, then that one.
const THEN = '<svg class="then" viewBox="0 0 48 48" aria-hidden="true"><path d="M8 24h30M26 12l12 12-12 12"/></svg>';

const element = (tag, className, parent) => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent?.append(el);
  return el;
};

const text = (key, parent, tag = 'p', className = '') => {
  const el = element(tag, className, parent);
  el.dataset.text = key;              // screens.js writes it, in the language of the game
  return el;
};

export function createHomeGuide({ onOpen }) {
  const $ = (id) => document.getElementById(id);
  const button = $('home-add');
  const guide = $('guide');
  const install = $('guide-install');
  const { userAgent, maxTouchPoints, standalone, languages } = navigator;
  const system = systemOf({ userAgent, maxTouchPoints });
  const wrongBrowser = !isRightBrowser(system, userAgent);
  const phoneCode = phoneLanguage(languages);
  const inApp = openedAsApp({ standalone, matches: (query) => matchMedia(query).matches });
  let shown = system ?? 'ios';
  let prompt = null;                  // Chrome's own offer to install, when it sends one
  const languageLines = [];

  const name = (key, parent) => {
    const chip = element('span', 'name', parent);
    chip.lang = phoneCode;
    chip.textContent = t(key, phoneCode);
    return chip;
  };

  function copyRow(parent) {
    const copy = element('button', 'copy', parent);
    copy.type = 'button';
    copy.innerHTML = draw('<rect x="17" y="17" width="25" height="26" rx="4"/><path d="M11 31H9a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3h19a3 3 0 0 1 3 3v3"/>');
    const label = text('homeCopy', copy, 'span');
    // Only when the phone refuses to copy: the address, to select by hand.
    const address = element('p', 'address selectable', parent);
    address.hidden = true;
    copy.addEventListener('click', async () => {
      const link = gameLink(location.href, getLanguage());
      try {
        await navigator.clipboard.writeText(link);
        label.dataset.text = 'homeCopied';
        address.hidden = true;
      } catch {
        address.textContent = link;
        address.hidden = false;
      }
      label.textContent = t(label.dataset.text);
    });
  }

  function card(data, index, list) {
    const item = element('li', '', list);
    if (data.copy) item.classList.add('first');
    const picture = element('div', 'picture', item);
    element('b', '', picture).textContent = index + 1;
    data.icons.forEach((icon, i) => picture.insertAdjacentHTML('beforeend', (i ? THEN : '') + ICONS[icon]));
    const body = element('div', 'body', item);
    text(data.text, body);
    if (data.copy) copyRow(body);
    if (data.names) {
      const row = element('div', 'names', body);
      data.names.forEach((key, i) => {
        if (i && data.either) text('homeOr', row, 'span', 'or');
        else if (i) row.insertAdjacentHTML('beforeend', THEN);
        name(key, row);
      });
    }
    if (data.more) {
      const more = element('div', 'more', body);
      text(data.more.text, more);
      name(data.more.name, more);
    }
    if (data.language) {
      const line = element('div', 'more language', body);
      text('homeLanguage', line);
      languageLines.push({ line, chip: element('span', 'name', line) });
    }
  }

  for (const [key, cards] of Object.entries(CARDS)) {
    const list = $(`guide-${key}`);
    cards.forEach((data, i) => card(data, i, list));
    // Clearly another browser: only the first card counts until the game is open in the right one.
    list.classList.toggle('wrong', key === system && wrongBrowser);
  }

  // The line "then choose your language" shows only when the game would start in another one.
  function refreshLanguage() {
    const fromPhone = chooseLanguage({ preferred: languages });
    for (const { line, chip } of languageLines) {
      line.hidden = fromPhone === getLanguage();
      chip.lang = getLanguage();
      chip.textContent = LANGUAGES.find((l) => l.code === getLanguage()).name;
    }
    // A link already shown keeps up with the language.
    for (const el of guide.querySelectorAll('.address:not([hidden])')) el.textContent = gameLink(location.href, getLanguage());
    for (const el of guide.querySelectorAll('[data-text="homeCopied"]')) el.dataset.text = 'homeCopy';
  }

  function show(next) {
    shown = next;
    for (const key of Object.keys(CARDS)) $(`guide-${key}`).hidden = key !== shown;
    for (const b of guide.querySelectorAll('[data-system]')) b.setAttribute('aria-pressed', String(b.dataset.system === shown));
    install.hidden = !prompt || shown !== 'android';
    guide.querySelector('.cards').scrollTop = 0;
  }

  const close = () => { guide.hidden = true; };

  button.hidden = !system || inApp;
  button.addEventListener('click', () => {
    onOpen();
    guide.hidden = false;
    refreshLanguage();
    show(shown);
  });
  $('guide-close').addEventListener('click', close);
  for (const b of guide.querySelectorAll('[data-system]')) b.addEventListener('click', () => show(b.dataset.system));
  install.addEventListener('click', () => {
    const offer = prompt;
    prompt = null;                    // Chrome allows one try for each offer
    install.hidden = true;
    offer?.prompt();
  });
  onLanguageChange(refreshLanguage);

  return {
    // The beforeinstallprompt event of Chrome, or null when the game is installed.
    offer(event) {
      prompt = event;
      install.hidden = !prompt || shown !== 'android';
    },
  };
}
