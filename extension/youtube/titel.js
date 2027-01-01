/* Replik: optional, on-device YouTube title and description translation. */
(function (Z) {
  'use strict';

  const base = s => (/^[a-z]{2}(?:-[a-z0-9]+)*$/i.test(s || '') ? s.toLowerCase().split('-')[0] : '');
  const cues = Object.entries({
    tr: 'bir bu için ile çok daha nasıl değil neden hangi bizim şimdi hoş geldiniz merhaba öğrenmek türkçe bugün',
    de: 'deutsch deutschen deutschlernen lernen ganzer möchten willkommen erklärung häufig warum heute überall einleitung zusammenfassung fazit deutschland',
    en: 'the and of to is in this that with for your you what how from an english learn episode',
    fr: 'le la les des avec dans pour vous cette sont une français',
    es: 'los las del para con una cómo qué esto aquí español',
    it: 'gli della delle nelle per una questo italiano',
    pt: 'uma dos das pelo você vocês então português',
    nl: 'het een van voor zijn wij wordt nederlands',
  }).map(([lang, s]) => [lang, new Set(s.split(' '))]);

  function certain(text) {
    const words = [...new Set((text.toLowerCase().match(/\p{L}+/gu) || []))];
    const score = cues.map(([lang, set]) => [lang, words.filter(w => set.has(w)).length]).sort((a, b) => b[1] - a[1]);
    const [lang, n] = score[0];
    if (n >= 2 && n > score[1][1] * 1.5) return lang;
    const de = Z.tongue?.(text);
    if (de > 0 || /[ß]/i.test(text)) return 'de';
    if (/[ğışİ]/u.test(text)) return 'tr';
    if (/\p{Script=Arabic}/u.test(text)) return 'ar';
    if (/\p{Script=Hiragana}|\p{Script=Katakana}/u.test(text)) return 'ja';
    if (/\p{Script=Hangul}/u.test(text)) return 'ko';
    if (/[ыэъё]/i.test(text)) return 'ru';
    return '';
  }

  const special = /(?:https?:\/\/|www\.)[^\s<>"']+|[\p{L}\d._%+-]+@[\p{L}\d.-]+\.[a-z]{2,}|#[\p{L}\p{N}_]+/giu;
  const chapter = /^(\d{1,3}:)?(\d{1,3}):([0-5]\d)(?=\s|$|[–—-])/;
  const credits = /^(?:©|(?:music|video|photos?|footage|design|editing|edited|filmed|produced|directed|written|created|performed|powered|supported|hosted|published|provided|sponsored)\s+by|(?:credits|copyright|all rights reserved)\b)/i;
  const prose = s => s.replace(special, ' ').trim();

  function shorten(url) {
    const s = url.replace(/^https?:\/\/(?:www\.)?|^www\./i, '').replace(/\/$/, '');
    return s.length > 42 ? s.slice(0, 39) + '…' : s;
  }
  function parts(t) {
    const out = []; let a = 0;
    for (const m of t.matchAll(special)) {
      if (m.index > a) out.push({ k: 'text', t: t.slice(a, m.index), a });
      const raw = m[0], k = /^(https?:\/\/|www\.)/i.test(raw) ? 'link' : raw[0] === '#' ? 'tag' : 'mail';
      let s = raw;
      if (k === 'link') {
        s = s.replace(/[.,;:!?]+$/, '');
        while (s.endsWith(')') && s.split(')').length > s.split('(').length) s = s.slice(0, -1);
      }
      out.push({ k, t: s, a: m.index }); a = m.index + s.length;
    }
    if (a < t.length) out.push({ k: 'text', t: t.slice(a), a });
    return out;
  }

  function language(title, description, explicit, audio) {
    const first = certain(prose(title)), lang = base(explicit), spoken = base(audio);
    if (first) return first;
    if (lang) return lang;
    const langs = new Map();
    for (const line of description.split('\n').slice(0, 36)) {
      if (credits.test(line.trim()) || chapter.test(line.trim())) continue;
      const k = certain(prose(line)); if (k) langs.set(k, (langs.get(k) || 0) + 1);
    }
    const list = [...langs].sort((a, b) => b[1] - a[1]);
    return (list.length && (!list[1] || list[0][1] > list[1][1]) ? list[0][0] : '') || spoken;
  }

  function split(text, lang) {
    return text.replace(/\r\n?/g, '\n').split('\n').map(line => {
      const t = line.trim();
      if (!t) return { k: 'blank', t };
      const time = chapter.exec(t);
      if (time) return { k: 'time', t, label: time[0], sec: 3600 * (parseInt(time[1], 10) || 0) + 60 * +time[2] + +time[3], parts: parts(t.slice(time[0].length).replace(/^\s*[–—-]\s*/, ' ')) };
      const p = parts(t), clean = prose(t);
      if (p.every(s => s.k !== 'text' || !s.t.trim())) {
        return { k: p.find(s => s.k !== 'text')?.k || 'other', t, parts: p };
      }
      const lc = certain(clean) || (Z.tongue?.(clean) === -1 ? '' : lang);
      const usable = clean.length >= 2 && /\p{L}{2}/u.test(clean) && !credits.test(t);
      return { k: usable && lc === 'de' ? 'de' : 'other', lc: usable ? lc : '', t, parts: p, clean };
    });
  }

  // What is worth reading: sentences in the source language and chapter times. Links, credits and other languages already stand
  // on the page right above; one blank row marks where something was left out, so no sentence is read together with a distant one.
  function article(rows, from) {
    const out = [];
    for (const r of rows) {
      if (r.k === 'time' || r.clean && r.lc === from) out.push(r);
      else if (out.length && out.at(-1).k !== 'blank') out.push({ k: 'blank', t: '' });
    }
    while (out.at(-1)?.k === 'blank') out.pop();
    return out;
  }
  function batches(lines) {
    const out = [];
    for (let i = 0; i < lines.length; i += 4) out.push(lines.slice(i, i + 4));
    return out;
  }
  function linked(tok, row, i) {
    return tok.l?.length ? tok.l.flatMap(l => l.p) : tok.k ? [[row, i], tok.k] : [];
  }
  Z.titel = { language, split, article, shorten, batches, linked };
  if (typeof module !== 'undefined') module.exports = Z;
  if (!Z.yt) return;

  const h = Z.h, doc = document;
  const css = [
    // The page's own reset outranks :host, so every distance sits on the parts inside.
    ':host{all:initial;color:var(--ink);font:400 15px/1.5 var(--body);text-align:start} :host([data-chip]){position:fixed;z-index:19;display:block} :host([data-chip][data-inline]){position:static;display:inline}',
    ':host([data-box]){display:block} :host([data-float]){position:fixed;inset:0;pointer-events:none;z-index:2147483040}',
    // Tonal like the page's own buttons and in its typeface; 24 px to see, 32 px to hit.
    '.mt-pill{--tone:light-dark(rgb(0 0 0 / .05),rgb(255 255 255 / .1));display:inline-flex;align-items:center;gap:2px;height:32px;padding:0 6px 0 10px;border-radius:999px;position:relative;isolation:isolate;white-space:nowrap;color:light-dark(#0f0f0f,#f1f1f1);font:500 12.5px/1 Roboto,Arial,sans-serif}',
    '.mt-pill::before{content:"";position:absolute;inset:4px 0;border-radius:inherit;background:var(--tone);z-index:-1} .mt-pill svg{transition:transform .16s cubic-bezier(.22,1,.36,1)}',
    '.mt-pill:hover{--tone:light-dark(rgb(0 0 0 / .1),rgb(255 255 255 / .2))} .mt-pill:active{--tone:light-dark(rgb(0 0 0 / .15),rgb(255 255 255 / .26))} .mt-pill[aria-expanded="true"] svg{transform:rotate(180deg)}',
    ':host([data-inline]) .mt-pill{vertical-align:middle;height:1em;margin-inline-start:8px} :host([data-inline]) .mt-pill::before{inset:calc((1em - 24px) / 2) 0} :host([data-inline]) .mt-pill::after{position:absolute;inset:calc((1em - 32px) / 2) 0;content:""}',
    ':host([data-chip][data-row]){display:block} :host([data-row]) .mt-pill{height:32px;margin:2px 4px} :host([data-row]) .mt-pill::before{inset:4px 0} :host([data-row]) .mt-pill::after{inset:-6px 0}',
    '.mt-paper{margin:8px 0 12px;overflow-wrap:anywhere} .mt-paper>*{max-width:42em} .mt-paper.long{padding:16px;border-radius:12px;background:light-dark(rgb(0 0 0 / .05),rgb(255 255 255 / .1))}',
    '.mt-row+.mt-row{margin-top:6px} .mt-row.two+.mt-row,.mt-row+.mt-row.two{margin-top:14px} .mt-paper .mt-gap{height:0} .mt-paper .mt-gap+.mt-row{margin-top:8px}',
    '.mt-de{color:var(--ink);font:400 17px/1.5 var(--head);white-space:pre-wrap} .mt-tr,.mt-note{color:light-dark(#4d4943,#bdb7ab)} .mt-tr{margin-top:2px} .mt-note{margin:8px 0 0;font-size:14px}',
    '.mt-word,.mt-time,.mt-more{font:inherit;border-radius:4px} .mt-word:hover,.mt-word:focus-visible,.mt-lit{background:var(--marker)}',
    '.mt-url,.mt-time,.mt-more{color:var(--link)} .mt-url{text-decoration:none} .mt-url:hover,.mt-time:hover,.mt-more:hover{text-decoration:underline;text-underline-offset:3px}',
    '.mt-time{min-width:3.4em;text-align:start;font-variant-numeric:tabular-nums} .mt-more{min-height:36px;margin-top:8px;font-weight:600;font-size:14px}',
    '@media (pointer:coarse){.mt-more{min-height:44px} .mt-time{min-height:32px}} @media (prefers-reduced-motion:reduce){.mt-pill svg{transition:none}}',
  ].join('\n');

  doc.dispatchEvent(new CustomEvent('zeile:titel-neu'));
  const life = new AbortController(), sig = life.signal;
  const on = (el, type, f, opts) => el.addEventListener(type, f, { ...opts, signal: sig });
  const send = (op, data) => Z.send(op, data).catch(() => null);
  const SLOTS = [
    ['ytd-watch-metadata #title h1', 'ytm-slim-video-metadata-renderer .slim-video-metadata-title', 'ytm-slim-video-metadata-renderer h1', 'ytm-structured-description-content-renderer yt-video-title-header-view-model h2', 'ytm-expandable-video-description-body-renderer h1', 'ytd-reel-video-renderer[is-active] yt-shorts-video-title-view-model', 'ytm-reel-video-renderer[is-active] h2'],
    ['ytd-watch-metadata #description', 'ytm-slim-video-metadata-renderer .slim-video-metadata-header', 'ytm-slim-video-metadata-renderer', 'ytm-structured-description-content-renderer ytm-expandable-video-description-body-renderer', 'ytm-expandable-video-description-body-renderer #description'],
  ];
  const whyText = {
    app: Z.isChrome ? 'Cihazda çeviri kullanılamıyor.' : 'Çeviri için Replik uygulaması gerekli.',
    supported: 'Çeviri için cihazda dil paketini indir.',
    unsupported: 'Bu dil cihazda çevrilemiyor.',
    failed: 'Cihaz şu anda çeviremiyor.',
  };
  const LANG_NAME = { tr: 'Türkçe', en: 'İngilizce', fr: 'Fransızca' };
  const targetLang = () => (Z.trLang ? Z.trLang(settings) : (settings?.trLang && LANG_NAME[settings.trLang] ? settings.trLang : 'tr'));
  const targetName = () => LANG_NAME[targetLang()];
  const chunk = 12, cap = new Map(), sections = [];
  let settings = null, page = null, stamp = '', lastDetail = '', frame = 0, delay = 0, work = false, float = null, card = null, picked = null;
  let knownPath = location.pathname + location.search, writing = 0, write = Promise.resolve();

  function host(kind, ...styles) {
    const el = h(kind === 'chip' ? 'span' : 'div', { data: { [kind]: '' }, id: 'zeile-titel-' + kind });
    const root = el.attachShadow({ mode: 'open' });
    Z.useStyle(root, ...styles, css);
    for (const t of ['click', 'dblclick', 'pointerdown', 'pointerup', 'keydown', 'keypress', 'keyup']) root.addEventListener(t, e => e.stopPropagation());
    return { el, root };
  }

  function drop(s) {
    if (picked?.s === s) card?.close();
    s.chip?.el.remove(); s.box?.el.remove();
  }
  function clear() {
    for (const s of sections.splice(0)) { if (s.open) close(s); drop(s); }
    page = null; stamp = '';
  }
  function current() {
    return location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') || ''
      : /^\/(?:shorts|live)\/([^/]+)/.exec(location.pathname)?.[1] || '';
  }
  const fullscreen = () => doc.fullscreenElement || doc.webkitFullscreenElement || doc.querySelector('video')?.webkitDisplayingFullscreen;
  function buildPage(p) {
    const desc = typeof p.description === 'string' ? p.description.slice(0, 5000) : '';
    const title = p.title.slice(0, 500);
    // A change to the audio hint must not discard an open page with the same inferred language.
    const lang = language(title, desc, p.textLang, p.autoDub ? '' : p.audio);
    const to = targetLang();
    const sig = JSON.stringify([p.id, title, desc, lang, to]);
    if (stamp === sig) return;
    clear();
    stamp = sig;
    page = { id: p.id, title, lang, compact: p.shorts || p.live, url: location.origin + location.pathname + (location.pathname === '/watch' ? '?v=' + encodeURIComponent(p.id) : '') };
    for (const [i, t] of [title, desc].entries()) {
      if (!t.trim()) continue;
      const rows = i ? split(t, lang) : [{ k: lang === 'de' ? 'de' : 'other', lc: lang, t, clean: prose(t), parts: parts(t) }];
      const from = !i ? lang : rows.some(r => r.k === 'de') ? 'de' : rows.some(r => r.lc === lang && lang) ? lang : '';
      if (!from || from === to || !rows.some(r => r.clean && r.lc === from)) continue;
      sections.push({ i, rows: i ? article(rows, from) : rows, from, page, open: false, manual: null });
    }
    sync();
  }
  function receive(e) {
    let p; try { p = JSON.parse(e.detail); } catch { return; }
    if (!p || p.id !== current() || typeof p.title !== 'string') {
      if (page && page.id !== current()) { lastDetail = ''; clear(); }
      return;
    }
    lastDetail = e.detail;
    buildPage(p);
  }

  function can(from, to = targetLang()) {
    const k = from + '>' + to, now = Date.now(), prev = cap.get(k);
    if (prev && now - prev.at < (prev.ok ? 300000 : 15000)) return prev;
    const item = { at: now, ok: false };
    cap.set(k, item);
    send('canTranslate', { from, to }).then(r => { item.ok = !!r?.ok; queue(); });
    return item;
  }
  function anchor(i) {
    for (const selector of SLOTS[i]) {
      const els = doc.querySelectorAll(selector);
      for (const e of els) {
        const r = e.getBoundingClientRect();
        if (r.width >= 100 && r.height >= 12) return e;
      }
    }
    return null;
  }

  function tail(el, topOnly) {
    const range = doc.createRange(), w = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT); let end = null;
    for (let n; (n = w.nextNode());) {
      if (!n.textContent.trim() || n.parentElement.closest('[aria-hidden="true"], script, style, yt-icon')) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (!r.width || !r.height) continue;
        if (!end || (!topOnly && r.top > end.top + 4) || (Math.abs(r.top - end.top) < 4 && r.right > end.right) || (topOnly && r.top < end.top - 4)) end = r;
      }
    }
    return end;
  }
  function theme(el) {
    const t = Z.pageTheme();
    if (el.dataset.theme !== t) Z.applyTheme(el, t);
  }

  function position(s, a) {
    const chip = s.chip.el, r = a.getBoundingClientRect(), w = (s.wide ||= s.button.offsetWidth) || 80;
    const end = tail(s.i ? a.querySelector('#info-container, #info') || a : a, s.i === 1), right = Math.min(innerWidth - 5, r.right), left = Math.max(r.left, right - w - (s.i ? 10 : 0));
    // The phone page keeps title and text in a sheet that scrolls by itself: there the button takes a line of its own.
    const row = !!a.closest('ytm-structured-description-content-renderer');
    const inline = row || right < r.left + w || !!end && end.right + 6 > left;
    // Keep the narrow Shorts/live controls out of the player if there is no safe place.
    if (inline && page.compact) return false;
    if (inline !== ('inline' in chip.dataset)) inline ? chip.dataset.inline = '' : delete chip.dataset.inline;
    if (row !== ('row' in chip.dataset)) row ? chip.dataset.row = '' : delete chip.dataset.row;
    const neighbor = s.i ? a : row ? a.closest('yt-video-title-header-view-model') || a : a.parentElement.id === 'title' ? a.parentElement : a;
    if (inline && !s.i && !row) {
      if (chip.parentNode !== a) a.append(chip);
    } else {
      if (chip.previousElementSibling !== neighbor && chip.previousElementSibling !== s.box?.el) neighbor.after(chip);
      if (!inline) {
        const top = (end ? (end.top + end.bottom) / 2 : r.top + Math.min(16, r.height / 2)) - 16;
        chip.style.left = left + 'px'; chip.style.top = top + 'px';
      }
    }
    if (s.open) {
      const before = row ? chip : neighbor;                       // the button stays under the finger that opened the text
      if (s.box.el.previousElementSibling !== before) before.after(s.box.el);
      const n = neighbor.getBoundingClientRect(), shift = n.left - s.box.el.getBoundingClientRect().left + (s.shift || 0);
      s.box.el.style.width = n.width + 'px';
      if (Math.abs(shift - (s.shift || 0)) > .5) s.box.el.style.marginInlineStart = (s.shift = shift) + 'px';
    }
    return true;
  }

  function toggle(s) {
    const next = !s.open;
    s.manual = next;
    // Keep the two controls independent on this video; remember the last action for the next one.
    for (const other of sections) if (other !== s && other.manual == null) other.manual = other.open;
    settings.aboutTr = next; writing++;
    write = write.then(() => send('settings', { p: { aboutTr: next } })).finally(() => { writing--; });
    sync();
  }
  function makeChip(s) {
    if (s.chip) return;
    s.chip = host('chip');
    s.chip.el.id += '-' + s.i;
    const name = targetName();
    const label = s.i
      ? (s.from === 'de' ? `Açıklamanın Almancasını ve ${name} çevirisini göster` : `Açıklamanın ${name} çevirisini göster`)
      : (s.from === 'de' ? `Başlığın Almancasını ve ${name} çevirisini göster` : `Başlığın ${name} çevirisini göster`);
    s.button = h('button.mt-pill', { type: 'button', title: label, 'aria-label': label, 'aria-expanded': 'false', on: { click: () => toggle(s) } }, name, Z.icon('down', 16));
    s.chip.root.append(s.button);
  }
  function sync() {
    if (page && page.id !== current()) { lastDetail = ''; clear(); }
    if (!page || !settings) return;
    const hidden = !settings.about || fullscreen(), to = targetLang();
    for (const s of sections) {
      const a = !hidden && s.from !== to && (s.from === 'de' || can(s.from, to).ok) && anchor(s.i);
      if (!a) { if (s.open) close(s); drop(s); continue; }
      makeChip(s); theme(s.chip.el);
      if (!position(s, a)) { if (s.open) close(s); drop(s); continue; }
      const want = s.manual ?? (s.from === 'de' && settings.aboutTr);
      if (want && !s.open) { open(s); position(s, a); }
      else if (!want && s.open) close(s);
      if (s.open) theme(s.box.el);
      s.button.setAttribute('aria-expanded', String(s.open));
    }
    if (float) theme(float.el);
    if (card?.isOpen) card.place();
    pump();
  }
  function queue() {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; sync(); });
  }

  const io = new IntersectionObserver(es => {
    for (const { target, isIntersecting } of es) if (target._row) target._row.visible = isIntersecting;
    pump();
  });

  function open(s) {
    s.open = true; s.limit = chunk; s.rev = (s.rev || 0) + 1;
    s.box ||= host('box');
    s.box.el.id += s.box.el.id.endsWith('-' + s.i) ? '' : '-' + s.i;
    s.copy?.remove();
    s.copy = h('section.mt-paper' + (s.i ? '.long' : ''), { 'aria-label': s.i ? 'Açıklama çevirisi' : 'Başlık çevirisi' });
    s.note = h('p.mt-note', { role: 'status', hidden: true });
    s.body = h('div');
    s.more = h('button.mt-more', { type: 'button', on: { click: () => { s.limit += chunk; drawRows(s); } } }, 'Devamını göster');
    s.copy.append(s.body, s.note, s.more);
    s.box.root.append(s.copy); drawRows(s);
  }
  function close(s) {
    if (picked?.s === s) card?.close();
    s.open = false; s.rev++; s.warnings = '';
    for (const r of s.rows) {
      if (r.el) io.unobserve(r.el);
      r.el = r.de = r.out = r.buttons = null; r.visible = r.failed = false;
    }
    s.box.el.remove();
  }

  function seek(sec) {
    const candidate = doc.querySelector('ytd-reel-video-renderer[is-active] video, ytm-reel-video-renderer[is-active] video') || doc.querySelector('#movie_player video, #player-container-id video') || doc.querySelector('video');
    if (candidate) try { candidate.currentTime = sec; } catch {}
  }
  function plain(p) {
    if (p.k !== 'link') return p.t;
    const href = /^www\./i.test(p.t) ? 'https://' + p.t : p.t;
    return h('a.mt-url', { href, target: '_blank', rel: 'noreferrer noopener' }, shorten(p.t));
  }
  function line(s, r, i) {
    const x = h('div.mt-row');
    if (r.k === 'blank') { x.classList.add('mt-gap'); x.setAttribute('aria-hidden', 'true'); return x; }
    if (r.k === 'time') {
      x.append(h('button.mt-time', { type: 'button', 'aria-label': r.label + ' konumuna git', on: { click: () => seek(r.sec) } }, r.label), ...r.parts.map(plain));
      return x;
    }
    if (r.k === 'de') {
      r.de = h('div.mt-de', { lang: 'de' }, r.parts.map(plain)); x.append(r.de);
      if (r.tokens) words(s, r, i);
    } else if (s.from === 'de' || r.lc !== s.from) x.append(...r.parts.map(plain));
    if (r.k === 'de' || s.from !== 'de' && r.lc === s.from) {
      r.out = h('div.mt-tr', { lang: targetLang() }, r.tr || 'Çevriliyor…');
      x._row = r; x.classList.add('two'); x.append(r.out); io.observe(x);
    }
    return x;
  }

  function drawRows(s) {
    for (let i = 0; i < Math.min(s.rows.length, s.limit); i++) {
      const r = s.rows[i];
      if (!r.el) { r.el = line(s, r, i); s.body.append(r.el); }
    }
    s.more.hidden = s.limit >= s.rows.length;
    analyse(s);
    pump();
  }

  function light(s, r, i, j, value) {
    const coords = linked(r.tokens[j], i, j);
    for (const [y, x] of coords) s.rows[y]?.buttons?.[x]?.classList.toggle('mt-lit', value);
  }
  function exampleText(text, a, b) {
    const start = Math.max(0, a - 100), end = Math.min(text.length, b + 110);
    const left = start ? text.indexOf(' ', start) : -1, right = end < text.length ? text.lastIndexOf(' ', end) : -1;
    return (start ? '… ' : '') + text.slice(left >= 0 && left < a ? left + 1 : start, right > b ? right : end).trim() + (end < text.length ? ' …' : '');
  }
  function showWord(s, r, token, i, j, e) {
    if (!float) {
      float = host('float', 'card');
      doc.documentElement.append(float.el); theme(float.el);
      card = Z.makeCard({
        root: float.root, origin: () => float.el.getBoundingClientRect(),
        bounds: () => ({ left: 0, top: 0, right: innerWidth, bottom: innerHeight }),
        settings: () => settings,
        onClose: () => { if (picked) light(picked.s, picked.r, picked.i, picked.j, false); picked = null; },
      });
    }
    if (picked) light(picked.s, picked.r, picked.i, picked.j, false);
    picked = { s, r, i, j }; light(s, r, i, j, true);
    const ex = form => ({ de: exampleText(r.t, token.a, token.b), title: s.page.title, url: s.page.url, form, ...(r.tr ? { tr: r.tr, trAuto: 1 } : {}) });
    const says = (y, x) => { const q = s.rows[y], t = q?.tokens?.[x]; return t ? q.t.slice(t.a, t.b) : '…'; };
    const req = Z.request(token, r.heads, r.t, j, r.tokens, ex, undefined, says);
    const target = e.currentTarget;
    card.open(req, target, e.detail === 0).catch(() => card.close());
  }
  function words(s, r, i) {
    const nodes = [], buttons = r.buttons = [];
    for (const p of r.parts) {
      const end = p.a + p.t.length;
      if (p.k !== 'text') { nodes.push(plain(p)); continue; }
      let a = p.a;
      r.tokens.forEach((tok, j) => {
        if (tok.a < a || tok.b > end || !/\p{L}/u.test(r.t.slice(tok.a, tok.b))) return;
        if (tok.a > a) nodes.push(r.t.slice(a, tok.a));
        const hot = value => light(s, r, i, j, value || picked?.r === r && picked.j === j);
        const label = r.t.slice(tok.a, tok.b);
        nodes.push(buttons[j] = h('button.mt-word', { type: 'button', on: {
          click: e => showWord(s, r, tok, i, j, e),
          pointerenter: () => hot(true), pointerleave: e => hot(e.currentTarget.matches(':focus-visible')),
          focus: () => hot(true), blur: e => hot(e.currentTarget.matches(':hover')),
        } }, label));
        a = tok.b;
      });
      if (a < end) nodes.push(r.t.slice(a, end));
    }
    r.de.replaceChildren(...nodes);
  }

  async function analyse(s) {
    const start = s.analysed || 0, end = Math.min(s.limit, s.rows.length);
    if (s.analysing || start >= end) return;
    const list = s.rows.slice(start, end).map((r, i) => ({ r, i: start + i })).filter(({ r }) => r.k === 'de');
    if (!list.length) { s.analysed = end; return; }
    // Keep offsets in the original line and break context across non-German or blank rows.
    const lines = s.rows.slice(start, end).map(r => r.k === 'de' ? r.parts.map(p => p.k === 'text' ? p.t : ' '.repeat(p.t.length)).join('') : '');
    s.analysing = true;
    const res = await send('analyse', { lines, apart: false });
    s.analysing = false;
    if (!res?.lines) return;
    s.analysed = end;
    for (const { r, i } of list) {
      r.heads = res.heads;
      r.tokens = (res.lines[i - start] || []).map(t => Z.reline(t, start));
      if (r.de) words(s, r, i);
    }
    if (s.open && s.limit > end) analyse(s);
  }

  function eligible(r) { return r.out && r.visible && !r.tr && !r.failed; }
  async function pump() {
    if (work || doc.hidden || fullscreen()) return;
    const s = sections.find(s => s.open && s.rows.some(eligible));
    if (!s) return;
    const rev = s.rev, batch = batches(s.rows.filter(eligible))[0];
    const keys = new Map(batch.map(r => [r, Z.hash(r.clean)]));
    const alive = () => s.open && s.rev === rev && sections.includes(s);
    const request = (rows, peek) => send('translate', { vid: s.page.id, from: s.from, to: targetLang(), peek, lines: rows.map(r => ({ h: keys.get(r), t: r.clean })) });
    const put = res => {
      for (const r of batch) if (res?.tr?.[keys.get(r)]) {
        r.tr = res.tr[keys.get(r)]; if (r.out) r.out.textContent = r.tr;
      }
    };
    work = true;
    try {
      const saved = await request(batch, true);
      if (!alive()) return;
      put(saved);
      const missing = batch.filter(eligible);
      if (!missing.length || doc.hidden || fullscreen()) return;
      const res = await request(missing, false);                  // a warning for one batch must not block newly visible rows
      if (!alive()) return;
      put(res);
      for (const r of missing) if (!r.tr) {
        r.failed = true;
        r.out.textContent = '';
        if (!s.warnings) s.warnings = whyText[res?.why] || whyText.failed;
      }
      if (s.warnings) { s.note.textContent = s.warnings; s.note.hidden = false; }
    } finally { work = false; queue(); }
  }

  const obs = new MutationObserver(() => {
    if (!page && knownPath === location.pathname + location.search) return;
    if (!delay) delay = setTimeout(() => { delay = 0; nav(); queue(); }, 110);
  });
  obs.observe(doc, { subtree: true, childList: true, attributes: true, attributeFilter: ['dark', 'is-active'] });
  function nav() {
    knownPath = location.pathname + location.search;
    if (page && page.id !== current()) clear();
  }
  on(doc, 'zeile:evt', receive); on(doc, 'zeile:reel', receive);
  for (const type of ['yt-navigate-start', 'yt-navigate-finish', 'yt-page-data-updated']) on(doc, type, () => { nav(); queue(); });
  on(window, 'popstate', () => { nav(); queue(); });
  for (const type of ['fullscreenchange', 'webkitfullscreenchange', 'webkitbeginfullscreen', 'webkitendfullscreen', 'visibilitychange']) on(doc, type, sync, { capture: true });
  for (const type of ['resize', 'scroll']) on(window, type, queue, { passive: true, capture: true });
  on(window, 'click', e => { if (picked && !e.composedPath().includes(float.el)) card.close(); }, { capture: true });
  for (const type of ['keydown', 'keyup', 'keypress']) on(window, type, e => {
    if (!picked) return;
    const path = e.composedPath();
    if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); if (type === 'keydown') card.close(); }
    else if (!path.includes(float.el) || !/^(INPUT|TEXTAREA|SELECT)$/.test(path[0]?.tagName || '')) e.stopImmediatePropagation();
  }, { capture: true });

  const update = (ch, area) => {
    if (area !== 'local' || !ch.settings) return;
    const prevLang = targetLang();
    const next = { ...Z.DEFAULTS, ...ch.settings.newValue };
    if (writing && settings) next.aboutTr = settings.aboutTr;
    if (!settings || next.aboutTr !== settings.aboutTr) {
      for (const s of sections) s.manual = null;
    }
    settings = next;
    if (lastDetail && targetLang() !== prevLang) {
      try { buildPage(JSON.parse(lastDetail)); return; } catch {}
    }
    sync();
  };
  browser.storage.onChanged.addListener(update);
  browser.storage.local.get('settings').then(v => {
    if (!sig.aborted && !settings) {
      const prevLang = targetLang();
      settings = { ...Z.DEFAULTS, ...v.settings };
      if (lastDetail && targetLang() !== prevLang) {
        try { buildPage(JSON.parse(lastDetail)); return; } catch {}
      }
      sync();
    }
  }).catch(() => {});
  let left = () => {};
  const end = () => {
    left();
    life.abort(); obs.disconnect(); io.disconnect(); clearTimeout(delay); cancelAnimationFrame(frame);
    browser.storage.onChanged.removeListener(update);
    clear(); float?.el.remove(); float = card = null;
  };
  left = Z.stale(end);                                             // the extension is gone: nothing here can answer any more
  on(doc, 'zeile:titel-neu', end);
  doc.dispatchEvent(new CustomEvent('zeile:cmd', { detail: '{"op":"hello"}' }));
})(globalThis.Zeile ||= {});
