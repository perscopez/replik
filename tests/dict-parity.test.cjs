const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { dict, EXT } = require('./helpers.cjs');

// For a differential run set REPLIK_BASE to an archive of the previous extension.
// Read the SAME data with both readers, even across a vocabulary rebuild.
test('packed dictionary: sampled head, inflection and card lookups survive cache turnover', async () => {
  const d = await dict(), base = process.env.REPLIK_BASE;
  const open = base && require(path.resolve(base, 'extension/lib/dict.js')).openDict;
  const other = open && await open(async file => {
    const b = await fs.promises.readFile(path.join(EXT, 'dict', file));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  });
  const sample = [];
  for (let i = 0; i < 6000; i++) {
    const id = (i * 7919) % d.size, h = d.head(id);
    if (!h) continue;
    const word = h[0], forms = d.forms(word), has = d.has(word);
    if (other) {
      assert.deepEqual(h, other.head(id));
      assert.deepEqual(forms, other.forms(word));
      assert.equal(has, other.has(word));
    }
    sample.push({ id, h, word, forms, has });
    if (i % 100 === 0) {
      const entry = await d.entry(id);
      assert.equal(entry.w, word);
      if (other) assert.deepEqual(entry, await other.entry(id));
    }
  }
  assert.ok(sample.length > 5900);
  for (const { id, h, word, forms, has } of sample) {
    assert.deepEqual(d.head(id), h);
    assert.deepEqual(d.forms(word), forms);
    assert.equal(d.has(word), has);
  }
  if (other) {
    const queries = [' ', 'a', 'ß', 'ss', 'Ö', 'der Baum', 'sich freuen', 'ev', 'kar', 'su', 'ışık', 'İYİ', 'fuß', 'mußte', 'heisst', 'Schloss', 'auch', 'dünya', 'e\u0301', 'üç', 'göz', 'ş', 'QQQ', ';', 'the', 'in', 'constructor', 'toString', 'ßa', 'İ', 'der', 'için', 'söz', 'sein', 'ist', 'bir', 'zu'];
    for (let i = 0; i < 80; i++) queries.push(sample[i * 71].word.slice(0, 1 + i % 9));
    for (const [i, q] of queries.entries()) {
      const limit = [1, 8, 30, 65][i % 4];
      assert.deepEqual(d.search(q, limit), other.search(q, limit), q);
    }
  }
});
