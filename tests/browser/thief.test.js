import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { finger, SHOTS, openReady } from './helpers.js';

const until = (page, check, arg = null) => page.waitForFunction(check, arg, { timeout: 45000 });

// On foot in a wide street, looking along it, the car far away.
async function onFoot(person, query) {
  return openReady({ query: `?test=1&lang=en&quality=standard&drones=0&police=0${query}` }, async (page) => {
    await page.evaluate((who) => localStorage.setItem('palmera-city.person', JSON.stringify(who)), person);
    await page.reload();
    await page.tap('#play');
    await page.waitForSelector('body[data-screen="playing"]', { timeout: 45000 });
    await page.evaluate(finger, ['pointerdown', 1, '#exit']);
    await page.evaluate(finger, ['pointerup', 1, '#exit']);
    await until(page, () => !window.__game.state.players[0].driving && window.__game.view.gun.ready && window.__game.view.thief.ready);
    await page.evaluate(() => {
      const { state } = window.__game;
      Object.assign(state.players[0], { x: 20, z: 3, view: Math.PI / 2, heading: Math.PI / 2, rest: 99 });
      Object.assign(state.cars[0], { x: 90, z: -5.4 });
    });
    await until(page, () => !document.getElementById('action').classList.contains('ready'));
  });
}

// What is on the screen now.
const screen = (page) => page.evaluate(() => {
  const seen = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const { state, view } = window.__game;
  return {
    pedals: [...document.querySelectorAll('.pedal')].filter(seen).map((b) => b.id).sort(),
    fist: document.getElementById('fire').classList.contains('fist'),
    hearts: seen(document.getElementById('hearts')) ? document.querySelectorAll('#hearts .full').length : null,
    icon: [...document.querySelectorAll('.thief-icon')].filter(seen).map((i) => (i.classList.contains('edge') ? 'edge' : 'over')),
    gun: view.gun.group.visible,
    swap: seen(document.getElementById('swap')),
    coins: state.coins,
  };
});

// Purple pixels of a map: the mark of a thief.
const tapFire = async (page) => {
  await page.evaluate(finger, ['pointerdown', 2, '#fire']);
  await page.evaluate(finger, ['pointerup', 2, '#fire']);
};

// The fight is over and he is still near: no weapon, no button, and tapping where it was does nothing. When he is
// away everything is back, the weapon is the same and no shot comes late.
async function keptAway(page, weapon) {
  await until(page, () => window.__game.state.players[0].peace && !window.__game.view.gun.group.visible);
  await page.waitForTimeout(600);
  const quiet = await screen(page);
  assert.deepEqual([quiet.pedals, quiet.fist, quiet.gun, quiet.swap], [['jump'], false, false, false]);
  for (let i = 0; i < 8; i++) { await tapFire(page); await page.waitForTimeout(80); }
  await until(page, () => !window.__game.state.players[0].peace && window.__game.view.gun.group.visible);
  await page.waitForTimeout(500);
  const back = await screen(page);
  assert.deepEqual([back.pedals, back.gun, back.swap], [['fire', 'jump'], true, true]);
  assert.deepEqual(await page.evaluate(() => [window.__game.state.players[0].weapon, window.__game.state.combat.fired]), [weapon, 0]);
}

const mark = (page, id) => page.evaluate((map) => {
  const canvas = document.getElementById(map);
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  let found = 0;
  for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - 138) < 12 && Math.abs(data[i + 1] - 63) < 12 && Math.abs(data[i + 2] - 192) < 12) found++;
  return found;
}, id);

describe('a fist fight', { concurrency: 2 }, () => {
  for (const person of ['man', 'boy']) {
    test(`the ${person} wins: the fist and the hearts only next to him, three buttons at most, then all is as before`, async () => {
      const { page, errors, close } = await onFoot(person, '&traffic=0&people=0&thieves=0');
      try {
        const calm = await screen(page);
        assert.deepEqual([calm.fist, calm.hearts, calm.icon, calm.pedals], [false, null, [], ['fire', 'jump']]);
        await page.evaluate(async () => {
          const src = document.querySelector('script[src$="main.js"]').getAttribute('src');
          const { createThief } = await import(new URL(src.replace('main.js', 'sim/thief.js'), document.baseURI).href);
          window.__game.state.coins = 100;
          window.__game.state.fight.thieves.push(createThief(29, 0, 3, -Math.PI / 2));
        });
        await until(page, () => document.querySelector('.thief-icon.on'));
        const coming = await screen(page);
        assert.deepEqual([coming.fist, coming.hearts, coming.icon], [false, null, ['over']]);

        await until(page, () => window.__game.state.players[0].fist);
        await until(page, () => document.getElementById('fire').classList.contains('fist') && !window.__game.view.gun.group.visible);
        const near = await screen(page);
        assert.ok(near.pedals.length <= 3 && near.hearts >= 4, `${near.pedals} ${near.hearts}`);
        assert.equal(await page.evaluate(() => document.getElementById('swap').classList.contains('on')), false);
        await page.screenshot({ path: `${SHOTS}test-thief-${person}.png` });

        let most = 0;
        const weapon = await page.evaluate(() => window.__game.state.players[0].weapon);
        for (let i = 0; i < 60; i++) {
          await tapFire(page);
          await page.waitForTimeout(150);
          most = Math.max(most, (await screen(page)).pedals.length);
          if (await page.evaluate(() => window.__game.state.fight.won > 0)) break;
        }
        assert.equal(await page.evaluate(() => window.__game.state.fight.won), 1);
        assert.ok(most <= 3);
        assert.equal((await screen(page)).coins, 120);
        await keptAway(page, weapon);

        await until(page, () => !window.__game.state.fight.thieves.some((t) => t.on));
        await until(page, () => !document.querySelector('.thief-icon.on') && !document.getElementById('hearts').classList.contains('on'));
        const after = await screen(page);
        assert.deepEqual([after.fist, after.hearts, after.icon, after.pedals, after.gun], [false, null, [], ['fire', 'jump'], true]);
        assert.deepEqual(errors, []);
      } finally { await close(); }
    });
  }

  test('a lost fight: no weapon until the winner is away, and the same one then', async () => {
    const { page, errors, close } = await onFoot('man', '&traffic=0&people=0&thieves=0');
    try {
      await page.evaluate(async () => {
        const src = document.querySelector('script[src$="main.js"]').getAttribute('src');
        const { createThief } = await import(new URL(src.replace('main.js', 'sim/thief.js'), document.baseURI).href);
        const { state } = window.__game;
        state.coins = 100;
        state.players[0].weapon = 'zapper';
        state.fight.thieves.push(createThief(21, 0, 3, -Math.PI / 2));
        state.fight.hearts = 1;
      });
      await until(page, () => window.__game.state.fight.lost > 0);
      await keptAway(page, 'zapper');
      assert.equal((await screen(page)).coins, 90);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test('he comes by himself from out of view: the icon at the edge of the screen and the mark on both maps', async () => {
    const { page, errors, close } = await onFoot('man', '&thieves=1');
    try {
      assert.equal(await mark(page, 'minimap'), 0);
      await page.evaluate(() => Object.assign(window.__game.state, { time: 130 }));
      await page.evaluate(() => { window.__game.state.fight.wait = 0.05; });
      await until(page, () => window.__game.state.fight.thieves.some((t) => t.on));
      await until(page, () => document.querySelector('.thief-icon.on.edge'));
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}test-thief-icon.png` });
      // The big map shows the whole city, and him while he is still far.
      await page.tap('#pause');
      await page.waitForTimeout(400);
      assert.ok(await mark(page, 'map') > 5);
      await page.screenshot({ path: `${SHOTS}test-thief-map.png` });
      await page.tap('text=Continue');
      // The corner map shows only what is near the player: he has to walk up first.
      await page.evaluate(() => {
        const { state } = window.__game;
        const [player] = state.players;
        const t = state.fight.thieves.find((x) => x.on);
        player.view = player.heading = Math.atan2(t.x - player.x, t.z - player.z);
      });
      await until(page, () => {
        const { state } = window.__game;
        const t = state.fight.thieves.find((x) => x.on);
        return Math.hypot(t.x - state.players[0].x, t.z - state.players[0].z) < 16;
      });
      await page.waitForTimeout(400);
      assert.ok(await mark(page, 'minimap') > 5);
      await page.screenshot({ path: `${SHOTS}test-thief-corner-map.png` });
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
});
