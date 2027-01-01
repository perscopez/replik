/* the conductor of the helpers on the device: waiting for models, second tries, halves, whole texts into Turkish. The helpers are played by stubs. */
const test = require('node:test'), assert = require('node:assert/strict'), path = require('path');
const { Z, EXT } = require('./helpers.cjs');
require(path.join(EXT, 'lib/ton.js')); require(path.join(EXT, 'lib/regie.js'));
Z.regie.pace = 0;
const RATE = 16000;

/** a sound of n seconds, in pieces like Z.openSound gives them; every sample is its second, so a stub can tell where a piece comes from */
const sound = (sec, quiet = () => false) => ({
  sec, asked: [],
  async *pieces({ from = 0, max }) {
    this.asked.push([from, max]);
    for (let t = from; t < sec; t += max) {
      const n = Math.min(max, sec - t), pcm = new Int16Array(n * RATE);
      for (let i = 0; i < pcm.length; i++) pcm[i] = 100 + t + Math.floor(i / RATE);
      yield { t, sec: n, pcm, quiet: quiet(t) };
    }
  }
});
const second = b64 => Buffer.from(b64, 'base64').readInt16LE(0) - 100, length = b64 => Buffer.from(b64, 'base64').length / 2 / RATE;
/** plays the background; answers: {op: fn(data)} */
function helpers(t, answers) {
  const had = Z.send, log = [];
  Z.send = async (op, d = {}) => { log.push(op); if (!answers[op]) throw new Error('unasked: ' + op); return answers[op](d); };
  t.after(() => { Z.send = had; });
  return log;
}

test('listening goes through a sound piece by piece, skips silence and says how far it is', async t => {
  const log = helpers(t, { prepare: () => ({ state: 'installed' }), hear: ({ pcm }) => ({ words: [[.5, 1, 'Wort' + second(pcm), .9]] }) }), got = [];
  assert.equal(await Z.listen(sound(40, t => t === 16), { on: x => { got.push(x); } }), true);
  assert.deepEqual(got.map(x => [x.words.map(w => [w[0], w[2]]), x.done]), [[[[.5, 'Wort0']], 16], [[], 32], [[[32.5, 'Wort32']], 40], [[], 40]]);
  assert.deepEqual(log, ['prepare', 'hear', 'hear']);
});

test('it waits for a model that is on its way and tells the viewer', async t => {
  const states = ['here', 'downloading', 'downloading', 'installed'], said = [];
  helpers(t, { prepare: () => ({ state: states.shift() }), hear: () => ({ words: [] }) });
  await Z.listen(sound(5), { say: x => said.push(x) });
  assert.equal(said.length, 4); assert.equal(said[3], ''); assert.match(said[1], /iniyor/);
});

test('what cannot work is said at once: no recognition on the device, no app, no internet for the first download', async t => {
  let state = 'unsupported';
  helpers(t, { prepare: () => ({ state }) });
  await assert.rejects(Z.listen(sound(5)), { why: 'unsupported' });
  state = 'app'; await assert.rejects(Z.listen(sound(5)), { why: 'app' });
  const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true }); t.after(() => had ? Object.defineProperty(globalThis, 'navigator', had) : delete globalThis.navigator);
  state = 'supported'; await assert.rejects(Z.listen(sound(5)), { why: 'offline', message: /internete/ });
});

test('a stumble is tried again; a piece that is too much goes in halves, and the next pieces are smaller', async t => {
  let first = true; const sizes = [];
  helpers(t, { prepare: () => ({ state: 'installed' }), hear: ({ pcm }) => {
    sizes.push(Math.round(length(pcm)));
    if (first) { first = false; return { words: null, why: 'failed' }; }
    return length(pcm) > 11 ? { words: null, why: 'failed' } : { words: [[0, .5, 'W' + second(pcm), 1]] };
  } });
  const words = [], s = sound(32);
  await Z.listen(s, { on: x => { words.push(...x.words); } });
  assert.deepEqual(s.asked, [[0, 16], [16, 8]]);
  assert.equal(words.length, 4); assert.deepEqual(words.slice(2).map(w => [w[0], w[2]]), [[16, 'W16'], [24, 'W24']]);
  assert.deepEqual(sizes.slice(0, 2), [16, 16]); assert.ok(words[1][0] > 5 && words[1][0] < 6);
});

test('one bad piece does not stop the film, three in a row do, and what came before is kept', async t => {
  const broken = new Set([16]); let from = null;
  helpers(t, { prepare: () => ({ state: 'installed' }), hear: ({ pcm }) => { const s = second(pcm); return broken.has(Math.floor(s / 16) * 16) ? { words: null, why: 'failed' } : { words: [[0, 1, 'W' + s, 1]] }; } });
  let got = [];
  assert.equal(await Z.listen(sound(64), { on: x => { got.push([x.words.length, x.done, !!x.missed]); } }), true);
  assert.deepEqual(got, [[1, 16, false], [0, 16, true], [1, 48, false], [1, 64, false], [0, 64, false]]);
  for (const s of [32, 48, 64, 80]) broken.add(s);
  got = [];
  await assert.rejects(Z.listen(sound(160), { on: x => { got.push(x.done); from = x.done; } }), { why: 'failed' });
  assert.deepEqual([got, from], [[16, 16, 16], 16]);                                     // next time it goes on from second 16
});

test('it can be called off, also while it waits', async t => {
  const stop = new AbortController(); let heard = 0;
  helpers(t, { prepare: () => ({ state: 'installed' }), hear: () => { if (++heard === 2) stop.abort(); return { words: [] }; } });
  assert.equal(await Z.listen(sound(160), { signal: stop.signal }), false);
  assert.equal(heard, 2);
});

test('one or two missing final pieces leave the last successful checkpoint intact', async t => {
  helpers(t, { prepare: () => ({ state: 'installed' }), hear: ({ pcm }) => ({ words: second(pcm) < 16 ? [] : null }) });
  for (const [sec, expected] of [[32, [16, 16]], [48, [16, 16, 16]]]) {
    const checkpoints = [];
    await assert.rejects(Z.listen(sound(sec), { on: x => { checkpoints.push(x.done); } }), { why: 'failed' });
    assert.deepEqual(checkpoints, expected);
  }
});

test('an iterator that closes on cancellation does not signal a completed recording', async t => {
  helpers(t, { prepare: () => ({ state: 'installed' }), hear: () => ({ words: [] }) });
  const stop = new AbortController(), steps = [];
  const recording = { sec: 32, async *pieces() { yield { t: 0, sec: 16, quiet: true }; stop.abort(); } };
  assert.equal(await Z.listen(recording, { signal: stop.signal, on: x => { steps.push(x.done); } }), false);
  assert.deepEqual(steps, [16]);
});

test('heard words become lines with word times, cut at the full stops', () => {
  const text = 'Guten Tag, ich heiße Anna und wohne in Berlin. Heute gehen wir zusammen auf den Markt. Dort kaufen wir frisches Gemüse und Brot.'.split(' ');
  const words = text.map((w, i) => [1 + i * .4, 1.35 + i * .4, w, .9]), u = Z.units(Z.wordTrack(words), true);
  assert.deepEqual(u.map(x => x.t), ['Guten Tag, ich heiße Anna und wohne in Berlin.', 'Heute gehen wir zusammen auf den Markt.', 'Dort kaufen wir frisches Gemüse und Brot.']);
  assert.equal(u[0].s, 1000); assert.equal(u[1].w[0][2] ?? u[1].w[0].s, 1000 + 9 * 400);
  assert.deepEqual(Z.wordTrack([]), { events: [] });
});

test('a whole text gets its Turkish: from the store, then four lines at a time, and the library gets it', async t => {
  const lines = [[0, 1, 'Eins.', 'Bir.'], ...Array.from({ length: 9 }, (_, i) => [i + 1, i + 2, `Satz Nummer ${i}.`, '']), [20, 21, '♪', '']], asked = [], kept = {};
  helpers(t, {
    translate: ({ lines, peek }) => { if (peek) return { tr: { [Z.hash('Satz Nummer 0.')]: 'TR0' }, native: true }; asked.push(lines.length); return { tr: Object.fromEntries(lines.map(l => [l.h, 'TR:' + l.t])), native: true }; },
    shelve: ({ d }) => { Object.assign(kept, d.tr); return {}; }
  });
  const steps = [];
  assert.deepEqual(await Z.inTurkish('id', lines, { on: x => steps.push(x.done) }), { done: 10, all: 10 });
  assert.deepEqual([asked, steps, lines[1][3], lines[9][3], lines[10][3]], [[4, 4], [2, 6, 10], 'TR0', 'TR:Satz Nummer 8.', '']);
  assert.equal(Object.keys(kept).length, 9);
});

test('a missing language pack is said at once, a stumbling translation is asked again, and nothing is lost', async t => {
  let n = 0, mode = 'supported'; const kept = {}, lines = () => Array.from({ length: 12 }, (_, i) => [i, i + 1, `Noch ein Satz ${i}.`, '']);
  helpers(t, {
    translate: ({ lines, peek }) => peek ? { tr: {}, native: true } : mode === 'supported' ? { tr: {}, native: false, why: 'supported' } : mode === 'once' && n++ === 0 || mode === 'dies' && n++ > 0 ? { tr: {}, native: false, why: 'failed' } : { tr: Object.fromEntries(lines.map(l => [l.h, 'x'])), native: true },
    shelve: ({ d }) => { Object.assign(kept, d.tr); return {}; }
  });
  await assert.rejects(Z.inTurkish('id', lines()), { why: 'pack' });
  mode = 'once'; assert.deepEqual(await Z.inTurkish('id', lines()), { done: 12, all: 12 });
  for (const k in kept) delete kept[k];
  mode = 'dies'; n = 0; await assert.rejects(Z.inTurkish('id', lines()), { why: 'failed' });
  assert.equal(Object.keys(kept).length, 4);
});

test('partial native translations retry only missing lines and save progress even if retries run out', async t => {
  const lines = () => [[0, 1, 'Guten Tag.', ''], [1, 2, 'Bis morgen.', '']];
  const asked = [], kept = {}; let recover = true;
  helpers(t, {
    translate: ({ lines, peek }) => {
      if (peek) return { tr: {}, native: true };
      asked.push(lines.map(l => l.t));
      const first = lines[0];
      return { tr: { [first.h]: first.t === 'Guten Tag.' ? 'Merhaba.' : recover ? 'Yarına kadar.' : '' }, native: true };
    },
    shelve: ({ d }) => Object.assign(kept, d.tr)
  });
  assert.deepEqual(await Z.inTurkish('id', lines()), { done: 2, all: 2 });
  assert.deepEqual(asked, [['Guten Tag.', 'Bis morgen.'], ['Bis morgen.']]);
  asked.length = 0; delete kept[Z.hash('Bis morgen.')]; recover = false;
  const partial = lines();
  await assert.rejects(Z.inTurkish('id', partial), { why: 'failed' });
  assert.deepEqual(asked, [['Guten Tag.', 'Bis morgen.'], ['Bis morgen.'], ['Bis morgen.']]);
  assert.deepEqual(partial.map(l => l[3]), ['Merhaba.', '']);
  assert.deepEqual(kept, { [Z.hash('Guten Tag.')]: 'Merhaba.' });
});

test('the cast names every helper and what replaces it', async t => {
  let nat = { ok: true, translate: { tr: 'installed', de_en: 'installed', de_fr: 'supported', en: 'supported' }, mend: 'appleIntelligenceNotEnabled', hear: { de: 'here', en: 'installed' } };
  helpers(t, { native: () => nat });
  const state = async () => Object.fromEntries((await Z.cast()).map(r => [r.id, r.state]));
  assert.deepEqual(await state(), { dict: 'ready', ear: 'near', ear2: 'ready', tr: 'ready', de_en: 'ready', de_fr: 'fetch', en: 'fetch', mend: 'fetch', voice: 'fetch' });
  nat = { ok: false };                                                                    // no app: the rules still work
  assert.deepEqual(await state(), { dict: 'ready', ear: 'off', ear2: 'off', tr: 'off', de_en: 'off', de_fr: 'off', en: 'off', mend: 'off', voice: 'fetch' });
  for (const r of await Z.cast()) if (r.state !== 'ready') assert.ok(r.note.length > 20, r.id);
});

test('inTurkish translates into English and French when requested and saves trLang', async t => {
  const seen = [], shelved = [];
  helpers(t, {
    translate: ({ from, to, lines, peek }) => {
      seen.push({ from, to, peek: !!peek });
      if (peek) return { tr: {}, native: true };
      return { tr: Object.fromEntries(lines.map(l => [l.h, `${to.toUpperCase()}:${l.t}`])), native: true };
    },
    shelve: ({ d }) => { shelved.push(d); return {}; }
  });
  const enLines = [[0, 1, 'Guten Morgen.', '']];
  assert.deepEqual(await Z.inTurkish('id-en', enLines, { to: 'en' }), { done: 1, all: 1 });
  assert.equal(enLines[0][3], 'EN:Guten Morgen.');
  assert.equal(shelved.at(-1).trLang, 'en');
  assert.ok(seen.some(x => x.from === 'de' && x.to === 'en' && !x.peek));

  const frLines = [[0, 1, 'Guten Abend.', '']];
  assert.deepEqual(await Z.inTurkish('id-fr', frLines, { to: 'fr' }), { done: 1, all: 1 });
  assert.equal(frLines[0][3], 'FR:Guten Abend.');
  assert.equal(shelved.at(-1).trLang, 'fr');

  helpers(t, { translate: ({ peek }) => peek ? { tr: {}, native: true } : { tr: {}, native: false, why: 'supported' }, shelve: () => ({}) });
  await assert.rejects(Z.inTurkish('id-fr2', [[0, 1, 'Hallo.', '']], { to: 'fr' }), e => e.why === 'pack' && /Fransızca/.test(e.message));
});

test('a film in another language is heard in that language, and the texts name it', async t => {
  const asked = [], states = ['here', 'installed'], said = [];
  helpers(t, { prepare: ({ lang }) => { asked.push('p:' + lang); return { state: states.shift() || 'installed' }; }, hear: ({ lang }) => { asked.push('h:' + lang); return { words: [] }; } });
  assert.equal(await Z.listen(sound(16), { lang: 'en', say: x => said.push(x) }), true);
  assert.deepEqual([...new Set(asked)], ['p:en', 'h:en']);
  assert.match(said[0], /^İngilizce ses modeli/);
  helpers(t, { prepare: () => ({ state: 'unsupported' }) });
  await assert.rejects(Z.listen(sound(16), { lang: 'hi' }), e => e.why === 'unsupported' && /Hintçe/.test(e.message) && !/%/.test(e.message));
});
