// What the secrets show: the three stars in the pause menu, a short text when one is found, and at the garage
// the sign that the golden car cannot be painted. See sim/secrets.js.
import { config } from '../config.js';

export function createSecretsUi() {
  const $ = (id) => document.getElementById(id);
  const stars = [...$('secrets').children];
  const text = $('secret-found');
  const sign = $('no-paint');
  let known = '';
  let found = 0;
  let told = -1;                  // until when the text is shown
  let gold = 0;
  let refused = -1;
  let texting = false;
  let signing = false;

  return function update(state) {
    const now = state.secrets.join();
    if (now !== known) {
      known = now;
      stars.forEach((star, i) => star.classList.toggle('found', state.secrets[i]));
    }
    if (state.found > found) { found = state.found; told = state.time + config.secrets.show; }
    if (state.garage.gold > gold) { gold = state.garage.gold; refused = state.time + config.secrets.refuse; }
    const show = state.time < refused && state.garage.there;
    if (show !== signing) { signing = show; sign.classList.toggle('on', show); }
    // They are at the same place: the text makes room for the sign.
    const tell = state.time < told && !show;
    if (tell !== texting) { texting = tell; text.classList.toggle('on', tell); }
  };
}
