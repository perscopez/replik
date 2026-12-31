const test = require('node:test'), assert = require('node:assert/strict');
const { Z, area } = require('./helpers.cjs');
const PIC = 'data:image/jpeg;base64,' + 'A'.repeat(4000), haus = { w: 'Haus', cls: 'nn', tr: 'ev' };
const at = (de, x) => ({ de, title: 'Film', url: 'https://example.org/f', t: 12, ...x });

/** stand-in that also lists names and says when everything was read at once */
function listing(data) {
  const a = area(data), get = a.get;
  a.reads = []; a.getKeys = async () => Object.keys(a.data);
  a.get = k => { a.reads.push(k == null ? '*' : [].concat(k)); return get(k); };
  return a;
}

test('a still belongs to one sentence and leaves with the word', async () => {
  const a = listing(), S = Z.openStore(a);
  let r = await S.save(haus, at('Das Haus ist alt.'), PIC);
  assert.equal(r.ex[0].p, 1);
  assert.equal(a.data['sc:Haus|nn'].p, PIC);
  r = await S.save(haus, at('Mein Haus brennt.'), PIC + 'BBBB');
  assert.deepEqual(r.ex.map(x => x.p), [1, undefined]);
  assert.equal(a.data['sc:Haus|nn'].p, PIC + 'BBBB');
  r = await S.save(haus, at('Ein Haus ohne Bild.'));
  assert.deepEqual(r.ex.map(x => x.p), [undefined, 1, undefined], 'a sentence without a still does not take the picture over');
  const gone = await S.unsave('Haus|nn');
  assert.ok(!('sc:Haus|nn' in a.data));
  await S.restore(gone);
  assert.equal(a.data['sc:Haus|nn'].p, PIC + 'BBBB', '"Geri al" brings the still back');
  await S.patch('Haus|nn', { ex: r.ex.filter(x => !x.p) });
  assert.ok(!('sc:Haus|nn' in a.data), 'no sentence, no still');
});

test('stills can be switched off, only pictures are taken, and all can be dropped', async () => {
  const a = listing(), S = Z.openStore(a);
  await S.save(haus, at('Das Haus ist alt.'), 'https://example.org/x.jpg');
  assert.ok(!('sc:Haus|nn' in a.data));
  await S.settings({ scenes: false });
  await S.save(haus, at('Das Haus ist neu.'), PIC); await S.video({ id: 'v1', title: 'A', p: PIC });
  assert.deepEqual(Object.keys(a.data).filter(k => /^(sc|pv):/.test(k)), []);
  await S.settings({ scenes: true });
  await S.save(haus, at('Das Haus ist hell.'), PIC); await S.video({ id: 'v1', p: PIC });
  assert.ok(a.data['pv:v1'] && !('p' in a.data.vids[0]), 'the list of videos stays small');
  assert.equal(await S.dropPics(), 2);
  assert.ok(a.data['w:Haus|nn'].ex.every(x => !x.p));
});

test('the still of a video leaves with the video', async () => {
  const a = listing(), S = Z.openStore(a);
  for (let i = 0; i < 33; i++) await S.video({ id: 'v' + i, p: PIC });
  assert.deepEqual([a.data.vids.length, Object.keys(a.data).filter(k => k.startsWith('pv:')).length], [30, 30]);
  assert.ok(!('pv:v0' in a.data) && 'pv:v32' in a.data);
});

test('opening the store never reads stills or translations', async () => {
  const a = listing({ 'w:Haus|nn': { k: 'Haus|nn', w: 'Haus', cls: 'nn', ex: [], at: 1, wg: { s: 'sent', id: 'x' } }, 'sc:Haus|nn': { p: PIC, at: 1 }, 'tr:v1': { at: 1, l: { a: 'b' } }, 'pv:v1': { p: PIC, at: 1 } }), S = Z.openStore(a);
  assert.equal((await S.words()).length, 1);
  await S.backup();
  assert.ok(a.reads.every(r => r !== '*' && r.every(k => !/^(sc|tr|pv):/.test(k))), JSON.stringify(a.reads));
});

test('translated lines are written together', async () => {
  const a = listing(), S = Z.openStore(a);
  let n = 0; const set = a.set; a.set = o => { if (Object.keys(o).some(k => k.startsWith('tr:'))) n++; return set(o); };
  for (let i = 0; i < 20; i++) { await S.cache('v1', { ['h' + i]: 't' + i }); assert.equal((await S.cached('v1'))['h' + i], 't' + i); }
  assert.equal(n, 0);
  await S.settle();
  assert.deepEqual([n, Object.keys(a.data['tr:v1'].l).length], [1, 20]);
  for (let i = 0; i < 1500; i++) await S.cache('v2', { ['h' + i]: 'x' });
  await S.settle();
  assert.equal(Object.keys(a.data['tr:v2'].l).length, 1500);
  assert.ok(n < 80, n + ' writes for 1500 sentences');
});

test('meetings are counted, with the last place, and only for saved words', async () => {
  const a = listing(), S = Z.openStore(a);
  await S.save(haus, at('Das Haus ist alt.'));
  assert.equal(await S.met([{ k: 'Haus|nn', n: 2, title: 'Film 2', url: 'https://example.org/2', t: 7 }, { k: 'Maus|nn', n: 1 }]), 1);
  await S.met([{ k: 'Haus|nn', n: 1, title: 'Film 3', url: 'https://example.org/3', t: 9 }]);
  const r = a.data['w:Haus|nn'];
  assert.deepEqual([r.met, r.last.title, r.last.t, r.wg.s], [3, 'Film 3', 9, 'wait']);
});

test('the line a word was saved from is not a new meeting', async () => {
  const a = listing(), S = Z.openStore(a);
  await S.save(haus, at('Das Haus brennt.'));
  assert.equal(await S.met([{ k: 'Haus|nn', title: 'Film', url: 'https://example.org/f', t: 14 }]), 0);
  assert.equal(await S.met([{ k: 'Haus|nn', title: 'Film', url: 'https://example.org/f', t: 300 }]), 1);
  assert.equal(a.data['w:Haus|nn'].met, 1);
});

test('answers about web sites and chosen subtitles', async () => {
  const a = listing(), S = Z.openStore(a);
  await S.site('www.Example.org', 'always'); await S.site('b.example', 'off'); await S.site('b.example', null); await S.site('kein host', 'off');
  assert.deepEqual((await S.state()).settings.sites, { 'example.org': 'always' });
  assert.deepEqual(Z.DEFAULTS.sites, {}, 'the defaults are not touched');
  await S.settings({ sites: { x: 'off' } });
  assert.deepEqual(a.data.settings.sites, { 'example.org': 'always' });
  await S.pick('v1', { id: 't2', name: 'Sürüm 2' }); await S.pick('v1', { off: -1.5 });
  const { at: _, ...v } = await S.picked('v1');
  assert.deepEqual(v, { id: 't2', name: 'Sürüm 2', off: -1.5 });
  await S.pick('v1', null);
  assert.equal(await S.picked('v1'), null);
});

test('a backup brings settings back where nothing was changed, and carries no stills', async () => {
  const a = listing(), S = Z.openStore(a);
  await S.save(haus, at('Das Haus ist alt.'), PIC); await S.settings({ size: 1.3, goal: 40 }); await S.site('example.org', 'off');
  const b = JSON.parse(JSON.stringify(await S.backup()));
  assert.ok(!JSON.stringify(b).includes('base64'));
  const c = listing(), T = Z.openStore(c);
  await T.settings({ goal: 10 });
  assert.equal((await T.merge(b)).added, 1);
  const s = (await T.state()).settings;
  assert.deepEqual([s.size, s.goal, s.sites], [1.3, 10, { 'example.org': 'off' }]);
  assert.ok(c.data['w:Haus|nn'].ex.every(x => !('p' in x)));
});
