const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash, webcrypto } = require('node:crypto');
require('../extension/lib/captions.js');
require('../extension/lib/media.js');
const { film } = require('../extension/pages/kino.js');
const { frame, vtt } = require('./world.cjs');

test('Kino fills only gaps in a human Turkish track and preserves both sources after the German feed grows', async t => {
  const lines = [[1, 'Guten Morgen.'], [6, 'Wir gehen jetzt.'], [11, 'Ich komme gleich.']];
  const tr = vtt([[1, 'Günaydın.'], [11, 'Hemen geliyorum.']]);
  let count = 2, parse;
  const feed = { n: 1, json: () => parse(vtt(lines.slice(0, count))) };
  const tracks = [{ id: 'heard', lang: 'de', feed }, { id: 'human', lang: 'tr', local: true, text: tr }];
  const requested = [];
  const f = await frame({
    kino: { page: () => ({ id: 'film:test', title: 'Film', audio: 'de', sec: 60, tracks }) },
    settings: { on: true, tr: 'show' }, video: { currentTime: 2 },
    ops: { translate: ({ lines }) => {
      requested.push(...lines.map(l => l.t));
      return { tr: { [lines[0].h]: 'Şimdi gidiyoruz.' }, native: true };
    } }
  });
  t.after(f.end);
  parse = f.Z.parseVtt;
  await f.full('ok');
  const snapshot = () => { f.say({ kind: 'hello' }); return f.last('full'); };
  const filled = await f.until(() => { const m = snapshot(); return m.tr[1] && m; });
  assert.deepEqual(filled.tr, ['Günaydın.', 'Şimdi gidiyoruz.']);
  assert.deepEqual(requested, ['Wir gehen jetzt.']);
  count = 3; feed.n++;
  const grown = await f.until(() => { const m = snapshot(); return m.units.length === 3 && m; });
  assert.deepEqual(grown.tr, ['Günaydın.', 'Şimdi gidiyoruz.', 'Hemen geliyorum.']);
  assert.deepEqual(requested, ['Wir gehen jetzt.']);
});

const file = (name, lastModified = 0, webkitRelativePath = '') => ({
  name, lastModified, webkitRelativePath, size: 123
});
const block = () => {
  let next;
  const promise = new Promise(resolve => { next = resolve; });
  return { promise, next };
};

test('Kino removes release noise without removing the title or year', () => {
  assert.equal(film.cleanName('[Group] Film.Name.2023.1080p.x265-XYZ.mkv'), 'Film Name 2023');
  assert.equal(film.cleanName('Mein Film (2024).WEB-DL.m4v'), 'Mein Film (2024)');
  assert.equal(film.cleanName('Film und 4Kunst.mp4'), 'Film und 4Kunst');
  assert.equal(film.cleanName('İkinci Film.mp3'), 'İkinci Film');
  assert.equal(film.cleanName('Ein Film (2018) TR altyazili - ornek.mp4'), 'Ein Film (2018)');
  assert.equal(film.cleanName('Watch Ein Film (2018) Free Online site.mp4'), 'Ein Film (2018)');
  assert.equal(film.cleanName('Eine Serie (2019) S01E02.mkv'), 'Eine Serie (2019) S01E02');
  assert.equal(film.cleanName('Eine Serie (2019) Folge 3.mkv'), 'Eine Serie (2019) Folge 3');
  assert.equal(film.cleanName('Ein Film Türkçe Altyazılı 720p.mp4'), 'Ein Film');
  assert.equal(film.cleanName('Watch over me.mp4'), 'Watch over me');
  assert.equal(film.cleanName('Der Dublajer.mp4'), 'Der Dublajer');
});

test('Kino hashes size and exactly three bounded slices, independent of name', async () => {
  const size = 4 * 1024 ** 3 + 17, reads = [];
  const virtual = { size, name: 'a.mkv', arrayBuffer() { assert.fail('whole file read'); },
    slice(from, to) {
      reads.push([from, to]);
      assert.equal(to - from, 65536);
      return new Blob([new Uint8Array(to - from).fill(reads.length)]);
    }
  };
  const head = Buffer.alloc(8);
  head.writeBigUInt64BE(BigInt(size));
  const expected = createHash('sha256').update(head)
    .update(Buffer.alloc(65536, 1)).update(Buffer.alloc(65536, 2)).update(Buffer.alloc(65536, 3)).digest('hex');
  assert.equal(await film.identity(virtual, webcrypto), 'film:' + expected);
  assert.deepEqual(reads.map(r => r[0]), [0, Math.floor((size - 65536) / 2), size - 65536]);
  const a = new Blob(['same']);
  const b = Object.assign(new Blob(['same']), { name: 'renamed.mov' });
  assert.equal(await film.identity(a, webcrypto), await film.identity(b, webcrypto));
  assert.notEqual(await film.identity(a, webcrypto), await film.identity(new Blob(['same!']), webcrypto));
});

test('Kino lists playable files newest first and matches languages in the same folder', () => {
  const rows = film.listFolder([
    file('Mein Film.mkv', 11, 'd/Mein Film.mkv'), file('Ton.mp3', 20, 'd/Ton.mp3'),
    file('Alt.avi', 40, 'd/Alt.avi'), file('Neu.mp4.crdownload', 33, 'd/Neu.mp4.crdownload'),
    file('Neu.download', 32), file('Neu.mkv.part', 31), file('Mein Film.deu.srt', 1, 'd/Mein Film.deu.srt'),
    file('Mein Film.ger.forced.vtt', 1, 'd/Mein Film.ger.forced.vtt'),
    file('Mein Film.eng.srt', 2, 'd/Mein Film.eng.srt'), file('Mein Film.tr.srt', 1, 'other/Mein Film.tr.srt'),
    file('MEIN FILM.vtt', 4, 'd/MEIN FILM.vtt'), file('Mein Filmchen.de.srt', 4, 'd/Mein Filmchen.de.srt')
  ]);
  assert.deepEqual(rows.map(x => x.title), ['Ton', 'Mein Film']);
  assert.deepEqual(rows[1].subs.map(x => x.lang), ['de', 'de', 'en', 'und']);
  assert.equal(rows[1].subs[1].forced, true);
});

test('Kino permits arbitrary one-to-one subtitle pairing only when explicitly picked together', () => {
  assert.equal(film.listFolder([file('Film.mp4'), file('german.srt')])[0].subs.length, 0);
  assert.equal(film.listFolder([file('Film.mp4'), file('german.srt')], true)[0].subs[0].lang, 'de');
  assert.equal(film.listFolder([file('Film.mp4'), file('german.srt'), file('en.vtt')], true)[0].subs.length, 0);
  assert.equal(film.listFolder([file('Film.mp4'), file('german.srt'), file('Ton.mp3')], true)[0].subs.length, 0);
  for (const alias of ['de', 'deu', 'ger', 'german']) assert.equal(film.matchSubs(file('F.mp4'), [file('F.' + alias + '.srt')])[0].lang, 'de');
});

test('Kino decodes UTF-8, UTF-16 BOM, Windows-1252 and Windows-1254 subtitle bytes', () => {
  assert.equal(film.decodeSub(new TextEncoder().encode('Türkçe'), 'tr'), 'Türkçe');
  assert.equal(film.decodeSub(Uint8Array.of(255, 254, 159, 1, 49, 1), 'tr'), 'Ɵı');
  assert.equal(film.decodeSub(Uint8Array.of(71, 114, 252, 223, 101), 'de'), 'Grüße');
  assert.equal(film.decodeSub(Uint8Array.of(221, 254, 253, 240), 'tr'), 'İşığ');
});

test('Kino prefers usable non-commentary German audio and ranks real subtitle sources', () => {
  const de = { lang: 'de' }, en = { lang: 'en', default: true };
  assert.equal(film.bestAudio([en, { lang: 'de', can: false }, { lang: 'de', commentary: true }, de]), de);
  assert.equal(film.bestAudio([en, { lang: 'de', can: false }]), en);
  assert.equal(film.bestAudio([{ lang: 'de', can: false }]), null);
  const rows = [
    { id: 'x', kind: 'asr' }, { id: 'raf', kind: 'asr' }, { id: 'forced', forced: true, lang: 'de', source: 'inside' },
    { id: 'file', source: 'file', lang: 'de' }, { id: 'inside-en', source: 'inside', lang: 'en' }, { id: 'inside-de', source: 'inside', lang: 'de' }
  ];
  assert.deepEqual(film.rankText(rows).map(x => x.id), ['raf', 'inside-de', 'file', 'inside-en', 'x', 'forced']);
  assert.deepEqual(film.rankText([{ ...rows[1], partial: true }, rows[0]]).map(x => x.id), ['x', 'raf']);
});
test('Kino treats a handful of lines in a long film as an incomplete subtitle', () => {
  assert.equal(film.sparse(177, 5400), true);
  assert.equal(film.sparse(900, 5400), false);
  assert.equal(film.sparse(12, 600), false);
});

test('Kino forgets positions in the last three percent', () => {
  assert.equal(film.position(96.9, 100), 96.9);
  assert.equal(film.position(97, 100), 0);
  assert.equal(film.position(-1, 100), 0);
  assert.equal(film.position(Infinity, 100), 0);
});

test('Kino checkpoints listening, pauses, ignores old callbacks and resumes without duplicate words', async () => {
  let time = 0;
  const logs = [], gates = [], calls = [], changes = [];
  const ear = film.makeEar({ sec: 60, lang: 'de', now: () => time, save: s => logs.push(s), update: s => changes.push(s.state),
    open: async lang => ({ lang }), listen: (sound, args) => {
      assert.equal(sound.lang, 'de');
      calls.push(args); const g = block(); gates.push(g); return g.promise;
    } });
  const first = ear.start();
  await Promise.resolve();
  calls[0].on({ words: [[0, 1, 'Hallo', 1]], done: 5 });
  time = 9999; calls[0].on({ words: [], done: 6 });
  assert.equal(logs.length, 0);
  time = 10000; calls[0].on({ words: [[6, 7, 'Welt', .8]], done: 10 });
  assert.equal(logs[0].done, 10);
  ear.pause();
  assert.equal(logs[1].state, 'paused');
  assert.equal(calls[0].signal.aborted, true);
  calls[0].on({ words: [[10, 11, 'alt']], done: 13 });
  const second = ear.start();
  await Promise.resolve();
  assert.equal(calls[1].from, 10);
  calls[1].on({ words: [[6, 7, 'Welt'], [10, 11, 'neu']], done: 15 });
  gates[0].next(false); gates[1].next(true);
  await Promise.all([first, second]);
  assert.equal(logs.at(-1).done, 60);
  assert.deepEqual(ear.snapshot().words.map(w => w[2]), ['Hallo', 'Welt', 'neu']);
  assert.deepEqual([...new Set(changes)], ['running', 'paused', 'done']);
});

test('Kino restores prior work, reports errors, and does not reopen a completed job', async () => {
  const err = Object.assign(new Error('model'), { why: 'offline' });
  let opened = 0;
  const ear = film.makeEar({ sec: 60, from: 14, words: [[2, 3, 'Hallo']], lang: 'de',
    open: async () => { opened++; throw err; }, listen: () => assert.fail('no sound') });
  await ear.start();
  assert.equal(ear.snapshot().state, 'error');
  assert.equal(ear.snapshot().error.why, 'offline');
  assert.equal(ear.snapshot().done, 14);
  assert.equal(ear.snapshot().words[0][2], 'Hallo');
  await film.makeEar({ sec: 60, from: 60, open: () => opened++ }).start();
  assert.equal(opened, 1);
});

test('Kino only resumes after 30 seconds and before the last three percent', () => {
  assert.equal(film.resumeAt(29.99, 100), 0);
  assert.equal(film.resumeAt(30, 100), 30);
  assert.equal(film.resumeAt(96.99, 100), 96.99);
  assert.equal(film.resumeAt(97, 100), 0);
  assert.equal(film.resumeAt(30, 30.8), 0);
});

test('Kino seeks the last line that has begun, including before the first line', () => {
  const lines = [{ s: 100 }, { s: 1000 }, { s: 1200 }];
  assert.equal(film.lineIndex(lines, 0), -1);
  assert.equal(film.lineIndex(lines, 100), 0);
  assert.equal(film.lineIndex(lines, 1100), 1);
  assert.equal(film.lineIndex(lines, 1400), 2);
});

test('Kino recognizes UTF-16 subtitle timestamps without a BOM', () => {
  const s = '00:00:01.000 --> 00:00:02.000\nGrüße';
  const le = Uint8Array.from(Buffer.from(s, 'utf16le'));
  const be = Uint8Array.from(Buffer.from(le).swap16());
  assert.equal(film.decodeSub(le, 'de'), s);
  assert.equal(film.decodeSub(be, 'de'), s);
});

test('Kino’s own speech uses real word times and splits on pauses and sentence ends', () => {
  const Z = require('../extension/pages/kino.js');
  require('../extension/lib/ton.js');
  const words = [[0, .22, 'Dr.'], [.24, .6, 'Weber'], [.6, 1.1, 'kommt'], [1.75, 2.1, 'Gut.'], [2.21, 2.5, 'Danke']];
  const { events, kinoUnits } = Z.kinoWordTrack(words);
  assert.deepEqual(kinoUnits.map(x => x.t), ['Dr. Weber kommt', 'Gut.', 'Danke']);
  assert.deepEqual(kinoUnits.map(x => [x.s, x.e]), [[0, 1100], [1750, 2100], [2210, 2500]]);
  assert.deepEqual(kinoUnits[0].w, [[0, 3, 0], [4, 9, 240], [10, 15, 600]]);
  assert.deepEqual(events.flatMap(e => e.segs.map(s => s.utf8.trim())), words.map(row => row[2]));
});

test('Written lines of an incomplete subtitle stand between the heard ones; what was heard under them steps back', () => {
  const Z = require('../extension/pages/kino.js');
  require('../extension/lib/ton.js');
  const heard = Z.kinoWordTrack([[1, 1.4, 'Hallo.'], [5, 5.5, 'undeutlich'], [9, 9.6, 'Tschüss.'], [12, 12.4, '…']]);
  assert.equal(Z.kinoBlend(heard, null), heard);
  const { events, kinoUnits } = Z.kinoBlend(heard, [{ i: 0, s: 3000, e: 4000, t: 'Sei leise.' }, { i: 1, s: 4900, e: 6000, t: 'Komm her.' }]);
  assert.deepEqual(kinoUnits.map(u => [u.i, u.t]), [[0, 'Hallo.'], [1, 'Sei leise.'], [2, 'Komm her.'], [3, 'Tschüss.']]);
  assert.deepEqual(events.map(e => e.tStartMs), [1000, 3000, 4900, 9000]);
});

test('Kino finishes the current sound chunk, listens at the seek, then fills the gap in order', async () => {
  const gate = block(), pieces = [], statuses = [];
  let time = 0;
  const sound = { sec: 72, async *pieces({ from, to, max }) {
    for (let t = from; t < to; t += max) yield { t, sec: Math.min(max, to - t) };
  } };
  const ear = film.makeEar({ sec: 72, lang: 'de', open: async () => sound, now: () => time,
    update: s => statuses.push([s.pending, s.eta]),
    listen: async (range, args) => {
      for await (const p of range.pieces({ from: args.from, max: 16 })) {
        pieces.push([p.t, p.t + p.sec]);
        if (p.t === 0) await gate.promise;
        time += 1200;
        args.on({ words: [[p.t, p.t + .3, String(p.t)]], done: p.t + p.sec });
      }
      return true;
    } });
  const run = ear.start();
  while (pieces.length === 0) await Promise.resolve();
  ear.focus(58);
  assert.equal(ear.snapshot().pending, true);
  gate.next();
  await run;
  assert.deepEqual(pieces, [[0, 16], [56, 72], [16, 32], [32, 48], [48, 56]]);
  assert.deepEqual(ear.snapshot().words.map(w => w[0]), [0, 16, 32, 48, 56]);
  assert.equal(ear.snapshot().covered, 72);
  assert.equal(ear.snapshot().pending, false);
  assert.ok(statuses.some(([pending, eta]) => pending && eta > 0));
});

test('Kino: a foreign subtitle keeps what is said and loses sounds and names; timing and other rows stay', () => {
  const cue = (t, at) => ({ tStartMs: at, dDurationMs: 900, segs: [{ utf8: t.replace(/\n/g, ' ') }], ...(t.includes('\n') ? { l: t.split('\n') } : {}) });
  const json = { events: [cue('[sighs]', 0), cue('- [door opens]\n- Who is there?', 1000), cue('JOHN: Stay here.', 2000), cue('(whispering) Come on.', 3000), cue('It was (almost) over.', 4000),
    cue('[music playing\nin the distance]', 5000), cue('Fine.', 6000), cue('- What?\n- MRS. HILL: Nothing.', 7000)] };
  const out = film.onlySpoken(json).events;
  assert.deepEqual(out.map(e => e.segs[0].utf8), ['- Who is there?', 'Stay here.', 'Come on.', 'It was (almost) over.', 'Fine.', '- What? - Nothing.']);
  assert.deepEqual(out.map(e => e.tStartMs), [1000, 2000, 3000, 4000, 6000, 7000]);
  assert.equal(out[0].l, undefined);
  assert.deepEqual(out[5].l, ['- What?', '- Nothing.']);
  assert.equal(out[4], json.events[6]);
});

test('Kino: the ear lets the translation of the playhead go first, but not while the viewer waits for it', async () => {
  const order = []; let ear, freed;
  const sound = { sec: 48, async *pieces({ from, to }) { for (let t = from; t < to; t += 16) { order.push('piece ' + t); yield { t, sec: 16, pcm: [] }; } } };
  ear = film.makeEar({ sec: 48, lang: 'en', open: async () => sound,
    calm: () => { order.push('calm'); return order.length > 3 ? undefined : new Promise(ok => { freed = ok; }); },
    listen: async (range, { from, on }) => { for await (const p of range.pieces({ from })) await on({ words: [], done: p.t + p.sec }); return true; } });
  ear.focus(20);
  const run = ear.start();
  for (let i = 0; i < 20; i++) await Promise.resolve();
  assert.equal(order[0], 'piece 18');                                       // the playhead itself is not heard yet: no waiting
  await new Promise(ok => setTimeout(ok, 5));
  assert.equal(order.at(-1), 'calm');
  freed(); await run;
  assert.equal(ear.snapshot().state, 'done');
  assert.ok(order.filter(x => x === 'calm').length >= 2);
});
