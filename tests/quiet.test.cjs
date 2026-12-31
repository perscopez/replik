/* Other sites: a page without any German shows nothing of Replik until it is asked for. */
const test = require('node:test'), assert = require('node:assert/strict');
const { frame, sleep, vtt } = require('./world.cjs');

const english = { lang: 'en', title: 'The long way back and what we found there' };
const clip = { speed: 20, tab: 'https://www.example.org/clips/42', video: { duration: 700 } };      // short, and its address names no film
const status = async (opts) => { const f = await frame({ ...clip, ...opts }); await sleep(400); const s = f.state().status; f.end(); return { s, f }; };

test('an English page without subtitles stays quiet and searches for nothing', async () => {
  const { s, f } = await status({ meta: english });
  assert.equal(s, 'no');
  assert.equal(f.calls.filter(c => c.op === 'extSubs').length, 0);
});

test('a German sign anywhere, or a page that says nothing, is not quiet', async () => {
  assert.notEqual((await status({ meta: { ...english, lang: 'de' } })).s, 'no');
  assert.notEqual((await status({ meta: { ...english, title: 'Der lange Weg nach Hause, ganzer Film' } })).s, 'no');
  assert.notEqual((await status({ meta: english, tab: 'https://kino.example.de/film' })).s, 'no');
  assert.notEqual((await status({})).s, 'no');
});

test('a film on an English page is not quiet: German subtitles may lie elsewhere', async () => {
  for (const known of [{ imdb: 'tt0133093' }, { tmdb: '603' }, { type: 'movie' }, { season: 1, episode: 3 }]) assert.notEqual((await status({ meta: { ...english, ...known } })).s, 'no', JSON.stringify(known));
  assert.notEqual((await status({ meta: english, video: { duration: 5400 } })).s, 'no');
  assert.notEqual((await status({ meta: english, tab: 'https://www.example.org/film/42' })).s, 'no');
});

test('a length that comes late wakes a quiet page', async () => {
  const f = await frame({ ...clip, meta: english, video: { duration: NaN } });
  await sleep(300);
  assert.equal(f.state().status, 'no');
  f.video.duration = 5400;
  for (let i = 0; i < 100 && f.state().status === 'no'; i++) await sleep(20);
  assert.notEqual(f.state().status, 'no');
  f.end();
});

test('an English page is opened from the popup', async () => {
  const f = await frame({ ...clip, meta: english });
  await sleep(400);
  f.Z.ops.open();
  await sleep(100);
  assert.notEqual(f.state().status, 'no');
  f.end();
});

test('a German subtitle the page calls English is shown as it is, never translated into itself', async () => {
  const src = 'https://player.example/de.vtt', text = vtt([1, 5, 9, 13, 17].map((s, i) => [s, `Wir müssen heute früh aufstehen, Zeile ${i}.`]), 3);
  const track = { kind: 'subtitles', srclang: 'en', label: 'English', src, getAttribute: () => src, track: null };
  const f = await frame({ speed: 20, video: { querySelectorAll: () => [track] }, web: h => h === src ? new Response(text) : null,
    ops: { canTranslate: () => ({ ok: true }), translate: () => ({ tr: {}, native: true }), extSubs: () => ({ tracks: [] }) } });
  const m = await f.full('ok');
  assert.equal(m.units[0].t, 'Wir müssen heute früh aufstehen, Zeile 0.');
  assert.ok(!f.calls.some(c => c.op === 'translate' && c.to === 'de'));
  f.end();
});
