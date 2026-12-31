const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../extension/lib/core.js');
require('../extension/lib/captions.js');
require('../extension/reader/text.js');
const Z = require('../extension/pages/shelf.js');

test('pasted title, stable id and paragraph text survive editing the title', () => {
  const a = Z.shelfRecord('  Der alte Mann geht heute mit mir nach Hause.\r\n\r\nWir sehen uns. ');
  const b = Z.shelfRecord(a.text, 'Eigener Titel');
  assert.equal(a.title, 'Der alte Mann geht heute mit mir');
  assert.equal(a.id, b.id);
  assert.equal(b.title, 'Eigener Titel');
  assert.deepEqual(b.lines.map(x => x[2]), ['Der alte Mann geht heute mit mir nach Hause.', 'Wir sehen uns.']);
});

test('file import understands Windows-1252, Windows-1254 and UTF-8 subtitles', () => {
  const buf = bytes => Uint8Array.from(bytes).buffer;
  assert.equal(Z.shelfDecode(buf([0x47, 0x72, 0xfc, 0xdf, 0x65])), 'Grüße');
  assert.equal(Z.shelfDecode(buf([0xdd, 0xfe, 0x69, 0x6b])), 'İşik');
  assert.equal(Z.shelfDecode(buf([0xdd]), 'windows-1252'), 'Ý');
  const srt = new TextEncoder().encode('1\n00:00:01,250 --> 00:00:02,500\nGute Grüße.\n');
  assert.deepEqual(Z.shelfFile('probe.srt', srt.buffer).lines, [[1.25, 2.5, 'Gute Grüße.']]);
  assert.throws(() => Z.shelfFile('probe.html', srt.buffer), /HTML/);
});

test('German and available Turkish export with cue times or as plain text', () => {
  assert.deepEqual(Z.shelfExport({ lines: [[1.25, 3662.5, 'Hallo.', 'Merhaba.']] }),
    { ext: 'srt', text: '1\n00:00:01,250 --> 01:01:02,500\nHallo.\nMerhaba.\n' });
  assert.deepEqual(Z.shelfExport({ lines: [[0, 0, 'Guten Tag.', 'İyi günler.'], [0, 0, 'Auf Wiedersehen.']] }),
    { ext: 'txt', text: 'Guten Tag.\nİyi günler.\n\nAuf Wiedersehen.\n' });
});

test('search folds German and Turkish, filters kind, and sorts by order', () => {
  const rows = [
    { title: 'Zug nach Berlin', by: 'München', kind: 'page', at: 3, made: 10 },
    { title: 'Abend in Wien', by: 'München', kind: 'file', at: 2, made: 20 },
    { title: 'Straße im Winter', by: 'München', kind: 'page', at: 5, made: 4 }
  ];
  assert.deepEqual(Z.shelfFilter(rows, 'strasse munchen', 'page').map(r => r.at), [5]);
  assert.deepEqual(Z.shelfFilter(rows, '', 'page', 'at').map(r => r.at), [5, 3]);
  assert.deepEqual(Z.shelfFilter(rows, '', '', 'made').map(r => r.made), [20, 10, 4]);
  assert.deepEqual(Z.shelfFilter(rows, '', '', 'title').map(r => r.title), ['Abend in Wien', 'Straße im Winter', 'Zug nach Berlin']);
  assert.deepEqual(Z.shelfFilter(rows, 'film'), [rows[1]]);
  assert.equal(Z.shelfMatch([{ id: 'a', url: 'https://example.test/abc' }], { url: 'https://example.test/abc#z' }).id, 'a');
});

test('relative Turkish dates format today, yesterday, days, weeks, months and years', () => {
  const now = new Date(2026, 11, 31, 14, 0).getTime();
  const day = 86400000;
  assert.equal(Z.shelfDate(now, now), 'bugün');
  assert.equal(Z.shelfDate(now - day, now), 'dün');
  assert.equal(Z.shelfDate(now - 3 * day, now), '3 gün önce');
  assert.equal(Z.shelfDate(now - 14 * day, now), '2 hafta önce');
  assert.equal(Z.shelfDate(now - 65 * day, now), '2 ay önce');
  assert.equal(Z.shelfDate(now - 400 * day, now), '1 yıl önce');
  assert.equal(Z.shelfDate(0, now), '');
});

test('typographic cover tint is deterministic and bounded 0..5', () => {
  const a = Z.shelfTint('Warum die Bahn im Winter so oft zu spät kommt');
  const b = Z.shelfTint('Warum die Bahn im Winter so oft zu spät kommt');
  assert.equal(a, b);
  assert.ok(Number.isInteger(a) && a >= 0 && a <= 5);
  assert.ok(Number.isInteger(Z.shelfTint('')));
});

test('progress reads film spot, video position, and legacy or paragraph reading spot', () => {
  assert.equal(Z.spotShare(0), 0);
  assert.equal(Z.spotShare(420), 0.42);
  assert.equal(Z.spotShare(51 * 1e6 + 12.45), 0.5);
  assert.equal(Z.shelfProgress({ id: 'film:a', kind: 'file', sec: 1000 }, { 'film:a': [250, 1] }, []), 0.25);
  assert.equal(Z.shelfProgress({ id: 'yt:m9rk87XbqhY', kind: 'video', url: 'https://www.youtube.com/watch?v=m9rk87XbqhY' }, {}, [{ id: 'm9rk87XbqhY', pos: 300, sec: 600 }]), 0.5);
  assert.equal(Z.shelfProgress({ id: 'web:tages', kind: 'page' }, { 'oku:web:tages': [61 * 1e6 + 4.2, 1] }, []), 0.6);
  assert.equal(Z.shelfProgress({ id: 'metin:new', kind: 'text' }, {}, []), 0);
});

test('counts per kind and bad-decode detection behave accurately', () => {
  const c = Z.shelfCounts([{ kind: 'video' }, { kind: 'video' }, { kind: 'page' }]);
  assert.deepEqual(c, { all: 3, video: 2, file: 0, page: 1, text: 0 });
  assert.equal(Z.shelfBadDecode('Guten Morgen, Grüße aus München.'), false);
  assert.equal(Z.shelfBadDecode('Bad \uFFFD char'), true);
  assert.equal(Z.shelfBadDecode('GrÃ¼ÃŸe'), true);
});

test('filtering 200 library entries runs well under 50 ms', () => {
  const rows = Array.from({ length: 200 }, (_, i) => ({
    id: 'r:' + i, kind: ['video', 'file', 'page', 'text'][i % 4],
    title: `Folge ${i} über München und die Straße`, by: i % 2 ? 'Easy German' : 'NDR', at: i * 1000, made: i * 500
  }));
  Z.shelfFilter(rows, 'munchen', '', 'at');
  const t0 = performance.now();
  const res = Z.shelfFilter(rows, 'strasse ndr', 'page', 'title');
  const dt = performance.now() - t0;
  assert.ok(res.length > 0);
  assert.ok(dt < 50, `expected < 50ms, got ${dt.toFixed(2)}ms`);
});
