'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const Z = require('../extension/lib/core.js');

test('the met form is found as a whole word', () => {
  const at = (form, de) => { const s = Z.spot({ form, de }); return s && de.slice(...s); };
  assert.deepEqual(Z.spot({ form: 'an', de: 'Wann fängst du an?' }), [15, 17]);
  assert.equal(at('Größe', 'Die Größen, die Größe.'), 'Größe');
  assert.equal(Z.spot({ form: 'an', de: 'Wann kann man das?' }), null);
  assert.equal(Z.spot({ form: '', de: 'Hallo' }), null);
  assert.equal(Z.spot({ de: 'Hallo' }), null);
});

test('where a word stands on its way to Wortgarten', () => {
  const on = { ready: true, on: true, problem: null }, r = (wg, more) => ({ w: 'Glück', cls: 'nn', tr: 'şans', wg, ...more });
  const of = (rec, wg) => { const t = Z.transfer(rec, wg); return [t.s, t.act]; };
  assert.deepEqual(of(r({ s: 'sent' }), on), ['sent', '']);
  assert.deepEqual(of(r({ s: 'have' }), on), ['have', '']);
  assert.deepEqual(of(r({ s: 'gone' }), on), ['gone', 'again']);
  assert.deepEqual(of(r({ s: 'wait' }, { tr: '' }), on), ['wait', 'meaning']);
  assert.deepEqual(of(r({ s: 'wait' }), { ready: true, on: false }), ['wait', 'connect']);
  assert.equal(Z.transfer(r({ s: 'wait' }), { ready: true, on: false, ended: true }).cta, 'Giriş yap');
  assert.match(Z.transfer(r({ s: 'wait' }), { ready: true, on: false, ended: true }).text, /oturumu kapanmış/);
  assert.deepEqual(of(r({ s: 'wait' }), { ready: false }), ['wait', '']);
  assert.deepEqual(of(r({ s: 'wait' }), on), ['wait', 'retry']);
  assert.match(Z.transfer(r({ s: 'wait' }), { ...on, problem: { kind: 'offline', text: 'x' } }).text, /bağlantı gelince/);
  assert.match(Z.transfer(r({ s: 'wait', err: 'olmadı' }), on).text, /olmadı/);
});

test('the connection in one line', () => {
  const g = { ready: true, on: true, waiting: 3, missing: 1, cards: 1967, at: 0, problem: null };
  assert.equal(Z.gardenLine(g), '2 kelime sırada · 1.967 kart');
  assert.equal(Z.gardenLine({ ...g, waiting: 1 }), '1.967 kart');
  assert.equal(Z.gardenLine({ ...g, on: false }), 'Bağlı değil · 2 kelime sırada');
  assert.equal(Z.gardenLine({ ...g, on: false, ended: true }), 'Oturum kapanmış · 2 kelime sırada');
  assert.match(Z.gardenLine({ ...g, ready: false }), /dosya/);
});

test('titles for German nouns, plural nouns and other words', () => {
  assert.equal(Z.withArticle('Glück', 'nn'), 'das Glück');
  assert.equal(Z.withArticle('Eltern', 'n'), 'die Eltern');
  assert.equal(Z.withArticle('laufen', 'v'), 'laufen');
});
test('a card written as "Beamter" in Wortgarten is the word "der Beamte"', () => {
  const garden = { [Z.canon('Beamter')]: [['noun', 'der', 2]], [Z.canon('Neues')]: [['noun', 'das', 1]] };
  assert.equal(Z.gardenLevel(garden, 'Beamte', 'nm'), 2);
  assert.equal(Z.gardenLevel(garden, 'Neue', 'nn'), 1);
  assert.equal(Z.gardenLevel(garden, 'Beamte', 'nf'), -1);
  assert.equal(Z.gardenLevel({}, 'Beamte', 'nm'), -1);
});

test('a request waits for slow work, but not for a Zeile that is gone', async t => {
  const real = setTimeout, asked = [];
  t.after(() => { globalThis.setTimeout = real; delete globalThis.browser; });
  globalThis.setTimeout = (f, ms, ...a) => real(f, ms / 100, ...a);                 // 8 s are 80 ms here
  const never = new Promise(() => {}), use = answer => { asked.length = 0; globalThis.browser = { runtime: { sendMessage: m => { asked.push(m.op); return answer(m); } } }; };

  use(async m => ({ got: m.x })); assert.deepEqual(await Z.send('a', { x: 1 }), { got: 1 }); assert.deepEqual(asked, ['a']);
  use(async () => ({ error: 'Olmadı.', kind: 'net' })); await assert.rejects(Z.send('a'), e => e.message === 'Olmadı.' && e.kind === 'net');
  use(async m => { if (m.op === 'ping') return true; throw new Error('closed'); });
  await assert.rejects(Z.send('a'), { kind: 'failed' });

  use(m => m.op === 'ping' ? true : new Promise(r => real(r, 230, 'late')));
  assert.equal(await Z.send('translate'), 'late');
  assert.ok(asked.includes('ping'));
  use(m => m.op === 'ping' ? true : never);
  await assert.rejects(Z.send('a'), { kind: 'slow' });
  let cleaned = 0;
  Z.stale(() => cleaned++);
  use(() => never);
  for (const r of await Promise.allSettled([Z.send('a'), Z.send('translate')])) {
    assert.equal(r.reason.kind, 'gone');
    assert.match(r.reason.message, /Sayfayı yenile/);
  }
  await assert.rejects(Z.send('a'), { kind: 'gone' });
  assert.equal(cleaned, 1);
});
