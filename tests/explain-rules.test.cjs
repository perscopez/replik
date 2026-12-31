const test = require('node:test'), assert = require('node:assert/strict');
const { Z, dict } = require('./helpers.cjs');

const rule = (name, re, yes, no) => test('explain: ' + name, async () => {
  const d = await dict();
  for (const s of [...yes, ...no]) {
    const notes = await Z.explain(d, s);
    assert.equal(notes.some(n => re.test(n)), yes.includes(s), s + ': ' + notes.join(' | '));
    assert.ok(notes.length <= 4 && notes.every(n => /^[^:]{2,24}: .+/.test(n)));
  }
});

rule('verb-final clauses', /Yan cümle:.*sonda/, ['Er sagt, dass sie morgen kommt.', 'Weil es regnet, bleibe ich hier.'],
  ['Er kommt, weil er hat Zeit.', 'Während des Urlaubs lese ich viel.', 'Das ist mein Buch.']);
rule('polite questions, not all subjunctives', /[Kk]ibar bir rica/, ['Könnten Sie mir helfen?', 'Würdest du bitte kommen?'],
  ['Er könnte morgen kommen.', 'Können Sie mir helfen?', 'Wenn ich Zeit hätte, käme ich.']);
rule('passive vs change of state', /Edilgen çatı:/, ['Die Tür wird geöffnet.', 'Die Arbeit ist erledigt.', 'Die Straße wurde gesperrt.'],
  ['Er ist eingeschlafen.', 'Er wird Lehrer.', 'Sie wird morgen gehen.', 'Die Tür ist offen.']);

test('explain: prioritize expression, verb position, case and tense, without inventing a direction', async () => {
  const d = await dict();
  const notes = await Z.explain(d, 'Sie erinnert sich an den langen Herbstmorgen, weil sie sich damals sehr gefreut hat.');
  assert.deepEqual(notes.map(n => n.split(':')[0]), ['Dönüşlü fiil', 'Edatlı kalıp', 'Yan cümle', 'Geçmiş zaman']);
  assert.equal((await Z.explain(d, 'Ich warte auf dich.')).length, 1);
  assert.doesNotMatch((await Z.explain(d, 'Ich freue mich auf den Urlaub.')).join(' '), /nereye|hareket/);
});

rule('two-way prepositions: accusative', /Hâl:.*→ Akkusativ/, ['Ich gehe in den Park.', 'Er legt es auf den Tisch.', 'Wir gehen ins Kino.'],
  ['Ich laufe im Park.', 'Das Buch liegt auf dem Tisch.', 'Er fährt in Berlin.']);
rule('two-way prepositions: dative', /Hâl:.*→ Dativ/, ['Ich laufe im Park.', 'Das Buch liegt auf dem Tisch.', 'Er wohnt in der Stadt.'],
  ['Ich gehe in den Park.', 'Wir gehen ins Kino.', 'Er steckt es in die Tasche.']);
rule('governed dative, not prepositional objects', /Dativ alan fiil:.+Dativ/, ['Ich helfe dir.', 'Die Tasche gehört dem Kind.', 'Wir helfen dem Studenten.', 'Er dankt ihm.'],
  ['Ich sehe dich.', 'Sie spricht mit ihm.', 'Wir helfen bei der Arbeit.', 'Er antwortet für mich.']);
rule('zu as an infinitive marker', /zu \+ mastar:/, ['Ich versuche zu schlafen.', 'Sie versucht, früher aufzustehen.', 'Er hat vor, anzurufen.'],
  ['Ich gehe zu Fuß.', 'Wir gehen zu meiner Mutter.', 'Er macht die Tür zu.', 'Das ist zu teuer.']);
rule('relative pronoun with antecedent and final verb', /Relativsatz/, ['Das ist der Mann, den ich gestern gesehen habe.', 'Die Frau, die hier wohnt, hat ein Kind.', 'Die Kinder, die dort spielen, lachen.'],
  ['Das ist der Mann.', 'Sie sagt, das ist mein Buch.', 'Er mag den Film, die Musik ist schön.']);
rule('weak singular, not every -en ending or a plural', /n-Deklination/, ['Ich sehe den Jungen.', 'Sie hilft dem Studenten.', 'Ich kenne einen Kollegen.'],
  ['Die Jungen spielen.', 'Wir helfen den Studenten.', 'Ich sehe den Wagen.', 'Sie folgt dem Lehrer.']);
rule('comparative with als', /Komparativ/, ['Sie ist größer als ich.', 'Er läuft schneller als du.', 'Es geht mir besser als gestern.'],
  ['Als ich jung war, war das anders.', 'Er arbeitet als Lehrer.', 'Ein schneller Zug kommt.']);
rule('superlative with am', /Superlativ/, ['Er läuft am schnellsten.', 'Das ist am besten.'],
  ['Sie wartet am Bahnhof.', 'Es regnet am besten Tag des Jahres.', 'Das Haus ist schön.']);

test('explain: keep the negation and never present the borrowed verb gloss as the whole phrase', async () => {
  const d = await dict();
  for (const s of ['Ich habe überhaupt keine Ahnung.', 'Wir haben keine Zeit.', 'Das macht keinen Sinn.']) {
    const note = (await Z.explain(d, s)).find(n => n.startsWith('Kalıp:'));
    assert.match(note, /kein(e|en) .+olumsuz/);
  }
  assert.doesNotMatch((await Z.explain(d, 'Er hat Glück.')).join(' '), /sahip olmak|olumsuz/);
  assert.doesNotMatch((await Z.explain(d, 'Sie hat keine Angst.')).join(' '), /endişelenme/);
  assert.match((await Z.explain(d, 'Keine Angst!')).join(' '), /endişelenme/);
});
