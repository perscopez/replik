const test = require('node:test'), assert = require('node:assert/strict');
const { Z, area } = require('./helpers.cjs');
const DAY = 864e5, haus = { w: 'Haus', cls: 'nn', tr: 'ev', rank: 120, pl: ['Häuser'], q: 'to' };

test('save, add an example, unsave and restore', async () => {
  const a = area(), S = Z.openStore(a);
  await S.save(haus, { de: 'Das Haus ist alt.', form: 'Haus', url: 'https://www.youtube.com/watch?v=x', t: 12.7 });
  await S.save(haus, { de: 'Das Haus ist alt.', form: 'Haus' });
  await S.save(haus, { de: 'Mein Haus.', form: 'Haus' });
  let r = (await S.words())[0];
  assert.equal(r.ex.length, 2);
  assert.equal((await S.days(1))[0].n, 1);
  assert.equal(Z.status(await S.state(), 'Haus', 'nn', 120), 'saved');
  const gone = await S.unsave('Haus|nn');
  assert.equal((await S.days(1))[0].n, 0);
  assert.equal('w:Haus|nn' in a.data, false);
  await S.restore(gone);
  assert.equal((await Z.openStore(a).words())[0].ex.length, 2);          // a fresh background page reads the same
});

test('word status follows the record, then the answer, then frequency', async () => {
  const S = Z.openStore(area());
  assert.equal(Z.status(await S.state(), 'Haus', 'nn', 120), 'known');
  assert.equal(Z.status(await S.state(), 'Zuversicht', 'nf', 9000), 'new');
  assert.equal(Z.status(await S.state(), 'Berlin', 'e', 0), 'known');
  await S.known('Haus|nn', 0); await S.known('Zuversicht|nf', 1);
  assert.equal(Z.status(await S.state(), 'Haus', 'nn', 120), 'new');
  assert.equal(Z.status(await S.state(), 'Zuversicht', 'nf', 9000), 'known');
  await S.known('Haus|nn', null);
  assert.equal(Z.status(await S.state(), 'Haus', 'nn', 120), 'known');
});

test('settings take only known names of the right type', async () => {
  const a = area(), S = Z.openStore(a);
  await S.settings({ autoPause: true, unknownKey: 1, goal: 'x' });
  assert.equal(a.data.settings.goal, 20); assert.equal(a.data.settings.autoPause, true); assert.equal('unknownKey' in a.data.settings, false);
});

test('every saved word waits for Wortgarten under its own id', async () => {
  const a = area(), S = Z.openStore(a);
  const h = await S.save(haus), w = await S.save({ w: 'Weg', cls: 'nm', en: 'way' });
  assert.deepEqual([h.wg.s, w.wg.s], ['wait', 'wait']); assert.notEqual(h.wg.id, w.wg.id);
  await S.transfer('Haus|nn', h.wg.id, { s: 'sent', id: h.wg.id, at: 5 });
  assert.equal((await S.transfer('Weg|nm', 'another id', { s: 'sent', id: 'x', at: 5 })), null);
  assert.deepEqual((await S.state()).saved, { 'Haus|nn': 'sent', 'Weg|nm': 'wait' });
  assert.equal((await S.save({ ...haus, tr: 'konut' })).wg.s, 'sent');              // saving twice sends nothing twice
  assert.equal((await S.words())[0].tr, 'ev');
  assert.equal((await S.save({ w: 'Weg', cls: 'nm', tr: 'yol' })).tr, 'yol');        // a missing meaning is filled in
  const id = h.wg.id;
  await S.transfer('Haus|nn', id, { s: 'gone', id, at: 6 });
  const again = await S.again('Haus|nn');
  assert.equal(again.wg.s, 'wait'); assert.notEqual(again.wg.id, id);
  assert.deepEqual(Object.keys((await S.patch('Weg|nm', { note: 'n', wg: 1, k: 'x' }))).includes('note'), true);
  assert.equal(a.data['w:Weg|nm'].k, 'Weg|nm'); assert.equal(a.data['w:Weg|nm'].wg.s, 'wait');
});

test('parallel writes do not lose anything', async () => {
  const S = Z.openStore(area());
  await Promise.all([...Array(40)].map((_, i) => i % 2 ? S.listened(15) : S.save({ w: 'w' + i, cls: 'v', tr: 'x' })));
  assert.equal((await S.words()).length, 20);
  assert.deepEqual((({ l, n }) => [l, n])((await S.days(1))[0]), [300, 20]);
});

test('backup leaves the sign-in out and merges without changing what is there', async () => {
  const a = area(), A = Z.openStore(a), B = Z.openStore(area());
  await A.save({ ...haus, tr: 'konut' }); await A.save({ w: 'laufen', cls: 'v', tr: 'koşmak' }, { de: 'Ich laufe.', form: 'laufe' }); await A.listened(100); await A.known('Weg|nm', 1);
  await a.set({ 'wg:session': { rt: 'secret' }, 'wg:garden': { cards: {} }, 'tr:abc': { l: {} } });
  const file = JSON.parse(JSON.stringify(await A.backup()));
  assert.equal(/secret|wg:|tr:abc/.test(JSON.stringify(file)), false);
  file.data['w:fake'] = { k: 'other', w: 'x', cls: '', ex: [] }; file.data['w:y|v'] = { k: 'y|v', w: 7, cls: 'v', ex: [] };
  await B.save(haus); await B.save({ w: 'Baum', cls: 'nm', tr: 'ağaç' }); await B.listened(500);
  assert.deepEqual(await B.merge(file), { added: 1 });
  const words = Object.fromEntries((await B.words()).map(r => [r.k, r]));
  assert.deepEqual(Object.keys(words).sort(), ['Baum|nm', 'Haus|nn', 'laufen|v']);
  assert.equal(words['Haus|nn'].tr, 'ev'); assert.equal(words['laufen|v'].ex.length, 1); assert.equal(words['laufen|v'].wg.s, 'wait');
  assert.equal((await B.days(1))[0].l, 500); assert.equal((await B.state()).known['Weg|nm'], 1);
  for (const x of [{ cards: [] }, null, [], { app: 'replik' }, { app: 'zeile' }]) await assert.rejects(B.merge(x), /Replik veya Zeile yedeği/);
  // legacy Zeile backup still merges cleanly
  const legacy = { app: 'zeile', version: 1, data: { 'w:Meer|nn': { k: 'Meer|nn', w: 'Meer', cls: 'nn', tr: 'deniz', ex: [], at: 1 } } };
  assert.deepEqual(await B.merge(legacy), { added: 1 });
});

test('replik quotes save, deduplicate, edit, remove, restore and back up without stills', async () => {
  const a = area(), S = Z.openStore(a), PIC = 'data:image/jpeg;base64,' + 'A'.repeat(200);
  const q1 = await S.saveQuote({ de: 'Die Zeit heilt nicht alle Wunden.', tr: 'Zaman her yarayı sarmaz.', title: 'Dark S1E1', url: 'https://www.youtube.com/watch?v=abcdefghijk', t: 94 }, PIC);
  assert.equal(q1.p, 1); assert.ok(a.data['qs:' + q1.id]);
  const q2 = await S.saveQuote({ de: 'Die Zeit heilt nicht alle Wunden.', tr: 'Zaman tüm yaraları sarmaz.', title: 'Dark S1E1', url: 'https://www.youtube.com/watch?v=abcdefghijk', t: 94 });
  assert.equal(q2.id, q1.id); assert.equal((await S.quotes()).length, 1);
  await S.patchQuote(q1.id, { note: 'Harika replik' });
  assert.equal((await S.quotes())[0].note, 'Harika replik');
  const b = await S.backup();
  assert.equal(b.app, 'replik'); assert.equal(b.data['q:' + q1.id].p, undefined); assert.equal(JSON.stringify(b).includes('base64'), false);
  const gone = await S.unsaveQuote(q1.id);
  assert.equal((await S.quotes()).length, 0); assert.equal('qs:' + q1.id in a.data, false);
  await S.restoreQuote(gone);
  assert.equal((await S.quotes()).length, 1); assert.ok(a.data['qs:' + q1.id]);
});

test('translation cache keeps the newest 60 videos, and tidies up only now and then', async () => {
  const a = area(), S = Z.openStore(a);
  for (let i = 0; i < 70; i++) { await S.cache('v' + i, { a: 'x' + i }); await S.settle(); a.data['tr:v' + i].at = i; }
  const left = Object.keys(a.data).filter(k => k.startsWith('tr:'));
  assert.equal(left.length, 60);
  assert.deepEqual([await S.cached('v69'), await S.cached('v0')], [{ a: 'x69' }, {}]);
});

test('the library keeps a text, its Turkish, and gives it back after removing', async () => {
  const a = area(), S = Z.openStore(a), lines = [[0, 2.5, 'Guten Morgen.', ''], [2.5, 5, 'Wie geht es dir?', '']];
  const e = await S.shelve({ id: 'yt1', kind: 'video', title: ' Folge 1 ', by: 'Kanal', url: 'https://www.youtube.com/watch?v=yt1', sec: 5, lines });
  assert.deepEqual([e.n, e.words, e.tr, e.title], [2, 6, 0, 'Folge 1']);
  await S.shelve({ id: 'yt1', tr: { [Z.hash('Wie geht es dir?')]: 'Nasılsın?', [Z.hash('Fremd')]: 'x' } });
  assert.deepEqual((await S.shelved('yt1')).lines, [[0, 2.5, 'Guten Morgen.', ''], [2.5, 5, 'Wie geht es dir?', 'Nasılsın?']]);
  assert.equal((await S.shelf())[0].tr, 0.5);
  await S.shelve({ id: 'yt1', lines: [[0, 2.4, 'Guten Morgen!', 'Günaydın!'], [2.4, 5, 'Wie geht es dir?', '']] });      // cut again: what fits keeps its Turkish
  assert.deepEqual((await S.shelved('yt1')).lines.map(l => l[3]), ['Günaydın!', 'Nasılsın?']);
  assert.equal(await S.shelve({ id: 'nicht da', tr: { a: 'b' } }), null);                                                // Turkish alone makes no text
  const gone = await S.unshelve('yt1');
  assert.deepEqual([(await S.shelf()).length, 'tx:yt1' in a.data], [0, false]);
  await S.shelve(gone);
  assert.deepEqual([(await S.shelf())[0].tr, (await S.shelved('yt1')).title], [1, 'Folge 1']);
  await assert.rejects(S.shelve({ text: 'ohne Kennung' }));
});

test('an address of the extension itself is not kept, and only known fields are', async () => {
  const S = Z.openStore(area());
  await S.shelve({ id: 't', kind: 'böse', title: 'T', url: 'safari-web-extension://ABC/pages/oku.html', text: 'Ein Satz.\r\n\r\n\r\n\r\nNoch einer.', junk: 1 });
  assert.deepEqual((({ kind, url, text, junk }) => ({ kind, url, text, junk }))(await S.shelved('t')), { kind: 'text', url: '', text: 'Ein Satz.\n\nNoch einer.', junk: undefined });
});

test('an own recording keeps every heard word with its time, and lines without words need no Turkish', async () => {
  const S = Z.openStore(area());
  const e = await S.shelve({ id: 'f', kind: 'file', done: 8, sec: 20, heard: [[0, .5, 'Guten'], [.5, 1.004, 'Tag.'], [2, 3], 'x'], lines: [[0, 1, 'Guten Tag.', 'İyi günler.'], [1, 2, '♪', '']] });
  assert.deepEqual([e.tr, e.done, 'heard' in e], [1, 8, false]);
  assert.deepEqual((await S.shelved('f')).heard, [[0, .5, 'Guten'], [.5, 1, 'Tag.']]);
  assert.equal((await S.shelve({ id: 'f', done: 20 })).done, 20); assert.equal((await S.shelved('f')).heard.length, 2);
});

test('old transcripts of videos make room, what the user added never does', async () => {
  const a = area(), S = Z.openStore(a);
  await S.shelve({ id: 'eigen', kind: 'text', text: 'Mein Text.', at: 1 });
  for (let i = 0; i < 205; i++) await S.shelve({ id: 'v' + i, kind: 'video', at: 10 + i, lines: [[0, 1, 'Satz ' + i, '']] });
  const all = await S.shelf();
  assert.deepEqual([all.length, all.filter(x => x.kind === 'video').length, all.some(x => x.id === 'eigen'), all.some(x => x.id === 'v4'), 'tx:v4' in a.data, 'tx:v5' in a.data], [201, 200, true, false, false, true]);
  assert.equal(await S.dropTexts(), 200);
  assert.deepEqual([(await S.shelf()).map(x => x.id), Object.keys(a.data).filter(k => k.startsWith('tx:'))], [['eigen'], ['tx:eigen']]);
});

test('a backup holds the texts the user added, not the transcripts, and adds them only once', async () => {
  const S = Z.openStore(area()), b = area(), T = Z.openStore(b);
  await S.shelve({ id: 'eigen', kind: 'file', title: 'Aufnahme', done: 12, lines: [[0, 2, 'Hallo.', 'Merhaba.']] });
  await S.shelve({ id: 'yt', kind: 'video', lines: [[0, 2, 'Fremdes.', '']] });
  const back = JSON.parse(JSON.stringify(await S.backup()));
  assert.deepEqual(Object.keys(back.data).filter(k => /^tx/.test(k)), ['tx:eigen']);
  back.data['tx:schlecht'] = { id: 'anders', kind: 'text', text: 'x' }; back.data['tx:leer'] = { id: 'leer', kind: 'text' };
  await T.merge(back); await T.merge(back);
  assert.deepEqual((await T.shelf()).map(x => [x.id, x.n, x.done, x.tr]), [['eigen', 1, 12, 1]]);
  assert.deepEqual((await T.shelved('eigen')).lines, [[0, 2, 'Hallo.', 'Merhaba.']]);
});

test('the place in a film or a text is remembered, forgotten with 0, and only the newest stay', async () => {
  const a = area(), S = Z.openStore(a);
  assert.equal(await S.spot('film'), 0);
  assert.equal(await S.spot('film', 61.238), 61.24); assert.equal(await S.spot('film'), 61.24);
  assert.equal(await S.spot('film', 0), 0); assert.deepEqual([await S.spot('film'), a.data.spots], [0, {}]);
  assert.deepEqual([await S.spot(''), await S.spot('__proto__'), await S.spot('constructor'), await S.spot('x', NaN)], [0, 0, 0, 0]);
  for (let i = 0; i < 305; i++) { a.data.spots['f' + i] = [i + 1, i]; }
  await S.spot('neu', 5);
  assert.deepEqual([Object.keys(a.data.spots).length, await S.spot('neu'), await S.spot('f304'), await S.spot('f5')], [300, 5, 305, 0]);
});

test('a recording may have only heard words at first, and remembers its language', async () => {
  const S = await Z.openStore(area());
  const e = await S.shelve({ id: 'film', kind: 'file', title: 'Film', lang: 'en', done: 4, sec: 9, heard: [[0, 1, 'Good'], [1, 2, 'morning.']] });
  assert.deepEqual([e.lang, e.words, e.n, 'from' in e], ['en', 2, 0, false]);
  const l = await S.shelve({ id: 'film', from: 'en', lines: [[0, 2, 'Guten Morgen.', '']] });
  assert.deepEqual([l.lang, l.from, l.n, (await S.shelved('film')).heard.length], ['en', 'en', 1, 2]);
  assert.equal((await S.shelve({ id: 'x', kind: 'file', lang: '<b>', text: 'Hallo.' })).lang, undefined);
});

test('failed grouped word save leaves neither a phantom word, missing known answer, picture nor daily count', async () => {
  const a = area(), S = Z.openStore(a), set = a.set;
  await S.settings({ scenes: true });
  await S.known('Haus|nn', 1);
  a.set = async values => {
    if ('w:Haus|nn' in values) {
      assert.deepEqual(Object.keys(values).sort(), ['days:' + Z.day().slice(0, 7), 'known', 'sc:Haus|nn', 'w:Haus|nn']);
      throw new Error('Quota exceeded');
    }
    await set(values);
  };
  const save = S.save(haus, { de: 'Das Haus.' }, 'data:image/png;base64,YQ==');
  const seen = S.state();
  await assert.rejects(save, { kind: 'quota' });
  assert.equal((await seen).known['Haus|nn'], 1);
  assert.equal((await S.words()).length, 0);
  assert.equal((await S.days(1))[0].n, 0);
  assert.equal(a.data['sc:Haus|nn'], undefined);
  a.set = set;
  await S.save(haus);
  assert.equal((await S.words()).length, 1);
});

test('explicit saves do not evict existing stills or quotes at capacity', async () => {
  const data = {};
  for (let i = 0; i < 600; i++) data['sc:' + i] = { p: 'data:image/png;base64,YQ==', at: i };
  for (let i = 0; i < 300; i++) data['q:' + i] = { id: String(i), de: 'Alt ' + i, at: i };
  const a = area(data), S = Z.openStore(a);
  await S.settings({ scenes: true });
  await assert.rejects(S.save(haus, { de: 'Das Haus.' }, 'data:image/png;base64,YQ=='), { kind: 'quota' });
  await assert.rejects(S.saveQuote({ de: 'Neu.' }), { kind: 'quota' });
  assert.equal((await S.quotes()).length, 300);
  assert.ok(a.data['sc:0']);
  await S.save(haus); // retry without a scene
  assert.equal((await S.words()).length, 1);
});

test('damaged rows stay in the backup, missing library index entries recover, and failed deletion stays visible', async () => {
  const data = { 'w:Haus|nn': null, 'q:broken': null, 'tx:recording': {
    id: 'recording', kind: 'file', at: 3, heard: [[1, 2, 'Grüße']], lang: 'de' } };
  const a = area(data), S = Z.openStore(a);
  assert.match((await S.state()).storageWarning, /hasarlı/);
  await assert.rejects(S.save(haus), /hasarlı/);
  assert.equal((await S.shelf())[0].id, 'recording');
  a.remove = async () => { throw new Error('write failed'); };
  await assert.rejects(S.unshelve('recording'), /write failed/);
  assert.equal((await S.shelf()).length, 1);
  const b = await S.backup(), restored = Z.openStore(area());
  assert.equal(b.data['w:Haus|nn'], null);
  await restored.merge(b);
  assert.deepEqual((await restored.shelved('recording')).heard, [[1, 2, 'Grüße']]);
});

test('Undo does not replace a newly saved word from a different tab', async () => {
  const S = Z.openStore(area());
  await S.save(haus, { de: 'Alt.' });
  const old = await S.unsave('Haus|nn');
  await S.save(haus, { de: 'Neu.' });
  await assert.rejects(S.restore(old), /değişti/);
  assert.equal((await S.words())[0].ex[0].de, 'Neu.');
});

test('imports the actual legacy backup envelopes and saved record fields', async () => {
  const S = Z.openStore(area());
  // store.js at 7dc1244 (1.8.0), v2 (2.0.0), f9fafd3 (3.3.0). A 1.8 row may predate wg.
  const v18 = { app: 'zeile', version: 1, at: '2026-01-01', data: { 'w:Haus|nn': {
    k: 'Haus|nn', w: 'Haus', cls: 'nn', tr: 'ev', at: 1, ex: [{ de: 'Das Haus.', form: 'Haus', at: 1 }] } } };
  const v20 = { app: 'zeile', version: 1, at: '2026-01-02', data: { 'w:Weg|nm': {
    k: 'Weg|nm', w: 'Weg', cls: 'nm', tr: 'yol', at: 2, ex: [{ de: 'Der Weg.', p: 1, at: 2 }],
    wg: { s: 'sent', id: 'legacy', at: 2 } }, settings: { sites: { 'example.org': 'off' } } } };
  const v33 = { app: 'replik', version: 2, at: '2026-01-03', data: {
    'q:abcd-m3': { id: 'abcd-m3', de: 'Grüß dich!', tr: 'Selam!', title: '', channel: '', url: '', at: 3 } } };
  for (const b of [v18, v20, v33]) await S.merge(b);
  assert.equal((await S.state()).saved['Haus|nn'], 'wait');
  assert.equal((await S.state()).saved['Weg|nm'], 'sent');
  assert.equal((await S.state()).settings.sites['example.org'], 'off');
  assert.equal((await S.quotes())[0].de, 'Grüß dich!');
});

test('a backup into an empty store gives the same data again', async () => {
  const a = area(), S = Z.openStore(a), b = area(), T = Z.openStore(b);
  await S.save({ ...haus, note: 'satır 1\nsatır 2; "tırnak"', en: 'house' }, { de: 'Das Haus ist alt.', form: 'Haus', url: 'https://www.youtube.com/watch?v=x', t: 12.7, title: 'Ein Film', tr: 'Ev eski.' });
  await S.save({ w: 'Tür', cls: 'nf', tr: '' }, { de: 'Die Tür.', form: 'Tür' });
  await S.known('Weg|nm', 1); await S.known('Zug|nm', 0);
  await S.met([{ k: 'Haus|nn', n: 3, title: 'Anderer Film', url: 'https://www.youtube.com/watch?v=y', t: 40 }]);
  await S.saveQuote({ de: 'Grüß dich!', tr: 'Selam!', title: 'Film', note: 'güzel', t: 7 });
  await S.video({ id: 'x', url: 'https://www.youtube.com/watch?v=x', title: 'Ein Film', sec: 90 });
  await S.spot('film:1', 61.2); await S.settings({ goal: 35, theme: 'dark' }); await S.site('example.org', 'off');
  await S.shelve({ id: 'eigen', kind: 'file', title: 'Aufnahme', done: 12, lines: [[0, 2, 'Hallo.', 'Merhaba.']] });
  const first = JSON.parse(JSON.stringify(await S.backup()));
  assert.deepEqual(await T.merge(first), { added: 2 });
  const again = JSON.parse(JSON.stringify(await Z.openStore(b).backup()));
  delete first.at; delete again.at;
  assert.deepEqual(again, first);
  await T.merge(first);                                          // the same file twice adds nothing
  const third = await T.backup(); delete third.at;
  assert.deepEqual(JSON.parse(JSON.stringify(third)), first);
});

test('a damaged or foreign file is turned away or cleaned, and nothing here changes', async () => {
  const a = area(), S = Z.openStore(a);
  await S.save(haus, { de: 'Das Haus.', form: 'Haus' });
  const before = JSON.stringify(a.data);
  for (const x of [undefined, 'text', 5, { app: 'anki', data: {} }, { app: 'replik', data: [] }, { app: 'replik', data: 'x' }]) await assert.rejects(S.merge(x), /yedeği değil/);
  assert.equal(JSON.stringify(a.data), before);
  const r = await S.merge({ app: 'replik', version: 2, data: { 'w:Weg|nm': { k: 'Weg|nm', w: 'Weg', cls: 'nm', tr: { x: 1 }, ex: [null, 'a', { de: 5 }] }, 'w:Zug|nm': null, 'q:x': [], known: 'nein', vids: 'x', spots: { a: 'b', c: [NaN, 1] }, settings: [] } });
  assert.deepEqual(r, { added: 1 });
  const weg = a.data['w:Weg|nm'];
  assert.deepEqual([weg.tr, weg.ex, a.data.spots, a.data.vids], [undefined, [], undefined, undefined]);
});
