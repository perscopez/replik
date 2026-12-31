/* How words that belong together are named, joined and lit: the tooltip line, the rows on the card, the parts in the line. */
const test = require('node:test'), assert = require('node:assert/strict'), path = require('path');
globalThis.matchMedia ||= () => ({ matches: false, addEventListener() {} });
const { Z, EXT } = require('./helpers.cjs');
require(path.join(EXT, 'ui', 'card.js'));

const lines = ['Ruf mich bitte', 'morgen an.'];
const heads = { 1: ['anrufen', 'v', 900, 't', 'telefonla aramak'], 2: ['rufen', 'v', 500, 't', 'çağırmak'], 3: ['haben', 'v', 5, 't', 'sahip olmak'], 4: ['Lust', 'nf', 900, 't', 'istek'] };
const cut = (text, c, l) => { let at = 0; return text.split(/\s+/).map((w, i) => { const a = text.indexOf(w, at), t = w.replace(/\.$/, ''); at = a + w.length; return { a, b: a + t.length, c: c[i] || [], ...(l[i] ? { l: l[i] } : {}) }; }); };
const verb = { k: 'verb', t: 'anrufen', p: [[0, 0], [1, 1]], id: 1 };
const toks = [cut(lines[0], [[[1, '']]], [[verb]]), cut(lines[1], [], [, [verb]])];
const word = (i, j) => { const t = toks[i] && toks[i][j]; return t ? lines[i].slice(t.a, t.b) : '…'; };

test('the parts are shown as they stand in the text, with a gap where others stand between', () => {
  assert.equal(Z.bondText(verb, word), 'Ruf … an');
  assert.equal(Z.bondText({ ...verb, p: [[0, 0], [0, 1], [1, 1]] }, word), 'Ruf mich … an');
});

test('a tooltip says what the words are together, and in Turkish only what the word itself does not say', () => {
  assert.equal(Z.bondLine(verb, toks[0][0], heads, word), 'Ayrılabilir fiil: Ruf … an → anrufen');
  assert.equal(Z.bondLine(verb, toks[1][1], heads, word), 'Ayrılabilir fiil: Ruf … an → anrufen — telefonla aramak');
  assert.equal(Z.bondLine({ ...verb, g: 'birini aramak' }, toks[0][0], heads, word), 'Ayrılabilir fiil: Ruf … an → anrufen — birini aramak');
});

test('a phrase filed under one of its words does not get that word’s Turkish', () => {
  const lust = { k: 'phrase', t: 'Lust haben', p: [[0, 0], [1, 1]], id: 3 };
  assert.equal(Z.named(lust, heads[3]), false);
  assert.doesNotMatch(Z.bondLine(lust, toks[0][1], heads, word), /sahip/);
  assert.equal(Z.named(verb, heads[1]), true);
});

test('each kind has a name; a reflexive verb and a tense say so', () => {
  assert.deepEqual([{ k: 'verb', t: 'anrufen' }, { k: 'verb', t: 'sich melden' }, { k: 'phrase', t: 'x' }, { k: 'pattern', t: 'x' }, { k: 'pair', t: 'x' }, { k: 'tense', t: 'x', n: 'Perfekt' }].map(Z.bondName),
    ['Ayrılabilir fiil', 'Dönüşlü fiil', 'Kalıp', 'Edatlı kalıp', 'İkili bağlaç', 'Perfekt']);
});

test('the card gets every link with its text; without the neighbour lines it does not invent words', () => {
  const [b] = Z.request(toks[0][0], heads, lines[0], 0, toks[0], () => ({}), undefined, word).bonds;
  assert.deepEqual([b.k, b.t, b.name, b.text, b.id, b.h[4]], ['verb', 'anrufen', 'Ayrılabilir fiil', 'Ruf … an', 1, 'telefonla aramak']);
  assert.equal(Z.request(toks[0][0], heads, lines[0], 0, toks[0], () => ({})).bonds[0].text, 'Ruf … …');
  assert.deepEqual(Z.request(toks[0][1], heads, lines[0], 1, [{ ...toks[0][1], c: [[2, '']] }], () => ({})).bonds, []);
});

test('lines with other numbers: the links move along, the token of the first text stays as it is', () => {
  const t = { ...toks[0][0], k: [1, 1] }, far = Z.reline(t, 7);
  assert.deepEqual([far.k, far.l[0].p], [[8, 1], [[7, 0], [8, 1]]]);
  assert.deepEqual([t.k, t.l[0].p], [[1, 1], [[0, 0], [1, 1]]]);
  assert.equal(Z.reline(t, 0), t);
});

test('light: every other part of the link, nothing else, and it goes out again', () => {
  const el = (i, j) => { const c = new Set(['w']); return { _z: [i, j], classList: { add: x => c.add(x), remove: x => c.delete(x), has: x => c.has(x) } }; };
  const all = [el(0, 0), el(0, 1), el(1, 0), el(1, 1)], root = { querySelectorAll: q => all.filter(e => q === '.w' || e.classList.has('twin')) };
  const lit = () => all.filter(e => e.classList.has('twin')).map(e => e._z.join());
  Z.light(root, toks[0][0], all[0]); assert.deepEqual(lit(), ['1,1']);
  Z.light(root, toks[1][1], all[3]); assert.deepEqual(lit(), ['0,0']);
  Z.light(root); assert.deepEqual(lit(), []);
});
