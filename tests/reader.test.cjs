const { test } = require('node:test'), assert = require('node:assert/strict'), path = require('path');
const { Z, dict, EXT } = require('./helpers.cjs');
require(path.join(EXT, 'lib/tongue.js')); require(path.join(EXT, 'reader/text.js'));

const run = text => ({ text });
const DE = 'Die Stadt hat im Sommer drei neue Spielplätze gebaut, weil es dort viele Familien mit Kindern gibt.';
const EN = 'The city has built three new playgrounds in the summer because there are many families with children there.';
const NL = 'De stad heeft in de zomer drie nieuwe speeltuinen gebouwd omdat er veel gezinnen met kinderen wonen.';
const TR = 'Şehir bu yaz üç yeni oyun alanı yaptı, çünkü orada çocuklu birçok aile var ve bu onlar için iyi.';

test('German is told apart from its neighbours', () => {
  assert.equal(Z.tongue(DE), 1);
  for (const t of [EN, NL, TR, 'Byen har bygget tre nye legepladser i sommer, fordi der er mange familier med børn der.', 'La ville a construit trois nouvelles aires de jeux cet été parce que les familles y sont nombreuses.']) assert.equal(Z.tongue(t), -1, t);
  for (const t of ['Startseite', 'Berlin 2026', '', '12.03. – 14.03.']) assert.equal(Z.tongue(t), 0, t);
});

test('a German page keeps its short lines and drops foreign paragraphs', () => {
  const pick = (list, lang) => Z.germanRuns(list.map(run), lang).map(r => r.text);
  assert.deepEqual(pick(['Neue Spielplätze', DE, EN, 'Mehr lesen'], 'de-AT'), ['Neue Spielplätze', DE, 'Mehr lesen']);
  assert.deepEqual(pick(['Neue Spielplätze', DE, DE + ' ', EN], 'en'), ['Neue Spielplätze', DE, DE + ' '], 'the text counts more than a wrong lang attribute');
  assert.deepEqual(pick(['Home', EN, EN + ' ', EN + '  ', DE], 'en'), [DE], 'one German quotation in an English page');
  assert.deepEqual(pick(['Home', EN, TR], 'en'), []);
  assert.deepEqual(pick([], 'de'), []);
});

test('sentences keep their place in the text', () => {
  const t = 'Dr. Weber kommt um 9.30 Uhr. „Geht das?“, fragt sie.\nÜberschrift ohne Punkt\nAm 3. Oktober ist frei! Und z. B. Montag nicht.';
  const s = Z.sentences(t);
  for (const x of s) assert.equal(t.slice(x.at, x.at + x.t.length), x.t);
  assert.deepEqual(s.map(x => x.t), ['Dr. Weber kommt um 9.30 Uhr.', '„Geht das?“, fragt sie.', 'Überschrift ohne Punkt', 'Am 3. Oktober ist frei!', 'Und z. B. Montag nicht.']);
  assert.deepEqual(Z.sentences('  '), []);
});

test('a very long sentence is cut around its word', () => {
  const t = Array.from({ length: 12 }, (_, i) => `im ${i + 1}. Jahr kamen viele Menschen in die Stadt`).join(', ') + '.', a = t.indexOf('7.'), c = Z.clip(t, a, a + 2);
  assert.ok(c.length <= 236, String(c.length)); assert.ok(c.includes('7. Jahr')); assert.match(c, /^… im .* …$/);
  assert.equal(Z.clip(DE, 4, 9), DE, 'short ones stay whole');
  const w = 'x'.repeat(150) + ' Wort ' + 'y'.repeat(150); assert.ok(Z.clip(w, 151, 155).includes('Wort'));
});

test('lines of a page are looked at one by one', async () => {
  const D = await dict(), lines = ['Er steht jeden Tag früh', 'auf'];
  const page = await Z.analyse(D, lines, true), film = await Z.analyse(D, lines);
  const twin = r => r.lines[0].find(t => t.a === 3).k;
  assert.equal(twin(page), undefined, 'separate blocks of a page do not share a verb'); assert.deepEqual(twin(film), [1, 0]);
  const one = await Z.analyse(D, ['Er steht jeden Tag früh auf.'], true); assert.deepEqual(twin(one)?.[1], 5);
});

test('percentages carry the right Turkish ending', () => {
  for (const [x, t] of [[.91, '%91’ini'], [.5, '%50’sini'], [.8, '%80’ini'], [.33, '%33’ünü'], [1, '%100’ünü'], [.06, '%6’sını'], [.7, '%70’ini'], [.4, '%40’ını'], [.9, '%90’ını'], [.2, '%20’sini'], [.09, '%9’unu'], [.3, '%30’unu'], [.6, '%60’ını'], [.04, '%4’ünü'], [.1, '%10’unu']]) assert.equal(Z.pct(x), t);
});

test('reading rail follows deliberate scrolling, not jitter, and reappears at the top', () => {
  const hide = Z.readerScroll(0);
  assert.deepEqual([1, 5, 1, 6, 9, 8, 4, 1, 12, 3, 0].map(hide),
    [false, false, false, false, true, true, true, false, true, false, false]);
});
