const { test } = require('node:test'), assert = require('node:assert/strict');
const { Z, dict } = require('./helpers.cjs');

/** analyses the lines; at('ruft') -> what the dictionary found for that word */
async function read(...lines) {
  const D = await dict(), r = Z.analyse(D, lines);
  const flat = lines.flatMap((l, u) => r.lines[u].map(t => ({ ...t, t: l.slice(t.a, t.b), u })));
  return { D, r, at: (w, n = 0) => { const t = flat.filter(x => x.t === w)[n]; const id = t.c[0] && t.c[0][0]; return { ...t, id, h: id == null ? null : r.heads[id], code: t.c[0] && t.c[0][1] }; } };
}

test('separable verbs are put together again', async () => {
  const { at } = await read('Ich rufe dich morgen früh an.', 'Wann fängt der Film an?', 'Er steht jeden Tag um sechs Uhr auf und macht sich fertig.');
  assert.equal(at('rufe').h[0], 'anrufen');
  assert.equal(at('an').h[0], 'anrufen');
  assert.equal(at('fängt').h[0], 'anfangen');
  assert.equal(at('steht').h[0], 'aufstehen');
});

test('a preposition in the middle is not a verb prefix', async () => {
  const { at } = await read('Ich warte auf den Bus.', 'Wir gehen mit dem Hund in den Park.');
  assert.equal(at('warte').h[0], 'warten');
  assert.equal(at('gehen').h[0], 'gehen');
  assert.equal(at('mit').h[1], 'r');
});

test('capital letters decide between noun, verb and adjective', async () => {
  const { at } = await read('Das Essen schmeckt gut, aber wir essen zu spät.', 'Der Arme hat einen gebrochenen Arm.');
  assert.equal(at('Essen').h[1], 'nn');
  assert.equal(at('essen').h[1], 'v');
  assert.equal(at('Arm').h[0], 'Arm');
});

test('compounds: the last part gives article and plural', async () => {
  const { D, at } = await read('Wir sind mitten in der Klausurenphase.', 'Beide Klausurenphasen waren hart.');
  const a = at('Klausurenphase'), b = at('Klausurenphasen');
  assert.deepEqual(a.h.slice(0, 2), ['Klausurenphase', 'nf']);
  assert.equal(b.id, a.id); assert.equal(b.code, 'pl');
  const { e } = await Z.madeEntry(D, a.id);
  assert.deepEqual(e.pl, ['Klausurenphasen']);
  assert.deepEqual(e.made.map(p => p.h[0]), ['Klausur', 'Phase']);
});

test('free prefix verbs that no dictionary lists', async () => {
  const { D, at } = await read('Hier schwebt ein Geist rum.', 'Das Ding ist nur rumgeschwebt.', 'Hör auf, hier rumzuschweben!', 'Das kannst du wegklicken.', 'Ich bin raus.');
  for (const w of ['schwebt', 'rum', 'rumgeschwebt', 'rumzuschweben']) assert.equal(at(w).h[0], 'rumschweben', w);
  assert.equal(at('rumgeschwebt').code, 'pp'); assert.equal(at('rumzuschweben').code, 'zu');
  assert.deepEqual(at('wegklicken').h.slice(0, 2), ['wegklicken', 'v']);
  assert.equal(at('bin').h[0], 'sein');
  assert.deepEqual((await Z.madeEntry(D, at('schwebt').id)).e.v, ['schwebt rum', 'schwebte rum', 'rumgeschwebt']);
});

test('names, fillers and numbers are not offered as new words', async () => {
  const { at } = await read('Ähm, Janosch wohnt seit 2019 in Berlin.');
  assert.equal(at('Ähm').f, 'f'); assert.equal(at('Janosch').f, 'n'); assert.equal(at('2019').f, 'd'); assert.equal(at('Berlin').f, 'n');
});

test('case: article and preposition together', () => {
  const c = (text, noun, cls, code = '') => { const w = Z.words(text); return Z.nounCase(text, w, w.findIndex(x => x.t === noun), cls, code); };
  assert.equal(c('Ich fahre mit dem Bus.', 'Bus', 'nm').only, 'D');
  assert.equal(c('Ich sehe den Bus.', 'Bus', 'nm').only, 'A');
  assert.equal(c('Ich gehe in die Schule.', 'Schule', 'nf').only, 'A');
  assert.equal(c('Ich bin in der Schule.', 'Schule', 'nf').only, 'D');
  assert.equal(c('Zum Glück regnet es nicht.', 'Glück', 'nn').only, 'D');
  assert.equal(c('Die Frau lacht.', 'Frau', 'nf').only, '', 'Nominativ or Akkusativ: must not guess');
  assert.equal(c('Ich sehe den Schule.', 'Schule', 'nf'), null, 'article does not fit the gender: silent');
});

test('the pattern that is used in the sentence comes first', () => {
  const pat = [['sich freuen · auf + Akkusativ', ''], ['sich freuen · über + Akkusativ', '']];
  assert.equal(Z.usedPattern(pat, Z.words('Ich freue mich über das Geschenk.')), 1);
  assert.equal(Z.usedPattern(pat, Z.words('Darauf freue ich mich.')), 0);
  assert.equal(Z.usedPattern(pat, Z.words('Ich freue mich.')), -1);
});

test('dictionary search: German, inflected, with article, Turkish', async () => {
  const D = await dict(), first = (q, n = 6) => D.search(q, n).map(x => x.h[0]);
  assert.equal(first('Haus')[0], 'Haus');
  assert.equal(first('das Haus')[0], 'Haus');
  assert.ok(first('ging').includes('gehen'));
  assert.ok(first('schule').includes('Schule'));
  assert.ok(first('hastane', 8).includes('Krankenhaus'));
  assert.ok(first('çalışmak', 8).includes('arbeiten'));
  for (const [tr, de] of [['su', 'Wasser'], ['ev', 'Haus'], ['kar', 'Schnee'], ['iş', 'Arbeit'], ['yaş', 'Alter'], ['para', 'Geld'], ['saat', 'Uhr'], ['guzel', 'schön']])
    assert.ok(first(tr, 6).includes(de), `${tr} → ${de}, got ${first(tr, 6)}`);                  // short Turkish words are not buried under German beginnings
  assert.ok(first('hau').slice(0, 4).includes('Haus'));
  assert.deepEqual(D.search('   '), []);
  assert.deepEqual(D.search('qqqxyz'), []);
});

test('plurals come from the German sources', async () => {
  const D = await dict(), get = async w => D.entry(D.forms(w).find(([id]) => D.head(id)[0] === w)[0]);
  assert.deepEqual((await get('Haus')).pl, ['Häuser']);
  assert.equal((await get('Glück')).pl, undefined);
  assert.deepEqual((await get('Frau')).pl, ['Frauen']);
});

test('a noun after a form of address is a name, a title is not', async () => {
  const D = await dict(), f = async (t, w) => (await Z.analyse(D, [t])).lines[0].find(x => t.slice(x.a, x.b) === w).f;
  assert.equal(await f('Gestern war Frau Weber bei uns.', 'Weber'), 'n');
  assert.equal(await f('Dann hat Dr. Koch angerufen.', 'Koch'), 'n');
  assert.equal(await f('Guten Tag, Herr Präsident, kommen Sie herein.', 'Präsident'), undefined);
  assert.equal(await f('Der Koch hat gestern gut gekocht.', 'Koch'), undefined);
  assert.equal(await f('Ich habe eine Frau, Kinder und ein Haus.', 'Kinder'), undefined);
});

test('nouns declined like adjectives: article, ending and meaning fit together', async () => {
  const D = await dict();
  const top = async (t, w) => { const [[id]] = (await Z.analyse(D, [t])).lines[0].find(x => t.slice(x.a, x.b) === w).c, h = D.head(id); return Z.withArticle(h[0], h[1]); };
  for (const [t, w, want] of [
    ['Er ist Beamter.', 'Beamter', 'der Beamte'],
    ['Der Angestellte kommt.', 'Angestellte', 'der Angestellte'],
    ['Der Angestellten wurde gekündigt.', 'Angestellten', 'die Angestellte'],
    ['Die Kranken schlafen.', 'Kranken', 'der Kranke'],
    ['Ein Deutscher gewann.', 'Deutscher', 'der Deutsche'],
    ['Das ist etwas Neues.', 'Neues', 'das Neue'],
    ['Er ist im besten Alter.', 'Alter', 'das Alter'],
    ['In meinem Alter ist das normal.', 'Alter', 'das Alter'],
    ['Der Alte schläft.', 'Alte', 'der Alte'],
    ['Die Jungen spielen.', 'Jungen', 'der Junge'],
  ]) assert.equal(await top(t, w), want, t);

  const get = async (w, cls) => D.entry(D.forms(w).find(([id]) => D.head(id)[1] === cls)[0]);
  const e = await get('Beamter', 'nm');
  assert.deepEqual([e.w, e.st, e.pl, e.gen], ['Beamte', 'Beamter', ['Beamten'], 'Beamten']);
  assert.ok(!(await get('Alte', 'nm')).tr.includes('yaş'));
  assert.equal((await get('Alter', 'nn')).tr[0], 'yaş');
  assert.ok(D.head(D.forms('Alter').find(([id]) => D.head(id)[1] === 'nn')[0])[2] < 1500, '"das Alter" is a common word');
});
test('words that are also names of JavaScript object members', async () => {
  const D = await dict(), lines = ['Der constructor Name ist lang.', 'Die toString Methode und das valueOf Ergebnis, hasOwnProperty Haus.', '__proto__ Tisch'];
  assert.equal(Z.analyse(D, lines).lines.length, 3);
  for (const w of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) { D.forms(w); D.search(w, 5); }
});

// one sentence each: [text, word as written, dictionary word, class]
const picks = async rows => {
  const D = await dict(), wrong = [];
  for (const [text, word, want, cls] of rows) {
    const r = await Z.analyse(D, [text], true), k = r.lines[0].find(k => text.slice(k.a, k.b) === word && k.c && k.c[0]), h = k && r.heads[k.c[0][0]];
    if (!h || h[0] !== want || !h[1].startsWith(cls)) wrong.push(`${text} ${word} → ${h ? h[0] + '/' + h[1] : 'nothing'}, not ${want}/${cls}`);
  }
  assert.deepEqual(wrong, []);
};

test('adjectives used as nouns, in names and before nouns', () => picks([
  ['Das Tolle daran ist der Preis.', 'Tolle', 'toll', 'a'], ['Das Gute ist, dass es hilft.', 'Gute', 'Gute', 'nn'], ['Wir sitzen im Freien.', 'Freien', 'Freie', 'nn'],
  ['Ich fahre mit der Deutschen Bahn.', 'Deutschen', 'deutsch', 'a'], ['Wir sind am Roten Platz.', 'Roten', 'rot', 'a'], ['Er wohnt im Weißen Haus.', 'Weißen', 'weiß', 'a'],
  ['Liebe Kollegen, guten Morgen.', 'Liebe', 'lieb', 'a'], ['Ich bin mir im Klaren.', 'Klaren', 'klar', 'a'],
]));

test('nouns that look like a form of something else', () => picks([
  ['Ich möchte ein Eis.', 'Eis', 'Eis', 'nn'], ['Ich kenne seinen Namen.', 'Namen', 'Name', 'nm'], ['Namen sind wichtig.', 'Namen', 'Name', 'nm'], ['Er kommt aus dem Norden.', 'Norden', 'Norden', 'nm'],
  ['Nimm die Tablette.', 'Tablette', 'Tablette', 'nf'], ['Ich gebe eine Runde Bier aus.', 'Runde', 'Runde', 'nf'], ['Liebe ist schön.', 'Liebe', 'Liebe', 'nf'], ['Ein Kind, das Liebe braucht.', 'Liebe', 'Liebe', 'nf'],
  ['Unterricht beginnt um acht.', 'Unterricht', 'Unterricht', 'nm'], ['Ende August fahre ich weg.', 'Ende', 'Ende', 'nn'], ['Ende der Woche fahre ich weg.', 'fahre', 'wegfahren', 'v'], ['Moment mal!', 'Moment', 'Moment', 'i'],
]));

test('verbs at the start of a sentence stay verbs', () => picks([
  ['Ruf mich an.', 'Ruf', 'anrufen', 'v'], ['Leben Sie in Berlin?', 'Leben', 'leben', 'v'], ['Warte und schau!', 'Warte', 'warten', 'v'], ['Schick mir das Bild.', 'Schick', 'schicken', 'v'],
]));

test('an adjective that looks like a verb form', () => picks([
  ['Schade, dass du gehst.', 'Schade', 'schade', 'a'], ['Das ist schade.', 'schade', 'schade', 'a'], ['Das Haus ist weiß.', 'weiß', 'weiß', 'a'], ['Heute ist es heiß.', 'heiß', 'heiß', 'a'], ['Die Musik ist zu laut.', 'laut', 'laut', 'a'],
  ['Laut Polizei war es ein Unfall.', 'Laut', 'laut', 'r'], ['Der Mann weiß das.', 'weiß', 'wissen', 'v'], ['Er ist krank, weiß ich.', 'weiß', 'wissen', 'v'], ['Dann schick mir das Bild.', 'schick', 'schicken', 'v'], ['Ihr Kleid war sehr schick.', 'schick', 'schick', 'a'],
  ['Das ist spannend.', 'spannend', 'spannend', 'a'], ['Er ist sehr bekannt.', 'bekannt', 'bekannt', 'a'],
]));

test('participles: the state after "sein", the action after "haben" and "werden"', () => picks([
  ['Ich bin beschäftigt.', 'beschäftigt', 'beschäftigt', 'a'], ['Der Laden ist geschlossen.', 'geschlossen', 'geschlossen', 'a'], ['Er hat die Tür geschlossen.', 'geschlossen', 'schließen', 'v'], ['Das ist verboten.', 'verboten', 'verboten', 'a'],
  ['Das wurde verboten.', 'verboten', 'verbieten', 'v'], ['Er ist verletzt worden.', 'verletzt', 'verletzen', 'v'], ['Er hat sein Bein verletzt.', 'verletzt', 'verletzen', 'v'], ['Er ist gestorben.', 'gestorben', 'sterben', 'v'],
  ['Ich bin es gewohnt.', 'gewohnt', 'gewohnt', 'a'], ['Ich habe dort gewohnt.', 'gewohnt', 'wohnen', 'v'],
]));

test('one spelling, two verbs', () => picks([
  ['Das gehört mir.', 'gehört', 'gehören', 'v'], ['Er hat ein Haus, das ihm gehört.', 'gehört', 'gehören', 'v'], ['Ich hab das noch nie gehört.', 'gehört', 'hören', 'v'], ['Das hat mir gefallen.', 'gefallen', 'gefallen', 'v'],
  ['Die Preise sind gefallen.', 'gefallen', 'fallen', 'v'], ['Wir sind in Not geraten.', 'geraten', 'geraten', 'v'], ['Er hat mir dazu geraten.', 'geraten', 'raten', 'v'],
]));

test('old, Swiss and spoken spellings lead to the word as it is written today', () => picks([
  ['Wie heisst du?', 'heisst', 'heißen', 'v'], ['Ich weiss es nicht.', 'weiss', 'wissen', 'v'], ['Die Strasse ist lang.', 'Strasse', 'Straße', 'nf'], ['Meine Füsse sind kalt.', 'Füsse', 'Fuß', 'nm'], ['Das wußte ich nicht.', 'wußte', 'wissen', 'v'],
  ['Ich mußte gehen.', 'mußte', 'müssen', 'v'], ['Laß das!', 'Laß', 'lassen', 'v'], ['Das läßt ihn nicht los.', 'läßt', 'loslassen', 'v'], ['Er schliesst die Tür ab.', 'schliesst', 'abschließen', 'v'], ['Er schloss die Tür.', 'schloss', 'schließen', 'v'],
  ['Das wär schön.', 'wär', 'sein', 'v'], ['Ich nehm das.', 'nehm', 'nehmen', 'v'],
]));
