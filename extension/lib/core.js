/* Replik shared helpers.
   Z.stale(cleanup) registers teardown for a disconnected extension context and returns an unsubscribe function.
   The core shows one reload notice itself; pages need no markup. Content scripts should release their own resources.
   Z.send rejects with kind gone (reload), slow (deadline; a write may still finish), or failed (or a specific server error). */
(function (Z) {
  'use strict';
  // Each isolated world (including dynamically injected frames) has its own globals.
  if (globalThis.chrome?.runtime) globalThis.browser ||= globalThis.chrome;
  if (Z.send) return;
  Z.isChrome = !!globalThis.browser?.runtime?.getURL?.('')?.startsWith('chrome-extension://');
  Z.browserName = Z.isChrome ? 'Chrome' : 'Safari';
  globalThis.Replik = Z;

  Z.packHint = lang => `${lang} → Almanca çevirisini Replik › Ayarlar › Çeviri ve çevrimdışı bölümünden kontrol et.`;

  Z.POS = { n: 'isim', v: 'fiil', a: 'sıfat', d: 'zarf', e: 'özel ad', p: 'zamir', t: 'belirteç', r: 'edat', c: 'bağlaç', q: 'edatçık', u: 'sayı', i: 'ünlem', h: 'kalıp', b: 'kısaltma', k: 'birleşik biçim' };
  Z.ARTICLE = { m: 'der', f: 'die', n: 'das' };

  // cls = class letter + gender letters, e.g. "nm", "nfm", "v"
  Z.genders = cls => (cls && cls[0] === 'n' ? [...cls.slice(1)].filter(g => Z.ARTICLE[g]) : []);
  Z.article = cls => {
    const g = Z.genders(cls);
    return g.length ? g.map(x => Z.ARTICLE[x]).join('/') : cls && cls[0] === 'n' ? 'die (çoğul)' : '';
  };
  Z.gender = cls => { const g = Z.genders(cls); return g.length === 1 ? g[0] : ''; };
  Z.withArticle = (w, cls) => { const g = Z.genders(cls); return g.length ? g.map(x => Z.ARTICLE[x]).join('/') + ' ' + w : cls === 'n' ? 'die ' + w : w; };
  Z.key = (w, cls) => w + '|' + cls;

  const DET = {
    De: 'dişil ya da çoğul · Nominativ / Akkusativ', Den: 'eril Akkusativ ya da çoğul Dativ', Dem: 'eril ya da nötr Dativ',
    Der: 'dişil Dativ / Genitiv ya da çoğul Genitiv', Des: 'eril ya da nötr Genitiv', Ds: 'nötr · Nominativ / Akkusativ'
  };

  function person(form, code, e) {
    const f = form.toLowerCase().split(' ')[0];
    const pr3 = (e && e.v && e.v[0] || '').split(' ')[0].toLowerCase();
    if (code === 'pr') {
      if (pr3 && f === pr3) return /t$/.test(f) ? 'er / sie / es' + (/^(ge)?/.test(f) && e.w.toLowerCase().startsWith(f.slice(0, -1)) ? ' · ihr' : '') : 'ich · er / sie / es';
      if (/st$/.test(f)) return 'du';
      if (/en$|rn$|ln$|tun$/.test(f)) return 'wir / sie / Sie';
      if (/t$/.test(f)) return 'ihr';
      return 'ich';
    }
    if (/st$/.test(f)) return 'du';
    if (/n$/.test(f)) return 'wir / sie / Sie';
    if (/tet$|[^aeiou]t$/.test(f) && f !== (e && e.v && e.v[1] || '').split(' ')[0].toLowerCase()) return 'ihr';
    return 'ich · er / sie / es';
  }

  /** Short Turkish note on the inflected form that was met in the text. */
  Z.formNote = function (code, form, cls, e) {
    if (!code) return '';
    const p = (cls || '')[0];
    if (DET[code]) return DET[code];
    if (p === 'v') {
      const aux = e && e.aux && e.aux.length ? (e.aux.includes('sein') ? (e.aux.includes('haben') ? 'ist/hat' : 'ist') : 'hat') : 'hat';
      return {
        pr: 'şimdiki zaman · ' + person(form, 'pr', e), pt: 'geçmiş (Präteritum) · ' + person(form, 'pt', e),
        pp: 'Partizip II · ' + aux + ' … ' + form, pa: 'Partizip I · “-en, -erek”', zu: 'zu’lu mastar', im: 'emir', k1: 'Konjunktiv I (dolaylı anlatım)', k2: 'Konjunktiv II · “-se, -erdi”'
      }[code] || '';
    }
    return { pl: 'çoğul', ge: 'Genitiv', da: p === 'n' ? 'Dativ' : 'Dativ eki', ac: 'Akkusativ', co: 'karşılaştırma · “daha”', su: 'en üstünlük · “en”', di: 'küçültme (-chen / -lein)', x: '' }[code] || '';
  };

  /** Short gloss for the form met in the text; "möchte" means "want", not "like". */
  /* Words that belong together although others stand between them: token.l = [{k, t, p, id, g, n}], see lib/bund.js */
  const BONDS = { verb: 'Ayrılabilir fiil', phrase: 'Kalıp', pattern: 'Edatlı kalıp', pair: 'İkili bağlaç' };
  Z.bondName = l => l.k === 'verb' && /^sich /.test(l.t) ? 'Dönüşlü fiil' : l.k === 'tense' ? l.n || 'Fiil birliği' : BONDS[l.k] || 'Kalıp';
  /** is the head the whole itself? "Lust haben" is filed under "haben", but does not mean it */
  Z.named = (l, hd) => !/^(phrase|pattern)$/.test(l.k) || hd[0] === l.t;
  /** its parts as they stand in the text: "ruft … an". word(line, index) → a word */
  Z.bondText = (l, word) => l.p.map(([i, j], n) => { const q = l.p[n - 1]; return (!q ? '' : q[0] === i && q[1] === j - 1 ? ' ' : ' … ') + word(i, j); }).join('');
  /** one line for a tooltip: "Ayrılabilir fiil: ruft … an → anrufen — aramak"; the Turkish only where it is not that of the word itself */
  Z.bondLine = (l, tok, heads, word) => {
    const text = Z.bondText(l, word), hd = l.id != null && heads[l.id], tr = l.g || (hd && l.id !== (tok.c[0] || [])[0] && Z.named(l, hd) ? hd[4] : '');
    return `${Z.bondName(l)}: ${text}${l.t !== text ? ' → ' + l.t : ''}${tr ? ' — ' + tr : ''}`;
  };
  /** the same word in a text whose lines have other numbers */
  Z.reline = (t, by) => !by || !t.k && !t.l ? t : { ...t, ...(t.k ? { k: [t.k[0] + by, t.k[1]] } : {}), ...(t.l ? { l: t.l.map(l => ({ ...l, p: l.p.map(([i, j]) => [i + by, j]) })) } : {}) };
  /** lights up what a word belongs to, wherever root shows it; without a word: the light goes out */
  Z.light = (root, tok, own) => {
    for (const x of root.querySelectorAll('.twin')) x.classList.remove('twin');
    const at = new Set(((tok && tok.l) || []).flatMap(l => l.p.map(p => p.join())));
    if (at.size) for (const x of root.querySelectorAll('.w')) if (x !== own && x._z && at.has(x._z.join())) x.classList.add('twin');
  };
  Z.gloss = (form, h) => h[0] === 'mögen' && /^möchte(st|n|t)?$/i.test(form) ? 'istemek (kibar)' : h[4];

  /** class letter -> Wortgarten's name for the word class */
  Z.KIND = { n: 'noun', v: 'verb', a: 'adjective', d: 'adverb', p: 'pronoun', t: 'article', r: 'preposition', c: 'conjunction', q: 'particle', u: 'numeral', i: 'interjection', h: 'phrase', k: 'contraction' };
  /** one spelling for comparing words: without article or "sich", lower case */
  Z.canon = w => String(w || '').normalize('NFC').trim().replace(/\s+/g, ' ').replace(/^(?:der|die|das|dem|den|des|sich)\s+/i, '').toLocaleLowerCase('de');
  const LOOSE = /^(?:adjective|adverb|particle)$/;                     // "schnell" is one word to learn, whatever the class
  /** Is a Wortgarten card (its class name and article) the same word as cls? Unknown class or article fits everything. */
  Z.sameWord = function (cls, kind, article) {
    const k = Z.KIND[(cls || '')[0]] || '', g = Z.genders(cls);
    return (!k || !kind || k === kind || LOOSE.test(k) && LOOSE.test(kind)) && (!article || !g.length || g.some(x => Z.ARTICLE[x] === article));
  };
  /** How well Wortgarten says a word is known: 2 settled · 1 being learned · -1 not there. garden = {canon: [[kind, article, level], …]} */
  Z.gardenLevel = function (garden, word, cls) {
    const c = Z.canon(word);
    let best = -1;
    if (garden && Object.hasOwn(garden, c)) for (const x of garden[c]) if (x[2] > best && Z.sameWord(cls, x[0], x[1])) best = x[2];
    if (best < 0 && /e$/.test(word) && (cls === 'nm' || cls === 'nn')) return Z.gardenLevel(garden, word + (cls === 'nm' ? 'r' : 's'), cls);     // "der Beamte" there as "Beamter"
    return best;
  };

  const CLOSED = 'eukbi';                                              // names, numbers, contractions, abbreviations, interjections: never "new"
  /** 'new' | 'saved' | 'known' for one dictionary head. state = {settings, saved:{key: transfer state}, known:{key:0|1}, garden} */
  Z.status = function (state, word, cls, rank) {
    const k = Z.key(word, cls), answer = state.known[k], s = state.saved[k];
    if (answer === 1) return 'known';
    const level = Z.gardenLevel(state.garden, word, cls);
    if (level === 2 && answer !== 0) return 'known';
    if (level === 1 || s && s !== 'gone') return 'saved';
    if (answer === 0) return 'new';
    if (CLOSED.includes(cls[0])) return 'known';
    return rank && rank <= state.settings.known ? 'known' : 'new';
  };

  /** what share of the words is known, and which are new; best to learn first: frequent in German and in this video */
  Z.summary = function (v, state) {
    const m = new Map(); let all = 0, ok = 0;
    v.tok.forEach((line, i) => line.forEach((t, j) => {
      const id = t.c[0] && t.c[0][0], hd = id != null && v.heads[id];
      if (!hd || t.f || hd[1][0] === 'e' || t.k && (t.k[0] < i || t.k[0] === i && t.k[1] < j)) return;
      const s = Z.status(state, hd[0], hd[1], hd[2]);
      all++; if (s === 'known') ok++;
      const x = m.get(id); if (x) x.n++; else m.set(id, { id, h: hd, n: 1, i, j, s });
    }));
    const list = [...m.values()], score = x => (x.h[2] || 6e4) / x.n;
    return { all, ok, fresh: list.filter(x => x.s === 'new').sort((a, b) => score(a) - score(b)), saved: list.filter(x => x.s === 'saved').sort((a, b) => a.i - b.i) };
  };

  /** Where a saved word stands on its way to Wortgarten. act: what is left to do for it ('' nothing) */
  Z.transfer = function (r, wg) {
    const t = r.wg || { s: 'wait' };
    if (t.s === 'sent') return { s: 'sent', text: 'Wortgarten’da', act: '' };
    if (t.s === 'have') return { s: 'have', text: 'Wortgarten’da zaten vardı, ona dokunulmadı', act: '' };
    if (t.s === 'gone') return { s: 'gone', text: 'Wortgarten’dan silinmiş', act: 'again' };
    if (!r.tr) return { s: 'wait', text: 'Türkçe anlamı eksik', act: 'meaning' };
    if (!wg || !wg.ready) return { s: 'wait', text: 'Sırada', act: '' };
    if (!wg.on) return { s: 'wait', text: wg.ended ? 'Sırada: Wortgarten oturumu kapanmış' : 'Sırada: Wortgarten’a bağlı değil', act: 'connect', cta: wg.ended ? 'Giriş yap' : 'Bağlan' };
    if (wg.problem) return { s: 'wait', text: wg.problem.kind === 'offline' ? 'Sırada: bağlantı gelince gider' : 'Gönderilemedi: ' + wg.problem.text, act: 'retry' };
    return { s: 'wait', text: t.err ? 'Gönderilemedi: ' + t.err : 'Sırada', act: 'retry' };
  };
  /** the connection to Wortgarten in one line */
  Z.gardenLine = function (g) {
    const n = g.waiting - g.missing, wait = n > 0 ? `${n} kelime sırada` : '';
    if (!g.ready) return 'Bu kurulumda Wortgarten adresi yok; kelimeler dosya olarak aktarılabilir.';
    if (!g.on) return [g.ended ? 'Oturum kapanmış' : 'Bağlı değil', wait].filter(Boolean).join(' · ');
    const at = g.at ? 'son eşitleme ' + new Date(g.at).toLocaleTimeString('tr', { hour: '2-digit', minute: '2-digit' }) : '';
    return [g.problem ? g.problem.text : '', wait, `${(g.cards || 0).toLocaleString('tr')} kart`, at].filter(Boolean).join(' · ');
  };
  /** where the form that was met stands in its sentence: [start, end] or null */
  Z.spot = function (x) {
    const f = String(x.form || ''), t = String(x.de || ''), letter = /[\p{L}\p{N}]/u;
    for (let i = f ? t.indexOf(f) : -1; i >= 0; i = t.indexOf(f, i + 1)) if (!letter.test(t[i - 1] || '') && !letter.test(t[i + f.length] || '')) return [i, i + f.length];
    return null;
  };

  /** the page a sentence comes from, on YouTube at its very second */
  Z.exampleLink = x => x && x.url ? x.url + (x.t != null && /[?&]v=/.test(x.url) ? '&t=' + Math.max(0, Math.floor(x.t)) + 's' : '') : '';

  Z.LANG = { t: 'Türkçe', e: 'İngilizce', d: 'Almanca' };
  Z.TR_LANGS = { tr: 'Türkçe', en: 'İngilizce', fr: 'Fransızca' };
  Z.trLang = s => { const l = s && typeof s === 'object' ? s.trLang : s; return typeof l === 'string' && Object.hasOwn(Z.TR_LANGS, l) ? l : 'tr'; };
  Z.trLangName = s => Z.TR_LANGS[Z.trLang(s)];
  Z.SOURCE = { d: 'de.wiktionary.org', t: 'tr.wiktionary.org', e: 'en.wiktionary.org', w: 'wikdict.com', o: 'Wortgarten listen', z: 'Replik (elle yazıldı)' };

  Z.fold = s => String(s || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/ß/g, 'ss');
  Z.minutes = sec => Math.floor(Math.max(0, Number(sec) || 0) / 60);
  Z.clock = sec => { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = String(sec % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
  Z.day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  Z.hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };

  /** de: how much of the German line is written: 'full' · 'new' known words melt into a thin line · 'hide' all of them do.
      sign: r e s in front of nouns, for whoever cannot rely on colours. theme: 'auto' | 'light' | 'dark'. sites: {host: 'always'|'off'} */
  Z.DEFAULTS = {
    on: true, foreign: true, mend: true, de: 'full', tr: 'show', trLang: 'tr', gender: true, sign: false, markNew: true, follow: true, autoPause: false, hoverPause: true, panel: true, scenes: true, texts: true, about: true, aboutTr: false,
    size: 1, place: 'bottom', known: 1500, goal: 20, keys: true, voice: '', rate: 0.9, slowRate: 0.75, theme: 'auto', sites: {}
  };

  /** Applies user theme preference ('auto' | 'light' | 'dark') to an extension document or shadow host. */
  Z.applyTheme = function (el, theme) {
    if (!el || !el.style) return;
    const t = theme === 'light' || theme === 'dark' ? theme : 'light dark';
    el.style.colorScheme = t;
    if (el.dataset) el.dataset.theme = theme === 'light' || theme === 'dark' ? theme : 'auto';
  };

  /** Tiny DOM builder: creates nodes directly (YouTube enforces Trusted Types). */
  Z.h = function (tag, props, ...kids) {
    const [name, ...cls] = tag.split('.');
    const el = document.createElement(name || 'div');
    if (cls.length) el.className = cls.join(' ');
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'on') for (const [t, f] of Object.entries(v)) el.addEventListener(t, f);
      else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
      else if (k === 'data') Object.assign(el.dataset, v);
      else if (k in el && !/^(aria.*|list|role|spellcheck|autocorrect)$/.test(k)) el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : String(kid));
    return el;
  };

  const ICONS = {
    speak: 'M4 9v6h4l5 4V5L8 9H4zm12.5 3a4 4 0 0 0-2-3.5v7a4 4 0 0 0 2-3.5zm-2-7.8v2.1a6 6 0 0 1 0 11.4v2.1a8 8 0 0 0 0-15.6z',
    prev: 'M7 6h2v12H7zM19 6v12l-9-6z', next: 'M15 6h2v12h-2zM5 6v12l9-6z', repeat: 'M7 7h9v3l4-4-4-4v3H5v7h2zm10 10H8v-3l-4 4 4 4v-3h11v-7h-2z',
    loop: 'M17 17H7v-3l-4 4 4 4v-3h12v-6h-2v4zM7 7h10v3l4-4-4-4v3H5v6h2V7zm4 4h2v2h-2v-2z',
    close: 'M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.600 13.400 4.300 19.700 2.900 18.300 9.200 12 2.900 5.700 4.300 4.300l6.300 6.300 6.300-6.300z',
    check: 'M9 16.2 4.800 12l-1.400 1.400L9 19 21 7l-1.400-1.400z', plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z', play: 'M8 5v14l11-7z', pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
    up: 'M7.400 15.400 12 10.800l4.600 4.600L18 14l-6-6-6 6z', down: 'M7.400 8.600 12 13.200l4.600-4.600L18 10l-6 6-6-6z',
    left: 'M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z', right: 'M10 6 8.6 7.4 13.2 12l-4.6 4.6L10 18l6-6z',
    search: 'M10 4a6 6 0 1 0 3.700 10.700l5 5 1.400-1.400-5-5A6 6 0 0 0 10 4zm0 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8z',
    bookmark: 'M6 4c-1.1 0-2 .9-2 2v15l8-3.5L20 21V6c0-1.1-.9-2-2-2H6zm0 2h12v11.9l-6-2.6-6 2.6V6z',
    bookmarkFill: 'M6 4c-1.1 0-2 .9-2 2v15l8-3.5L20 21V6c0-1.1-.9-2-2-2H6z',
    copy: 'M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z',
    external: 'M14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7zm-9 2c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2v-7h-2v7H5V7h7V5H5z',
    trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
    quote: 'M6 17h3l2-4V7H5v6h3l-2 4zm8 0h3l2-4V7h-6v6h3l-2 4z',
    film: 'M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4h-4z',
    book: 'M18 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 4h5v8l-2.5-1.5L6 12V4z',
    link: 'M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z',
    sliders: 'M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z',
    gear: 'M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zm8.500 5.100v-3.200l-2.300-.6-.6-1.400 1.200-2.100-2.300-2.300-2.100 1.200-1.400-.6L12.400 2.300H9.600L9 4.600l-1.400.6-2.100-1.200-2.300 2.300 1.200 2.100-.6 1.400-2.300.6v3.200l2.300.6.6 1.400-1.200 2.100 2.300 2.300 2.100-1.200 1.400.6.6 2.300h3.200l.6-2.300 1.400-.6 2.100 1.200 2.300-2.300-1.200-2.100.6-1.400z',
    sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 1h2v3h-2V1zm0 19h2v3h-2v-3zM1 11h3v2H1v-2zm19 0h3v2h-3v-2zM3.51 4.93l1.42-1.42 2.12 2.12-1.42 1.42-2.12-2.12zm13.44 13.44l1.42-1.42 2.12 2.12-1.42 1.42-2.12-2.12zm2.12-14.86l1.42 1.42-2.12 2.12-1.42-1.42 2.12-2.12zM5.63 16.95l1.42 1.42-2.12 2.12-1.42-1.42 2.12-2.12z',
    moon: 'M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.389 5.389 0 0 1-4.4 2.26 5.403 5.403 0 0 1-3.14-9.8c-.44-.06-.9-.1-1.36-.1z',
    download: 'M5 20h14v-2H5v2zM11 3h2v9.17l3.59-3.58L18 10l-6 6-6-6 1.41-1.41L11 12.17V3z',
    list: 'M4 6h16v2H4zm0 5h12v2H4zm0 5h16v2H4z',
    translate: 'M12.87 15.07l-2.54-2.51.03-.03A17.52 17.52 0 0 0 14.07 6H17V4h-7V2H8v2H1v2h11.17C11.5 7.92 10.44 9.75 9 11.35 8.07 10.32 7.3 9.19 6.69 8h-2c.73 1.63 1.73 3.17 2.98 4.56l-5.09 5.02L4 19l5-5 3.11 3.11.76-2.04zM18.5 10h-2L12 22h2l1.12-3h4.75L21 22h2l-4.5-12zm-2.62 7 1.62-4.33L19.12 17h-3.24z',
    filter: 'M3 4h18v2l-7 8v6l-4-2v-4L3 6V4z',
    more: 'M6 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
    home: 'M12 5.700l5 4.500V18h-2v-6H9v6H7v-7.800l5-4.500M12 3 2 12h3v8h6v-6h2v6h6v-8h3z',
    compass: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm-5.500-2.500 7.510-3.490L17.500 6.500 9.990 9.990 6.500 17.500zm5.500-6.600a1.100 1.100 0 1 1 0 2.200 1.100 1.100 0 0 1 0-2.200z',
    info: 'M11 7h2v2h-2V7zm0 4h2v6h-2v-6zm1-9a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z',
    warn: 'M12 5.990 19.530 19H4.470L12 5.990M12 2 1 21h22L12 2zm1 14h-2v2h2v-2zm0-6h-2v4h2v-4z',
    page: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm4 18H6V4h7v5h5v11zM8 12h8v2H8v-2zm0 4h8v2H8v-2z',
    audio: 'M12 3a9 9 0 0 0-9 9v7a2 2 0 0 0 2 2h3v-8H5v-1a7 7 0 0 1 14 0v1h-3v8h3a2 2 0 0 0 2-2v-7a9 9 0 0 0-9-9z',
    undo: 'M12.500 8c-2.650 0-5.050.990-6.900 2.600L2 7v9h9l-3.620-3.620A8 8 0 0 1 20.100 16l2.370-.780A10.500 10.500 0 0 0 12.500 8z',
    edit: 'M3 17.250V21h3.750L17.810 9.940l-3.750-3.750L3 17.250zM20.710 7.040a1 1 0 0 0 0-1.410l-2.340-2.340a1 1 0 0 0-1.410 0l-1.830 1.830 3.750 3.750 1.830-1.830z',
    slow: 'M10 7.5v9l6-4.5-6-4.5zM11 4.07V2.05c-2.01.2-3.84 1-5.32 2.21L7.1 5.69c1.11-.86 2.44-1.44 3.9-1.62zM5.69 7.1L4.26 5.68C3.05 7.16 2.25 8.99 2.05 11h2.02c.18-1.46.76-2.79 1.62-3.9zM4.07 13H2.05c.2 2.01 1 3.84 2.21 5.32l1.43-1.43c-.86-1.1-1.44-2.43-1.62-3.89zm1.61 6.74C7.16 20.95 9 21.75 11 21.95v-2.02c-1.46-.18-2.79-.76-3.9-1.62l-1.42 1.43zM22 12c0 5.16-3.92 9.42-8.95 9.95v-2.02C16.97 19.41 20 16.05 20 12s-3.03-7.41-6.95-7.93V2.05C18.08 2.58 22 6.84 22 12z'
  };
  Z.icon = function (name, size = 18) {
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('aria-hidden', 'true');
    if (name === 'help' || name === 'contrast') {
      const mk = (tag, attrs) => { const n = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
      if (name === 'contrast') {
        svg.append(
          mk('circle', { cx: '12', cy: '12', r: '8.25', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8' }),
          mk('path', { d: 'M12 3.75a8.25 8.25 0 0 1 0 16.5z', fill: 'currentColor' })
        );
      } else {
        svg.append(
          mk('circle', { cx: '12', cy: '12', r: '9.25', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.75' }),
          mk('path', { d: 'M9.35 9.35a2.65 2.65 0 1 1 3.72 2.42c-.7.33-1.07.88-1.07 1.63v.5', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.75', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
          mk('circle', { cx: '12', cy: '17.15', r: '1.05', fill: 'currentColor' })
        );
      }
      return svg;
    }
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', ICONS[name] || ICONS.play); p.setAttribute('fill', 'currentColor'); svg.append(p); return svg;
  };
  Z.nextTheme = function (cur, dark) {
    const t = cur === 'light' || cur === 'dark' ? cur : 'auto';
    if (t === 'auto') return dark ? 'light' : 'dark';
    if (t === 'light') return dark ? 'dark' : 'auto';
    return dark ? 'auto' : 'light';
  };
  Z.themeIcon = (mode, size = 17) => Z.icon(mode === 'light' ? 'sun' : mode === 'dark' ? 'moon' : 'contrast', size);

  /** Inline SVG mark matching the app icon. */
  Z.brandMark = function (size = 20) {
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    const el = (tag, attrs) => { const n = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'rmark');
    svg.append(
      el('rect', { x: '1', y: '1', width: '22', height: '22', rx: '6', fill: '#16181d' }),
      el('path', { d: 'M8.2 14.4V6.6h3.8c1.8 0 2.9.88 2.9 2.3 0 1.05-.58 1.8-1.56 2.12l1.96 3.38h-2.25l-1.7-3.02h-1.15v3.02H8.2zm2-4.55h1.52c.78 0 1.24-.34 1.24-.98 0-.62-.46-.96-1.24-.96H10.2v1.94z', fill: '#f5f6f8' }),
      el('rect', { x: '6.2', y: '17.2', width: '11.6', height: '2.3', rx: '1.15', fill: '#f5c542' })
    );
    return svg;
  };

  /** the device, for the few texts that name it; an iPad says it is a Macintosh, but one that takes several fingers */
  const nav = globalThis.navigator || {}, ua = nav.userAgent || '';
  Z.device = /iPhone|iPod/.test(ua) ? 'iPhone' : /iPad/.test(ua) || /Macintosh/.test(ua) && nav.maxTouchPoints > 1 ? 'iPad' : 'Mac';
  if (Z.isChrome && !/Mac/.test(nav.platform || ua)) Z.device = 'PC';
  Z.here = { PC: 'bu cihazda', iPhone: 'bu iPhone’da', iPad: 'bu iPad’de', Mac: 'bu Mac’te' }[Z.device];

  /** What the popup and the background can ask of a page: youtube/app.js and reader/reader.js enter their functions here. */
  Z.ops ||= {};
  /** Calls one of them. No message, because after an update Safari on an iPhone delivers none to pages until it is started anew.
   *  A page that was open during the update keeps the old copy, which is dead: it gives no answer.
   *  Checks all frames so embedded players answer the popup too. */
  Z.tell = async (tab, op, arg = null) => {
    const all = op === 'state' || op === 'open' || op === 'close' || op === 'panel';
    const res = await browser.scripting.executeScript({
      target: { tabId: tab, ...(all ? { allFrames: true } : {}) }, injectImmediately: true, args: [browser.runtime.getURL(''), op, arg],
      func: (home, op, arg) => (globalThis.browser ||= globalThis.chrome).runtime.getURL('') === home && globalThis.Zeile?.ops?.[op]?.(arg) || null
    });
    if (!all || res.length <= 1) return res[0] && res[0].result || null;
    const vals = res.map(r => r && r.result).filter(Boolean);
    return vals.find(v => 'status' in v && v.id) || vals.find(v => v.reader) || vals.find(v => 'status' in v) || vals[0] || null;
  };

  const staleText = 'Replik güncellendi.';
  const lose = new Set();
  let lost = false;
  const fault = (kind, text) => Object.assign(new Error(text), { kind });
  const gone = () => fault('gone', staleText + ' Sayfayı yenile.');
  Z.stale = function (cleanup) {
    if (lost) cleanup();
    else lose.add(cleanup);
    return () => lose.delete(cleanup);
  };

  function disconnect() {
    if (lost) return;
    lost = true;
    for (const cleanup of lose) { try { cleanup(); } catch (e) { console.warn('Replik', e); } }
    lose.clear();
    const doc = globalThis.document;
    if (!doc) return;
    doc.dispatchEvent(new Event('zeile:neu'));               // existing video and mirror teardown
    doc.dispatchEvent(new Event('zeile:cut'));
    const show = () => {
      if (!doc.body || doc.getElementById('zeile-reload')) return;
      const host = Z.h('div', { id: 'zeile-reload', style: { all: 'initial', position: 'fixed', inset: 'auto 12px 12px', 'z-index': '2147483647', 'pointer-events': 'none' } });
      const root = host.attachShadow({ mode: 'open' });
      const button = Z.h('button', { type: 'button', on: { click: () => location.reload() }, style: { font: 'inherit', cursor: 'pointer', padding: '6px 10px' } }, 'Sayfayı yenile.');
      root.append(Z.h('div', { role: 'status', style: { width: 'fit-content', 'max-width': '100%', margin: 'auto', display: 'flex', 'flex-wrap': 'wrap', 'align-items': 'center', gap: '8px', padding: '8px 12px', 'border-radius': '10px', border: '1px solid #646b77', background: 'Canvas', color: 'CanvasText', font: '14px system-ui', 'pointer-events': 'auto', 'color-scheme': 'light dark' } }, staleText, button));
      doc.body.append(host);
    };
    if (doc.body) show();
    else doc.addEventListener('DOMContentLoaded', show, { once: true });
  }

  const budgets = {
    translate: 180000, mend: 180000, hear: 180000, prepare: 90000, canTranslate: 45000,
    analyse: 60000, heal: 60000, search: 45000, entry: 45000, save: 45000, find: 45000,
    shelve: 60000, shelved: 45000, import: 90000, export: 60000, saveMany: 90000,
    extSubs: 45000, fetchSub: 18000, send: 60000, sync: 90000, garden: 45000
  };
  // A responsive heartbeat is not an answer: it may extend confidence in the channel, never the request deadline.
  Z.send = function (op, data, wait = 0) {
    if (lost) return Promise.reject(gone());
    const budget = Math.max(Object.hasOwn(budgets, op) ? budgets[op] : 20000, Number.isFinite(wait) ? wait : 0);
    return new Promise((resolve, reject) => {
      let ended = false, check, watchdog, probing = 0;
      const finish = (ok, r) => {
        if (ended) return;
        ended = true; clearTimeout(check); clearTimeout(watchdog); clearTimeout(end); off();
        (ok ? resolve : reject)(r);
      };
      const off = Z.stale(() => finish(false, gone()));
      const end = setTimeout(() => finish(false, fault('slow', 'Replik henüz yanıt vermedi. Durumu kontrol edip yeniden dene.')), budget);
      const raw = m => { try { return Promise.resolve(browser.runtime.sendMessage(m)); } catch (e) { return Promise.reject(e); } };
      const invalid = e => /context invalidated|extension (?:context |page )?(?:invalid|unloaded)|receiving end does not exist|not connected to an extension/i.test(String(e && e.message || e));
      function probe(onAlive) {
        const n = ++probing;
        clearTimeout(check);
        clearTimeout(watchdog);
        watchdog = setTimeout(() => { if (!ended) disconnect(); }, 4000);
        raw({ op: 'ping' }).then(r => {
          if (ended || n !== probing) return;
          clearTimeout(watchdog);
          if (r === true || r && r.error) onAlive();
          else disconnect();
        }, () => { if (!ended && n === probing) disconnect(); });
      }
      function checkAgain() { check = setTimeout(() => probe(checkAgain), 4000); }
      checkAgain();
      const failed = () => finish(false, fault('failed', 'Replik işlemi tamamlayamadı. Yeniden dene.'));
      raw({ ...data, op }).then(r => {
        if (ended) return;
        if (r === undefined) { probe(failed); return; }
        if (r && r.error) {
          if (r.kind === 'gone') disconnect();
          else finish(false, fault(r.kind || 'failed', r.error));
        } else finish(true, r);
      }, e => {
        if (ended) return;
        if (invalid(e)) disconnect();
        else probe(failed);
      });
    });
  };

  /** Read German aloud with the system voice. */
  Z.utterance = function (text, s = Z.DEFAULTS) {
    const voices = speechSynthesis.getVoices().filter(v => /^de/i.test(v.lang));
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'de-DE'; u.rate = s.rate || 0.9;
    u.voice = voices.find(v => v.voiceURI === s.voice) || voices.find(v => /premium|enhanced|siri/i.test(v.voiceURI)) || voices.find(v => /anna|petra|markus|viktor/i.test(v.name)) || voices[0] || null;
    return u;
  };
  Z.speak = function (text, s) {
    if (!globalThis.speechSynthesis) return false;
    speechSynthesis.cancel(); speechSynthesis.speak(Z.utterance(text, s));
    return true;
  };

  /** .912 → "%91’ini": the Turkish accusative follows the spoken number */
  Z.pct = function (x) {
    const n = Math.floor(100 * x), t = n % 10, z = Math.floor(n / 10) % 10;
    const end = n === 100 ? 'ünü' : n === 0 ? 'ını' : t ? ['', 'ini', 'sini', 'ünü', 'ünü', 'ini', 'sını', 'sini', 'ini', 'unu'][t] : ['', 'unu', 'sini', 'unu', 'ını', 'sini', 'ını', 'ini', 'ini', 'ını'][z];
    return `%${n}’${end}`;
  };

  /**
   * Keeps a page's copy of the state fresh. get() → state { settings, known, saved, garden } or null · hit(): something changed
   * Returns garden(max): asks what Wortgarten already holds, from the server when the last answer is older than max (ms)
   */
  Z.watch = function (get, hit) {
    let asked = 0;
    const garden = max => {
      clearTimeout(asked);
      asked = setTimeout(async () => {
        const r = await Z.send('garden', max ? { max } : {}).catch(() => null), st = get();
        if (!st || !r || !r.garden || JSON.stringify(r.garden) === JSON.stringify(st.garden)) return;
        st.garden = r.garden; hit();
      }, 400);
    };
    const changes = browser.storage.onChanged;
    const changed = (ch, area) => {
      const st = get(); let any = false;
      if (area !== 'local' || !st) return;
      for (const [k, c] of Object.entries(ch)) {
        if (k.startsWith('w:')) { const key = k.slice(2), n = c.newValue && (c.newValue.wg || { s: 'wait' }).s; if (st.saved[key] !== n) { if (n) st.saved[key] = n; else delete st.saved[key]; any = true; } }
        else if (k === 'known') { st.known = c.newValue || {}; any = true; }
        else if (k === 'wg:garden') garden();
        else if (k === 'settings') { const n = { ...Z.DEFAULTS, ...c.newValue }; if (JSON.stringify(n) !== JSON.stringify(st.settings)) { st.settings = n; any = true; } }
      }
      if (any) hit();
    };
    changes.addListener(changed);
    const dispose = () => { clearTimeout(asked); changes.removeListener(changed); };
    const off = Z.stale(dispose);
    garden.dispose = () => { off(); dispose(); };
    return garden;
  };

  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
