'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { background, frame, vtt } = require('./world.cjs');

const LIST = { subtitles: [{ id: '1', lang: 'ger', url: 'https://subs5.strem.io/de/1.srt' }] };
test('no connection is not "no subtitles": it is said, not kept, and the next try finds them', async () => {
  let up = false;
  const b = background({ web: h => { if (!up) throw new TypeError('Load failed'); return h.includes('opensubtitles') ? LIST : null; } });
  const meta = { imdb: 'tt1375666', type: 'movie', title: 'Inception', url: 'https://www.example.org/film/x' };
  const a = await b.ask('extSubs', { meta });
  assert.deepEqual([a.ok, a.net, a.tracks.length], [false, true, 0]);
  up = true;
  const c = await b.ask('extSubs', { meta });
  assert.deepEqual([c.ok, !!c.net, c.tracks.length], [true, false, 1]);
});
test('a service that is there and has nothing: none, and it is asked once', async () => {
  const b = background({ web: h => h.includes('opensubtitles') ? { subtitles: [] } : null }), meta = { imdb: 'tt1375666', type: 'movie', title: 'Inception' };
  const go = async () => { const r = await b.ask('extSubs', { meta }); assert.deepEqual([r.ok, !!r.net], [false, false]); return b.asked.length; };
  assert.equal(await go(), await go());
});
test('an overloaded service (429, 503) counts as no connection', async () => {
  const b = background({ web: () => new Response('', { status: 503 }) });
  assert.equal((await b.ask('extSubs', { meta: { title: 'Inception', type: 'movie' } })).net, true);
});
test('the player says "Bağlantı kurulamadı.", and trying again asks again', async () => {
  let up = false, n = 0;
  const f = await frame({
    title: 'Inception (2010)', ops: {
      extSubs: () => { n++; return up ? { ok: true, tracks: [{ id: 'ext:1', lang: 'de', name: 'x', ext: true, kind: '', url: 'https://subs5.strem.io/de/1.srt' }] } : { ok: false, tracks: [], net: true }; },
      fetchSub: () => ({ text: vtt([[1, 'Guten Morgen, wie geht es dir heute?'], [5, 'Mir geht es gut, danke der Nachfrage.']]) }), translate: () => ({ tr: {}, native: false })
    }
  });
  assert.equal((await f.full('none')).kindErr, 'ask');
  assert.equal(n, 0);
  f.say({ kind: 'search', query: '' });
  const m = await f.full('err');
  assert.deepEqual([m.kindErr, m.err, n], ['net', 'Bağlantı kurulamadı.', 1]);
  up = true; f.say({ kind: 'retry' });
  assert.equal((await f.full('ok')).units.length, 2);
  assert.equal(n, 2);
  f.end();
});

test('exact title, release year and plausible runtime beat fuzzy or unrelated candidates; ambiguous titles do not auto-pick', async () => {
  const b = background({ web: h => h.includes('catalog/movie') ? { metas: [
    { id: 'tt1000001', name: 'The Signal Returns', releaseInfo: '2014' },
    { id: 'tt1000002', name: 'The Signal', releaseInfo: '2007' },
    { id: 'tt1000003', name: 'The Signal', releaseInfo: '2014', runtime: '190 min' },
    { id: 'tt1000004', name: 'The Signal', releaseInfo: '2014', runtime: '97 min' }
  ] } : h.includes('opensubtitles') ? LIST : null });
  assert.equal((await b.ask('extSubs', { query: 'The Signal 2014', duration: 5800 })).imdb, 'tt1000004');
  const count = b.asked.filter(h => h.includes('opensubtitles')).length;
  assert.equal((await b.ask('extSubs', { query: 'The Signal' })).ok, false);
  assert.equal(b.asked.filter(h => h.includes('opensubtitles')).length, count);
});

test('a numeric embed is not an identity, and a conflicting mapped film is never fetched', async () => {
  const b = background({ web: h => h.includes('sparql') ? { results: { bindings: [
    { i: { value: 'tt1000001' }, m: { value: '12345' }, l: { value: 'A Different Film' }, y: { value: '2014-01-01' } },
    { i: { value: 'tt1000002' }, m: { value: '12345' }, l: { value: 'The Signal' }, y: { value: '2007-01-01' } }
  ] } } : h.includes('opensubtitles') ? LIST : null });
  assert.equal((await b.ask('extSubs', { meta: { url: 'https://player.example/embed/12345' } })).ok, false);
  assert.equal(b.asked.length, 0);
  assert.equal((await b.ask('extSubs', { meta: { tmdb: '12345', type: 'movie', title: 'The Signal', year: 2014 } })).ok, false);
  assert.ok(b.asked.some(h => h.includes('sparql')));
  assert.ok(!b.asked.some(h => h.includes('opensubtitles')));
});

test('requesting a known show without its episode never fetches S1E1; explicit normalized season and episode survive', async () => {
  const b = background({ web: h => h.includes('opensubtitles') ? LIST : null });
  const meta = { imdb: 'tt1234567', type: 'series', title: 'Beispiel', season: 4 };
  const missing = await b.ask('extSubs', { meta });
  assert.deepEqual([missing.needsEpisode, missing.season, missing.episode, b.asked.length], [true, 4, 0, 0]);
  const found = await b.ask('extSubs', { meta: { ...meta, episode: 7 } });
  assert.deepEqual([found.ok, found.season, found.episode], [true, 4, 7]);
  assert.match(b.asked[0], /\/series\/tt1234567:4:7\.json$/);
});

test('an embedded player only asks when requested and uses a validated episode selection', async () => {
  const f = await frame({ speed: 20, ops: { extSubs: ({ query }) => query?.includes('S3E12')
    ? { tracks: [{ id: 'ext:1', lang: 'de', name: 'x', ext: true, kind: '', url: 'https://subs.example/de/1.srt' }] }
    : { tracks: [], needsEpisode: true, imdb: 'tt1234567', resolvedTitle: 'Beispiel', season: 3 },
  fetchSub: () => ({ text: vtt([[1, 'Guten Morgen, wie geht es dir heute?'], [5, 'Mir geht es gut, danke der Nachfrage.']]) }) } });
  assert.equal((await f.full('none')).kindErr, 'ask');
  assert.equal(f.calls.filter(c => c.op === 'extSubs').length, 0);
  f.say({ kind: 'search', query: 'Beispiel' });
  const pending = await f.until(() => f.last('full')?.kindErr === 'episode' && f.last('full'));
  assert.deepEqual(pending.show, { title: 'Beispiel', imdb: 'tt1234567', season: 3, episode: 0 });
  f.say({ kind: 'episode', s: 0, e: 12 });
  assert.equal(f.calls.filter(c => c.op === 'extSubs').length, 1);
  f.say({ kind: 'episode', s: 3, e: 12 });
  assert.equal((await f.full('ok')).trackId, 'ext:1');
  assert.deepEqual(f.calls.filter(c => c.op === 'extSubs').map(c => c.query), ['Beispiel', 'tt1234567 S3E12']);
  f.end();
});
