const { test } = require('node:test'), assert = require('node:assert/strict');
const { Z } = require('./helpers.cjs');

/** automatic captions as YouTube sends them: every word with an offset, lines cut at random */
const auto = (rows, start = 1000, step = 300) => {
  let t = start;
  return { events: [{ tStartMs: 0, dDurationMs: 99999 }, ...rows.map(r => {
    const w = r.split(' '), e = { tStartMs: t, dDurationMs: w.length * step + 1500, segs: w.map((x, i) => ({ utf8: (i ? ' ' : '') + x, tOffsetMs: i * step, acAsrConf: 0 })) };
    t += w.length * step; return e;
  })] };
};
const human = rows => ({ events: rows.map(([s, d, t]) => ({ tStartMs: s, dDurationMs: d, segs: [{ utf8: t }] })) });

test('automatic captions become sentences', () => {
  const u = Z.units(auto(['Hallo zusammen und willkommen. Heute gehen', 'wir in die Stadt. Kommst du', 'heute auch mit?']));
  assert.deepEqual(u.map(x => x.t), ['Hallo zusammen und willkommen.', 'Heute gehen wir in die Stadt.', 'Kommst du heute auch mit?']);
  for (const x of u) { assert.ok(x.e > x.s); assert.equal(x.w.length, x.t.split(' ').length); for (const [a, b] of x.w) assert.doesNotMatch(x.t.slice(a, b), /\s/); }
  for (let i = 1; i < u.length; i++) assert.ok(u[i].s >= u[i - 1].s);
});

test('a flash of a line joins its neighbour', () => {
  assert.deepEqual(Z.units(auto(['Oh je. Das war aber', 'knapp.'])).map(x => x.t), ['Oh je. Das war aber knapp.']);
});

test('long speech without punctuation is cut into readable lines', () => {
  const words = 'und dann sind wir noch weiter gefahren weil das Wetter so schön war'.split(' ');
  const rows = Array.from({ length: 12 }, (_, i) => words.slice(i % 6, i % 6 + 6).join(' '));
  const u = Z.units(auto(rows));
  assert.ok(u.length > 2);
  assert.ok(u.every(x => x.t.length <= 125), Math.max(...u.map(x => x.t.length)));
  assert.equal(u.map(x => x.t).join(' ').replace(/\s+/g, ' '), rows.join(' '), 'no word may get lost');
});

test('an automatic track without word times is cut into sentences too', () => {
  const u = Z.units(human([[0, 2000, 'Hallo zusammen. Heute gehen'], [2000, 2000, 'wir in die Stadt.']]), true);
  assert.deepEqual(u.map(x => x.t), ['Hallo zusammen.', 'Heute gehen wir in die Stadt.']);
  assert.ok(u.every(x => !x.w), 'guessed times must not drive the word bar');
});

test('human captions keep their lines, halves of a sentence are joined', () => {
  const u = Z.units(human([[0, 1500, 'Ich habe heute'], [1500, 1500, 'keine Zeit.'], [4000, 1000, 'Schade!']]));
  assert.deepEqual(u.map(x => x.t), ['Ich habe heute keine Zeit.', 'Schade!']);
  assert.equal(u[0].s, 0); assert.equal(u[0].e, 3000);
});

test('human cues that stop in the middle of a sentence are cut again at the sentence ends', () => {
  const u = Z.units(human([[0, 4000, 'Guten Morgen! Wir fangen heute mit einer kurzen'], [4000, 4000, 'Übung an. Danach macht ihr am 3. Mai eine längere'], [8000, 2000, 'Pause. Einverstanden?'], [10000, 2000, 'Gut. Sehr gut.']]));
  assert.deepEqual(u.map(x => x.t), ['Guten Morgen!', 'Wir fangen heute mit einer kurzen Übung an.', 'Danach macht ihr am 3. Mai eine längere Pause.', 'Einverstanden?', 'Gut. Sehr gut.']);
  assert.ok(u.every((x, i) => x.e > x.s && (!i || x.s >= u[i - 1].e - 1)), 'times stay in order');
  assert.ok(u[1].s > 800 && u[1].s < 1500 && u[1].e > 4600 && u[1].e < 5400, 'a cue shares its time out over its words');
});

test('a very long human sentence is only cut where its cues were cut', () => {
  const a = 'Weil der Bus gestern wieder nicht gekommen ist, bin ich', b = 'mit dem alten Fahrrad meiner Schwester zur Arbeit gefahren und', c = 'habe dabei meine Tasche verloren.';
  assert.deepEqual(Z.units(human([[0, 3000, a], [3000, 3000, b], [6000, 2000, c]])).map(x => x.t), [a, b, c].reduce((o, t) => { const l = o[o.length - 1]; if (l && l.length + t.length < 90) o[o.length - 1] += ' ' + t; else o.push(t); return o; }, []));
});

test('sound descriptions are marked', () => {
  const u = Z.units(human([[0, 1000, '[Musik]'], [1000, 1000, 'Guten Tag.']]));
  assert.equal(u[0].x, 1); assert.equal(u[1].x, undefined);
});

test('Turkish lines land on the German line spoken at the same time', () => {
  const u = Z.units(human([[0, 2000, 'Guten Morgen.'], [2000, 2000, 'Wie geht es dir?'], [6000, 1000, 'Gut.']]));
  assert.deepEqual(Z.align(u, human([[100, 1900, 'Günaydın.'], [2100, 1800, 'Nasılsın?'], [6000, 1000, 'İyiyim.']])), ['Günaydın.', 'Nasılsın?', 'İyiyim.']);
});

test('current line', () => {
  const u = Z.units(human([[1000, 1000, 'Eins.'], [3000, 1000, 'Zwei.']]));
  assert.equal(Z.at(u, 500), -1); assert.equal(Z.at(u, 1000), 0); assert.equal(Z.at(u, 2500), 0); assert.equal(Z.at(u, 9000), 1);
});

test('track choice: human German before automatic, Turkish only from humans', () => {
  const T = (lang, kind, name = '') => ({ lang, kind, name });
  let p = Z.pickTracks([T('de', 'asr'), T('de', ''), T('tr', 'asr'), T('en', '')]);
  assert.equal(p.de.kind, ''); assert.equal(p.deAsr.kind, 'asr'); assert.equal(p.deAsr.lang, 'de'); assert.equal(p.tr, null); assert.equal(p.spoken, 'de');
  p = Z.pickTracks([T('de-DE', '', 'Deutsch (CC)'), T('de', '', 'Deutsch'), T('tr', '')]);
  assert.equal(p.de.name, 'Deutsch'); assert.equal(p.deAsr, null); assert.equal(p.tr.lang, 'tr'); assert.equal(p.other, null);
  const deAsrOnly = Z.pickTracks([T('de', 'asr'), T('en', '')]);
  assert.equal(deAsrOnly.de.kind, 'asr'); assert.equal(deAsrOnly.deAsr, null);
  const enOnly = Z.pickTracks([T('en', 'asr')]);
  assert.equal(enOnly.de, null); assert.equal(enOnly.deAsr, null); assert.equal(enOnly.other.lang, 'en');
  const multi = Z.pickTracks([T('fr', 'asr'), T('en', ''), T('tr', '')]);
  assert.equal(multi.de, null); assert.equal(multi.deAsr, null); assert.equal(multi.other.lang, 'en');
  const trSpoken = Z.pickTracks([T('tr', 'asr'), T('tr', ''), T('en', '')]);
  assert.equal(trSpoken.other.lang, 'tr'); assert.equal(trSpoken.deAsr, null);
});

test('track choice: ignores inactive YouTube AI auto-dub ASR tracks, keeps active dub or original German ASR', () => {
  const T = (lang, kind, extra = {}) => ({ lang, kind, name: '', ...extra });
  // Non-German video with YouTube AI auto-dub (e.g. Korean movie trailer pUKS3C1XkQE with real human Turkish .tr):
  // inactive auto-dub ASR tracks (dub: 1) including a.de-DE must NOT be picked; human .tr wins cleanly.
  const puks = Z.pickTracks([
    T('fr-FR', 'asr', { id: 'a.fr-FR', dub: 1 }),
    T('de-DE', 'asr', { id: 'a.de-DE', dub: 1 }),
    T('hi', 'asr', { id: 'a.hi', dub: 1 }),
    T('tr', '', { id: '.tr' })
  ]);
  assert.equal(puks.de, null);
  assert.equal(puks.deAsr, null);
  assert.equal(puks.other.id, '.tr');
  assert.equal(puks.tr.id, '.tr');

  // Same video if user explicitly switched YouTube Audio Track to German auto-dub (dub: 2): a.de-DE matches active audio.
  const switchedToDeDub = Z.pickTracks([
    T('fr-FR', 'asr', { id: 'a.fr-FR', dub: 1 }),
    T('de-DE', 'asr', { id: 'a.de-DE', dub: 2 }),
    T('tr', '', { id: '.tr' })
  ]);
  assert.equal(switchedToDeDub.de.id, 'a.de-DE');
  assert.equal(switchedToDeDub.tr.id, '.tr');

  // Real German video with AI auto-dubs into English/Spanish: real German ASR (no dub flag) stays primary and deAsr!
  const realDeWithDubs = Z.pickTracks([
    T('de', '', { id: '.de', name: 'Deutsch' }),
    T('de', 'asr', { id: 'a.de' }),
    T('en-US', 'asr', { id: 'a.en-US', dub: 1 }),
    T('es-US', 'asr', { id: 'a.es-US', dub: 1 })
  ]);
  assert.equal(realDeWithDubs.de.id, '.de');
  assert.equal(realDeWithDubs.deAsr.id, 'a.de');
  assert.equal(realDeWithDubs.spoken, 'de');

  // Non-German video with ONLY inactive auto-dub ASR tracks and no human subs: pick nothing instead of hallucinated dub ASR.
  const dubOnly = Z.pickTracks([T('de-DE', 'asr', { id: 'a.de-DE', dub: 1 }), T('fr-FR', 'asr', { id: 'a.fr-FR', dub: 1 })]);
  assert.equal(dubOnly.de, null);
  assert.equal(dubOnly.other, null);
});

test('alignWords attaches real ASR word timestamps onto human German units', () => {
  const units = Z.units(human([
    [1000, 2400, 'Hallo zusammen! Die Straße ist sehr schön.'],
    [3500, 2200, 'Wir gehen heute noch ins Café.']
  ]));
  // punctuation/case/ß differences ("strasse" vs "Straße") + 1 misheard word ("schwer" vs "sehr")
  const asr = auto([
    'hallo zusammen die strasse ist schwer schön',
    'wir gehen heute noch ins café'
  ], 1000, 350);
  const count = Z.alignWords(units, asr);
  assert.equal(count, 2);

  for (const u of units) {
    assert.ok(Array.isArray(u.w), 'every human German unit gets u.w');
    assert.equal(u.w.length, u.t.split(' ').length);
    for (let i = 0; i < u.w.length; i++) {
      const [a, b, ms] = u.w[i];
      assert.equal(u.t.slice(a, b), u.t.split(' ')[i]);
      assert.doesNotMatch(u.t.slice(a, b), /\s/);
      if (i > 0) assert.ok(ms >= u.w[i - 1][2], 'timestamps stay non-decreasing');
    }
  }
  // Exact ASR timestamps on matched words (including ß -> ss), interpolated on misheard "sehr"
  assert.deepEqual(units[0].w.map(x => x[2]), [1000, 1350, 1700, 2050, 2400, 2750, 3100]);
  assert.deepEqual(units[1].w.map(x => x[2]), [3450, 3800, 4150, 4500, 4850, 5200]);
});

test('alignWords skips off-script/English lines and sound tags while aligning surrounding German units', () => {
  const units = Z.units(human([
    [1000, 1800, 'Guten Morgen zusammen!'],
    [3000, 800, '[Musik]'],
    [4000, 2200, 'Welcome to our brand new episode today.'],
    [6500, 2000, 'Heute lernen wir neue Wörter.']
  ]));
  const asr = {
    events: [
      { tStartMs: 1050, dDurationMs: 1600, segs: [{ utf8: 'guten', tOffsetMs: 0 }, { utf8: ' morgen', tOffsetMs: 350 }, { utf8: ' zusammen', tOffsetMs: 750 }] },
      { tStartMs: 4050, dDurationMs: 2000, segs: [{ utf8: 'willkommen', tOffsetMs: 0 }, { utf8: ' zu', tOffsetMs: 400 }, { utf8: ' unserer', tOffsetMs: 700 }, { utf8: ' neuen', tOffsetMs: 1100 }, { utf8: ' folge', tOffsetMs: 1500 }] },
      { tStartMs: 6550, dDurationMs: 1900, segs: [{ utf8: 'heute', tOffsetMs: 0 }, { utf8: ' lernen', tOffsetMs: 350 }, { utf8: ' wir', tOffsetMs: 700 }, { utf8: ' neue', tOffsetMs: 1000 }, { utf8: ' wörter', tOffsetMs: 1400 }] }
    ]
  };
  const count = Z.alignWords(units, asr);
  assert.equal(count, 2);
  assert.ok(units[0].w);
  assert.equal(units[1].w, undefined);
  assert.equal(units[2].w, undefined, 'English cue must not get bogus German word tracking');
  assert.ok(units[3].w);
  assert.deepEqual(units[0].w.map(x => x[2]), [1050, 1400, 1800]);
  assert.deepEqual(units[3].w.map(x => x[2]), [6550, 6900, 7250, 7550, 7950]);
});

test('alignWords refuses tracks without tOffsetMs word timestamps', () => {
  const units = Z.units(human([[1000, 2000, 'Guten Morgen zusammen.'], [3200, 2000, 'Wie geht es dir?']]));
  const humanStyle = human([[1000, 2000, 'Guten Morgen zusammen.'], [3200, 2000, 'Wie geht es dir?']]);
  assert.equal(Z.alignWords(units, humanStyle), 0);
  assert.ok(units.every(u => u.w === undefined));
});

test('alignWords handles ~1.5s timing offset between human cues and ASR timestamps', () => {
  // ASR shifted +1.5s relative to human cues
  const lateUnits = Z.units(human([
    [1000, 2200, 'Heute gehen wir ins Kino.'],
    [3500, 2200, 'Danach essen wir noch Pizza.']
  ]));
  const lateAsr = auto(['heute gehen wir ins kino', 'danach essen wir noch pizza'], 2500, 350);
  assert.equal(Z.alignWords(lateUnits, lateAsr), 2);
  assert.deepEqual(lateUnits[0].w.map(x => x[2]), [2500, 2850, 3200, 3550, 3900]);
  assert.deepEqual(lateUnits[1].w.map(x => x[2]), [4250, 4600, 4950, 5300, 5650]);

  // ASR shifted -1.5s relative to human cues
  const earlyUnits = Z.units(human([
    [3000, 2200, 'Heute gehen wir ins Kino.'],
    [5500, 2200, 'Danach essen wir noch Pizza.']
  ]));
  const earlyAsr = auto(['heute gehen wir ins kino', 'danach essen wir noch pizza'], 1500, 350);
  assert.equal(Z.alignWords(earlyUnits, earlyAsr), 2);
  assert.deepEqual(earlyUnits[0].w.map(x => x[2]), [1500, 1850, 2200, 2550, 2900]);
  assert.deepEqual(earlyUnits[1].w.map(x => x[2]), [3250, 3600, 3950, 4300, 4650]);
});

test('alignWords stays local with repeated words, handles edge mishearings, dashes, and idempotency', () => {
  const units = Z.units(human([
    [1000, 2000, 'Das ist ein Haus.'],
    [3200, 2200, '- Ein sehr großes Haus — oder?']
  ]));
  const asr = {
    events: [
      { tStartMs: 1000, dDurationMs: 1600, segs: [{ utf8: 'das', tOffsetMs: 0 }, { utf8: ' ist', tOffsetMs: 350 }, { utf8: ' ein', tOffsetMs: 700 }, { utf8: ' haus', tOffsetMs: 1050 }] },
      // leading "Ein" misheard as "Kein", trailing "oder" misheard as "otter"
      { tStartMs: 3300, dDurationMs: 2000, segs: [{ utf8: 'kein', tOffsetMs: 0 }, { utf8: ' sehr', tOffsetMs: 400 }, { utf8: ' grosses', tOffsetMs: 800 }, { utf8: ' haus', tOffsetMs: 1200 }, { utf8: ' otter', tOffsetMs: 1600 }] }
    ]
  };
  assert.equal(Z.alignWords(units, asr), 2);
  // First unit must NOT jump into the second unit's "ein" / "haus"
  assert.deepEqual(units[0].w.map(x => x[2]), [1000, 1350, 1700, 2050]);
  // Standalone dashes skipped; matched words exact; leading & trailing misheard words monotonic
  assert.deepEqual(units[1].w.map(([a, b]) => units[1].t.slice(a, b)), ['Ein', 'sehr', 'großes', 'Haus', 'oder?']);
  const t1 = units[1].w.map(x => x[2]);
  assert.equal(t1[1], 3700); assert.equal(t1[2], 4100); assert.equal(t1[3], 4500);
  assert.ok(t1[0] >= 3200 && t1[0] < t1[1], 'leading unmatched stepped backward within unit');
  assert.ok(t1[4] > t1[3] && t1[4] <= 5400, 'trailing unmatched distributed within unit');
  // Idempotent: already-aligned units are not touched again
  assert.equal(Z.alignWords(units, asr), 0);
});

/* ---- full stops put in later by Apple's model ---- */
const plain = ['ja hallo und herzlich willkommen heute sind', 'wir in berlin und wir fragen die leute', 'was sie am liebsten essen also ich esse', 'gern pizza aber mein bruder mag lieber', 'nudeln mit tomatensoße und meine schwester', 'isst nur salat das finde ich komisch', 'weil salat doch keine richtige mahlzeit ist', 'oder was denkst du darüber sag es uns'];
const written = 'Ja, hallo und herzlich willkommen! Heute sind wir in Berlin und wir fragen die Leute, was sie am liebsten essen. Also ich esse gern Pizza, aber mein Bruder mag lieber Nudeln mit Tomatensoße und meine Schwester isst nur Salat. Das finde ich komisch, weil Salat doch keine richtige Mahlzeit ist. Oder was denkst du darüber? Sag es uns.';
const words = u => u.map(x => x.t).join(' ').toLowerCase().replace(/[^\p{L}\d ]/gu, '').replace(/ +/g, ' ');

test('only captions without punctuation are handed to the model', () => {
  assert.equal(Z.mender(auto(['Hallo zusammen und willkommen. Heute gehen', 'wir in die Stadt. Kommst du', 'heute auch mit? Ja, gern.'])), null);
  const M = Z.mender(auto(plain));
  assert.ok(M.parts.length);
  // every word belongs to exactly one part
  assert.equal(M.parts[0].a, 0);
  for (let i = 1; i < M.parts.length; i++) assert.equal(M.parts[i].a, M.parts[i - 1].b);
  assert.equal(M.parts.at(-1).b, plain.join(' ').split(' ').length);
  // before the first answer the lines are those of always
  assert.deepEqual(M.units().map(x => [x.s, x.e, x.t, x.w]), Z.units(auto(plain), true).map(x => [x.s, x.e, x.t, x.w]));
});

test('marks and capitals are taken over, words stay as they were heard', () => {
  const M = Z.mender(auto(plain)), before = words(M.units());
  // the model heard "nudeln" differently and left out a word: neither may reach the line
  assert.equal(M.take(0, written.replace('Nudeln', 'Spätzle').replace('am liebsten', 'liebsten')), true);
  const u = M.units();
  assert.equal(words(u), before);
  assert.deepEqual(u.map(x => x.t), ['Ja, hallo und herzlich willkommen!', 'Heute sind wir in Berlin und wir fragen die Leute, was sie am liebsten essen.', 'Also ich esse gern Pizza,', 'aber mein Bruder mag lieber nudeln mit Tomatensoße und meine Schwester isst nur Salat.', 'Das finde ich komisch, weil Salat doch keine richtige Mahlzeit ist.', 'Oder was denkst du darüber?', 'Sag es uns.']);
  for (const x of u) { assert.ok(x.e > x.s); for (const [a, b] of x.w) assert.doesNotMatch(x.t.slice(a, b), /\s/); }
  for (let i = 1; i < u.length; i++) { assert.ok(u[i].s >= u[i - 1].s); assert.equal(u[i].i, i); }
});

test('an invented answer is refused', () => {
  const M = Z.mender(auto(plain)), before = M.units().map(x => x.t);
  assert.equal(M.take(0, 'Albanien liegt im Südosten Europas. Die Hauptstadt ist Tirana, und das Land hat eine lange Küste am Mittelmeer. Viele Touristen kommen im Sommer dorthin.'), false);
  assert.equal(M.take(0, ''), false);
  assert.deepEqual(M.units().map(x => x.t), before);
});

test('the line being read keeps its words when the others are cut again', () => {
  const M = Z.mender(auto(plain)), line = M.units()[1];
  M.take(0, written);
  const now = M.units(line).find(x => x.a === line.a);
  assert.ok(now, 'the line is still there');
  assert.equal(now.b, line.b);
  assert.equal(words(M.units(line)), words(M.units()));
});

/* ---- WebVTT / SRT and pre-parsed cue arrays ---- */
test('parseVtt handles WebVTT v3, SRT commas, tags, entities, multi-line cues and notes', () => {
  const vtt = '\ufeffWEBVTT v3\r\n\r\nNOTE header comment\r\nsecond line\r\n\r\n1\r\n00:00:01.630 --> 00:00:03.097 align:start\r\n<i>Kids, I never would have</i>\r\n\r\n2\r\n00:00:03,198 --> 00:00:05,063\r\nmet your mother &amp; father\r\nwithout {\\an8}luck.\r\n\r\n00:06.000 --> 00:08.500\r\n[Musik]\r\n\r\n4\r\n00:00:10.000 --> 00:00:12.000\r\n-Guten Tag.\r\n-Hallo &quot;Freund&quot;!\r\n';
  const j = Z.parseVtt(vtt);
  assert.equal(j.events.length, 4);
  assert.equal(j.events[0].tStartMs, 1630);
  assert.equal(j.events[0].dDurationMs, 1467);
  assert.equal(j.events[0].segs[0].utf8, 'Kids, I never would have');
  assert.equal(j.events[1].segs[0].utf8, 'met your mother & father without luck.');
  assert.equal(j.events[2].tStartMs, 6000);
  assert.equal(j.events[3].segs[0].utf8, '-Guten Tag. -Hallo "Freund"!');

  const u = Z.units(j, false);
  assert.equal(u[0].t, 'Kids, I never would have met your mother & father without luck.');
  assert.equal(u[0].s, 1630);
  assert.equal(u[1].x, 1);
  assert.equal(u[2].t, '– Guten Tag. – Hallo "Freund"!');
});

test('fromCues applies sync offset and rate cleanly', () => {
  const cues = [
    { start: 1.63, end: 3.097, text: '<i>Kids, I never would have</i>' },
    { start: 3.198, end: 5.063, text: 'met your mother\nwithout a little luck.' }
  ];
  const j = Z.fromCues(cues, 0.07, 1);
  assert.equal(j.events.length, 2);
  assert.equal(j.events[0].tStartMs, 1700);
  assert.equal(j.events[0].dDurationMs, 1467);
  assert.equal(j.events[1].segs[0].utf8, 'met your mother without a little luck.');
  const scaled = Z.fromCues([{ start: 2, end: 4, text: 'Hallo.' }], 0.1, 1.04);
  assert.equal(scaled.events[0].tStartMs, 2180);
  assert.equal(scaled.events[0].dDurationMs, 2080);
  // Negative offset clamps cleanly to >= 0
  const neg = Z.fromCues([{ start: 1.0, end: 2.5, text: 'Hallo.' }], -5, 1);
  assert.equal(neg.events[0].tStartMs, 0);
  assert.ok(neg.events[0].dDurationMs >= 200);
  // Units join the two halves into one full sentence
  const u = Z.units(j, false);
  assert.equal(u.length, 1);
  assert.equal(u[0].t, 'Kids, I never would have met your mother without a little luck.');
});

test('pickTracks respects active track, release notes, and fallback others list', () => {
  const T = (lang, name, extra = {}) => ({ lang, kind: '', name, ...extra });
  // Active English 3 track comes first in other/others
  const englishActive = Z.pickTracks([
    T('en', 'English'),
    T('en', 'English 2', { note: 'TV' }),
    T('en', 'English 3', { note: 'TV', active: true }),
    T('ar', 'Arabic', { note: 'DVD' }),
    T('tr', 'Turkish', { note: 'TV' })
  ]);
  assert.equal(englishActive.de, null);
  assert.equal(englishActive.other.name, 'English 3');
  assert.equal(englishActive.others[0].name, 'English 3');
  assert.equal(englishActive.others[1].lang, 'tr');

  // If active track is a language without de pack (e.g. Czech), others keeps English & Turkish right behind it
  const czechActive = Z.pickTracks([
    T('en', 'English'),
    T('cs', 'Czech', { active: true }),
    T('tr', 'Turkish')
  ]);
  assert.deepEqual(czechActive.others.map(t => t.lang), ['cs', 'en', 'tr']);

  // Active German track always wins over non-active German tracks
  const deActive = Z.pickTracks([
    T('de', 'German', { note: 'DVD' }),
    T('de', 'German 2', { note: 'TV', active: true })
  ]);
  assert.equal(deActive.de.name, 'German 2');

  // Non-active German track matches active track release note when available
  const deNote = Z.pickTracks([
    T('en', 'English 3', { note: 'TV', active: true }),
    T('de', 'German', { note: 'DVD' }),
    T('de', 'German 2', { note: 'TV' })
  ]);
  assert.equal(deNote.de.name, 'German 2');

  // Target translation language picks matching human track (tr / en / fr)
  const multi = [T('de', 'Deutsch'), T('tr', 'Türkçe'), T('en', 'English'), T('fr', 'Français')];
  assert.equal(Z.pickTracks(multi, 'tr').tr.lang, 'tr');
  assert.equal(Z.pickTracks(multi, 'en').tr.lang, 'en');
  assert.equal(Z.pickTracks(multi, 'fr').tr.lang, 'fr');
});

test('parseVtt repairs double-encoded UTF-8 mojibake without touching valid UTF-8', () => {
  const broken = 'WEBVTT\n\n1\n00:00:08.918 --> 00:00:11.557\nWir sind doch schon zu spÃ¤t.\n\n2\n00:00:16.318 --> 00:00:19.469\nWeihnachtsvorfÃ¼hrung auÃŸerhalb! Ã„pfel, Ã–l, Ãœbung.\n\n3\n00:00:20.000 --> 00:00:22.000\nÃ‡ocuklar yÃ¼zÃ¼nden Ã¶nce.\n';
  const j = Z.parseVtt(broken);
  assert.equal(j.events[0].segs[0].utf8, 'Wir sind doch schon zu spät.');
  assert.equal(j.events[1].segs[0].utf8, 'Weihnachtsvorführung außerhalb! Äpfel, Öl, Übung.');
  assert.equal(j.events[2].segs[0].utf8, 'Çocuklar yüzünden önce.');

  const valid = 'WEBVTT\n\n1\n00:00:01.000 --> 00:00:03.000\nSchöne Grüße, çocuklar, öğle.\n';
  assert.equal(Z.parseVtt(valid).events[0].segs[0].utf8, 'Schöne Grüße, çocuklar, öğle.');
});

test('parseVtt filters storyboard thumbnail sprite VTTs, decodeSub handles Windows-1252, and pickTracks isolates und', () => {
  const spriteVtt = [
    'WEBVTT',
    '',
    '00:00:00.000 --> 00:00:05.000',
    'https://cdn.example/thumbs/sprite01.jpg#xywh=0,0,160,90',
    '',
    '00:00:05.000 --> 00:00:10.000',
    'thumbs/sprite01.webp#xywh=160,0,160,90',
    ''
  ].join('\n');
  assert.deepEqual(Z.parseVtt(spriteVtt).events, []);

  // Windows-1252 bytes for "1\n00:00:01,000 --> 00:00:03,000\nFür größere Übungen!\n" (ü=0xFC, ö=0xF6, ß=0xDF, Ü=0xDC)
  const str = '1\n00:00:01,000 --> 00:00:03,000\nF\u00FCr gr\u00F6\u00DFere \u00DCbungen!\n';
  const win1252 = Uint8Array.from([...str].map(ch => ch.charCodeAt(0)));
  const decoded = Z.decodeSub(win1252);
  assert.equal(decoded, '1\n00:00:01,000 --> 00:00:03,000\nFür größere Übungen!\n');
  assert.deepEqual(Z.units(Z.parseVtt(decoded), false).map(x => x.t), ['Für größere Übungen!']);

  // pickTracks never picks lang:"und" as German or before real languages
  const p = Z.pickTracks([{ lang: 'und', id: 'hash.srt' }, { lang: 'en', id: 'en.vtt' }]);
  assert.equal(p.de, null);
  assert.equal(p.other.id, 'en.vtt');
  const pOnlyUnd = Z.pickTracks([{ lang: 'und', id: 'hash.srt' }]);
  assert.equal(pOnlyUnd.de, null);
  assert.equal(pOnlyUnd.other, null);
});

/* ---- damaged files ---- */
const one = t => Z.units(Z.parseVtt('00:00:01,000 --> 00:00:05,000\n' + t + '\n'), false);
test('a broken character number costs that character, not the file', () => {
  assert.equal(one('Sch&#246;n&#x110000;, &#xD800;dass &Uuml;bung hilft&#99999999999;.')[0].t, 'Schön, dass Übung hilft.');
});
test('Turkish files in the old Turkish encoding, and those once read as Western European', () => {
  const text = 'Işık açık değil. Şimdi yağmur yağıyor, İzmir’de değiliz.', from = 'ıİşŞğĞ’', to = [0xFD, 0xDD, 0xFE, 0xDE, 0xF0, 0xD0, 0x92];
  const bytes = Uint8Array.from('00:00:01,000 --> 00:00:05,000\n' + text, c => from.includes(c) ? to[from.indexOf(c)] : c.charCodeAt(0));
  const read = Z.decodeSub(bytes);
  assert.match(read, /Iþýk/);
  assert.equal(Z.units(Z.parseVtt(read), false).map(u => u.t).join(' '), text);
  for (const t of ['Der Þór und die Frau Nývltová wohnen hier.', 'Það er gott að sjá þig. Það var æði, þú ert góð.', 'Çok güzel değil mi? Işık var.']) assert.equal(one(t).map(u => u.t).join(' '), t);
});
test('two speakers in one cue get a line each when there is time to read them', () => {
  const [a, b] = one('- Wo bist du denn gewesen?\n- Hier drüben im Garten.');
  assert.equal(a.t, '– Wo bist du denn gewesen?'); assert.equal(b.t, '– Hier drüben im Garten.');
  assert.ok(a.s === 1000 && a.e === b.s && b.e === 5000 && a.e > 2900 && a.e < 3300);
  assert.equal(one('- Das ist gut – Sehr gut sogar.').length, 1);
  assert.equal(one('Er kam. – Dann ging er wieder nach Hause.').length, 1);
});

test('multi-speaker dash normalization cleans glued/double dashes without breaking numbers or fragments', () => {
  const u = Z.units(human([
    [1000, 1800, '-Hallo, komm rein!'],
    [3000, 1800, '-- Hallo zusammen.'],
    [5000, 1800, '–Hallo!'],
    [7000, 2200, '-5 °C sind heute draußen.'],
    [9500, 2000, '-teil des großen Plans.'],
    [12000, 4200, '--Kommst du heute mit? --Ja, sehr gerne!']
  ]), false);
  assert.deepEqual(u.map(x => x.t), [
    '– Hallo, komm rein!',
    '– Hallo zusammen.',
    '– Hallo!',
    '-5 °C sind heute draußen.',
    '-teil des großen Plans.',
    '– Kommst du heute mit?',
    '– Ja, sehr gerne!'
  ]);
});

test('SDH speaker labels and glued stage directions normalize cleanly without corrupting German morphology', () => {
  const u = Z.units(human([
    [1000, 2200, '[Erzähler]: Wir beginnen unsere Reise.'],
    [3500, 2000, '- (Off): Und plötzlich wurde es still.'],
    [6000, 2000, ': Danach ging alles sehr schnell.'],
    [8500, 2200, '[Lachen]Hallo zusammen[Applaus]'],
    [11000, 2200, '(Musik)Guten Abend an alle Zuschauer:innen!'],
    [13500, 2200, 'Die Mitarbeiter(innen) halten das für (Un)sinn um 12:30 Uhr.'],
    [16000, 2000, 'SPRECHER:Heute berichten wir live.']
  ]), false);
  assert.deepEqual(u.map(x => x.t), [
    'Wir beginnen unsere Reise.',
    '– Und plötzlich wurde es still.',
    'Danach ging alles sehr schnell.',
    '[Lachen] Hallo zusammen [Applaus]',
    '(Musik) Guten Abend an alle Zuschauer:innen!',
    'Die Mitarbeiter(innen) halten das für (Un)sinn um 12:30 Uhr.',
    'SPRECHER: Heute berichten wir live.'
  ]);
});

test('zero-duration, overlapping cues and tiny 1–80ms micro-gaps stay continuous and safe for Z.at', () => {
  const u = Z.units(human([
    [1000, 1960, 'Erster Satz.'],          // ends 2960 -> 40ms gap to 3000 (bridged!)
    [3000, 0, 'Zweiter Satz.'],            // zero dDurationMs -> gets safe positive duration
    [4500, 3000, 'Dritter Satz.'],         // overlaps 4th cue at 6000 -> clamped to 6000
    [6000, 1800, 'Vierter Satz.'],
    [9000, 1500, 'Fünfter Satz.']          // 1200ms gap -> NOT bridged
  ]), false);
  assert.equal(u[0].e, 3000, '40ms inter-cue gap bridged seamlessly');
  assert.ok(u[1].e > u[1].s && u[1].e <= 4500, 'zero-duration cue repaired cleanly');
  assert.equal(u[2].e, 6000, 'overlap clamped to next cue start');
  assert.equal(u[3].e, 7800, 'real pause (>80ms) is preserved');
  assert.equal(Z.at(u, 2980), 0);
  assert.ok(2980 < u[0].e, 'no dead gap inside bridged 40ms boundary');
  assert.equal(Z.at([], 1000), -1);
  assert.equal(Z.at(u, NaN), -1);
  assert.equal(Z.at(u, -50), -1);
});

test('alignWords tracks gradual >5s drift across a long video and recovers from a sudden mid-video jump', () => {
  // 40 cues with gradual drift from 0ms -> +6500ms, then a sudden +7000ms jump (total +13.5s)
  const vocab = [
    'Heute sprechen wir über Geschichte und Kultur.',
    'Morgen fahren wir gemeinsam nach Berlin.',
    'Dieses Museum hat viele alte Gemälde.',
    'Im Sommer scheint die Sonne besonders lange.'
  ];
  const hRows = [], asrEvents = [];
  for (let i = 0; i < 50; i++) {
    const s = 10000 + i * 10000; // every 10s (spans >8 minutes of timeline)
    const text = vocab[i % vocab.length];
    hRows.push([s, 3200, text]);
    const drift = i < 35 ? Math.round(i * 190) : 6500 + 7000; // gradual to +6.5s, then sudden +7s cut jump!
    const words = text.toLowerCase().replace(/[.!?]/g, '').split(' ');
    asrEvents.push({
      tStartMs: s + drift,
      dDurationMs: words.length * 320 + 600,
      segs: words.map((w, k) => ({ utf8: (k ? ' ' : '') + w, tOffsetMs: k * 320 }))
    });
  }
  const units = Z.units(human(hRows), false);
  const aligned = Z.alignWords(units, { events: asrEvents });
  assert.ok(aligned >= 47, `expected >=47/50 cues aligned across gradual drift + jump, got ${aligned}`);
  // Check late gradual-drift cue (i=34, drift=+6460ms — beyond old 3.5s fixed window!)
  assert.ok(units[34].w, 'cue at +6.5s gradual drift must still align');
  assert.equal(units[34].w[0][2], 10000 + 34 * 10000 + Math.round(34 * 190));
  // Check post-jump recovered cue (i=45, drift=+13500ms!)
  assert.ok(units[45].w, 'cue after sudden +7s jump must recover and align');
  assert.equal(units[45].w[0][2], 10000 + 45 * 10000 + 13500);
});

test('alignWords masks inline bracket stage tags without stealing spoken timestamps', () => {
  const units = Z.units(human([
    [1000, 2600, '[Lachen] Das war wirklich lustig!']
  ]), false);
  const asr = auto(['das war wirklich lustig'], 1100, 350);
  assert.equal(Z.alignWords(units, asr), 1);
  assert.deepEqual(units[0].w.map(([a, b]) => units[0].t.slice(a, b)), ['Das', 'war', 'wirklich', 'lustig!']);
  assert.deepEqual(units[0].w.map(x => x[2]), [1100, 1450, 1800, 2150]);
});
