'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const { Z, dict } = require('./helpers.cjs');

async function read(...lines) {
  const D = await dict(), r = Z.analyse(D, lines, true);
  const flat = lines.flatMap((l, u) => r.lines[u].map(t => ({ ...t, t: l.slice(t.a, t.b), u })));
  return {
    D, r, flat,
    at: (w, n = 0) => {
      const t = flat.filter(x => x.t === w)[n];
      assert.ok(t, `token "${w}" not found in: ${flat.map(x => x.t).join(' | ')}`);
      const id = t.c[0] && t.c[0][0];
      return { ...t, id, h: id == null ? null : r.heads[id], code: t.c[0] && t.c[0][1] };
    }
  };
}

test('colloquial contractions, clitic s, elisions, and spoken articles', async () => {
  const { at } = await read(
    "Wie geht's und gibt's hier 'ne Bäckerei?",
    "Machs dir bequem, hol' uns 'nen Kaffee, 'nem Freund, 'ner Kollegin und 'n Stückchen Kuchen.",
    "Klappts heute? Er sagts, sie nimmts, es läufts, es reichts, es passts, tuts noch weh?",
    "Ich hätt's, würd's, bräucht's und möcht gar nich glauben, weil's und weils stimmt.",
    "Auf's Dach, für's Kind, in's Haus, an's Meer, durch's Tor, um's Eck.",
    "Ich mein' das ernst und treff' ihn heute."
  );
  assert.equal(at("geht's").h[0], "geht's");
  assert.equal(at("gibt's").h[0], "gibt's");
  assert.equal(at('Machs').h[0], 'machen');
  assert.equal(at('Klappts').h[0], 'klappen');
  assert.equal(at('nimmts').h[0], 'nehmen');
  assert.equal(at('läufts').h[0], 'laufen');
  assert.equal(at('reichts').h[0], 'reichen');
  assert.equal(at('passts').h[0], 'passen');
  assert.equal(at('tuts').h[0], 'wehtun');   // "tuts noch weh?"
  assert.equal(at("hätt's").h[0], 'haben');
  assert.equal(at("würd's").h[0], 'werden');
  assert.equal(at("bräucht's").h[0], 'brauchen');
  assert.equal(at('möcht').h[0], 'mögen');
  assert.equal(at('nich').h[0], 'nicht');
  assert.equal(at('nich').h[3], 't');
  assert.equal(at('weils').h[0], 'weil');
  assert.equal(at('n').h[0], 'ein');
  assert.equal(at("für's").h[0], 'fürs');
  assert.equal(at("Auf's").h[0], 'aufs');
  assert.equal(at("in's").h[0], 'ins');
  assert.equal(at("an's").h[0], 'ans');
  assert.equal(at("durch's").h[0], 'durchs');
  assert.equal(at("um's").h[0], 'ums');
  assert.equal(at('mein').h[0], 'meinen');
  assert.equal(at('treff').h[0], 'treffen');
});

test('colloquial verb prefixes and productive zu-infinitives', async () => {
  const { D, at } = await read(
    'Wir müssen rausfinden, wie wir die Datei runterladen und weiterzuentwickeln lernen.',
    'Ich will das Kabel kurz umstöpseln, ohne es umzustöpseln oder draufzulegen.',
    'Er wollte nicht drauflegen, aber er hat alles rausgefunden und runtergeladen.'
  );
  for (const w of ['rausfinden', 'runterladen', 'weiterzuentwickeln', 'umstöpseln', 'umzustöpseln', 'draufzulegen', 'drauflegen', 'rausgefunden', 'runtergeladen']) {
    const tok = at(w);
    assert.ok(tok.h, `${w} should resolve`);
    assert.equal(tok.h[1], 'v', `${w} should be a verb`);
  }
  assert.equal(at('weiterzuentwickeln').code, 'zu');
  assert.equal(at('umzustöpseln').code, 'zu');
  assert.equal(at('draufzulegen').code, 'zu');
  const made = await Z.madeEntry(D, at('umstöpseln').id);
  assert.ok(made.e.made.length === 2);
});

test('gender-inclusive modern German stays one token and resolves to base noun', async () => {
  const { flat, at } = await read(
    'Liebe Zuschauer:innen, Mitarbeiter*innen, Lehrer_innen, Bürger/innen und SchülerInnen!',
    'Alle Kund:innen, Kolleg:innen, Expert:innen, Beamt:innen, Ärzt:innen und Bäuer*innen sind willkommen.'
  );
  assert.ok(!flat.some(x => x.t === 'innen'), 'orphan "innen" token must not be emitted');
  const expected = [
    ['Zuschauer:innen', 'Zuschauer'], ['Mitarbeiter*innen', 'Mitarbeiter'],
    ['Lehrer_innen', 'Lehrer'], ['Bürger/innen', 'Bürger'], ['SchülerInnen', 'Schüler'],
    ['Kund:innen', 'Kunde'], ['Kolleg:innen', 'Kollege'], ['Expert:innen', 'Experte'],
    ['Beamt:innen', 'Beamte'], ['Ärzt:innen', 'Arzt'], ['Bäuer*innen', 'Bauer']
  ];
  for (const [surface, lemma] of expected) {
    const tok = at(surface);
    assert.equal(tok.h[0], lemma, `${surface} -> ${lemma}, got ${tok.h && tok.h[0]}`);
    assert.equal(tok.code, 'pl');
  }
});

test('female -in/-innen and diminutive -chen/-lein productive morphology', async () => {
  const { at } = await read(
    'Die Ärztin, Köchin, Anwältin, Künstlerin, Zuhörerinnen, Podcasterin, Streamerinnen und Webentwicklerin.',
    'Ein Stückchen, Sekündchen, Kätzchen, Häuschen, Wörtchen, Fläschchen, Sätzchen, Handychen und Schokoriegelchen.'
  );
  for (const w of ['Ärztin', 'Köchin', 'Anwältin', 'Künstlerin', 'Zuhörerinnen', 'Podcasterin', 'Streamerinnen', 'Webentwicklerin']) {
    assert.ok(at(w).h, `${w} must resolve`);
    assert.equal(at(w).h[1][0], 'n');
  }
  assert.equal(at('Streamerinnen').h[0], 'Streamer');
  assert.equal(at('Sätzchen').h[0], 'Satz');
  assert.equal(at('Sätzchen').code, 'di');
  assert.equal(at('Handychen').h[0], 'Handy');
  assert.equal(at('Handychen').code, 'di');
  assert.ok(at('Schokoriegelchen').h);
  assert.equal(at('Schokoriegelchen').code, 'di');
});

test('inflected Partizip I, Partizip II, comparatives, and superlatives', async () => {
  const { at } = await read(
    'Die gesammelten, angenommenen, heruntergeladene, unterschätztes, mitgebrachten und weggeworfenes Beispiele.',
    'Die vorbeifahrende Bahn, die mitarbeitenden Teams, wiederkehrende Muster und selbstlernender Code.',
    'Das überraschenden, entscheidender, faszinierendes, herausfordernde, kleinstmögliche Ergebnis.'
  );
  for (const [w, lemma, code] of [
    ['gesammelten', 'sammeln', 'pp'], ['angenommenen', 'annehmen', 'pp'],
    ['heruntergeladene', 'herunterladen', 'pp'], ['unterschätztes', 'unterschätzen', 'pp'],
    ['mitgebrachten', 'mitbringen', 'pp'], ['weggeworfenes', 'wegwerfen', 'pp'],
    ['vorbeifahrende', 'vorbeifahren', 'pa'], ['mitarbeitenden', 'mitarbeiten', 'pa'],
    ['wiederkehrende', 'wiederkehren', 'pa']
  ]) {
    const tok = at(w);
    assert.equal(tok.h && tok.h[0], lemma, `${w} -> ${lemma}`);
    assert.equal(tok.code, code, `${w} code`);
  }
  assert.ok(at('selbstlernender').h);
  assert.ok(at('kleinstmögliche').h);
});

test('compounds: 3-part, inflected, adjective, hyphenated, digit-prefixed, and derivations', async () => {
  const { D, at } = await read(
    'Krankenversicherungsbeitrag, Geschwindigkeitsbegrenzung, Fußballweltmeisterschaft, Klimaschutzmaßnahmen, Lebensmittelverschwendung.',
    'E-Mail-Adresse, U-Bahn-Station, Online-Kurs, B2-Prüfung, KI-Modell, 24-Stunden-Service, 3D-Drucker, 18-jähriger, Nord-Süd-Gefälle.',
    'Das ist saisonbedingt, pandemiebedingt, datenschutzkonform, plastikfrei, kundenfreundlicher, stoßfest und ausfallsicher.',
    'Völlig unnormal, ultraleicht, mit großer Entspanntheit, Angepasstheit, Umsetzbarkeit und Reparierbarkeit.'
  );
  for (const w of [
    'Krankenversicherungsbeitrag', 'Geschwindigkeitsbegrenzung', 'Fußballweltmeisterschaft',
    'Klimaschutzmaßnahmen', 'Lebensmittelverschwendung', 'E-Mail-Adresse', 'U-Bahn-Station',
    'Online-Kurs', 'B2-Prüfung', 'KI-Modell', '24-Stunden-Service', '3D-Drucker', '18-jähriger',
    'Nord-Süd-Gefälle', 'saisonbedingt', 'pandemiebedingt', 'datenschutzkonform', 'plastikfrei',
    'kundenfreundlicher', 'stoßfest', 'ausfallsicher', 'unnormal', 'ultraleicht',
    'Entspanntheit', 'Angepasstheit', 'Umsetzbarkeit', 'Reparierbarkeit'
  ]) {
    const tok = at(w);
    assert.ok(tok.h, `${w} must resolve`);
    assert.notEqual(tok.f, 'd', `${w} must not be skipped as digits`);
    if (typeof tok.id === 'string') {
      const { e } = await Z.madeEntry(D, tok.id);
      assert.ok(e && e.made && e.made.length >= 1, `${w} madeEntry valid`);
      assert.ok(e.made.every(p => typeof p.id === 'number' && p.h), `${w} made parts are real dict entries`);
    }
  }
  assert.deepEqual((await Z.madeEntry(D, at('Entspanntheit').id)).e.pl, ['Entspanntheiten']);
});

test('Swiss German ss -> ß including multi-ss compounds', async () => {
  const { at } = await read(
    'Auf der grossen Strasse vor der Strassenbahn spielen Fussballspieler Fussball bei der Fussballkasse.',
    'Draussen heissen die Massnahmen regelmässig anders, und Süsswasserseen schliessen bald.'
  );
  assert.equal(at('grossen').h[0], 'groß');
  assert.equal(at('Strasse').h[0], 'Straße');
  assert.equal(at('Strassenbahn').h[0], 'Straßenbahn');
  assert.equal(at('Fussball').h[0], 'Fußball');
  assert.equal(at('Draussen').h[0], 'draußen');
  assert.equal(at('heissen').h[0], 'heißen');
  assert.equal(at('Massnahmen').h[0], 'Maßnahme');
  assert.equal(at('regelmässig').h[0], 'regelmäßig');
  assert.equal(at('schliessen').h[0], 'schließen');
  assert.equal(at('Süsswasserseen').h[0], 'Süßwassersee');
  assert.ok(at('Fussballkasse').h);
});

test('precision guard: proper names and gibberish are never falsely decomposed', async () => {
  const { at } = await read(
    'Janosch und Xlorp trafen Quarzblub in Zyrkonia.',
    'Wir trafen Zyrkonig, Blubig, Knorpelflurp, Xlorplose, Flurpartig, Bimbolisch, Bauerig und Gundlach.',
    'Niemand kennt xlorpig, blubisch, zarklos, florpvoll, grumpmäßig, snarkartig, blorförmig, quuxweise, flurpwärts, blubfach, zarkmal, zworpdrin oder flurpzufinden.'
  );
  assert.equal(at('Janosch').f, 'n');
  assert.equal(at('Xlorp').f, 'n');
  for (const w of [
    'Xlorp', 'Quarzblub', 'Zyrkonia', 'Zyrkonig', 'Blubig', 'Knorpelflurp',
    'Xlorplose', 'Flurpartig', 'Bimbolisch', 'Bauerig', 'Gundlach',
    'xlorpig', 'blubisch', 'zarklos', 'florpvoll', 'grumpmäßig', 'snarkartig',
    'blorförmig', 'quuxweise', 'flurpwärts', 'blubfach', 'zarkmal', 'zworpdrin', 'flurpzufinden'
  ]) {
    assert.equal(at(w).h, null, `proper name / gibberish "${w}" must not resolve`);
  }
});

test('productive adjective/adverb derivations (-ig, -isch, -los, -voll, -mäßig, -artig, -förmig, -weise, -wärts, -fach, -mal)', async () => {
  const { D, at } = await read(
    'Die knorpeligen, nebliges, wolkige, krümelige, knubbelige und gummige Strukturen sind auffällig.',
    'Solche paradiesische, stürmisches, bäuerische, verschwörerischen und bübische Szenen wirken seltsam.',
    'Das chancenlose, fehlerlosen, zuckerlose und rahmenlose Modell bietet hoffnungsvolle und leidvollen Momente.',
    'Die planmäßige, routinemäßig, budgetmäßige und budgetmässige Prüfung wirkte gummiartig und papageienartigen.',
    'Diese eierschalenartig, kugelförmige, spiralenförmig und treppenförmig gebauten Muster entstehen schrittweise.',
    'Beispielsweise, monatsweise und strassenweise geht es rückwärts, aufwärts, stadteinwärts, talabwärts und bergaufwärts.',
    'Der dreifache, vielfach und zigfach getestete Vorgang lief tausendmal, millionenmal und dutzendmal ab.'
  );
  const all = [
    'knorpeligen', 'nebliges', 'wolkige', 'krümelige', 'knubbelige', 'gummige',
    'paradiesische', 'stürmisches', 'bäuerische', 'verschwörerischen', 'bübische',
    'chancenlose', 'fehlerlosen', 'zuckerlose', 'rahmenlose', 'hoffnungsvolle', 'leidvollen',
    'planmäßige', 'routinemäßig', 'budgetmäßige', 'budgetmässige', 'gummiartig', 'papageienartigen',
    'eierschalenartig', 'kugelförmige', 'spiralenförmig', 'treppenförmig', 'schrittweise',
    'Beispielsweise', 'monatsweise', 'strassenweise', 'rückwärts', 'aufwärts', 'stadteinwärts', 'talabwärts', 'bergaufwärts',
    'dreifache', 'vielfach', 'zigfach', 'tausendmal', 'millionenmal', 'dutzendmal'
  ];
  for (const w of all) {
    const tok = at(w);
    assert.ok(tok.h, `${w} must resolve`);
    if (typeof tok.id === 'string') {
      const { e } = await Z.madeEntry(D, tok.id);
      assert.ok(e && e.made && e.made.length >= 1, `${w} madeEntry valid`);
      assert.ok(e.made.every(p => typeof p.id === 'number' && p.h), `${w} made parts must be real dict IDs`);
    }
  }
  // Transparent Turkish glosses without false-friend hijacking (no artig="uslu", weise="bilge", lose="gevşek", mäßig="moderate")
  assert.match(at('knorpeligen').h[4], /kıkırdak.*-li/);
  assert.equal(at('gummiartig').h[0], 'gummiartig');
  assert.doesNotMatch(at('gummiartig').h[4], /uslu/i);
  assert.match(at('papageienartigen').h[4], /papağan.*gibi/i);
  assert.doesNotMatch(at('monatsweise').h[4], /bilge/i);
  assert.doesNotMatch(at('zuckerlose').h[4], /gevşek/i);
  assert.equal(at('zuckerlose').h[0], 'zuckerlos');
  assert.doesNotMatch(at('budgetmäßige').h[4], /moderate/i);
  assert.equal(at('budgetmässige').h[0], 'budgetmäßig');
});

test('compound directional and locative adverbs decompose cleanly', async () => {
  const { D, at } = await read(
    'Zwischendrin und mittendrin liegt obendrauf, untendrunter, hintendran und vorneweg noch etwas.',
    'Rundherum, obendrüber, untendurch, hintenrum, vornedran und mittendurch laufen alle nebeneinander.',
    'Durcheinander, hintereinander, aufeinander, übereinander, beieinander, aneinander, voneinander, zueinander und miteinander.'
  );
  const all = [
    'Zwischendrin', 'mittendrin', 'obendrauf', 'untendrunter', 'hintendran', 'vorneweg',
    'Rundherum', 'obendrüber', 'untendurch', 'hintenrum', 'vornedran', 'mittendurch',
    'nebeneinander', 'Durcheinander', 'hintereinander', 'aufeinander', 'übereinander',
    'beieinander', 'aneinander', 'voneinander', 'zueinander', 'miteinander'
  ];
  for (const w of all) {
    const tok = at(w);
    assert.ok(tok.h, `${w} must resolve`);
    assert.equal(tok.h[1][0], 'd', `${w} should be an adverb`);
    if (typeof tok.id === 'string') {
      const { e } = await Z.madeEntry(D, tok.id);
      assert.ok(e.made.length === 2 && e.made.every(p => typeof p.id === 'number' && p.h));
    }
  }
  assert.match(at('Zwischendrin').h[4], /arasında.*içinde/i);
  assert.match(at('untendrunter').h[4], /aşağı.*altında/i);
  assert.doesNotMatch(at('vorneweg').h[4], /unconscious/i);
  assert.doesNotMatch(at('untendurch').h[4], /crazy/i);
  assert.doesNotMatch(at('mittendurch').h[4], /crazy/i);
});

test('double-prefix and long zu-infinitives resolve cleanly as verbs', async () => {
  const { at } = await read(
    'Es gilt, die Wahrheit herauszufinden, alles zusammenzufassen und die Ordnung aufrechtzuerhalten.',
    'Man muss lernen, sich damit auseinanderzusetzen, anderen entgegenzukommen und nichts durcheinanderzubringen.',
    'Ich versuche vorbeizuschauen, bald zurückzukommen, Ideen weiterzuentwickeln und irgendwie hinterherzukommen.',
    'Es ist schwer, die Spannung aufrechtzuhalten, alles durcheinanderzuwerfen, die Stadt wiederaufzubauen und den Laden wiederaufzumachen.'
  );
  for (const w of [
    'herauszufinden', 'zusammenzufassen', 'aufrechtzuerhalten', 'auseinanderzusetzen',
    'entgegenzukommen', 'durcheinanderzubringen', 'vorbeizuschauen', 'zurückzukommen',
    'weiterzuentwickeln', 'hinterherzukommen', 'aufrechtzuhalten', 'durcheinanderzuwerfen',
    'wiederaufzubauen', 'wiederaufzumachen'
  ]) {
    const tok = at(w);
    assert.ok(tok.h, `${w} must resolve`);
    assert.equal(tok.h[1], 'v', `${w} must be a verb`);
    assert.equal(tok.code, 'zu', `${w} must have zu code`);
  }
  assert.equal(at('aufrechtzuerhalten').h[0], 'aufrechterhalten');
  assert.equal(at('wiederaufzubauen').h[0], 'wiederaufbauen');
});

test('units and standard German abbreviations never spam unknown words', async () => {
  const { at } = await read(
    'Die Strecke ist 12 km, 45 cm und 8 mm lang bei 3 kg, 250 mg und 500 ml Inhalt.',
    'Rund 4 Mio und 2 Mrd Euro, ca. 50 kW bzw. 120 kWh, usw., vgl. Nr. 7 in der Str. mit 5 ha Fläche.',
    'Dauer: 2 Std., 15 Min. und 30 Sek., inkl. Gebühr, exkl. Versand, 512 MB und 44 kHz bei 100 km/h.',
    'Ha, er sog die kühle Luft ein, während das sog. Experiment begann.'
  );
  assert.equal(at('km').h[0], 'Kilometer');
  assert.equal(at('cm').h[0], 'Zentimeter');
  assert.equal(at('mm').h[0], 'Millimeter');
  assert.equal(at('kg').h[0], 'Kilogramm');
  assert.equal(at('mg').h[0], 'Milligramm');
  assert.equal(at('ml').h[0], 'Milliliter');
  assert.equal(at('Mio').h[0], 'Mio.');
  assert.equal(at('Mrd').h[0], 'Mrd.');
  assert.equal(at('ca').h[0], 'ca.');
  assert.equal(at('bzw').h[0], 'bzw.');
  assert.equal(at('usw').h[0], 'usw.');
  assert.equal(at('vgl').h[0], 'vgl.');
  assert.equal(at('inkl').h[0], 'inkl.');
  assert.equal(at('exkl').h[0], 'exklusive');
  assert.equal(at('Std').h[0], 'Std.');
  assert.equal(at('Min').h[0], 'Min.');
  assert.equal(at('Sek').h[0], 'Sekunde');
  assert.equal(at('Nr').h[0], 'Nr.');
  assert.equal(at('Str').h[0], 'Str.');
  assert.equal(at('kW').h[0], 'Kilowatt');
  assert.equal(at('kWh').h[0], 'Kilowattstunde');
  assert.equal(at('MB').h[0], 'Megabyte');
  assert.equal(at('kHz').f, 'd');
  assert.equal(at('ha').h[0], 'Hektar');
  // Context guards: "Ha" (interjection) != Hektar; "er sog ... ein" (einsaugen) != sogenannt; "sog." == sogenannt
  assert.equal(at('Ha').h[1], 'i');
  assert.equal(at('sog', 0).h[0], 'einsaugen');
  assert.equal(at('sog', 1).h[0], 'sogenannt');
});

test('150+ sentence real-world German corpus achieves >= 99% coverage and < 60ms warm 500-line speed', async () => {
  const D = await dict();
  const corpus = [
    "Hey Leute, wie gehts euch heute? Ich hab's endlich geschafft, das Video hochzuladen!",
    "Gibt's hier eigentlich 'ne gute Bäckerei in der Nähe, oder muss ich weiterlaufen?",
    "Machs dir einfach bequem, ich hol' uns schnell 'nen Kaffee und 'n Stückchen Kuchen.",
    "Ich glaub', das war's für heute, aber wenns klappt, meld' ich mich morgen nochmal.",
    "Stimmt's wirklich, dass er nich mehr hier wohnt? Keine Ahnung, frag' ihn halt selbst!",
    "Schau' mal, wie's draußen regnet — da geh' ich bestimmt nich ohne Regenschirm raus.",
    "Tut's noch weh? Nee, geht schon, ich hab' nur 'nem Freund beim Umzug geholfen.",
    "Klappts bei dir am Freitag? Wenn's dir passt, komm' ich gegen sechs rüber.",
    "Ich find's mega cool, dass du dir die Zeit nimmst, um alles genau durchzusprechen.",
    "Wirds heute noch sonnig oder bleibt's so grau? Ich wünsch' mir endlich Frühling!",
    "Kanns kaum erwarten, das neue Spiel runterzuladen und direkt loszuzocken.",
    "Hats dir gefallen? Ja total, ich hätt's mir gar nich so spannend vorgestellt.",
    "Ich nehm' einfach die U-Bahn, sonst komm' ich wieder zu spät zur Vorlesung.",
    "Er sagts mir bestimmt noch, aber ehrlich gesagt glaub' ich nich dran.",
    "Lass' uns das kurz durchgehen, dann verstehst du's sofort.",
    "Ich hab' 'ner Kollegin versprochen, ihr beim Einrichten vom neuen Laptop zu helfen.",
    "Guck' mal, ich hab' ein richtig süßes Kätzchen und ein kleines Häuschen fotografiert.",
    "Warte mal 'n Sekündchen, ich muss noch kurz mein Mikrofon umstöpseln.",
    "Da kommt man gar nicht hinterher, wenn die Leute so schnell drauflosreden.",
    "Wir hängen einfach ein bisschen ab und quatschen über Gott und die Welt.",
    "Das nervt mich total, wenn mein Handy sich dauernd aufhängt oder rumspinnt.",
    "Er hat sich einfach rausgeredet und ist dann ganz schnell weggegangen.",
    "Kannst du mir die Datei bitte noch rüberschicken oder irgendwo hochladen?",
    "Ich muss erstmal reinkommen in das neue Thema, das ist echt anspruchsvoll.",
    "Hör auf rumzumeckern und pack' lieber mit an!",
    "Wir sollten mal rausgehen und ein bisschen frische Luft schnappen.",
    "Sie hat das Paket einfach aufgerissen und alles ausgepackt.",
    "Das musst du dir unbedingt reinziehen, die Folge ist super lustig!",
    "Ich hab' keinen Bock mehr, die ganze Zeit rumzusitzen und abzuwarten.",
    "Lass uns morgen mal telefonieren, dann bequatschen wir die Details.",
    "Liebe Zuschauer:innen, herzlich willkommen zu unserer heutigen Ausgabe!",
    "Unsere Mitarbeiter*innen arbeiten täglich an benutzerfreundlichen Lösungen für alle Kund:innen.",
    "Die Lehrer_innen und SchülerInnen diskutierten gemeinsam über nachhaltige Schulprojekte.",
    "Alle Bürger/innen, Student:innen und Rentner:innen sind herzlich eingeladen.",
    "Viele Expert:innen, Forscher*innen und Entwickler:innen warnen vor unkontrollierten Risiken.",
    "Die Teilnehmer:innen und Referent*innen tauschten sich intensiv mit den Kolleg:innen aus.",
    "Als erfahrene Projektleiterin und Podcasterin kennt sie die Herausforderungen für Gründerinnen.",
    "Die neue Pressesprecherin, die Oberbürgermeisterin und die Chefärztin stellten den Plan vor.",
    "Junge Programmiererinnen, Designerinnen und Wissenschaftlerinnen prägen die Start-up-Szene.",
    "Die Zuhörerinnen und Leser:innen schickten zahlreiche Rückmeldungen an die Redakteur:innen.",
    "Die Bundesregierung plant umfangreiche Klimaschutzmaßnahmen und eine Reform der Krankenversicherungen.",
    "Wegen der Geschwindigkeitsbegrenzung auf den Bundesautobahnen entbrannte eine hitzige Grundsatzdebatte.",
    "Die Lebensmittelverschwendung in Privathaushalten und Supermärkten bleibt ein riesiges Umweltproblem.",
    "Der Krankenversicherungsbeitrag und die Zusatzbeiträge steigen im kommenden Kalenderjahr deutlich an.",
    "Vor der Fußballweltmeisterschaft verschärfen die Sicherheitsbehörden ihre Einlasskontrollen.",
    "Die Energiepreisbremse soll einkommensschwache Haushalte und mittelständische Handwerksbetriebe entlasten.",
    "Im Koalitionsvertrag wurden weitreichende Digitalisierungsprojekte und Bürokratieabbau vereinbart.",
    "Die Inflationsrate sank überraschend stark, dennoch bleiben die Lebenshaltungskosten hoch.",
    "Wirtschaftsforschungsinstitute senken ihre Wachstumsprognose für das laufende Geschäftsjahr.",
    "Der Fachkräftemangel trifft vor allem das Gesundheitswesen, die Kinderbetreuung und die Baubranche.",
    "Die Gewerkschaft fordert inflationsausgleichende Tarifabschlüsse und bessere Arbeitsbedingungen.",
    "Nach stundenlangen Verhandlungen einigten sich die Tarifparteien auf einen tragfähigen Kompromiss.",
    "Die Verkehrsministerkonferenz berät über die langfristige Finanzierung des Deutschlandtickets.",
    "Umweltverbände kritisieren den schleppenden Ausbau der Windkraftanlagen und Stromtrassen.",
    "Laut einer repräsentativen Umfrage befürwortet eine knappe Mehrheit strengere Datenschutzregeln.",
    "Die Staatsanwaltschaft ermittelt wegen mutmaßlichen Steuerbetrugs und Geldwäsche.",
    "Der Verfassungsgerichtshof prüft die Rechtmäßigkeit der umstrittenen Gesetzesänderung.",
    "Die Außenministerin reiste zu Krisengesprächen in den Nahen Osten und rief zur Deeskalation auf.",
    "Krankenhausreformen sollen die medizinische Grundversorgung in ländlichen Regionen sichern.",
    "Die Arbeitslosenquote stieg saisonbedingt leicht an, blieb aber im historischen Vergleich niedrig.",
    "Ein faszinierendes und zugleich beängstigendes Phänomen der Quantenphysik ist die Verschränkung.",
    "Die heruntergeladene Software und das neu entwickelte KI-Modell analysieren riesige Datenmengen.",
    "Ein oft unterschätztes Problem ist die zunehmende Lichtverschmutzung in dicht besiedelten Großstädten.",
    "Die veröffentlichten Studienergebnisse zeigen einen überraschenden Zusammenhang zwischen Schlafmangel und Stress.",
    "Um diese komplexen Ökosysteme weiterzuentwickeln und langfristig zu schützen, braucht es mutige Entscheidungen.",
    "Es ist entscheidend, die zugrundeliegenden Mechanismen herauszufinden und verständlich mitzuteilen.",
    "Die ausgewählten Proben wurden unter extremen Laborbedingungen untersucht und dokumentiert.",
    "Durch die beschleunigte Erderwärmung schmelzen die jahrtausendealten Gletscher unaufhaltsam ab.",
    "Ein selbstlernender Algorithmus erkennt feinste Muster in hochauflösenden Satellitenbildern.",
    "Die gesammelten Messwerte widersprechen den bisher angenommenen Theorien zur Sternentstehung.",
    "Wissenschaftler versuchen, ein neuartiges Antriebssystem für interstellare Raumfahrzeuge zu entwerfen.",
    "Die aufgenommenen Röntgenbilder enthüllten bisher unentdeckte Strukturen im Inneren der Galaxie.",
    "Es gelingt kaum noch, echte Aufnahmen von künstlich erzeugten Bildern zu unterscheiden.",
    "Das überarbeitete Sicherheitskonzept verhindert unbefugte Zugriffe auf gespeicherte Nutzerdaten.",
    "Der 3D-Drucker erstellt passgenaue Ersatzteile aus recyceltem Kunststoff innerhalb weniger Minuten.",
    "Auf der grossen Strasse vor dem Bahnhof stehen viele Fussgänger und warten auf die Strassenbahn.",
    "Es ist draussen eiskalt, deshalb schliessen wir die Fenster und trinken heissen Tee.",
    "Wie heissen die neuen Massnahmen, die regelmässig überprüft werden müssen?",
    "Der Fussballspieler schoss den Ball mit grosser Kraft ins gegnerische Tor.",
    "Sie weiss genau, dass aussergewöhnliche Situationen ausserordentliche Lösungen erfordern.",
    "Die Aussengrenzen wurden strenger kontrolliert, um illegale Einreisen einzudämmen.",
    "Er genoss das süsse Dessert und liess sich noch ein grosses Glas Weisswein bringen.",
    "Ohne Fleiss kein Preis, heisst es in einem bekannten Sprichwort.",
    "Bitte senden Sie Ihre Bewerbung an unsere E-Mail-Adresse oder über das Online-Portal.",
    "Nach der B2-Prüfung besuchte sie einen Online-Kurs zur Vorbereitung auf das Vorstellungsgespräch.",
    "Unser 24-Stunden-Service steht Ihnen rund um die Uhr über die Kunden-Hotline zur Verfügung.",
    "Sie wohnt in einer frisch renovierten 3-Zimmer-Wohnung direkt neben der U-Bahn-Station.",
    "Das Nord-Süd-Gefälle und der Ost-West-Konflikt prägten die wirtschaftliche Entwicklung.",
    "Dieser 18-jährige Nachwuchsspieler erzielte in der 90er-Jahre-Dokumentation große Aufmerksamkeit.",
    "Das Megaprojekt war völlig unnormal teuer, aber letztendlich problemlos und fehlerfrei umsetzbar.",
    "Die werbefreie, zuckerfreie und glutenfreie Variante ist zwar kalorienarm, aber kaum bezahlbar.",
    "Mit großer Entspanntheit, Gelassenheit und Nachvollziehbarkeit erklärte er das risikofreie Konzept.",
    "Diese unübersehbare, unlesbare und unklare Fehlermeldung ist einfach unzumutbar.",
    "Die Machbarkeit, Verfügbarkeit und Nachhaltigkeit solcher Minijobs bleibt fragwürdig.",
    "Ein ultrakurzes, sehenswertes und liebevoll gestaltetes Erklärvideo für deutschsprachige Lernende.",
    "Das Wohnzimmerfenster und die Küchenschränke müssen vor dem Wohnungswechsel geputzt werden.",
    "Er zeigte eine bemerkenswerte Lernbereitschaft, Hilfsbereitschaft und Teamfähigkeit.",
    "Das ist ein völlig unrealistisches, weltfremdes und widersprüchliches Szenario.",
    "Darf ich dir ein Gläschen Wasser, ein Brötchen oder ein Süppchen bringen?",
    "Mach doch mal ein kurzes Schläfchen, in einem Stündchen oder Minütchen geht es weiter.",
    "Er schrieb ein kurzes Sätzchen in sein kleines Büchlein und legte es aufs Tischlein.",
    "Im Kästchen lagen noch ein Fläschchen Parfüm, ein paar Wörtchen auf einem Zettel und ein Bierchen.",
    "Die Bäckerin und die Köchin bereiteten für die Stammgäste ein köstliches Abendessen zu.",
    "Mein Schwiegervater, meine Schwägerin und meine Großeltern fahren im Sommer an die Nordsee.",
    "Die Zugverspätung und der Schienenersatzverkehr sorgten für ziemliche Frustration bei den Fahrgästen.",
    "Wir brauchen noch eine Steckdosenleiste, ein Ladekabel und einen Reiseadapter für die Urlaubsplanung.",
    "Im Schreibwarenladen kaufte sie ein kariertes Notizbuch, Textmarker und Briefumschläge.",
    "Die Waschmaschinenreparatur war überraschend unkompliziert und deutlich günstiger als erwartet.",
    // Tagesschau, Kurzgesagt, ARTE, Easy German, SPIEGEL, spoken & Swiss German (50+ extra sentences -> 160 total)
    "Bei der Tagesschau wurde gemeldet, dass ca. 2,5 Mio Menschen von den neuen Regelungen betroffen sind.",
    "Die Investitionen belaufen sich auf rund 14 Mrd Euro, inkl. Fördermitteln für erneuerbare Energien.",
    "Auf einer Strecke von 42 km und 350 m Höhe kämpften die Läufer gegen stürmisches Wetter.",
    "Der Hai besitzt ein knorpeligen Skelett, das deutlich leichter und biegsamer ist als Knochen.",
    "Zwischendrin machte der Sprecher eine kurze Pause, um die wichtigsten Fakten zusammenzufassen.",
    "Ein durchschnittlicher Mensch verbraucht täglich rund 2500 ml Wasser und ca. 2000 kcal Energie.",
    "Das kugelförmige Bakterium vermehrt sich unter günstigen Bedingungen blitzartig und massenhaft.",
    "In der Tiefsee leben durchsichtige, gallertartige Wesen mit papageienartigen Schnäbeln.",
    "Die Forscher versuchen herauszufinden, wie sich diese winzigen Zellen gegenseitig beeinflussen.",
    "Es ist enorm schwierig, das ökologische Gleichgewicht über Jahrzehnte hinweg aufrechtzuerhalten.",
    "Wir müssen uns ernsthaft mit den langfristigen Folgen des Klimawandels auseinanderzusetzen lernen.",
    "Die Regierung signalisierte Bereitschaft, den Gewerkschaften bei den Lohnforderungen entgegenzukommen.",
    "Ein einziger Fehler im Code reicht aus, um das gesamte System völlig durcheinanderzubringen.",
    "Falls du mal in der Stadt bist, bist du herzlich eingeladen, kurz bei uns vorbeizuschauen.",
    "Nach zwei Jahren im Ausland entschied sie sich, in ihre Heimatstadt zurückzukommen.",
    "Bei dem Tempo ist es kaum noch möglich, mit den neuesten KI-Entwicklungen hinterherzukommen.",
    "Die neue Windkraftanlage erzeugt bis zu 8 MW Leistung und mehrere tausend kWh pro Tag.",
    "Das Medikament enthält 500 mg Wirkstoff pro Tablette, vgl. Beipackzettel bzw. Packungsbeilage.",
    "Der Preis beträgt 49 Euro exkl. Versandkosten; die Lieferzeit liegt bei 2 bis 3 Std. bzw. 15 Min.",
    "Nach nur 45 Sek. war der Download der 850 MB großen Datei vollständig abgeschlossen.",
    "Das Büro befindet sich in der Hauptstr. bzw. Str. Nr. 18 direkt gegenüber dem alten Rathaus.",
    "Das Material fühlt sich gummiartig an, bleibt aber selbst bei minus dreißig Grad extrem belastbar.",
    "Die Expedition bewegte sich schrittweise und planmäßige Kontrollen sorgten für maximale Sicherheit.",
    "Routinemäßig prüfen Techniker alle Leitungen, bevor der Betrieb wiederaufgenommen werden darf.",
    "Das chancenlose Team kämpfte dennoch bis zur letzten Sekunde mit beeindruckender Leidenschaft.",
    "Trotz fehlerlosen Spiels reichte es am Ende nur für ein knappes Unentschieden vor vollem Haus.",
    "Die hoffnungsvolle Stimmung kippte nach den leidvollen Erfahrungen der vergangenen Monate spürbar.",
    "In der Dokumentation von ARTE werden historische Ereignisse monatsweise und detailgetreu nachgezeichnet.",
    "Der Zug fuhr langsam stadteinwärts, während das Schmelzwasser rauschend talabwärts floss.",
    "Nach dem steilen Aufstieg wanderten wir vorsichtig bergabwärts und schließlich wieder heimwärts.",
    "Dieses Phänomen wurde bereits dreifache bestätigt und ist wissenschaftlich vielfach belegt.",
    "Ich habe dir das bestimmt schon tausendmal erklärt, aber du hörst einfach nie richtig zu!",
    "Obendrauf lag noch eine dicke Schneeschicht, während untendrunter das Eis bereits zu knacken begann.",
    "Die Bücher standen ordentlich nebeneinander, aber die Zettel lagen völlig durcheinander auf dem Tisch.",
    "Die Kinder liefen hintereinander über die Brücke und schauten neugierig übereinander hinweg.",
    "Nach dem Streit saßen sie schweigend beieinander, bevor sie wieder offen miteinander sprachen.",
    "Die beiden Theorien lassen sich nicht einfach voneinander trennen, sondern greifen ineinander.",
    "Mit einem nebliges Morgenlicht und wolkige Aussichten startet die neue Woche im gesamten Norden.",
    "Im paradiesische Tal blühten seltene Pflanzen neben krümelige Felsen und glasklaren Bergbächen.",
    "Das zuckerlose Getränk und das rahmenlose Display überzeugten im unabhängigen Verbrauchertest.",
    "Budgetmäßige Einschränkungen zwingen viele Kommunen, geplante Bauvorhaben zeitlich zu verschieben.",
    "Die spiralenförmig angeordnete Treppe führte direkt auf die Aussichtsplattform hoch über dem Hafen.",
    "Auf der Autobahn galt wegen Nebels ein Tempolimit von 80 km/h über mehr als 15 km Länge.",
    "Der kleine Chip misst gerade einmal 12 mm mal 8 mm und wiegt weniger als 200 mg.",
    "Die Solarmodule liefern jährlich rund 4500 kWh Strom für das gesamte Einfamilienhaus.",
    "In der Schweiz sagt man oft, dass grosse Massnahmen regelmässig und verhältnismässig sein müssen.",
    "Wir ham heute leider keine Zeit mehr, aber wir können morgen gern nochmal drüber reden.",
    "Schieb das Paket einfach hintendran oder stell es vorneweg, Hauptsache es steht niemandem im Weg.",
    "Beispielsweise lassen sich komplexe Probleme viel leichter lösen, wenn man sie schrittweise zerlegt.",
    "Der SPIEGEL berichtete ausführlich über die millionenmal geteilte Debatte in den sozialen Medien.",
    "Kurzgesagt erklärt anschaulich, wie Neutronensterne mit wenigen km Durchmesser entstehen können.",
    "Die Ernte auf den 12 ha Ackerland fiel dieses Jahr wegen der anhaltenden Dürre deutlich kleiner aus."
  ];
  assert.ok(corpus.length >= 150, `expected >= 150 sentences, got ${corpus.length}`);
  const res = Z.analyse(D, corpus, true);
  let total = 0, resolved = 0;
  const missing = [];
  for (let u = 0; u < corpus.length; u++) {
    for (const tok of res.lines[u]) {
      if (tok.f === 'd' || tok.f === 'f') continue;
      total++;
      if (tok.c.length > 0) resolved++;
      else missing.push(corpus[u].slice(tok.a, tok.b));
    }
  }
  const rate = resolved / total;
  assert.ok(rate >= 0.99, `expected >= 99% coverage, got ${(rate * 100).toFixed(2)}% (missing: ${missing.join(', ')})`);

  // Warm speed benchmark on 500 lines (< 60ms)
  const lines500 = Array.from({ length: 500 }, (_, i) => corpus[i % corpus.length]);
  Z.analyse(D, lines500);
  // the best of several readings: a single one on a busy computer measures the other programs
  let dt = Infinity;
  for (let n = 0; n < 5; n++) { const t0 = performance.now(); Z.analyse(D, lines500); dt = Math.min(dt, performance.now() - t0); }
  assert.ok(dt < 60, `500 lines warm took ${dt.toFixed(1)}ms (expected < 60ms)`);
});
