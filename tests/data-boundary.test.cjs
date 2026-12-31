'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { Z, area } = require('./helpers.cjs'), { background } = require('./world.cjs');
require('../extension/pages/words.js');
const tab = { url: 'https://film.example/watch', tab: { id: 8 } };
const backup = data => ({ app: 'replik', version: 2, data });
const pic = 'data:image/png;base64,YQ==';
const word = { k: 'Haus|nn', w: 'Haus', cls: 'nn', tr: 'ev', note: 'ilk not', ex: [], wg: { s: 'sent', id: 'private-id', uid: 'private-user' } };

test('two editors merge disjoint changes and detect same-field conflicts before writing', async () => {
  const data = { 'w:Haus|nn': structuredClone(word) }, b = background({ data });
  const edit = (tr, note) => b.ask('patch', Z.wordsUtil.wordEdit(word, tr, note));
  await edit('ev', 'yeni not');
  const saved = await edit('konut', 'ilk not');
  assert.deepEqual([saved.tr, saved.note], ['konut', 'yeni not']);
  await assert.rejects(edit('bina', 'eski not'), /değişti/);
  assert.deepEqual(data['w:Haus|nn'], saved);
  const made = { k: 'Wort|nn', made: 'öneri' };
  assert.deepEqual(Z.wordsUtil.wordEdit(made, 'öneri', ''), { key: made.k, p: { tr: 'öneri' }, before: { tr: '' } });
});

test('repeat bookmarks and delayed automatic translations fill blanks only', async () => {
  const b = background(), d = { de: 'Guten Tag!', url: tab.url };
  const { id } = await b.ask('saveQuote', { d }, tab);
  assert.equal((await b.ask('saveQuote', { d: { ...d, tr: 'Merhaba', trAuto: 1 } })).tr, 'Merhaba');
  await b.ask('patchQuote', { id, p: { tr: 'İyi günler', note: 'özel' } });
  for (const tr of ['', 'otomatik']) await b.ask('saveQuote', { d: { ...d, tr, trAuto: 1 } }, tab);
  await b.ask('patchQuote', { id, p: { tr: 'geç çeviri' } }, tab);
  const [q] = await b.ask('quotes');
  assert.deepEqual([q.tr, q.note, q.trAuto], ['İyi günler', 'özel', undefined]);
});

test('newer imported history fills free slots without displacing local history or resume positions', async () => {
  const local = { id: 'local', at: 1, sec: 96 };
  const a = area({ vids: [local], spots: { local: [96, 1] } }), S = Z.openStore(a);
  const vids = Array.from({ length: 301 }, (_, i) => ({ id: 'v' + i, at: i + 2 }));
  await S.merge(backup({ vids: [...vids, { id: 'local', at: 400 }], spots: Object.fromEntries(vids.map(x => [x.id, [3, x.at]])) }));
  const history = await S.videos();
  assert.equal(history.length, 30);
  assert.deepEqual(history.at(-1), local);
  assert.equal(history[28].id, 'v272');
  assert.equal(await S.spot('local'), 96);
  assert.equal(Object.keys(a.data.spots).length, 300);
});

test('incoming history ids are unique before capping and the newest copy wins', async () => {
  const S = Z.openStore(area());
  const file = backup({ vids: [{ id: 'v', at: 1 }, { id: 'v', at: 5, sec: 10, p: pic }, { id: 'v', at: 2 }] });
  await S.merge(file); await S.merge(file);
  assert.deepEqual(await S.videos(), [{ id: 'v', at: 5, sec: 10 }]);
});

test('explicit default survives a restart and import, absent keys import even after another merge', async () => {
  const a = area(), S = Z.openStore(a);
  await S.settings({ de: 'hide' }); await S.settings({ de: Z.DEFAULTS.de });
  const T = Z.openStore(a);
  await T.merge(backup({ settings: { de: 'hide' } }));
  assert.equal((await T.state()).settings.de, Z.DEFAULTS.de);
  const U = Z.openStore(area({ settings: { de: Z.DEFAULTS.de } }));
  await U.merge(backup({}));
  await U.merge(backup({ settings: { de: 'hide', theme: 'dark' } }));
  assert.equal((await U.state()).settings.theme, 'dark');
});

test('damaged structured fields cannot poison CSV, Anki or Wortgarten export', async () => {
  const S = Z.openStore(area()), bad = { k: 'gehen|v', w: 'gehen', cls: 'v', tr: 'gitmek', ex: [], v: 'geht', aux: {}, pl: [1], q: {} };
  await S.merge(backup({ 'w:gehen|v': bad }));
  const [r] = await S.words();
  for (const k of ['v', 'aux', 'pl', 'q']) assert.equal(r[k], undefined);
  assert.match(Z.toCSV([bad, r]), /gehen/);
  assert.match(Z.toAnki([r]), /gehen/);
  assert.equal(Z.toWortgarten([r]).cards.length, 1);
  assert.equal(Z.forms({ ...r, v: ['geht', '', 'gegangen'], aux: ['sein'] }), 'geht · ist gegangen');
});

test('oversized library imports identify the record and abort the entire write', async () => {
  const a = area(), S = Z.openStore(a);
  for (const fields of [{ text: 'x'.repeat(600001) }, { lines: [[0, 1, 'x'.repeat(1001)]] }, { heard: [[0, 1, 'x'.repeat(81)]] }]) {
    await assert.rejects(S.merge(backup({ 'w:Haus|nn': word, 'tx:too-big': { id: 'too-big', kind: 'file', ...fields } })), e => e.kind === 'quota' && /too-big/.test(e.message));
    assert.deepEqual(await S.words(), []);
    assert.deepEqual(a.data, {});
  }
});

test('cold load finishes interrupted preview deletion and preserves live previews', async () => {
  const a = area(), S = Z.openStore(a), remove = a.remove;
  await S.video({ id: 'a', p: pic }); await S.video({ id: 'b', p: pic });
  a.remove = async () => { throw Error('interrupted'); };
  await assert.rejects(S.removeVideo('a'), /interrupted/);
  assert.ok(a.data['pv:a']);
  a.remove = remove;
  assert.deepEqual((await Z.openStore(a).videos()).map(x => x.id), ['b']);
  assert.equal(a.data['pv:a'], undefined);
  assert.equal(a.data['pv:b'].p, pic);
});

test('bulk save validates dictionary and scene capacity before saving anything', async () => {
  const data = { known: { 'Haus|nn': 1 } }, b = background({ data });
  const id = await b.ask('find', { key: 'Haus|nn' }), other = await b.ask('find', { key: 'gehen|v' });
  assert.ok(Number.isInteger(id) && Number.isInteger(other));
  const item = { id, ex: { de: 'Das Haus.' }, pic };
  await assert.rejects(b.ask('saveMany', { list: [item, { id: 9999999 }] }, tab));
  assert.deepEqual(data, { known: { 'Haus|nn': 1 } });
  for (let i = 0; i < 599; i++) data['sc:' + i] = { p: pic };
  const list = [item, { id: other, ex: { de: 'Wir gehen.' }, pic }];
  await assert.rejects(b.ask('saveMany', { list }, tab), { kind: 'quota' });
  assert.equal(data['w:Haus|nn'], undefined);
  assert.equal(data['sc:Haus|nn'], undefined);
  assert.equal(data.known['Haus|nn'], 1);
  assert.equal(Object.keys(data).some(k => k.startsWith('days:')), false);
  delete data['sc:0'];
  assert.equal(await b.ask('saveMany', { list: [...list, item] }, tab), 3);
  assert.equal(data['days:' + Z.day().slice(0, 7)][Z.day().slice(8)].n, 2);
  assert.equal(data['w:Haus|nn'].ex.length, 1);
});

test('transfer replies reveal neither the account nor private word fields to content scripts', async () => {
  const email = 'private@example.org', b = background({ data: { 'wg:session': { email, ended: true }, 'w:Haus|nn': word } });
  const key = word.k, id = await b.ask('find', { key });
  const own = await b.ask('send', { key });
  assert.equal(own.wg.email, email); assert.equal(own.rec.note, word.note);
  const reply = await b.ask('send', { key }, tab);
  assert.deepEqual(Object.keys(reply.wg).sort(), ['ended', 'on', 'ready']);
  assert.equal(Z.transfer(reply.rec, reply.wg).s, 'sent');
  for (const r of [reply, await b.ask('entry', { id }, tab), await b.ask('save', { id }, tab), await b.ask('undo', { key }, tab)])
    assert.doesNotMatch(JSON.stringify(r), /private|ilk not/);
});
