/* Replik: which case is this noun in, and what demands it?
   Works from the article, the preposition and the noun's gender. Says nothing when the evidence does not agree. */
(function (Z) {
  'use strict';

  const CASE = { N: 'Nominativ', A: 'Akkusativ', D: 'Dativ', G: 'Genitiv' };
  // gender letter + case letters; p = plural
  const DER = { der: 'mN fDG pG', die: 'fNA pNA', das: 'nNA', den: 'mA pD', dem: 'mD nD', des: 'mG nG' };
  const EIN = { '': 'mN nNA', e: 'fNA pNA', en: 'mA pD', em: 'mD nD', er: 'fDG pG', es: 'mG nG' };
  const DIES = { er: 'mN fDG pG', e: 'fNA pNA', es: 'nNA mG nG', en: 'mA pD', em: 'mD nD' };
  const STEMS = /^(kein|mein|dein|sein|ihr|unser|euer|eur)(|e|en|em|er|es)$/;
  const DSTEMS = /^(dies|jen|jed|welch|manch|solch|all)(er|e|es|en|em)$/;
  const PREP = {
    A: 'durch für gegen ohne um bis', D: 'aus außer bei mit nach seit von zu ab gegenüber',
    G: 'wegen während trotz statt innerhalb außerhalb', W: 'an auf hinter in neben über unter vor zwischen'
  };
  const PREPS = {};
  for (const [c, l] of Object.entries(PREP)) for (const w of l.split(' ')) PREPS[w] = c;
  const FUSED = { im: ['in', 'dem'], ins: ['in', 'das'], am: ['an', 'dem'], ans: ['an', 'das'], zum: ['zu', 'dem'], zur: ['zu', 'der'], vom: ['von', 'dem'], beim: ['bei', 'dem'], aufs: ['auf', 'das'], fürs: ['für', 'das'], durchs: ['durch', 'das'], ums: ['um', 'das'], übers: ['über', 'das'] };

  function options(det) {
    const d = det.toLowerCase();
    if (DER[d]) return DER[d];
    if (/^ein(e|en|em|er|es)?$/.test(d)) return EIN[d.slice(3)].replace(/ ?p[A-Z]+/, '');
    let m = d.match(STEMS);
    if (m) return EIN[m[2]];
    m = d.match(DSTEMS);
    return m ? DIES[m[2]] : null;
  }
  const allowed = { A: 'A', D: 'D', G: 'GD', W: 'AD' };

  /** text, words of the line [{t,a,b}], index of the noun, its class ("nm") and form code -> null | {phrase, cases, label, note, prep, only}.
      same = the plural looks like the singular (der Lehrer / die Lehrer) */
  Z.nounCase = function (text, words, i, cls, code, same) {
    let gs = code === 'pl' ? ['p'] : (Z.genders(cls).length ? Z.genders(cls) : ['p']);
    if (cls[0] !== 'n') return null;
    let det = null, prep = null, from = i;
    for (let j = i - 1; j >= Math.max(0, i - 4); j--) {
      if (/[,.;:!?()]/.test(text.slice(words[j].b, words[j + 1].a))) break;
      const w = words[j].t.toLowerCase();
      if (FUSED[w]) { prep = FUSED[w][0]; det = FUSED[w][1]; from = j; break; }
      const o = options(w);
      if (o) {
        det = w; from = j;
        const q = j && !/[,.;:!?()]/.test(text.slice(words[j - 1].b, words[j].a)) ? words[j - 1].t.toLowerCase() : '';
        if (PREPS[q]) { prep = q; from = j - 1; }
        break;
      }
      if (PREPS[w]) { prep = w; from = j; break; }
      if (/^\p{Lu}/u.test(words[j].t) && j !== 0 || !/(?:e|er|es|en|em)$/.test(w)) return null;       // only adjectives may stand in between
    }
    if (!det && !prep || prep === 'zu' && !det && i - from > 1) return null;                          // zu kleine Wohnung = too small
    let cases = null;
    if (det && same && !options(det).split(' ').some(o => gs.includes(o[0]))) gs = ['p'];
    if (det) {
      cases = new Set();
      for (const o of options(det).split(' ')) if (gs.includes(o[0])) for (const c of o.slice(1)) cases.add(c);
      if (code === 'pl' ? false : code === 'ge') cases = new Set([...cases].filter(c => c === 'G'));
      if (!cases.size) return null;                                                                 // gender does not fit: better silent
    }
    if (prep) {
      const a = allowed[PREPS[prep]];
      const list = cases ? [...cases].filter(c => a.includes(c)) : a.length === 1 ? [a] : [];
      if (!list.length) return null;
      cases = new Set(list.length > 1 && PREPS[prep] === 'G' ? ['G'] : list);
    }
    const list = 'NADG'.split('').filter(c => cases.has(c));
    const phrase = text.slice(words[from].a, words[i].b).replace(/\s+/g, ' ');
    const only = list.length === 1 ? list[0] : '';
    let note = '';
    if (prep) {
      const k = PREPS[prep];
      if (k === 'A') note = `„${prep}“ her zaman Akkusativ ister`;
      else if (k === 'D') note = `„${prep}“ her zaman Dativ ister`;
      else if (k === 'G') note = only === 'D' ? `„${prep}“ konuşma dilinde Dativ ile de kullanılır` : `„${prep}“ Genitiv ister`;
      else if (only) note = '„' + prep + '“ burada ' + CASE[only] + ' ile kullanılmış';
    } else if (only === 'G') note = 'kimin? neyin?';
    else if (only === 'D') note = 'kime? neye? (ya da Dativ isteyen fiil)';
    else if (only === 'A') note = 'kimi? neyi?';
    else if (only === 'N') note = 'kim? ne?';
    return { phrase, cases: list, label: list.map(c => CASE[c]).join(' / '), note, prep: prep || '', only };
  };

  /** Verb patterns ("auf jemanden warten · auf + Akkusativ") whose preposition occurs near the verb come first. */
  Z.usedPattern = function (pat, words) {
    const have = new Set(words.map(w => w.t.toLowerCase()).flatMap(w => FUSED[w] ? [FUSED[w][0]] : /^(?:da|wo)r?(?=auf|an|über|für|mit|von|nach|um|zu|aus|in|bei|vor|gegen)/.test(w) ? [w.replace(/^(?:da|wo)r?/, '')] : [w]));
    return (pat || []).findIndex(([p]) => { const m = p.match(/(?:·\s*)?(?:^|\s)([a-zäöüß]+) \+ (?:Akkusativ|Dativ|Akk|Dat|Genitiv)/); return m && have.has(m[1]); });
  };

  /** "zu" before an infinitive is not the preposition. */
  Z.zuNote = (words, i, isInfinitive) => words[i].t.toLowerCase() === 'zu' && words[i + 1] && isInfinitive ? 'zu + mastar: “-mek / -mak”' : '';

  const SUB = /^(weil|dass|daß|wenn|ob|obwohl|sobald|als|damit|bevor|nachdem|indem|falls|solange|während|bis|seitdem|sodass)$/;
  const MODAL = /^(können|müssen|sollen|dürfen|wollen|mögen)$/;
  const infinitive = w => w?.pos === 'v' && !w.code && !w.k;
  const finite = w => w?.pos === 'v' && /^(pr|pt|k1|k2)$/.test(w.code);
  const quote = t => '“' + t + '”';
  const bracket = (a, b) => quote(a.t + ' … ' + b.t);
  const span = group => group.map((w, i) => (i ? group[i - 1].i + 1 === w.i ? ' ' : ' … ' : '') + w.t).join('');
  const polite = (words, w, last) => !w.i && /^(könnte|würde|dürfte|hätte)(st|n|t)?$/.test(w.low) &&
    /\?/.test(last.gap) && /^(du|Sie|ihr|ich|wir)$/.test(words[1]?.t);

  // Use the exact links visible on the words. Select by usefulness, then order
  // the result by expression, word order, case and tense.
  Z.explain = async function (d, text) {
    const { lines, heads } = Z.analyse(d, [text]), notes = [], links = [];
    const words = lines[0].map((w, i) => {
      const [id, code] = w.c[0] || [], [lemma, cls] = heads[id] || ['', ''], t = text.slice(w.a, w.b);
      const gap = text.slice(w.b, lines[0][i + 1]?.a);
      for (const l of w.l || []) if (l.p[0][1] === i) links.push(l);
      return { ...w, i, t, low:t.toLowerCase(), code, lemma, cls, pos:cls[0], gap, end:/[,;:.!?]/.test(gap) };
    });
    const add = (order, rank, label, body) => notes.push({ order, rank, label, body });
    const covered = new Set();
    for (const l of links) {
      const a = l.p.map(([, i]) => words[i]), form = span(a), shown = quote(form);
      if (l.k === 'phrase' || l.k === 'pair') {
        // A phrase may borrow a verb ID. Its gloss is not the meaning of the phrase.
        const h = heads[l.id], same = h?.[0] === l.t && h[3] === 't';
        const neg = l.k === 'phrase' && words.slice(a[0].i, a.at(-1).i).find(w =>
          /^kein(e[nmrs]?)?$/.test(w.low) && !w.end && a.includes(words[w.i + 1]) && !a.includes(w));
        if (neg) {
          add(0, 79, 'Kalıp', quote(span([...a, neg].sort((x, y) => x.i - y.i))) + ' → ' + l.t + ' · “' + neg.t + '” ile olumsuz kurulmuş.');
          continue;
        }
        const embedded = /^kein(e[nmrs]?)?$/.test(a[0].low) && words.some(w => finite(w) && !a.includes(w));
        const gloss = !embedded && (l.g || same && h[4]?.split(';')[0]);
        const title = form.toLowerCase() === l.t.toLowerCase() ? '' : ' → ' + l.t;
        if (gloss || title) add(0, 72, l.k === 'pair' ? 'İkili yapı' : 'Kalıp', shown + title + (gloss ? ' · ' + gloss : ''));
      } else if (l.k === 'verb') {
        add(0, 90, l.t.startsWith('sich ') ? 'Dönüşlü fiil' : 'Ayrılabilir fiil', l.t + ' → ' + shown);
      } else if (l.k === 'pattern') {
        add(0, 82, 'Edatlı kalıp', shown + ' → ' + l.t + ' (' + l.n + ')');
        for (const w of a) if (PREPS[w.low] || FUSED[w.low]) covered.add(w.i);
      } else if (l.k === 'tense') {
        if (l.n === 'Passiv') {
          const tense = a.some(w => w.low === 'worden') ? a.some(w => /^war/.test(w.low)) ? 'Passiv Plusquamperfekt' : 'Passiv Perfekt' :
            a.some(w => /^wurde/.test(w.low)) ? 'Passiv, Präteritum' : 'Passiv';
          add(3, 99, 'Edilgen çatı', shown + ' (' + tense + ') · ' + l.t + ' · İşi yapan değil, yapılan iş öne çıkıyor.');
        } else if (l.n === 'Konjunktiv II') {
          const past = a.some(w => /^(hätte|wäre)/.test(w.low));
          const why = polite(words, a[0], a.at(-1)) ? 'Kibar bir rica olabilir.' : past ? 'Geçmişteki bir varsayımı anlatır.' : 'Bir varsayım ya da istek bildirebilir.';
          add(3, 97, 'Dilek / koşul kipi', shown + (past ? ' (geçmiş ' : ' (') + 'Konjunktiv II) · ' + why);
        } else if (l.n === 'Futur') add(3, 94, 'Gelecek zaman', shown + ' (Futur I) · Gelecekten ya da bir tahminden söz edebilir.');
        else add(3, 94, 'Geçmiş zaman', shown + ' (' + l.n + ') · ' + l.t + (l.n === 'Plusquamperfekt' ? ' · Geçmişteki başka bir olaydan önce gerçekleşir.' : ''));
      }
    }

    for (let start = 0, j = 0; j < words.length; j++) {
      if (!words[j].end && j < words.length - 1) continue;
      const clause = words.slice(start, j + 1), last = words[j];
      start = j + 1;
      const sub = clause.find(w => SUB.test(w.low) && w.i < j - 1);
      const final = finite(last) || infinitive(last) && clause.some(w => /^(wir|sie|die|alle)$/.test(w.low) || w.code === 'pl');
      if (sub && final && !clause.some(w => w.i > sub.i && w !== last && finite(w)))
        add(1, 95, 'Yan cümle', bracket(sub, last) + ' (Nebensatz) · ' + quote(sub.t) + ' ile başlayan yan cümlede çekimli fiil ' + quote(last.t) + ' sonda.');
      const modal = clause.find(w => MODAL.test(w.lemma) && w !== last && w.pos === 'v');
      const inf = infinitive(last) && words[j - 1]?.low !== 'zu';
      const k2 = clause.find(w => w.pos === 'v' && (w.code === 'k2' || /^sollte(st|n|t)?$/.test(w.low)) && !/^möchte/.test(w.low));
      if (k2 && !k2.l?.some(l => l.k === 'tense')) {
        const should = k2.lemma === 'sollen';
        const why = polite(words, k2, last) ? 'Kibar bir rica olabilir.' : should ? 'Tavsiye de bildirebilir.' : 'Bir olasılık ya da varsayım bildirebilir.';
        add(3, 92, 'Dilek / koşul kipi', (inf && modal === k2 ? bracket(k2, last) : quote(k2.t)) + ' (Konjunktiv II' + (should ? ' veya Präteritum' : '') + ') · ' + why);
      }
      if (modal && inf && !k2 && !last.l?.some(l => l.n === 'Passiv'))
        add(1, 87, 'Tarz fiili', bracket(modal, last) + ' · ' + (/^möchte/.test(modal.low) ? 'möchten: istemek (kibar)' : modal.lemma) + ' · ana fiil cümle sonunda mastar olarak gelir.');
      if (/^(geöffnet|geschlossen|erledigt|gesperrt|besetzt|verboten|abgeschlossen|verletzt|ausgeschaltet|eingeschaltet)$/.test(last.low)) {
        const sein = clause.find(w => w.lemma === 'sein' && finite(w)), pp = last.c.find(([id, c]) => c === 'pp' && heads[id][1] === 'v');
        if (sein && pp && !last.l?.some(l => l.k === 'tense'))
          add(3, 93, 'Edilgen çatı', quote(span([sein, last])) + ' (' + heads[pp[0]][0] + ') · Sonuç durumunu anlatır; Zustandspassiv olarak okunabilir.');
      }
      const first = clause[0], antecedent = words[first.i - 1];
      if (antecedent?.pos === 'n' && /,/.test(antecedent.gap) && /^(der|die|das|dem|den|denen|dessen|deren|welche[rnms]?)$/.test(first.low) &&
          clause.length > 2 && final && !clause.slice(1, -1).some(finite) && (j === words.length - 1 || /,/.test(last.gap)))
        add(1, 96, 'İlgi cümlesi', bracket(first, last) + ' (Relativsatz) · ' + quote(antecedent.t) + ' kelimesini açıklar; çekimli fiil sonda.');

      const dat = clause.find(w => w.pos === 'v' && /^(helfen|gehören|danken|folgen|gefallen|fehlen|gratulieren|vertrauen|antworten|zuhören|zustimmen|widersprechen|begegnen|schaden|passen|schmecken)$/.test(w.lemma));
      for (const w of clause) {
        const prev = words[w.i - 1], next = words[w.i + 1];
        if (/^[ad]$/.test(w.pos)) {
          if (w.code === 'co' && !w.end && next?.low === 'als' && words[w.i + 2] && !next.end && !finite(words[w.i + 2]))
            add(0, 83, 'Karşılaştırma', quote(w.t + ' ' + next.t) + ' (Komparativ) · ' + w.lemma + ' → ' + w.t + ' · “als” karşılaştırılanı gösterir.');
          if (w.code === 'su' && prev?.low === 'am' && !prev.end && (w.end || !next || next.pos !== 'n'))
            add(0, 83, 'Üstünlük', quote(prev.t + ' ' + w.t) + ' (Superlativ) · ' + w.lemma + ' kelimesinin “en” derecesi.');
        }
        const zu = prev?.low === 'zu' && !prev.end && !prev.k && infinitive(w);
        const fused = w.pos === 'v' && (w.code === 'zu' || infinitive(w) && w.low.length === w.lemma.length + 2 && w.low.replace(/(.+?)zu/, '$1') === w.lemma);
        if ((zu || fused) && (w.end || !next || /^(und|oder|ist|war|hat|habe|fällt|macht)$/.test(next.low)))
          add(1, 86, 'zu + mastar', quote(zu ? prev.t + ' ' + w.t : w.t) + ' → ' + w.lemma + (fused ? ' · “zu” ön ek ile fiil kökü arasına girer.' : ' · “zu” burada mastarın önünde.'));
        if (dat && /^(mir|dir|ihm|ihnen)$/.test(w.low) && (!prev || prev.end || !PREPS[prev.low]) && !clause.some(x => x !== dat && x.pos === 'v' && !/^(haben|sein|werden)$/.test(x.lemma) && !MODAL.test(x.lemma)))
          add(2, 88, 'Dativ alan fiil', dat.lemma + ' + Dativ → ' + quote(w.t));
        if (w.pos !== 'n') continue;
        let k = w.i - 1;
        while (words[k]?.pos === 'a' && !words[k].end && k > first.i) k--;
        const det = words[k], prep = words[k - 1], governed = prep && !prep.end && PREPS[prep.low];
        // The same surface form can also be a plural. Require evidence of singular.
        const weak = w.c.map(([id]) => heads[id]).find(([name, cls]) => cls === 'nm' && /^(Junge|Kollege|Kunde|Zeuge|Experte|Nachbar|Herr|Mensch|Bär|Held|Prinz|Student|Patient|Polizist|Journalist|Tourist|Soldat|Präsident|Elefant|Löwe|Affe|Hase|Jude|Bote|Neffe|.+(?:ist|ant|ent|loge|graf))$/.test(name) && /^(n|en)$/.test(w.t.slice(name.length)) && w.low.startsWith(name.toLowerCase()));
        const singular = det && !det.end && (/^(dem|des|einem|einen|eines|diesem|dieses|meinem|meines|deinem|deines|zum|beim|vom|im|am)$/.test(det.low) ||
          det.low === 'den' && (governed === 'A' || !governed && /^(sehen|kennen|treffen|besuchen|fragen|rufen|suchen|finden|brauchen)$/.test(prep?.lemma)));
        if (weak && singular) add(2, 84, 'n-Deklination', 'der ' + weak[0] + ' → ' + quote(text.slice(det.a, w.b)) + ' · Tekilde Nominativ dışında isme -n veya -en eklenir.');
        const c = Z.nounCase(text, words, w.i, weak && singular ? 'nm' : w.cls, weak && singular ? '' : w.code);
        if (c?.only === 'D' && !c.prep && dat && !governed && (dat.i === k - 1 || dat.i === w.i + 1))
          add(2, 88, 'Dativ alan fiil', dat.lemma + ' + Dativ → ' + quote(c.phrase));
        else if (c?.only && c.only !== 'N' && !(weak && !singular && det?.low === 'den' && !dat && !governed) && !covered.has(w.i + 1 - c.phrase.split(' ').length)) {
          const fusedPrep = FUSED[det?.low];
          const why = fusedPrep ? ' · ' + det.low + ' = ' + fusedPrep.join(' + ') : c.prep && PREPS[c.prep] === 'W' ? ' · “' + c.prep + '” hem Dativ hem Akkusativ alabilir.' : c.prep ? ' · ' + c.note : '';
          add(2, c.prep ? 78 : 62, 'Hâl', quote(c.phrase) + ' → ' + c.label + why);
        }
        if (w.z?.length > 1 && !w.k && w.z.every(id => heads[id]))
          add(0, 45, 'Birleşik kelime', w.t + ' = ' + w.z.map(id => heads[id][0]).join(' + '));
      }
    }
    const main = words.find(w => (finite(w) || infinitive(w) && /^(wir|sie|alle)$/.test(words[w.i - 1]?.low)) && !w.l?.length && !w.k);
    if (main && notes.length < 2 && !notes.some(n => n.order === 3 || n.label === 'Tarz fiili' || n.label === 'Dativ alan fiil'))
      add(1, 20, 'Fiil', quote(main.t) + ' → ' + main.lemma + (main.code === 'pt' ? ' (Präteritum)' : ''));
    const chosen = new Map();
    for (const n of notes.sort((a, b) => b.rank - a.rank)) if (!chosen.has(n.label) && chosen.size < 4) chosen.set(n.label, n);
    return [...chosen.values()].sort((a, b) => a.order - b.order).map(n => n.label + ': ' + n.body);
  };

  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
