'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const { Z } = require('./helpers.cjs');

const auto = (rows, start = 1000, step = 300) => {
  let t = start;
  return {
    events: [{ tStartMs: 0, dDurationMs: 99999 }, ...rows.map(r => {
      const w = r.split(' ');
      const e = { tStartMs: t, dDurationMs: w.length * step + 1500, segs: w.map((x, i) => ({ utf8: (i ? ' ' : '') + x, tOffsetMs: i * step })) };
      t += w.length * step;
      return e;
    })]
  };
};
const human = rows => ({ events: rows.map(([s, d, t]) => ({ tStartMs: s, dDurationMs: d, segs: [{ utf8: t }] })) });

test('mid-sentence ASR sound tags ([musik], [japst], [räuspern]) do not shatter sentences', () => {
  // Real ARTEde / tagesschau / Terra X pattern: sound tag right inside an ongoing German sentence
  const j = {
    events: [
      { tStartMs: 1000, dDurationMs: 1200, segs: [{ utf8: '[musik]', tOffsetMs: 0 }] },
      { tStartMs: 2500, dDurationMs: 1200, segs: [{ utf8: '[musik]', tOffsetMs: 0 }] },
      {
        tStartMs: 68000, dDurationMs: 4000, segs: [
          { utf8: 'Das', tOffsetMs: 0 }, { utf8: ' Verhältnis', tOffsetMs: 300 },
          { utf8: ' [musik]', tOffsetMs: 650 },
          { utf8: ' zwischen', tOffsetMs: 900 }, { utf8: ' Männern', tOffsetMs: 1200 },
          { utf8: ' und', tOffsetMs: 1500 }, { utf8: ' Frauen', tOffsetMs: 1800 },
          { utf8: ' ist', tOffsetMs: 2100 }, { utf8: ' auf', tOffsetMs: 2400 },
          { utf8: ' einem', tOffsetMs: 2700 }, { utf8: ' Tiefpunkt.', tOffsetMs: 3000 }
        ]
      },
      {
        tStartMs: 74000, dDurationMs: 2800, segs: [
          { utf8: 'Bei', tOffsetMs: 0 }, { utf8: ' dem', tOffsetMs: 250 },
          { utf8: ' [räuspern]', tOffsetMs: 550 },
          { utf8: ' Gebäude', tOffsetMs: 850 }, { utf8: ' handelt', tOffsetMs: 1200 },
          { utf8: ' es', tOffsetMs: 1500 }, { utf8: ' sich', tOffsetMs: 1800 },
          { utf8: ' um', tOffsetMs: 2050 }, { utf8: ' ein', tOffsetMs: 2250 },
          { utf8: ' Museum.', tOffsetMs: 2500 }
        ]
      }
    ]
  };
  const u = Z.units(j, true);
  // Consecutive [musik] collapsed into one sound cue
  assert.equal(u[0].x, 1);
  assert.equal(u[0].t, '[musik]');
  // Mid-sentence [musik] and [räuspern] absorbed so both sentences remain intact
  assert.deepEqual(u.filter(x => !x.x).map(x => x.t), [
    'Das Verhältnis zwischen Männern und Frauen ist auf einem Tiefpunkt.',
    'Bei dem Gebäude handelt es sich um ein Museum.'
  ]);
  // Word timings preserved cleanly on every spoken word
  assert.equal(u[1].w.length, 10);
  assert.equal(u[2].w.length, 9);
});

test('sound-tag regex never marks mixed dialogue like "(Musik) Hallo! (Applaus)" as non-speech', () => {
  const u = Z.units(human([
    [1000, 1500, '[Musik]'],
    [2600, 1500, '♫ Ruhige Musik ♫'],
    [4500, 2500, '(Musik) Hallo zusammen! (Applaus)']
  ]), false);
  assert.equal(u[0].x, 1);
  assert.equal(u[1].x, 1);
  assert.equal(u[2].x, undefined);
  assert.equal(u[2].t, '(Musik) Hallo zusammen! (Applaus)');
});

test('unpunctuated ASR speech avoids 1-word orphans and dangling article line breaks', () => {
  // Real German vlog pattern: 500ms breath pauses + long unpunctuated stretches
  const words = 'ich hatte die letzten tage über das wochenende ein magen-darm-infekt und mein essen war sehr eingeschränkt aber jetzt geht es mir wieder deutlich besser weil ich viel tee getrunken habe'.split(' ');
  const segs = [];
  let ms = 0;
  for (let i = 0; i < words.length; i++) {
    segs.push({ utf8: (i ? ' ' : '') + words[i], tOffsetMs: ms });
    // insert realistic 520ms breath pauses right after short words / articles
    ms += (words[i] === 'das' || words[i] === 'ein' || words[i] === 'habe') ? 820 : 280;
  }
  const u = Z.units({ events: [{ tStartMs: 1000, dDurationMs: ms + 1000, segs }] }, true);
  assert.ok(u.length >= 2);
  assert.ok(u.every(x => x.t.length <= 115), 'no giant multi-line blocks');
  assert.ok(u.every(x => x.t.split(' ').length >= 3), 'zero 1-2 word orphans: ' + JSON.stringify(u.map(x => x.t)));
  for (const x of u.slice(0, -1)) {
    const last = x.t.split(' ').pop().toLowerCase();
    assert.ok(!/^(?:der|die|das|ein|eine|mein|dein|und|oder|aber|weil)$/.test(last), `dangling word at end: "${x.t}"`);
  }
  assert.equal(u.map(x => x.t).join(' '), words.join(' '), 'zero words dropped');
});

test('human YouTube captions strip raw HTML entities, tags, ASS overrides and soft hyphens', () => {
  const j = human([
    [1000, 2500, '<i>{\\an8}Er sagte &quot;Sch&ouml;n&quot; &amp; ging&nbsp;weiter\\Nmit M&uuml;he.</i>'],
    [4000, 2000, 'Die Ver\u00adant\u00adwor\u00adtung &ndash; ganz klar&hellip;']
  ]);
  const u = Z.units(j, false);
  assert.deepEqual(u.map(x => x.t), [
    'Er sagte "Schön" & ging weiter mit Mühe.',
    'Die Verantwortung – ganz klar…'
  ]);
});

test('Kurzgesagt-style human cues avoid tiny leading stubs and rebalance mid-phrase splits onto nearby commas', () => {
  // Real Kurzgesagt cues: "Nicht nur," orphan and "Die Gattung Mola ist ein falsch" | "gebauter Fisch, ..."
  const j = human([
    [520, 5000, 'Der Mondfisch, oder Mola, ist\u00a0\ndas dümmste Lebewesen. Nicht nur,\u00a0\u00a0'],
    [5520, 5080, 'was seine Intelligenz betrifft – schau ihn\u00a0\ndir an – er ist ein Wesen der Extreme und\u00a0\u00a0'],
    [10600, 6720, 'lächerlich schlecht darin, ein Tier zu sein.'],
    [44874, 4200, 'Alles in Ordnung, Evolution?\nDie Gattung Mola ist ein falsch\u00a0\u00a0'],
    [49074, 5440, 'gebauter Fisch, ein riesiger Kopf, an dem\u00a0\ndie Evolution das Interesse verloren hat.\u00a0\u00a0']
  ]);
  const u = Z.units(j, false);
  assert.ok(!u.some(x => x.t === 'Nicht nur,'), 'tiny leading stub merges cleanly');
  assert.ok(u.some(x => x.t === 'Die Gattung Mola ist ein falsch gebauter Fisch,'), 'rebalanced onto comma cleanly: ' + JSON.stringify(u.map(x => x.t)));
  assert.ok(u.some(x => x.t === 'ein riesiger Kopf, an dem die Evolution das Interesse verloren hat.'));
  assert.ok(u.every(x => x.t.length <= 110));
});

test('single mega human cue (>110 chars) is split cleanly into readable lines', () => {
  const mega = 'Während die anderen Gäste noch lange über die politische Lage in Europa diskutierten, ging er still hinaus in den kühlen Abendregen und dachte an den Sommer.';
  const u = Z.units(human([[1000, 6000, mega]]), false);
  assert.equal(u.length, 2);
  assert.ok(u[0].t.endsWith(','));
  assert.ok(u.every(x => x.t.length <= 110));
  assert.equal(u.map(x => x.t).join(' '), mega);
});

test('Z.align splits two-speaker Turkish cues cleanly, skips [Musik] units, and rescues slight timing jitter', () => {
  // Real Nicos Weg pattern: two German speaker lines vs combined Turkish two-speaker cue
  const de = Z.units(human([
    [1000, 1500, '[Musik]'],
    [26440, 1360, '– Guten Tag, Frau Kamp.'],
    [27840, 1960, '– Guten Tag! Wie geht es Ihnen?'],
    [699680, 840, '– Super, danke!'],
    [700560, 2200, '– Wo hast du deine Traumfrau kennengelernt?'],
    [800000, 1400, '– Schönen Tag noch.']
  ]), false);
  const tr = human([
    [1100, 1300, 'Müzik değil konuşma'], // should NOT land on [Musik]
    [26440, 2280, '– İyi günler Frau Kamp.\n– İyi günler.'],
    [28760, 1040, 'Nasılsınız?'],
    [699680, 3080, '– Süper, sağ ol.\n– Hayalindeki kadın ile nerede tanıştın?'],
    [801600, 1200, '– İyi günler dilerim.'] // 200ms after DE end (timing jitter)
  ]);
  const aligned = Z.align(de, tr);
  assert.equal(aligned[0], '', '[Musik] unit never steals Turkish dialogue');
  assert.equal(aligned[1], '– İyi günler Frau Kamp.');
  assert.equal(aligned[2], '– İyi günler. Nasılsınız?');
  assert.equal(aligned[3], '– Süper, sağ ol.');
  assert.equal(aligned[4], '– Hayalindeki kadın ile nerede tanıştın?');
  assert.equal(aligned[5], '– İyi günler dilerim.');
});

test('real ARD/ZDF SDH captions: speaker labels do not merge across speakers and ALL-CAPS cues keep German casing untouched in captions.js', () => {
  const u = Z.units(human([
    [1000, 1800, 'Und jetzt gehen wir'],
    [2900, 2000, 'MODERATION: Willkommen zurück im Studio.'],
    [5200, 2000, 'ICH HABE KEINE ZEIT MEHR!'],
    [7400, 3600, '-Hast du das gesehen?\n-Ja, direkt vor dem Haus!']
  ]), false);
  assert.deepEqual(u.map(x => x.t), [
    'Und jetzt gehen wir',
    'MODERATION: Willkommen zurück im Studio.',
    'ICH HABE KEINE ZEIT MEHR!',
    '– Hast du das gesehen?',
    '– Ja, direkt vor dem Haus!'
  ]);
});

test('mirror.js relays the help on ?, and on Esc only while it is open', () => {
  const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
  const messages = [];
  let app = null;
  const node = () => ({ classList: { add() {}, toggle() {} }, style: {}, attachShadow: node, append() {}, remove() {} });
  const doc = Object.assign(new EventTarget(), { querySelector: () => null, querySelectorAll: () => [], title: 'Film' });
  const win = new EventTarget();
  const handlers = new Set();
  const ctx = vm.createContext({
    Zeile: {
      DEFAULTS: { panel: true, keys: true }, web: true, h: node, useStyle() {}, pageTheme: () => 'dark', watch: () => Object.assign(() => {}, { dispose() {} }),
      ops: {}, collectMeta: () => ({ title: 'Film' }),
      send: async (op, a) => { if (op === 'relay') messages.push(a); if (op === 'boot') return { settings: { keys: true } }; },
      makePanel: a => { app = a; return { mount() {}, unmount() {}, draw() {}, refresh() {}, current() {}, turkish() {} }; },
      makeMeter: () => ({ host: {}, mount() {}, unmount() {}, update() {} })
    },
    document: doc, window: win, location: { href: 'https://player.example' },
    AbortController, CustomEvent, Event, performance, setInterval, clearInterval,
    browser: { runtime: { onMessage: { addListener: f => handlers.add(f), removeListener: f => handlers.delete(f) } } }
  });
  vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../extension/youtube/mirror.js'), 'utf8'), ctx);
  const say = msg => { for (const f of handlers) f({ zeileRelay: true, from: 7, msg }); };
  try {
    say({ kind: 'full', id: 'v1', status: 'ok', revision: 1, sequence: 1, units: [{ i: 0, s: 0, e: 2000, t: 'Hallo.' }], tr: ['Merhaba.'] });
    app.toggleKeys();
    assert.equal(messages.at(-1).msg.kind, 'keys');
    say({ kind: 'keysState', id: 'v1', open: true });
    const esc = Object.assign(new Event('keydown', { cancelable: true }), { code: 'Escape', composedPath: () => [doc] });
    win.dispatchEvent(esc);
    assert.equal(messages.at(-1).msg.kind, 'keys');
    assert.equal(messages.at(-1).msg.open, false);
    say({ kind: 'keysState', id: 'v1', open: false });
    const sent = messages.length;
    win.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { code: 'Escape', composedPath: () => [doc] }));
    assert.equal(messages.length, sent);
    // ? while typing inside an INPUT is ignored
    const qInput = Object.assign(new Event('keydown', { cancelable: true }), { key: '?', shiftKey: true, code: 'Slash', composedPath: () => [{ nodeType: 1, tagName: 'INPUT', isContentEditable: false }] });
    const countBefore = messages.length;
    win.dispatchEvent(qInput);
    assert.equal(messages.length, countBefore);
    // ? outside inputs toggles shortcuts HUD via relay
    const qPage = Object.assign(new Event('keydown', { cancelable: true }), { key: '?', shiftKey: true, code: 'Slash', composedPath: () => [{ nodeType: 1, tagName: 'BODY', isContentEditable: false }] });
    win.dispatchEvent(qPage);
    assert.equal(messages.at(-1).msg.kind, 'keys');
  } finally {
    doc.dispatchEvent(new CustomEvent('zeile:neu'));
  }
});
