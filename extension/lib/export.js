/* Replik: word list as CSV, Anki text or Wortgarten import file. Input: word records from the store. */
(function (Z) {
  'use strict';
  const ART = { m: 'der', f: 'die', n: 'das' };
  const PAGE = { d: 'https://de.wiktionary.org/wiki/', t: 'https://tr.wiktionary.org/wiki/', e: 'https://en.wiktionary.org/wiki/' };
  const article = r => Z.genders(r.cls).map(g => ART[g]).join('/');
  const full = r => (article(r) ? article(r) + ' ' : '') + r.w;
  const link = Z.exampleLink;
  const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  /** word forms worth learning with the word: plural, or the three verb forms */
  Z.forms = r => {
    if (r.cls?.[0] !== 'v') return Array.isArray(r.pl) && typeof r.pl[0] === 'string' && r.pl[0] ? 'die ' + r.pl[0] : '';
    if (!Array.isArray(r.v)) return ''; // older imports may still have malformed forms
    const parts = r.v.slice(0, 2).filter(x => typeof x === 'string' && x);
    if (typeof r.v[2] === 'string' && r.v[2]) parts.push((Array.isArray(r.aux) && r.aux.includes('sein') ? 'ist ' : 'hat ') + r.v[2]);
    return parts.join(' · ');
  };

  /** Semicolons: Excel and Numbers set to Turkish or German split there, a comma is their decimal sign. */
  Z.toCSV = function (list) {
    const cell = s => {
      s = String(s ?? '');
      if (/^[\s\u0000-\u001f\u007f\u200b]*[=+@＋＠＝－-]|^[\t\r\n]/u.test(s)) s = "'" + s;
      return /[",;\t\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const rows = [['Almanca', 'Artikel', 'Biçimler', 'Türkçe', 'Örnek', 'Örnek (Türkçe)', 'Kaynak', 'Not', 'Eklendi']];
    for (const r of list) { const x = r.ex?.[0] || {}; rows.push([r.w, article(r), Z.forms(r), r.tr, x.de, x.tr, link(x), r.note, Z.day(new Date(r.at))]); }
    return '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n') + '\r\n';
  };

  /** Anki reads the header lines itself: tab separated, HTML on, tags in column 3. */
  Z.toAnki = function (list) {
    // one row per card: a line break inside a field becomes <br>, a tab a space
    const clean = s => String(s).replace(/\t+/g, ' ').replace(/\r\n?|\n/g, '<br>');
    const out = ['#separator:tab', '#html:true', '#tags column:3'];
    for (const r of list) {
      const x = r.ex?.[0], de = String(x?.de || ''), form = x?.form || '', i = form ? de.indexOf(form) : -1;
      const mark = i < 0 ? esc(de) : esc(de.slice(0, i)) + '<b>' + esc(form) + '</b>' + esc(de.slice(i + form.length));
      const front = esc(r.w).replace(/^(\s*)#/, '$1&#35;');
      const back = ['<b>' + esc(r.tr || '') + '</b>', esc(full(r)), esc(Z.forms(r)), x && x.tr ? '<i>' + esc(x.tr) + '</i>' : '', esc(r.note || '')].filter(Boolean).join('<br>');
      out.push([clean(front + (mark ? '<br><br>' + mark : '')), clean(back), 'replik'].join('\t'));
    }
    return out.join('\n') + '\n';
  };

  /** Why a word cannot become a card yet: '' | 'meaning' (no Turkish meaning) | 'word' (nothing or far too long) */
  Z.cardProblem = r => !r.w || r.w.length > 190 ? 'word' : !String(r.tr || '').trim() ? 'meaning' : '';

  /** Where the word was met: "Replik · Easy German 605 · youtu.be/…?t=83". The sentence joins in only when nobody checked it (automatic subtitles). */
  function met(r, x) {
    const out = ['Replik'];
    if (x.de && x.auto) out.push('otomatik altyazı: „' + cut(x.de, 300) + '“');
    if (x.title) out.push(cut(x.title, 120));
    const v = /[?&]v=([\w-]{6,20})/.exec(x.url || '');
    if (v) out.push('youtu.be/' + v[1] + (x.t > 0 ? '?t=' + Math.floor(x.t) : ''));
    else if (x.url) { try { out.push(new URL(x.url).host); } catch { /* not an address */ } }
    return (r.note ? r.note.trim() + '\n' : '') + out.join(' · ');
  }
  const cut = (s, n) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };

  /** One saved word as a new Wortgarten card. The same record and id always give the same card, so sending it twice changes nothing. */
  Z.toCard = function (r, id) {
    const g = Z.genders(r.cls), c = (r.cls || '')[0], x = r.ex && r.ex?.[0] || {}, page = [...(r.q || '')].find(q => PAGE[q]);
    const card = {
      id, word: (r.rx === 2 ? 'sich ' : '') + r.w, article: g.length === 1 ? ART[g[0]] : '', plural: g.length && r.pl && r.pl[0] || '', meaning: cut(r.tr, 600),
      example: x.de && !x.auto ? cut(x.de, 400) : '', translation: x.de && !x.auto && x.tr && !x.trAuto ? cut(x.tr, 400) : '', note: met(r, x),
      due: 0, interval: 0, reviews: 0, created: r.at
    };
    if (Z.KIND[c]) card.partOfSpeech = Z.KIND[c];
    if (g.length > 1) card.articleAmbiguous = true;                    // der/das Joghurt: Wortgarten asks which one is meant
    if (r.cls === 'n') card.pluralOnly = true;
    if (page) card.source = PAGE[page] + encodeURIComponent(r.st || r.w);
    return card;
  };

  /** File for Wortgarten's own import, for when the direct way is not set up */
  Z.toWortgarten = list => ({ cards: list.filter(r => !Z.cardProblem(r)).map(r => Z.toCard(r, r.wg && r.wg.id || 'replik-' + Z.hash(r.k) + Z.hash('b' + r.k))) });

  const escAttr = s => esc(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const PRINT_DAY = new Intl.DateTimeFormat('tr', { day: 'numeric', month: 'long', year: 'numeric' });

  /* Article colours as in the app; the shape says the same on a black and white printer. */
  const SHAPE = {
    m: '<rect x="1" y="1" width="8" height="8"/>',
    f: '<circle cx="5" cy="5" r="4.5"/>',
    n: '<path d="M5 .5 9.8 9.2H.2Z"/>'
  };
  const shape = g => `<svg class="shape ${g}" viewBox="0 0 10 10" aria-hidden="true">${SHAPE[g]}</svg>`;

  function printEntry(r) {
    const gs = Z.genders(r.cls), noun = (r.cls || '')[0] === 'n';
    const art = r.cls === 'n' ? 'die ' : gs.length ? gs.map(g => `<span class="${g}">${ART[g]}</span>`).join('/') + ' ' : '';
    const forms = Z.forms(r);
    // a noun shows its article already, so only the plural is worth the room
    const meta = [noun ? '' : Z.POS[(r.cls || '')[0]] || '', forms && !forms.endsWith(' ' + r.w) ? forms : ''].filter(Boolean).map(escAttr).join(' · ');
    const made = typeof r.made === 'string' ? r.made : '';
    const gloss = r.tr || made || r.en || '—';
    const x = r.ex && r.ex[0];
    let example = '';
    if (x && x.de) {
      const at = Z.spot(x);
      const de = at ? escAttr(x.de.slice(0, at[0])) + '<u>' + escAttr(x.de.slice(at[0], at[1])) + '</u>' + escAttr(x.de.slice(at[1])) : escAttr(x.de);
      example = `<div class="ex"><p class="ex-de" lang="de">„${de}“</p>${x.tr ? `<p class="ex-tr" lang="tr">${escAttr(x.tr)}</p>` : ''}</div>`;
    }
    return `<article class="entry">${gs.length ? `<span class="shapes">${gs.map(shape).join('')}</span>` : ''}` +
      `<div class="head"><h2 class="hw" lang="de">${art ? `<span class="art">${art}</span>` : ''}${escAttr((r.rx === 2 ? 'sich ' : '') + r.w)}${r.cls === 'n' ? ' <small lang="tr">(çoğul)</small>' : ''}</h2>` +
      `${meta ? `<p class="meta" lang="de">${meta}</p>` : ''}</div><p class="tr" lang="${r.tr || made ? 'tr' : 'en'}">${escAttr(gloss)}</p>` +
      `${example}${r.note ? `<p class="note">${escAttr(r.note)}</p>` : ''}</article>`;
  }

  /** The word sheet for the wall: A4, two words side by side. WebKit drops CSS columns when it prints, so the
      pairs are rows of their own, and a row is never split between two pages. No scripts: the switch is CSS only. */
  Z.printableHTML = function (list, subtitle) {
    const items = Array.isArray(list) ? list : [];
    const few = items.length <= 5;                                    // a handful fills the sheet as one large column
    const entries = items.map(printEntry), rows = [];
    for (let i = 0; i < entries.length; i += few ? 1 : 2) rows.push(`<div class="row">${entries.slice(i, i + (few ? 1 : 2)).join('')}</div>`);
    const genders = ['m', 'f', 'n'].filter(g => items.some(r => Z.genders(r.cls).includes(g)));
    const examples = items.some(r => r.ex?.[0]?.de);
    return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Replik · Kelimeler (${items.length})</title>
<style>
@page { size: A4; margin: 14mm; }
* { box-sizing: border-box; }
:root { color-scheme: light; --m: #1e52b3; --f: #b9283d; --n: #156f48; }
html, body { margin: 0; padding: 0; background: #fff; color: #111; font: 400 10.5pt/1.4 -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
h1, h2, p { margin: 0; }
.noprint { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 24px; padding: 10px 18px; border-bottom: 1px solid #d4d4d4; font-size: 14px; color: #444; }
.noprint label { display: inline-flex; align-items: center; gap: 8px; min-height: 36px; color: #111; }
.noprint input { width: 16px; height: 16px; margin: 0; accent-color: #111; }
.noprint kbd { font: 600 13px/1 ui-monospace, "SF Mono", Menlo, monospace; padding: 2px 5px; border: 1px solid #bbb; border-radius: 4px; color: #111; }
.touch { display: none; }
@media (pointer: coarse) { .mac { display: none; } .touch { display: inline; } .noprint label { min-height: 44px; } }
body:has(#ex:not(:checked)) .ex { display: none; }
.sheet { max-width: 210mm; margin: 0 auto; padding: 14mm; }
header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4pt 16pt; padding-bottom: 8pt; border-bottom: 1.5pt solid #111; }
header h1 { font: 700 22pt/1.15 -apple-system, BlinkMacSystemFont, "SF Pro Display", system-ui, sans-serif; letter-spacing: -.02em; }
header .info { display: flex; flex-wrap: wrap; gap: 4pt 14pt; color: #444; font-size: 9.5pt; font-variant-numeric: tabular-nums; }
header .key { display: inline-flex; align-items: center; gap: 4pt; }
.shape { display: block; width: 7.5pt; height: 7.5pt; }
.shape.m { fill: var(--m); } .shape.f { fill: var(--f); } .shape.n { fill: var(--n); }
span.m { color: var(--m); } span.f { color: var(--f); } span.n { color: var(--n); }
.row { display: block; break-inside: avoid; page-break-inside: avoid; border-bottom: .5pt solid #ccc; padding: 8pt 0 7pt; font-size: 0; }
.entry { display: inline-block; vertical-align: top; position: relative; width: 48%; padding-left: 13pt; font-size: 10.5pt; overflow-wrap: anywhere; hyphens: auto; -webkit-hyphens: auto; }
.entry + .entry { margin-left: 4%; }
.shapes { position: absolute; left: 0; top: 4.5pt; display: grid; gap: 2pt; }
.head { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 7pt; }
.hw { font: 700 13.5pt/1.2 -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; }
.hw .art { font-weight: 500; }
.hw small { font: 400 9pt/1 -apple-system, system-ui, sans-serif; color: #555; }
.meta { font-size: 9pt; color: #555; }
.tr { margin-top: 2pt; font-size: 11pt; font-weight: 600; }
.ex { margin-top: 4pt; }
.ex-de { font: 400 9.5pt/1.4 -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; color: #222; }
.ex-de u { font-weight: 700; text-decoration: none; }
.ex-tr { margin-top: 1pt; font-size: 8.5pt; color: #555; }
.note { margin-top: 3pt; font-size: 8.5pt; color: #444; white-space: pre-line; }
.few .entry { width: 100%; padding-left: 22pt; }
.few .row { padding: 11pt 0 10pt; }
.few .shapes { top: 7pt; }
.few .shape { width: 12pt; height: 12pt; }
.few .hw { font-size: 22pt; }
.few .meta { font-size: 11pt; }
.few .tr { font-size: 14pt; }
.few .ex-de { font-size: 12pt; }
.few .ex-tr, .few .note { font-size: 10pt; }
@media screen and (max-width: 600px) { .sheet { padding: 16px; } .entry { width: 100%; } .entry + .entry { margin: 8pt 0 0; padding-top: 8pt; border-top: .5pt solid #ccc; } .entry + .entry > .shapes { top: 12.5pt; } .few .hw { font-size: 20pt; } }
@media print {
  .noprint { display: none; }
  .sheet { max-width: none; padding: 0; }
}
</style>
</head>
<body>
<div class="noprint">${examples ? '<label><input type="checkbox" id="ex" checked> Örnek cümleler</label>' : '<span></span>'}<span class="mac">Yazdırmak ya da PDF kaydetmek için <kbd>⌘P</kbd></span><span class="touch">Yazdırmak için Paylaş, sonra Yazdır</span></div>
<div class="sheet${few ? ' few' : ''}">
<header>
<h1>Kelimeler</h1>
<div class="info">${genders.map(g => `<span class="key">${shape(g)}<span class="${g}">${ART[g]}</span></span>`).join('')}<span>${escAttr(PRINT_DAY.format(new Date()))} · ${escAttr(subtitle || `${items.length} kelime`)}</span></div>
</header>
${rows.join('\n')}
</div>
</body>
</html>`;
  };

  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
