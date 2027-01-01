/* Replik: finds, for every word of a German text, the dictionary entry that fits the sentence.
   analyse(D, lines) -> { heads: {id: head}, lines: [[token…]…] }
   token = { a, b, c: [[id, code]…], k?: [line, index] (other half of a separable verb), h?: phrase id, z?: [part ids], f?: 'n' name | 'f' filler | 'd' digits }
   A word that is only understood through its parts (Klausurenphase, rumschweben) gets an id of its own: "+<part ids>|<word>|<class>[|<affix>]". */
(function (Z) {
  'use strict';

  const WORD = /(?<![\p{L}.])(?:z\.\s?B|d\.\s?h|u\.\s?a|v\.\s?a|s\.\s?o|o\.\s?ä|z\.\s?T|i\.\s?d\.\s?R)\.|[\p{L}\p{M}\p{N}]+(?:['’\-][\p{L}\p{M}\p{N}]+)*(?:(?<=[\p{L}\p{M}]{3})[:*_\/]innen?(?![\p{L}\p{M}\p{N}]))?/giu;
  const FILLER = /^(?:ä+h*m*|ö+h+m*|e+h+m*|h+m+|m+h+m*|hm+|mhm|aha|ähm|ehm)$/i;
  const PARTICLES = new Set(('ab an auf aus bei da dabei dar daran davon dazu durch ein empor entgegen entlang fehl fern fest fort frei gegenüber gleich heim her herab heran herauf heraus herbei herein herüber herum herunter hervor hin hinab hinauf hinaus hinein hinüber hinunter hinzu hoch kennen spazieren klar los mit nach nieder preis raus rein rüber rum runter statt stehen teil über um unter vor voran voraus vorbei vorher vorüber wach weg weiter wieder zu zurecht zurück zusammen zuvor').split(' '));
  // go with almost any verb, so dictionaries miss many of them: rumschweben, reinpacken, wegklicken
  const FREE = { rum: 'etrafta', herum: 'etrafta', rein: 'içeri', hinein: 'içeri', herein: 'içeri', raus: 'dışarı', heraus: 'dışarı', hinaus: 'dışarı', rauf: 'yukarı', runter: 'aşağı', rüber: 'öbür tarafa', ran: 'yanına', dran: 'ona', drauf: 'üstüne', weg: 'uzağa', los: 'hemen', mit: 'birlikte', zusammen: 'birlikte', weiter: 'devam ederek', zurück: 'geri', vorbei: 'yanından' };
  // extra prefixes accepted inside one-word prefixed verbs & zu-infinitives (umstöpseln, umzustöpseln, drauflegen, hochzuladen)
  const VERB_PRE = {
    ...FREE,
    herauf: 'yukarı', hinauf: 'yukarı', herunter: 'aşağı', hinunter: 'aşağı', herüber: 'öbür tarafa', hinüber: 'öbür tarafa', heran: 'yanına',
    herab: 'aşağı', hinab: 'aşağı', hervor: 'ortaya', herbei: 'buraya', hinzu: 'ek olarak',
    drin: 'içinde', drüber: 'üzerinden', drunter: 'altına', drauflos: 'doğrudan',
    dabei: 'yanında', daran: 'ona', davon: 'ondan', dazu: 'buna', dahin: 'oraya', daher: 'oradan', dazwischen: 'araya',
    ab: 'ayırarak', an: 'başlayarak', auf: 'açarak', aus: 'dışarı', bei: 'yanına', ein: 'içeri', um: 'değiştirerek',
    hoch: 'yukarı', nach: 'sonradan', vor: 'önceden', durch: 'baştan sona', über: 'aşırı', unter: 'altında',
    wieder: 'tekrar', fest: 'sıkıca', frei: 'serbestçe', klar: 'net', fertig: 'bitirerek', kaputt: 'bozarak',
    hinterher: 'peşinden', auseinander: 'ayrı', durcheinander: 'karışık', nebeneinander: 'yan yana', hintereinander: 'arka arkaya',
    aufeinander: 'birbirine', übereinander: 'üst üste', beieinander: 'yan yana', aneinander: 'birbirine', voneinander: 'birbirinden',
    zueinander: 'birbirine', miteinander: 'birlikte', untereinander: 'aralarında', gegeneinander: 'karşı karşıya',
    entgegen: 'karşı', voran: 'ileri', voraus: 'önceden', vorüber: 'yanından', gegenüber: 'karşısında',
    aufrecht: 'dik', zurecht: 'yerli yerine', überein: 'uyumlu',
    bereit: 'hazır', sicher: 'güvenli', heim: 'eve', nieder: 'aşağı', empor: 'yukarı', fern: 'uzak', wach: 'uyanık', gleich: 'eşit', preis: 'açığa'
  };
  const VERB_PRE_KEYS = Object.keys(VERB_PRE).sort((a, b) => b.length - a.length);
  const ADV_TR = { mitten: 'ortada', vorn: 'önde', dran: 'yanında', weg: 'uzağa', durch: 'içinden', rum: 'etrafta', herum: 'etrafta', drin: 'içinde', drauf: 'üstünde', drüber: 'üstünde', drunter: 'altında', drein: 'içine', draus: 'dışından', einwärts: 'içeri doğru', auswärts: 'dışarı doğru' };
  const COLLOQ_PRE = {
    raus: ['heraus', 'hinaus'], rein: ['herein', 'hinein'], runter: ['herunter', 'hinunter'],
    rauf: ['herauf', 'hinauf'], rüber: ['herüber', 'hinüber'], rum: ['herum'],
    ran: ['heran'], dran: ['daran'], drauf: ['darauf'], drin: ['darin'],
    drüber: ['darüber'], drunter: ['darunter']
  };
  // first parts that mean something else than the word alone: Lieblingsfarbe, Hauptproblem
  const FRONT = { Liebling: 'en sevilen', Haupt: 'ana', Grund: 'temel', Riese: 'dev' };
  // grammatical meaning of productive affixes that have no standalone dictionary entry
  const AFFIX_TR = {
    'un-': 'olumsuz (değil)', 'ultra-': 'aşırı', 'anti-': 'karşı', 'pseudo-': 'sözde',
    'hyper-': 'aşırı', 'semi-': 'yarı', 'multi-': 'çoklu', 'cyber-': 'siber', 'elektro-': 'elektrikli',
    '-heit': 'durum / nitelik', '-keit': 'durum / nitelik', '-igkeit': 'durum / nitelik',
    '-barkeit': '-ebilirlik', '-ung': 'eylem / süreç', '-schaft': 'durum / topluluk', '-tum': 'durum / alan',
    '-bar': '-ebilir', '-lich': '-sal / -ce', '-haft': '-msı / gibi',
    '-ig': '-li / -lı', '-isch': '-sal / -ce', '-los': '-sız / olmadan', '-voll': 'dolu / -li',
    '-mäßig': '-e göre / açısından', '-artig': 'gibi / benzeri', '-förmig': 'şeklinde / biçimli',
    '-weise': 'olarak / halinde', '-wärts': 'doğru / yönünde', '-fach': 'kat / kez', '-mal': 'kez / defa'
  };
  const PROD_PRE = ['un', 'ultra', 'anti', 'pseudo', 'hyper', 'semi', 'multi', 'cyber', 'elektro'];
  // Case-sensitive SI units & standard German abbreviations -> real dictionary headwords
  const UNIT_MAP = {
    km: 'Kilometer', cm: 'Zentimeter', mm: 'Millimeter',
    kg: 'Kilogramm', mg: 'Milligramm', ml: 'Milliliter', dl: 'Deziliter', cl: 'Zentiliter',
    kW: 'Kilowatt', kWh: 'Kilowattstunde', MW: 'Megawatt', GW: 'Gigawatt',
    ms: 'Millisekunde', µm: 'Mikrometer', μm: 'Mikrometer', nm: 'Nanometer',
    kB: 'Kilobyte', KB: 'Kilobyte', MB: 'Megabyte',
    exkl: 'exklusive', Sek: 'Sekunde', Abb: 'Abbildung', Aufl: 'Auflage', Jh: 'Jahrhundert'
  };
  const DOT_ABBR = { Abs: 'Absatz', Bd: 'Band', sog: 'sogenannt', max: 'maximal', min: 'minimal', Mio: 'Mio.', Mrd: 'Mrd.' };
  const UNIT_SYM = new Set(['kHz', 'MWh', 'GWh', 'TWh', 'Gbit', 'Mbit', 'kbit', 'dB', 'mA', 'mV', 'kV', 'hPa', 'mmol', 'µg', 'μg', 'mbar', 'kcal', 'kJ']);
  const ADV_SPATIAL = ['zwischen', 'draußen', 'drinnen', 'mitten', 'hinten', 'vorne', 'unten', 'innen', 'außen', 'oben', 'vorn', 'rund'];
  const ADV_DIR = new Set(['herunter', 'hinunter', 'drinnen', 'drunter', 'herüber', 'hinüber', 'drüber', 'herauf', 'hinauf', 'heraus', 'hinaus', 'herein', 'hinein', 'herum', 'drauf', 'drein', 'draus', 'durch', 'herab', 'hinab', 'über', 'unter', 'drin', 'dran', 'drum', 'weg', 'rum', 'auf', 'hin', 'her', 'vor', 'ab']);
  const ADV_PREP = new Set(['zwischen', 'hinter', 'neben', 'durch', 'gegen', 'unter', 'über', 'auf', 'aus', 'bei', 'mit', 'von', 'an', 'zu']);
  const CLITIC_BASE = /^(?:weil|wenn|wie|ob|dass|wo|was|wer|du|wir|ihr|man|mir|dir|ihm|uns|euch)$/i;
  const INSEP_PP = /^(?:be|ver|er|ent|zer|emp|ge|miss|unter|über|hinter|wider|durch|um)|iert$/i;
  const CLAUSE = new Set('und oder aber denn sondern weil dass ob wenn als bevor nachdem obwohl damit äh ähm ehm'.split(' '));
  const ARTICLE = /^(?:der|die|das|dem|den|des|ein|eine|einen|einem|einer|eines|ne|nen|nem|ner|im|am|zum|zur|vom|beim|ins|(?:kein|mein|dein|sein|ihr|unser|euer|eur|dies|jed|welch|manch|solch)\w*)$/i;
  const LEXICAL = /^(?:bekannt|unbekannt|geboren|verwandt|gewandt|begabt|geeignet|verlogen|beschissen|schlicht|bescheiden|verschieden|gelassen|geschickt|erwachsen)$/i;
  const BECOME = /^(?:gelegen|gefallen|verschwunden|gerissen|vergangen|abgefahren|umgekehrt|ausgestorben)$/i;   // ist verschwunden: the verb
  const STATE = /^(?:bin|bist|ist|sind|seid|sei|war|warst|waren|wart|wäre|wären|wird|wirst|werde|werden|wurde|wurden|bleibt|blieb|bleiben|sehr|ganz|finde|findet|finden|fand|macht|machen|gemacht)$/i;
  // Fused du in conversational subtitles. Keep the displayed surface and offsets intact.
  const DU = new Set('haste biste kannste willste darfste sollste machste kommste gehste siehste weißte kriegste brauchste findeste meinste verstehste sagste glaubste hörste kennste'.split(' '));
  const AUX = new Set('hab habe hast hat haben habt hatte hattest hatten hattet bin bist ist sind seid war warst waren wart werde wirst wird werden werdet wurde wurden wurdest würde würden wäre wären hätte hätten sein worden'.split(' '));
  const FORMAL = /^(?:Sie|Ihnen|Ihr|Ihre|Ihrem|Ihren|Ihrer|Ihres)$/;
  const POSS = /^(?:sein|ihr|mein|dein|unser|euer)$/i;

  Z.words = function (text) {
    const out = [];
    for (const m of text.matchAll(WORD)) out.push({ a: m.index, b: m.index + m[0].length, t: m[0] });
    return out;
  };

  /** after "Herr" and "Frau" these are titles, everything else is a name */
  const TITLE = /(?:doktor|professor|präsident|minister|kanzler|direktor|lehrer|kommissar|pfarrer|nachbar|meister|kolleg|oberst|kapitän|vorsitzend|anwalt|abgeordnet|inspektor|general|hauptmann|leutnant|botschafter|ober|rat|rätin)(?:in|en|er|e|n)?$/i;

  const sameSpell = (a, b) => a.toLowerCase().replace(/ß/g, 'ss') === b.toLowerCase().replace(/ß/g, 'ss');

  /** reverse the last German umlaut in a stem: Ärzt -> Arzt, Sätz -> Satz, Bäuer -> Bauer, Häus -> Haus */
  function unumlaut(s) {
    const out = [];
    const low = s.toLowerCase();
    const pairs = [['äu', 'au'], ['ä', 'a'], ['ö', 'o'], ['ü', 'u']];
    for (const [u, b] of pairs) {
      const i = low.lastIndexOf(u);
      if (i < 0) continue;
      const rep = s[i] === s[i].toUpperCase() && s[i] !== s[i].toLowerCase() ? b[0].toUpperCase() + b.slice(1) : b;
      const cand = s.slice(0, i) + rep + s.slice(i + u.length);
      if (!out.includes(cand)) out.push(cand);
    }
    return out;
  }

  /** pick best exact noun hit for a stem (used for gender-inclusive & female -in/-innen) */
  function pickPersonNoun(D, forms) {
    let best = null, bestScore = -1e9;
    for (const s of forms) {
      if (s.length < 3) continue;
      for (const [id, code] of D.forms(s)) {
        if (code) continue;
        const h = D.head(id);
        if (h[1][0] !== 'n' || !sameSpell(h[0], s)) continue;
        let sc = (h[1].includes('m') ? 30 : h[1] === 'n' ? 10 : 0) + (h[3] === 't' ? 20 : h[3] === 'e' ? 5 : -20) - Math.log10(1 + (h[2] || 60000)) * 5;
        if (s.endsWith('e') && h[1].includes('m')) sc += 4;                        // Kollege (nm) beats Kolleg (nn)
        if (sc > bestScore) { bestScore = sc; best = id; }
      }
    }
    return best;
  }

  /** inflected Partizip I / Partizip II / adjective / comparative / superlative -> { list?, made? } */
  function inflectedAdjOrPart(D, t) {
    if (t.length < 6) return null;
    const low = t.toLowerCase();
    const verbHit = s => {
      const tries = [s];
      for (const p in COLLOQ_PRE) if (s.startsWith(p) && s.length > p.length + 3) for (const std of COLLOQ_PRE[p]) tries.push(std + s.slice(p.length));
      for (const x of tries) {
        const hits = D.forms(x).filter(([id, c]) => {
          const h = D.head(id);
          if (h[1] !== 'v') return false;
          return c === 'pp' || ((c === 'pr' || !c) && /(?:t|en)$/.test(x) && INSEP_PP.test(x));
        });
        if (hits.length) return hits.map(([id]) => [id, 'pp']);
      }
      return null;
    };
    const part1 = s => {
      if (!s.endsWith('nd') || s.length < 5) return null;
      const inf = s.slice(0, -1);
      const hits = D.forms(inf).filter(([id, c]) => !c && D.head(id)[1] === 'v' && sameSpell(D.head(id)[0], inf));
      if (hits.length) return { list: hits.map(([id]) => [id, 'pa']) };
      for (const p in COLLOQ_PRE) if (inf.startsWith(p) && inf.length > p.length + 3) {
        for (const std of COLLOQ_PRE[p]) {
          const sh = D.forms(std + inf.slice(p.length)).filter(([id, c]) => !c && D.head(id)[1] === 'v');
          if (sh.length) return { list: sh.map(([id]) => [id, 'pa']) };
        }
      }
      const pv = prefixed(D, inf);
      if (pv) return { made: { parts: pv.ids, title: pv.w, cls: 'v', code: 'pa' } };
      return null;
    };
    const adjHit = s => {
      if (s.length < 3) return null;
      const hits = D.forms(s).filter(([id, c]) => !c && D.head(id)[1][0] === 'a' && sameSpell(D.head(id)[0], s));
      if (hits.length) return hits.map(([id]) => [id, '']);
      if (/[bcdfghjklmnpqrstvwxz][lr]$/.test(s)) {
        const unsync = s.slice(0, -1) + 'e' + s.slice(-1);
        const uh = D.forms(unsync).filter(([id, c]) => !c && D.head(id)[1][0] === 'a' && sameSpell(D.head(id)[0], unsync));
        if (uh.length) return uh.map(([id]) => [id, '']);
      }
      return null;
    };

    // 1. Plain adjective inflection (-e, -en, -er, -es, -em) on adjective, Partizip II, or Partizip I
    const m = /^(.{4,}?)(en|er|es|em|e)$/.exec(low);
    if (m) {
      const stem = m[1];
      const a = adjHit(stem);
      if (a) return { list: a };
      const v = verbHit(stem);
      if (v) return { list: v };
      const p1 = part1(stem);
      if (p1) return p1;
      const pv = prefixed(D, stem);
      if (pv && pv.code === 'pp') return { made: { parts: pv.ids, title: pv.w, cls: 'v', code: 'pp' } };
    }

    // 2. Superlative (-ste/-sten/-ster/-stes/-stem/-este/...) and comparative (-ere/-eren/-erer/-eres/-erem/-er)
    for (const [re, code] of [
      [/^(.{3,}?)(?:e?st)(?:en|er|es|em|e)?$/, 'su'],
      [/^(.{3,}?)er(?:en|er|es|em|e)?$/, 'co']
    ]) {
      const gm = re.exec(low);
      if (!gm) continue;
      const base = gm[1];
      const cands = [base, base + 'e', ...unumlaut(base), ...unumlaut(base).map(x => x + 'e')];
      for (const s of cands) {
        if (s.length < 3) continue;
        const a = adjHit(s);
        if (a) return { list: a.map(([id]) => [id, code]) };
        const p1 = part1(s);
        if (p1) return p1;
        const v = verbHit(s);
        if (v) return { list: v };
      }
    }
    return null;
  }

  /** productive diminutive -chen / -lein (Sätzchen -> Satz, Handychen -> Handy, Schokoriegelchen -> Schoko + Riegel) */
  function diminutive(D, t) {
    const m = /^([\p{L}\p{M}]{3,}?)(chen|lein)(s)?$/iu.exec(t);
    if (!m) return null;
    const stem = m[1], bases = [stem, ...unumlaut(stem)];
    for (const b of bases) {
      const cands = [b, b + 'e', b + 'en', b + 'n'];
      if (b.endsWith('s')) cands.push(b.slice(0, -1) + 'ß', b.slice(0, -1) + 'ße');
      for (const s of cands) {
        if (s.length < 3) continue;
        const hits = D.forms(s).filter(([id, c]) => !c && D.head(id)[1][0] === 'n' && sameSpell(D.head(id)[0], s));
        if (hits.length) return { list: hits.map(([id]) => [id, 'di']) };
      }
    }
    if (stem.length > 6) {
      for (const b of bases) {
        const cmp = compound(D, b[0].toUpperCase() + b.slice(1));
        if (cmp) {
          const h = D.head(cmp.ids[cmp.ids.length - 1]);
          return { made: { parts: cmp.ids, title: b[0].toUpperCase() + b.slice(1, cmp.at).toLowerCase() + h[0].toLowerCase(), cls: h[1], code: 'di' } };
        }
      }
    }
    return null;
  }

  /** productive female -in / -innen (Streamerinnen -> Streamer, Ärztin -> Arzt, Softwareentwicklerin -> Software + Entwickler) */
  function femaleIn(D, t) {
    const m = /^([\p{L}\p{M}]{3,}?)(innen|in)$/iu.exec(t);
    if (!m) return null;
    const stem = m[1], isPl = m[2].length === 5;
    const bases = [stem, stem + 'e', ...unumlaut(stem), ...unumlaut(stem).map(x => x + 'e')];
    const id = pickPersonNoun(D, bases);
    if (id != null) return { list: [[id, isPl ? 'pl' : '']] };
    if (stem.length > 6) {
      const cmp = compound(D, stem[0].toUpperCase() + stem.slice(1));
      if (cmp) {
        const h = D.head(cmp.ids[cmp.ids.length - 1]);
        return { made: { parts: cmp.ids, title: stem[0].toUpperCase() + stem.slice(1, cmp.at).toLowerCase() + h[0].toLowerCase() + 'in', cls: 'nf', code: isPl ? 'pl' : '' } };
      }
    }
    return null;
  }

  /** pick the best adverb/preposition/particle/pronoun dict id for a spatial/directional word (never adjective false friends like weg/a or durch/a) */
  function advId(D, s) {
    const all = D.forms(s).filter(([id, c]) => !c && 'drqp'.includes(D.head(id)[1][0]));
    if (!all.length) return null;
    const exact = all.filter(([id]) => sameSpell(D.head(id)[0], s));
    const pool = exact.length ? exact : all;
    pool.sort((a, b) => {
      const ha = D.head(a[0]), hb = D.head(b[0]);
      return (hb[3] === 't' ? 1 : 0) - (ha[3] === 't' ? 1 : 0) || (ha[2] || 9e5) - (hb[2] || 9e5);
    });
    return pool[0][0];
  }

  /** compound directional/locative adverbs (zwischendrin, untendrunter, hintendran, vorneweg, untendurch, mittendurch, obendrüber, hintenrum, vornedran, ...einander) */
  function compoundAdverb(D, t) {
    const low = t.toLowerCase();
    if (low.length < 7) return null;
    if (low.endsWith('einander')) {
      const pre = low.slice(0, -8);
      if (ADV_PREP.has(pre)) {
        const ia = advId(D, pre), ib = advId(D, 'einander');
        if (ia != null && ib != null) return { made: { parts: [ia, ib], title: low, cls: 'd', code: '' } };
      }
    }
    for (const a of ADV_SPATIAL) {
      if (!low.startsWith(a)) continue;
      const b = low.slice(a.length);
      if (b && b !== a && ADV_DIR.has(b)) {
        const ia = advId(D, a), ib = advId(D, b);
        if (ia != null && ib != null) return { made: { parts: [ia, ib], title: low, cls: 'd', code: '' } };
      }
    }
    return null;
  }

  const SUFX_RE = [
    [/^(.{3,}?)(los|voll|m[äa]ßig|mässig|artig|förmig)(?:en|er|es|em|e)?$/, ''],
    [/^(.{3,}?)(los|voll|m[äa]ßig|mässig|artig|förmig)er(?:en|er|es|em|e)$/, 'co'],
    [/^(.{3,}?)(los|voll|m[äa]ßig|mässig|artig|förmig)e?st(?:en|er|es|em|e)$/, 'su']
  ];
  const ADJ_SUF_RE = [
    [/^(.{3,}?)(bar|lich|haft|isch|ig)(?:en|er|es|em|e)?$/, ''],
    [/^(.{3,}?)(bar|lich|haft|isch|ig)er(?:en|er|es|em|e)$/, 'co'],
    [/^(.{3,}?)(bar|lich|haft|isch|ig)e?st(?:en|er|es|em|e)$/, 'su']
  ];
  const fbByDict = new WeakMap();

  /** strip optional German adjective inflection / comparative / superlative using precompiled regex list */
  function stripAdjInfl(low, list) {
    for (const [re, code] of list) {
      const m = re.exec(low);
      if (m) return { stem: m[1], suf: m[2], code };
    }
    return null;
  }

  /** find best real dictionary noun base for a stem (with German Fugenelemente and optional compound noun fallback) */
  function nounBase(D, stem, allowCompound) {
    let best = null, bestSc = -1e9;
    for (const l of LINK) {
      if (l && !stem.endsWith(l)) continue;
      const st = l ? stem.slice(0, -l.length) : stem;
      if (st.length < 3) continue;
      const tries = l ? [st] : [st, st + 'e'];
      for (let ti = 0; ti < tries.length; ti++) {
        const s = tries[ti];
        for (const [id, c] of D.forms(s)) {
          if (c) continue;
          const h = D.head(id);
          if (h[1][0] !== 'n' || h[0].length < 3 || !sameSpell(h[0], s) || (h[3] !== 't' && !h[2])) continue;
          const sc = (h[3] === 't' ? 20 : 5) - Math.log10(1 + (h[2] || 60000)) * 4 - (l ? 1.5 : 0) - ti * 2;
          if (sc > bestSc) { bestSc = sc; best = [id]; }
        }
      }
    }
    if (best) return best;
    if (allowCompound && stem.length > 6) {
      for (const l of ['', 's', 'es', 'n', 'en']) {
        if (l && !stem.endsWith(l)) continue;
        const st = l ? stem.slice(0, -l.length) : stem;
        if (st.length < 6) continue;
        const cmp = compound(D, st[0].toUpperCase() + st.slice(1), { noun: true, adj: false });
        if (cmp) return cmp.ids;
      }
    }
    return null;
  }

  /** find numeral / quantifier / quantity-noun base for -fach and -mal */
  function quantBase(D, stem) {
    let best = null, bestSc = -1e9;
    for (const l of ['', 'n', 'en']) {
      if (l && !stem.endsWith(l)) continue;
      const st = l ? stem.slice(0, -l.length) : stem;
      if (st.length < 3) continue;
      for (const [id, c] of D.forms(st)) {
        if (c) continue;
        const h = D.head(id), p = h[1][0];
        if (!sameSpell(h[0], st)) continue;
        if (p === 'u' || (p === 'a' && /^(?:viel|mehr|mannig|dutzend|manch|etlich|einig|ein)$/i.test(h[0])) || (p === 'n' && /^(?:Million|Milliarde|Dutzend|Hundert|Tausend)$/i.test(h[0]))) {
          const sc = (h[3] === 't' ? 20 : 5) + (p === 'u' ? 4 : 0) - Math.log10(1 + (h[2] || 60000)) * 3;
          if (sc > bestSc) { bestSc = sc; best = [id]; }
        }
      }
    }
    return best;
  }

  /** productive adjective/adverb suffixoids (-los, -voll, -mäßig, -artig, -förmig, -weise, -wärts, -fach, -mal) — run before compound() so artig/weise/lose/mäßig never hijack meaning */
  function deriveSuffixoid(D, t) {
    const low = t.toLowerCase();
    if (low.length < 6) return null;

    // 1. -wärts (stadteinwärts -> Stadt + einwärts; himmelwärts -> Himmel + -wärts)
    if (low.endsWith('wärts')) {
      const md = /^(.{3,}?)(ein|aus|auf|ab|vor|rück|seit)wärts$/.exec(low);
      if (md) {
        const base = nounBase(D, md[1], false), dir = advId(D, md[2] + 'wärts');
        if (base && dir != null) return { made: { parts: [...base, dir], title: low, cls: 'd', code: '' } };
      }
      const mw = /^(.{3,}?)wärts$/.exec(low);
      if (mw) {
        const st = mw[1];
        let base = nounBase(D, st, false);
        if (!base && /^(?:ost|west|nord|süd)$/.test(st)) base = nounBase(D, st + 'en', false);
        if (!base) { const aid = advId(D, st); if (aid != null) base = [aid]; }
        if (base) return { made: { parts: base, title: low, cls: 'd', code: '', affix: '-wärts' } };
      }
    }

    // 2. -weise (monatsweise, schrittweise, glücklicherweise, strassenweise)
    const mw = /^(.{3,}?)weise([nrsm])?$/.exec(low);
    if (mw) {
      const stem = mw[1], infl = !!mw[2];
      let base = nounBase(D, stem, true);
      if (!base && stem.endsWith('er') && stem.length >= 6) {
        const adj = stem.slice(0, -2);
        const ah = D.forms(adj).find(([id, c]) => !c && D.head(id)[1][0] === 'a' && sameSpell(D.head(id)[0], adj));
        if (ah) base = [ah[0]];
      }
      if (base) return { made: { parts: base, title: stem + 'weise', cls: infl ? 'a' : 'd', code: '', affix: '-weise' } };
    }

    // 3. -los, -voll, -mäßig / -mässig, -artig, -förmig
    const ms = stripAdjInfl(low, SUFX_RE);
    if (ms) {
      const normSuf = ms.suf === 'mässig' || ms.suf === 'maßig' ? 'mäßig' : ms.suf;
      let base = nounBase(D, ms.stem, true);
      if (!base && (normSuf === 'mäßig' || normSuf === 'artig' || normSuf === 'voll')) {
        const ah = D.forms(ms.stem).find(([id, c]) => !c && D.head(id)[1][0] === 'a' && sameSpell(D.head(id)[0], ms.stem));
        if (ah) base = [ah[0]];
      }
      if (base) return { made: { parts: base, title: ms.stem + normSuf, cls: 'a', code: ms.code, affix: '-' + normSuf } };
    }

    // 4. -fach (dreifache, vielfach, zigfach, millionenfache)
    const mf = /^(.{3,}?)fach(?:en|er|es|em|e)?$/.exec(low);
    if (mf) {
      const base = quantBase(D, mf[1]);
      if (base) return { made: { parts: base, title: mf[1] + 'fach', cls: 'a', code: '', affix: '-fach' } };
    }

    // 5. -mal (tausendmal, millionenmal, dutzendmal, zigmal)
    if (low.endsWith('mal')) {
      const mm = /^(.{3,}?)mal$/.exec(low);
      if (mm) {
        const base = quantBase(D, mm[1]);
        if (base) return { made: { parts: base, title: low, cls: 'd', code: '', affix: '-mal' } };
      }
    }
    return null;
  }

  /** productive adjective suffixes (-bar, -lich, -haft, -ig, -isch) with umlaut reversal & syncope restoration */
  function deriveAdjSuffix(D, low) {
    if (low.length < 6) return null;
    const m = stripAdjInfl(low, ADJ_SUF_RE);
    if (!m) return null;
    const { stem, suf, code } = m;
    if (suf === 'bar') {
      if (stem.length < 4) return null;
      for (const inf of [stem + 'en', stem + 'n']) {
        const vh = D.forms(inf).find(([id, c]) => !c && D.head(id)[1] === 'v' && sameSpell(D.head(id)[0], inf));
        if (vh) return { made: { parts: [vh[0]], title: stem + 'bar', cls: 'a', code, affix: '-bar' } };
      }
      return null;
    }
    if (suf === 'lich' || suf === 'haft') {
      if (stem.length < 4) return null;
      for (const s of [stem, ...unumlaut(stem)]) {
        const bh = D.forms(s).find(([id, c]) => !c && 'na'.includes(D.head(id)[1][0]) && sameSpell(D.head(id)[0], s));
        if (bh) return { made: { parts: [bh[0]], title: stem + suf, cls: 'a', code, affix: '-' + suf } };
      }
      return null;
    }
    // -ig / -isch: require real dictionary noun (or frequent place name for -isch) so gibberish never matches
    const stems = [stem, ...unumlaut(stem)];
    const cands = [];
    const push = s => { if (s.length >= 3 && !cands.includes(s)) cands.push(s); };
    for (const s of stems) push(s);
    for (const s of stems) push(s + 'e');
    for (const s of stems) if (/[bcdfghjklmnpqrstvwxz][lrn]$/.test(s)) push(s.slice(0, -1) + 'e' + s.slice(-1));
    if (suf === 'ig') {
      for (const s of stems) if (s.length >= 4) { push(s + 'en'); push(s + 'i'); }
    } else {
      for (const s of stems) if (s.length >= 4) { push(s + 'ie'); push(s + 'ik'); push(s + 'en'); push(s + 'ien'); }
    }
    let best = null, bestSc = -1e9;
    for (let ci = 0; ci < cands.length; ci++) {
      const s = cands[ci];
      for (const [id, c] of D.forms(s)) {
        if (c) continue;
        const h = D.head(id), p = h[1][0];
        if (!sameSpell(h[0], s) || h[0].length < 3 || (h[3] !== 't' && h[3] !== 'e' && !h[2])) continue;
        const ok = p === 'n' || (suf === 'isch' && h[1] === 'e' && h[2] > 0 && s.length >= 4);
        if (!ok) continue;
        const sc = (h[3] === 't' ? 20 : 5) - Math.log10(1 + (h[2] || 60000)) * 4 - ci * 1.5;
        if (sc > bestSc) { bestSc = sc; best = id; }
      }
    }
    if (best != null) return { made: { parts: [best], title: stem + suf, cls: 'a', code, affix: '-' + suf } };
    return null;
  }

  /** productive prefix/suffix derivation from real dictionary entries (unnormal, Entspanntheit, Umsetzbarkeit, Ultraleicht, knorpeligen, bäuerische) */
  function derive(D, t, allowNoun, allowAdj) {
    const low = t.toLowerCase(), cap = /^\p{Lu}/u.test(t);
    const canAdj = allowAdj !== undefined ? allowAdj : !cap;
    // 1. Productive non-dictionary prefixes (un-, ultra-, anti-, pseudo-, hyper-, semi-, multi-, cyber-, elektro-)
    for (const pre of PROD_PRE) {
      if (!low.startsWith(pre) || low.length < pre.length + 4) continue;
      const rest = t.slice(pre.length);
      const rlow = rest.toLowerCase();
      // Try exact noun (when capitalized/allowed) or adjective/participle
      let hits = D.forms(rest);
      const nounHit = allowNoun && hits.find(([id, c]) => D.head(id)[1][0] === 'n' && (!c || c === 'pl' || c === 'ge'));
      const adjHit = hits.find(([id]) => D.head(id)[1][0] === 'a');
      if (adjHit && (!cap || !nounHit)) {
        const h = D.head(adjHit[0]);
        return { made: { parts: [adjHit[0]], title: pre + h[0].toLowerCase(), cls: 'a', code: adjHit[1], affix: pre + '-' } };
      }
      if (nounHit) {
        const h = D.head(nounHit[0]);
        return { made: { parts: [nounHit[0]], title: pre[0].toUpperCase() + pre.slice(1) + h[0].toLowerCase(), cls: h[1], code: nounHit[1], affix: pre + '-' } };
      }
      const inf = inflectedAdjOrPart(D, rlow);
      if (inf && inf.list && inf.list.length) {
        const [id, code] = inf.list[0], h = D.head(id);
        const cls = h[1][0] === 'v' ? 'a' : h[1];
        const title = pre + (h[1][0] === 'v' ? rlow.replace(/(?:en|er|es|em|e)$/, '') : h[0].toLowerCase());
        return { made: { parts: [id], title, cls, code, affix: pre + '-' } };
      }
      const sub = deriveSuffixoid(D, rest) || derive(D, rest, allowNoun, canAdj);
      if (sub && sub.made) {
        return { made: { parts: sub.made.parts, title: (sub.made.cls[0] === 'n' ? pre[0].toUpperCase() + pre.slice(1) : pre) + sub.made.title.toLowerCase(), cls: sub.made.cls, code: sub.made.code, affix: pre + '-' } };
      }
    }

    // 2. Productive noun suffixes (-barkeit, -igkeit, -keit, -heit, -ung, -schaft, -tum)
    if (allowNoun && low.length >= 7) {
      const mBark = /^(.{4,}?)barkeit(en)?$/.exec(low);
      if (mBark) {
        const stem = mBark[1], isPl = !!mBark[2];
        const barHit = D.forms(stem + 'bar').find(([id, c]) => !c && D.head(id)[1][0] === 'a');
        if (barHit) return { made: { parts: [barHit[0]], title: t[0].toUpperCase() + stem.slice(1) + 'barkeit', cls: 'nf', code: isPl ? 'pl' : '', affix: '-keit' } };
        for (const inf of [stem + 'en', stem + 'n']) {
          const vh = D.forms(inf).find(([id, c]) => !c && D.head(id)[1] === 'v' && sameSpell(D.head(id)[0], inf));
          if (vh) return { made: { parts: [vh[0]], title: t[0].toUpperCase() + stem.slice(1) + 'barkeit', cls: 'nf', code: isPl ? 'pl' : '', affix: '-barkeit' } };
        }
      }
      const mHeit = /^(.{4,}?)(igkeit|keit|heit)(en)?$/.exec(low);
      if (mHeit) {
        const stem = mHeit[1], suf = mHeit[2], isPl = !!mHeit[3];
        const adj = D.forms(stem).find(([id, c]) => {
          const h = D.head(id);
          return (!c && h[1][0] === 'a') || (h[1] === 'v' && (c === 'pp' || ((c === 'pr' || !c) && /(?:t|en)$/.test(stem) && INSEP_PP.test(stem))));
        });
        if (adj) return { made: { parts: [adj[0]], title: t[0].toUpperCase() + stem.slice(1) + suf, cls: 'nf', code: isPl ? 'pl' : '', affix: '-' + suf } };
        const cmp = compound(D, stem, { adj: true });
        if (cmp) return { made: { parts: cmp.ids, title: t[0].toUpperCase() + stem.slice(1) + suf, cls: 'nf', code: isPl ? 'pl' : '', affix: '-' + suf } };
        const subAdj = deriveSuffixoid(D, stem) || deriveAdjSuffix(D, stem);
        if (subAdj && subAdj.made) return { made: { parts: subAdj.made.parts, title: t[0].toUpperCase() + stem.slice(1) + suf, cls: 'nf', code: isPl ? 'pl' : '', affix: '-' + suf } };
      }
      const mUng = /^(.{4,}?)ung(en)?$/.exec(low);
      if (mUng) {
        const stem = mUng[1], isPl = !!mUng[2];
        for (const inf of [stem + 'en', stem + 'n', stem.endsWith('l') ? stem.slice(0, -1) + 'eln' : '', stem.endsWith('r') ? stem.slice(0, -1) + 'ern' : '']) {
          if (!inf) continue;
          const vh = D.forms(inf).find(([id, c]) => !c && D.head(id)[1] === 'v' && sameSpell(D.head(id)[0], inf));
          if (vh) return { made: { parts: [vh[0]], title: t[0].toUpperCase() + stem.slice(1) + 'ung', cls: 'nf', code: isPl ? 'pl' : '', affix: '-ung' } };
        }
      }
      const mSch = /^(.{4,}?)(schaft)(en)?$|^(.{4,}?)(tum)(s)?$/.exec(low);
      if (mSch) {
        const stem = mSch[1] || mSch[4], suf = mSch[2] || mSch[5], isPl = !!mSch[3], isGe = !!mSch[6];
        const nh = D.forms(stem).find(([id, c]) => !c && 'na'.includes(D.head(id)[1][0]) && sameSpell(D.head(id)[0], stem));
        if (nh) return { made: { parts: [nh[0]], title: t[0].toUpperCase() + stem.slice(1) + suf, cls: suf === 'tum' ? 'nn' : 'nf', code: isPl ? 'pl' : isGe ? 'ge' : '', affix: '-' + suf } };
      }
    }

    // 3. Productive adjective suffixes (-bar, -lich, -haft, -ig, -isch) with optional inflection
    if (canAdj && low.length >= 6) {
      const aRes = deriveAdjSuffix(D, low);
      if (aRes) return aRes;
    }
    return null;
  }

  /** apart: every line is a sentence of its own (pages); otherwise sentences run on over the lines (subtitles) */
  Z.analyse = function (D, lines, apart) {
    const heads = {}, W = [];
    const res = lines.map((text, u) => Z.words(text).map((w, i) => {
      const tok = { a: w.a, b: w.b, c: [] };
      W.push({ u, i, t: w.t.replace(/’/g, "'").replace(/\s/g, ''), tok, a: w.a, b: w.b });
      return tok;
    }));
    const N = W.length;
    const use = id => { heads[id] ||= D.head(id); return heads[id]; };

    // punctuation after each word decides where clauses and sentences end
    for (let k = 0; k < N; k++) {
      const w = W[k], n = W[k + 1], text = lines[w.u];
      const gap = n && n.u === w.u ? text.slice(w.b, n.a) : text.slice(w.b) + (n ? ' ' + lines[n.u].slice(0, n.a) : ' .');
      const hesitation = /^(?:\s*(?:…|\.{3})\s*)+$/.test(gap) && n && /^\p{Ll}/u.test(n.t);
      w.stop = !hesitation && /[.!?…]/.test(gap) && Z.isSentenceEnd(text.slice(Math.max(0, w.a - 6), w.b) + gap.trim().slice(0, 1)) || /[\])♪]/.test(gap) || !n || !!apart && n.u !== w.u;
      w.pause = w.stop || /[,;:–—()"„“]|\s-\s/.test(gap);
      w.quote = /[:"„“»«]/.test(gap);
    }
    let up = 0, low = 0;
    for (let k = 0; k < N; k++) { W[k].start = k === 0 || W[k - 1].stop || W[k - 1].quote; if (!W[k].start) /^\p{Lu}/u.test(W[k].t) ? up++ : low++; }
    const cased = up + low < 30 || up / (up + low) > .04;

    for (let k = 0; k < N; k++) {
      const w = W[k], t = w.t.toLowerCase();
      if (DU.has(t) && (w.start || !/^(ich|er|sie|es|man|das|der|die|wir|ihr)$/i.test(W[k - 1].t)) &&
          !(t === 'haste' && /^(ich|du)$/i.test(W[k + 1]?.t))) w.t = t.slice(0, -1);
    }

    // "ME", "US" and the like are abbreviations only when they are written that way
    // (and a small "me" is not the untranslated noun "das Me" either)
    const lookCache = new Map();
    const look = t => {
      let hit = lookCache.get(t);
      if (hit !== undefined) return hit;
      const l = D.forms(t);
      if (!cased || t === t.toUpperCase()) { lookCache.set(t, l); return l; }
      const small = !/^\p{Lu}/u.test(t);
      hit = l.filter(([id]) => { const h = D.head(id); return !(/^\p{Lu}{2,}$/u.test(h[0]) || small && h[3] === 'd' && /^\p{Lu}/u.test(h[0])); });
      lookCache.set(t, hit);
      return hit;
    };
    let fbCache = fbByDict.get(D);
    if (!fbCache) fbByDict.set(D, fbCache = new Map());

    // resolve a gender-inclusive word (Zuschauer:innen, Kund:innen, Kolleg:innen, Ärzt:innen, SchülerInnen)
    const resolveGender = t => {
      const m = /^([\p{L}\p{M}\-]{3,})[:*_\/](innen?)$/iu.exec(t) || /^(\p{Lu}[\p{L}\p{M}\-]{2,})(Innen?)$/u.exec(t);
      if (!m || m[1].endsWith('-')) return null;
      const stem = m[1], suf = m[2].toLowerCase(), isPl = suf === 'innen';
      const fem = look(stem + suf).filter(([id]) => D.head(id)[1][0] === 'n');
      const bases = [stem, stem + 'e', ...unumlaut(stem), ...unumlaut(stem).map(x => x + 'e')];
      const baseId = pickPersonNoun(D, bases);
      if (baseId != null) {
        const out = [[baseId, isPl ? 'pl' : '']];
        for (const [fid, fc] of fem) if (fid !== baseId) out.push([fid, fc || (isPl ? 'pl' : '')]);
        return { list: out };
      }
      if (stem.includes('-')) {
        const cut = stem.lastIndexOf('-') + 1, end = stem.slice(cut);
        const endId = pickPersonNoun(D, [end, end + 'e', ...unumlaut(end), ...unumlaut(end).map(x => x + 'e')]);
        if (endId != null) {
          const preParts = stem.slice(0, cut - 1).split('-').map(p => (look(p)[0] || [])[0]).filter(x => x != null);
          const h = D.head(endId);
          if (preParts.length) return { made: { parts: [...preParts, endId], title: stem.slice(0, cut) + h[0], cls: h[1], code: isPl ? 'pl' : '' } };
          return { list: [[endId, isPl ? 'pl' : '']] };
        }
      }
      if (stem.length > 6) {
        const cmp = compound(D, stem[0].toUpperCase() + stem.slice(1));
        if (cmp) {
          const h = D.head(cmp.ids[cmp.ids.length - 1]);
          return { made: { parts: cmp.ids, title: stem[0].toUpperCase() + stem.slice(1, cmp.at).toLowerCase() + h[0].toLowerCase(), cls: h[1], code: isPl ? 'pl' : '' } };
        }
      }
      return fem.length ? { list: fem } : null;
    };

    // resolve a single unknown word through all German morphological strategies (memoized per dictionary)
    const resolveFallback = (t, small, start) => {
      const ck = t + '|' + (small ? 1 : 0) + (start ? 1 : 0) + (cased ? 1 : 0);
      if (fbCache.has(ck)) return fbCache.get(ck);
      const put = v => { if (fbCache.size >= 4096) fbCache.clear(); fbCache.set(ck, v); return v; };

      // 1. Apostrophe clitic 's / trailing '
      if (/'s?$/i.test(t)) {
        const s = t.replace(/'s?$/i, '');
        let l = look(s);
        if (!l.length) l = look(s + 'e');
        if (l.length) return put({ list: l });
      }

      // 2. Un-apostrophized clitic -s on verbs & conjunctions/pronouns (machs, tuts, klappts, nimmts, weils)
      // Never strip -s from neuter adjective/participle endings (-tes, -nes, -des, -res, -les)
      if ((small || start) && t.length >= 4 && /[^sß]s$/i.test(t) && !/(?:tes|nes|des|res|les)$/i.test(t)) {
        const s = t.slice(0, -1);
        const filterClitic = arr => arr.filter(([id]) => { const h = D.head(id); return h[1][0] === 'v' || CLITIC_BASE.test(h[0]); });
        let l = filterClitic(look(s));
        if (!l.length) l = filterClitic(look(s + 'e'));
        if (l.length) return put({ list: l });
      }

      // 3. Spoken trailing-e elision on verbs (hätt, würd, bräucht, möcht, könnt, müsst, wiss)
      if ((small || start) && t.length >= 3 && !/e$/i.test(t)) {
        const l = look(t + 'e').filter(([id, c]) => D.head(id)[1][0] === 'v' && /^(?:pr|k1|k2|pt|im)$/.test(c));
        if (l.length) return put({ list: l });
      }

      // 4. Colloquial spoken verb prefixes mapped to standard her-/hin-/dar- prefixes
      if ((small || start) && t.length > 5) {
        const lowT = t.toLowerCase();
        for (const p in COLLOQ_PRE) {
          if (!lowT.startsWith(p) || lowT.length < p.length + 3) continue;
          const rest = lowT.slice(p.length);
          for (const std of COLLOQ_PRE[p]) {
            const l = look(std + rest);
            if (l.length) return put({ list: rest.startsWith('zu') ? l.map(([id, c]) => [id, c || (D.head(id)[1] === 'v' ? 'zu' : c)]) : l });
            if (rest.startsWith('zu') && rest.length > 5) {
              const zl = look(std + rest.slice(2)).filter(([id, c]) => !c && D.head(id)[1] === 'v');
              if (zl.length) return put({ list: zl.map(([id]) => [id, 'zu']) });
            }
          }
        }
      }

      // 5. Hyphenated compounds (E-Mail-Adresse, 24-Stunden-Service, 3D-Drucker, 18-jähriger, 100-prozentig, KI-gestützte)
      if (t.includes('-')) {
        const pick = p => {
          const l = look(p);
          if (l.length) return l.find(([id, c]) => !c && sameSpell(D.head(id)[0], p)) || l[0];
          const inf = inflectedAdjOrPart(D, p);
          if (inf && inf.list && inf.list.length) return inf.list[0];
          return null;
        };
        const cut = t.lastIndexOf('-') + 1, end = t.slice(cut);
        const last = pick(end);
        const segs = t.split('-');
        const parts = segs.map(p => (pick(p) || [])[0]).filter(x => x != null);
        if (last && parts.length > 1) {
          const h = D.head(last[0]);
          const title = t.slice(0, cut) + (h[0].toLowerCase() === end.toLowerCase() ? end : h[0]);
          return put({ made: { parts, title, cls: h[1], code: last[1] } });
        }
        if (last) return put({ list: [last] });
      }

      if (/^\p{Lu}{2,}$/u.test(t)) return put(null);

      // 6. Prefixed verbs & productive zu-infinitives (rumschweben, umstöpseln, umzustöpseln, drauflegen, weiterzuentwickeln)
      if (t.length > 5 && (small || start)) {
        const v = prefixed(D, t.toLowerCase());
        if (v) return put(v.direct ? { list: [[v.direct, v.code]] } : { made: { parts: v.ids, title: v.w, cls: 'v', code: v.code } });
      }

      // 7. Inflected Partizip I / Partizip II / adjectives / comparatives / superlatives
      if (t.length >= 6) {
        const inf = inflectedAdjOrPart(D, t);
        if (inf) return put(inf);
      }

      // 8. Productive diminutives (-chen / -lein) and female -in / -innen (for nouns)
      const allowNoun = !(small && cased);
      const allowAdj = small || start || !cased;
      if (allowNoun && t.length >= 6) {
        const dim = diminutive(D, t);
        if (dim) return put(dim);
        const fem = femaleIn(D, t);
        if (fem) return put(fem);
      }

      // 8b. Compound directional/locative adverbs (zwischendrin, untendrunter, hintendran, vorneweg, untendurch)
      if (allowAdj && t.length >= 7) {
        const cadv = compoundAdverb(D, t);
        if (cadv) return put(cadv);
      }

      // 8c. Productive adjective/adverb suffixoids (-los, -voll, -mäßig, -artig, -förmig, -weise, -wärts, -fach, -mal)
      if (allowAdj && t.length >= 6) {
        const sufx = deriveSuffixoid(D, t);
        if (sufx) return put(sufx);
      }

      // 9. Compound decomposition (nouns AND lowercase/sentence-start compound adjectives & participles!)
      if (t.length > 6) {
        const m = compound(D, t, { noun: allowNoun, adj: allowAdj });
        if (m) {
          const h = D.head(m.ids[m.ids.length - 1]);
          const cls = m.cls || h[1];
          const headStr = m.head || h[0];
          const title = cls[0] === 'n'
            ? t[0].toUpperCase() + t.slice(1, m.at).toLowerCase() + headStr.toLowerCase()
            : (t.slice(0, m.at) + headStr).toLowerCase();
          return put({ made: { parts: m.ids, title, cls, code: m.code } });
        }
      }

      // 10. Productive prefix/suffix derivations (unnormal, Ultraleicht, Entspanntheit, Umsetzbarkeit, knorpeligen, bäuerische)
      if (t.length >= 6) {
        const drv = derive(D, t, allowNoun, allowAdj);
        if (drv) return put(drv);
      }

      return put(null);
    };

    const exactWord = target => {
      const l = D.forms(target).filter(([id, c]) => !c && sameSpell(D.head(id)[0], target));
      return l.length ? [l[0]] : D.forms(target).slice(0, 1);
    };

    for (let k = 0; k < N; k++) {
      const w = W[k], text = lines[w.u];
      w.cand = [];
      if (/^\d/.test(w.t) && !/-[\p{L}]{2}/u.test(w.t)) { w.tok.f = 'd'; continue; }
      if (FILLER.test(w.t)) { w.tok.f = 'f'; continue; }
      if (UNIT_SYM.has(w.t)) { w.tok.f = 'd'; continue; }
      const leadApos = w.a > 0 && /['’]/.test(text[w.a - 1]) && !/['’]/.test(text[w.b] || '');
      const elided = w.b < text.length && /['’]/.test(text[w.b]) && !(w.a > 0 && /['’]/.test(text[w.a - 1]));
      let t = w.t, list = [];
      const made = (parts, title, cls, code, affix) => { const m = Z.madeHead(D, parts, title, cls, affix); heads[m.id] = m.h; w.tok.z = parts; list = [[m.id, code]]; };
      const applyRes = r => {
        if (!r) return;
        if (r.made) made(r.made.parts, r.made.title, r.made.cls, r.made.code, r.made.affix);
        else if (r.list) list = r.list;
      };

      // Leading apostrophe clitics ('n -> ein, 's -> es)
      if (leadApos && /^n$/i.test(t)) list = look('ein');
      else if (leadApos && /^s$/i.test(t)) list = look('es');
      // Case-sensitive SI units & standard German abbreviations -> real dictionary entries
      else if (Object.hasOwn(UNIT_MAP, t)) list = exactWord(UNIT_MAP[t]);
      else if (text[w.b] === '.' && Object.hasOwn(DOT_ABBR, t)) list = exactWord(DOT_ABBR[t]);
      else if (text[w.b] === '.' && /^\p{Lu}[\p{L}\p{M}]{2,}str$/u.test(t)) {
        const full = t.slice(0, -3) + 'straße';
        list = look(full);
        if (!list.length) applyRes(resolveFallback(full, false, w.start));
      }
      else if (t === 'ha' && k > 0 && /^\d/.test(W[k - 1].t)) list = exactWord('Hektar');
      else {
        // Gender-inclusive forms (Zuschauer:innen, Mitarbeiter*innen, Lehrer_innen, Bürger/innen, SchülerInnen)
        const gRes = (t.includes(':') || t.includes('*') || t.includes('_') || t.includes('/') || /^[\p{Lu}][\p{L}\p{M}\-]{2,}Innen?$/u.test(t)) ? resolveGender(t) : null;
        if (gRes) applyRes(gRes);
        else {
          list = look(t);
          // Sentence-start un-apostrophized clitic guard ("Machs dir bequem" != genitive of Machzahl)
          if (w.start && list.length && /[^sß]s$/i.test(t) && list.every(([id, c]) => c === 'ge' && D.head(id)[3] === 'd')) {
            const vb = look(t.slice(0, -1)).filter(([id]) => D.head(id)[1][0] === 'v' && D.head(id)[3] === 't');
            if (vb.length) list = vb;
          }
          // Spoken trailing apostrophe elision (Ich mein' das, Ich treff' ihn, Ich halt' das)
          if (elided && list.length && !/e$/i.test(t)) {
            const ev = look(t + 'e').filter(([id, c]) => D.head(id)[1][0] === 'v' && /^(?:pr|k1|k2|pt|im)$/.test(c));
            if (ev.length) {
              const seen = new Set(list.map(x => x[0]));
              list = [...ev.filter(([id]) => !seen.has(id)), ...list];
            }
          }
          if (!list.length) {
            const small = !/^\p{Lu}/u.test(t);
            applyRes(resolveFallback(t, small, w.start));
          }
        }
      }

      if (!list.length) { if (/^\p{Lu}/u.test(t)) w.tok.f = 'n'; continue; }
      if (t.length === 1 && t !== 'o' && !(leadApos && /^[ns]$/i.test(t))) { w.tok.f = 'd'; continue; }
      const capital = /^\p{Lu}/u.test(t), prev = W[k - 1], next = W[k + 1];
      const mid = cased && capital && !w.start;                                  // capital letter inside a sentence
      const nounNext = next && !w.pause && cased && /^\p{Lu}/u.test(next.t);
      const ending = /(?:e|er|es|en|em)$/.test(t);
      const article = prev && !prev.pause && ARTICLE.test(prev.t);
      let a = k - 1;                                                             // the article, over adjectives in between
      while (a > 0 && a > k - 4 && !W[a].pause && !determiner(W[a].t) && /^\p{Ll}\p{L}+e[nmrs]?$/u.test(W[a].t)) a--;
      const det = capital && a >= 0 && !W[a].pause ? determiner(W[a].t) : '';
      const adj = capital && ending && list.some(([id]) => use(id)[1][0] === 'a');
      // "das Tolle", "ins Leere", "im Freien": the adjective, unless a neuter noun looks exactly like that (das Auge, das Gute)
      const plain = adj && (/^(?:das|ins)$/.test(det) && /e$/.test(t) || det === 'im' && /en$/.test(t));
      const relative = plain && a > 0 && W[a - 1].pause;                          // ein Kind, das Liebe braucht
      const name = adj && mid && nounNext;                                        // die Deutsche Bahn, am Roten Platz
      // the word itself is a noun in the dictionary: Eis is not the genitive of Ei
      const own = capital && list.map(([id, c]) => c ? null : use(id)).find(h => h && h[1][0] === 'n' && h[5] !== '+' && h[0] === t);
      const after = next && !w.pause ? next.t.toLowerCase() : '';
      const call = w.start && (w.pause || /^(?:mal|bitte)$/.test(after));         // Moment mal!
      const person = /^(?:mich|mir|dich|dir|ihn|ihm|ihnen|es|uns|euch|sich|ich|du|wir|ihr|sie|er)$/.test(after);
      const first = cased && w.start && own && !person;                           // but: Ruf mich an, Leben Sie hier
      const noun = x => !!x && /^\p{Lu}/u.test(x.t);
      const subject = first && after && (AUX.has(after) || t === 'Ende' || own[2] && (/^(?:des|der|von|vom)$/.test(after) || /^(?:und|oder)$/.test(after) && noun(W[k + 2])) || (look(next.t)[0] || []).length && use(look(next.t)[0][0])[1][0] === 'v');          // Liebe ist, Unterricht beginnt
      const other = Math.min(60000, ...list.map(([id]) => use(id)).filter(h => /^\p{Ll}/u.test(h[0]) && h[1][0] !== 'v').map(h => h[2] || 60000));
      const plainWord = Math.min(60000, ...list.map(([id]) => use(id)).filter(h => h[0] === t.toLowerCase() && h[1][0] !== 'v').map(h => h[2] || 60000));
      // the word is also a plain adjective: das Haus ist weiß, es ist heiß (but: ich weiß, dann schick mir das)
      const quality = list.some(([x, c]) => !c && use(x)[1][0] === 'a' && use(x)[0] === t.toLowerCase() && use(x)[3] === 't');
      const inside = !w.start && !!prev && !prev.pause, mine = inside && /^ich$/i.test(prev.t) || after === 'ich';
      let is = false;
      if (quality && /^wei(?:ß|ss)$/i.test(t) && inside && (w.pause || /^(?:und|oder|wie|als)$/.test(after)) && !/^(?:ich|er|sie|es|man|wer|jeder|keiner|niemand|gott)$/i.test(prev.t))
        for (let j = k - 1; j >= 0 && !W[j].pause && !is; j--) is = STATE.test(W[j].t);
      // the auxiliary inside the same clause: right behind the word ("weil es zu ist") or before it
      let help = !w.pause && AUX.has(after) ? after : '';
      for (let j = k - 1, n = 0; !help && j >= 0 && n < 14 && !W[j].pause; j--, n++) { const x = W[j].t.toLowerCase().replace(/['’]s?$/, ''); if (x !== 'sein' && AUX.has(x)) help = x; }
      const state = /^(?:bin|bist|ist|sind|seid|sei|war|warst|waren|wart|wäre|wären|sein)$/.test(help);
      const moved = { gefallen: 'fallen', geraten: 'geraten' }[t];                // hat gefallen: gefallen, ist gefallen: fallen
      let aux = false;
      if (w.pause || (next && (PARTICLES.has(next.t.toLowerCase()) || CLAUSE.has(next.t.toLowerCase()) || AUX.has(next.t.toLowerCase())))) {
        for (let j = k - 1, n = 0; j >= 0 && n < 14 && !W[j].stop && !aux; j--, n++) aux = AUX.has(W[j].t.toLowerCase());
        aux ||= !w.stop && !!next && AUX.has(next.t.toLowerCase());
      }
      w.cand = list.map(([id, code], i) => {
        const h = use(id), p = h[1][0], big = /^\p{Lu}/u.test(h[0]);
        let s = 1 / (1 + i * .8);
        if (h[3] !== 't') s *= .75;                                               // a Turkish meaning helps more
        if (p === 'h') s *= .02;
        if (elided && p === 'v') s *= 3.5;                                        // trailing apostrophe marks elided verb: Ich mein' das, Ich treff' ihn
        if (cased && !capital && big) s *= .05;
        if (mid) {
          if (big) s *= (h[2] || 60000) > 40 * plainWord && !article ? .12 : 6;   // "Wie", "Wenn" are hardly ever nouns
          else if (p === 'v') s *= code ? .03 : .3;                               // das Rauchen
          else if (p === 'a') s *= plain || name ? 1.5 : .3;
          else s *= .15;
        }
        if (nounNext && !mid) {                                                   // laute Motorradfahrer
          if (p === 'a' && (ending && h[0] !== t || code === 'co' || code === 'su')) s *= 2.6;
          else if (p === 'v' && code !== 'pp' && code !== 'pa' && ending && (article || adj || !w.start)) s *= .5;   // Liebe Kollegen
        }
        if (p === 'v' && code === 'pp') s *= aux ? 2.2 : 1;
        if (aux && p === 'v' && code === 'pr' && !w.start && /t$/.test(t) && !list.some(([, c]) => c === 'pp') && /^(?:be|ver|er|ent|zer|emp|ge|miss)|iert$/.test(t)) { code = 'pp'; s *= 1.3; }
        // sein / ihr: possessive before a noun phrase, otherwise verb or pronoun
        if (POSS.test(t) && next && !w.pause && 'tvp'.includes(p)) {
          const poss = /^ihr$/i.test(t) ? p === 't' || h[0] === 'Ihr' : p !== 'v';
          const before = nounNext && !FORMAL.test(next.t) || /(?:e|er|es|en|em)$/.test(next.t) && W[k + 2] && !next.pause && /^\p{Lu}/u.test(W[k + 2].t) && look(next.t).some(([x]) => D.head(x)[1][0] === 'a');
          s *= poss === !!before ? 1.6 : .4;
        }
        if (p === 'v' && code === 'pr' && /e$/.test(t) && !(w.start && person) && !/^ich$/i.test(prev && !w.start ? prev.t : '') && after !== 'ich'
          && list.some(([x]) => use(x)[0] === t.toLowerCase() && use(x)[1][0] !== 'v')) s *= .15;                                             // das ist schade, wie irre
        if (p === 'v' && quality && (code === 'im' ? inside && !mine && !person || AUX.has(after) : is && code === 'pr')) s *= .2;
        if (p === 'v' && moved) s *= (h[0] === moved) === state ? 3 : .3;
        else if (p === 'v' && code === 'pp' && (!help || state) && list.some(([x, c]) => c === 'pr' && x !== id && use(x)[1][0] === 'v')) s *= .2;   // das gehört mir: not "hören"
        if (p === 'a' && !code && state && quality && h[2] && h[2] < 23000 && !BECOME.test(t) && list.some(([x, c]) => (c === 'pp' || c === 'pr' && /t$/.test(t)) && use(x)[1][0] === 'v')) s *= 6;   // ich bin beschäftigt
        if (p === 'v' && quality && (code === 'pa' || LEXICAL.test(t))) s *= .35;  // spannend, bekannt: not "spannen", "bekennen"
        if (p === 'r' && /^laut$/i.test(t) && next && !w.pause && (noun(next) || ARTICLE.test(next.t))) s *= 4;                               // laut Polizei
        if (p === 'v' && /^bitte$/i.test(t) && !/^ich$/i.test(prev && !w.start ? prev.t : '') && !/^ich$/i.test(next ? next.t : '')) s *= .2;
        if (article && capital && p === 'n') s *= 1.5;
        if (p === 'n' && h[5] !== '+') {
          if (code === 'ge') s *= /^(?:des|eines)$/.test(det) ? 2 : .3;
          else if (!code && h[0].toLowerCase() !== t.toLowerCase()) s *= own && (mid || plainWord === 60000) && own[1] === h[1] && variant(h[0], t) && h[2] && h[2] < (own[2] || 60000) ? 2.2 : .3;   // Namen: der Name; Freundin: not der Freund
          else if (code && own && own[2] && (own[1] === h[1] || h[1] === 'n') && t.startsWith(h[0])) s *= .2;                                   // Norden: not der Nord
          else if (code === 'pl' && own && own[2] && det && agrees(det, own, '', t) === 1) s *= .3;                                             // die Tablette: not das Tablett
          else if (/^d[ai]$/.test(code) && own && own[2]) s *= .3;                                                                              // Hühnchen: not das Huhn
        }
        if (first && !big && (!nounNext || t === 'Ende')) s *= p === 'v' && subject ? .1 : own[2] && own[2] < (h[2] || 60000) ? .4 : 1;
        if (first && code === 'su') s *= .3;                                      // Meister Yoda
        if (own && (own[2] || own[3] === 't') && (p === 'i' || p === 'b') && !call) s *= .15;
        if (name && p === 'n' && (h[5] === '+' || (h[2] || 60000) > 10 * other)) s *= .04;
        else if (det && p === 'n') {
          const fit = agrees(det, h, code, t), same = fit === 1 && (h[5] === '+' ? h[1].slice(1).includes('n') : h[0] === t && h[2]);
          s *= !plain || same || relative && h[2] && h[2] < 5000 && !/^(?:da|ge)$/.test(code) ? fit : .04;
        } else if (plain && p === 'e') s *= .04;
        return { id, code, s, p };
      });
    }

    Z.bind({ D, W, heads, use, look, cased, PARTICLES, FREE, AUX, particle, determiner });

    for (const w of W) {
      w.cand.sort((x, y) => y.s - x.s);
      const top = w.cand[0];
      w.tok.c = w.cand.filter((c, i) => i < 4 && c.s > top.s * .03).map(c => [c.id, c.code]);
      if (top && top.p === 'e' && !w.tok.f) w.tok.f = 'n';
    }
    // "Frau Weber", "Dr. Koch": a name, although the dictionary knows the word
    if (cased) for (let k = 1; k < N; k++) {
      const p = W[k - 1], w = W[k];
      if (!p.pause && /^(?:Herrn?|Frau|Familie|Dr|Prof)$/.test(p.t) && /^\p{Lu}/u.test(w.t) && w.cand[0] && w.cand[0].p === 'n' && !TITLE.test(w.t)) w.tok.f = 'n';
    }
    const used = new Set();
    for (const l of res) for (const t of l) { t.c.forEach(c => used.add(c[0])); if (t.h != null) used.add(t.h); if (t.l) for (const l of t.l) if (l.id != null) used.add(l.id); (t.z || []).forEach(id => { use(id); used.add(id); }); }
    for (const id of Object.keys(heads)) if (!used.has(id) && !used.has(+id)) delete heads[id];
    return { heads, lines: res };
  };

  // does the article fit gender and number? (soft factor)
  const FIT = { der: 'm f pl', die: 'f pl', das: 'n', dem: 'm n', den: 'm pl', des: 'm n', ein: 'm n', eine: 'f', einen: 'm', einem: 'm n', einer: 'f', eines: 'm n', im: 'm n', am: 'm n', zum: 'm n', vom: 'm n', beim: 'm n', zur: 'f', ins: 'n' };
  // nouns declined like adjectives also need the right ending: der Alte, ein Alter, im Alten, die Alten
  const ENDING = { der: 'me fen plen', die: 'fe plen', das: 'ne', dem: 'men nen', den: 'men plen', des: 'men nen', ein: 'mer nes', eine: 'fe', einen: 'men', einem: 'men nen', einer: 'fen', eines: 'men nen', zur: 'fen', ins: 'ne' };
  /** diesem -> dem, keine -> eine, im -> im, ne -> eine, "" for anything else */
  function determiner(t) {
    t = t.toLowerCase();
    if (Object.hasOwn(FIT, t)) return t;
    if (t === 'ne') return 'eine';
    if (t === 'nen') return 'einen';
    if (t === 'nem') return 'einem';
    if (t === 'ner') return 'einer';
    if (/^(?:auf|für|um|durch|über|unter|vor|hinter)s$/.test(t)) return 'das';
    let m = /^(?:kein|mein|dein|sein|ihr|unser|euer|eur)(e[nmrs]?)?$/.exec(t);
    if (m) return 'ein' + (m[1] || '');
    m = /^(?:dies|jed|jen|welch|manch|solch)(e[nmrs]?)$/.exec(t);
    return m ? { e: 'die', er: 'der', es: 'das', em: 'dem', en: 'den' }[m[1]] : '';
  }
  function agrees(art, h, code, t) {
    const ok = FIT[art].split(' '), g = [...h[1].slice(1)];
    if (h[5] === '+') {
      const end = t.slice(h[0].length - 1).toLowerCase(), fit = (ENDING[art] || 'men nen').split(' ');
      return g.some(x => fit.includes(x + end)) ? 1 : fit.includes('pl' + end) ? { m: .8, f: .35 }[g[0]] || .2 : .1;   // die Kranken: der Kranke
    }
    if (code === 'pl') return ok.includes('pl') ? 1 : .35;
    return !g.length || g.some(x => ok.includes(x)) ? 1 : .45;
  }

  const variant = (a, b) => a + 'n' === b || a === b + 'n' || a.replace(/ß/g, 'ss') === b;     // Name/Namen, Straße/Strasse

  const LINK = ['', 's', 'es', 'n', 'en', 'er', 'e', 'ens'];
  /** Arbeitsmarktlage -> Arbeit + Markt + Lage; saisonbedingt -> Saison + bedingt; selbstlernender -> selbst + lernen. Cheapest split wins; the last part gives gender and form. */
  function compound(D, word, opts) {
    const w = word.toLowerCase(), memo = new Map(), fMemo = new Map(), tMemo = new Map();
    if (w.length > 44 || !/^[a-zäöüß]+$/.test(w)) return null;
    const isUpper = /^\p{Lu}/u.test(word);
    const allowNoun = opts && opts.noun !== undefined ? opts.noun : isUpper;
    const allowAdj = opts && opts.adj !== undefined ? opts.adj : !isUpper;
    const cost = h => h[2] ? 1 + Math.log10(1 + h[2]) : h[3] === 't' ? 5.6 : h[3] === 'e' ? 6.1 : 6.8;
    const tail = s => {
      if (tMemo.has(s)) return tMemo.get(s);
      let best = null;
      const take = (id, code, extra, cls, head) => {
        const h = D.head(id);
        const c = cost(h) + extra + (h[3] === 't' ? 0 : .55);
        if (!best || c < best.c) best = { c, ids: [id], code, at: w.length - s.length, cls, head };
      };
      for (const [id, code] of D.forms(s)) {
        const h = D.head(id), p = h[1][0];
        if (h[0].length < 3) continue;
        if (allowNoun && p === 'n' && !(h[1] === 'n' && !h[2] && h[3] !== 't')) {
          take(id, code, code && code !== 'pl' ? .4 : 0);
        } else if (allowAdj && p === 'a') {
          take(id, code, code ? .3 : 0, 'a');
        }
      }
      // Inflected noun tail fallback (rare plurals/genitives like -s, -n, -en, -e, -es)
      if (!best && allowNoun && s.length >= 4) {
        const m = /^(.{3,}?)(en|es|er|e|n|s)$/.exec(s);
        if (m) {
          const base = m[1], end = m[2];
          for (const [id, code] of D.forms(base)) {
            const h = D.head(id);
            if (code || h[1][0] !== 'n' || !sameSpell(h[0], base)) continue;
            take(id, end === 'es' ? 'ge' : end === 's' ? (h[1] === 'nf' ? 'pl' : 'pl') : 'pl', .45);
          }
        }
      }
      // Inflected adjective / Partizip I / Partizip II tail (kundenfreundlicher, selbstlernender, handgemachte, zeitsparendes)
      if (!best && allowAdj && s.length >= 5) {
        const inf = inflectedAdjOrPart(D, s);
        if (inf && inf.list && inf.list.length) {
          const [id, code] = inf.list[0], h = D.head(id);
          if (h[0].length >= 3) {
            const head = h[1][0] === 'v' ? s.replace(/(?:en|er|es|em|e)$/, '') : h[0];
            take(id, code, .45, 'a', head);
          }
        }
        // Bare Partizip I without inflection (umweltschonend, zeitsparend, wasserabweisend)
        if (!best && s.endsWith('nd') && s.length >= 6) {
          const infVerb = s.slice(0, -1);
          for (const [id, code] of D.forms(infVerb)) {
            const h = D.head(id);
            if (!code && h[1] === 'v' && sameSpell(h[0], infVerb)) take(id, 'pa', .4, 'a', s);
          }
        }
        // Bare Partizip II without inflection (saisonbedingt, handgemacht, strombetrieben)
        if (!best) {
          for (const [id, code] of D.forms(s)) {
            const h = D.head(id);
            if (h[1] === 'v' && (code === 'pp' || ((code === 'pr' || !code) && /(?:t|en)$/.test(s) && INSEP_PP.test(s)))) take(id, 'pp', .45, 'a', s);
          }
        }
      }
      tMemo.set(s, best);
      return best;
    };
    const front = s => {
      if (fMemo.has(s)) return fMemo.get(s);
      let best = null;
      const take = (id, extra) => {
        const h = D.head(id);
        const shortPen = h[0].length < 4 ? (h[3] === 't' ? .6 : 1.3) : 0;
        const c = cost(h) + extra + shortPen + (h[3] === 't' ? 0 : .55);
        if (!best || c < best.c) best = { c, id };
      };
      for (const l of LINK) {
        if (l && !s.endsWith(l)) continue;
        const st = l ? s.slice(0, -l.length) : s;
        if (st.length < 3) continue;
        for (const [id, code] of D.forms(st)) {
          const h = D.head(id), p = h[1][0];
          if (h[0].length < 3) continue;
          if (p === 'n' && ((!code || code === 'pl' && !l) && sameSpell(h[0], st) || code === 'pl' && !l)) take(id, l ? .3 : 0);
          else if (!l && p === 'a' && ((!code && sameSpell(h[0], st)) || (code === 'su' && st.endsWith('st')) || (st === 'einzel' && h[0] === 'einzeln'))) take(id, .45);
          else if (!code && !l && 'drp'.includes(p) && sameSpell(h[0], st)) take(id, p === 'p' ? .55 : .85);
          else if (p === 'e' && !code && h[2] && st.length > 4 && sameSpell(h[0], st)) take(id, .3);
        }
      }
      for (const inf of [s + 'en', s + 'n']) for (const [id, code] of D.forms(inf)) { const h = D.head(id); if (h[1] === 'v' && !code && sameSpell(h[0], inf)) take(id, .55); }
      for (const [id, code] of D.forms(s + 'e')) { const h = D.head(id); if (!code && h[1][0] === 'n' && sameSpell(h[0], s + 'e')) take(id, .45); }
      fMemo.set(s, best);
      return best;
    };
    const go = (s, depth) => {
      const mk = depth + ':' + s;
      if (memo.has(mk)) return memo.get(mk);
      let best = depth ? tail(s) : null;
      if (depth < 3) for (let i = 3; i <= s.length - 3; i++) {
        const a = front(s.slice(0, i));
        if (!a) continue;
        const b = go(s.slice(i), depth + 1);
        if (b && (!best || a.c + b.c + .8 < best.c)) best = { c: a.c + b.c + .8, ids: [a.id, ...b.ids], code: b.code, at: b.at, cls: b.cls, head: b.head };
      }
      memo.set(mk, best);
      return best;
    };
    const r = go(w, 0);
    return r && r.ids.length > 1 && r.c / r.ids.length < 6.45 ? r : null;
  }
  Z.compound = compound;

  const particle = (D, p) => {
    const all = D.forms(p).filter(([id, code]) => !code && sameSpell(D.head(id)[0], p));
    const c = all.filter(([id]) => 'drq'.includes(D.head(id)[1][0]));
    if (c.length) return c[0][0];
    const a = all.filter(([id]) => D.head(id)[1][0] === 'a');
    return a.length ? a[0][0] : null;
  };
  /** rumschwebt -> rum + schweben; also rumgeschwebt, rumzuschweben, umzustöpseln, drauflegen, weiterzuentwickeln, aufrechtzuerhalten, wiederaufzumachen */
  function prefixed(D, t) {
    const exactInf = s => D.forms(s).find(([v, c]) => !c && D.head(v)[1] === 'v' && sameSpell(D.head(v)[0], s) && !/ /.test(D.head(v)[0]));
    // 1. General zu-infinitive resolution (handles single, long, and double-prefix zu-infinitives)
    for (let idx = t.lastIndexOf('zu', t.length - 6); idx >= 2; idx = t.lastIndexOf('zu', idx - 1)) {
      const pre = t.slice(0, idx), vInf = t.slice(idx + 2);
      if (vInf.length < 4) continue;
      const vHit = exactInf(vInf);
      if (!vHit) continue;
      const full = pre + vInf;
      const direct = exactInf(full);
      if (direct) return { direct: direct[0], code: 'zu' };
      if (Object.hasOwn(COLLOQ_PRE, pre)) {
        for (const std of COLLOQ_PRE[pre]) {
          const sd = exactInf(std + vInf);
          if (sd) return { direct: sd[0], code: 'zu' };
        }
      }
      if (Object.hasOwn(VERB_PRE, pre)) {
        const pid = particle(D, pre);
        if (pid != null) return { ids: [pid, vHit[0]], w: pre + D.head(vHit[0])[0], code: 'zu' };
      }
      // Double separable prefix (e.g. wiederaufzumachen -> wieder + aufmachen, mitaufzubauen -> mit + aufbauen)
      for (const p1 of VERB_PRE_KEYS) {
        if (!pre.startsWith(p1) || pre.length < p1.length + 2) continue;
        const p2 = pre.slice(p1.length);
        const v2 = exactInf(p2 + vInf);
        if (v2) {
          const pid = particle(D, p1);
          if (pid != null) return { ids: [pid, v2[0]], w: p1 + D.head(v2[0])[0], code: 'zu' };
        }
      }
    }
    // 2. Non-zu prefixed verbs (infinitive, finite, ge- Partizip II), longest prefix first
    for (const p of VERB_PRE_KEYS) {
      if (!t.startsWith(p) || t.length < p.length + (p.length < 3 ? 5 : 3)) continue;
      const rest = t.slice(p.length);
      const id = particle(D, p);
      if (id == null) continue;
      const verb = s => D.forms(s).find(([v]) => D.head(v)[1] === 'v' && !/ /.test(D.head(v)[0]));
      let v = verb(rest), code = v && v[1];
      if (!v && rest.startsWith('ge') && rest.length > 5) {
        const bare = rest.slice(2);
        if (bare.endsWith('t')) {
          const inf = bare.slice(0, -1) + 'en', inf2 = bare.slice(0, -1) + 'n';
          v = D.forms(inf).find(([id, c]) => !c && D.head(id)[1] === 'v') || D.forms(inf2).find(([id, c]) => !c && D.head(id)[1] === 'v');
          code = 'pp';
        }
      }
      if (v) return { ids: [id, v[0]], w: p + D.head(v[0])[0], code };
    }
    return null;
  }

  const brief = g => String(g || '').split(/[;,]/)[0].replace(/\s*\([^)]*\)/g, '').trim();
  /** Head line for a word made of parts. Its rank is that of its rarest part: who knows all parts can read it. */
  Z.madeHead = function (D, parts, title, cls, affix) {
    const hs = parts.map(id => D.head(id)), known = hs.every(h => h[2]);
    const trPart = (h, i) => cls === 'd' ? ADV_TR[h[0]] : i < hs.length - 1 && (cls === 'v' ? VERB_PRE : FRONT)[h[0]];
    let gloss = hs.map((h, i) => trPart(h, i) || brief(h[4]) || h[0]).join(' + ');
    if (affix && AFFIX_TR[affix]) {
      gloss = affix.endsWith('-') ? `${AFFIX_TR[affix]} + ${gloss}` : `${gloss} (${AFFIX_TR[affix]})`;
    }
    const id = '+' + parts.join('.') + '|' + title + '|' + cls + (affix ? '|' + affix : '');
    const allTr = hs.every((h, i) => h[3] === 't' || !!trPart(h, i));
    return { id, h: [title, cls, known ? Math.max(...hs.map(h => h[2])) : 0, allTr ? 't' : 'e', gloss, ''] };
  };
  /** The same for the card: forms come from the last part by rule, the meaning is only the parts side by side. */
  Z.madeEntry = async function (D, id) {
    const [ids, title, cls, affix] = id.slice(1).split('|'), parts = ids.split('.').map(Number), { h } = Z.madeHead(D, parts, title, cls, affix);
    const last = await D.entry(parts[parts.length - 1]), e = { w: title, p: cls[0], tr: h[3] === 't' ? [h[4]] : [], en: h[3] === 't' ? [] : [h[4]], made: parts.map(x => ({ id: x, h: D.head(x) })) };
    const endsWithLast = last && last.w && title.toLowerCase().endsWith(last.w.toLowerCase());
    if (endsWithLast) {
      const pre = title.slice(0, title.length - last.w.length), add = x => pre + (pre.endsWith('-') ? x : x.toLowerCase());
      if (cls[0] === 'n') { if (last.pl) e.pl = last.pl.map(add); if (last.gen) e.gen = add(last.gen); }
      if (cls === 'v' && last.v) { const [a, b, c] = last.v; e.v = [a && a + ' ' + pre, b && b + ' ' + pre, c && pre + c]; e.aux = last.aux; e.sep = pre; }
    } else if (cls === 'nf' && /(?:heit|keit|ung|schaft)$/.test(title)) {
      e.pl = [title + 'en'];
    }
    return { h, e };
  };

  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
