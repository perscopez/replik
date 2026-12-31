/* Zeile: link meaning, exact participants and independence from subtitle layout. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Z, dict } = require('./helpers.cjs');

const examples = {
  verb: [
    ['Ich wache auf und ziehe mich an.', 'sich anziehen', '4 5 6'],
    ['Ich rufe dich morgen an.', 'anrufen', '1 4'],
    ['Er sieht aus wie ein Hund.', 'aussehen', '1 2'],
    ['Hör auf damit!', 'aufhören', '0 1'],
    ['Hör auf zu weinen!', 'aufhören', '0 1'],
    ['Sie fängt an zu arbeiten.', 'anfangen', '1 2'],
    ['Kommst du mit ins Kino?', 'mitkommen', '0 2'],
    ['Pass auf dich auf!', 'aufpassen', '0 3'],
    ['Er ruft, wenn er Zeit hat, seine Mutter an.', 'anrufen', '1 8'],
    ['Das hängt ab von dir.', 'abhängen', '1 2'],
    ['Geh weg von mir!', 'weggehen', '0 1'],
    ['Er kam an diesem Tag spät an.', 'ankommen', '1 6'],
    ['Ich rufe dich an morgen komme ich vorbei', 'anrufen', '1 3'],
    ['Ich rufe dich an morgen komme ich vorbei', 'vorbeikommen', '5 7'],
    ['Stell dir das mal vor, er ist weg.', 'sich vorstellen', '0 1 4'],
    ['Sie zieht sich warm an und geht los.', 'sich anziehen', '1 2 4'],
    ['Sie zieht sich warm an und geht los.', 'losgehen', '6 7'],
    ['Ich kenne mich hier nicht aus.', 'sich auskennen', '1 2 5'],
    ['Er gibt nie zu, dass er lügt.', 'zugeben', '1 3'],
    ['Nimm bitte an der Sitzung teil.', 'teilnehmen', '0 5'],
    ['Er macht die Tür auf und das Licht aus.', 'aufmachen', '1 4'],
    ['Er macht die Tür auf und das Licht aus.', 'ausmachen', '1 8'],
    ['Der Mann, der dort steht, ruft mich an.', 'anrufen', '5 7'],
    ['Er geht von einem Fehler aus.', 'ausgehen', '1 5'],
    ["Spuck's aus!", 'ausspucken', '0 1'],
    ['Komm doch mal vor zu mir!', 'vorkommen', '0 3'],
    ['Ich frage mich, ob das klappt.', 'sich fragen', '1 2'],
    ['Wir müssen hier raus.', 'rausmüssen', '1 3'],
    ['Er stand zusammen mit ihr da.', 'dastehen', '1 5'],
    ['Er hat es sich anders überlegt.', 'sich überlegen', '3 5'],
    ['Tut es noch weh?', 'wehtun', '0 3'],
    ['Mach endlich die Tür zu!', 'zumachen', '0 4']
  ],
  phrase: [
    ['Ich mache mir Sorgen um dich.', 'sich Sorgen machen', '1 2 3'],
    ['Das spielt dabei keine große Rolle.', 'keine Rolle spielen', '1 3 5'],
    ['Er geht mir wirklich auf die Nerven.', 'auf die Nerven gehen', '1 4 5 6'],
    ['Ich habe überhaupt keine Ahnung davon.', 'Ahnung haben', '1 4'],
    ['Sie hat mir gestern Bescheid gesagt.', 'Bescheid sagen', '4 5'],
    ['Das kommt für mich nicht in Frage.', 'in Frage kommen', '1 5 6'],
    ['Er stellt uns das Auto zur Verfügung.', 'zur Verfügung stellen', '1 5 6'],
    ['Lass mich bitte in Ruhe!', 'in Ruhe lassen', '0 3 4'],
    ['Das lohnt sich auf jeden Fall.', 'auf jeden Fall', '3 4 5'],
    ['Ich habe die Nase voll davon.', 'die Nase voll haben', '1 2 3 4'],
    ['Er hat mich im Stich gelassen.', 'im Stich lassen', '3 4 5'],
    ['Ich gebe mir Mühe.', 'sich Mühe geben', '1 2 3'],
    ['Er sagt das ab und zu.', 'ab und zu', '3 4 5'],
    ['Kannst du mir einen Gefallen tun?', 'einen Gefallen tun', '3 4 5'],
    ['Da haben wir Glück gehabt.', 'Glück haben', '3 4'],
    ['Ich habe keine Lust mehr.', 'Lust haben', '1 3'],
    ['Das ist so gut wie sicher.', 'so gut wie', '2 3 4']
  ],
  pattern: [
    ['Worum geht’s?', 'es um jemanden/etwas gehen', '0 1', 'um + Akkusativ'],
    ['Ich freue mich sehr auf den Urlaub.', 'sich auf jemanden/etwas freuen', '1 2 4', 'auf + Akkusativ'],
    ['Wir warten schon lange auf den Bus.', 'auf jemanden/etwas warten', '1 4', 'auf + Akkusativ'],
    ['Ich habe Angst vor Hunden.', 'Angst vor etwas haben', '1 2 3', 'vor + Dativ'],
    ['Damit kann ich nichts anfangen.', 'etwas mit jemandem/etwas anfangen können', '0 3 4', 'mit + Dativ'],
    ['Es kommt darauf an, was du willst.', 'auf jemanden/etwas ankommen', '1 2 3', 'auf + Akkusativ'],
    ['Es geht um deine Zukunft.', 'es um jemanden/etwas gehen', '0 1 2', 'um + Akkusativ'],
    ['Worauf wartest du?', 'auf jemanden/etwas warten', '0 1', 'auf + Akkusativ'],
    ['Er nimmt am Wettbewerb teil.', 'an jemandem/etwas teilnehmen', '1 2 4', 'an + Dativ'],
    ['Das hängt von dir ab.', 'von jemandem/etwas abhängen', '1 2 4', 'von + Dativ'],
    ['Er denkt oft an sie.', 'an jemanden/etwas denken', '1 3', 'an + Akkusativ'],
    ['Sie ist stolz auf ihren Sohn.', 'auf jemanden stolz sein', '1 2 3', 'auf + Akkusativ'],
    ['Sie hat sich bei ihr gemeldet.', 'sich bei jemandem/etwas melden', '2 3 5', 'bei + Dativ'],
    ['Mit dem neuen Auto ist er sehr zufrieden.', 'mit etwas zufrieden sein', '0 4 7', 'mit + Dativ'],
    ['Zu mir ist er immer nett.', 'nett zu jemandem/etwas', '0 5', 'zu + Dativ'],
    ['Zu einer guten Rede gehört Mut.', 'zu jemandem/etwas gehören', '0 4', 'zu + Dativ']
  ],
  pair: [
    ['Er war zu müde, um aufzustehen.', 'um … zu', '4 5'],
    ['Entweder du kommst jetzt oder ich gehe allein.', 'entweder … oder', '0 4'],
    ['Er ist sowohl klug als auch nett.', 'sowohl … als auch', '2 4 5'],
    ['Sie hat weder Zeit noch Geld.', 'weder … noch', '2 4'],
    ['Das ist nicht nur teuer, sondern auch schlecht.', 'nicht nur … sondern auch', '2 3 5 6'],
    ['Je mehr du übst, desto besser wirst du.', 'je … desto', '0 4'],
    ['Was für ein Auto hast du?', 'was … für', '0 1'],
    ['Er kommt, um zu helfen.', 'um … zu', '2 3'],
    ['Sie geht ohne zu bezahlen.', 'ohne … zu', '2 3'],
    ['Er ist so groß wie ich.', 'so … wie', '2 4'],
    ['Von heute an gilt das.', 'von … an', '0 2'],
    ['Wenn du kommst, dann bleibe ich.', 'wenn … dann', '0 3'],
    ['Sie lernt, um die Prüfung zu bestehen.', 'um … zu', '2 5'],
    ['Er tut so, als ob er schläft.', 'so …, als ob …', '2 3 4'],
    ['So ein Auto wie deins will ich auch.', 'so ein … wie', '0 1 3'],
    ['Er spielt so gut wie ich.', 'so … wie', '2 4']
  ],
  tense: [
    ['Er hat mich angerufen, um zu fragen.', 'anrufen', '1 3', 'Perfekt'],
    ['Ich habe ihn gestern Abend angerufen.', 'anrufen', '1 5', 'Perfekt'],
    ['Das Auto wurde gestern repariert.', 'reparieren', '2 4', 'Passiv'],
    ['Wir haben uns lange nicht gesehen.', 'sehen', '1 5', 'Perfekt'],
    ['Ich hatte gestern angerufen.', 'anrufen', '1 3', 'Plusquamperfekt'],
    ['Ich hätte angerufen.', 'anrufen', '1 2', 'Konjunktiv II'],
    ['Ich werde morgen anrufen.', 'anrufen', '1 3', 'Futur'],
    ['Ich würde gern bleiben.', 'bleiben', '1 3', 'Konjunktiv II'],
    ['Der Motor ist repariert worden.', 'reparieren', '2 3 4', 'Passiv'],
    ['Die Tür muss repariert werden.', 'reparieren', '3 4', 'Passiv'],
    ['Ich bin gestern angekommen.', 'ankommen', '1 3', 'Perfekt'],
    ['Ich bin sicher, dass er gestern angerufen hat.', 'anrufen', '6 7', 'Perfekt'],
    ['Ich habe es vergessen.', 'vergessen', '1 3', 'Perfekt'],
    ['Sie hat aufgehört zu rauchen.', 'aufhören', '1 2', 'Perfekt'],
    ['Er hat versucht, das Auto zu reparieren.', 'versuchen', '1 2', 'Perfekt']
  ]
};

function* layouts(s) {
  for (const text of [s, s.toLowerCase().replace(/[.,!?]/g, '')]) {
    yield [text];
    const words = text.split(' '), i = Math.floor(words.length / 2);
    yield [words.slice(0, i).join(' '), words.slice(i).join(' ')];
  }
}
for (const [k, rows] of Object.entries(examples)) test('bund: ' + k, async () => {
  const D = await dict();
  for (const [s, title, indices, note] of rows) for (const lines of layouts(s)) {
    const r = Z.analyse(D, lines), all = r.lines.flat(), why = lines.join(' / ') + ': ' + title;
    const p = indices.split(' ').map(i => all[i]);
    let first;
    for (const token of p) {
      const link = token.l?.find(l => l.k === k && l.t === title);
      assert.ok(link, why);
      assert.equal(link.n, note, why);
      assert.equal(link.p.length, p.length, why);
      link.p.forEach(([u, i], j) => assert.equal(r.lines[u][i], p[j], why));
      if (link.id != null) assert.ok(r.heads[link.id], why);
      if (first) {
        assert.deepEqual(link, first, why);
        assert.notEqual(link, first);
        assert.notEqual(link.p, first.p);
        assert.notEqual(link.p[0], first.p[0]);
      } else first = link;
    }
  }
});

test('bund: location, time, possessive, adjective, modal and ordinary object are not links', async () => {
  const D = await dict();
  for (const s of [
    'Das Buch liegt auf dem Tisch.', 'Sie kommt aus Berlin.', 'Er kommt um acht zu mir.',
    'Das ist zu teuer.', 'Ich warte auf dem Bahnhof.', 'Sie arbeitet an der Schule.',
    'Ich kaufe ein Buch.', 'Sie spielt mit dem Bus.', 'Er steht vor dem Haus.',
    'Ich kann schwimmen.', 'Er fährt morgen mit dem Zug.', 'Die Tür ist geschlossen.',
    'Sie ist müde.', 'Er geht ab morgen zur Schule.', 'Nach dem Studium sucht sie Arbeit.'
  ]) for (const lines of layouts(s)) assert.deepEqual(Z.analyse(D, lines).lines.flat().flatMap(t => t.l || []), [], lines.join(' / '));
  for (const lines of layouts('Er hat ein Recht auf Ruhe.')) {
    const links = Z.analyse(D, lines).lines.flat().flatMap(t => t.l || []);
    assert.ok(!links.some(l => l.t === 'Recht haben'));
  }
  for (const [s, wrong] of [
    ['Keine Angst, es ist leicht, das zu machen.', 'Angst machen'], ['Er spielt so gut wie ich.', 'so gut wie'],
    ['Zu einer guten Rede gehört Mut.', 'gut zu jemandem/etwas'], ['Nach der Pause wollte er mehr Einsatz sehen.', 'nach jemandem/etwas sehen'],
    ['Man fragt sich nach dem Spiel, warum.', 'nach jemandem/etwas fragen'], ['Ich will ihr noch etwas sagen.', 'will sagen']
  ]) assert.ok(!Z.analyse(D, [s]).lines.flat().some(t => t.l?.some(l => l.t === wrong)), s);
});

test('bund: priority, distinct entries, independent lines, fallback and legacy pointers', async () => {
  const D = await dict();
  const r = Z.analyse(D, ['Es kommt darauf', 'an, was du willst.']);
  const verb = r.lines[0][1], end = r.lines[1][0];
  assert.deepEqual(verb.l.map(l => l.k), ['phrase', 'verb', 'pattern']);
  assert.deepEqual(verb.k, [1, 0]);
  assert.deepEqual(end.k, [0, 1]);
  assert.equal(verb.h, end.h);
  assert.equal(r.heads[verb.h][0], 'es kommt darauf an');
  assert.equal(verb.c[0][0], end.c[0][0]);
  assert.equal(r.heads[verb.c[0][0]][0], 'ankommen');
  assert.ok(!Z.analyse(D, ['Ich rufe dich', 'an.'], true).lines.flat().some(t => t.k));
  const missing = Z.analyse({ ...D, bund:null }, ['Er ruft mich an.', 'Auf jeden Fall!']);
  assert.equal(missing.heads[missing.lines[0][1].c[0][0]][0], 'anrufen');
  assert.equal(missing.heads[missing.lines[1][0].h][0], 'auf jeden Fall');
});

test('bund: attached phrases, competing predicates and ambiguous participles', async () => {
  const d = await dict();
  const links = text => Z.analyse(d, [text]).lines[0].flatMap((w, i) => (w.l || []).filter(l => l.p[0][1] === i));
  for (const [s, wrong] of [
    ['Die beiden sehen sich ähnlich.', 'sich sehen'], ['Sie lassen sich gern bedienen.', 'sich lassen'],
    ['Lass uns raus auf die Straße gehen.', 'rauslassen'], ['Sie setzen sich zur Wehr.', 'sich setzen'],
    ['Die Tiere zeichnen sich durch äußerst lange Beine aus.', 'sich äußern'],
    ['Das gilt als Beweis für seine Schuld.', 'für jemanden/etwas gelten'],
    ['Hier lebt eine Vielzahl von Tieren.', 'von jemandem/etwas leben'],
    ['Er will bei der Sitzung unbemerkt bleiben.', 'bei jemandem/etwas bleiben'],
    ['Sie bleibt bei der Prüfung ruhig.', 'bei jemandem/etwas bleiben'],
    ['Er arbeitet an der Baustelle.', 'an jemandem/etwas arbeiten'],
    ['Er wagt es nicht ohne Mantel aus dem Haus zu gehen.', 'ohne … zu'],
    ['Mach es nicht so schwer, zeig mir, dass es geht.', 'so … dass'],
    ['Der Text wird verlesen.', 'verlesen'], ['Die Schafe sind geschoren.', 'scheren'],
    ['Mir wäre daran gelegen, dass du bleibst.', 'liegen']
  ]) assert.ok(!links(s).some(l => l.t === wrong), s);
  assert.ok(links('Er bleibt bei seiner Meinung.').some(l => l.t === 'bei jemandem/etwas bleiben'));
  assert.ok(links('Er hört auf so viel zu essen.').some(l => l.t === 'aufhören'));
  assert.ok(links('Er hört auf seine Mutter.').some(l => l.k === 'pattern'));
  assert.ok(links('Hier werden Bäume gefällt.').some(l => l.n === 'Passiv' && l.t === 'fällen'));
  assert.ok(links('Die Pflanzen können von Pilzen befallen werden.').some(l => l.n === 'Passiv'));
  for (const [s, indices] of [
    ['Sie ist sowohl als Lehrerin wie auch als Autorin bekannt.', [2, 5, 6]],
    ['Er kann nicht nur lesen, sondern kann auch schreiben.', [2, 3, 5, 7]]
  ]) assert.deepEqual(links(s).find(l => l.k === 'pair').p.map(p => p[1]), indices);
});

test('bund: spoken du and hesitation preserve subtitle coordinates, not across real boundaries', async () => {
  const d = await dict();
  for (const [lines, title] of [
    [['haste den film', 'schon gesehen'], 'sehen'], [['biste schon gegangen'], 'gehen'],
    [["machste …", "mal 'nen Laden auf"], 'aufmachen'], [['ich schau ... kurz vorbei'], 'vorbeischauen'],
    [["geht's los"], 'losgehen'], [["gibt's 'nen Bus", 'der jetzt losfährt?'], null]
  ]) {
    const r = Z.analyse(d, lines), first = r.lines[0][0];
    assert.equal(lines[0].slice(first.a, first.b), lines[0].split(' ')[0]);
    if (title) assert.ok(r.lines.flat().some(t => t.l?.some(l => l.t === title)), lines.join(' / '));
    else assert.ok(r.lines[0].every(t => t.c.length));
  }
  for (const [lines, apart] of [[['ich schau …', 'kurz vorbei'], true], [['ich schau! kurz vorbei']], [['ich schau. kurz vorbei']]])
    assert.ok(!Z.analyse(d, lines, apart).lines.flat().some(t => t.k));
  const r = Z.analyse(d, ['Ich haste zum Bahnhof. Ich musste gehen.']);
  assert.equal(r.heads[r.lines[0][1].c[0][0]][0], 'hasten');
  assert.equal(r.lines[0][5].c[0][1], 'pt');
});
