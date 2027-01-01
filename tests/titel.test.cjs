'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
require('../extension/lib/tongue.js');
const { titel: { language, split, article, shorten, batches, linked } } = require('../extension/youtube/titel.js');

test('metadata language uses the original title, declared text language, and conservative fallbacks', () => {
  assert.equal(language('Deutsch lernen (A1): Ganzer Film auf Deutsch', '', '', 'en'), 'de');
  assert.equal(language('Das ist nicht mein erster Film', '', 'en', 'en'), 'de');
  assert.equal(language('Episode 1', '', 'EN-gb', ''), 'en');
  assert.equal(language('Nicos Weg', 'Möchtest du Deutsch lernen? Dann schau dir diesen Film an!', '', ''), 'de');
  assert.equal(language('This is how to learn in 10 minutes', '', '', 'de'), 'en');
  assert.equal(language('Bugün Türkçe nasıl öğrenilir?', '', 'de', 'de'), 'tr');
  assert.equal(language('Episode 1', '', 'und', ''), '');
  assert.equal(language('Episode 1', '', '', 'en-US'), 'en');
});
test('description distinguishes German, blank lines, foreign credits, chapters, addresses and tags', () => {
  const rows = split('Ich stehe früh auf.\r\n\r\nMusic by Example\r\nThis is the original music.\r\n03:15 Einleitung\r\n1:01:02 – Kapitel\r\nhttps://example.com/a\r\nkontakt@example.com\r\n#Deutsch #A1\r\nFazit', 'de');
  assert.deepEqual(rows.map(r => r.k), ['de', 'blank', 'other', 'other', 'time', 'time', 'link', 'mail', 'tag', 'de']);
  assert.equal(rows[2].lc, '');
  assert.equal(rows[3].lc, 'en');
  assert.equal(rows[4].sec, 195);
  assert.equal(rows[4].parts[0].t, ' Einleitung');
  assert.equal(rows[5].sec, 3662);
  assert.equal(split('© Beispiel', 'de')[0].k, 'other');
  assert.equal(split('2:75 Klingt falsch', 'de')[0].k, 'de');
});
test('inline addresses and hashtags stay out of the translated text and preserve offsets', () => {
  const row = split('Ich bin hier (https://example.com/Foo_(Bar)), #Deutsch und mail@example.com.', 'de')[0];
  assert.equal(row.k, 'de');
  assert.equal(row.parts.map(p => p.t).join(''), row.t);
  for (const p of row.parts) assert.equal(row.t.slice(p.a, p.a + p.t.length), p.t);
  assert.equal(row.parts.find(p => p.k === 'link').t, 'https://example.com/Foo_(Bar)');
  assert.equal(row.parts.find(p => p.k === 'mail').t, 'mail@example.com');
  assert.doesNotMatch(row.clean, /example|#Deutsch/);
});
test('short link labels and batches are bounded; empty lists stay empty', () => {
  assert.equal(shorten('https://www.example.com/'), 'example.com');
  const s = shorten('https://www.example.com/' + 'x'.repeat(60));
  assert.ok(s.length <= 42 && s.endsWith('…'));
  assert.deepEqual(batches([1, 2, 3, 4, 5, 6, 7, 8, 9]), [[1, 2, 3, 4], [5, 6, 7, 8], [9]]);
  assert.deepEqual(batches([]), []);
});
test('all parts of new links are used and old tokens still highlight their partner', () => {
  assert.deepEqual(linked({ l: [{ p: [[0, 1], [1, 0], [1, 5]] }], k: [2, 1] }, 0, 1), [[0, 1], [1, 0], [1, 5]]);
  assert.deepEqual(linked({ k: [1, 2] }, 0, 3), [[0, 3], [1, 2]]);
  assert.deepEqual(linked({}, 2, 1), []);
});

test('the opened description keeps sentences and chapter times and leaves out links, credits and other languages', () => {
  const rows = split('Heute lernen wir Deutsch in Berlin.\nhttps://example.org\n#deutsch\nSubscribe for the best videos and learn with us\n\n0:00 Einleitung\n1:20 Der Markt\nMusic by Someone\nWir möchten heute über das Wetter sprechen.\nhttps://example.org/x', 'de');
  const kept = article(rows, 'de');
  assert.deepEqual(kept.map(r => r.k), ['de', 'blank', 'time', 'time', 'blank', 'de']);
  assert.deepEqual(kept.filter(r => r.k === 'time').map(r => r.sec), [0, 80]);
  assert.deepEqual(article(split('https://example.org\n\n#x', 'de'), 'de'), []);
});

test('a failed description row does not disable native translation for rows revealed later', async t => {
  const { readFileSync } = require('node:fs'), { runInNewContext } = require('node:vm');
  const node = id => Object.assign(new EventTarget(), {
    id, style: {}, dataset: {}, classList: { add() {} },
    append() {}, remove() {}, setAttribute() {}, attachShadow: () => node(),
    after(el) { el.previousElementSibling = this; }, querySelector: () => null, closest: () => null,
    getBoundingClientRect: () => ({ left: 0, right: 400, top: 0, width: 400, height: 40 })
  });
  const anchor = node(), rows = [], requested = [];
  const doc = Object.assign(new EventTarget(), {
    querySelector: () => null, querySelectorAll: s => s === 'ytd-watch-metadata #description' ? [anchor] : [],
    createRange: () => ({}), createTreeWalker: () => ({ nextNode: () => null })
  });
  let expose;
  runInNewContext(readFileSync(require.resolve('../extension/youtube/titel.js'), 'utf8'), {
    document: doc, window: new EventTarget(), CustomEvent, AbortController, URLSearchParams, innerWidth: 900,
    location: new URL('https://www.youtube.com/watch?v=abc'), NodeFilter: { SHOW_TEXT: 4 },
    requestAnimationFrame: () => 1, cancelAnimationFrame() {}, clearTimeout,
    MutationObserver: class { observe() {} disconnect() {} },
    IntersectionObserver: class { constructor(f) { expose = f; } observe(el) { rows.push(el); } unobserve() {} disconnect() {} },
    browser: { storage: { local: { get: async () => ({ settings: { about: true, aboutTr: true } }) }, onChanged: { addListener() {}, removeListener() {} } } },
    Zeile: {
      yt: true, h: (_, p) => node(p?.id), icon() {}, useStyle() {}, applyTheme() {}, pageTheme: () => 'light',
      hash: s => s, tongue: () => 1, stale: () => () => {},
      async send(op, p) {
        if (op !== 'translate' || p.peek) return null;
        const { h, t } = p.lines[0];
        requested.push(t);
        return requested.length === 1 ? { why: 'failed', tr: {} } : { tr: { [h]: 'İkinci satır.' } };
      }
    }
  });
  t.after(() => doc.dispatchEvent(new CustomEvent('zeile:titel-neu')));
  const flush = () => new Promise(resolve => setImmediate(resolve));
  await flush();
  doc.dispatchEvent(new CustomEvent('zeile:evt', { detail: JSON.stringify({
    id: 'abc', title: 'Deutsch lernen', textLang: 'de', description: 'Heute lernen wir Deutsch.\nMorgen sprechen wir über das Wetter.'
  }) }));
  assert.equal(rows.length, 2);
  expose([{ target: rows[0], isIntersecting: true }]);
  await flush();
  assert.equal(rows[0]._row.failed, true);
  expose([{ target: rows[0], isIntersecting: false }, { target: rows[1], isIntersecting: true }]);
  await flush();
  assert.deepEqual(requested, ['Heute lernen wir Deutsch.', 'Morgen sprechen wir über das Wetter.']);
  assert.equal(rows[1]._row.out.textContent, 'İkinci satır.');
});

test('titel respects trLang setting for English and French translations', async t => {
  const { readFileSync } = require('node:fs'), { runInNewContext } = require('node:vm');
  const node = id => Object.assign(new EventTarget(), {
    id, style: {}, dataset: {}, classList: { add() {} },
    append() {}, remove() {}, setAttribute() {}, attachShadow: () => node(),
    after(el) { el.previousElementSibling = this; }, querySelector: () => null, closest: () => null,
    getBoundingClientRect: () => ({ left: 0, right: 400, top: 0, width: 400, height: 40 })
  });
  const anchor = node(), rows = [], calls = [];
  const doc = Object.assign(new EventTarget(), {
    querySelector: () => null, querySelectorAll: s => s === 'ytd-watch-metadata #description' ? [anchor] : [],
    createRange: () => ({}), createTreeWalker: () => ({ nextNode: () => null })
  });
  let expose;
  runInNewContext(readFileSync(require.resolve('../extension/youtube/titel.js'), 'utf8'), {
    document: doc, window: new EventTarget(), CustomEvent, AbortController, URLSearchParams, innerWidth: 900,
    location: new URL('https://www.youtube.com/watch?v=xyz'), NodeFilter: { SHOW_TEXT: 4 },
    requestAnimationFrame: () => 1, cancelAnimationFrame() {}, clearTimeout,
    MutationObserver: class { observe() {} disconnect() {} },
    IntersectionObserver: class { constructor(f) { expose = f; } observe(el) { rows.push(el); } unobserve() {} disconnect() {} },
    browser: { storage: { local: { get: async () => ({ settings: { about: true, aboutTr: true, trLang: 'fr' } }) }, onChanged: { addListener() {}, removeListener() {} } } },
    Zeile: {
      yt: true, h: (_, p) => node(p?.id), icon() {}, useStyle() {}, applyTheme() {}, pageTheme: () => 'light',
      hash: s => s, tongue: () => 1, stale: () => () => {},
      async send(op, p) {
        if (op !== 'translate' || p.peek) return null;
        calls.push({ from: p.from, to: p.to, t: p.lines[0].t });
        return { tr: { [p.lines[0].h]: 'Nous apprenons l’allemand.' } };
      }
    }
  });
  t.after(() => doc.dispatchEvent(new CustomEvent('zeile:titel-neu')));
  const flush = () => new Promise(resolve => setImmediate(resolve));
  await flush();
  doc.dispatchEvent(new CustomEvent('zeile:evt', { detail: JSON.stringify({
    id: 'xyz', title: 'Deutsch lernen', textLang: 'de', description: 'Heute lernen wir Deutsch.'
  }) }));
  assert.equal(rows.length, 1);
  expose([{ target: rows[0], isIntersecting: true }]);
  await flush();
  assert.deepEqual(calls, [{ from: 'de', to: 'fr', t: 'Heute lernen wir Deutsch.' }]);
  assert.equal(rows[0]._row.out.textContent, 'Nous apprenons l’allemand.');
});
