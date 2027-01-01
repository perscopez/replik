/* Replik: repairs subtitle files made by scanning, by hand or by a machine. Only what can be proven: a word the dictionary knows is
   never touched, a new spelling has to be the only one the dictionary knows, and in doubt the line stays as it was. */
(function (Z) {
  'use strict';

  const WORD = /[\p{L}|10]*\p{L}[\p{L}|10]*/gu;
  /* made for these sites and teams, never said in a film */
  const SITE = /opensubtitles|osdb\.link|addic7ed|subcentral|tv4user|subscene|podnapisi|subdivx|titlovi|yify|yts\.|become (?:a )?vip member|advertise your product|please rate this subtitle/i;
  const CREDIT = /^\W*(?:[\p{L}-]*untertitel(?:ung)?(?: (?:von|by|im auftrag|des|der|durch)\b|\s*:)|(?:deutsche )?(?:subs?|subtitles?|captions?|resync(?:ed)?|synced|ripped|encoded)(?: (?:and|&) \w+)? ?(?:von\b|by\b|:))/iu;
  const HAND = /^\W*(?:übersetz(?:t|ung)|bearbeite(?:t|ung)|korrigiert|korrektur(?:en)?|transkript(?:ion)?|timing|sync|anpassung)(?: (?:und|&) \p{L}+)? ?(?:von\b|by\b|:)/iu;
  const LINK = /^\W*(?:(?:besuch\p{L}*|visit|von|für|auf|by|@)\s+)*(?:https?:\/\/)?(?:www\.)?[\w-]+(?:\.[\w-]+)*\.(?:de|com|net|org|to|tv|cc|info)(?:\/\S*)?\W*$/iu;
  const NOTICE = /^(?:ACHTUNG|HINWEIS|WARNUNG|VORSICHT|TIPP|PS|FAZIT|ZITAT|STOPP|HILFE|NEIN|JA)$/;
  const SAID = /^(\s*(?:[-–—]\s*)?)(\p{Lu}[\p{Lu}\d.'’-]+(?: [\p{Lu}\d.'’-]+){0,2}|\p{Lu}[\p{Ll}]+(?: \p{Lu}[\p{Ll}]+)?)(?: ?[[(][^\])]{1,20}[\])])?:\s+(?=\S)/u;
  const cap = w => w.charAt(0).toUpperCase() + w.slice(1);
  const PLURAL = { ae: 'ä', oe: 'ö', ue: 'ü', ss: 'ß', a: 'ä', o: 'ö', u: 'ü' };

  /** every way to put the marks back: "Bevoelkerung" -> Bevölkerung; `dots`: they were simply lost (Bevolkerung) */
  function marked(w, dots) {
    const parts = w.split(dots ? /([aou])/ : /(ae|oe|ue|ss)/), at = parts.map((p, i) => i % 2 ? i : -1).filter(i => i > 0);
    if (!at.length || at.length > 5) return [];
    const out = [];
    for (let m = 1; m < 1 << at.length; m++) {
      if (dots && (m & (m - 1))) continue;                               // one lost pair of dots; two in a word are rare
      const p = [...parts]; at.forEach((i, k) => { if (m >> k & 1) p[i] = PLURAL[p[i]]; }); out.push(p.join(''));
    }
    return out;
  }

  /** cues [[start, length, text]…] of a German file written by people -> { cues, did } or null when nothing is wrong with it */
  Z.heal = function (D, cues) {
    const n = { ad: 0, ses: 0, cift: 0, gross: 0, ocr: 0, uml: 0 }, memo = new Map();
    let list = cues.map(([s, d, t]) => ({ s, d, t: String(t || '') }));
    const has = w => { let k = memo.get(w); if (k == null) memo.set(w, k = D.has(w)); return k; };
    const solid = w => D.forms(w).some(([id]) => (D.head(id) || [])[1] !== 'b');      // more than an abbreviation
    const loudFile = (k => k > 20 && k > cues.length * .85)(cues.filter(([, , t]) => /\p{L}{2}/u.test(t) && t === t.toUpperCase()).length);
    // ß where it is spoken: after a long sound, and only if the word has it itself ("Fuß", "heißen", not the old "Schloß")
    const bare = w => w.toLowerCase().replace(/(?:ei|au|ie|eu|äu)ß/g, '').normalize('NFD').replace(/\u0308/g, '');
    const sharp = w => (bare(w).match(/.ß/g) || []).every(x => bare((D.head((D.forms(w)[0] || [])[0]) || [''])[0]).includes(x));
    const known = w => has(w) || w.length > 7 && !!Z.compound(D, cap(w));
    const words = (f, count) => { for (const c of list) c.t = c.t.replace(WORD, (w, at) => { const x = f(w, c.t, at); if (x && x !== w) { n[count]++; return x; } return w; }); };

    /* ---- lines nobody says ---- */
    list = list.filter((c, i) => {
      const edge = i < 6 || i >= cues.length - 8, t = c.t.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
      const ad = SITE.test(t) || CREDIT.test(t) || LINK.test(t) || edge && HAND.test(t);
      if (ad) n.ad++;
      return !ad;
    });

    /* ---- printed twice: the same line again, the line before repeated on top, two lines for the same moment ---- */
    const tops = list.filter((c, i) => i && c.s - list[i - 1].s - list[i - 1].d < 100 && list[i - 1].t.trim() && c.t.trim().startsWith(list[i - 1].t.trim().split('\n').pop() + '\n')).length;
    const rolls = tops > 4 && tops > list.length / 5;
    const out = [];
    let was = '';                                                        // the line before, as it stood in the file
    for (const c of list) {
      const p = out[out.length - 1], full = c.t.trim(), last = was.split('\n').pop();
      was = full;
      if (p && full && c.s < p.s + p.d + 40) {
        if (full === p.t.trim() && c.s < p.s + p.d) { p.d = Math.max(p.d, c.s + c.d - p.s); n.cift++; continue; }
        if (Math.abs(c.s - p.s) < 60 && Math.abs(c.s + c.d - p.s - p.d) < 200) { p.t = p.t.trim() + '\n' + full; n.cift++; continue; }
      }
      if (p && rolls && last && full.startsWith(last + '\n') && c.s - p.s - p.d < 100) { c.t = full.slice(last.length + 1); n.cift++; }
      out.push(c);
    }
    list = out;

    /* ---- who speaks and what is heard, written between the words ---- */
    const names = new Map();
    for (const c of list) for (const l of c.t.split('\n')) { const m = SAID.exec(l); if (m) names.set(m[2], (names.get(m[2]) || 0) + 1); }
    for (const c of list) {
      if (!/[[\]:(]/.test(c.t)) continue;
      const loud = loudFile || c.t === c.t.toUpperCase();
      let t = c.t.split('\n').map(l => l.replace(SAID, (all, dash, who) => {
        const shout = who === who.toUpperCase();
        if (loud || NOTICE.test(who) || !(shout ? !/^\d/.test(who) : names.get(who) > 2 && !has(who.toLowerCase()))) return all;
        n.ses++; return dash;
      })).join('\n');
      const rest = t.replace(loud ? /\[[^\]]*\]/g : /\[[^\]]*\]|\((?=[^)]*\p{Lu}{3})[^)\p{Ll}]*\)/gu, ' ');
      if (rest !== t) { if (/[\p{L}\d]/u.test(rest)) { n.ses++; t = rest.replace(/[ \t]+/g, ' ').split('\n').map(l => l.trim()).filter(l => /[^\s–—-]/.test(l)).join('\n'); } else t = t.replace(/^\s*[-–—]\s*(?=[[(])/gm, ''); }
      c.t = t;
    }

    /* ---- letters a scanner mixes up ---- */
    const swap = w => {
      if (/^l\p{Ll}/u.test(w) && !/^l[laeiouäöüy]|^lt$/.test(w)) { const x = 'I' + w.slice(1).replace(/I/g, 'l'); if (has(x.toLowerCase())) return x; }   // "lhr", "lm": no German word starts like this
      if (/^\p{Lu}*l\p{Lu}[\p{Lu}l]*$/u.test(w) && w.replace(/l/g, '').length > 3) return w.replace(/l/g, 'I');
      if (!/[I|1]/.test(w) || w === w.toUpperCase() || !/\p{Ll}I|^\p{Lu}I\p{Ll}/u.test(w) && known(w.toLowerCase())) return '';
      let x = w.replace(/(?!^)[I|1]/g, 'l');
      if (/^(?:Ma?c|O|De|La)$/.test(w.split('I')[0])) return '';
      if (/^[I|1][aeiouäöül]/.test(x) && !has(x.toLowerCase())) x = 'l' + x.slice(1);
      if (/^[|1]/.test(x)) x = 'I' + x.slice(1);
      return known(x.toLowerCase()) ? x : '';
    };
    words(swap, 'ocr');
    if (n.ocr > 2) words(w => {                                          // a scanned file: names, and the pairs that could also be right elsewhere
      if (/\p{Ll}I|^\p{Lu}I\p{Ll}/u.test(w) && !/^(?:Ma?c|De|La)I/.test(w)) return w.replace(/(?!^)I/g, 'l').replace(/^l(?=l{2}|[nmrs])/, 'I');
      if (/^l(?:ll|[nmrs])\p{Ll}{2}/u.test(w)) return 'I' + w.slice(1);
      if (!/rn|m|0|vv/.test(w) || w !== w.toLowerCase() && !/^\p{Lu}[\p{Ll}0]+$/u.test(w) || (has(w.toLowerCase()) ? solid(w.toLowerCase()) : known(w.toLowerCase()))) return '';
      const c = [...new Set([w.replace(/rn/g, 'm'), w.replace(/(?!^)m/g, 'rn'), w.replace(/0/g, 'o'), w.replace(/vv/g, 'w')])].filter(x => x !== w && x.length > 1 && has(x.toLowerCase()));
      return c.length === 1 ? c[0] : '';
    }, 'ocr');

    /* ---- a file without ä ö ü ß ---- */
    const text = list.map(c => c.t).join('\n'), many = (text.match(WORD) || []).length;
    if (many > 150 && !/[äöüß]/i.test(text)) {
      const back = dots => (w, line, at) => {
        const low = w.toLowerCase();
        if (w.length < 3 || dots && known(low)) return '';
        const ids = x => D.forms(x).map(f => f[0]), id = x => ids(x)[0], was = has(low) ? id(low) : -1;
        let c = marked(low, dots).filter(has);
        if (!dots) {
          c = c.filter(x => !/ß/.test(x) || sharp(x));
          if (was >= 0) c = c.filter(x => ids(low).some(i => ids(x).includes(i)));                                                          // "fuer", "weiss": the dictionary itself says it is the same word
          if (c.length > 1 && c.every(x => id(x) === id(c[0]))) c = [c.sort((a, b) => a.length - b.length || (b.match(/ß/g) || []).length - (a.match(/ß/g) || []).length)[0]];
          if (!c.length && was < 0 && w.length > 7) c = marked(low).filter(x => !/ß/.test(x) && Z.compound(D, cap(x)));
        } else if (!c.length && w.length > 7) c = marked(low, dots).filter(known);
        return c.length === 1 ? w === w.toUpperCase() ? c[0].toUpperCase() : w.charAt(0) === low.charAt(0) ? c[0] : cap(c[0]) : '';
      };
      const digraphs = new Set((text.toLowerCase().match(WORD) || []).filter(w => /ae|oe|ue/.test(w) && back(false)(w))).size;
      if (digraphs > 2) words(back(false), 'uml');
      else { const lost = new Set((text.toLowerCase().match(WORD) || []).filter(w => back(true)(w))).size; if (lost > 5) words(back(true), 'uml'); }
    }

    /* ---- a file in capitals ---- */
    if (loudFile) {
      let open = true;
      for (const c of list) {
        let prev = '';
        if (/^\W*(?:\.\.\.|…)/.test(c.t)) open = false;
        c.t = c.t.replace(/([.!?…:]["”“»«']?\s+|^\s*[-–—]\s*|\n[-–—]\s*)|(?<![’'`´])\p{L}+|(?<=[’'`´])\p{L}+/gu, (w, stop, at, line) => {
          if (stop) { open = true; prev = ''; return w; }
          let low = w.toLowerCase();
          if (/ss/.test(low)) { const z = low.replace(/ss/g, 'ß'), a = D.forms(z)[0], b = D.forms(low)[0]; if (has(z) && sharp(z) && (!b || a[0] === b[0])) low = z; }
          if (at && /[’'`´]/.test(line[at - 1]) && low.length < 3) return low;
          const cls = D.forms(low).slice(0, 4).map(([id]) => (D.head(id) || [])[1] || ''), N = x => x[0] === 'n' || x[0] === 'e';
          const short = cls.length ? D.head(D.forms(low)[0][0])[0] : '';
          if (short === w && w.length > 1 || cls[0] === 'b' && short.toLowerCase() === low) { open = false; return short; }
          const first = open, you = low === 'sie' && /(?:en|sind|tun)$/.test(prev);
          const up = first || you || !cls.length || N(cls[0]) || cls.some(N) && /^(?:der|die|das|den|dem|des|ein|eine|einen|einem|einer|eines|im|am|zum|zur|vom|beim|ins|mein|dein|sein|kein|unser|euer)\p{Ll}*$/u.test(prev);
          open = false; prev = low;
          return up ? cap(low) : low;
        });
        n.gross++;
        open = /[.!?…]["”“»«'’)\]]*\s*$/.test(c.t);
      }
    }

    const say = { ocr: x => `${x} tarama hatası düzeltildi`, uml: x => `${x} kelimeye ä, ö, ü, ß geri kondu`, gross: () => 'Büyük harfli yazı normale çevrildi', ad: x => `${x} reklam satırı çıkarıldı`, ses: x => `${x} konuşmacı adı ya da ses etiketi çıkarıldı`, cift: x => `${x} çift satır birleştirildi` };
    const did = Object.keys(say).filter(k => n[k]).map(k => ({ k, n: n[k], text: say[k](n[k]) }));
    return did.length ? { cues: list.map(c => [c.s, c.d, c.t]), did } : list.some((c, i) => c.t !== cues[i][2]) ? { cues: list.map(c => [c.s, c.d, c.t]), did } : null;
  };
})(globalThis.Zeile ||= {});
