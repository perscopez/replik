/* Stand-ins for Safari: background.js, and youtube/app.js in the frame of a player (there it draws nothing below the video). */
const fs = require('fs'), path = require('path'), vm = require('vm');
const { area, EXT } = require('./helpers.cjs');
const run = (ctx, files) => { for (const f of files) vm.runInContext(fs.readFileSync(path.join(EXT, f), 'utf8'), ctx, { filename: f }); };
const event = () => { const all = new Set(); return { all, addListener: f => all.add(f), removeListener: f => all.delete(f) }; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const plain = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
const common = () => ({ console, URL, URLSearchParams, TextDecoder, TextEncoder, AbortController, Blob, DecompressionStream, Response, Headers, setTimeout, clearTimeout, setInterval, clearInterval, performance, crypto, structuredClone, queueMicrotask });

/** web(href, options) -> Response | object (JSON) | null (404); throws = no connection. native(msg) -> answer of the app */
function background({ web = () => null, native = () => { throw new Error('no app'); }, data, online = true, speed = 1, scripting } = {}) {
  const asked = [], told = [], sent = [], onMessage = event();
  const ctx = vm.createContext({
    // its long time limits must not keep a finished test alive
    ...common(), setTimeout: (f, ms, ...a) => { const t = setTimeout(f, ms / speed, ...a); return ms / speed > 3000 ? t.unref() : t; }, addEventListener() {}, navigator: { onLine: online },
    async fetch(href, o) {
      href = String(href);
      if (href.startsWith('ext:')) { const f = path.join(EXT, href.slice(4)); return fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response('', { status: 404 }); }
      asked.push(href);
      const r = await web(href, o);
      return r instanceof Response || r && r.headers ? r : r == null ? new Response('', { status: 404 }) : new Response(JSON.stringify(r));
    },
    browser: {
      runtime: { getURL: p => 'ext:' + p, onMessage, sendNativeMessage: async (_, m) => { told.push(plain(m)); return plain(await native(m)); } },
      scripting, storage: { local: area(data), onChanged: event() }, tabs: { sendMessage: async (id, m) => { sent.push(plain(m)); } }
    }
  });
  run(ctx, ['core', 'captions', 'media', 'dict', 'bund', 'satz', 'grammar', 'sinn', 'heil', 'store', 'export', 'wortgarten'].map(f => `lib/${f}.js`).concat('background.js'));
  const ask = (op, args, sender = { url: 'ext:pages/home.html' }) => new Promise((ok, no) => {
    for (const f of onMessage.all) f({ op, ...plain(args) }, sender, r => r && r.error ? no(Object.assign(new Error(r.error), { kind: r.kind })) : ok(plain(r)));
  });
  return { ask, asked, told, sent, Z: ctx.Zeile };
}

/** youtube/app.js inside a player's frame. ops: answers of the background by name; video: {duration, tracks: [{lang, src, text}]} */
async function frame({ ops = {}, web = () => null, href = 'https://player.example/e/abc', tab = 'https://www.example.org/film', title = '', video = {}, settings = {}, meta = null, store = {}, speed = 1, over = {}, kino } = {}) {
  const calls = [], relayed = [], onMessage = event(), node = () => ({ addEventListener() {}, toggleAttribute() {}, style: { setProperty() {} }, classList: { toggle() {}, add() {}, contains: () => false } });
  const v = Object.assign(new EventTarget(), {
    duration: 3000, currentTime: 0, paused: false, muted: false, volume: 1, playbackRate: 1, isConnected: true, played: { length: 1 }, controls: true, currentSrc: 'https://player.example/v.m3u8', className: '',
    getBoundingClientRect: () => ({ width: 1280, height: 720, left: 0, top: 0 }), closest: () => null, parentElement: null, textTracks: [], querySelector: () => null, querySelectorAll: () => [], ...video
  });
  const doc = Object.assign(new EventTarget(), {
    title, hidden: false, fullscreenElement: null, body: null, documentElement: node(), querySelector: () => null, getElementById: () => null,
    querySelectorAll: s => s === 'video' ? [v] : [], createElement: node
  });
  const ctx = vm.createContext({
    // a test that fails must not keep the process alive
    ...common(), setTimeout: (f, ms, ...a) => setTimeout(f, ms / speed, ...a).unref(), setInterval: (...a) => setInterval(...a).unref(), document: doc, EventTarget, Event, CustomEvent: globalThis.CustomEvent, MutationObserver: class { observe() {} disconnect() {} }, ResizeObserver: class { observe() {} disconnect() {} }, IntersectionObserver: class { observe() {} disconnect() {} }, PerformanceObserver: class { observe() {} disconnect() {} },
    location: Object.assign(new URL(href), { reload() {} }), localStorage: { getItem: k => store[k] ?? null, setItem: (k, x) => { store[k] = String(x); }, removeItem: k => { delete store[k]; } },
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, getComputedStyle: () => ({ position: 'static' }), fetch: async (u, o) => { const r = await web(String(u), o); return r || new Response('', { status: 404 }); },
    browser: {
      runtime: {
        onMessage, getURL: p => 'ext:' + p,
        async sendMessage({ op, ...a }) {
          if (op === 'ping') return true;
          if (op === 'boot') return { settings, known: {}, saved: {}, garden: {}, todaySec: 0, tabUrl: tab, tabTitle: title, frameId: 7, frameUrls: [] };
          if (op === 'relay') { relayed.push(plain(a.msg)); return true; }
          calls.push(plain({ op, ...a }));
          const f = ops[op];
          if (!f) return op === 'analyse' ? { lines: a.lines.map(() => []), heads: {} } : null;
          try { return plain(await f(plain(a))); } catch (e) { return { error: e.message, kind: e.kind }; }
        }
      },
      storage: { onChanged: event() }
    }, ...over
  });
  const w = new EventTarget(); for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent']) ctx[k] = w[k].bind(w);
  ctx.window = ctx.top = ctx;
  run(ctx, ['lib/core.js', 'lib/captions.js', 'lib/tongue.js', 'lib/sinn.js', 'lib/media.js']);
  ctx.Zeile.web = true;
  if (kino) {
    ctx.Zeile.kino = kino;
    ctx.Zeile.film = require('../extension/pages/kino.js').film;
  }
  run(ctx, ['youtube/app.js']);
  const say = msg => { for (const f of onMessage.all) f({ zeileRelay: true, msg }); };
  if (meta) say({ kind: 'meta', meta });
  const last = kind => relayed.filter(m => m.kind === kind).at(-1);
  const until = async (f, ms = 6000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(15)) { const x = f(); if (x) return x; } throw new Error('waited in vain: ' + f); };
  return { calls, relayed, say, last, until, video: v, doc, store, Z: ctx.Zeile, state: () => ctx.Zeile.ops.state(), full: s => until(() => { const m = last('full'); return m && m.status === s && m; }), end: () => doc.dispatchEvent(new Event('zeile:neu')) };
}
/** lines "seconds text" -> VTT */
const vtt = (lines, len = 2) => 'WEBVTT\n\n' + lines.map(([s, t]) => `${stamp(s)} --> ${stamp(s + len)}\n${t}\n`).join('\n');
const stamp = s => new Date(Math.round(s * 1000)).toISOString().slice(11, 23);
module.exports = { background, frame, vtt, sleep, plain };
