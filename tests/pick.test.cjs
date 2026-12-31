'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { frame, vtt } = require('./world.cjs');

const DE = (what, n = 8) => vtt(Array.from({ length: n }, (_, i) => [1 + i * 4, `Das ist die ${what} Zeile Nummer ${i} von heute.`]));
const track = (lang, label, src) => ({ kind: 'subtitles', srclang: lang, label, src, getAttribute: () => src, track: null });
const A = 'https://www.example.org/a.vtt', B = 'https://www.example.org/b.vtt';
/** the same page again and again; what is picked stays, as in the background */
function site(files = { [A]: DE('erste'), [B]: DE('zweite') }, ext = () => ({ tracks: [] })) {
  const kept = {}, tracks = [track('de', 'Deutsch', A), track('de', 'Deutsch lang', B)].filter(t => files[t.src]);
  const s = { kept, files, fails: 0, open: () => frame({
    speed: 20, video: { querySelectorAll: () => tracks, currentSrc: 'blob:https://player.example/' + Math.random() },
    web: h => files[h] ? new Response(files[h]) : null,
    ops: {
      translate: () => ({ tr: {}, native: true }), picked: ({ id }) => kept[id] || null,
      extSubs: ext, fetchSub: ({ url }) => ({ text: files[url] || '' }),
      pick: ({ id, v }) => { if (s.fails-- > 0) throw new Error('disk'); if (v) kept[id] = { ...kept[id], ...v }; else delete kept[id]; }
    }
  }) };
  return s;
}
const first = f => f.last('full').units[0];
const shows = (f, what) => f.until(() => { const m = f.last('full'); return m && m.status === 'ok' && m.units[0].t.includes(what) && m; });

test('the subtitle that was picked, and its shift, come back with the video', async () => {
  const s = site(); let f = await s.open();
  await shows(f, 'erste');
  f.say({ kind: 'pick', id: B }); await shows(f, 'zweite');
  f.say({ kind: 'nudge', d: 1.5 }); await f.until(() => f.last('full').userOffset === 1.5); f.end();
  f = await s.open(); await shows(f, 'zweite');
  assert.equal(f.last('full').userOffset, 1.5); assert.equal(first(f).s, 2500); assert.equal(f.last('full').trackId, B);
  f.end();
});
test('an opened file comes back too, stays in the list, and the page\'s own can be chosen again', async () => {
  const s = site(); let f = await s.open();
  await shows(f, 'erste');
  f.say({ kind: 'vtt', text: DE('eigene') }); await shows(f, 'eigene'); f.end();
  f = await s.open(); const m = await shows(f, 'eigene');
  assert.equal(m.trackId, 'local'); assert.deepEqual(m.choices.map(c => c.id), ['local', A, B]);
  f.say({ kind: 'pick', id: A }); await shows(f, 'erste'); f.end();
  f = await s.open(); await shows(f, 'erste'); assert.equal(Object.values(s.kept)[0].text, ''); f.end();
});
test('a kept subtitle that is gone does not stand in the way', async () => {
  const s = site(); let f = await s.open();
  await shows(f, 'erste'); f.say({ kind: 'pick', id: B }); await shows(f, 'zweite'); f.end();
  delete s.files[B];
  f = await s.open(); await shows(f, 'erste'); f.end();
});
test('a saved archive file returns without silently looking up the title; explicit search only adds alternatives', async () => {
  const x = n => ({ lang: 'de', kind: '', name: 'Archiv ' + n, id: 'ext:' + n, url: `https://subs.example.org/${n}.srt`, ext: true });
  const s = site({ [x(1).url]: DE('erste'), [x(2).url]: DE('zweite') }, () => ({ tracks: [x(1), x(2)] }));
  const go = async () => { const f = await s.open(); f.say({ kind: 'meta', meta: { key: 'tt1', imdb: 'tt0111161', title: 'Film' } }); return f; };
  let f = await go();
  assert.equal((await f.full('none')).kindErr, 'ask');
  assert.ok(!f.calls.some(c => c.op === 'extSubs'));
  f.say({ kind: 'search', query: 'Film' }); await shows(f, 'erste');
  f.say({ kind: 'pick', id: 'ext:2' }); await shows(f, 'zweite'); f.end();
  f = await go(); await shows(f, 'zweite');
  assert.equal(f.last('full').choices.length, 1);
  assert.ok(!f.calls.some(c => c.op === 'extSubs'));
  f.say({ kind: 'search', query: 'Film' });
  await f.until(() => f.last('full').choices.length === 2);
  assert.match(first(f).t, /zweite/);
  assert.ok(f.calls.findIndex(c => c.op === 'fetchSub') < f.calls.findLastIndex(c => c.op === 'extSubs'));
  f.end();
});
test('finding a series or an archive error leaves the current subtitles playing', async () => {
  const series = { needsEpisode: true, imdb: 'tt1234567', resolvedTitle: 'Sample Series', season: 2 };
  const s = site(undefined, ({ query }) => {
    if (query === 'Sample Series') return series;
    if (query === 'tt1234567 S2E5') return { net: true };
    return { tracks: [] };
  });
  const f = await s.open();
  const captions = m => m.units.map(({ t, s, e }) => ({ t, s, e }));
  try {
    const current = await shows(f, 'erste');
    f.say({ kind: 'search', query: 'Sample Series' });
    const form = await f.until(() => f.last('full').show && f.last('full'));
    assert.deepEqual(form.show, { title: 'Sample Series', imdb: series.imdb, season: 2, episode: 0 });
    assert.equal(form.status, 'ok'); assert.equal(form.revision, current.revision);
    f.say({ kind: 'episode', s: 2, e: 5 });
    const network = await f.until(() => f.last('full').searchError && f.last('full'));
    assert.equal(f.calls.findLast(c => c.op === 'extSubs').query, 'tt1234567 S2E5');
    assert.equal(network.status, 'ok'); assert.deepEqual(captions(network), captions(current));
    assert.deepEqual(network.show, form.show);
    f.say({ kind: 'episode', s: 2, e: 6 });
    const empty = await f.until(() => f.last('full').searchError.includes('bulunamadı') && f.last('full'));
    assert.equal(empty.status, 'ok'); assert.deepEqual(captions(empty), captions(current));
  } finally { f.end(); }
});

test('a pick that could not be written is written again by itself, and only the newest one', async () => {
  const s = site(), f = await s.open();
  await shows(f, 'erste'); s.fails = 1;
  f.say({ kind: 'pick', id: B }); await shows(f, 'zweite');
  await f.until(() => Object.values(s.kept)[0]?.id === B);
  s.fails = 2;
  f.say({ kind: 'nudge', d: 1 }); f.say({ kind: 'nudge', d: 1 });
  await f.until(() => Object.values(s.kept)[0]?.off === 2); f.end();
});
