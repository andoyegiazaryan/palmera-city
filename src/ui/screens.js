import { LANGUAGES, getLanguage, onLanguageChange, setLanguage, t } from '../i18n/index.js';

const $ = (id) => document.getElementById(id);

function applyTexts() {
  document.documentElement.lang = getLanguage();
  for (const el of document.querySelectorAll('[data-text]')) el.textContent = t(el.dataset.text);
  for (const el of document.querySelectorAll('[data-label]')) {
    el.setAttribute('aria-label', t(el.dataset.label));
  }
  for (const el of document.querySelectorAll('[data-lang]')) {
    el.setAttribute('aria-pressed', String(el.dataset.lang === getLanguage()));
  }
}

export function createScreens({ onPlay, onPause, onContinue, onLanguage }) {
  for (const box of document.querySelectorAll('.languages')) {
    for (const { code, name } of LANGUAGES) {
      const button = document.createElement('button');
      button.type = 'button';
      button.lang = code;
      button.dataset.lang = code;
      button.textContent = name;
      button.addEventListener('click', () => { setLanguage(code); onLanguage(code); });
      box.append(button);
    }
  }
  onLanguageChange(applyTexts);
  applyTexts();

  $('play').addEventListener('click', onPlay);
  $('pause').addEventListener('click', onPause);
  $('continue').addEventListener('click', onContinue);
  $('credits-open').addEventListener('click', () => { $('credits').hidden = !$('credits').hidden; });
  $('credits').addEventListener('click', () => { $('credits').hidden = true; });

  return {
    // name: start, playing or paused
    show(name) { document.body.dataset.screen = name; $('credits').hidden = true; },
    progress(value) { $('play').style.setProperty('--progress', value.toFixed(3)); },
    waiting(on) { $('play').classList.toggle('waiting', on); },
    failed(on) { $('load-error').hidden = !on; },
  };
}
