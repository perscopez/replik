'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const { frame } = require('./world.cjs');

function mirror() {
  let app;
  const messages = [], touched = [];
  const node = () => ({ classList: { add() {} }, style: {}, attachShadow: node, append() {}, remove() {} });
  const doc = Object.assign(new EventTarget(), { querySelector: () => null, querySelectorAll: () => [], title: 'Film' });
  const win = new EventTarget();
  const handlers = new Set();
  const ctx = vm.createContext({
    Zeile: {
      DEFAULTS: { panel: true, keys: true }, web: true, h: node, useStyle() {}, pageTheme: () => 'dark', watch: () => Object.assign(() => {}, { dispose: () => touched.push('garden') }),
      ops: {}, collectMeta: () => ({ title: 'Film' }),
      send: async (op, a) => { if (op === 'relay') messages.push(a); if (op === 'boot') return { settings: { keys: true } }; },
      makePanel: a => { app = a; return { mount() {}, unmount() {}, draw() {}, refresh() {}, current() {}, turkish: ids => touched.push([...ids]) }; },
      makeMeter: () => ({ host: {}, mount() {}, unmount() {}, update() {} })
    },
    document: doc, window: win, location: { href: 'https://player.example.org' },
    AbortController, CustomEvent, performance, setInterval, clearInterval,
    browser: { runtime: { onMessage: { addListener: f => handlers.add(f), removeListener: f => handlers.delete(f) } } }
  });
  vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../extension/youtube/mirror.js'), 'utf8'), ctx);
  return { messages, touched, win, state: () => ctx.Zeile.ops.state(), get app() { return app; }, say(msg, from = 7) { for (const f of handlers) f({ zeileRelay: true, from, msg }); },
    press(spec) {
      const { target, ...rest } = spec;
      const e = Object.assign(new Event('keydown', { cancelable: true }), {
        key: '', code: '', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false,
        composedPath: () => [target || { nodeType: 1, tagName: 'DIV', isContentEditable: false }],
        ...rest
      });
      win.dispatchEvent(e);
      return e;
    },
    end: () => doc.dispatchEvent(new CustomEvent('zeile:neu')) };
}

test('mirror recovers the initial snapshot, applies only fresh delta rows, and clears old translations on a source revision', () => {
  const m = mirror(), units = [{ i: 0 }, { i: 1 }, { i: 2 }];
  try {
    assert.equal(m.state().site, 'web');
    m.say({ kind: 'full', id: 'video', status: 'ok', revision: 1, sequence: 2, units, tr: ['ilk', '', ''] });
    m.say({ kind: 'tr', id: 'video', revision: 1, sequence: 5, changes: [[1, 'ikinci'], [999, 'ignored']], trWait: true, trKind: 'auto' });
    m.say({ kind: 'tr', id: 'video', revision: 1, sequence: 4, changes: [[1, 'eskimiş'], [2, 'üçüncü']], trWait: false });
    assert.deepEqual(m.app.V.tr, ['ilk', 'ikinci', 'üçüncü']);
    assert.equal(m.app.V.trKind, 'auto'); assert.equal(m.app.V.trWait, true);
    assert.deepEqual(m.touched, [[1], [2]]);
    m.say({ kind: 'tr', id: 'video', revision: 1, sequence: 6, changes: [[0, 'diğer oyuncu']] }, 8);
    m.say({ kind: 'full', id: 'video', status: 'ok', revision: 1, sequence: 3, units, tr: [] });
    assert.deepEqual(m.app.V.tr, ['ilk', 'ikinci', 'üçüncü']);
    assert.equal(m.messages.at(-1).msg.kind, 'hello');
    m.say({ kind: 'tr', id: 'video', revision: 2, sequence: 8, changes: [[0, 'erken']] });
    assert.equal(m.messages.at(-1).msg.kind, 'hello');
    m.say({ kind: 'full', id: 'video', status: 'ok', revision: 2, sequence: 9, units, tr: ['yeni'], plain: true });
    m.say({ kind: 'tr', id: 'video', revision: 1, sequence: 10, changes: [[1, 'eski']] });
    assert.deepEqual(m.app.V.tr, ['yeni']);
    assert.equal(m.app.V.plain, true);
    m.app.repair(!m.app.V.plain);
    assert.equal(m.messages.at(-1).msg.kind, 'repair'); assert.equal(m.messages.at(-1).msg.enabled, false);
  } finally { m.end(); }
});

test('player sends a small Turkish update, with a complete snapshot available to a late mirror', async () => {
  const t = { kind: 'subtitles', language: 'de', label: '', mode: 'showing', cues: [
    { startTime: 1, endTime: 3, text: 'Guten Morgen zusammen.' },
    { startTime: 4, endTime: 6, text: 'Wir fangen gleich an.' }
  ] };
  const f = await frame({ video: { textTracks: [t], playbackRate: 1, play() { return Promise.resolve(); }, pause() {} }, ops: {
    translate: a => ({ tr: a.peek ? {} : Object.fromEntries(a.lines.map(l => [l.h, 'Türkçe'])), native: !a.peek })
  } });
  try {
    const full = await f.full('ok');
    assert.equal(f.state().site, 'web');
    const delta = await f.until(() => f.relayed.find(m => m.kind === 'tr' && m.changes?.length));
    assert.equal(delta.revision, full.revision);
    assert.equal(delta.sequence > full.sequence, true);
    assert.equal('tr' in delta, false);
    assert.ok(delta.changes.some(([i, v]) => i === 0 && v === 'Türkçe'));
    f.say({ kind: 'hello' });
    assert.equal(f.last('full').tr[0], 'Türkçe');
  } finally { f.end(); }
});

test('a mirror that is replaced lets go of its word listener', () => {
  const m = mirror(); m.end();
  assert.deepEqual(m.touched, ['garden']);
});

test('mirror relays full YouTube keyboard shortcuts to the embedded player and ignores form inputs', () => {
  const m = mirror();
  try {
    m.say({ kind: 'full', id: 'video', status: 'ok', revision: 1, sequence: 1, units: [{ i: 0 }], tr: ['ilk'] });
    const before = m.messages.length;
    const cases = [
      [{ code: 'KeyA' }, { kind: 'move', d: -1 }],
      [{ code: 'KeyS' }, { kind: 'move', d: 0 }],
      [{ code: 'KeyD' }, { kind: 'move', d: 1 }],
      [{ code: 'KeyS', shiftKey: true }, { kind: 'slow' }],
      [{ code: 'KeyL' }, { kind: 'loop' }],
      [{ code: 'KeyB' }, { kind: 'quote' }],
      [{ code: 'KeyQ' }, { kind: 'autoPause' }],
      [{ code: 'KeyW' }, { kind: 'cycleDe' }],
      [{ code: 'KeyE' }, { kind: 'cycleTr' }],
      [{ code: 'KeyP' }, { kind: 'panel' }],
      [{ code: 'BracketLeft' }, { kind: 'nudge', d: -0.5 }],
      [{ code: 'BracketRight' }, { kind: 'nudge', d: 0.5 }],
      [{ code: 'BracketLeft', shiftKey: true }, { kind: 'nudge', d: -2 }],
      [{ code: 'BracketRight', shiftKey: true }, { kind: 'nudge', d: 2 }],
      [{ key: '?', code: 'Slash', shiftKey: true }, { kind: 'keys' }]
    ];
    for (const [spec, want] of cases) {
      const ev = m.press(spec);
      assert.equal(ev.defaultPrevented, true, `expected preventDefault for ${JSON.stringify(spec)}`);
      assert.deepEqual({ ...m.messages.at(-1).msg }, want);
    }
    const count = m.messages.length;
    assert.equal(count - before, cases.length);
    const ignored = m.press({ code: 'KeyP', target: { nodeType: 1, tagName: 'INPUT', isContentEditable: false } });
    assert.equal(ignored.defaultPrevented, false);
    assert.equal(m.messages.length, count);
  } finally { m.end(); }
});

test('embedded player handles relayed shortcuts (move, slow, loop, autoPause, cycleDe, cycleTr, quote)', async () => {
  const t = { kind: 'subtitles', language: 'de', label: '', mode: 'showing', cues: [
    { startTime: 1, endTime: 3, text: 'Guten Morgen zusammen.' },
    { startTime: 4, endTime: 6, text: 'Wir fangen gleich an.' }
  ] };
  const f = await frame({ video: { textTracks: [t], playbackRate: 1, play() { return Promise.resolve(); }, pause() {} }, ops: {
    translate: a => ({ tr: a.peek ? {} : Object.fromEntries(a.lines.map(l => [l.h, 'Türkçe'])), native: !a.peek })
  } });
  try {
    await f.full('ok');
    f.say({ kind: 'move', d: 1 });
    assert.ok(f.video.currentTime >= 0.9 && f.video.currentTime < 1.1, `expected first move(+1) to jump to cue 0, got ${f.video.currentTime}`);
    f.say({ kind: 'move', d: 1 });
    assert.ok(f.video.currentTime >= 3.5, `expected second move(+1) to jump to cue 1, got ${f.video.currentTime}`);
    f.say({ kind: 'slow' });
    assert.equal(f.video.playbackRate, 0.75);
    f.say({ kind: 'slow' });
    assert.equal(f.video.playbackRate, 1);
    f.say({ kind: 'autoPause' });
    assert.equal(f.calls.some(c => c.op === 'settings' && c.p && c.p.autoPause === true), true);
    f.say({ kind: 'cycleDe' });
    assert.equal(f.calls.some(c => c.op === 'settings' && c.p && c.p.de === 'new'), true);
    f.say({ kind: 'cycleTr' });
    assert.equal(f.calls.some(c => c.op === 'settings' && c.p && c.p.tr), true);
    f.say({ kind: 'loop' });
    f.say({ kind: 'quote' });
  } finally { f.end(); }
});
