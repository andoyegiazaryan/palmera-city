// Fetches the game's files and notices when nothing arrives any more, so the loading never hangs for ever.
// A request that stalls or that the server refuses is tried once more. What has arrived is not fetched again.
// No three.js here: the loaders read from the local address that resolve() gives.
const TICK = 1000;

const problem = (message, more) => Object.assign(new Error(message), more);

// stall, refused, most: seconds, see config.load. The rest is only replaced in tests.
export function createDownloads({
  stall, refused, most,
  fetch = (url, options) => globalThis.fetch(url, options),
  now = () => performance.now(),
  every = (run, ms) => setInterval(run, ms),
  stop = (timer) => clearInterval(timer),
  sleep = (ms) => new Promise((done) => { setTimeout(done, ms); }),
}) {
  const files = new Map();          // address -> promise of the whole file
  const local = new Map();          // address -> its blob: address
  const running = new Set();        // the requests that wait for data
  let heard = 0;                    // when data last arrived, on any of them
  let ticked = 0;
  let watch = null;
  let quiet = 0;                    // the server refused: nobody asks before this
  let waves = 0;                    // how often it refused without one good file in between
  let said = -Infinity;             // when it last started to say no

  function tick() {
    const at = now();
    // The phone slept or was busy for a while: what arrived meanwhile has not been read yet.
    if (at - ticked > 2 * TICK) heard = at;
    ticked = at;
    if (at - heard < stall * 1000) return;
    heard = at;
    for (const request of running) request.abort();
  }

  function begin(request) {
    if (!running.size) { heard = ticked = now(); watch = every(tick, TICK); }
    running.add(request);
  }

  function end(request) {
    if (!running.delete(request) || running.size) return;
    stop(watch);
    watch = null;
  }

  // One request.
  async function ask(url) {
    const request = new AbortController();
    begin(request);
    const sent = now();
    try {
      const response = await fetch(url, { signal: request.signal });
      heard = now();
      if (response.status === 429 || response.status >= 500) {
        response.body?.cancel().catch(() => {});
        throw problem(`${response.status} ${url}`, { again: true, refused: true, sent, after: Number(response.headers.get('retry-after')) || 0 });
      }
      if (!response.ok) throw problem(`${response.status} ${url}`);
      const type = response.headers.get('content-type') ?? '';
      const reader = response.body?.getReader();
      // Without a reader there is no way to see that data is coming, so nothing is stopped.
      if (!reader) { end(request); return await response.blob(); }
      const parts = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return new Blob(parts, { type });
        heard = now();
        parts.push(value);
      }
    } catch (error) {
      if (request.signal.aborted) throw problem(`nothing arrived from ${url}`, { again: true });
      throw error;
    } finally {
      end(request);
    }
  }

  // Requests that were on the way together count as one no. Each next one makes the wait longer.
  function wait({ sent, after }) {
    if (sent <= said) return;
    said = now();
    waves++;
    quiet = now() + Math.min(most, Math.max(after, refused * 2 ** (waves - 1))) * 1000;
  }

  async function twice(url) {
    for (let tries = 1; ; tries++) {
      const rest = quiet - now();
      if (rest > 0) await sleep(rest);
      try {
        const file = await ask(url);
        waves = 0;
        return file;
      } catch (error) {
        if (error.refused) wait(error);
        if (!error.again || tries > 1) throw error;
      }
    }
  }

  return {
    get(url) {
      let file = files.get(url);
      if (!file) {
        file = twice(url).then((blob) => { local.set(url, URL.createObjectURL(blob)); });
        file.catch(() => files.delete(url));
        files.set(url, file);
      }
      return file;
    },
    resolve: (url) => local.get(url) ?? url,
    // It has been used: give the memory back.
    release(url) {
      if (local.has(url)) URL.revokeObjectURL(local.get(url));
      local.delete(url);
      files.delete(url);
    },
  };
}
