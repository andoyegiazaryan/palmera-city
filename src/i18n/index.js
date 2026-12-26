import en from './en.js';
import hy from './hy.js';
import ru from './ru.js';

export const LANGUAGES = [
  { code: 'hy', name: 'Հայերեն' },
  { code: 'ru', name: 'Русский' },
  { code: 'en', name: 'English' },
];

const texts = { en, hy, ru };
let current = 'en';
let onMissing = () => {};
const listeners = new Set();

const isSupported = (code) => LANGUAGES.some((l) => l.code === code);

// Order: link, saved, phone languages, English.
export function chooseLanguage({ fromLink, saved, preferred = [] }) {
  if (isSupported(fromLink)) return fromLink;
  if (isSupported(saved)) return saved;
  for (const tag of preferred) {
    const code = String(tag).toLowerCase().split('-')[0];
    if (isSupported(code)) return code;
  }
  return 'en';
}

export const getLanguage = () => current;

export function setLanguage(code) {
  if (!isSupported(code)) return;
  current = code;
  listeners.forEach((fn) => fn(code));
}

export const onLanguageChange = (fn) => listeners.add(fn);
export const setMissingHandler = (fn) => { onMissing = fn; };

export function t(key, lang = current) {
  const value = texts[lang]?.[key];
  if (value) return value;
  onMissing(`Missing text: ${lang}.${key}`);
  return en[key] ?? key;
}
