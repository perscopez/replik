const test = require('node:test'), assert = require('node:assert/strict');
const { Z } = require('./helpers.cjs');

// Load today.js, scenes.js, places.js pure exports into Z without a browser DOM
globalThis.Zeile = Z;
require('../extension/pages/today.js');
require('../extension/pages/scenes.js');
require('../extension/pages/places.js');

test('dayWindow slices and normalizes listening days oldest to newest', () => {
  const days = Array.from({ length: 30 }, (_, i) => ({ day: `2026-12-${String(i + 1).padStart(2, '0')}`, l: i * 60, n: i % 3 }));
  const w7 = Z.dayWindow(days, 7);
  assert.equal(w7.length, 7);
  assert.equal(w7[0].day, '2026-12-24');
  assert.equal(w7[6].day, '2026-12-30');
  const dirty = Z.dayWindow([{ day: '2026-12-31', l: -10, n: null }, null], 7);
  assert.deepEqual(dirty, [{ day: '2026-12-31', l: 0, n: 0 }, { day: '', l: 0, n: 0 }]);
});

test('dayScale scales 0 min, normal days, and 300 min cleanly on one baseline with goal hairline', () => {
  const zero = Z.dayScale([{ day: '2026-12-30', l: 0, n: 0 }, { day: '2026-12-31', l: 0, n: 0 }], 20);
  assert.equal(zero.totalSec, 0);
  assert.ok(zero.goalPct > 80 && zero.goalPct < 95);
  assert.deepEqual(zero.bars.map(b => b.heightPct), [0, 0]);
  assert.equal(zero.bars[1].isToday, true);

  const big = Z.dayScale([{ day: '2026-12-30', l: 1200, n: 2 }, { day: '2026-12-31', l: 18000, n: 5 }], 20);
  assert.equal(big.totalSec, 19200);
  assert.ok(big.goalPct > 0 && big.goalPct < 10);
  assert.ok(big.bars[1].heightPct > 85 && big.bars[1].heightPct <= 100);
  assert.equal(big.bars[0].hitGoal, true);
  assert.equal(big.bars[1].hitGoal, true);
});

test('sortQuotes orders newest first and breaks same-millisecond ties deterministically by id', () => {
  const input = [
    { id: 'b-2', at: 1000, de: 'Zwei' },
    { id: 'a-1', at: 1000, de: 'Eins' },
    { id: 'c-3', at: 2000, de: 'Drei' },
    { id: 'a-0', at: 1000, de: 'Null' }
  ];
  const sorted = Z.sortQuotes(input);
  assert.deepEqual(sorted.map(x => x.id), ['c-3', 'a-0', 'a-1', 'b-2']);
  assert.deepEqual(Z.sortQuotes(input.slice().reverse()).map(x => x.id), ['c-3', 'a-0', 'a-1', 'b-2']);
});

test('splitGermanWords separates tappable German words from punctuation cleanly', () => {
  const segs = Z.splitGermanWords('„Wir müssen uns beeilen!“');
  assert.deepEqual(segs.filter(s => s.word).map(s => s.text), ['Wir', 'müssen', 'uns', 'beeilen']);
  assert.equal(segs.map(s => s.text).join(''), '„Wir müssen uns beeilen!“');
});

test('Keşfet keeps all 22 curated URLs across watch, listen, read and filters by difficulty word', () => {
  const all = [...Z.PLACES.watch, ...Z.PLACES.listen, ...Z.PLACES.read];
  assert.equal(all.length, 22);
  const urls = new Set(all.map(x => x[1]));
  assert.equal(urls.size, 22);
  for (const [, , diff, note] of all) {
    assert.ok(['kolay', 'orta', 'zor'].includes(diff), diff);
    assert.ok(note.length > 20);
  }
  assert.equal(Z.filterPlaces(Z.PLACES.watch, 'all').length, Z.PLACES.watch.length);
  assert.ok(Z.filterPlaces(Z.PLACES.watch, 'kolay').every(x => x[2] === 'kolay'));
  assert.ok(Z.filterPlaces(Z.PLACES.read, 'zor').every(x => x[2] === 'zor'));
});
