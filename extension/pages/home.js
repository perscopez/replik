/* Replik: frame of the full page: header, today's listening, quick search (⌘K), theme, router. The views live in their own files. */
(function (Z) {
  'use strict';

  /* ---------- Pure quick-search folding & ranking (tested in Node without DOM) ---------- */
  const foldBase = s => Z.fold ? Z.fold(s) : String(s || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/ß/g, 'ss');
  const foldUml = s => foldBase(String(s || '').replace(/ä/gi, 'ae').replace(/ö/gi, 'oe').replace(/ü/gi, 'ue'));
  const stripArt = s => String(s || '').replace(/^(?:der|die|das|sich)\s+/i, '');
  /** Two letters are inside every other word ("ev" in "seviniyor"): short queries only count where a word begins. */
  const inside = (a, q) => {
    for (let p = a.indexOf(q); p >= 0; p = a.indexOf(q, p + 1)) if (q.length > 2 || !p || !/\p{L}/u.test(a[p - 1])) return true;
    return false;
  };
  const matchTier = (a1, a2, q1, q2) => {
    if (!q1) return 0;
    if (a1 === q1 || a2 === q2 || a2 === q1) return 3;
    if (a1.startsWith(q1) || a2.startsWith(q2) || a2.startsWith(q1)) return 2;
    if (inside(a1, q1) || inside(a2, q2) || inside(a2, q1)) return 1;
    return 0;
  };
  const wordKey = (w, cls) => Z.key ? Z.key(w, cls) : `${w}|${cls || ''}`;

  Z.prepWords = function (list) {
    return (list || []).slice().sort((a, b) => (b.at || 0) - (a.at || 0)).map(r => {
      const forms = (r.pl || []).concat(r.v || []).filter(Boolean);
      const meta = [r.tr, r.made, r.en, r.note].filter(Boolean).join(' ');
      return {
        raw: r,
        k: r.k || wordKey(r.w, r.cls),
        at: r.at || 0,
        w1: foldBase(r.w),
        w2: foldUml(r.w),
        f1: forms.map(foldBase),
        f2: forms.map(foldUml),
        m1: foldBase(meta),
        m2: foldUml(meta)
      };
    });
  };

  Z.prepQuotes = function (list) {
    return (list || []).map(x => {
      const meta = [x.tr, x.note].filter(Boolean).join(' ');
      return {
        raw: x,
        at: x.at || 0,
        de1: foldBase(x.de),
        de2: foldUml(x.de),
        m1: foldBase(meta),
        m2: foldUml(meta),
        t1: foldBase(x.title),
        t2: foldUml(x.title)
      };
    });
  };

  /** A sentence around its hit, as [before, hit, after]. A hit far to the right would be cut off in a one-line row: then the text starts shortly before it. */
  Z.snip = function (text, query, room = 28, lead = 12) {
    const s = String(text || ''), raw = String(query || '').trim();
    for (const fold of raw ? [foldBase, foldUml] : []) {
      const q = fold(raw), at = [];
      let f = '';
      for (let i = 0; i < s.length; i++) for (const c of fold(s[i])) { f += c; at.push(i); }
      const p = f.indexOf(q);
      if (p < 0 || !q) continue;
      const from = at[p], to = at[p + q.length - 1] + 1;
      const cut = to > room ? s.indexOf(' ', from - lead) + 1 : 0, start = cut > 0 && cut <= from ? cut : 0;
      return [(start ? '…' : '') + s.slice(start, from), s.slice(from, to), s.slice(to)];
    }
    return [s, '', ''];
  };

  Z.rankHits = function (query, { words = [], quotes = [], dict = [], cmds = [] } = {}) {
    const raw = String(query || '').trim();
    const q1 = foldBase(raw), q2 = foldUml(raw);
    const bare = stripArt(raw), qw1 = foldBase(bare), qw2 = foldUml(bare);
    const pWords = words.length && words[0] && 'w1' in words[0] ? words : Z.prepWords(words);
    const pQuotes = quotes.length && quotes[0] && 'de1' in quotes[0] ? quotes : Z.prepQuotes(quotes);

    if (!q1) {
      return {
        views: cmds.filter(c => c.kind === 'nav'),
        words: pWords.slice(0, 5).map(p => p.raw),
        quotes: [],
        dict: [],
        acts: cmds.filter(c => c.kind === 'act')
      };
    }

    const wScored = [];
    for (let i = 0; i < pWords.length; i++) {
      const p = pWords[i];
      let sc = 0;
      const tw = matchTier(p.w1, p.w2, qw1, qw2);
      if (tw === 3) sc = 300;
      else if (tw === 2) sc = 200;
      else if (tw === 1) sc = 100;
      if (sc < 260 && p.f1.length) {
        for (let j = 0; j < p.f1.length; j++) {
          const tf = matchTier(p.f1[j], p.f2[j], qw1, qw2);
          if (tf === 3 && sc < 260) sc = 260;
          else if (tf === 2 && sc < 170) sc = 170;
          else if (tf === 1 && sc < 80) sc = 80;
        }
      }
      if (sc < 240 && p.m1) {
        const tm = matchTier(p.m1, p.m2, q1, q2);
        if (tm === 3 && sc < 240) sc = 240;
        else if (tm === 2 && sc < 150) sc = 150;
        else if (tm === 1 && sc < 60) sc = 60;
      }
      if (sc > 0) wScored.push([sc, p.at, p.raw, p.k]);
    }
    wScored.sort((a, b) => (b[0] - a[0]) || (b[1] - a[1]));
    const topWords = wScored.slice(0, 5);
    const shownKeys = new Set(topWords.map(x => x[3]));

    const qScored = [];
    for (let i = 0; i < pQuotes.length; i++) {
      const p = pQuotes[i];
      let sc = 0;
      const td = matchTier(p.de1, p.de2, q1, q2);
      if (td === 3) sc = 300;
      else if (td === 2) sc = 200;
      else if (td === 1) sc = 100;
      if (sc < 200 && p.m1) {
        const tm = matchTier(p.m1, p.m2, q1, q2);
        if (tm === 3 && sc < 200) sc = 200;
        else if (tm === 2 && sc < 120) sc = 120;
        else if (tm === 1 && sc < 60) sc = 60;
      }
      if (!sc && p.t1 && matchTier(p.t1, p.t2, q1, q2)) sc = 10;
      if (sc > 0) qScored.push([sc, p.at, p.raw]);
    }
    qScored.sort((a, b) => (b[0] - a[0]) || (b[1] - a[1]));
    // A video title would bring in every sentence of that video: it only counts when no sentence has the word itself.
    const said = qScored.some(x => x[0] > 10) ? qScored.filter(x => x[0] > 10) : qScored;

    // The dictionary ranks by itself: it knows inflected forms ("gegangen" → gehen) and Turkish meanings. Its order stays.
    const found = [], looks = new Set();
    if (raw.length >= 2) {
      for (let i = 0; i < dict.length; i++) {
        const x = dict[i], h0 = x && x.h && x.h[0], h1 = x && x.h && x.h[1];
        if (!h0 || shownKeys.has(wordKey(h0, h1))) continue;
        // "früh" is an adjective and an adverb with one meaning: two rows that read the same are one row.
        const look = `${h0}|${h1 && h1[0] === 'n' ? h1 : ''}|${x.h[4] || ''}`;
        if (looks.has(look)) continue;
        looks.add(look);
        found.push(x);
      }
    }

    const cScored = [];
    for (let i = 0; i < cmds.length; i++) {
      const c = cmds[i];
      const tt = matchTier(foldBase(c.title), foldUml(c.title), q1, q2);
      const ts = c.sub ? matchTier(foldBase(c.sub), foldUml(c.sub), q1, q2) : 0;
      const tk = c.keys && c.keys.includes(q1) ? 1 : 0;
      const sc = tt ? tt * 100 : ts ? ts * 40 : tk ? 30 : 0;
      if (sc > 0) cScored.push([sc, i, c]);
    }
    cScored.sort((a, b) => (b[0] - a[0]) || (a[1] - b[1]));

    return {
      words: topWords.map(x => x[2]),
      quotes: said.slice(0, 4).map(x => x[2]),
      dict: found.slice(0, 6),
      more: wScored.length > 5 || found.length > 6,
      views: cScored.filter(x => x[2].kind === 'nav').map(x => x[2]),
      acts: cScored.filter(x => x[2].kind === 'act').map(x => x[2])
    };
  };

  if (typeof document === 'undefined' || !document.getElementById('main')) {
    if (typeof module !== 'undefined') module.exports = Z;
    return;
  }

  const h = Z.h, $ = id => document.getElementById(id), headEl = $('head') || document.querySelector('header.head'), main = $('main'), layer = $('layer'), bar = $('toast');
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  Z.useStyle(document, 'form');
  const glass = layer.attachShadow({ mode: 'open' });
  Z.useStyle(glass, 'card');

  const isApple = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');
  $('brand').prepend(Z.brandMark(24));
  $('qsearch').prepend(Z.icon('search', 16));
  if ($('qsearch-kbd')) $('qsearch-kbd').textContent = isApple ? '⌘K' : 'Ctrl K';

  /* ---------- shared by all views ---------- */
  const darkMq = matchMedia('(prefers-color-scheme: dark)');
  const THEME_INFO = {
    auto: ['Sistem', 'Sistem görünümü'],
    light: ['Açık', 'Açık görünüm'],
    dark: ['Koyu', 'Koyu görünüm']
  };
  const isDarkNow = t => t === 'dark' || (t !== 'light' && darkMq.matches);
  const nextTheme = cur => {
    const t = cur === 'light' || cur === 'dark' ? cur : 'auto';
    if (t === 'auto') return darkMq.matches ? 'light' : 'dark';
    if (t === 'light') return darkMq.matches ? 'dark' : 'auto';
    return darkMq.matches ? 'auto' : 'light';
  };
  function themeIcon(mode, size = 17) {
    if (mode === 'light') return Z.icon('sun', size);
    if (mode === 'dark') return Z.icon('moon', size);
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    const mk = (tag, attrs) => { const n = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('aria-hidden', 'true');
    svg.append(
      mk('circle', { cx: '12', cy: '12', r: '8.25', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8' }),
      mk('path', { d: 'M12 3.75a8.25 8.25 0 0 1 0 16.5z', fill: 'currentColor' })
    );
    return svg;
  }
  function quietRing(pct) {
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    const mk = (tag, attrs) => { const n = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
    const r = 7, c = +(2 * Math.PI * r).toFixed(2), clamped = Math.max(0, Math.min(100, pct)), fill = +(c * clamped / 100).toFixed(2);
    svg.setAttribute('viewBox', '0 0 18 18'); svg.setAttribute('width', '17'); svg.setAttribute('height', '17'); svg.setAttribute('aria-hidden', 'true');
    svg.append(mk('circle', { cx: '9', cy: '9', r: String(r), fill: 'none', 'stroke-width': '1.8', class: 'ring-track' }));
    if (clamped > 0) svg.append(mk('circle', { cx: '9', cy: '9', r: String(r), fill: 'none', 'stroke-width': '1.9', 'stroke-linecap': 'round', 'stroke-dasharray': `${fill} ${c}`, transform: 'rotate(-90 9 9)', class: 'ring-val' }));
    return svg;
  }

  let quiet = 0, hush = 0, toastWait = 0, toastOver = false, dayCache = null, storageWarned = false;
  const armToast = () => {
    clearTimeout(hush);
    if (bar.hidden || toastOver || bar.contains(document.activeElement)) return;
    hush = setTimeout(() => { bar.hidden = true; }, toastWait);
  };
  bar.addEventListener('pointerenter', () => { toastOver = true; clearTimeout(hush); });
  bar.addEventListener('pointerleave', () => { toastOver = false; armToast(); });
  bar.addEventListener('focusin', () => clearTimeout(hush));
  bar.addEventListener('focusout', e => { if (!bar.contains(e.relatedTarget)) armToast(); });
  function syncDayPill(targetView = shown) {
    const pill = $('daypill');
    if (!pill) return;
    if (!dayCache || targetView === 'bugun') { pill.hidden = true; return; }
    const d = dayCache.days.at(-1), min = Z.minutes(d && d.l || 0);
    if (!min) { pill.hidden = true; return; }
    const goal = dayCache.goal || app.S.goal || 20, pct = Math.min(100, Math.round((d.l || 0) / (goal * 60) * 100));
    const label = `Bugün ${min} / ${goal} dakika Almanca dinledin`;
    pill.title = label;
    pill.setAttribute('aria-label', label);
    pill.replaceChildren(quietRing(pct), h('span', null, `${min} dk`));
    pill.hidden = false;
  }
  function showStorageWarning(text) {
    if (!text || storageWarned) return;
    storageWarned = true;
    const box = $('notice');
    if (!box) return;
    box.replaceChildren(Z.part.note({
      kind: 'warn',
      text,
      act: h('div.r-acts', null,
        h('button.act.small.main', { type: 'button', on: { click: () => app.download('json').catch(app.fail) } }, 'Yedek al'),
        h('button.act.small.bare.icon', { type: 'button', 'aria-label': 'Uyarıyı kapat', title: 'Kapat', on: { click: () => { box.hidden = true; box.replaceChildren(); } } }, Z.icon('close', 15)))
    }));
    box.hidden = false;
  }

  const app = {
    S: { ...Z.DEFAULTS },
    focusSearch: false,
    focusQuote: '',
    send(op, data) { quiet = Date.now() + 1200; return Z.send(op, data); },
    async save(p) {
      Object.assign(app.S, p);
      if ('theme' in p) { Z.applyTheme(document.documentElement, app.S.theme); drawThemeBtn(); }
      app.S = await app.send('settings', { p });
      if (now && now.onSettings) now.onSettings(p);
    },
    toast(text, label, fn) {
      clearTimeout(hush);
      toastWait = label ? 10000 : 4500;
      bar.replaceChildren(...[h('span', null, text), label ? h('button', { type: 'button', on: { click: () => { clearTimeout(hush); bar.hidden = true; fn(); } } }, label) : null].filter(Boolean));
      bar.style.paddingRight = label ? '' : '18px';
      bar.hidden = false;
      armToast();
    },
    fail: e => { if (e && e.kind === 'gone') return; app.toast('Olmadı: ' + (e && e.message || e)); },
    async count(wg) {
      const t = wg ? null : await Z.send('today'), n = (wg || t.wg).missing, a = $('nav').querySelector('[href="#kelimeler"]');
      if (a) {
        a.querySelector('b')?.remove();
        if (n) a.append(h('b', { 'aria-label': n + ' kelimenin Türkçesi eksik', title: n + ' kelimenin Türkçesi eksik' }, n > 99 ? '99+' : n));
        requestAnimationFrame(() => moveNavPill(true));
      }
      if (t) { dayCache = t; syncDayPill(); }
      return t;
    },
    async word(r, rect) {
      const id = await Z.send('find', { key: r.k });
      if (id == null) {
        if (now && now.openRecord) return now.openRecord(r);
        location.hash = 'kelimeler';
        return app.toast('Bu kelime sözlükte yok; listeden düzenleyebilirsin.');
      }
      return app.card.open({ id, form: r.w, i: -1, ex: () => r.ex[0] || null }, rect);
    },
    async download(kind) {
      const [name, type] = {
        json: [`replik-yedek-${Z.day()}.json`, 'application/json'],
        anki: ['replik-anki.txt', 'text/plain'],
        csv: ['replik-kelimeler.csv', 'text/csv'],
        wortgarten: ['replik-wortgarten.json', 'application/json']
      }[kind];
      const text = await Z.send('export', { kind }), url = URL.createObjectURL(new Blob([text], { type }));
      h('a', { href: url, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 6e4);
      app.toast('İndiriliyor: ' + name, 'Kopyala', () => navigator.clipboard.writeText(text).then(() => app.toast('Kopyalandı.'), app.fail));
    },
    marked: Z.marked
  };
  app.card = Z.makeCard({
    root: glass, origin: () => layer.getBoundingClientRect(), bounds: () => ({ left: 0, top: 62, right: innerWidth, bottom: innerHeight }), settings: () => app.S,
    onClose() {}, onChange(c) { quiet = Date.now() + 1200; app.count(); if (now && now.changed) now.changed(c); }
  });
  Z.page = app;

  function drawThemeBtn() {
    const btn = $('themebtn');
    if (!btn) return;
    const t = app.S.theme === 'light' || app.S.theme === 'dark' ? app.S.theme : 'auto';
    const next = nextTheme(t);
    btn.title = `Tema: ${THEME_INFO[t][0]} · Değiştir: ${THEME_INFO[next][0]}`;
    btn.setAttribute('aria-label', `Tema: ${THEME_INFO[t][0]}, ${THEME_INFO[next][0]} yap`);
    btn.replaceChildren(themeIcon(t, 17));
    const seg = document.querySelector('#tercihler [aria-label="Görünüm"] input[value="' + t + '"]');
    if (seg && !seg.checked) seg.checked = true;
  }
  async function cycleTheme() {
    const next = nextTheme(app.S.theme);
    await app.save({ theme: next });
    drawThemeBtn();
    app.toast('Görünüm: ' + THEME_INFO[next][1]);
  }
  async function toggleSetting(key, label) {
    const next = !app.S[key];
    await app.save({ [key]: next });
    app.toast(`${label}: ${next ? 'Açık' : 'Kapalı'}`);
  }
  darkMq.addEventListener('change', drawThemeBtn);
  $('themebtn').addEventListener('click', () => cycleTheme().catch(app.fail));

  /* ---------- Global Spotlight Command Palette (⌘K / Ctrl+K) ---------- */
  function createSpotlight() {
    let openState = false, words = [], quotes = [], loaded = false, dirty = false, loading = null, dirtyTimer = 0;
    let dictHits = [], dictBusy = false, dictSeq = 0, dictTimer = 0;
    let items = [], activeIdx = 0, prevFocus = null;
    const centerRect = () => ({ left: innerWidth / 2 - 179, top: 74, right: innerWidth / 2 + 179, bottom: 74, width: 358, height: 0 });
    const go = hash => {
      if (location.hash !== '#' + hash) location.hash = hash;
      else if (hash === 'sahneler' && app.focusQuote && now?.focusQuote) { const id = app.focusQuote; app.focusQuote = ''; now.focusQuote(id); }
      else if (hash === 'kelimeler' && app.focusSearch) now?.ready?.();
    };

    function loadData(force = false) {
      if (loading && !force) return loading;
      if (loaded && !dirty && !force) return Promise.resolve();
      const run = Promise.all([Z.send('words').catch(() => []), Z.send('quotes').catch(() => [])]).then(([w, q]) => {
        words = Z.prepWords(w || []);
        quotes = Z.prepQuotes(q || []);
        loaded = true;
        dirty = false;
        if (openState) render(true);
      }).finally(() => { if (loading === run) loading = null; });
      loading = run;
      return run;
    }

    function markDirty() {
      dirty = true;
      clearTimeout(dirtyTimer);
      dirtyTimer = setTimeout(() => { if (openState || loaded) loadData(true); }, openState ? 60 : 220);
    }

    const idle = globalThis.requestIdleCallback || (fn => setTimeout(fn, 250));
    idle(() => { if (!loaded) loadData(); });

    const inp = h('input.cmdk-in', {
      type: 'search', role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': 'cmdk-list',
      placeholder: 'Kelime, replik, sözlük veya komut…',
      'aria-label': 'Hızlı arama ve komutlar', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false',
      on: {
        input: () => { activeIdx = 0; scheduleDict(); render(); },
        keydown: e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
          else if (e.key === 'Home' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && items.length) { e.preventDefault(); activeIdx = 0; highlight(); }
          else if (e.key === 'End' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && items.length) { e.preventDefault(); activeIdx = items.length - 1; highlight(); }
          else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); activate(activeIdx, e.metaKey || e.ctrlKey); }
        }
      }
    });
    const closeBtn = h('button.cmdk-close', {
      type: 'button', 'aria-label': 'Kapat', title: 'Kapat (Esc)',
      on: { click: () => close(true) }
    }, Z.icon('close', 16));
    const listBox = h('div.cmdk-body', { id: 'cmdk-list', role: 'listbox', 'aria-label': 'Arama sonuçları' });
    const statusEl = h('div.cmdk-sr', { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
    const box = h('div.cmdk-box', null,
      h('div.cmdk-bar', null, Z.icon('search', 16), inp, closeBtn),
      listBox,
      statusEl,
      h('div.cmdk-foot', null,
        h('div.cmdk-hints', null,
          h('span.cmdk-hint', null, h('kbd', null, '↑↓'), 'gezin'),
          h('span.cmdk-hint', null, h('kbd', null, '↵'), 'aç'),
          h('span.cmdk-hint', null, h('kbd', null, isApple ? '⌘↵' : 'Ctrl ↵'), 'yeni sekme'),
          h('span.cmdk-hint', null, h('kbd', null, 'Esc'), 'kapat'))));
    const scrim = h('div.cmdk-scrim', {
      id: 'cmdk', hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Hızlı arama',
      on: {
        pointerdown: e => { if (e.target === scrim) close(true); },
        keydown: e => {
          if (e.key !== 'Tab') return;
          const focusables = [...box.querySelectorAll('input, button:not([tabindex="-1"]), a[href]')].filter(el => !el.disabled && !el.hidden && el.offsetParent !== null);
          if (!focusables.length) return;
          const first = focusables[0], last = focusables[focusables.length - 1];
          if (e.shiftKey) {
            if (document.activeElement === first || !box.contains(document.activeElement)) { e.preventDefault(); last.focus(); }
          } else if (document.activeElement === last || !box.contains(document.activeElement)) {
            e.preventDefault(); first.focus();
          }
        }
      }
    }, box);
    document.body.append(scrim);

    function commands() {
      const t = app.S.theme === 'light' || app.S.theme === 'dark' ? app.S.theme : 'auto';
      const next = nextTheme(t);
      return [
        { id: 'cmd-bugun', kind: 'nav', ico: 'home', title: 'Bugün', sub: 'Günlük dinleme ve kaldığın sahne', tag: 'Sayfa', href: '#bugun', keys: 'bugun ana sayfa ozet dinleme hedef', run: () => go('bugun') },
        { id: 'cmd-sahneler', kind: 'nav', ico: 'film', title: 'Sahneler', sub: 'Replik defteri ve dinleme oturumu', tag: 'Sayfa', href: '#sahneler', keys: 'sahneler replik defter dinleme oturumu alinti', run: () => go('sahneler') },
        { id: 'cmd-kelimeler', kind: 'nav', ico: 'bookmark', title: 'Kelimeler', sub: 'Kayıtlı kelimelerin ve sözlük', tag: 'Sayfa', href: '#kelimeler', keys: 'kelimeler sozluk liste wortgarten anki csv yazdir', run: () => go('kelimeler') },
        { id: 'cmd-kitaplik', kind: 'nav', ico: 'book', title: 'Kitaplık', sub: 'Filmler ve çevrimdışı metinler', tag: 'Sayfa', href: '#kitaplik', keys: 'kitaplik cevrimdisi film metin offline oku', run: () => go('kitaplik') },
        { id: 'cmd-kesfet', kind: 'nav', ico: 'compass', title: 'Keşfet', sub: 'Almanca kanallar ve basın seçkisi', tag: 'Sayfa', href: '#kesfet', keys: 'kesfet izle oku youtube kanal basin dergi', run: () => go('kesfet') },
        { id: 'cmd-ayarlar', kind: 'nav', ico: 'gear', title: 'Ayarlar', sub: 'Altyazı, Wortgarten ve veri', tag: 'Sayfa', href: '#ayarlar', keys: 'ayarlar tercihler wortgarten altyazi ceviri', run: () => go('ayarlar') },
        { id: 'cmd-yenilikler', kind: 'nav', ico: 'spark', title: 'Yenilikler', sub: 'Yeni gelenler ve nasıl kullanılır', tag: 'Sayfa', href: '#yenilikler', keys: 'yenilikler yeni surum nasil kullanilir yardim', run: () => go('yenilikler') },
        { id: 'cmd-gender', kind: 'act', ico: 'sliders', title: 'Artikel çizgisi aç / kapat', sub: app.S.gender ? 'Şu an açık' : 'Şu an kapalı', tag: app.S.gender ? 'Açık' : 'Kapalı', keys: 'artikel cizgi cinsiyet gender der die das renk alt cizgi', run: () => toggleSetting('gender', 'Artikel çizgisi').catch(app.fail) },
        { id: 'cmd-marknew', kind: 'act', ico: 'spark', title: 'Yeni kelimeleri işaretle aç / kapat', sub: app.S.markNew ? 'Şu an açık' : 'Şu an kapalı', tag: app.S.markNew ? 'Açık' : 'Kapalı', keys: 'yeni kelime isaretle noktali cizgi marknew bilmedigim', run: () => toggleSetting('markNew', 'Yeni kelimeleri işaretle').catch(app.fail) },
        { id: 'cmd-theme', kind: 'act', ico: isDarkNow(t) ? 'sun' : 'moon', title: 'Tema değiştir', sub: `${THEME_INFO[t][0]} → ${THEME_INFO[next][0]}`, tag: 'Komut', keys: 'tema acik koyu karanlik aydinlik sistem sinema edebiyat', run: () => cycleTheme().catch(app.fail) },
        { id: 'cmd-json', kind: 'act', ico: 'download', title: 'JSON yedek indir', sub: 'Kelimelerin, repliklerin ve geçmişin', tag: 'Komut', keys: 'yedek indir json disa aktar backup', run: () => app.download('json').catch(app.fail) }
      ];
    }

    function scheduleDict() {
      clearTimeout(dictTimer);
      const raw = inp.value.trim();
      dictSeq++;
      if (raw.length < 2) { dictHits = []; dictBusy = false; return; }
      dictBusy = true;
      const my = dictSeq;
      dictTimer = setTimeout(async () => {
        let res = await Z.send('search', { q: raw, limit: 12 }).catch(() => []);
        if (my !== dictSeq || !openState) return;
        res = res || [];
        if (res.length < 6 && /[aou]e/i.test(raw)) {
          const alt = raw.replace(/ae/gi, m => m[0] === 'A' ? 'Ä' : 'ä').replace(/oe/gi, m => m[0] === 'O' ? 'Ö' : 'ö').replace(/ue/gi, m => m[0] === 'U' ? 'Ü' : 'ü');
          if (alt !== raw) {
            const extra = await Z.send('search', { q: alt, limit: 8 }).catch(() => []);
            if (my !== dictSeq || !openState) return;
            const seen = new Set(res.map(x => x.id));
            for (const x of extra || []) if (!seen.has(x.id)) { seen.add(x.id); res.push(x); }
          }
        }
        dictHits = res;
        dictBusy = false;
        render(true);
      }, 16);
    }

    function highlight() {
      const rows = listBox.querySelectorAll('.cmdk-row');
      if (!rows.length) {
        inp.removeAttribute('aria-activedescendant');
        return;
      }
      activeIdx = Math.max(0, Math.min(rows.length - 1, activeIdx));
      rows.forEach((el, i) => {
        const on = i === activeIdx;
        el.classList.toggle('active', on);
        el.setAttribute('aria-selected', String(on));
        if (on) {
          inp.setAttribute('aria-activedescendant', el.id);
          el.scrollIntoView({ block: 'nearest' });
        }
      });
    }

    function move(dir) {
      if (!items.length) return;
      activeIdx = (activeIdx + dir + items.length) % items.length;
      highlight();
    }

    function activate(idx = activeIdx, newTab = false) {
      const pick = items[idx];
      if (!pick) return;
      if (newTab && pick.href) {
        const targetUrl = new URL(pick.href, location.href).href;
        close(true);
        window.open(targetUrl, '_blank', 'noopener,noreferrer');
        return;
      }
      close(false);
      pick.run();
    }

    function escape() {
      if (inp.value) {
        inp.value = '';
        dictHits = []; dictBusy = false; dictSeq++; clearTimeout(dictTimer);
        activeIdx = 0;
        render();
        inp.focus();
      } else {
        close(true);
      }
    }

    function render(preserveIdx = false) {
      const raw = inp.value.trim(), q = foldBase(raw);
      const ranked = Z.rankHits(raw, { words, quotes, dict: dictHits, cmds: commands() });
      const groups = [];
      items = [];

      const pushSaved = () => {
        if (!ranked.words.length) return;
        groups.push([q ? 'Kayıtlı kelimelerin' : 'Son kaydedilen kelimeler', ranked.words.map(r => ({
          ico: 'bookmark',
          titleEl: h('span.cmdk-title.cmdk-de', { lang: 'de' }, Z.title(r.w, r.cls, r.rx === 2)),
          sub: r.tr || r.made || r.en || r.note || '',
          speakText: r.w,
          tag: r.wg && /sent|have/.test(r.wg.s) ? 'Wortgarten' : r.tr ? 'Kayıtlı' : 'Türkçesi eksik',
          href: r.ex && r.ex[0] ? Z.exampleLink(r.ex[0]) : '',
          run: () => app.word(r, centerRect()).catch(app.fail)
        }))]);
      };
      const said = de => { const [a, hit, b] = Z.snip(de, raw); return [(a[0] === '…' ? '' : '„') + a, hit ? h('b', null, hit) : null, b + '“']; };
      const pushQuotes = () => {
        if (!ranked.quotes.length) return;
        groups.push(['Replikler', ranked.quotes.map(x => ({
          ico: 'quote',
          titleEl: h('span.cmdk-title.cmdk-de.cmdk-said', { lang: 'de' }, ...said(x.de)),
          sub: x.tr || x.title || '',
          speakText: x.de,
          tag: x.t != null && x.t > 0 ? Z.clock(x.t) : 'Replik',
          href: Z.exampleLink(x) || '',
          run: () => { app.focusQuote = x.id; go('sahneler'); }
        }))]);
      };
      const pushDict = () => {
        if (raw.length < 2 || !ranked.dict.length) return;
        groups.push(['Sözlük', ranked.dict.map(x => {
          const [w, cls, , , gloss] = x.h;
          return {
            ico: 'search',
            titleEl: h('span.cmdk-title.cmdk-de', { lang: 'de' }, Z.title(w, cls)),
            sub: gloss || '',
            speakText: w,
            tag: x.s === 'saved' ? 'Kayıtlı' : x.s === 'known' ? 'Biliyorum' : Z.POS[cls[0]] || 'Sözlük',
            run: () => app.card.open({ id: x.id, form: w, i: -1 }, centerRect()).catch(app.fail)
          };
        })]);
      };
      const mapCmd = c => ({
        ico: c.ico,
        titleEl: h('span.cmdk-title', null, c.title),
        sub: c.sub,
        tag: c.tag,
        href: c.href || '',
        run: c.run
      });
      const pushViews = () => {
        if (ranked.views.length) groups.push(['Sayfalar', ranked.views.map(mapCmd)]);
      };
      const pushActs = () => {
        if (ranked.acts.length) groups.push(['Komutlar', ranked.acts.map(mapCmd)]);
      };

      const inWords = () => { app.focusSearch = true; app.searchQuery = raw; go('kelimeler'); };
      if (q) {
        pushSaved(); pushQuotes(); pushDict();
        if (ranked.more) groups.push(['', [{ ico: 'bookmark', titleEl: h('span.cmdk-title', null, 'Tüm sonuçları Kelimeler’de göster'), run: inWords }]]);
        pushViews(); pushActs();
      }
      else { pushViews(); pushSaved(); pushActs(); }

      const nodes = [];
      for (const [label, rows] of groups) {
        if (label) nodes.push(h('div.cmdk-grp', null, label));
        for (const row of rows) {
          const idx = items.length;
          items.push(row);
          const speakBtn = row.speakText ? h('button.cmdk-say', {
            type: 'button', title: 'Dinle', 'aria-label': 'Dinle', tabIndex: -1,
            on: { click: e => { e.stopPropagation(); Z.speak(row.speakText, app.S); } }
          }, Z.icon('speak', 14)) : null;
          nodes.push(h('div.cmdk-row', {
            id: 'cmdk-opt-' + idx, role: 'option', tabIndex: -1, 'aria-selected': 'false',
            on: {
              click: e => activate(idx, e.metaKey || e.ctrlKey),
              pointerenter: () => { if (activeIdx !== idx) { activeIdx = idx; highlight(); } }
            }
          },
          h('span.cmdk-ico', { 'aria-hidden': 'true' }, Z.icon(row.ico, 15)),
          h('div.cmdk-main', null, row.titleEl, row.sub ? h('span.cmdk-sub', null, row.sub) : null),
          row.tag ? h('span.cmdk-tag', null, row.tag) : null,
          speakBtn));
        }
      }
      if (!nodes.length && !dictBusy && raw) {
        nodes.push(h('div.cmdk-empty', null,
          h('span', null, `“${raw}” için sonuç yok.`),
          h('small', null, 'Kelimenin ilk harflerini ya da Türkçesini dene.')));
      }
      listBox.replaceChildren(...nodes.filter(Boolean));
      if (!preserveIdx) activeIdx = 0;
      else if (activeIdx >= items.length) activeIdx = Math.max(0, items.length - 1);
      highlight();
      if (openState) {
        statusEl.textContent = !raw ? `${items.length} öğe` : items.length ? `${items.length} sonuç` : dictBusy ? '' : `“${raw}” için sonuç yok`;
      }
    }

    const syncViewport = () => {
      const vv = window.visualViewport;
      if (!vv) return;
      scrim.style.setProperty('--cmdk-vvh', Math.round(vv.height) + 'px');
      scrim.style.setProperty('--cmdk-vvt', Math.round(vv.offsetTop) + 'px');
    };

    async function open() {
      if (openState) { inp.focus(); inp.select(); return; }
      openState = true;
      prevFocus = document.activeElement;
      app.card.close();
      inp.value = '';
      dictHits = []; dictBusy = false; dictSeq++; clearTimeout(dictTimer);
      activeIdx = 0;
      document.documentElement.classList.add('cmdk-open');
      document.body.classList.add('cmdk-open');
      syncViewport();
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', syncViewport);
        window.visualViewport.addEventListener('scroll', syncViewport);
      }
      scrim.hidden = false;
      inp.setAttribute('aria-expanded', 'true');
      render();
      inp.focus();
      if (!loaded || dirty) loadData();
    }

    function close(restoreFocus = false) {
      if (!openState) return;
      openState = false;
      clearTimeout(dictTimer); dictSeq++;
      scrim.hidden = true;
      document.documentElement.classList.remove('cmdk-open');
      document.body.classList.remove('cmdk-open');
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', syncViewport);
        window.visualViewport.removeEventListener('scroll', syncViewport);
      }
      inp.setAttribute('aria-expanded', 'false');
      inp.removeAttribute('aria-activedescendant');
      statusEl.textContent = '';
      // the row it was opened from may have been drawn again meanwhile: then the page itself, never the top of the document
      if (restoreFocus) (prevFocus && prevFocus.isConnected && prevFocus !== document.body && typeof prevFocus.focus === 'function' ? prevFocus : main).focus({ preventScroll: true });
      prevFocus = null;
    }

    return {
      get isOpen() { return openState; },
      open,
      close,
      escape,
      markDirty,
      toggle() { return openState ? close(true) : open(); }
    };
  }

  const spotlight = createSpotlight();
  $('qsearch').addEventListener('click', () => spotlight.open());

  /* ---------- address, gliding nav pill, header, keys ---------- */
  const VIEWS = {
    bugun: ['Bugün', () => Z.viewToday(app, show), 'home'],
    sahneler: ['Sahneler', () => Z.viewScenes(app), 'film'],
    kelimeler: ['Kelimeler', () => Z.viewWords(app), 'bookmark'],
    kitaplik: ['Kitaplık', () => Z.viewShelf(app), 'book'],
    kesfet: ['Keşfet', () => Z.viewPlaces(), 'compass'],
    ayarlar: ['Ayarlar', () => Z.viewSetup(app), 'gear'],
    yenilikler: ['Yenilikler', () => Z.viewNews(app), 'spark']   // reached from Bugün, the settings and the quick search, not a tab
  };
  app.search = () => spotlight.open();
  const navEl = $('nav');
  const navPill = $('nav-pill') || (() => { const el = h('span.nav-pill', { id: 'nav-pill', 'aria-hidden': 'true' }); navEl.prepend(el); return el; })();
  let pillReady = false;
  function moveNavPill(instant = false) {
    const active = navEl.querySelector('a[aria-current="page"]');
    if (!active) { navPill.style.opacity = '0'; return; }
    const w = active.offsetWidth, x = active.offsetLeft;
    if (!w) return;
    const snap = instant || !pillReady || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (snap) navPill.classList.add('snap');
    navPill.style.width = w + 'px';
    navPill.style.transform = `translate3d(${x}px, 0, 0)`;
    navPill.style.opacity = '1';
    if (snap) {
      void navPill.offsetWidth;
      navPill.classList.remove('snap');
    }
    pillReady = true;
  }
  addEventListener('resize', () => moveNavPill(true), { passive: true });
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => moveNavPill(true)).observe(navEl);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => moveNavPill(true)).catch(() => {});

  let now = null, seq = 0, shown = '', skelTimer = 0, switching = false;
  const scrollPos = new Map();
  const syncHeadScroll = () => {
    if (headEl) headEl.classList.toggle('scrolled', scrollY > 2);
    if (shown && !switching) scrollPos.set(shown, scrollY);
  };
  addEventListener('scroll', syncHeadScroll, { passive: true });

  function markActiveNav(name, instant = false) {
    document.title = VIEWS[name][0] + ' · Replik';
    const ht = $('head-title');
    if (ht) ht.textContent = VIEWS[name][0];
    for (const a of navEl.querySelectorAll('a')) a.getAttribute('href') === '#' + name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
    moveNavPill(instant);
    syncDayPill(name);
  }

  async function show(e) {
    let id = location.hash.slice(1);
    if (id === 'izle') id = 'kesfet'; // backward-compatible alias
    const name = VIEWS[id] ? id : 'bugun', my = ++seq, same = name === shown;
    clearTimeout(skelTimer);
    if (!same) {
      switching = true;
      markActiveNav(name, !shown);
      skelTimer = setTimeout(() => {
        if (my !== seq) return;
        if (now && now.leave) { const old = now; now = null; old.leave(); }
        app.card.close();
        main.setAttribute('aria-busy', 'true');
        main.replaceChildren(Z.part.load(4));
      }, 150);
    }
    let v;
    try {
      v = await VIEWS[name][1]();
    } catch (x) {
      clearTimeout(skelTimer);
      main.removeAttribute('aria-busy');
      if (x && x.kind === 'gone') { switching = false; return; }
      if (my !== seq) return;
      v = {
        nodes: [Z.part.empty({
          icon: 'warn',
          title: 'Bu sayfa açılamadı',
          text: x && x.message || 'Beklenmeyen bir sorun oluştu.',
          act: h('button.act.main', { type: 'button', on: { click: () => show() } }, 'Yeniden dene')
        })]
      };
    }
    clearTimeout(skelTimer);
    main.removeAttribute('aria-busy');
    if (my !== seq) return v && v.leave && v.leave();
    if (now && now.leave) now.leave();
    app.card.close();
    now = v; shown = name;
    if (!same) letGo();
    const row = same && main.querySelector('.strip'), x = row ? row.scrollLeft : 0;
    main.replaceChildren(...v.nodes.filter(Boolean));
    if (x) (main.querySelector('.strip') || {}).scrollLeft = x;
    markActiveNav(name, same);
    if (!same) {
      const y = scrollPos.get(name) || 0;
      scrollTo(0, y);
      if (headEl) headEl.classList.toggle('scrolled', y > 2);
      if (e) {
        const titleEl = main.querySelector('h1, h2') || main;
        if (titleEl !== main && !titleEl.hasAttribute('tabindex')) titleEl.setAttribute('tabindex', '-1');
        titleEl.focus({ preventScroll: true });
      }
      requestAnimationFrame(() => { if (my === seq) { switching = false; if (headEl) headEl.classList.toggle('scrolled', scrollY > 2); } });
    } else {
      switching = false;
    }
    if (v.ready) v.ready();
  }

  const letGo = Z.part.hold(main);
  addEventListener('hashchange', show);
  addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); spotlight.toggle(); return; }
    if (spotlight.isOpen) { if (e.key === 'Escape') { e.preventDefault(); spotlight.escape(); } return; }
    if (e.key === 'Escape' && app.card.isOpen) return app.card.close();
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.matches('input:not([type=checkbox]):not([type=range]), textarea, select')) return;
    if (e.key === '/' && shown !== 'kelimeler' && shown !== 'sahneler' && shown !== 'kitaplik' && shown !== 'ayarlar') { e.preventDefault(); spotlight.open(); return; }
    if (now && now.keys) now.keys(e);
  }, true);
  document.addEventListener('pointerdown', e => { if (app.card.isOpen && !layer.contains(e.target)) app.card.close(); });
  let late = 0;
  const step = () => {
    if (document.visibilityState !== 'visible') return;
    app.count().catch(() => {});
    const box = document.querySelector('main .wg');
    if (box && box.hold()) late = setTimeout(step, 1500);
    else if (now && now.stale) now.stale();
  };
  const refresh = () => { clearTimeout(late); late = setTimeout(step, Math.max(350, quiet - Date.now())); };
  browser.storage.onChanged.addListener(ch => {
    if (ch.settings && ch.settings.newValue) {
      app.S = { ...Z.DEFAULTS, ...ch.settings.newValue };
      Z.applyTheme(document.documentElement, app.S.theme);
      drawThemeBtn();
      if (now && now.onSettings) now.onSettings(ch.settings.newValue);
    }
    if (ch.txs && now?.onTexts) now.onTexts();
    if (Object.keys(ch).some(k => /^(w:|q:|days:|vids|known|wg:)/.test(k))) {
      refresh();
      if (Object.keys(ch).some(k => /^(w:|q:)/.test(k))) spotlight.markDirty();
    }
  });
  const look = () => { if (navigator.onLine !== false) Z.send('garden', { max: 60000 }).catch(() => {}); };
  const connection = () => {
    $('offline-note').hidden = navigator.onLine !== false;
    if (now?.onConnection) now.onConnection();
    else if (['bugun', 'sahneler', 'kesfet'].includes(shown)) show();
    if (navigator.onLine !== false) look();
  };
  addEventListener('online', connection); addEventListener('offline', connection);
  $('offline-note').hidden = navigator.onLine !== false;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { refresh(); look(); if (now?.onVisible) now.onVisible(); } });

  $('nav').append(...Object.entries(VIEWS).filter(([id]) => id !== 'yenilikler').map(([id, [t, , ic]]) => h('a', {
    href: '#' + id,
    on: { click: e => { if (shown === id && location.hash === '#' + id) { e.preventDefault(); scrollPos.set(id, 0); scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } } }
  }, Z.icon(ic, 20), h('span', null, t))));
  drawThemeBtn();
  Z.send('boot').then(b => {
    app.S = b.settings;
    Z.applyTheme(document.documentElement, app.S.theme);
    drawThemeBtn();
    if (b.storageWarning) showStorageWarning(b.storageWarning);
  }).catch(app.fail).finally(() => { show(); app.count().catch(() => {}); look(); });
})(globalThis.Zeile ||= {});
