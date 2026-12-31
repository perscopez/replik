'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { background, frame, vtt } = require('./world.cjs');

const B = background(), cues = (...lines) => lines.map((t, i) => [i * 3000, 2500, t]);
const heal = c => B.ask('heal', { cues: c }), text = r => r.cues.map(c => c[2]);
const did = r => Object.fromEntries((r.did || []).map(d => [d.k, d.n]));
const PLAIN = ['Ich weiß nicht, was du meinst.', 'Wir gehen heute in den Wald.', 'Das Kind spielt mit dem Ball.', 'Kommst du morgen wieder?', 'Er hat die ganze Nacht gelesen.', 'Die Tür war die ganze Zeit offen.', 'Niemand hat etwas gehört.', 'Dann nehmen wir eben den Zug.'];
/** words that look like one of the mistakes and are none */
const TRICKY = [
  'Ilse fliegt im Juli nach Israel.', 'Die neue Lehrerin liebt Poesie.', 'Das aktuelle Duell dauert schon lange.', 'Die KI läuft auf der DVD.', 'Im Internet steht viel Unsinn.',
  '- Kommst du?\n- Nein, ich bleibe.', 'Der Bauer und der Baum vor dem Haus', 'Manuel, die Steuer ist teuer!', 'Sie sagte: "Lass mich in Ruhe."', 'NEIN! Lass mich los!', 'Achtung: Der Zug fährt ab.',
  'Vielen Dank für die Untertitel.', 'Warum er das tut? Keine Ahnung.', 'Eva warnt den Wirt vor dem Sturm.', 'Die Masse der Busse steht im Stau.', 'Am Montag um 11 Uhr, ok?', 'Er wohnt in Soest, sie in Moers.', '[Musik]', 'Ludwig II. war König von Bayern.', 'Das ist ein Test. ..', 'Ja.', 'Ja.'
];

test('a proper German subtitle is left exactly as it is', async () => {
  assert.deepEqual(await heal(cues(...PLAIN, ...TRICKY, ...PLAIN)), {});
});
test('scanning mistakes go, but only where the dictionary knows the word that comes out', async () => {
  const r = await heal(cues(...PLAIN, 'lch habe lhren Brief gelesen.', 'ln der Ietzten Nacht war es kaIt.', 'Das gIaube ich nicht, AIter.', 'Der Name ist Xlorp.', ...PLAIN));
  assert.deepEqual(text(r).slice(8, 12), ['Ich habe Ihren Brief gelesen.', 'In der letzten Nacht war es kalt.', 'Das glaube ich nicht, Alter.', 'Der Name ist Xlorp.']);
  assert.deepEqual(r.did, [{ k: 'ocr', n: 7, text: '7 tarama hatası düzeltildi' }]);
});
test('a file without ä ö ü ß gets them back; words that are written so stay', async () => {
  const flat = l => l.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
  const lines = ['Ich weiß, dass die Straße schön ist.', 'Die neue Frau liebt Poesie.', 'Das Schloss ist über dem Fluss.', 'Er muss müde Füße haben.', 'Ein aktuelles Duell für Manuel.'];
  const all = Array.from({ length: 5 }, () => [...lines, ...PLAIN]).flat(), r = await heal(cues(...all.map(flat)));
  assert.deepEqual(text(r).slice(0, 13), all.slice(0, 13)); assert.deepEqual(Object.keys(did(r)), ['uml']);
});
test('a file in capitals becomes readable', async () => {
  const lines = ['DAS KIND SPIELT MIT DEM BALL.', 'ICH KOMME AUS DER DDR.', 'WIR FAHREN AUF DIE STRASSE.', 'KOMMST DU MORGEN WIEDER?'];
  const r = await heal(cues(...Array.from({ length: 6 }, () => lines).flat()));
  assert.deepEqual(text(r).slice(0, 4), ['Das Kind spielt mit dem Ball.', 'Ich komme aus der DDR.', 'Wir fahren auf die Straße.', 'Kommst du morgen wieder?']);
  assert.equal(r.did[0].k, 'gross');
});
test('credits, addresses, speakers, sounds and doubled lines', async () => {
  const r = await heal([...cues('Untertitel von SDI Media Group', ...PLAIN, 'www.OpenSubtitles.org', 'MANN: Wo ist mein Hut?', '[TÜR KNALLT] Wer ist da?'), [60000, 2000, 'Hier bin ich.'], [60500, 2000, 'Hier bin ich.'], [64000, 2000, 'Und jetzt?']]);
  assert.deepEqual(text(r), [...PLAIN, 'Wo ist mein Hut?', 'Wer ist da?', 'Hier bin ich.', 'Und jetzt?']);
  assert.deepEqual(did(r), { ad: 2, ses: 2, cift: 1 });
  assert.deepEqual(r.cues.at(-2).slice(0, 2), [60000, 2500]);
});

const film = (lines, ops = {}) => {
  const src = 'https://www.example.org/de.vtt', track = { kind: 'subtitles', srclang: 'de', label: 'Deutsch', src, getAttribute: () => src, track: null };
  return frame({ speed: 40, video: { querySelectorAll: () => [track] }, web: h => h === src ? new Response(vtt(lines.map((t, i) => [1 + i * 4, t]))) : null, ops: { translate: () => ({ tr: {}, native: null }), heal: a => B.ask('heal', a), ...ops } });
};
test('the page shows the repaired lines and says what was done', async () => {
  const f = await film(['Untertitel von Max Mustermann', 'lch komme gleich.', ...PLAIN]), m = await f.full('ok');
  assert.deepEqual(m.units.slice(0, 2).map(u => u.t), ['Ich komme gleich.', PLAIN[0]]); assert.equal(m.units[0].s, 5000);
  assert.deepEqual(m.did.map(d => [d.k, d.n]), [['ocr', 1], ['ad', 1]]);
  f.end();
});
test('nothing to repair, or no answer: the file as it is, and nothing is claimed', async () => {
  for (const ops of [{}, { heal: () => { throw new Error('x'); } }]) {
    const f = await film(PLAIN, ops), m = await f.full('ok');
    assert.deepEqual([m.units.map(u => u.t), m.did], [PLAIN, []]); f.end();
  }
});
