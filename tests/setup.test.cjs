const test = require('node:test'), assert = require('node:assert/strict');
const { readFileSync } = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { Z, EXT } = require('./helpers.cjs');

// a DOM small enough for the settings form: tags, data, attributes and text
const make = (sel, attrs, ...kids) => {
  const node = { nodeType: 1, tagName: sel.split('.')[0].toUpperCase(), dataset: attrs?.data || {}, attrs: attrs || {}, value: '' };
  node.childNodes = kids.flat(Infinity).filter(k => k != null && k !== false).map(k => typeof k === 'object' ? k : { nodeType: 3, data: String(k) });
  node.querySelectorAll = () => [];
  node.setAttribute = node.addEventListener = () => {};
  node.replaceChildren = (...k) => { node.childNodes = k; };
  return node;
};
const ctx = { Zeile: Z, navigator: {}, speechSynthesis: { getVoices: () => [] }, matchMedia: () => ({ matches: true }) };   // a Mac: the keyboard rows are drawn too
Object.assign(Z, { h: make, part: { pick: ({ options }) => Object.assign(make('span.r-pick', null, ...options.map(([, t]) => make('option', null, t))), { select: make('select') }) } });
for (const f of ['ui/card.js', 'pages/setup.js']) vm.runInNewContext(readFileSync(path.join(EXT, f), 'utf8'), ctx);

const rows = Z.settingsForm({ ...Z.DEFAULTS }, () => {}).childNodes;
const { words, text, hit } = Z.setFind;
const extra = key => words[key === 'mend' ? 'cast-mend' : key];   // the punctuation switch stands inside its ability
const found = query => rows.filter(r => hit(query, text(r) + ' ' + extra(r.dataset.key))).map(r => r.dataset.key);

test('every setting on the page and in the player panel exists in the defaults', () => {
  const keys = rows.map(r => r.dataset.key);
  for (const k of [...keys, ...Z.QUICK, 'about', 'aboutTr', 'texts']) assert.ok(k in Z.DEFAULTS, k);
  for (const k of Z.QUICK) assert.ok(keys.includes(k), k);
  for (const k of keys) assert.ok(extra(k) !== undefined, 'search words for ' + k);
});

test('the search finds every row by its own name', () => {
  for (const r of rows) {
    const name = r.childNodes[0].childNodes[0].data;
    assert.ok(found(name).includes(r.dataset.key), name);
  }
});

test('the words a learner would type hit, with or without Turkish letters', () => {
  for (const [query, key] of [['yazı boyu', 'size'], ['yazi boyu', 'size'], ['tema', 'theme'], ['KARANLIK', 'theme'], ['hız', 'rate'], ['ses', 'voice'], ['kısayol', 'keys'], ['çeviri', 'tr']]) assert.ok(found(query).includes(key), query);
  for (const [query, key] of [['yedek', 'backup'], ['sil', 'texts-wipe'], ['sil', 'stills-wipe'], ['internet', 'internet']]) assert.ok(hit(query, words[key]), query);
  assert.deepEqual(found('xyzq'), []);
  assert.equal(hit('sil', 'nasıl'), false);   // words are matched from their start
});
