'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { background } = require('./world.cjs');

test('explain returns deterministic dictionary-backed grammar breakdown for separable verbs, cases, and compounds', async () => {
  const b = background();
  const res = await b.ask('explain', { text: 'An einem kühlen Herbstmorgen bricht eine kleine Gruppe aus Hamburg auf.' });
  assert.equal(res.ok, true);
  assert.ok(Array.isArray(res.notes) && res.notes.length >= 2, JSON.stringify(res));
  assert.ok(res.notes.some(n => /Ayrılabilir fiil.*aufbrechen/.test(n)), JSON.stringify(res.notes));
  assert.ok(res.notes.some(n => /Dativ/.test(n)), JSON.stringify(res.notes));
  // Never calls external or hallucinating native LLM endpoints
  assert.deepEqual(b.told, []);
});

test('explain surfaces verb valency patterns and caches repeated sentences', async () => {
  const b = background();
  const first = await b.ask('explain', { text: 'Ich warte auf dich.' });
  assert.equal(first.ok, true);
  assert.ok(first.notes.some(n => /warten/i.test(n)), JSON.stringify(first.notes));
  const second = await b.ask('explain', { text: '  Ich   warte   auf dich. ' });
  assert.deepEqual(second, first);
});

test('explain rejects empty or invalid input cleanly', async () => {
  const b = background();
  for (const args of [{}, { text: '' }, { text: '   ' }, { text: 'a' }, { text: null }, { text: 42 }]) {
    assert.deepEqual(await b.ask('explain', args), { ok: false, why: 'input' }, JSON.stringify(args));
  }
});

test('explain detects Passiv (Vorgangspassiv & Zustandspassiv) without confusing Perfekt-with-sein', async () => {
  const b = background();
  for (const [text, verbRe, kindRe] of [
    ['Das Haus wird gebaut.', /bauen/, /Edilgen çatı:.*Passiv/],
    ['Der Brief wurde gestern geschrieben.', /schreiben/, /Edilgen çatı:.*Präteritum/],
    ['Die Autos wurden repariert.', /reparieren/, /Edilgen çatı:.*Präteritum/],
    ['Das Buch ist gelesen worden.', /lesen/, /Edilgen çatı:.*Passiv Perfekt/],
    ['Die Brücke muss repariert werden.', /reparieren/, /Edilgen çatı:.*Passiv/],
    ['Die Tür ist geöffnet.', /öffnen/, /Edilgen çatı:.*Zustandspassiv/],
    ['Das Fenster war geschlossen.', /schließen/, /Edilgen çatı:.*Zustandspassiv/],
    ['Die Arbeit ist erledigt.', /erledigen/, /Edilgen çatı:.*Zustandspassiv/]
  ]) {
    const r = await b.ask('explain', { text });
    assert.equal(r.ok, true, text);
    assert.ok(r.notes.some(n => kindRe.test(n) && verbRe.test(n)), `${text} -> ${JSON.stringify(r.notes)}`);
  }
  // Perfekt/Plusquamperfekt with sein must NOT be misclassified as Passiv
  for (const text of ['Sie sind nach Berlin gefahren.', 'Er war bereits eingeschlafen.']) {
    const r = await b.ask('explain', { text });
    assert.ok(!r.notes.some(n => /Edilgen çatı/.test(n)), `${text} must not be Passiv: ${JSON.stringify(r.notes)}`);
  }
  assert.deepEqual(b.told, []);
});

test('explain detects Konjunktiv II (würde + Infinitiv, modals, auxiliaries, past K2)', async () => {
  const b = background();
  for (const [text, re] of [
    ['Ich würde gerne mitkommen.', /Dilek \/ koşul kipi:.*würde … mitkommen.*Konjunktiv II/],
    ['Er könnte das schaffen.', /Dilek \/ koşul kipi:.*könnte … schaffen.*Konjunktiv II/],
    ['Wir müssten früher aufstehen.', /Dilek \/ koşul kipi:.*müssten … aufstehen.*Konjunktiv II/],
    ['Du solltest mehr schlafen.', /Dilek \/ koşul kipi:.*solltest … schlafen.*Konjunktiv II/],
    ['Das dürfte kein Problem sein.', /Dilek \/ koşul kipi:.*dürfte … sein.*Konjunktiv II/],
    ['Ich hätte mehr Zeit.', /Dilek \/ koşul kipi:.*hätte.*Konjunktiv II/],
    ['Das hätte ich nie gedacht.', /Dilek \/ koşul kipi:.*hätte … gedacht.*geçmiş Konjunktiv II/],
    ['Wenn ich reich wäre, würde ich reisen.', /Dilek \/ koşul kipi:.*würde … reisen.*Konjunktiv II/]
  ]) {
    const r = await b.ask('explain', { text });
    assert.equal(r.ok, true, text);
    assert.ok(r.notes.some(n => re.test(n)), `${text} -> ${JSON.stringify(r.notes)}`);
  }
  // Predicate adjective before "wäre" must not be misread as imperative verb "reichen"
  const cond = await b.ask('explain', { text: 'Wenn ich reich wäre, würde ich reisen.' });
  assert.ok(!cond.notes.some(n => /reichen/.test(n)), JSON.stringify(cond.notes));
  assert.ok(cond.notes.some(n => /Yan cümle:.*Wenn … wäre/.test(n)), JSON.stringify(cond.notes));
});

test('explain detects Perfekt and Plusquamperfekt cleanly', async () => {
  const b = background();
  for (const [text, re] of [
    ['Er hat das Buch gelesen.', /Geçmiş zaman:.*hat … gelesen.*Perfekt.*lesen/],
    ['Sie sind nach Berlin gefahren.', /Geçmiş zaman:.*sind … gefahren.*Perfekt.*fahren/],
    ['Wir hatten das schon gesehen.', /Geçmiş zaman:.*hatten … gesehen.*Plusquamperfekt.*sehen/],
    ['Er war bereits eingeschlafen.', /Geçmiş zaman:.*war … eingeschlafen.*Plusquamperfekt.*einschlafen/],
    ['Er hat sich verlaufen.', /Geçmiş zaman:.*hat … verlaufen.*Perfekt.*verlaufen/],
    ['Ich weiß, dass er das Buch gelesen hat.', /Geçmiş zaman:.*gelesen hat.*Perfekt.*lesen/]
  ]) {
    const r = await b.ask('explain', { text });
    assert.equal(r.ok, true, text);
    assert.ok(r.notes.some(n => re.test(n)), `${text} -> ${JSON.stringify(r.notes)}`);
  }
});

test('explain detects Modalverb + clause-final Infinitiv', async () => {
  const b = background();
  for (const [text, re] of [
    ['Ich kann gut Deutsch sprechen.', /Tarz fiili:.*kann … sprechen.*ana fiil cümle sonunda mastar olarak gelir/],
    ['Wir müssen heute lange arbeiten.', /Tarz fiili:.*müssen … arbeiten.*ana fiil cümle sonunda mastar olarak gelir/],
    ['Sie wollte ein Buch kaufen.', /Tarz fiili:.*wollte … kaufen.*ana fiil cümle sonunda mastar olarak gelir/],
    ['Ich möchte einen Kaffee bestellen.', /Tarz fiili:.*möchte … bestellen.*istemek \(kibar\).*ana fiil cümle sonunda mastar olarak gelir/],
    ['Er durfte nicht mitgehen.', /Tarz fiili:.*durfte … mitgehen.*ana fiil cümle sonunda mastar olarak gelir/]
  ]) {
    const r = await b.ask('explain', { text });
    assert.equal(r.ok, true, text);
    assert.ok(r.notes.some(n => re.test(n)), `${text} -> ${JSON.stringify(r.notes)}`);
  }
});

test('explain detects Nebensatz (subordinating conjunction + verb at end) and ignores prepositional während', async () => {
  const b = background();
  for (const [text, re] of [
    ['Ich bleibe zu Hause, weil es stark regnet.', /Yan cümle:.*weil … regnet.*Nebensatz/],
    ['Er sagt, dass er morgen kommt.', /Yan cümle:.*dass … kommt.*Nebensatz/],
    ['Obwohl es kalt ist, gehen wir spazieren.', /Yan cümle:.*Obwohl … ist.*Nebensatz/],
    ['Sie lernt Deutsch, damit sie in Berlin studiert.', /Yan cümle:.*damit … studiert.*Nebensatz/],
    ['Ruf mich an, sobald du ankommst.', /Yan cümle:.*sobald … ankommst.*Nebensatz/],
    ['Ich frage mich, ob das wirklich stimmt.', /Yan cümle:.*ob … stimmt.*Nebensatz/],
    ['Er spart Geld, indem er weniger reist.', /Yan cümle:.*indem … reist.*Nebensatz/],
    ['Sie sagte, bevor der Zug abfuhr, hatte sie den Brief gelesen.', /Yan cümle:.*bevor … abfuhr.*Nebensatz/]
  ]) {
    const r = await b.ask('explain', { text });
    assert.equal(r.ok, true, text);
    assert.ok(r.notes.some(n => re.test(n)), `${text} -> ${JSON.stringify(r.notes)}`);
  }
  const prep = await b.ask('explain', { text: 'Während des Sommers fahren wir ans Meer.' });
  assert.ok(!prep.notes.some(n => /Yan cümle/.test(n)), `Prepositional während must not trigger Nebensatz: ${JSON.stringify(prep.notes)}`);
  assert.ok(prep.notes.some(n => /Genitiv/.test(n)), JSON.stringify(prep.notes));
});

test('explain detects Reflexivverb accurately without false positives on ordinary objects', async () => {
  const b = background();
  for (const [text, re] of [
    ['Er interessiert sich für Musik.', /Dönüşlü fiil: sich interessieren/],
    ['Sie erinnert sich an den Tag.', /Dönüşlü fiil: sich erinnern/],
    ['Ich freue mich auf den Urlaub.', /Dönüşlü fiil: sich freuen/],
    ['Wir haben uns gestern getroffen.', /Dönüşlü fiil: sich treffen/],
    ['Er hat sich verlaufen.', /Dönüşlü fiil: sich verlaufen/]
  ]) {
    const r = await b.ask('explain', { text });
    assert.equal(r.ok, true, text);
    assert.ok(r.notes.some(n => re.test(n)), `${text} -> ${JSON.stringify(r.notes)}`);
  }
  const nonRefl = await b.ask('explain', { text: 'Ich sehe dich morgen.' });
  assert.ok(!nonRefl.notes.some(n => /Dönüşlü fiil/.test(n)), JSON.stringify(nonRefl.notes));
});

test('explain caps output to at most 4 prioritized bullets with boldable Turkish labels', async () => {
  const b = background();
  const busy = [
    'Obwohl es kalt ist, gehen wir spazieren.',
    'Wegen der Klimaschutzmaßnahmen wurde das Gesetz gestern geändert.',
    'Sie erinnert sich an den langen Herbstmorgen, weil sie sich damals sehr gefreut hat.',
    'Die Brücke muss rechtzeitig repariert werden, damit der Verkehr wieder fließt.'
  ];
  for (const text of busy) {
    const r = await b.ask('explain', { text });
    assert.equal(r.ok, true, text);
    assert.ok(r.notes.length >= 2 && r.notes.length <= 4, `${text} -> ${r.notes.length} notes: ${JSON.stringify(r.notes)}`);
    for (const n of r.notes) {
      assert.match(n, /^[^:]{2,24}:\s+.+/, `label must be boldable (<=24 chars): ${n}`);
    }
  }
  assert.deepEqual(b.told, []);
});
