'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), path = require('path');
const { dict, EXT } = require('./helpers.cjs'), { background, sleep } = require('./world.cjs');
require(path.join(EXT, 'lib/sinn.js'));
const Z = globalThis.Zeile, SET = require('./fixtures/sinn.json');
const pick = (options, line) => { const i = Z.fit(options, line); return i < 0 ? '' : options[i]; };
const idOf = async w => { const d = await dict(); return d.forms(w).map(x => x[0]).find(i => d.head(i)[0] === w); };

test('the meaning that is in the Turkish line: far better than the first one of the dictionary, and never a wrong one', async () => {
  const d = await dict(); let first = 0, right = 0; const wrong = [];
  for (const [w, , tr, ok] of SET) {
    const e = await d.entry(await idOf(w)), good = ok.split('|'), got = pick(e.tr, tr);
    for (const g of good) assert.ok(e.tr.includes(g), `${w}: ${g}`);
    if (good.includes(e.tr[0])) first++;
    if (good.includes(got)) right++; else if (got) wrong.push(`${tr}: ${got}`);
  }
  assert.ok(SET.length >= 120 && first < 65, `${first}`);
  assert.ok(right >= 126, `${right}`);
  assert.deepEqual(wrong, []);
});
test('Turkish words are known with their endings', () => {
  const V = ['taşımak', 'taşınmak', 'başlamak', 'gitmek', 'yemek yemek', 'pes etmek'];
  for (const [line, w] of [['Dün taşındı.', 'taşınmak'], ['Çantayı taşıdım.', 'taşımak'], ['Film başlıyor.', 'başlamak'], ['Eve gidiyorum.', 'gitmek'], ['Asla pes etmeyeceğim.', 'pes etmek'], ['Taşınmamız lazım.', 'taşınmak'], ['Gitmeden önce ara.', 'gitmek'], ['Hiçbiri yok.', '']]) assert.equal(pick(V, line), w, line);
  const N = ['kitap', 'ağız', 'renk', 'hak', 'şehir', 'su', 'saat'];
  for (const [line, w] of [['Kitabını aldım.', 'kitap'], ['Ağzını kapat.', 'ağız'], ['Rengi güzel.', 'renk'], ['Hakkım bu.', 'hak'], ['Şehrin ortasında.', 'şehir'], ['Suyu içti.', 'su'], ['Saati sordu.', 'saat'], ['Kitapçıya gitti.', '']]) assert.equal(pick(N, line), w, line);
});
test('says nothing when it is not sure', () => {
  assert.equal(Z.fit(['banka', 'bank'], 'Bir banka oturduk.'), -1);                 // bank + a or banka
  assert.equal(Z.fit(['banka', 'sıra'], 'Bankada sırada bekledim.'), -1);
  assert.equal(Z.fit(['oy', 'ses'], 'Oyun başladı.'), -1);
  assert.equal(Z.fit(['kır', 'kir'], 'Orası kir pas.'), 1);
  assert.equal(Z.fit(['kılmak', 'kilit'], 'Kapi kilitliydi'), -1);
  for (const [o, l] of [[[], 'Ev'], [null, 'Ev'], [['ev'], ''], [['ev'], null], [['-siz', '(…)'], 'evsiz']]) assert.equal(Z.fit(o, l), -1);
});
test('Turkish lines without the Turkish letters', () => {
  assert.equal(pick(['çekmek', 'taşınmak'], 'Gelecek ay Berlin’e tasiniyoruz.'), 'taşınmak');
  assert.equal(pick(['armut', 'ampül'], 'Ampulü değiştir.'), 'ampül');
});

test('sense: first the Turkish line, then the model, which has to say the same twice; its answers are kept', async () => {
  let say = () => 1; const b = background({ native: m => m.op === 'choose' ? { ok: true, i: say(m) } : null }), id = await idOf('Bank');
  const ask = (text, tr) => b.ask('sense', { id, text, a: 0, b: 4, tr });
  assert.deepEqual(await ask('Er saß auf der Bank.', 'Bankta oturuyordu.'), { i: 1, by: 'tr' });
  assert.equal(b.told.length, 0);
  assert.deepEqual(await ask('Er saß auf der Bank.', 'Orada oturuyordu.'), { i: 1, by: 'ki' });
  assert.equal(b.told.length, 2);
  assert.deepEqual(b.told[0].options, ['banka', 'bank', 'sıra', 'kumarhane']);
  assert.match(b.told[1].options[1], /^bank \(Sitz/); assert.match(b.told[1].text, /Orada oturuyordu/);
  await ask('Er saß auf der Bank.', 'Orada oturuyordu.'); assert.equal(b.told.length, 2);
  let n = 0; say = () => n++;
  assert.deepEqual(await ask('Eine Bank.', ''), { i: -1, by: '' });
  say = () => 99; assert.equal((await ask('Zwei Banken.', '')).i, -1);
});
test('sense: no model, an error or a slow answer: not sure, and nobody waits for it', async () => {
  const id = await idOf('Bank'), one = b => b.ask('sense', { id, text: 'Eine Bank.', tr: '' });
  let b = background(); assert.equal((await one(b)).i, -1); await b.ask('sense', { id, text: 'Noch eine Bank.', tr: '' }); assert.equal(b.told.length, 1);
  b = background({ native: () => ({ ok: false, error: 'failed' }) }); await one(b); assert.equal((await one(b)).i, -1); assert.equal(b.told.length, 2);
  b = background({ native: () => sleep(4000) }); const t = Date.now(); assert.equal((await one(b)).i, -1); assert.ok(Date.now() - t < 3200);
});

test('sense: vowel changes in demek and yemek, but not a particle or a place', () => {
  const v = ['demek', 'yemek', 'içmek'];
  for (const [line, expected] of [['Ne diyorsun?', 'demek'], ['Ne diyeceksin?', 'demek'], ['Diyelim ki geldim.', 'demek'], ['Yiyince uyudu.', 'yemek'], ['Biz de yiyeceğiz.', 'yemek'],
    ['O da ben de.', ''], ['Sakin bir yer bulalım.', ''], ['Ne diye aradın?', '']]) assert.equal(pick(v, line), expected, line);
});
test('sense: the verb alone cannot identify an idiom', () => {
  const v = ['göz kırpmak', 'pes etmek', 'arkasına bakmak'];
  for (const [line, expected] of [['Bana göz kırptı.', 'göz kırpmak'], ['Kağıdı kırptı.', ''], ['Dönüp arkasına baktı.', 'arkasına bakmak'],
    ['Elime baktı.', ''], ['Pes mi ettin?', 'pes etmek'], ['Bize yardım etti.', '']]) assert.equal(pick(v, line), expected, line);
});
