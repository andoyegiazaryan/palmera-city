// Every browser of the tests and the tools is opened here, and it is silent. The game in it gets a sound context
// that runs all of the game's sound code but is never connected to the computer's output.
// tests/unit/silent.test.js fails when a test or a tool opens a browser in another way.
import { webkit } from 'playwright';

// Runs in every page and frame before their own scripts. The context is one that renders into memory and is never
// told to render: its nodes and settings are the real ones, with the real errors for a wrong value. Only its state
// and its clock are made up, so that they move as those of a playing context do.
function silence() {
  window.AudioContext = window.webkitAudioContext = class SilentAudioContext extends OfflineAudioContext {
    #since = null;
    constructor() { super(2, 1, 44100); }
    get state() { return this.#since === null ? 'suspended' : 'running'; }
    get currentTime() { return this.#since === null ? 0 : (performance.now() - this.#since) / 1000; }
    resume() { this.#since ??= performance.now(); return Promise.resolve(); }
  };
}

async function quiet(context, realSound) {
  if (!realSound) await context.addInitScript(silence);
  return context;
}

// realSound: the pages play through the computer's output. Only for a test that is about that.
export async function launch({ realSound = false } = {}) {
  const browser = await webkit.launch();
  const newContext = async (options) => quiet(await browser.newContext(options), realSound);
  return { newContext, newPage: async (options) => (await newContext(options)).newPage(), close: () => browser.close() };
}

// A browser that keeps its files between visits, in the folder given. It is one context.
export async function launchProfile(folder, options) {
  return quiet(await webkit.launchPersistentContext(folder, options), false);
}
