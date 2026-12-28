import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createDownloads } from '../../src/download.js';

// A server and a clock made of nothing. Time passes only in pass().
// plan: for each address, what the server does each time it is asked. The last one repeats.
function world(plan, { early = 0, ...times } = { stall: 20, refused: 10, most: 60 }) {
  let at = 0;
  const asked = [];
  const timers = [];
  const sleepers = [];
  const settle = () => new Promise((done) => { setImmediate(done); });

  // 'good', 'silent' (no answer), 'half' (starts and stops), { status, after }, or { drip: seconds, parts }.
  function fetch(url, { signal }) {
    const list = plan[url];
    const what = list.length > 1 ? list.shift() : list[0];
    asked.push({ url, at: at / 1000 });
    const aborted = () => new Promise((_, no) => { signal.addEventListener('abort', () => no(new Error('aborted')), { once: true }); });
    const answer = (status, headers, chunks) => {
      let i = 0;
      return Promise.resolve({
        status, ok: status < 400, headers: new Headers(headers),
        body: {
          cancel: () => Promise.resolve(),
          getReader: () => ({ read: () => (i < chunks.length ? Promise.race([chunks[i++](), aborted()]) : Promise.resolve({ done: true })) }),
        },
      });
    };
    const chunk = (after) => () => (after ? new Promise((done) => { sleepers.push({ at: at + after * 1000, done: () => done({ value: new Uint8Array([1, 2]) }) }); })
      : Promise.resolve({ value: new Uint8Array([1, 2]) }));
    if (what === 'good') return answer(200, {}, [chunk(0)]);
    if (what === 'silent') return aborted();
    if (what === 'half') return answer(200, {}, [chunk(0), () => new Promise(() => {})]);
    if (what === 'broken') return Promise.reject(new TypeError('Load failed'));
    if (what.status) return answer(what.status, what.after ? { 'retry-after': String(what.after) } : {}, []);
    return answer(200, {}, Array.from({ length: what.parts }, () => chunk(what.drip)));
  }

  const downloads = createDownloads({
    ...times, fetch,
    now: () => at,
    every: (run, ms) => { const t = { run, ms, next: at + ms }; timers.push(t); return t; },
    stop: (t) => { timers.splice(timers.indexOf(t), 1); },
    sleep: (ms) => new Promise((done) => { sleepers.push({ at: at + ms - early, done }); }),
  });

  async function pass(seconds, step = 0.25) {
    await settle();                                      // what was asked just now is answered first
    for (const end = at + seconds * 1000; at < end;) {
      at += step * 1000;
      await settle();
      for (const s of sleepers.filter((x) => x.at <= at)) { sleepers.splice(sleepers.indexOf(s), 1); s.done(); }
      await settle();
      for (const t of [...timers]) if (t.next <= at) { t.next += t.ms; t.run(); }
      await settle();
    }
  }
  // The clock jumps: the phone slept.
  const sleep = (seconds) => { at += seconds * 1000; for (const t of timers) t.next = at; };

  // What became of a download: undefined while it goes on.
  const watch = (url) => {
    const seen = {};
    downloads.get(url).then(() => { seen.done = at / 1000; }, (error) => { seen.failed = error.message; seen.at = at / 1000; });
    return seen;
  };
  return { downloads, pass, sleep, watch, asked, timers, times: (url) => asked.filter((a) => a.url === url).map((a) => a.at) };
}

describe('downloads', () => {
  test('a good file comes once, is read from here, and is not fetched again', async () => {
    const w = world({ a: ['good'] });
    const first = w.watch('a');
    const second = w.watch('a');
    await w.pass(1);
    assert.ok('done' in first && 'done' in second);
    assert.match(w.downloads.resolve('a'), /^blob:/);
    assert.equal(w.downloads.resolve('b'), 'b');
    w.watch('a');
    await w.pass(1);
    assert.equal(w.asked.length, 1);
    assert.equal(w.timers.length, 0);                    // no watching when nothing is on the way
    w.downloads.release('a');
    assert.equal(w.downloads.resolve('a'), 'a');
  });

  for (const first of ['silent', 'half']) {
    test(`a file that ${first === 'silent' ? 'never starts' : 'stops half way'} is asked for again after 20 seconds`, async () => {
      const w = world({ a: [first, 'good'] });
      const seen = w.watch('a');
      await w.pass(19);
      assert.equal(w.asked.length, 1);
      await w.pass(4);
      assert.equal(w.asked.length, 2);
      assert.ok(w.asked[1].at >= 20 && w.asked[1].at <= 22, `${w.asked[1].at}`);
      assert.ok('done' in seen);
    });

    test(`a file that ${first === 'silent' ? 'never starts' : 'stops half way'} twice fails after about 40 seconds, and can be tried again`, async () => {
      const w = world({ a: [first, first, 'good'] });
      const seen = w.watch('a');
      await w.pass(45);
      assert.match(seen.failed, /nothing arrived from a/);
      assert.ok(seen.at >= 40 && seen.at <= 43, `${seen.at}`);
      const again = w.watch('a');                        // a tap on play
      await w.pass(1);
      assert.ok('done' in again);
    });
  }

  test('a slow file that keeps coming is never stopped', async () => {
    const w = world({ a: [{ drip: 15, parts: 20 }] });   // five minutes
    const seen = w.watch('a');
    await w.pass(305, 1);
    assert.ok('done' in seen);
    assert.equal(w.asked.length, 1);
  });

  test('while anything arrives nothing is stopped: a file that waits its turn is left alone', async () => {
    const w = world({ big: [{ drip: 10, parts: 6 }], waits: ['silent', 'good'] });
    w.watch('big');
    const seen = w.watch('waits');
    await w.pass(75, 0.5);
    assert.equal(w.asked.length, 2);                     // still waiting, after nearly four times 20 seconds
    await w.pass(10, 0.5);
    assert.deepEqual(w.times('waits'), [0, 80]);         // 20 s after the last data
    assert.ok('done' in seen);
  });

  test('a phone that slept does not count the sleep as silence', async () => {
    const w = world({ a: [{ drip: 5, parts: 4 }] });
    const seen = w.watch('a');
    await w.pass(6);
    w.sleep(600);
    await w.pass(30, 0.5);
    assert.ok('done' in seen);
    assert.equal(w.asked.length, 1);
  });

  test('a server that says no is left alone for a while, and longer each time', async () => {
    const w = world({ a: [{ status: 429 }, { status: 429 }, { status: 503 }, { status: 429 }, 'good'] });
    const first = w.watch('a');
    await w.pass(12);
    assert.match(first.failed, /429/);
    assert.deepEqual(w.times('a'), [0, 10]);
    const second = w.watch('a');                         // a tap on play: it still waits
    await w.pass(1);
    assert.equal(w.asked.length, 2);
    await w.pass(70);
    assert.match(second.failed, /429|503/);
    assert.deepEqual(w.times('a'), [0, 10, 30, 70]);     // waits of 10, 20 and 40 s
    const third = w.watch('a');
    await w.pass(62);
    assert.ok('done' in third);
    assert.equal(w.times('a')[4], 130);                  // never more than 60 s
  });

  test('a timer that fires a moment early still counts the next no', async () => {
    const w = world({ a: [{ status: 429 }] }, { stall: 20, refused: 10, most: 60, early: 250 });
    w.watch('a');
    await w.pass(15);
    w.watch('a');
    await w.pass(30);
    const [first, second, third] = w.times('a');
    assert.ok(second - first >= 9.5 && third - second >= 19.5, `${w.times('a')}`);
  });

  test('many refused at once are one wave, and the server can ask for a longer wait', async () => {
    const plan = {};
    for (let i = 0; i < 40; i++) plan[`f${i}`] = [{ status: 429, after: 25 }, 'good'];
    const w = world(plan);
    const all = Object.keys(plan).map((url) => w.watch(url));
    await w.pass(27);
    assert.equal(w.asked.length, 80);
    assert.ok(w.asked.slice(40).every((a) => a.at === 25), 'all again after 25 s, none before');
    assert.ok(all.every((s) => 'done' in s));
  });

  test('a file that is not there, or no network, fails at once', async () => {
    const w = world({ a: [{ status: 404 }], b: ['broken'] });
    const a = w.watch('a');
    const b = w.watch('b');
    await w.pass(1);
    assert.match(a.failed, /404/);
    assert.match(b.failed, /Load failed/);
    assert.equal(w.asked.length, 2);
  });
});
