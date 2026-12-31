const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../extension/lib/core.js');
require('../extension/lib/captions.js');
require('../extension/reader/text.js');
require('../extension/pages/shelf.js');
const Z = require('../extension/pages/oku.js');

test('transcript paragraphs join split sentences and break on a longer pause', () => {
  const lines = [[1.5, 2, 'Ich rufe dich'], [2.8, 4, 'morgen an.', 'Yarın seni ararım.'],
    [4.9, 5.5, 'Das ist gut.'], [8.8, 9.4, 'Dann bis morgen.']];
  const [a, b, c] = Z.bookParagraphs({ lines });
  assert.deepEqual(a, { timed: true, lines: lines.slice(0, 2) });
  assert.deepEqual(b.lines, [lines[2]]);
  assert.deepEqual(c.lines, [lines[3]]);
  assert.equal(a.lines[1][0], 2.8);
});

test('plain reading preserves paragraphs and consolidates available Turkish', () => {
  const text = 'Das ist gut. Wir sind da.\n\nMorgen sehen wir uns.';
  const lines = Z.plainLines(text);
  lines[1][3] = 'Buradayız.';
  assert.deepEqual(Z.bookParagraphs({ text, lines }), [
    { timed: false, lines: [[0, 0, 'Das ist gut. Wir sind da.', 'Buradayız.']] },
    { timed: false, lines: [[0, 0, 'Morgen sehen wir uns.', '']] }
  ]);
});

test('reader joins soft lines without losing original offsets', () => {
  const text = 'Ich rufe dich\nmorgen an.\nDas ist gut.';
  assert.deepEqual(Z.readerSentences(text), [
    { at: 0, t: 'Ich rufe dich morgen an.' }, { at: text.indexOf('Das'), t: 'Das ist gut.' }
  ]);
});

test('paragraph reading spot encodes, decodes and survives store 2-decimal rounding', () => {
  const storeRound = x => Math.max(0, Math.round((+x || 0) * 100) / 100);
  assert.equal(Z.okuSpotEncode(0, 0, 50), 0);
  assert.equal(Z.okuSpotEncode(0, 0.01, 50), 0);

  const code = Z.okuSpotEncode(42, 0.37, 1500);
  assert.equal(storeRound(code), code);
  const d = Z.okuSpotDecode(code);
  assert.equal(d.kind, 'para');
  assert.equal(d.index, 42);
  assert.equal(d.offset, 0.37);
  assert.ok(d.share > 0 && d.share <= 1);
  assert.equal(Z.spotShare(code), d.share);

  // Single 8,000-character paragraph keeps intra-paragraph offset
  const onePara = Z.okuSpotEncode(0, 0.64, 1);
  const dOne = Z.okuSpotDecode(onePara);
  assert.equal(dOne.kind, 'para');
  assert.equal(dOne.index, 0);
  assert.equal(dOne.offset, 0.64);
});

test('legacy thousandth reading spot decodes and migrates once to paragraph format', () => {
  const leg = Z.okuSpotDecode(500);
  assert.deepEqual(leg, { kind: 'legacy', index: 0, offset: 0, share: 0.5 });

  const migrated = Z.okuSpotMigrate(500, 101);
  const d = Z.okuSpotDecode(migrated);
  assert.equal(d.kind, 'para');
  assert.equal(d.index, 50);
  assert.equal(d.offset, 0);
  assert.equal(Z.okuSpotMigrate(migrated, 101), migrated);

  const single = Z.okuSpotMigrate(750, 1);
  const ds = Z.okuSpotDecode(single);
  assert.equal(ds.kind, 'para');
  assert.equal(ds.index, 0);
  assert.equal(ds.offset, 0.75);
});
