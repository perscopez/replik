/* Replik side panel & under-video meter on YouTube and web video players: transcript, word list, settings. */
(function (Z) {
  'use strict';
  const h = Z.h, doc = document;

  /** The line under the video: how much of today's goal is heard (used by both app.js and mirror.js). */
  Z.makeMeter = function ({ getSt, getSec, classes = [], watchTheme = false, ends = [], place }) {
    const host = h('div', { id: 'zeile-meter' }), root = host.attachShadow({ mode: 'open' });
    Z.useStyle(root, 'meter');
    for (const c of classes) if (c) host.classList.add(c);
    const day = h('span'), fill = h('i');
    const btn = h('button', { type: 'button', on: { click: () => Z.send('home', { hash: 'bugun' }) } }, h('span.line', { 'aria-hidden': 'true' }, fill), day);
    root.append(btn);
    const theme = () => { host.style.colorScheme = Z.phone ? Z.phone.look() : Z.pageTheme(); };
    if (watchTheme && typeof MutationObserver === 'function' && doc.documentElement) {
      const dark = new MutationObserver(theme);
      dark.observe(doc.documentElement, { attributes: true, attributeFilter: ['dark', 'darker-dark-theme', 'data-theme', 'data-look', 'style'] });
      ends.push(() => dark.disconnect());
    }
    const minutes = s => Z.minutes ? Z.minutes(s) : Math.floor(Math.max(0, Number(s) || 0) / 60);
    let last = '';
    function update() {
      const st = getSt(), sec = Math.max(0, Math.round(getSec() || 0)), min = minutes(sec), goal = Math.max(1, (st && st.settings && st.settings.goal) || 20);
      const part = Math.min(1, Math.round(200 * sec / (goal * 60)) / 200), k = min + '/' + goal + '/' + part;
      if (k === last) return;
      last = k; fill.style.transform = `scaleX(${part})`; day.textContent = `Bugün ${min} dk`;
      btn.title = `Bugün ${min} dakika dinledin, günlük hedefin ${goal} dakika. Replik sayfasını açar.`; btn.setAttribute('aria-label', btn.title);
    }
    function mount() {
      theme(); update();
      if (place) place(host);
    }
    return { host, mount, update, unmount: () => host.remove() };
  };

  /** words of one line as spans; el gets text nodes in between (shared by stage, panel and top-frame mirror) */
  Z.fillLine = function (el, u, toks, heads, state, i) {
    el.replaceChildren();
    if (u.x || !toks || !toks.length) { el.append(h('span.x', u.t || !u.o ? null : { lang: '' }, u.t || u.o || '…')); return; }
    let p = 0;
    if (u.sp) el.append('– ');
    toks.forEach((t, j) => {
      if (t.a > p) el.append(u.t.slice(p, t.a));
      const s = doc.createElement('span'); s.textContent = u.t.slice(t.a, t.b); s._z = [i, j];
      Z.paint(s, t, heads, state); el.append(s); p = t.b;
    });
    if (p < u.t.length) el.append(u.t.slice(p));
  };
  Z.paint = function (s, t, heads, state) {
    const extra = ['open', 'twin', 'at'].filter(c => s.classList.contains(c));
    s.className = [Z.wordClass(t, heads, state) || (t.f === 'd' ? 'num' : 'w'), ...extra].join(' ');
  };

  function srtTime(ms) {
    const t = Math.max(0, Math.round(Number(ms) || 0));
    const hr = Math.floor(t / 3600000), mn = Math.floor((t % 3600000) / 60000), sc = Math.floor((t % 60000) / 1000), fr = t % 1000;
    const p2 = n => String(n).padStart(2, '0');
    return `${p2(hr)}:${p2(mn)}:${p2(sc)},${String(fr).padStart(3, '0')}`;
  }

  function safeFileName(title, ext) {
    const base = String(title || 'replik-metin')
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'replik-metin';
    return base + '.' + ext;
  }

  function exportTranscript(V, asSrt) {
    if (!V || !Array.isArray(V.units) || !V.units.length) return false;
    const items = V.units.filter(u => u && !u.x && u.t && u.t.trim());
    if (!items.length) return false;
    let out;
    if (asSrt) {
      out = items.map((u, idx) => {
        const de = (u.sp ? '– ' : '') + u.t.trim();
        const tr = V.tr && V.tr[u.i] ? String(V.tr[u.i]).trim() : '';
        const end = u.e > u.s ? u.e : u.s + 2000;
        return `${idx + 1}\n${srtTime(u.s)} --> ${srtTime(end)}\n${de}${tr ? '\n' + tr : ''}`;
      }).join('\n\n') + '\n';
    } else {
      const head = [V.title && String(V.title).trim(), V.url && String(V.url).trim()].filter(Boolean).join('\n');
      const body = items.map(u => {
        const de = (u.sp ? '– ' : '') + u.t.trim();
        const tr = V.tr && V.tr[u.i] ? String(V.tr[u.i]).trim() : '';
        return `[${Z.clock(u.s / 1000)}] ${de}${tr ? '\n' + tr : ''}`;
      }).join('\n\n');
      out = (head ? head + '\n\n' : '') + body + '\n';
    }
    const blob = new Blob([out], { type: asSrt ? 'application/x-subrip;charset=utf-8' : 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: safeFileName(V.title, asSrt ? 'srt' : 'txt'), style: { display: 'none' } });
    (doc.body || doc.documentElement).append(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1000);
    return true;
  }

  Z.makePanel = function (app) {
    const host = h('div', { id: 'zeile-panel' }), root = host.attachShadow({ mode: 'open' });
    // another site has no column to fill: a panel that only says why there are no lines is as tall as what it says
    Z.useStyle(root, 'panel', 'list', 'card', 'form', ':host(.web-panel:not(.phone)) .panel.bare:not(.shut) { height: auto; max-height: var(--replik-tall, min(580px, 70vh)); } :host(.web-panel:not(.phone)) .panel.bare .view { flex: 0 1 auto; }');
    let tab = 'text', shut = false, drawerOn = false, drawerTo = null, drawerClose = null, rows = [], of = null, drawn = '', follow = true, seen = null, list = null, seek = null, syncUi = null;           // list, seek, syncUi: of the text tab
    let wQuery = '', wSort = 'rank', only = 'all', subs = false, asked = !Z.phone;                       // subs: the subtitle settings are open; asked: the search row is on show

    const open = id => { shut = false; tab = id; drawn = ''; draw(); };
    const tabs = Z.part.tabs({ items: [['text', 'Metin'], ['words', 'Kelimeler'], ['set', 'Ayarlar']], value: tab, on: open, label: 'Panel' }), setTab = tabs.lastChild;
    const fold = h('button.act.bare.icon', { type: 'button', on: { click: () => { if (drawerOn && drawerClose) return drawerClose(); shut = !shut; drawn = ''; draw(); } } });
    const ready = () => !!app.V && app.V.status === 'ok';
    const more = Z.part.menu('Diğer seçenekler', () => [
      ready() && Z.phone && { label: 'Metinde ara', icon: 'search', on: () => { asked = true; open('text'); find.input.focus(); } },
      ready() && app.nudge && { label: 'Altyazı ayarları', icon: 'sliders', on: () => { subs = true; open('text'); } },
      ready() && !app.nudge && app.repair && (app.V.plain || (app.V.did || []).length) && { label: app.V.plain ? 'Temizlenmiş metni göster' : 'Özgün metni göster', icon: 'page', on: () => app.repair(!!app.V.plain) },
      ready() && { label: 'Metni indir', icon: 'download', hint: '.txt', on: () => exportTranscript(app.V, false) },
      ready() && { label: 'Altyazıyı indir', icon: 'download', hint: '.srt', on: () => exportTranscript(app.V, true) },
      ready() && !Z.phone && app.toggleKeys && { label: 'Klavye kısayolları', icon: 'help', hint: '?', on: () => app.toggleKeys() },
      { label: 'Görünüm ayarları', icon: 'gear', on: () => open('set') },
      { label: 'Replik sayfası', icon: 'home', on: () => Z.send('home', { hash: 'bugun' }) }
    ]);
    // iPad serves the desktop player, but a finger cannot hover over its subtitles.
    const rail = !Z.phone && navigator.maxTouchPoints > 0 ? h('div.rail', { role: 'group', 'aria-label': 'Satır denetimleri' }, ...app.transport()) : null;
    const bar = h('div.bar', null, tabs, rail, more, fold);

    // Search and subtitle settings stand above the scrolling text, so a line can never slide under them.
    const ONLY = [['all', 'Bütün satırlar'], ['new', 'Yeni kelimeli'], ['saved', 'Kayıtlı kelimeli'], ['quoted', 'Yer imli']], totals = { new: 0, saved: 0, quoted: 0 };
    const pickOnly = id => { only = id; if (seek) seek({ fromFilter: true }); };
    const find = Z.part.search({ placeholder: 'Metinde ara', on: () => seek && seek() });
    const sieve = Z.part.menu('Satırları süz', () => ONLY.map(([id, label]) => ({ label, icon: only === id ? 'check' : '', hint: id === 'all' ? '' : String(totals[id]), off: id !== 'all' && only !== id && !totals[id], on: () => pickOnly(id) })), { icon: 'filter' });
    const cnt = h('span', { role: 'status' }), hits = h('div.hits', { hidden: true }, cnt, h('button.act.bare.small', { type: 'button', on: { click: () => { find.set(''); pickOnly('all'); } } }, 'Bütün satırlar'));
    const drawer = h('section.subs', { hidden: true, 'aria-label': 'Altyazı ayarları' });
    const top = h('div.top', null, h('div.find', null, find, sieve), hits, drawer);
    const view = h('div.view'), chip = h('button.follow', { type: 'button', hidden: true, on: { click: () => { follow = true; chip.hidden = true; current(app.V.cur, true); } } });
    const woe = h('div.woe', { hidden: true });                                                             // what could not be saved
    const box = h('div.panel', null, bar, woe, top, view, chip);
    box.addEventListener('keydown', e => { if (e.target.matches('input, select, textarea')) { if (e.key === 'Escape') e.target.blur(); e.stopPropagation(); } else if (drawerOn && e.key !== 'Escape') e.stopPropagation(); });   // typing is not a shortcut
    for (const t of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'wheel', 'touchstart', 'touchend']) box.addEventListener(t, e => { if (drawerOn) e.stopPropagation(); }, { passive: true });
    root.append(box);

    const card = (Z.phone ? Z.phone.card : Z.makeCard)({
      root, settings: () => app.st.settings, origin: () => host.getBoundingClientRect(),
      bounds: () => ({ left: 0, top: 60, right: doc.documentElement.clientWidth, bottom: innerHeight }),
      onClose: () => { for (const w of root.querySelectorAll('.open')) w.classList.remove('open'); Z.light(root); }
    });

    const theme = () => { host.style.colorScheme = Z.phone ? Z.phone.look() : Z.pageTheme(); };
    const dark = new MutationObserver(theme); dark.observe(doc.documentElement, { attributes: true, attributeFilter: ['dark', 'darker-dark-theme', 'data-theme', 'data-look', 'style'] });
    app.ends.push(() => dark.disconnect());
    host.classList.toggle('phone', !!Z.phone);
    // Moving between the sidebar and the area below the player resets scrollTop in WebKit.
    // The list can also reflow while paused, e.g. when translations arrive above the current line.
    const size = new ResizeObserver(() => requestAnimationFrame(() => {          // a frame later: changing sizes inside the report makes the browser complain on the page
      const w = host.offsetWidth;
      if (rail) box.classList.toggle('stack', w > 0 && w < 600);
      if (app.V && app.V === of && view.clientHeight) align(rows[app.V.cur], true);
    }));
    size.observe(host); size.observe(view);
    app.ends.push(() => { size.disconnect(); if (seen) seen.disconnect(); clearTimeout(later); });

    /** right column on wide pages, above the comments on narrow ones, under the line on a phone, or docked inside a player as a drawer */
    function mount() {
      theme();
      if (drawerOn && drawerTo && drawerTo.isConnected) {
        host.classList.add('drawer');
        host.style.colorScheme = 'dark';
        if (host.parentNode !== drawerTo) {
          const y = view.scrollTop;
          drawerTo.append(host);
          if (y) view.scrollTop = y;
          if (app.V && app.V === of) align(rows[app.V.cur], true);
        }
        return;
      }
      host.classList.remove('drawer');
      if (Z.phone) { const to = Z.phone.block(); if (to && host.parentNode !== to) to.append(host); return; }
      if (Z.web) {
        const loc = app.mountAnchor && app.mountAnchor();
        if (!loc || !loc.parent) return;
        host.classList.add('web-panel');
        const meter = doc.getElementById('zeile-meter');
        const anchor = meter && meter.parentNode === loc.parent ? meter : loc.after && loc.after.parentNode === loc.parent ? loc.after : null;
        if (host.parentNode !== loc.parent || (anchor && anchor.nextElementSibling !== host)) anchor ? anchor.after(host) : loc.parent.append(host);
        return;
      }
      const wide = doc.querySelector('ytd-watch-flexy #secondary-inner'), below = doc.querySelector('ytd-watch-flexy #below');
      const to = wide && wide.offsetParent && wide.offsetWidth > 200 ? wide : below || wide;
      const meter = to === below && doc.getElementById('zeile-meter');
      if (to && host.parentNode !== to) {
        const y = view.scrollTop;
        meter && meter.parentNode === to ? meter.after(host) : to.prepend(host);
        if (y) view.scrollTop = y;
        if (app.V && app.V === of) align(rows[app.V.cur], true);
      }
    }

    function makeUploadBtn(label = 'Altyazı dosyası yükle') {
      if (!app.uploadVtt) return null;
      const error = h('span.upload-error', { role: 'alert', hidden: true });
      const trouble = msg => { error.textContent = msg; error.hidden = !msg; };
      const file = h('input', { type: 'file', accept: '.vtt,.srt,text/vtt,application/x-subrip,text/plain', hidden: true, on: { change: async e => {
        const f = e.target.files[0]; e.target.value = ''; if (!f) return;
        trouble('');
        if (f.size > 4 * 1024 * 1024) return trouble('Altyazı dosyası en fazla 4 MB olabilir.');
        try { const buf = await f.arrayBuffer(); await app.uploadVtt(Z.decodeSub ? Z.decodeSub(buf) : new TextDecoder().decode(buf), f.name); }
        catch { trouble('Dosya okunamadı. Başka bir .srt veya .vtt dene.'); }
      } } });
      return [h('button.act.small', { type: 'button', title: 'Cihazından .srt ya da .vtt dosyası aç', on: { click: () => file.click() } }, label), file, error];
    }

    function makeSearchBox(initial) {
      if (!app.searchSubs) return null;
      const inp = h('input.field', { type: 'search', value: initial || '', placeholder: 'Film ya da dizi adı', 'aria-label': 'Film ya da dizi adı', on: { keydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); goSearch(); } } } });
      const goSearch = () => { const q = inp.value.trim(); if (q) app.searchSubs(q); else inp.focus(); };
      return h('div.ask', null, inp, h('button.act', { type: 'button', on: { click: goSearch } }, 'Ara'), h('small', null, 'Örnek: Dark S1E2. Ararsan başlık ve varsa bölüm bilgisi çevrimiçi altyazı servislerine gönderilir.'));
    }

    const language = code => { try { return new Intl.DisplayNames(['tr'], { type: 'language' }).of(code); } catch { return code; } };
    /** The series is known, the page does not say which episode is on. */
    function episode(show) {
      const num = (label, value, max) => h('input.field', { type: 'number', min: 1, max, required: true, inputMode: 'numeric', value: value || '', 'aria-label': label, placeholder: label, on: { keydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ask(); } } } });
      const s = num('Sezon', show && show.season, 99), e = num('Bölüm', show && show.episode, 999);
      const ask = () => { const bad = [s, e].find(x => !x.checkValidity()); if (bad) { bad.focus(); bad.reportValidity(); } else app.episode(+s.value, +e.value); };
      return h('div.note', null, h('p', null, h('b', null, show && show.title || 'Dizi'), ' bulundu. Hangi bölümü izliyorsun?'), h('div.ask.ep', null, s, e, h('button.act.main', { type: 'button', on: { click: ask } }, 'Bölümü ara')));
    }

    function trouble() {
      const list = shut || !app.trouble ? [] : app.trouble().slice(0, 2);
      woe.hidden = !list.length;
      woe.replaceChildren(...list.map(t => Z.part.note({ kind: 'error', text: t.text, act: h('button.act.small', { type: 'button', on: { click: e => { e.currentTarget.disabled = true; t.again(); } } }, 'Yeniden dene') })));
    }

    let freshN = -1;
    function updateWordsPill() {
      const V = app.V, n = V && V.status === 'ok' && V.tok && V.tok.length && Z.summary ? Z.summary(V, app.st).fresh.length : 0;
      if (n !== freshN) tabs.count('words', (freshN = n) || null);
    }

    function draw() {
      const V = app.V; if (!V) return;
      const key = JSON.stringify([V.id, V.status, V.kind, tab, shut, subs, asked, V.trKind, V.trackId, V.revision, (V.choices || []).map(x => x.id), V.show, V.searchError, V.err, !!V.trWait, V.plain, (V.did || []).map(x => x.text)]);
      if (key === drawn) return;
      const changed = of !== V || tab !== view._tab;
      if (of !== V) { wQuery = ''; only = 'all'; find.set(''); subs = false; asked = !Z.phone; }
      drawn = key; of = V; view._tab = tab;
      box.classList.toggle('bare', tab !== 'set' && V.status !== 'ok');
      box.classList.toggle('shut', shut); host.classList.toggle('shut', shut); view.hidden = shut; chip.hidden = true;
      if (rail) rail.hidden = V.status !== 'ok';
      top.hidden = shut || tab !== 'text' || V.status !== 'ok';
      if (list) size.unobserve(list);
      if (seen) seen.disconnect();
      fold.title = drawerOn ? 'Paneli kapat (P)' : shut ? 'Aç' : 'Küçült'; fold.setAttribute('aria-label', fold.title); fold.replaceChildren(Z.icon(drawerOn ? 'close' : shut ? 'down' : 'up', 20));
      setTab.hidden = tab !== 'set'; tabs.set(shut ? '' : tab);
      updateWordsPill(); trouble();
      if (shut) return;
      card.close(); rows = []; if (changed) { halt(); view.scrollTop = 0; }
      if (tab === 'set') return view.replaceChildren(Z.settingsForm(app.st.settings, app.set, Z.QUICK.filter(k => !Z.phone || k !== 'place')), h('div.note', null, h('button.act', { type: 'button', on: { click: () => Z.send('home', { hash: 'ayarlar' }) } }, 'Bütün ayarlar')));
      if (V.status === 'load') return view.replaceChildren(h('div.note', { role: 'status' }, h('p', null, 'Altyazı hazırlanıyor…'), Z.part.load(4)));
      if (V.status === 'none') {
        if (Z.kino) {                                                                             // the cinema page says itself what is missing; only the device language is ours to explain
          const lang = V.needLang && language(V.needLang);
          return view.replaceChildren(h('div.note', null, h('p', null, lang ? Z.isChrome ? Z.packHint(lang) : `Bu filmin altyazısı ${lang}. Sistem Ayarları › Çeviri Dilleri’nden ${lang} indirirsen cihazda Almancaya çevrilir.` : 'Altyazı hazır olunca filmin metni burada görünür.')));
        }
        if (V.kind === 'episode' && app.episode) return view.replaceChildren(episode(V.show), h('div.note', null, makeSearchBox(''), h('div.acts', null, makeUploadBtn())));
        const off = navigator.onLine === false;                                                   // searching needs the internet, an own file does not
        const hint = (V.needLang ? Z.isChrome ? Z.packHint(language(V.needLang)) : `Bu videonun altyazısı ${language(V.needLang)}. Sistem Ayarları › Çeviri Dilleri’nden ${language(V.needLang)} indirirsen cihazda Almancaya çevrilir.`
          : off ? 'İnternet yok, çevrimiçi altyazı aranamıyor. Kendi altyazı dosyanı yükleyebilirsin.'
          : V.kind === 'noMatch' ? 'Bu aramada Almanca altyazı bulunmadı. Başlığı değiştirebilir ya da kendi dosyanı yükleyebilirsin.'
          : app.searchSubs ? 'Videonun Almanca altyazısı yok. Çevrimiçi arayabilir ya da kendi dosyanı yükleyebilirsin.'
          : 'Bu videoda Almanca altyazı bulunamadı. Altyazılı başka bir video deneyebilirsin.');
        const inferred = V.kind === 'ask' && app.searchSubs && !off ? h('button.act.main', { type: 'button', on: { click: () => app.searchSubs('') } }, 'Bu video için ara') : null;
        return view.replaceChildren(h('div.note', null, h('p', null, hint), h('div.acts', null, inferred, makeUploadBtn()), off ? null : makeSearchBox(V.searchHint || V.title)));
      }
      if (V.status === 'err') return view.replaceChildren(h('div.note', null, h('p', null, V.err),
        h('div.acts', null, V.kind === 'idle' ? null : h('button.act.main', { type: 'button', on: { click: app.retry } }, V.kind === 'gone' ? 'Sayfayı yenile' : 'Yeniden dene'), makeUploadBtn()), navigator.onLine === false ? null : makeSearchBox(V.searchHint || V.title)));
      if (tab === 'words') return words();
      text(changed);
    }

    /* ---------- Metin ---------- */
    const isFiltered = () => !!find.input.value.trim() || only !== 'all';
    function text(changed) {
      const V = app.V, oldTop = view.scrollTop, emptyNote = h('div.note', { hidden: true, role: 'status' });
      list = h('div', { role: 'list', 'aria-label': 'Altyazı satırları' }); seek = search;
      seen = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { const r = e.target._r; seen.unobserve(e.target); Z.fillLine(r.l, V.units[r.i], V.tok[r.i], V.heads, app.st, r.i); r.full = true; } }, { root: view, rootMargin: '600px 0px' });
      rows = V.units.map(row);
      for (const r of rows) { list.append(r.el); seen.observe(r.el); }
      top.firstChild.hidden = !asked; settings();
      foot.textContent = kind();
      view.replaceChildren(...[V.searchError ? Z.part.note({ kind: 'error', text: V.searchError }) : null, list, emptyNote, foot].filter(Boolean));
      size.observe(list);
      turkish(rows.map(r => r.i));
      if (changed) { follow = true; }
      search({ keepScroll: !changed });
      if (!changed && !follow) view.scrollTop = oldTop;
      current(V.cur, true);

      function search(opts = {}) {
        const q = Z.fold(find.input.value.trim()), filtered = !!q || only !== 'all';
        let n = 0, minute = -1; totals.new = totals.saved = totals.quoted = 0;
        for (const r of rows) {
          const is = { all: true, new: rowHasNew(V, r.i, app.st), saved: rowHasSaved(V, r.i, app.st), quoted: rowIsQuoted(V, r.i) };
          for (const k in totals) if (is[k]) totals[k]++;
          const hit = is[only] && (!q || Z.fold(V.units[r.i].t).includes(q) || Z.fold(V.tr[r.i] || '').includes(q)), m = Math.floor(V.units[r.i].s / 6e4);
          r.el.hidden = !hit;
          r.el.classList.toggle('min', hit && (filtered || m !== minute));                                 // the clock stands at each new minute only
          if (hit) { n++; minute = m; }
        }
        sieve.classList.toggle('on', only !== 'all'); foot.hidden = filtered || !foot.textContent;
        hits.hidden = !filtered; if (filtered) cnt.textContent = [only !== 'all' && ONLY.find(x => x[0] === only)[1], n + ' satır'].filter(Boolean).join(' · ');
        emptyNote.hidden = !filtered || n > 0;
        if (!emptyNote.hidden) emptyNote.textContent = q ? 'Bu aramaya uyan satır yok.' : only === 'quoted' ? 'Henüz yer imli satır yok. Bir satırın sağındaki yer imine basarak ekleyebilirsin.' : only === 'saved' ? 'Bu videoda kayıtlı kelimen geçmiyor.' : 'Bu videoda yeni kelimeli satır kalmadı.';
        if (!opts.keepScroll) {
          if (q) { follow = false; chip.hidden = true; view.scrollTop = 0; }
          else if (opts.fromFilter) {
            follow = true; chip.hidden = true;
            const curRow = rows[V.cur];
            if (!curRow || curRow.el.hidden) view.scrollTop = 0;
          } else {
            follow = true; chip.hidden = true;
          }
        }
        ear();
        reseat();
        if (!opts.keepScroll && !q && follow) current(V.cur, true);
      }
    }
    /** Everything about the subtitle file itself, in one place that opens on demand */
    const foot = h('p.foot');
    function settings() {
      const V = app.V; syncUi = null; drawer.hidden = !subs;
      if (!subs) return drawer.replaceChildren();
      const line = (label, ...kids) => h('div.opt', null, h('span', null, label), h('div', null, ...kids));
      const sec = () => { const o = Math.round((app.V.userOffset || 0) * 10) / 10; return `${o > 0 ? '+' : ''}${String(o).replace('.', ',')} sn`; };
      const now = h('button.act.bare.small.now', { type: 'button', title: 'Kaydırmayı sıfırla', on: { click: () => shift(-(app.V.userOffset || 0)) } });
      const shift = d => { if (d) app.nudge(d); syncUi(); };
      const choices = Array.isArray(V.choices) ? V.choices : [];
      const RATES = [['1', 'Normal'], [String(23.976 / 25), 'Biraz yavaş'], [String(25 / 23.976), 'Biraz hızlı']];
      const rate = () => (RATES.find(([v]) => Math.abs(+v - (Number(app.V.fpsRate) || 1)) < 0.002) || RATES[0])[0];
      const speed = app.setRate && Z.part.pick({ options: RATES, value: rate(), label: 'Altyazı hızı: satırlar gittikçe kayıyorsa değiştir', on: v => app.setRate(parseFloat(v) || 1) });
      syncUi = () => { now.textContent = sec(); now.disabled = !app.V.userOffset; if (speed) speed.select.value = rate(); };
      const did = (V.did || []).map(d => d.text).filter(Boolean), search = makeSearchBox(V.searchHint || ''), upload = makeUploadBtn('Dosya yükle');
      drawer.replaceChildren(...[
        h('header', null, h('b', null, 'Altyazı ayarları'), h('button.act.bare.small.icon', { type: 'button', title: 'Kapat', 'aria-label': 'Altyazı ayarlarını kapat', on: { click: () => { subs = false; settings(); } } }, Z.icon('close', 15))),
        app.pickTrack && choices.length > 1 && line('Sürüm', Z.part.pick({ options: choices.map(c => [c.id, c.name]), value: V.trackId, label: 'Altyazı sürümü', on: v => app.pickTrack(v) })),
        app.nudge && line('Zaman', h('button.act.small', { type: 'button', title: 'Altyazı yarım saniye erken gelsin ([)', on: { click: () => shift(-.5) } }, 'Erken'), now, h('button.act.small', { type: 'button', title: 'Altyazı yarım saniye geç gelsin (])', on: { click: () => shift(.5) } }, 'Geç')),
        speed && line('Hız', speed),
        app.repair && (V.plain || did.length) && line('Metin', h('button.act.small', { type: 'button', title: did.join(' · '), on: { click: () => app.repair(!!V.plain) } }, V.plain ? 'Temizlenmiş metni göster' : 'Özgün metni göster')),
        upload && line('Kendi altyazın', ...upload),
        V.show && app.episode ? episode(V.show) : null,
        search
      ].filter(Boolean)); syncUi();
    }
    function rowHasNew(V, i, st) {
      const toks = V && V.tok && V.tok[i];
      if (!toks || !toks.length) return false;
      for (const t of toks) {
        const id = t.c && t.c[0] && t.c[0][0], hd = id != null && V.heads && V.heads[id];
        if (hd && !t.f && hd[1][0] !== 'e' && Z.status(st, hd[0], hd[1], hd[2]) === 'new') return true;
      }
      return false;
    }
    function rowHasSaved(V, i, st) {
      const toks = V && V.tok && V.tok[i];
      if (!toks || !toks.length) return false;
      for (const t of toks) {
        const id = t.c && t.c[0] && t.c[0][0], hd = id != null && V.heads && V.heads[id];
        if (hd && Z.status(st, hd[0], hd[1], hd[2]) === 'saved') return true;
      }
      return false;
    }
    const rowIsQuoted = (V, i) => !!(V && V.quoted && V.quoted.has(i));
    // All lines together are one Tab stop (a film has hundreds): up, down, Home and End go from line to line, left and right between time and bookmark.
    let seat = null;
    const stops = r => [r.t, r.q].filter(b => b.tagName === 'BUTTON');
    function sit(r) {
      if (!r || r === seat) return;
      if (seat) for (const b of stops(seat)) b.tabIndex = -1;
      seat = r; for (const b of stops(r)) b.tabIndex = 0;
    }
    const reseat = () => { if (!seat?.el.isConnected || seat.el.hidden) sit(rows.find(r => !r.el.hidden)); };   // the stop must be a line that can be seen
    view.addEventListener('focusin', e => { if (e.target.matches('.t, .qbtn')) sit(e.target.closest('.row')._r); });
    view.addEventListener('keydown', e => {
      if (!e.target.matches('.t, .qbtn') || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const r = e.target.closest('.row')._r, side = e.target === r.t ? 0 : 1;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') stops(r)[e.key === 'ArrowRight' ? 1 : 0]?.focus();
      else if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
        const shown = rows.filter(x => !x.el.hidden), i = shown.indexOf(r);
        const to = shown[e.key === 'Home' ? 0 : e.key === 'End' ? shown.length - 1 : i + (e.key === 'ArrowUp' ? -1 : 1)];
        if (to) (stops(to)[side] || to.t).focus();
      } else return;
      e.preventDefault(); e.stopPropagation();
    });
    let made = 0;
    const stamp = r => { const t = Z.clock(r.u.s / 1000); r.t.textContent = t; r.t.setAttribute('aria-label', t + ', buradan oynat'); };
    function row(u) {
      const V = app.V;
      const toLang = Z.trLang ? Z.trLang(app.st.settings) : 'tr';
      const r = { i: u.i, u, l: h('div.l', { lang: 'de' }, u.t ? (u.sp ? '– ' : '') + u.t : h('span.x', u.o ? { lang: '' } : null, u.o || '…')), l2: h('div.l2', { lang: toLang }) };
      const isSaved = !!(V && V.quoted && V.quoted.has(u.i));
      r.t = h('button.t', { type: 'button', title: 'Buradan oynat', on: { click: () => jump(r.i) } });
      stamp(r);
      r.q = app.saveQuote && !u.x ? h('button.qbtn' + (isSaved ? '.saved' : ''), {
        type: 'button',
        title: isSaved ? 'Yer imi eklendi' : 'Yer imi ekle',
        'aria-label': isSaved ? 'Yer imi eklendi' : 'Yer imi ekle',
        on: { click: e => { e.stopPropagation(); app.saveQuote(r.i, r.q); } }
      }, Z.icon(isSaved ? 'bookmarkFill' : 'bookmark', 16)) : h('span');
      r.el = h('div.row', { role: 'listitem' }, r.t, h('div', null, r.l, r.l2), r.q);
      // hundreds of rows carry the same two buttons: the line itself says which one VoiceOver is on
      r.l.id = 'zl-' + (++made);
      for (const b of stops(r)) b.setAttribute('aria-describedby', r.l.id);
      for (const b of stops(r)) b.tabIndex = -1;
      r.el._r = r;
      return r;
    }
    /** The lines were cut again. Rows that are still the same stay, and so does what the reader has in front of them. */
    function recut() {
      if (tab !== 'text' || shut || !rows.length) return refresh();
      const U = app.V.units, n = rows.length, same = (r, u) => r && u && r.u.t === u.t && r.u.s === u.s;
      const top = rows.find(r => !r.el.hidden && r.el.offsetTop + r.el.offsetHeight > view.scrollTop), y = top && top.el.offsetTop - view.scrollTop;
      let a = 0, b = 0;
      while (same(rows[a], U[a])) a++;
      while (b < Math.min(n, U.length) - a && same(rows[n - 1 - b], U[U.length - 1 - b])) b++;
      const next = rows[n - b], fresh = U.slice(a, U.length - b).map(row);
      for (const r of rows.splice(a, n - a - b, ...fresh)) { seen.unobserve(r.el); r.el.remove(); }
      for (const r of fresh) { next ? next.el.before(r.el) : list.append(r.el); seen.observe(r.el); }
      rows.forEach((r, i) => { r.i = i; r.u = U[i]; if (r.full) for (const w of r.l.children) if (w._z) w._z[0] = i; });
      refresh();
      if (isFiltered() && seek) seek({ keepScroll: true });
      current(app.V.cur, true);
      const at = !follow && top && rows.findLast(r => !r.el.hidden && r.u.s <= top.u.s);
      if (at) view.scrollTop = at.el.offsetTop - y;
    }
    /** says plainly what a machine wrote */
    const kind = () => {
      const V = app.V, langName = Z.trLangName ? Z.trLangName(V.trLang || app.st.settings) : 'Türkçe';
      if (V.from) return V.trKind === 'auto' ? `Almanca ve ${langName} çeviri otomatik` : 'Almanca çeviri otomatik';
      const by = [V.asr && 'altyazı', V.marked && 'noktalama', V.trKind === 'auto' && 'çeviri'].filter(Boolean);
      const base = by.length ? by.join(', ').replace(/, (?=[^,]*$)/, ' ve ') + ' otomatik' : '';
      return [V.extSub && 'Kaynak: OpenSubtitles', base, V.plain ? 'Özgün altyazı' : (V.did || []).length && 'Altyazı temizlendi', V.trWait && `${langName} çeviri yeniden denenecek`].filter(Boolean).join(' · ');
    };
    /** Listening first: the lines still to come do not give themselves away here either. */
    function ear() {
      if (!list) return;
      const de = app.st.settings.de, on = (de === 'new' || de === 'hide') && !isFiltered();
      list.classList.toggle('melt', on); list.classList.toggle('all', on && de === 'hide'); list.classList.toggle('start', on && !rows[app.V.cur]);
    }
    const jump = i => { follow = true; chip.hidden = true; app.go(i); };

    function current(i, force) {
      if (tab !== 'text' || shut || !rows.length) return;
      for (const r of view.querySelectorAll('.row.on')) r.classList.remove('on');
      ear(); reseat();
      const r = rows[i]; if (!r) return;
      r.el.classList.add('on');
      if (!r.el.hidden && !view.contains(root.activeElement)) sit(r);
      if (force) align(r, true); else setTimeout(() => { if (rows[i] === r && r.el.classList.contains('on')) align(r); });   // after the frame: there the layout is known already
    }
    /** WebKit carries a smooth scroll on through scrollTop = … and new content; only a view without a box lets go of it */
    let gliding = 0;
    function halt() { if (performance.now() < gliding) { const y = view.scrollTop; view.hidden = true; void view.offsetHeight; view.hidden = false; view.scrollTop = y; } gliding = 0; }
    function align(r, force) {
      if ((doc.fullscreenElement || doc.webkitFullscreenElement) && !drawerOn) return;
      if (!r || shut || tab !== 'text' || !follow || !app.st.settings.follow || r.el.hidden || find.input.value.trim() || !view.clientHeight) return;
      if (list.contains(root.activeElement) && root.activeElement.matches(':focus-visible')) return;              // the video does not pull the lines from under the keyboard
      const inset = Math.max(8, Math.min(view.clientHeight * .4 - r.el.offsetHeight / 2, view.clientHeight - r.el.offsetHeight));
      const top = Math.max(0, r.el.offsetTop - inset), d = Math.abs(view.scrollTop - top);
      if (d < (force ? 1 : 4)) return;
      const jump = force || d > view.clientHeight || matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (jump) halt(); else gliding = performance.now() + 1000;
      view.scrollTo({ top, behavior: jump ? 'auto' : 'smooth' });
    }
    // Scrolling yourself lets go of the video until you ask to come back.
    for (const t of ['wheel', 'touchmove', 'pointerdown', 'keydown']) view.addEventListener(t, e => {
      if (tab !== 'text' || t === 'pointerdown' && e.target !== view || t === 'keydown' && !/^Page(Up|Down)$/.test(e.key) || view.scrollHeight <= view.clientHeight) return;
      follow = false; if (t === 'wheel') card.close();
      const r = app.V && rows[app.V.cur]; if (!r || r.el.hidden || !app.st.settings.follow || find.input.value.trim()) return;
      const up = r.el.offsetTop < view.scrollTop + view.clientHeight / 2; if (!chip.hidden && chip._up === up) return;
      chip._up = up; chip.replaceChildren(Z.icon(up ? 'up' : 'down', 15), 'Şimdiki satıra dön'); chip.hidden = false;
    }, { passive: true });

    function turkish(list) {
      if (tab !== 'text' || !rows.length) return;
      const m = app.st.settings.tr, toLang = Z.trLang ? Z.trLang(app.V.trLang || app.st.settings) : 'tr';
      foot.textContent = kind(); foot.hidden = isFiltered() || !foot.textContent;
      for (const i of list) { const r = rows[i]; if (!r) continue; const t = app.V.tr[i] || ''; r.l2.lang = toLang; r.l2.textContent = t; r.l2.hidden = !t || m === 'hide' || m === 'new'; r.l2.classList.toggle('blur', m === 'blur'); }
    }

    view.addEventListener('click', e => {
      const w = e.target.closest('.w');
      if (w && w._z) { for (const x of root.querySelectorAll('.open')) x.classList.remove('open'); w.classList.add('open'); app.look(card, w._z[0], w._z[1], w.getBoundingClientRect()); Z.light(root, app.V.tok[w._z[0]][w._z[1]], w); return; }
      if (Z.finger && e.target.matches('.l2.blur')) return e.target.classList.remove('blur');
      const r = e.target.closest('.row');
      if (r && !e.target.closest('.t, .qbtn') && !String(getSelection() || '')) { card.isOpen ? card.close() : jump(r._r.i); }
    });

    /* ---------- Kelimeler ---------- */
    function words() {
      const V = app.V, s = Z.summary(V, app.st), known = s.all ? Math.round(100 * s.ok / s.all) : 0;
      const wRow = x => Z.wordRow(x, { look: (x, at) => app.look(card, x.i, x.j, at), keep: app.keep, where: 'Bu videoda' });
      const top = s.fresh.filter(x => x.h[3] === 't').slice(0, 7);
      const easy = s.fresh.filter(x => x.h[2] && x.h[2] <= 5000 && app.st.known[Z.key(x.h[0], x.h[1])] !== 0).slice(0, 30), acts = [];
      if (top.length) acts.push(Z.doing(top.length === 1 ? 'En yararlı kelimeyi kaydet' : `En yararlı ${top.length} kelimeyi kaydet`, true, () => app.keep(top), 'bookmark'));
      if (easy.length) { const b = Z.doing(easy.length === 1 ? '1 sık kelimeyi biliyorum' : `${easy.length} sık kelimeyi biliyorum`, false, () => Z.send('knownMany', { keys: easy.map(x => Z.key(x.h[0], x.h[1])) }), 'check'); b.title = 'En sık 5000 kelime arasından kalanları biliyorum diye işaretle'; acts.push(b); }
      const sum = h('div.sum', null, h('p', null, [known > 0 && `Kelimelerin %${known} kadarı tanıdık`, s.fresh.length && `${Z.num ? Z.num(s.fresh.length) : s.fresh.length} yeni kelime`].filter(Boolean).join(' · ') || 'Bu videoda yeni kelime yok.'), acts.length ? h('div.acts', null, ...acts) : null);
      const goTo = x => { tab = 'text'; drawn = ''; follow = true; draw(); app.go(x.i); };
      const learning = s.saved.length ? h('div.learn', null, h('h4', null, 'Bu videoda geçen kelimelerin'), Z.part.rail(h('div.chips', null, s.saved.slice(0, 24).map(x => {
        const u = V.units[x.i];
        return h('button.act.small', { type: 'button', lang: 'de', title: 'Sahneye git' + (u ? ' · ' + Z.clock(u.s / 1000) : ''), on: { click: e => e.altKey ? app.look(card, x.i, x.j, e.currentTarget.getBoundingClientRect()) : goTo(x) } }, x.h[0]);
      })))) : null;
      const wtools = h('div.wtools', null, Z.part.search({ placeholder: 'Kelimelerde ara', value: wQuery, on: v => { wQuery = v; renderList(); } }),
        Z.part.pick({ options: [['rank', 'Önce yararlı'], ['video', 'Video sırası']], value: wSort, label: 'Sıralama', on: v => { wSort = v; renderList(); } }));
      const wordList = h('div');
      function renderList() {
        const q = Z.fold(wQuery.trim());
        const hit = x => !q || Z.fold(x.h[0]).includes(q) || Z.fold(x.h[4] || '').includes(q);
        let fresh = s.fresh.filter(hit);
        if (wSort === 'video') fresh = [...fresh].sort((a, b) => a.i - b.i || a.j - b.j);
        const saved = s.saved.filter(hit);
        const parts = [...fresh.slice(0, 150).map(wRow)];
        if (saved.length) parts.push(h('h4.part', null, 'Öğrenmekte oldukların'), ...saved.map(wRow));
        if (!parts.length) parts.push(h('div.note', null, q ? 'Aramaya uyan kelime yok.' : 'Bu videodaki kelimelerin hepsini biliyorsun.'));
        wordList.replaceChildren(...parts.filter(Boolean));
      }
      renderList();
      view.replaceChildren(...[sum, learning, wtools, wordList].filter(Boolean));
    }

    function lines(indices) {
      updateWordsPill();
      if (tab !== 'text' || !rows.length) return;
      for (const i of indices) {
        const r = rows[i], u = app.V.units[i]; if (!r || !u) continue;
        r.u = u;
        if (r.full || u.t) { Z.fillLine(r.l, u, app.V.tok[i], app.V.heads, app.st, i); r.full = true; }
      }
      if (seek) seek({ keepScroll: true });
      if (app.V && app.V === of) align(rows[app.V.cur], false);
    }

    let later = 0;
    function refresh() {
      updateWordsPill();
      if (tab === 'text') {
        const V = app.V;
        if (syncUi) syncUi();
        for (const r of rows) {
          const u = V.units[r.i];
          if (u) { r.u = u; if (r.t) stamp(r); }
          if (r.q && r.q.tagName === 'BUTTON') {
            const qSaved = !!(V.quoted && V.quoted.has(r.i));
            if (qSaved !== r.q.classList.contains('saved')) {
              r.q.classList.toggle('saved', qSaved);
              r.q.replaceChildren(Z.icon(qSaved ? 'bookmarkFill' : 'bookmark', 16));
              r.q.title = qSaved ? 'Yer imi eklendi' : 'Yer imi ekle';
              r.q.setAttribute('aria-label', r.q.title);
            }
          }
          if (r.full) for (const w of r.l.children) if (w._z) Z.paint(w, V.tok[w._z[0]][w._z[1]], V.heads, app.st);
        }
        turkish(rows.map(r => r.i));
        if (seek) seek({ keepScroll: true });
      }
      else if (tab === 'words' && !shut) { clearTimeout(later); later = setTimeout(() => { const y = view.scrollTop; if (tab === 'words' && app.V && app.V.status === 'ok') { words(); view.scrollTop = y; } }, 60); }
    }
    /** the line on the video has given up its words, or taken them back */
    const reveal = open => { if (list) list.classList.toggle('peek', open); };
    function setDrawer(on, container, onClose) {
      drawerOn = !!(on && container);
      drawerTo = drawerOn ? container : null;
      drawerClose = drawerOn ? (onClose || null) : null;
      if (drawerOn) shut = false;
      drawn = '';
      if (drawerOn) { mount(); draw(); }
      else { host.classList.remove('drawer'); mount(); draw(); }
    }
    return { host, card, mount, draw, current, turkish, lines, recut, refresh, reveal, trouble, setDrawer, get drawer() { return drawerOn; }, unmount: () => { drawerOn = false; drawerTo = null; host.classList.remove('drawer'); card.close(); host.remove(); drawn = ''; } };
  };
})(globalThis.Zeile ||= {});
