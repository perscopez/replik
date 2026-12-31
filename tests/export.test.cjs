const test = require('node:test'), assert = require('node:assert/strict');
const { Z } = require('./helpers.cjs');
const list = [
  { k: 'Haus|nn', w: 'Haus', cls: 'nn', tr: 'ev; yuva', pl: ['Häuser'], q: 'ot', at: 1766600000000, ex: [{ de: 'Das "alte" Haus, dort.', form: 'Haus', tr: 'Şu eski ev.', url: 'https://www.youtube.com/watch?v=abc', t: 61.4 }] },
  { k: 'anrufen|v', w: 'anrufen', cls: 'v', tr: 'aramak', v: ['ruft an', 'rief an', 'angerufen'], aux: ['haben'], q: 'e', at: 1766600000000, ex: [], note: '<b>+ Akk</b>' },
  { k: 'leer|a', w: 'leer', cls: 'a', tr: '', at: 1, ex: [] }
];
test('CSV quotes and links to the second', () => {
  const rows = Z.toCSV(list).split('\r\n');
  assert.equal(rows[0].replace('\ufeff', '').split(';').length, 9);
  assert.equal(rows[1].split(';')[1], 'das');
  assert.ok(rows[1].includes(';"ev; yuva";'));                                  // a semicolon in a meaning stays in its cell
  assert.ok(rows[1].includes('"Das ""alte"" Haus, dort."') && rows[1].includes('watch?v=abc&t=61s') && rows[1].includes('die Häuser'));
  assert.ok(rows[2].includes('ruft an · rief an · hat angerufen'));
});
test('Anki text has three columns and escapes HTML', () => {
  const l = Z.toAnki(list).trim().split('\n');
  assert.deepEqual(l.slice(0, 3), ['#separator:tab', '#html:true', '#tags column:3']);
  for (const x of l.slice(3)) assert.equal(x.split('\t').length, 3);
  assert.ok(l[3].includes('<b>Haus</b>') && l[4].includes('&lt;b&gt;'));
});
const VID = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const haus = { ...list[0], wg: { s: 'wait', id: 'u-1', at: 5 }, ex: [{ ...list[0].ex[0], url: VID }] };
test('Wortgarten file has only fields its importer takes', () => {
  const { cards } = Z.toWortgarten([haus, list[1], list[2]]);
  assert.equal(cards.length, 2);                                                 // a card without a meaning would be refused
  assert.deepEqual(cards[0], {
    id: 'u-1', word: 'Haus', article: 'das', plural: 'Häuser', meaning: 'ev; yuva', example: 'Das "alte" Haus, dort.', translation: 'Şu eski ev.',
    note: 'Replik · youtu.be/dQw4w9WgXcQ?t=61', due: 0, interval: 0, reviews: 0, created: 1766600000000, partOfSpeech: 'noun', source: 'https://tr.wiktionary.org/wiki/Haus'
  });
  assert.ok(cards[1].id.startsWith('replik-') && cards[1].article === '' && cards[1].note === '<b>+ Akk</b>\nReplik');
});
test('nobody checked an automatic sentence, so it is only a note', () => {
  const x = { ...haus.ex[0], auto: 1, title: 'Easy German 605' }, c = Z.toCard({ ...haus, ex: [x] }, 'a');
  assert.equal(c.example + c.translation, '');
  assert.equal(c.note, 'Replik · otomatik altyazı: „Das "alte" Haus, dort.“ · Easy German 605 · youtu.be/dQw4w9WgXcQ?t=61');
  const m = Z.toCard({ ...haus, ex: [{ ...haus.ex[0], trAuto: 1 }] }, 'a');
  assert.deepEqual([m.example, m.translation], ['Das "alte" Haus, dort.', '']);
});
test('sich, plural-only nouns and nouns with two genders', () => {
  const of = r => Z.toCard({ at: 1, ex: [], q: 'd', ...r }, 'a');
  assert.equal(of({ w: 'beeilen', cls: 'v', tr: 'acele etmek', rx: 2 }).word, 'sich beeilen');
  assert.equal(of({ w: 'waschen', cls: 'v', tr: 'yıkamak', rx: 1 }).word, 'waschen');       // can be reflexive, need not be
  const e = of({ w: 'Eltern', cls: 'n', tr: 'anne baba', pl: ['Eltern'] });
  assert.deepEqual([e.word, e.article, e.plural, e.pluralOnly], ['Eltern', '', '', true]);
  const j = of({ w: 'Joghurt', cls: 'nmn', tr: 'yoğurt' });
  assert.deepEqual([j.article, j.articleAmbiguous, j.pluralOnly], ['', true, undefined]);
  assert.equal(of({ w: 'Nasenhaar', cls: 'nn', tr: 'burun kılı', q: 'z' }).source, undefined);
  const b = of({ w: 'Beamte', st: 'Beamter', cls: 'nm', tr: 'memur', q: 'd', pl: ['Beamten'] });      // Wiktionary has the page under "Beamter"
  assert.deepEqual([b.word, b.article, /\/wiki\/Beamter$/.test(b.source)], ['Beamte', 'der', true]);
});
test('what a card is still missing', () => {
  assert.equal(Z.cardProblem({ w: 'Haus', tr: 'ev' }), '');
  assert.equal(Z.cardProblem({ w: 'Haus', tr: ' ' }), 'meaning');
  assert.equal(Z.cardProblem({ w: 'x'.repeat(191), tr: 'ev' }), 'word');
});

test('CSV preserves UTF-8 and puts formula-like input in text cells', () => {
  const csv = Z.toCSV([{ ...list[0], tr: ' =1+1', note: 'İç\r\t"ö"', ex: [{ de: '@wort', tr: '+2' }] }]);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.ok(csv.includes('die Häuser;\' =1+1;\'@wort;\'+2'));
  assert.ok(csv.includes('"İç\r\t""ö"""'));
});

test('Anki escapes comment markers and finds highlights before HTML encoding', () => {
  const row = Z.toAnki([{ ...list[0], w: '#Öl', ex: [{ de: '& und amp\t<Öl>', form: 'amp' }] }]).split('\n')[3];
  assert.equal(row.split('\t').length, 3);
  assert.ok(row.startsWith('&#35;Öl<br><br>&amp; und <b>amp</b> &lt;Öl&gt;'));
});

test('Anki keeps the lines of a note apart and still writes one row per word', () => {
  const rows = Z.toAnki([{ ...list[0], note: 'eins\r\nzwei\tdrei\nvier' }]).trim().split('\n');
  assert.equal(rows.length, 4);
  assert.ok(rows[3].includes('eins<br>zwei drei<br>vier\treplik'));
});

test('empty exports keep valid headers and an empty card collection', () => {
  assert.equal(Z.toCSV([]).split('\r\n').length, 2);
  assert.equal(Z.toAnki([]), '#separator:tab\n#html:true\n#tags column:3\n');
  assert.deepEqual(Z.toWortgarten([]), { cards: [] });
});

test('printableHTML builds a clean A4 two-across sheet without inline scripts or tinted fills', () => {
  const html = Z.printableHTML(list, '3 kelime');
  assert.ok(html.includes('@page { size: A4;'));
  assert.ok(html.includes('break-inside: avoid') && html.includes('page-break-inside: avoid'));
  assert.ok(!/<script/i.test(html));
  assert.ok(html.includes('<u>Haus</u>') && html.includes('&lt;b&gt;+ Akk&lt;/b&gt;'));
  assert.ok(!/#faf7f1|#fdfbf7|#f6f1e6/i.test(html));
});

test('the sheet pairs words in rows that are never split, and tells der, die, das apart without colour', () => {
  const many = Array.from({ length: 11 }, (_, i) => ({ ...list[0], w: 'Haus' + i }));
  const html = Z.printableHTML(many);
  assert.equal(html.split('class="row"').length - 1, 6);                          // two across, the odd one on its own row
  assert.ok(!html.includes('column-count'));                                      // WebKit prints CSS columns as one
  assert.ok(html.includes('<span class="n">das</span>') && html.includes('class="shape n"') && !html.includes('class="shape m"'));
  assert.ok(html.includes('id="ex" checked'));
  assert.equal(Z.printableHTML(list).split('class="row"').length - 1, 3);         // a handful: one large column
  assert.ok(!Z.printableHTML([{ ...list[1] }]).includes('id="ex"'));              // no sentences, no switch
});
test('a device-made meaning that is only a mark is not printed as "1"', () => {
  const html = Z.printableHTML([{ w: 'Tür', cls: 'nf', made: 1, tr: '', en: 'door', ex: [] }]);
  assert.ok(html.includes('<p class="tr" lang="en">door</p>'));
});
