/* How a word of a line is drawn: what is new, what counts as known and may melt, and the letters for red and green. */
const test = require('node:test'), assert = require('node:assert/strict'), path = require('path');
globalThis.matchMedia ||= () => ({ matches: false, addEventListener() {} });
const { Z, EXT } = require('./helpers.cjs');
require(path.join(EXT, 'ui', 'card.js'));

// head: [word, class, rank, language of the gloss, gloss]
const heads = { 1: ['Haus', 'nn', 200, 't', 'ev'], 2: ['Bohrinsel', 'nf', 42000, 't', 'petrol platformu'], 3: ['laufen', 'vb', 300, 't', 'koşmak'], 4: ['Tisch', 'nm', 900, 't', 'masa'], 5: ['Berlin', 'nn', 500, 't', 'Berlin'] };
const tok = (id, f) => ({ a: 0, b: 1, c: id ? [[id, '']] : [], ...(f ? { f } : {}) });
const state = (settings, x) => ({ settings: { ...Z.DEFAULTS, ...settings }, known: {}, saved: {}, ...x });
const cls = (id, st, f) => Z.wordClass(tok(id, f), heads, st).split(' ').filter(Boolean).sort().join(' ');

test('frequent words are known and may melt, rare ones are new', () => {
  assert.equal(cls(1, state()), 'known n w');
  assert.equal(cls(3, state()), 'known w');
  assert.equal(cls(2, state()), 'f new w');
});

test('a saved word is neither new nor known: it stays in sight', () => {
  const [w, c] = heads[1], st = state(null, { saved: { [Z.key(w, c)]: 'wait' } });
  assert.equal(cls(1, st), 'n saved w');
});

test('letters stand beside the colours only when asked for', () => {
  const st = state({ sign: true });
  assert.match(cls(4, st), /\br\b/); assert.match(cls(2, st), /\be\b/); assert.match(cls(1, st), /\bs\b/);
  assert.doesNotMatch(cls(4, state()), /\br\b/);
});

test('names and fillers are never offered as new; a word the dictionary lacks has no class', () => {
  assert.doesNotMatch(cls(5, state({ known: 100 }), 'n'), /new|known/);
  assert.equal(cls(0, state(), 'f'), 'known x');
  assert.equal(cls(0, state()), '');
});
