const test = require('node:test'), assert = require('node:assert/strict');
const { Z, area } = require('./helpers.cjs'), cloud = require('./cloud.cjs');
const haus = { w: 'Haus', cls: 'nn', tr: 'ev', pl: ['Häuser'], q: 'to' }, laufen = { w: 'laufen', cls: 'v', tr: 'koşmak', q: 'o' };

/** a fresh Zeile with its own storage in front of a server; clock.t moves both */
async function start({ login = true, words = [], ...more } = {}) {
  const clock = { t: Date.parse('2026-12-20T10:00:00Z') }, now = () => clock.t, C = cloud({ now, ...more }), a = area();
  for (const [id, body, x] of words) C.put(id, body, x);
  const open = () => { const S = Z.openStore(a); return { S, W: Z.openWortgarten({ config: async () => ({ url: 'https://test.supabase.co', key: 'sb_publishable_test' }), store: S, area: a, fetch: C.fetch, now }) }; };
  const o = { C, a, clock, open, ...open() };
  if (login) await o.W.signIn('ben@ornek.de', 'geheim123');
  o.rec = async k => (await o.S.words()).find(r => r.k === k);
  o.at = async k => (await o.rec(k)).wg.s;
  return o;
}
const german = (word, more) => ({ word, article: '', plural: '', meaning: 'x', example: '', translation: '', note: '', partOfSpeech: '', reviews: 0, interval: 0, due: 0, created: 1, ...more });

test('sign-in: wrong password, right password, waiting words go along, the password is not kept', async () => {
  const { C, S, W, a } = await start({ login: false });
  await S.save(haus);
  await W.flush();
  assert.equal((await W.state()).problem.kind, 'signin'); assert.equal((await W.state()).waiting, 1); assert.equal(C.log.length, 0);
  await assert.rejects(W.signIn('ben@ornek.de', 'falsch'), e => e.kind === 'input' && /hatalı/.test(e.message));
  await assert.rejects(W.signIn('ben', 'x'), e => e.kind === 'input');
  const st = await W.signIn(' ben@ornek.de ', 'geheim123');
  assert.deepEqual([st.on, st.email, st.cards, st.waiting, st.problem], [true, 'ben@ornek.de', 1, 0, null]);
  assert.deepEqual(C.cards().map(c => [c.word, c.article, c.meaning, c.reviews, c.due]), [['Haus', 'das', 'ev', 0, 0]]);
  assert.equal(JSON.stringify(a.data).includes('geheim123'), false);
  await W.signOut();
  assert.equal('wg:session' in a.data, false); assert.equal('wg:garden' in a.data, false);
  assert.equal((await S.words()).length, 1); assert.equal(C.cards().length, 1);
});

test('sign-in by code, and an unconfirmed address', async () => {
  const { C, W } = await start({ login: false });
  await assert.rejects(W.sendCode('jemand@anders.de'), e => /hesabı bulunamadı/.test(e.message));
  assert.equal(await W.sendCode('ben@ornek.de'), true);
  await assert.rejects(W.verifyCode('ben@ornek.de', '999999'), e => /Kod hatalı/.test(e.message));
  assert.equal((await W.verifyCode('ben@ornek.de', '123 456')).on, true);
  assert.equal(C.count(/verify/), 2);
  const u = await start({ login: false, confirmed: false });
  await assert.rejects(u.W.signIn('ben@ornek.de', 'geheim123'), e => /doğrulanmamış/.test(e.message));
  assert.equal((await u.W.state()).on, false);
});

test('a saved word is written once, with a card Wortgarten can use', async () => {
  const { C, S, W, rec } = await start();
  await S.save(haus, { de: 'Das Haus ist alt.', form: 'Haus', tr: 'Ev eski.', title: 'Film', url: 'https://www.youtube.com/watch?v=abcdefghijk', t: 83.2 });
  await W.flush(); await W.flush(); await S.save(haus); await W.flush();
  assert.equal(C.count(/commit/), 1);
  const [c] = C.cards();
  assert.equal(c.id, (await rec('Haus|nn')).wg.id); assert.equal(c.example, 'Das Haus ist alt.'); assert.equal(c.translation, 'Ev eski.'); assert.match(c.note, /youtu\.be\/abcdefghijk\?t=83/);
  assert.equal((await W.find('Haus', 'nn')).id, c.id);
});

test('a word that is already in Wortgarten stays as it is there', async () => {
  const old = german('das Haus', { article: 'das', partOfSpeech: 'noun', meaning: 'konut', reviews: 9, interval: 40 });
  const o = await start({ words: [['pack-1', old], ['w2', german('sich beeilen', { partOfSpeech: 'verb', meaning: 'acele etmek' })], ['w3', german('ging', { partOfSpeech: 'verb', inflections: { lemma: 'gehen' } })]] });
  const before = JSON.stringify([...o.C.items]);
  await o.S.save(haus); await o.S.save({ w: 'beeilen', cls: 'v', tr: 'acele etmek', rx: 1 }); await o.S.save({ w: 'gehen', cls: 'v', tr: 'gitmek' });
  await o.W.flush();
  assert.equal(JSON.stringify([...o.C.items]), before); assert.equal(o.C.count(/commit/), 0);
  assert.deepEqual([await o.at('Haus|nn'), await o.at('beeilen|v'), await o.at('gehen|v')], ['have', 'have', 'have']);
  const f = await o.W.find('Haus', 'nn');
  assert.deepEqual([f.meaning, f.level], ['konut', 2]);
});

test('same spelling, another word: both may be there', async () => {
  const o = await start({ words: [['w1', german('See', { article: 'der', partOfSpeech: 'noun', meaning: 'göl' })], ['w2', german('laut', { partOfSpeech: 'adjective', meaning: 'yüksek sesli' })]] });
  await o.S.save({ w: 'See', cls: 'nf', tr: 'deniz' }); await o.S.save({ w: 'laut', cls: 'r', tr: '-e göre' });
  await o.W.flush();
  assert.deepEqual([await o.at('See|nf'), await o.at('laut|r')], ['sent', 'sent']); assert.equal(o.C.cards().length, 4);
});

test('no connection: the word waits and goes out later', async () => {
  const { C, S, W, at } = await start();
  C.down = true;
  await S.save(haus); await W.flush();
  assert.equal(await at('Haus|nn'), 'wait'); assert.equal((await W.state()).problem.kind, 'offline');
  C.down = false;
  await W.flush();
  assert.equal(await at('Haus|nn'), 'sent'); assert.equal((await W.state()).problem, null); assert.equal(C.cards().length, 1);
});

test('the answer gets lost: no second card, also after a restart', async () => {
  const o = await start();
  o.C.loseAnswer = true;
  await o.S.save(haus); await o.W.flush();
  assert.equal(await o.at('Haus|nn'), 'wait'); assert.equal((await o.rec('Haus|nn')).wg.tried, 1); assert.equal(o.C.cards().length, 1);
  const p = o.open();
  await p.W.flush();
  assert.equal((await p.S.words())[0].wg.s, 'sent'); assert.equal(o.C.cards().length, 1);
});

test('tokens: one renewal for parallel calls; a refused one signs out and keeps the words', async () => {
  const { C, S, W, a, clock, at } = await start();
  clock.t += 2 * 36e5;
  await S.save(haus);
  await Promise.all([W.flush(), W.refresh(), W.flush(), W.refresh()]);
  assert.equal(C.count(/refresh_token/), 1); assert.equal(await at('Haus|nn'), 'sent');
  C.access.clear();                                                                     // revoked early: noticed by the 401
  await W.refresh(); assert.equal(C.count(/refresh_token/), 2); assert.equal((await W.state()).problem, null);
  C.access.clear(); C.refresh.clear();
  await S.save(laufen); await W.flush();
  const st = await W.state();
  assert.deepEqual([st.on, st.email, st.problem.kind, st.waiting], [false, 'ben@ornek.de', 'signin', 1]);
  assert.equal(a.data['wg:session'].rt, undefined); assert.ok(a.data['wg:garden']);
  assert.deepEqual([(await W.signIn('ben@ornek.de', 'geheim123')).waiting, await at('laufen|v')], [0, 'sent']);
});

test('taking a word back removes its card, but not once it was studied', async () => {
  const { C, S, W, rec } = await start();
  await S.save(haus); await S.save(laufen); await S.save({ w: 'Weg', cls: 'nm', tr: 'yol' }); await W.flush();
  const ids = Object.fromEntries((await S.words()).map(r => [r.k, r.wg.id]));
  C.change(ids['laufen|v'], { reviews: 1, interval: 1 });                                // studied on the phone
  C.change(ids['Weg|nm'], { sourcesVersion: 7, example: 'Der Weg ist weit.' });          // filled in by the app
  for (const k of Object.keys(ids)) await W.undo(k);
  await W.flush();
  assert.deepEqual(C.cards().map(c => c.word), ['laufen']);
  assert.equal(C.items.get('card:' + ids['Haus|nn']).deleted, true);
  assert.equal((await S.words()).length, 0); assert.equal(await W.find('Haus', 'nn'), null); assert.ok(await W.find('laufen', 'v'));
  assert.equal(await rec('Haus|nn'), undefined);
});

test('undo of the undo: before and after the card has left', async () => {
  const { C, S, W, at } = await start();
  await S.save(haus); await W.flush();
  let r = await W.undo('Haus|nn');
  await W.redo(r); await W.flush();
  assert.equal(await at('Haus|nn'), 'sent'); assert.equal(C.cards().length, 1); assert.equal(C.items.size, 1);
  r = structuredClone(await W.undo('Haus|nn')); await W.flush();
  assert.equal(C.cards().length, 0);
  await W.redo(r); await W.flush();
  assert.equal(await at('Haus|nn'), 'sent'); assert.equal(C.cards().length, 1); assert.notEqual(C.cards()[0].id, r.wg.id);
});

test('taking back during the transfer leaves nothing behind', async () => {
  for (const late of [0, 1, 2, 3, 4, 6, 8, 12, 20, 40]) {
    const { C, S, W } = await start();
    await S.save(haus);
    const run = W.flush();
    for (let i = 0; i < late; i++) await null;
    await W.undo('Haus|nn');
    await run; await W.flush();
    assert.equal(C.cards().length, 0, 'after ' + late + ' steps');
  }
});

test('a word without a Turkish meaning waits for one', async () => {
  const { C, S, W, at } = await start();
  await S.save({ w: 'Zuversicht', cls: 'nf', en: 'confidence' }); await W.flush();
  assert.deepEqual([await at('Zuversicht|nf'), C.cards().length, (await W.state()).missing], ['wait', 0, 1]);
  await S.patch('Zuversicht|nf', { tr: 'güven' }); await W.flush();
  assert.deepEqual([await at('Zuversicht|nf'), C.cards()[0].meaning], ['sent', 'güven']);
});

test('deleted in Wortgarten: shown, and added again only on request', async () => {
  const { C, S, W, at } = await start();
  await S.save(haus); await W.flush();
  C.drop((await S.words())[0].wg.id);
  await W.refresh(); await W.flush();
  assert.equal(await at('Haus|nn'), 'gone'); assert.equal(C.cards().length, 0);
  await S.again('Haus|nn'); await W.flush();
  assert.equal(await at('Haus|nn'), 'sent'); assert.equal(C.cards().length, 1);
});

test('an empty answer does not wipe the list', async () => {
  const { C, S, W, at } = await start();
  await S.save(haus); await W.flush();
  C.blind = true;
  await W.refresh({ all: true });
  assert.equal(await at('Haus|nn'), 'sent'); assert.equal((await W.state()).cards, 1); assert.equal((await W.state()).problem.kind, 'server');
  C.blind = false;
  await W.refresh({ all: true });
  assert.equal((await W.state()).problem, null);
});

test('one refused word does not hold up the others', async () => {
  const { C, S, W, at, rec } = await start();
  C.refuse = /^laufen$/;
  for (const d of [haus, laufen, { w: 'Weg', cls: 'nm', tr: 'yol' }]) await S.save(d);
  await W.flush();
  assert.deepEqual([await at('Haus|nn'), await at('laufen|v'), await at('Weg|nm')], ['sent', 'wait', 'sent']);
  assert.match((await rec('laufen|v')).wg.err, /Refused/);
});

test('many words and a long list', async () => {
  const words = [...Array(1230)].map((_, i) => ['pack-' + i, german('wort' + i, { partOfSpeech: 'verb', reviews: i % 3, interval: i % 3 * 20 })]);
  const { C, S, W } = await start({ words });
  assert.equal((await W.state()).cards, 1230);
  for (let i = 1200; i < 1330; i++) await S.save({ w: 'wort' + i, cls: 'v', tr: 'x' });
  await W.flush();
  const n = s => S.words().then(w => w.filter(r => r.wg.s === s).length);
  assert.deepEqual([await n('have'), await n('sent'), C.cards().length], [30, 100, 1330]);
  const m = await W.marks();
  assert.deepEqual([m.wort1, m.wort2, m.wort3, m.wort1300].map(x => x && x[0][2]), [1, 2, undefined, 1]);
});

test('only what changed is read again', async () => {
  const { C, W, clock } = await start({ words: [['w1', german('alt')], ['w2', german('neu')]] });
  clock.t += 36e5;
  C.change('w2', { reviews: 3, interval: 30 }); C.put('w3', german('drei')); C.drop('w1');
  await W.refresh();
  assert.deepEqual([await W.find('alt', 'a'), (await W.find('neu', 'a')).level, (await W.find('drei', 'u')).id, (await W.state()).cards], [null, 2, 'w3', 2]);
  const n = C.log.length;
  await W.refresh({ older: 3e5 });
  assert.equal(C.log.length, n);
});

test('what is in Wortgarten counts in the subtitles', async () => {
  const { S, W } = await start({ words: [['w1', german('Zuversicht', { article: 'die', partOfSpeech: 'noun', reviews: 4, interval: 30 })], ['w2', german('Verzicht', { article: 'der', partOfSpeech: 'noun' })], ['pack-7', german('Vernunft', { article: 'die', partOfSpeech: 'noun' })]] });
  const st = { ...await S.state(), garden: await W.marks() };
  assert.deepEqual([['Zuversicht', 'nf'], ['Verzicht', 'nm'], ['Vernunft', 'nf']].map(([w, c]) => Z.status(st, w, c, 9000)), ['known', 'saved', 'new']);
});

test('offline and stalled cloud requests keep the same local card waiting', async () => {
  for (const fetch of [
    () => Promise.reject(new TypeError('offline')),
    () => new Promise(() => {}),
    () => ({ ok: true, text: () => new Promise(() => {}) })
  ]) {
    const a = area({ 'wg:session': { at: 'fixture', rt: 'fixture', exp: Date.now() + 3600000, uid: 'fixture' } });
    const S = Z.openStore(a), W = Z.openWortgarten({ config: () => ({ url: 'https://fixture.example', key: 'fixture' }), store: S, area: a, fetch, patience: 20 });
    const r = await S.save(haus);
    await W.flush();
    const state = await W.state(), [kept] = await S.words();
    assert.equal(state.problem.kind, 'offline');
    assert.equal(state.pending, true);
    assert.deepEqual(kept.wg, r.wg);
  }
});

test('a failed withdrawal write or failed local remove leaves the card and its word intact', async () => {
  const { C, S, W, a } = await start();
  await S.save(haus); await W.flush();
  const set = a.set, remove = a.remove;
  a.set = async o => { if ('wg:drop' in o) throw new Error('fixture: quota'); return set(o); };
  await assert.rejects(W.undo('Haus|nn'));
  assert.equal((await S.words()).length, 1);
  a.set = set;
  a.remove = async () => { throw new Error('fixture: interrupted'); };
  await assert.rejects(W.undo('Haus|nn'));
  a.remove = remove;
  await W.flush();
  assert.equal((await S.words()).length, 1);
  assert.equal(C.cards().length, 1);
});

test('another account: every word goes there, nothing is called deleted, going back doubles nothing', async () => {
  const one = cloud({}), two = cloud({});
  two.user.id = '99999999-2222-4333-8444-555555555555';
  let at = one;
  const a = area(), S = Z.openStore(a);
  const W = Z.openWortgarten({ config: async () => ({ url: 'https://test.supabase.co', key: 'sb_publishable_test' }), store: S, area: a, fetch: (u, o) => at.fetch(u, o) });
  one.put('pack-7', german('Vernunft', { article: 'die', partOfSpeech: 'noun' }));
  const enter = async c => { await W.signOut(); at = c; return W.signIn('ben@ornek.de', 'geheim123'); };
  await enter(one);
  for (const d of [haus, laufen, { w: 'Vernunft', cls: 'nf', tr: 'akıl' }]) await S.save(d);
  await W.flush();
  await enter(two);
  assert.deepEqual((await S.words()).map(r => r.wg.s), ['sent', 'sent', 'sent']);
  assert.deepEqual(two.cards().map(c => c.word).sort(), ['Haus', 'Vernunft', 'laufen']);
  assert.ok(!two.cards().some(c => c.id.startsWith('pack-')));
  await enter(one);
  await W.refresh();
  assert.deepEqual((await S.words()).map(r => r.wg.s).filter(s => s === 'gone' || s === 'wait'), []);
  assert.deepEqual([one.cards().length, two.cards().length], [3, 3]);
});

test('a session that ended is said so until the next sign-in, also after a restart', async () => {
  const { C, S, W, a, open } = await start();
  C.refresh.clear(); C.access.clear();
  await S.save(haus);
  await W.flush();
  assert.deepEqual([(await W.state()).on, (await W.state()).ended, (await W.state()).waiting], [false, true, 1]);
  const again = open().W;
  assert.equal((await again.state()).ended, true);
  const st = await again.signIn('ben@ornek.de', 'geheim123');
  assert.deepEqual([st.on, st.ended, st.waiting, C.cards().length], [true, false, 0, 1]);
  await again.signOut();
  assert.equal((await again.state()).ended, false);
});

test('redo after a lost withdrawal reply and restart reconciles the tombstone before sending again', async () => {
  const { C, S, W, open, a } = await start();
  await S.save(haus); await W.flush();
  const r = structuredClone(await W.undo('Haus|nn'));
  C.loseAnswer = true; await W.flush();
  assert.equal(C.cards().length, 0);
  assert.ok(a.data['wg:drop'][r.wg.id]);
  const restarted = open();
  await restarted.W.redo(r);
  C.down = true; await restarted.W.flush();
  assert.equal((await restarted.W.state()).pending, true);
  C.down = false;
  const next = open();
  await next.W.flush(); await next.W.flush();
  const [restored] = await next.S.words();
  assert.equal(restored.wg.s, 'sent');
  assert.notEqual(restored.wg.id, r.wg.id);
  assert.deepEqual(C.cards().map(c => c.id), [restored.wg.id]);
  assert.equal((await next.W.state()).pending, false);
});

test('a successful but incomplete withdrawal result stays queued across restarts', async () => {
  const { S, W, C, open, a } = await start();
  await S.save(haus); await W.flush();
  const r = await W.undo('Haus|nn'), fetch = C.fetch;
  C.fetch = (u, o) => u.includes('sync_commit') ? new Response('[]') : fetch(u, o);
  const incomplete = open();
  await incomplete.W.flush();
  assert.ok(a.data['wg:drop'][r.wg.id]);
  assert.equal((await incomplete.W.state()).pending, true);
  assert.equal(C.cards().length, 1);
  C.fetch = fetch;
  const next = open();
  await next.W.flush();
  assert.equal(C.cards().length, 0);
  assert.equal((await next.W.state()).pending, false);
});

test('an empty wortgarten config object reports ready: false', async () => {
  const a = area(), S = Z.openStore(a);
  const W = Z.openWortgarten({ config: async () => ({}), store: S, area: a });
  assert.equal((await W.state()).ready, false);
});
