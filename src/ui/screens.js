import { PEOPLE } from '../data/people.js';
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

export function createScreens({ onPlay, onPause, onContinue, onLanguage, onQuality, onSound, onPerson, onUpdate }) {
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
  for (const box of document.querySelectorAll('.people')) {
    for (const { id, label, picture } of PEOPLE) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.person = id;
      button.dataset.label = label;
      button.style.backgroundImage = `url(${picture})`;
      button.addEventListener('click', () => onPerson(id));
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

  const updates = [...document.querySelectorAll('.update')];
  updates.forEach((button) => button.addEventListener('click', onUpdate));
  const choices = [...document.querySelectorAll('[data-quality]')];
  choices.forEach((button) => button.addEventListener('click', () => onQuality(button.dataset.quality)));
  const showSound = (on) => $('sound').setAttribute('aria-pressed', String(on));
  $('sound').addEventListener('click', () => {
    const on = $('sound').getAttribute('aria-pressed') !== 'true';
    showSound(on);
    onSound(on);
  });

  return {
    sound: showSound,
    quality(setting) { choices.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.quality === setting))); },
    person(id) { for (const b of document.querySelectorAll('[data-person]')) b.setAttribute('aria-pressed', String(b.dataset.person === id)); },
    update(on) { updates.forEach((button) => { button.hidden = !on; }); },
    // name: start, playing, paused or phone
    show(name) { document.body.dataset.screen = name; $('credits').hidden = true; },
    progress(value) { $('play').style.setProperty('--progress', value.toFixed(3)); },
    waiting(on) { $('play').classList.toggle('waiting', on); },
    failed(on) { $('load-error').hidden = !on; },
  };
}
