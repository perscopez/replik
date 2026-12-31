const { test } = require('node:test');
const assert = require('node:assert/strict');
const { getEventListeners } = require('node:events');
const { frame } = require('./world.cjs');

test('a discarded player does not keep playback listeners', async t => {
  const f = await frame();
  t.after(f.end);
  await f.until(() => getEventListeners(f.video, 'play').length);
  for (const type of ['play', 'playing', 'timeupdate', 'pause'])
    assert.ok(getEventListeners(f.video, type).length);
  f.end();
  for (const type of ['play', 'playing', 'timeupdate', 'pause'])
    assert.equal(getEventListeners(f.video, type).length, 0);
});

function surface(file, hostname) {
  const { readFileSync } = require('node:fs'), path = require('node:path');
  const { EXT } = require('./helpers.cjs');
  const timers = new Set(), add = fn => (timers.add(fn), fn), drop = fn => timers.delete(fn);
  const document = Object.assign(new EventTarget(), {
    documentElement: {}, hidden: false, querySelectorAll: () => [], querySelector: () => null,
    getElementById: () => null
  });
  const ctx = {
    document, URLSearchParams, location: { hostname, pathname: '/' }, AbortController, CustomEvent, Event,
    setInterval: add, clearInterval: drop, setTimeout: add, clearTimeout: drop,
    MutationObserver: class {
      constructor(fn) { ctx.mutate = fn; }
      observe() { ctx.observing = true; }
      disconnect() { ctx.observing = false; }
    },
    Zeile: { stale(fn) { ctx.dispose = fn; return () => {}; }, send() { ctx.attached = true; return Promise.resolve(true); } }
  };
  ctx.window = ctx.top = ctx;
  require('node:vm').runInNewContext(readFileSync(path.join(EXT, 'youtube', file), 'utf8'), ctx);
  const hide = hidden => { document.hidden = hidden; document.dispatchEvent(new Event('visibilitychange')); };
  const fire = () => { const fn = timers.values().next().value; assert.ok(fn); timers.delete(fn); fn(); };
  return { timers, document, ctx, hide, fire };
}

test('hidden bridge drops its heartbeat and resumes exactly once', () => {
  const { timers, document, hide } = surface('bridge.js', 'www.youtube.com');
  assert.equal(timers.size, 1);
  hide(true);
  assert.equal(timers.size, 0);
  hide(false); hide(false);
  assert.equal(timers.size, 1);
  document.dispatchEvent(new Event('zeile:cut'));
  hide(false);
  assert.equal(timers.size, 0);
});

test('ordinary pages run no probe timers; late players still attach after visibility changes', async () => {
  const { timers, document, ctx, hide } = surface('probe.js', 'example.org');
  assert.equal(timers.size, 0);
  ctx.mutate([{ target: {}, addedNodes: [{ nodeType: 1, matches: () => false, querySelector: () => null }] }]);
  assert.equal(timers.size, 0);
  ctx.mutate([{ type: 'attributes', target: { matches: () => true } }]);
  assert.equal(timers.size, 1);
  hide(true);
  assert.equal(ctx.observing, false);
  assert.equal(timers.size, 0);
  document.querySelector = () => ({});
  hide(false);
  await Promise.resolve();
  assert.equal(ctx.attached, true);
  assert.equal(ctx.observing, false);
  assert.equal(timers.size, 0);
});

test('a stationary player retries false and rejected attach responses without new DOM events', async () => {
  const { timers, document, ctx, hide, fire } = surface('probe.js', 'example.org');
  document.querySelector = () => ({});
  let attempts = 0;
  ctx.Zeile.send = async () => {
    attempts++;
    if (attempts === 2) throw new Error('transient failure');
    return attempts === 3;
  };
  hide(false);
  await Promise.resolve();
  assert.equal(attempts, 1);
  ctx.mutate([{ type: 'attributes', target: { matches: () => true } }]);
  assert.equal(timers.size, 1);
  fire(); await Promise.resolve();
  assert.equal(attempts, 2);
  assert.equal(timers.size, 1);
  fire(); await Promise.resolve();
  assert.equal(attempts, 3);
  assert.equal(timers.size, 0);
  assert.equal(ctx.observing, false);
});

test('attach retries are bounded and are cleared when hidden or disposed', async () => {
  const { timers, document, ctx, hide, fire } = surface('probe.js', 'example.org');
  document.querySelector = () => ({});
  let attempts = 0, reject;
  ctx.Zeile.send = () => {
    attempts++;
    return attempts === 2 ? new Promise((_, no) => { reject = no; }) : Promise.resolve(false);
  };
  hide(false); await Promise.resolve();
  assert.equal(timers.size, 1);
  hide(true);
  assert.equal(timers.size, 0);
  hide(false); hide(true);
  reject(new Error('late failure')); await Promise.resolve();
  assert.equal(timers.size, 0);
  hide(false); await Promise.resolve();
  for (let i = 0; i < 3; i++) { fire(); await Promise.resolve(); }
  assert.equal(attempts, 6);
  assert.equal(timers.size, 0);

  const other = surface('probe.js', 'example.org');
  other.document.querySelector = () => ({});
  other.ctx.Zeile.send = async () => false;
  other.hide(false); await Promise.resolve();
  assert.equal(other.timers.size, 1);
  other.ctx.dispose();
  assert.equal(other.timers.size, 0);
});

test('ready YouTube metadata reaches the extension without requesting captions', () => {
  const { ctx, document } = surface('bridge.js', 'www.youtube.com');
  ctx.location.pathname = '/watch'; ctx.location.search = '?v=abc';
  const calls = [], player = {
    getPlayerResponse: () => ({ videoDetails: { videoId: 'abc' } }),
    classList: { contains: () => false },
    loadModule: () => calls.push('load'), setOption: () => calls.push('set')
  };
  document.getElementById = () => player;
  document.tagName = 'VIDEO';
  document.addEventListener('zeile:evt', e => calls.push(JSON.parse(e.detail).id));
  document.dispatchEvent(new Event('loadedmetadata'));
  document.dispatchEvent(new Event('loadedmetadata'));
  assert.deepEqual(calls, ['abc']);
  document.dispatchEvent(new Event('zeile:cut'));
});

test('German you only listen to counts in a hidden tab; a paused video there keeps no clock', async t => {
  let now = 0; const beats = new Map();
  const over = {
    performance: { now: () => now }, clearInterval: k => { clearInterval(k); beats.delete(k); },
    setInterval: (fn, ms) => { const k = setInterval(fn, Math.min(ms, 40)).unref(); beats.set(k, { fn, ms }); return k; }
  };
  const cues = ['Wo warst du denn?', 'Ich war die ganze Zeit hier.', 'Komm, wir gehen nach Hause.'].map((text, i) => ({ startTime: i * 4, endTime: i * 4 + 3, text }));
  const f = await frame({ over, video: { textTracks: [{ kind: 'subtitles', language: 'de', label: '', mode: 'showing', cues }] }, ops: { extSubs: () => ({ tracks: [] }), translate: () => ({ tr: {}, native: null }), listened: a => a.sec } });
  t.after(f.end);
  await f.full('ok');
  const pace = () => [...beats.values()].map(b => b.ms).filter(ms => ms !== 900), sum = () => f.calls.filter(c => c.op === 'listened').reduce((n, c) => n + c.sec, 0);
  const tell = (what, type) => { Object.assign(f[what], what === 'doc' ? { hidden: type === 'hide' } : { paused: type === 'pause' }); f[what].dispatchEvent(new Event(what === 'doc' ? 'visibilitychange' : type)); };
  const play = sec => { now += sec * 1000; f.video.currentTime += sec; };
  assert.deepEqual(pace(), [1000]);
  tell('doc', 'hide');
  assert.deepEqual(pace(), [5000]);
  play(30);
  await f.until(() => sum() >= 30);
  tell('video', 'pause');
  assert.deepEqual(pace(), []);
  now += 600_000;                       // ten minutes of silence are no German
  tell('video', 'playing');
  assert.deepEqual(pace(), [5000]);
  tell('doc', 'show');
  assert.deepEqual(pace(), [1000]);
  play(25);
  await f.until(() => sum() >= 55);
  assert.equal(sum(), 55);
});
