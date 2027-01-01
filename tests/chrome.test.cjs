'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { EXT, area } = require('./helpers.cjs');
const chromeDir = path.join(EXT, '../chrome'), dist = path.join(chromeDir, 'dist');
execFileSync(path.join(chromeDir, 'build.sh'));
const read = (name, dir = dist) => fs.readFileSync(path.join(dir, name), 'utf8');
const manifest = JSON.parse(read('manifest.json')), safari = JSON.parse(read('manifest.json', EXT));
const scripts = html => [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);

test('Chrome MV3 shares the Safari pages, actions, content worlds and dictionary', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.background, { service_worker: 'worker.js' });
  for (const key of ['version', 'action', 'commands', 'options_ui', 'icons']) assert.deepEqual(manifest[key], safari[key]);
  for (const p of ['storage', 'unlimitedStorage', 'activeTab', 'scripting', 'alarms', 'contextMenus', 'nativeMessaging', 'offscreen'])
    assert.ok(manifest.permissions.includes(p), p);
  assert.deepEqual(manifest.host_permissions, ['http://*/*', 'https://*/*']);
  assert.deepEqual(manifest.content_scripts, safari.content_scripts.map(c => ({
    ...c, world: c.world || 'ISOLATED', js: c.js.includes('youtube/titel.js') ? ['lib/core.js', 'youtube/titel.js'] : c.js
  })));
  for (const c of manifest.content_scripts) {
    if (c.world === 'ISOLATED') assert.equal(c.js[0], 'lib/core.js');
    for (const f of c.js.concat(c.css || [])) assert.equal(read(f), read(f, EXT));
  }
  for (const page of ['home', 'popup', 'kino', 'oku']) {
    const name = 'pages/' + page + '.html';
    assert.equal(read(name), read(name, EXT));
    const files = scripts(read(name));
    assert.equal(files[0], '../lib/core.js');
    for (const f of files) assert.equal(read('pages/' + f), read('pages/' + f, EXT));
  }
  for (const f of fs.readdirSync(path.join(EXT, 'dict'), { recursive: true })) {
    const src = fs.statSync(path.join(EXT, 'dict', f));
    if (src.isFile() && !path.basename(f).startsWith('.')) {
      const out = fs.statSync(path.join(dist, 'dict', f));
      assert.deepEqual([out.dev, out.ino], [src.dev, src.ino], f);
    }
  }
  for (const dir of [EXT, dist]) assert.deepEqual(JSON.parse(read('wortgarten.json', dir)), {});
});

const id = 'test', root = 'chrome-extension://' + id + '/';
const page = { id, url: root + 'pages/home.html' }, content = { id, url: 'https://example.test/', tab: { id: 2 } };
const copy = x => JSON.parse(JSON.stringify(x));
const message = (fn, m, sender) => new Promise(resolve => fn(m, sender, r => resolve(copy(r))));
function worker({ native, Translator, direct = false } = {}) {
  const imports = [], docs = [], calls = [];
  let dispatch, receive;
  const runtime = {
    id, getURL: f => root + f, onMessage: { addListener(fn) { dispatch = fn; } },
    async sendNativeMessage(name, m) {
      calls.push([name, copy(m)]);
      if (!native) throw Error('No host');
      return native(m);
    },
    async getContexts() { return docs; },
    sendMessage: m => message(receive, m, { id })
  };
  const offscreen = { async createDocument(opts) {
    docs.push(opts);
    const frame = vm.createContext({ document: {}, Translator, chrome: { runtime: {
      id, onMessage: { addListener(fn) { receive = fn; } }
    } } });
    const src = read('offscreen.html').match(/<iframe src="([^"]+)"/)[1];
    for (const f of scripts(read(src))) vm.runInContext(read(f), frame, { filename: f });
  } };
  const chrome = { runtime, offscreen, storage: { local: area(), onChanged: { addListener() {} } } };
  const ctx = vm.createContext({
    chrome, console, navigator: { onLine: true }, URL, URLSearchParams, TextDecoder, TextEncoder, crypto,
    AbortController, structuredClone, clearTimeout, setTimeout, addEventListener() {}, Response,
    async fetch(url) { assert.ok(url.startsWith(root)); return new Response(read(url.slice(root.length))); },
    importScripts(...files) { for (const f of files) { imports.push(f); vm.runInContext(read(f), ctx, { filename: f }); } }
  });
  if (direct) ctx.Translator = Translator;
  vm.runInContext(read(manifest.background.service_worker), ctx);
  assert.equal(ctx.browser, chrome);
  assert.equal(ctx.Zeile.isChrome, true);
  return { imports, docs, calls, ask: (m, sender = page) => message(dispatch, m, sender) };
}

const line = { h: 'h1', t: 'Guten Abend.' }, batch = { op: 'translate', lines: [line], vid: 'v1' };
test('Chrome-only worker boots the shared background and retains sender restrictions', async () => {
  const { imports, ask, calls } = worker();
  assert.deepEqual(imports.filter(x => x !== 'translate.js'), scripts(read('background.html', EXT)));
  assert.equal(await ask({ op: 'ping' }, content), true);
  assert.equal((await ask({ op: 'boot' }, content)).todaySec, 0);
  assert.equal((await ask({ op: 'hear', pcm: 'abc' }, content)).kind, 'failed');
  assert.equal((await ask(batch, { ...page, id: 'another' })).kind, 'failed');
  assert.equal(calls.length, 0);
});

test('Native host wins, splits oversized replies in order, forwards speech and text repair', async () => {
  const { ask, calls, docs } = worker({ native(m) {
    if (m.op === 'hear') return { ok: true, words: ['Haus'] };
    if (m.op === 'mend') return { ok: true, texts: ['Guten Abend.'] };
    return m.texts.length > 1 ? { ok: false, error: 'size' } : { ok: true, texts: m.texts };
  } });
  assert.deepEqual((await ask({ ...batch, lines: [line, { h: 'h2', t: 'Hallo' }] })).tr, { h1: line.t, h2: 'Hallo' });
  assert.equal(calls.length, 3);
  assert.deepEqual(await ask({ op: 'hear', pcm: 'abc' }), { words: ['Haus'] });
  assert.deepEqual((await ask({ op: 'mend', vid: 'v2', parts: [line] })).text, { h1: line.t });
  assert.ok(calls.every(([name]) => name === 'local.replik'));
  assert.equal(docs.length, 0);
});

test('Absent host: one offscreen document, four pairs, shared cache and session cleanup', async () => {
  let destroyed = 0;
  const { docs, ask } = worker({ Translator: {
    async availability() { return 'available'; },
    async create({ sourceLanguage, targetLanguage }) {
      return { translate: async t => sourceLanguage + '>' + targetLanguage + ':' + t, destroy() { destroyed++; } };
    }
  } });
  const [status, first] = await Promise.all([ask({ op: 'native' }), ask(batch, content)]);
  assert.equal(status.provider, 'chrome');
  assert.deepEqual(status.translate, { tr: 'installed', de_en: 'installed', de_fr: 'installed', en: 'installed' });
  assert.deepEqual(first, { tr: { h1: 'de>tr:' + line.t }, native: true });
  assert.deepEqual(await ask(batch), first);
  for (const [from, to] of [['de', 'en'], ['de', 'fr'], ['en', 'de']])
    assert.equal((await ask({ ...batch, from, to })).tr.h1, from + '>' + to + ':' + line.t);
  assert.equal(destroyed, 4);
  assert.equal(docs.length, 1);
  assert.equal(docs[0].url, root + 'offscreen.html');
});

test('Missing API or language pack never downloads in background; unavailable speech degrades', async () => {
  const missing = worker();
  assert.equal((await missing.ask(batch)).why, 'unsupported');
  assert.deepEqual(await missing.ask({ op: 'hear', pcm: 'abc' }), { words: null, why: 'app' });
  let requested = false;
  const pending = worker({ direct: true, Translator: {
    availability: async () => 'downloadable', create() { requested = true; }
  } });
  assert.equal((await pending.ask(batch)).why, 'supported');
  assert.deepEqual(await pending.ask({ op: 'canTranslate', from: 'en' }), { ok: false, state: 'supported' });
  assert.equal(requested, false);
  assert.equal(pending.docs.length, 0);
});
