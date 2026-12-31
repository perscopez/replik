const test = require('node:test'), assert = require('node:assert/strict');
const { readFileSync } = require('node:fs'), vm = require('node:vm');
const ctx = { matchMedia: () => ({ matches: false }) };
vm.runInNewContext(readFileSync(require('node:path').join(__dirname, '../extension/ui/card.js'), 'utf8'), ctx);
const Z = ctx.Zeile;
const rect = (left, top, right, bottom) => ({ left, top, right, bottom });
const place = (at, view, origin = rect(0, 0, 0, 0)) => {
  const style = {}, el = { style, get offsetWidth() { return Math.min(358, parseFloat(style.maxWidth)); }, get offsetHeight() { return Math.min(380, parseFloat(style.maxHeight)); } };
  Z.place(el, at, origin, view);
  const x = parseFloat(style.left) + origin.left, y = parseFloat(style.top) + origin.top;
  return rect(x, y, x + el.offsetWidth, y + el.offsetHeight);
};
test('card placement fits a desktop, phone edge and offset overlay without covering the anchor', () => {
  for (const [at, view, origin] of [
    [rect(600, 415, 660, 435), rect(0, 0, 1280, 860)],
    [rect(0, 800, 55, 820), rect(0, 0, 390, 844)],
    [rect(345, 180, 373, 200), rect(12, 24, 378, 370), rect(130, 50, 0, 0)]
  ]) {
    const r = place(at, view, origin);
    assert.ok(r.left >= view.left && r.right <= view.right && r.top >= view.top && r.bottom <= view.bottom);
    assert.ok(r.bottom <= at.top || r.top >= at.bottom || r.left >= at.right || r.right <= at.left);
  }
});
test('principal parts keep separable forms and only use sourced auxiliaries', () => {
  const v = ['steht auf', 'stand auf', 'aufgestanden'];
  assert.equal(Z.formsLine({ v, aux: ['sein'] }, 'v'), 'steht auf · stand auf · ist aufgestanden');
  assert.equal(Z.formsLine({ v }, 'v'), 'steht auf · stand auf · aufgestanden');
});

test('adjective endings do not assert a case without contextual evidence', () => {
  assert.equal(Z.cardFormHint({ h: ['gut', 'a'], note: 'Genitiv' }, { code: 'ge' }), '');
  assert.equal(Z.cardFormHint({ h: ['ruhig', 'a'], note: 'karşılaştırma · “daha”' }, { code: 'co' }), 'karşılaştırma · “daha”');
  assert.equal(Z.cardFormHint({ h: ['Haus', 'nn'], note: 'çoğul' }, { code: 'pl' }), 'çoğul');
});
