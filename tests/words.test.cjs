const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../extension/lib/core.js');
require('../extension/lib/export.js');
const Z = require('../extension/pages/words.js');
require('../extension/pages/garden.js');

const U = Z.wordsUtil;
const now = Date.UTC(2026, 11, 20, 14, 0, 0); // 20 Dec 2026
const dayMs = 864e5;
const sample = [
  { k: 'Haus|nn', w: 'Haus', cls: 'nn', tr: 'ev', pl: ['Häuser'], at: now - 1000, wg: { s: 'sent' }, met: 2 },
  { k: 'Ärger|nm', w: 'Ärger', cls: 'nm', tr: 'öfke', at: now - dayMs, wg: { s: 'wait' }, met: 0 },
  { k: 'beeilen|v', w: 'beeilen', cls: 'v', rx: 2, tr: '', v: ['beeilt', 'beeilte', 'beeilt'], at: now - 5 * dayMs, wg: { s: 'wait' }, met: 0 },
  { k: 'Eltern|n', w: 'Eltern', cls: 'n', tr: 'anne baba', at: now - 400 * dayMs, wg: { s: 'sent' }, met: 1 }
];
const garden = { haus: [['noun', 'das', 2]] };

test('Turkish possessive suffix ofN handles units, tens, hundreds and thousands', () => {
  assert.equal(U.ofN(1), '1’i');
  assert.equal(U.ofN(2), '2’si');
  assert.equal(U.ofN(3), '3’ü');
  assert.equal(U.ofN(6), '6’sı');
  assert.equal(U.ofN(9), '9’u');
  assert.equal(U.ofN(12), '12’si');
  assert.equal(U.ofN(30), '30’u');
  assert.equal(U.ofN(40), '40’ı');
  assert.equal(U.ofN(100), '100’ü');
});

test('grouping by day uses Bugün, Dün, short date this year and full date older years', () => {
  const groups = U.groupWords(sample, 'new', now);
  assert.equal(groups.length, 4);
  assert.equal(groups[0].label, 'Bugün');
  assert.equal(groups[1].label, 'Dün');
  assert.ok(/Aralık/.test(groups[2].label) && !/2026/.test(groups[2].label));
  assert.ok(/2025/.test(groups[3].label));
});

test('grouping by letter normalizes umlauts and sorts A-Z', () => {
  const sorted = U.filterWords(sample, { sort: 'az', garden });
  const groups = U.groupWords(sorted, 'az', now);
  assert.deepEqual(groups.map(g => g.label), ['A', 'B', 'E', 'H']);
  assert.equal(groups[0].items[0].w, 'Ärger');
});

test('filterTabs omits zero-count entries and filters match states, genders and search', () => {
  const tabs = U.filterTabs(sample, garden);
  const ids = tabs.map(t => t[0]);
  assert.ok(ids.includes('all') && ids.includes('missing') && ids.includes('wait') && ids.includes('there') && ids.includes('settled'));
  assert.ok(ids.includes('m') && ids.includes('n') && ids.includes('v'));
  assert.ok(!ids.includes('f') && !ids.includes('a') && !ids.includes('h'));
  assert.deepEqual(U.filterWords(sample, { flt: 'missing', garden }).map(r => r.k), ['beeilen|v']);
  assert.deepEqual(U.filterWords(sample, { flt: 'wait', garden }).map(r => r.k), ['Ärger|nm']);
  assert.deepEqual(U.filterWords(sample, { flt: 'settled', garden }).map(r => r.k), ['Haus|nn']);
  assert.deepEqual(U.filterWords(sample, { q: 'hauser', garden }).map(r => r.k), ['Haus|nn']);
  assert.deepEqual(U.filterWords(sample, { q: 'sich beeilen', garden }).map(r => r.k), ['beeilen|v']);
});

test('selectRange selects forward and reverse ranges and handles missing anchor', () => {
  const keys = ['a', 'b', 'c', 'd', 'e'];
  const picked = new Set(['b']);
  U.selectRange(keys, picked, 'b', 'd');
  assert.deepEqual([...picked].sort(), ['b', 'c', 'd']);
  U.selectRange(keys, picked, 'd', 'a');
  assert.deepEqual([...picked].sort(), ['a', 'b', 'c', 'd']);
  const p2 = new Set();
  U.selectRange(keys, p2, 'missing', 'e');
  assert.deepEqual([...p2], ['e']);
});

test('gardenState covers disconnected, connected, offline, working, error and no-config without technical words', () => {
  const noCfg = Z.gardenState({ ready: false });
  assert.equal(noCfg.kind, 'no-config');

  const off = Z.gardenState({ ready: true, on: false, waiting: 5, missing: 0 });
  assert.equal(off.kind, 'disconnected');
  assert.equal(off.action, 'Bağlan');
  assert.ok(off.status.includes('5 kelime'));

  const ok = Z.gardenState({ ready: true, on: true, email: 'a@b.de', waiting: 4, missing: 1, at: now }, { full: true });
  assert.equal(ok.kind, 'connected');
  assert.equal(ok.action, 'Şimdi gönder');
  assert.ok(ok.status.includes('3 kelime sırada') && ok.status.includes('1 kelimenin Türkçesi eksik') && ok.note.includes('a@b.de'));
  const idle = Z.gardenState({ ready: true, on: true, waiting: 0, missing: 0 });
  assert.equal(idle.action, 'Yenile');
  assert.ok(!/\d/.test(idle.status));

  const over = Z.gardenState({ ready: true, on: false, ended: true, waiting: 2, missing: 0 });
  assert.equal(over.kind, 'ended');
  assert.equal(over.action, 'Giriş yap');
  assert.match(over.status, /oturumu kapanmış/);

  const down = Z.gardenState({ ready: true, on: true, waiting: 1, missing: 0, problem: { kind: 'offline', text: 'Wortgarten sunucusu şu an yanıt vermiyor. Yeniden denenecek.' } });
  assert.equal(down.kind, 'offline');
  assert.match(down.status, /yanıt vermiyor/);

  const netOff = Z.gardenState({ ready: true, on: true, waiting: 2, missing: 0 }, { online: false });
  assert.equal(netOff.kind, 'offline');
  assert.ok(/internet gelince gider/i.test(netOff.status));

  const err = Z.gardenState({ ready: true, on: true, problem: { kind: 'server', text: 'HTTP 500 token api failed' } });
  assert.equal(err.kind, 'error');
  assert.equal(err.action, 'Yeniden dene');
  assert.ok(!/http|500|token|api/i.test(err.status));

  assert.match(Z.plainGardenError('otp_expired'), /süresi dolmuş/);
  assert.equal(Z.plainGardenError('E-posta veya şifre hatalı.'), 'E-posta veya şifre hatalı.');
  assert.ok(!/gider/.test(Z.plainGardenError('Wortgarten’a ulaşılamadı. Bağlantı gelince yeniden denenecek.')));
});
