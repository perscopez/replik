'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { background, frame, vtt, sleep } = require('./world.cjs');

const DE = Array.from({ length: 12 }, (_, i) => [1 + i * 4, `Das ist der Satz Nummer ${i} in diesem Film.`]);
const EN = Array.from({ length: 6 }, (_, i) => [1 + i * 4, `This is the sentence number ${i} of the film.`]);
/** a page with its own subtitle file; translate(lines, n, args) -> {tr, native, why} */
const film = (lang, lines, translate, more = {}) => {
  const src = `https://www.example.org/${lang}.vtt`; let n = 0;
  const track = { kind: 'subtitles', srclang: lang, label: lang, src, getAttribute: () => src, track: null };
  return frame({
    speed: 40, video: { querySelectorAll: () => [track] }, web: h => h === src ? new Response(vtt(lines)) : null, ...more,
    ops: { canTranslate: () => ({ ok: true }), translate: a => a.peek ? { tr: {}, native: null } : translate(a.lines, ++n, a) }
  });
};
const deltas = f => {
  const tr = Array(DE.length).fill('');
  for (const m of f.relayed) for (const [i, t] of m.kind === 'tr' ? m.changes || [] : []) tr[i] = t;
  return tr;
};
const done = (lines, to = 'T:') => ({ tr: Object.fromEntries(lines.map(l => [l.h, to + l.t])), native: true });

test('one failure does not end the Turkish line: it is asked for again, and trWait says so meanwhile', async () => {
  const f = await film('de', DE, (l, n) => n === 3 || n === 4 ? { tr: {}, native: false, why: 'failed' } : done(l));
  await f.until(() => f.relayed.some(m => m.kind === 'tr' && m.trWait === true));
  await f.until(() => deltas(f).filter(Boolean).length === DE.length);
  assert.equal(f.relayed.filter(m => m.kind === 'tr' && 'trWait' in m).at(-1).trWait, false);
  f.end();
});
test('a sentence that never works is left out, the others come', async () => {
  const f = await film('de', DE, l => /Nummer 4 /.test(l[0].t) ? { tr: {}, native: false, why: 'failed' } : done(l));
  await f.until(() => deltas(f)[11]);
  assert.deepEqual(deltas(f).map(Boolean), DE.map((_, i) => i !== 4));
  f.end();
});
test('a language that is not installed is not asked for again and again', async () => {
  let n = 0; const f = await film('de', DE, () => (n++, { tr: {}, native: false, why: 'supported' }));
  await f.full('ok'); await sleep(200);
  assert.equal(n, 1); assert.equal(f.last('full').trKind, ''); assert.equal(f.last('full').trWait, false);
  f.end();
});
test('into German: gives up with a reason instead of "Almancaya çevriliyor…" for ever, and trying again goes on', async () => {
  let up = false; const f = await film('en', EN, l => up ? done(l, 'Satz: ') : { tr: {}, native: false, why: 'failed' });
  const m = await f.full('err');
  assert.deepEqual([m.kindErr, m.trWait], ['tr', false]);
  up = true; f.say({ kind: 'retry' });
  await f.until(() => { const l = f.relayed.filter(m => m.kind === 'lines').flatMap(m => m.indices); return l.length >= 2; });
  assert.equal((await f.full('ok')).units.length, 6);
  f.end();
});
test('into German: a line that never works ends as "…"', async () => {
  const f = await film('en', EN, l => l.some(x => /number 5 /.test(x.t)) ? { tr: {}, native: false, why: 'failed' } : done(l, 'Satz: '));
  const u = await f.until(() => f.relayed.filter(m => m.kind === 'lines').flatMap(m => m.units).find(u => u.i === 5));
  assert.deepEqual([u.t, u.x], ['…', 1]);
  f.end();
});
test('the background asks the app again after it was away', async () => {
  let up = false;
  const b = background({ native: m => { if (!up) throw new Error('x'); return { ok: true, texts: m.texts.map(() => 'Merhaba') }; } });
  const ask = () => b.ask('translate', { vid: 'v', lines: [{ h: 'a', t: 'Hallo' }] });
  assert.deepEqual(await ask(), { tr: {}, native: false, why: 'app' });
  up = true;
  assert.deepEqual(await ask(), { tr: { a: 'Merhaba' }, native: true });
  up = false;
  assert.deepEqual(await ask(), { tr: { a: 'Merhaba' }, native: true });
});

test('a busy language model is asked again later: "busy" is an answer, not an exception', async () => {
  const b = await background({ native: m => m.op === 'mend' ? { ok: false, error: 'busy' } : { ok: true, texts: [] } });
  assert.deepEqual(await b.ask('mend', { vid: 'x', parts: [{ h: 'a', t: 'ja' }] }), { text: {}, why: 'busy' });
});
