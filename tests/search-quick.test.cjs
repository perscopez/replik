const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Z } = require('./helpers.cjs');

globalThis.Zeile = Z;
require('../extension/pages/home.js');

const sampleCmds = [
  { id: 'cmd-bugun', kind: 'nav', title: 'Bugün', sub: 'Günlük dinleme', keys: 'bugun ana sayfa' },
  { id: 'cmd-sahneler', kind: 'nav', title: 'Sahneler', sub: 'Replik defteri', keys: 'sahneler replik' },
  { id: 'cmd-kelimeler', kind: 'nav', title: 'Kelimeler', sub: 'Kayıtlı kelimeler', keys: 'kelimeler sozluk' },
  { id: 'cmd-kitaplik', kind: 'nav', title: 'Kitaplık', sub: 'Filmler ve metinler', keys: 'kitaplik film' },
  { id: 'cmd-kesfet', kind: 'nav', title: 'Keşfet', sub: 'Kanallar', keys: 'kesfet youtube' },
  { id: 'cmd-ayarlar', kind: 'nav', title: 'Ayarlar', sub: 'Tercihler', keys: 'ayarlar' },
  { id: 'cmd-theme', kind: 'act', title: 'Tema değiştir', sub: 'Açık → Koyu', keys: 'tema acik koyu' },
  { id: 'cmd-json', kind: 'act', title: 'JSON yedek indir', sub: 'Veri yedeği', keys: 'yedek json' }
];

const sampleWords = [
  { k: 'Übung|nf', w: 'Übung', cls: 'nf', tr: 'alıştırma', at: 100 },
  { k: 'Straße|nf', w: 'Straße', cls: 'nf', tr: 'sokak', pl: ['Straßen'], at: 200 },
  { k: 'Wohnung|nf', w: 'Wohnung', cls: 'nf', tr: 'daire', at: 300 },
  { k: 'Wohn|nm', w: 'Wohn', cls: 'nm', tr: 'ikamet', at: 250 },
  { k: 'Bewohner|nm', w: 'Bewohner', cls: 'nm', tr: 'sakin', at: 400 },
  { k: 'Öffnung|nf', w: 'Öffnung', cls: 'nf', tr: 'açılış', at: 500 },
  { k: 'Ärger|nm', w: 'Ärger', cls: 'nm', tr: 'öfke', at: 600 }
];

const sampleQuotes = [
  { id: 'q1', de: 'Wir suchen eine Wohnung in Berlin.', tr: 'Berlin’de daire arıyoruz.', at: 150 },
  { id: 'q2', de: 'Übung macht den Meister.', tr: 'Alıştırma ustalaştırır.', at: 250 }
];

test('empty query returns 6 views, last 5 saved words newest-first, and commands', () => {
  const res = Z.rankHits('', { words: sampleWords, quotes: sampleQuotes, cmds: sampleCmds });
  assert.equal(res.views.length, 6);
  assert.equal(res.words.length, 5);
  assert.deepEqual(res.words.map(w => w.w), ['Ärger', 'Öffnung', 'Bewohner', 'Wohnung', 'Wohn']);
  assert.equal(res.quotes.length, 0);
  assert.equal(res.dict.length, 0);
  assert.equal(res.acts.length, 2);
});

test('ranks exact hits before beginnings, and beginnings before middle matches', () => {
  const res = Z.rankHits('wohn', { words: sampleWords, cmds: sampleCmds });
  assert.deepEqual(res.words.map(w => w.w), ['Wohn', 'Wohnung', 'Bewohner']);
});

test('matches umlauts and ß typed as a/o/u/ss and ae/oe/ue', () => {
  assert.equal(Z.rankHits('ubung', { words: sampleWords }).words[0].w, 'Übung');
  assert.equal(Z.rankHits('uebung', { words: sampleWords }).words[0].w, 'Übung');
  assert.equal(Z.rankHits('Übung', { words: sampleWords }).words[0].w, 'Übung');
  assert.equal(Z.rankHits('strasse', { words: sampleWords }).words[0].w, 'Straße');
  assert.equal(Z.rankHits('straße', { words: sampleWords }).words[0].w, 'Straße');
  assert.equal(Z.rankHits('offnung', { words: sampleWords }).words[0].w, 'Öffnung');
  assert.equal(Z.rankHits('oeffnung', { words: sampleWords }).words[0].w, 'Öffnung');
  assert.equal(Z.rankHits('aerger', { words: sampleWords }).words[0].w, 'Ärger');
  assert.equal(Z.rankHits('arger', { words: sampleWords }).words[0].w, 'Ärger');
});

test('own words come before dictionary and duplicate dictionary entries are excluded', () => {
  const dict = [
    { id: 1, h: ['Wohnung', 'nf', 1, 't', 'daire'], s: 'saved' },
    { id: 2, h: ['wohnen', 'v', 1, 't', 'oturmak'], s: 'new' },
    { id: 3, h: ['Wohnzimmer', 'nn', 1, 't', 'oturma odası'], s: 'new' },
    { id: 4, h: ['Bewohnerin', 'nf', 1, 't', 'kadın sakin'], s: 'new' }
  ];
  const res = Z.rankHits('wohn', { words: sampleWords, quotes: sampleQuotes, dict, cmds: sampleCmds });
  assert.ok(res.words.some(w => w.w === 'Wohnung'));
  assert.ok(!res.dict.some(d => d.h[0] === 'Wohnung'));
  assert.deepEqual(res.dict.map(d => d.h[0]), ['wohnen', 'Wohnzimmer', 'Bewohnerin']);
  assert.equal(res.quotes.length, 1);
  assert.equal(res.quotes[0].id, 'q1');
});

test('two dictionary entries that read the same are one row, and a video title counts only when no sentence has the word', () => {
  const dict = [
    { id: 1, h: ['früh', 'a', 1, 't', 'erken'], s: 'known' },
    { id: 2, h: ['früh', 'd', 1, 't', 'erken'], s: 'known' },
    { id: 3, h: ['Joghurt', 'nm', 1, 't', 'yoğurt'], s: 'new' },
    { id: 4, h: ['Joghurt', 'nn', 1, 't', 'yoğurt'], s: 'new' }
  ];
  assert.deepEqual(Z.rankHits('fru', { dict }).dict.map(d => d.id).filter(x => x < 3), [1]);
  assert.deepEqual(Z.rankHits('joghurt', { dict }).dict.map(d => d.id).filter(x => x > 2), [3, 4]);
  const quotes = [
    { id: 'a', de: 'Danach schauen wir uns die Wohnung an.', title: 'Wohnungssuche in Berlin', at: 1 },
    { id: 'b', de: 'Guten Morgen!', title: 'Wohnungssuche in Berlin', at: 2 }
  ];
  assert.deepEqual(Z.rankHits('wohnung', { quotes }).quotes.map(x => x.id), ['a']);
  assert.deepEqual(Z.rankHits('suche', { quotes }).quotes.map(x => x.id), ['b', 'a']);
});

test('two letters count only where a word begins, and the order of the dictionary stays', () => {
  const words = [{ k: 'a', w: 'Haus', cls: 'nn', tr: 'ev' }, { k: 'b', w: 'Eltern', cls: 'n', tr: 'anne baba; ebeveyn' }];
  assert.deepEqual(Z.rankHits('ev', { words }).words.map(w => w.k), ['a']);
  assert.deepEqual(Z.rankHits('evey', { words }).words.map(w => w.k), ['b']);
  const dict = [['gehen', 'v'], ['gegangen werden', 'h']].map((h, id) => ({ id, h: [...h, 1, 't', 'x' + id] }));
  assert.deepEqual(Z.rankHits('gegangen', { dict }).dict.map(d => d.h[0]), ['gehen', 'gegangen werden']);
  assert.equal(Z.rankHits('gegangen', { dict }).more, false);
});

test('a long sentence is shown around the word that was searched', () => {
  assert.deepEqual(Z.snip('Danach schauen wir uns die Wohnung an.', 'wohnung'), ['…uns die ', 'Wohnung', ' an.']);
  assert.deepEqual(Z.snip('Die Straße ist lang.', 'strasse'), ['Die ', 'Straße', ' ist lang.']);
  assert.deepEqual(Z.snip('Wir üben jeden Tag.', 'ueben'), ['Wir ', 'üben', ' jeden Tag.']);
  assert.deepEqual(Z.snip('Kurz.', 'xyz'), ['Kurz.', '', '']);
  assert.deepEqual(Z.snip('Kurz.', ''), ['Kurz.', '', '']);
  const long = 'Donaudampfschifffahrtsgesellschaftskapitän';
  assert.equal(Z.snip(long, 'kapitan').join(''), long);
});

test('strips leading German article when matching words', () => {
  const res = Z.rankHits('die wohnung', { words: sampleWords });
  assert.equal(res.words[0].w, 'Wohnung');
});

test('pre-folded 600 words and 300 quotes rank well under 50ms', () => {
  const bigWords = Array.from({ length: 600 }, (_, i) => ({
    k: `Wort${i}|nn`, w: i === 420 ? 'Übungsbuch' : `Wort${i}`, cls: 'nn', tr: `anlam ${i}`, at: i
  }));
  const bigQuotes = Array.from({ length: 300 }, (_, i) => ({
    id: `q${i}`, de: i === 150 ? 'Das ist eine gute Übung.' : `Satz nummer ${i} im Film.`, tr: `cümle ${i}`, at: i
  }));
  const pw = Z.prepWords(bigWords), pq = Z.prepQuotes(bigQuotes);
  const t0 = performance.now();
  const res = Z.rankHits('uebung', { words: pw, quotes: pq, cmds: sampleCmds });
  const dt = performance.now() - t0;
  assert.equal(res.words[0].w, 'Übungsbuch');
  assert.equal(res.quotes[0].id, 'q150');
  assert.ok(dt < 50, `Expected < 50ms, got ${dt.toFixed(2)}ms`);
});
