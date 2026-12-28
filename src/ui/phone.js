// The phone: a small button at the top, and its keypad. It stops the game. A right code closes it, with one soft
// flash; a wrong one shakes. Beside the button are the icons of the codes that are on. With super jump the button
// of getting out shows a jumping car while the car drives.
import { codeLength, dial } from '../sim/cheats.js';

const $ = (id) => document.getElementById(id);

// sound: its tap(name) plays one sound. open and close: stop the game and go on with it.
export function createPhone({ state, sound, open, close }) {
  const slots = $('digits');
  const wrong = $('wrong');
  const flash = $('flash');
  const exit = $('exit');
  const badges = { jump: $('code-jump'), giant: $('code-giant') };
  const length = codeLength();
  const shown = { jump: false, giant: false, hop: false };
  let code = '';
  let timer = null;

  for (let i = 0; i < length; i++) slots.append(document.createElement('i'));
  const show = () => [...slots.children].forEach((slot, i) => { slot.textContent = code[i] ?? ''; });
  const calm = () => {
    clearTimeout(timer);
    timer = null;
    slots.classList.remove('shake');
    wrong.classList.remove('on');
  };
  // After a wrong code the digits stay a moment, to be seen.
  const clear = () => { calm(); code = ''; show(); };

  const keys = $('keys');
  for (const key of '123456789') add(key);
  keys.append($('erase'));
  add('0');
  keys.append($('call'));

  function add(digit) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = digit;
    button.dataset.digit = digit;
    button.addEventListener('click', () => {
      if (timer !== null) clear();
      if (code.length === length) return;
      code += digit;
      show();
      sound.tap('key');
    });
    keys.append(button);
  }

  $('phone').addEventListener('click', () => { clear(); open(); });
  $('hang-up').addEventListener('click', () => { clear(); close(); });
  $('erase').addEventListener('click', () => {
    if (timer !== null) clear();
    code = code.slice(0, -1);
    show();
    sound.tap('key');
  });
  $('call').addEventListener('click', () => {
    if (!code || timer !== null) return;
    if (!dial(state, code)) {
      sound.tap('nope');
      slots.classList.add('shake');
      wrong.classList.add('on');
      timer = setTimeout(clear, 1200);
      return;
    }
    clear();
    sound.tap('magic');
    // a and b are the same: the other name starts it again.
    flash.className = flash.className === 'a' ? 'b' : 'a';
    close();
  });
  // Seen again after a pause it would flash a second time.
  flash.addEventListener('animationend', () => flash.removeAttribute('class'));

  return function update() {
    const { cheats } = state;
    for (const name of ['jump', 'giant']) {
      if (cheats[name] !== shown[name]) { shown[name] = cheats[name]; badges[name].classList.toggle('on', shown[name]); }
    }
    if (cheats.hop !== shown.hop) { shown.hop = cheats.hop; exit.classList.toggle('hop', shown.hop); }
  };
}
