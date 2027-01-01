/* Replik: which of the meanings of a word is the one in this sentence? Looks for it in the Turkish line that belongs to it.
   Turkish words change a lot (taşınmak -> taşındı, kitap -> kitabı, ağız -> ağzı); -1 whenever it is not sure. */
(function (Z) {
  'use strict';

  const I = '[ıiuü]', A = '[ae]', VOWEL = /[aeıioöuü]/;
  const BE = `(?:${I}m|y${I}m|s${I}n(?:${I}z|l${A}r)?|${I}z|l${A}r|d${I}r?(?:m|n|k|n${I}z|l${A}r)?|yd${I}.{0,4}|t${I}r?(?:m|n|k|n${I}z|l${A}r)?|y?s${A}.{0,3}|y?m${I}ş.{0,4}|y?ken|c${A}s${I}n${A})?`;
  const CASE = `(?:n?d${A}n?|t${A}n?|[yn]?${A}|[yn]?${I}n?|y?l${A})?(?:ki.{0,5})?`;
  const NOUN = `(?:l${A}r)?(?:${I}?(?:m${I}z|n${I}z|m|n)|s?${I})?${CASE}(?:d${I}r|y?d${I}.?|t${I}r?|y?m${I}ş|y?s${A}|s${I}n)?`;
  const NO = `(?:(?:y?${A})?m${A}|y?${A}bil)?`;
  const VERB = `${NO}(?:[dt]${I}(?:m|n|k|n${I}z|l${A}r)?(?:ys${A}.{0,4}|yd${I}.{0,4})?|m${I}ş${BE}|y?${A}c${A}[kğ].{0,8}|(?:${A}|${I})?r${BE}|z${BE}|m${A}l${I}.{0,6}|s${A}.{0,6}|y?${A}y${I}m|y?${A}l${I}m|s${I}n(?:l${A}r)?|y?${I}n(?:${I}z)?|y?${A}n${NOUN}|y?${I}p|y?${A}r${A}k|y?${I}nc${A}|m${A}k.{0,8}|m${A}${NOUN}|[dt]${I}[kğ]${NOUN}|y?${A}l${I}|m${A}d${A}n)`;
  const full = s => new RegExp(`^(?:${s})$`), noun = full(NOUN), verb = full(`${VERB}|m?${I}yor.{0,7}|${A}m${I}yor.{0,7}|${NO}`);
  // words of their own that only look like another word with an ending: oyun is not "of the vote"
  const OWN = new Set('altı altın alan olan için içinde işte oyun ağız kurum dilim yarın kadın kalın kesin geçen onun buna bana sana gelin sayın yakın adam aynı ayrı ona gerek burun boyun koyun yılan kalan artık aydın ilgin yazı kışın'.split(' '));
  const low = s => String(s || '').toLocaleLowerCase('tr').replace(/['’]/g, '').replace(/[âáà]/g, 'a').replace(/[îí]/g, 'i').replace(/[ûú]/g, 'u').normalize('NFC');
  const bare = s => s.replace(/[ıüöşçğ]/g, c => ({ 'ı': 'i', 'ü': 'u', 'ö': 'o', 'ş': 's', 'ç': 'c', 'ğ': 'g' })[c]);

  /** do these endings sound right after the stem? */
  function sounds(stem, end) {
    if (!end) return true;
    const last = [...stem].reverse().find(c => VOWEL.test(c)), v = VOWEL.exec(end);
    if (!last || !v || /^ki|^ken/.test(end) || /(?:[aou]l|a[rl][pfkt]|at)$/.test(stem)) return true;
    return /[eiöü]/.test(last) === /[eiöü]/.test(v[0]);
  }
  /** the word itself or with endings: 3 · 0 */
  function nominal(w, t) {
    if (w === t) return 3;
    if (OWN.has(t) || w.length < 2) return 0;
    const ends = stem => {
      if (!t.startsWith(stem)) return false;
      const e = t.slice(stem.length), open = VOWEL.test(stem.at(-1));
      if (!e) return false;
      if (!noun.test(e) || !sounds(stem, e)) return false;
      return open ? !VOWEL.test(e[0]) : !/^(?:[yn]|s[ıiuü](?!n(?:[ıiuü]z)?$)|m(?![ıiuü]ş))/.test(e);
    };
    if (ends(w)) return 3;
    const c = w.at(-1), soft = { p: 'b', 'ç': 'c', t: 'd', k: w.at(-2) === 'n' ? 'g' : 'ğ' }[c], tail = n => VOWEL.test(t[n] || '');
    if (soft && w.length > 2 && tail(w.length) && ends(w.slice(0, -1) + soft)) return 3;
    if (/^(?:hak|his|sır|af|hat|şık|tıp|zan|ret|üs)$/.test(w) && t[w.length] === c && tail(w.length + 1) && ends(w + c)) return 3;                                // hak -> hakkı
    if (w.length > 3 && /[^aeıioöuü][ıiuü][^aeıioöuü]$/.test(w) && VOWEL.test(w.slice(0, -2)) && tail(w.length - 1) && ends(w.slice(0, -2) + c)) return 3;      // ağız -> ağzı
    return 0;
  }
  /** infinitive and verb form: 3 · passive 2.5 · 0 */
  function verbal(w, t) {
    if (w === t) return 3;
    if (OWN.has(t)) return 0;
    const stem = w.slice(0, -3), last = stem.at(-1);
    if (stem.length < 2 && !/^[yd]$/.test(stem[0])) return 0;
    // Bare de is also a particle, and yer is a very common noun.
    if (stem === 'de' && t === 'de' || stem === 'ye' && t === 'yer') return 0;
    if (/^(de|ye)$/.test(stem) && t.startsWith(stem[0] + 'iy') && t[3] !== 'o') t = stem + t.slice(2);  // diyecek, yiyince
    const stems = [stem];
    if (last === 't') stems.push(stem.slice(0, -1) + 'd');
    for (const s of stems) {
      const e = t.slice(s.length);
      if (!t.startsWith(s) || s !== stem && !VOWEL.test(e[0] || '')) continue;
      if (!sounds(s, e)) continue;
      if (verb.test(e) && !(VOWEL.test(s.at(-1)) && VOWEL.test(e[0] || ''))) return 3;
      const by = /^(?:[ıiuü]?l|[ıiuü]?n)(?=.)/.exec(e);
      if (by && (s.length > 2 || s === 'ed') && verb.test(e.slice(by[0].length))) return 2.5;
    }
    if (/[ae]$/.test(stem) && t.startsWith(stem.slice(0, -1)) && /^[ıiuü]yor/.test(t.slice(stem.length - 1))) return 3;                                         // başla -> başlıyor
    return 0;
  }
  /** two forms of one word, for the words around the verb: üstünü – üstümü, işe – iş */
  function kin(a, b) {
    if (a === b) return true;
    let n = 0;
    while (n < a.length && a[n] === b[n]) n++;
    for (; n >= Math.max(2, Math.min(a.length, b.length) - 4); n--) if (noun.test(a.slice(n)) && noun.test(b.slice(n))) return true;
    return false;
  }

  function look(opts, words, near) {
    const verbs = opts.filter(o => /m[ae]k$/.test(o.at(-1) || '')).length * 2 > opts.length;
    const got = [];
    opts.forEach((o, i) => {
      if (!o.length) return;
      const head = o.at(-1), rest = o.slice(0, -1).filter(w => w !== 'bir'), act = verbs && /m[ae]k$/.test(head);
      let best = null;
      const put = (s, at) => { if (!best || s > best.s) best = { i, s, at }; };
      words.forEach((t, k) => {
        if (near && head.length < near) return;
        let s = act ? verbal(head, t) : nominal(head, t);
        if (!s && rest.length && !act) {                                              // yara bandı -> yara bandın; deve kuşu -> devekuşu
          if (/[ıiuü]$/.test(head)) s = nominal(head.replace(/s?[ıiuü]$/, ''), t);
          if (nominal(o.join(''), t)) return put(3 + rest.length / 2, [k]);
        }
        if (!s) return;
        if (!rest.length) return put(s, [k]);
        const at = [k];
        for (const w of rest) { const j = words.findIndex((x, n) => n < k && n >= k - (act ? 4 : 1) - rest.length + 1 && kin(w, x)); if (j >= 0) at.push(j); }
        if (at.length > rest.length) put(s + rest.length / 2, at);
        else if (head.length > 3 && !/m[ae]k$/.test(head)) put(1, [k]);
      });
      if (!best && rest.length === 1 && head === 'olmak' && rest[0].length > 3) { const k = words.findIndex(t => nominal(rest[0], t)); if (k >= 0) put(1.5, [k]); }
      if (best) got.push(best);
    });
    got.sort((a, b) => b.s - a.s);
    const [a, b] = got;
    if (!a) return -2;
    // two meanings are in the line: only fine if one is a part of the other
    if (b && b.s === a.s) return -1;
    return b && Math.floor(b.s) >= 3 && b.at.some(k => !a.at.includes(k)) ? -1 : a.i;
  }

  /** options: Turkish meanings of a word · line: the Turkish sentence -> which of them is in it, or -1 */
  Z.fit = function (options, line) {
    if (!options || options.length < 1 || !line) return -1;
    const cut = s => low(s).match(/\p{L}+/gu) || [], words = cut(line);
    const opts = options.map(o => /^\s*-/.test(o) ? [] : cut(String(o).replace(/\([^)]*\)/g, '')));
    const i = look(opts, words);
    if (i > -2) return i;
    // written without the Turkish letters (tasindi), or slightly otherwise (ampul, ampül)
    const plain = !/[ıüöşçğ]/.test(words.join(''));
    return Math.max(-1, look(opts.map(o => o.map(bare)), words.map(bare), plain ? 3 : 5));
  };

  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
