/* Replik: toolbar popup. Dictionary search at top, this page's state in one block, last three words, five dashboard places at bottom. */
(function (Z) {
  'use strict';
  const h = Z.h, $ = id => document.getElementById(id);
  const browser = globalThis.browser || globalThis.chrome;
  const extBase = browser.runtime.getURL('');
  let S = { ...Z.DEFAULTS }, tab = null, here = null, permDenied = false, wg = null, recent = [], err = '', seq = 0, ready = false;

  const darkMq = matchMedia('(prefers-color-scheme: dark)');
  const THEME_LABEL = { auto: 'Sistem', light: 'Açık', dark: 'Koyu' };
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

  Z.useStyle(document, 'form');
  const glass = $('word').attachShadow({ mode: 'open' });
  Z.useStyle(glass, 'card');
  glass.append(h('style', null, ':host { display: block; } :host([data-theme="light"]) { color-scheme: light; --bg: #f8f7f4; --paper: #ffffff; --back: #f2f0eb; --sunk: #ebe8e1; --elev: #e0dcd3; --rule: rgb(38 29 18 / .11); --rule-strong: rgb(38 29 18 / .19); --ink: #1b1814; --dim: #62594e; --soft: #6f665b; --mark: #e8a623; --mark-hi: #f3b73c; --mark-ink: #8a5c05; --onmark: #15120d; --marker: rgb(232 166 35 / .24); --cue: #b83f2d; --m: #1e52b3; --f: #b9283d; --n: #156f48; --m-bg: rgb(30 82 179 / .10); --f-bg: rgb(185 40 61 / .10); --n-bg: rgb(21 111 72 / .10); --link: #1e52b3; } :host([data-theme="dark"]) { color-scheme: dark; --bg: #0e0d0b; --paper: #161411; --back: #110f0d; --sunk: #201d18; --elev: #2a2620; --rule: rgb(246 236 218 / .10); --rule-strong: rgb(246 236 218 / .18); --ink: #f3efe6; --dim: #a69d90; --soft: #968c7f; --mark: #f0b43b; --mark-hi: #f8c961; --mark-ink: #f2bc4d; --onmark: #15120d; --marker: rgb(240 180 59 / .22); --cue: #e0624a; --m: #7daef8; --f: #f28492; --n: #67cfa0; --m-bg: rgb(125 174 248 / .15); --f-bg: rgb(242 132 146 / .15); --n-bg: rgb(103 207 160 / .15); --link: #83b2fa; } .card { position: static !important; width: auto !important; max-width: none !important; max-height: none !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; animation: none !important; }'));

  const paintTheme = t => { Z.applyTheme(document.documentElement, t); Z.applyTheme($('word'), t); };
  const nowhere = { left: 0, top: 0, right: 360, bottom: 0, width: 360, height: 0 };
  const card = Z.makeCard({
    root: glass, origin: () => nowhere, bounds: () => ({ left: 0, top: 0, right: Math.max(360, innerWidth), bottom: 900 }),
    settings: () => S, onClose: () => { showCard(false); searchBox.input.focus(); },
    onChange: () => { refreshWords(); if (searchBox.input.value.trim().length >= 2) find(true); }
  });
  const showCard = on => { $('word-wrap').hidden = !on; $('main').hidden = on; };
  $('wback').replaceChildren(Z.icon('left', 16), 'Geri');
  $('wback').addEventListener('click', () => card.close());

  const home = hash => Z.send('home', { hash }).then(() => window.close(), fail);
  const openKino = () => browser.tabs.create({ url: browser.runtime.getURL('pages/kino.html') }).then(() => window.close(), fail);
  const fail = e => { if (e && e.kind === 'gone') return; err = e && e.message || String(e); draw(); };
  const clearErr = () => { err = ''; };
  const act = (cls, t, f) => h('button.act' + cls, { type: 'button', on: { click: () => { clearErr(); f(); } } }, t);

  /* ---------- top search field (Z.part.search) ---------- */
  const searchBox = Z.part.search({
    placeholder: 'Almanca ya da Türkçe ara…',
    label: 'Sözlükte ara',
    wait: 70,
    on: () => { clearErr(); find(); }
  });
  const field = searchBox.input;
  field.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown') {
      const b = document.querySelector('.hit');
      if (b) { e.preventDefault(); b.focus(); }
    } else if (e.key === 'Enter') {
      const q = field.value.trim();
      if (q.length < 2) return;
      e.preventDefault();
      find().then(found => {
        const b = found && q === field.value.trim() && document.querySelector('.hit');
        if (b) b.click();
      });
    }
  });
  const themeBtn = h('button.act.bare.icon.p-theme', { type: 'button', on: { click: () => setQuick({ theme: nextTheme(S.theme) }) } });
  function syncThemeBtn() {
    const t = S.theme === 'light' || S.theme === 'dark' ? S.theme : 'auto';
    const next = nextTheme(t);
    themeBtn.title = `Tema: ${THEME_LABEL[t]} · Değiştir: ${THEME_LABEL[next]}`;
    themeBtn.setAttribute('aria-label', `Tema: ${THEME_LABEL[t]}, ${THEME_LABEL[next]} yap`);
    themeBtn.replaceChildren(themeIcon(t, 17));
  }
  $('top').replaceChildren(searchBox, themeBtn);
  syncThemeBtn();

  const openHit = x => {
    showCard(true);
    $('word-wrap').scrollTop = 0;
    card.open({ id: x.id, form: x.h[0], i: -1 }, nowhere).catch(e => { showCard(false); fail(e); });
  };
  const openSaved = async r => {
    try {
      const id = await Z.send('find', { key: r.k });
      if (id == null) return home('kelimeler');
      showCard(true);
      $('word-wrap').scrollTop = 0;
      await card.open({ id, form: r.w, i: -1, ex: () => r.ex && r.ex[0] || null }, nowhere);
    } catch (e) { showCard(false); fail(e); }
  };
  const stepHit = e => {
    const to = e.key === 'ArrowDown' ? e.currentTarget.nextElementSibling : e.key === 'ArrowUp' ? e.currentTarget.previousElementSibling || field : null;
    if (to) { e.preventDefault(); to.focus(); }
  };
  async function find(keep) {
    const q = field.value.trim(), my = ++seq;
    if (keep !== true && card.isOpen) showCard(false);
    if (q.length < 2) { draw(); return false; }
    const res = await Z.send('search', { q, limit: 9 }).catch(e => { if (my === seq) fail(e); return null; });
    if (my !== seq || !res) return false;
    $('main').replaceChildren(res.length ? h('div.hits', { role: 'group', 'aria-label': 'Sözlük sonuçları' }, res.map(x => {
      const [w, cls, , , gloss] = x.h;
      return h('button.hit', { type: 'button', on: { click: () => openHit(x), keydown: stepHit } },
        h('b', { lang: 'de' }, Z.title(w, cls)),
        h('span.mean', null, gloss || '—'),
        h('span.st', null, x.s === 'saved' ? 'Kayıtlı' : x.s === 'known' ? 'Biliyorum' : Z.POS[cls[0]] || ''));
    })) : h('p.p-nohit', null, `“${q}” sözlükte bulunamadı.`));
    $('main').scrollTop = 0;
    return res.length > 0;
  }

  /* ---------- active tab probe & controls ---------- */
  const isSafariOwnUrl = u => /^(?:about|favorites|safari-resource|safari-extension|topsites|bookmarks|history|reading-list):/i.test(u);
  const isSafariStartTab = t => !t || t.id == null || isSafariOwnUrl(t.url || '') || (!t.url && /^(?:Start Page|Başlangıç Sayfası|Favorites|Favoriler|Yeni Sekme|New Tab)$/i.test((t.title || '').trim()));
  const cleanTitle = s => String(s || '').replace(/\s*[-·|]\s*(?:YouTube|Replik)\s*$/i, '').trim();
  const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const covLabel = cov => `%${Math.floor(100 * cov)} tanıdık`;

  async function probeTab() {
    permDenied = false;
    here = null;
    if (!tab || tab.id == null) return;
    const url = tab.url || '';
    if (url.startsWith(extBase)) {
      if (url.includes('/pages/kino.html') && browser.scripting) {
        here = await Z.tell(tab.id, 'state').catch(() => null);
      }
      return;
    }
    if (isSafariStartTab(tab)) return;
    if (!browser.scripting) return;
    try {
      const res = await browser.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true },
        injectImmediately: true,
        args: [extBase],
        func: base => {
          const own = browser.runtime.getURL('') === base;
          const st = own && globalThis.Zeile?.ops?.state?.() || null;
          return { top: window === window.top, href: location.href, title: document.title, st };
        }
      });
      const vals = (res || []).map(r => r && r.result).filter(Boolean);
      const topFrame = vals.find(v => v.top);
      if (topFrame) {
        if (!tab.url && topFrame.href) tab.url = topFrame.href;
        if (!tab.title && topFrame.title) tab.title = topFrame.title;
      }
      const states = vals.map(v => v.st).filter(Boolean);
      here = states.find(v => 'status' in v && v.id) || states.find(v => v.reader) || states.find(v => 'status' in v) || states[0] || null;
    } catch (e) {
      const msg = String(e && e.message || e);
      if (/^https?:/i.test(url) || (tab.title && !isSafariStartTab(tab)) || /permission|host|not allowed|izin/i.test(msg)) {
        permDenied = true;
      }
    }
  }

  const say = op => tab && tab.id != null ? Z.tell(tab.id, op).catch(() => null) : Promise.resolve(null);
  const again = async op => {
    here = await say(op);
    draw();
    if (here && here.status === 'load') setTimeout(() => again('state'), 700);
  };
  const setQuick = async p => {
    Object.assign(S, p);
    if ('theme' in p) { paintTheme(S.theme); syncThemeBtn(); }
    S = await Z.send('settings', { p }).then(s => ({ ...Z.DEFAULTS, ...s }), x => { fail(x); return S; });
    draw();
  };

  function subtitleRows(includeVideoToggle, host) {
    const rows = [];
    if (includeVideoToggle && here) {
      const onNow = here.status === 'ok';
      rows.push(h('div.p-row', null,
        h('label', { htmlFor: 'p-vid-on' }, 'Bu videoda altyazı'),
        h('input.sw', { id: 'p-vid-on', type: 'checkbox', role: 'switch', checked: onNow, on: { change: e => again(e.target.checked ? 'open' : 'close') } })));
    }
    rows.push(
      h('div.p-row', null, h('span', null, 'Almanca satır'), Z.choice('Almanca satır', S.de, { full: 'Tam', new: 'Yeniler', hide: 'Gizli' }, v => setQuick({ de: v }))),
      h('div.p-row', null, h('span', null, 'Türkçe satır'), Z.choice('Türkçe satır', S.tr, { show: 'Tam', new: 'Yeni', blur: 'Bulanık', hide: 'Gizli' }, v => setQuick({ tr: v }))),
      h('div.p-row', null, h('label', { htmlFor: 'p-autopause' }, 'Satır sonunda dur'), h('input.sw', { id: 'p-autopause', type: 'checkbox', role: 'switch', checked: !!S.autoPause, on: { change: e => setQuick({ autoPause: e.target.checked }) } }))
    );
    if (host && !/^(?:m\.)?youtube\.com$/.test(host)) {
      const cur = (S.sites || {})[host] || 'auto';
      rows.push(h('div.p-row', null,
        h('span', null, host),
        Z.choice('Site tercihi', cur, { auto: 'Oto', always: 'Aç', off: 'Kapat' }, async v => {
          try {
            S = await Z.send('site', { host, v: v === 'auto' ? null : v });
            draw();
            setTimeout(() => again('state'), 220);
          } catch (x) { fail(x); }
        })));
    }
    return h('div.p-rows', null, rows);
  }

  async function attachVideo() {
    const r = await Z.send('attachTab', { tabId: tab && tab.id }).catch(e => { fail(e); return null; });
    if (!r) return;
    if (r.error) { permDenied = true; draw(); return; }
    if (r.iframeHost) return fail(new Error(`Video gömülü oynatıcıda (${r.iframeHost}). Safari › Ayarlar › Genişletmeler › Replik › Web Siteleri içinde diğer sitelere izin verip sayfayı yenile.`));
    if (r.none) return fail(new Error('Bu sekmede oynatıcı bulunamadı. Önce videoyu başlatıp yeniden dene.'));
    await probeTab();
    draw();
  }

  async function toggleReader(wantOn) {
    clearErr();
    if (!tab || tab.id == null) return;
    if (wantOn) {
      try {
        await Z.send('read', { tab: { id: tab.id } });
        await new Promise(r => setTimeout(r, 120));
        await probeTab();
        draw();
      } catch {
        permDenied = true;
        draw();
      }
    } else {
      await say('stop');
      await probeTab();
      draw();
    }
  }

  function block({ kind, status, on, title, desc, rows, acts }) {
    return h('section.p-block', { 'aria-label': 'Bu sayfanın durumu' },
      h('div.p-head', null,
        h('div.p-kind', null,
          h('span', null, kind),
          status ? h('span.p-status', null, h('i.p-dot' + (on ? '.on' : ''), { 'aria-hidden': 'true' }), status) : null),
        h('h2.p-title', null, title),
        desc ? h('p.p-desc', null, desc) : null),
      rows || null,
      acts && acts.length ? h('div.p-acts', null, acts) : null);
  }

  function pageBlock() {
    if (!ready) return h('section.p-block', { 'aria-hidden': 'true' }, Z.part.load(3));
    const url = tab && tab.url || '', host = hostOf(url);

    // 1. Page without permission. This window already hangs from Replik's button, so the way out leads through Safari's settings.
    if (permDenied) {
      const steps = matchMedia('(hover: none)').matches
        ? ['Ayarlar › Uygulamalar › Safari › Genişletmeler › Replik’i aç.', 'Bu site için “İzin Ver”i seç.']
        : ['Safari › Ayarlar › Web Siteleri › Replik’i aç.', 'Bu sitenin yanında “İzin Ver”i seç.'];
      return block({
        kind: host || 'Bu sayfa',
        status: 'İzin yok',
        on: false,
        title: cleanTitle(tab && tab.title) || host || 'Bu sayfada izin gerekli',
        desc: 'Replik’in bu siteyi okumasına izin verilmemiş. Açmak için:',
        rows: h('ol.p-steps', null, steps.map(t => h('li', null, t))),
        acts: [
          act('.main.small', 'Sayfayı yenile', () => browser.tabs.reload(tab.id).then(() => window.close(), fail)),
          act('.small', 'Yeniden dene', () => probeTab().then(draw))
        ]
      });
    }

    // 2. Own film & Replik's own extension pages
    if (url.startsWith(extBase)) {
      if (url.includes('/pages/kino.html')) {
        const active = here && here.status === 'ok';
        return block({
          kind: 'Kendi filmin',
          status: active ? 'Altyazı açık' : 'Sinema açık',
          on: active,
          title: (here && here.title) || cleanTitle(tab && tab.title) || 'Sinema',
          desc: active
            ? [here.cov != null ? covLabel(here.cov) : '', here.fresh ? `${here.fresh} yeni kelime` : ''].filter(Boolean).join(' · ')
            : 'Bilgisayarındaki veya cihazındaki filmi seçtiğinde altyazı ayarları burada çalışır.',
          rows: active ? subtitleRows(false, '') : null,
          acts: active ? null : [act('.small', 'Kitaplığı aç', () => home('kitaplik'))]
        });
      }
      if (url.includes('/pages/oku.html')) {
        return block({
          kind: 'Kitaplık',
          status: 'Okuma açık',
          on: true,
          title: cleanTitle(tab && tab.title) || 'Metin okuması',
          desc: 'Kelimelere tıklayarak anlamını ve cümledeki görevini görebilirsin.',
          acts: [act('.small', 'Kitaplığa git', () => home('kitaplik'))]
        });
      }
      return block({
        kind: 'Bu sayfa',
        status: 'Hazır',
        on: false,
        title: 'Almanca bir video ya da sayfa aç',
        desc: 'İndirdiğin filmi açabilir ya da seçkiden bir kanal seçebilirsin.',
        acts: [
          act('.main.small', 'Kendi filmini aç', openKino),
          ...(navigator.onLine !== false ? [act('.small', 'Keşfet', () => home('kesfet'))] : [act('.small', 'Kitaplık', () => home('kitaplik'))])
        ]
      });
    }

    // 3. YouTube & video sites
    const isVideoSite = /^https?:\/\/(www|m)\.youtube\.com\//.test(url) || (here && 'status' in here);
    if (isVideoSite) {
      const kind = /youtube\.com$/.test(host) ? 'YouTube' : (host || 'Video');
      const vTitle = (here && here.title) || cleanTitle(tab && tab.title) || 'Video sayfası';
      if (!here) {
        return block({
          kind,
          status: 'Yenileme gerekli',
          on: false,
          title: vTitle,
          desc: 'Replik bu sekme açıldıktan sonra güncellendi. Çalışması için sayfayı yenile.',
          acts: [act('.main.small', 'Sayfayı yenile', () => browser.tabs.reload(tab.id).then(() => window.close(), fail))]
        });
      }
      const st = here.status;
      if (st === 'ok') {
        const meta = [
          here.cov != null ? covLabel(here.cov) : '',
          here.fresh ? `${here.fresh} yeni kelime` : '',
          here.from ? 'Cihazda çevrildi' : here.asr ? 'Otomatik altyazı' : ''
        ].filter(Boolean).join(' · ');
        return block({
          kind,
          status: 'Altyazı açık',
          on: true,
          title: vTitle,
          desc: meta,
          rows: subtitleRows(true, host)
        });
      }
      if (st === 'none') {
        const isWeb = here.site === 'web';
        return block({
          kind,
          status: 'Altyazı yok',
          on: false,
          title: vTitle,
          desc: here.needLang
            ? `Sistem Ayarları › Çeviri Dilleri bölümünden “${here.needLang}” dilini indirirsen cihazda Almancaya çevrilir.`
            : isWeb
              ? 'Video altındaki Replik panelinden altyazı arayabilir veya .srt/.vtt dosyası seçebilirsin.'
              : 'Bu videoda Almanca altyazı bulunamadı.',
          acts: isWeb ? null : [act('.small', 'Keşfet', () => home('kesfet')), act('.small', 'Kendi filmini aç', openKino)]
        });
      }
      if (st === 'ask' || st === 'no' || st === 'off') {
        return block({
          kind,
          status: st === 'ask' ? 'Altyazı hazır' : 'Altyazı kapalı',
          on: false,
          title: vTitle,
          desc: st === 'off' ? 'Genel video ayarı kapalı; yalnız bu video için de açabilirsin.' : (here.from ? 'Cihazda Almancaya çevrilerek açılabilir.' : ''),
          rows: subtitleRows(true, host),
          acts: st === 'ask' ? [act('.main.small', here.from ? 'Çevirip aç' : 'Altyazıyı aç', () => again('open'))] : null
        });
      }
      if (st === 'wait') {
        return block({
          kind,
          status: 'Bekliyor',
          on: false,
          title: vTitle,
          desc: 'Oynatıcıda videoyu başlatınca altyazı kendiliğinden gelir.'
        });
      }
      if (st === 'load') {
        return block({ kind, status: 'Altyazı aranıyor…', on: false, title: vTitle });
      }
      if (st === 'err') {
        return block({
          kind,
          status: 'Altyazı alınamadı',
          on: false,
          title: vTitle,
          desc: here.err || 'Bağlantıyı kontrol edip yeniden dene.',
          acts: [act('.main.small', 'Yeniden dene', () => again('open'))]
        });
      }
      return block({
        kind,
        status: 'Altyazı yok',
        on: false,
        title: vTitle,
        desc: 'Almanca bir video açtığında altyazı kendiliğinden gelir.',
        acts: [act('.small', 'Keşfet', () => home('kesfet'))]
      });
    }

    // 4. Safari's own pages (Start Page, Favorites, about:, etc.)
    if (!url || !/^https?:/i.test(url)) {
      return block({
        kind: 'Safari sayfası',
        on: false,
        title: 'Safari’nin kendi sayfalarında çalışmaz',
        desc: 'Almanca bir video ya da sayfa açınca ayarları burada çıkar. Kendi filminle de başlayabilirsin.',
        acts: [
          act('.main.small', 'Kendi filmini aç', openKino),
          ...(navigator.onLine !== false ? [act('.small', 'Keşfet', () => home('kesfet'))] : [act('.small', 'Kitaplık', () => home('kitaplik'))])
        ]
      });
    }

    // 5. Web page ("Bu sayfada oku" on/off)
    const reading = !!(here && here.reader);
    const meta = reading
      ? [here.cov != null ? covLabel(here.cov) : 'Kelimelere tıklayarak anlamını gör', here.fresh ? `${here.fresh} yeni kelime` : ''].filter(Boolean).join(' · ')
      : 'Sayfadaki Almanca kelimeleri tıklanabilir yapmak için okumayı aç.';
    return block({
      kind: host || 'Web sayfası',
      status: reading ? 'Okuma açık' : 'Hazır',
      on: reading,
      title: cleanTitle(tab && tab.title) || host || 'Bu sayfa',
      desc: meta,
      rows: h('div.p-rows', null,
        h('div.p-row', null,
          h('label', { htmlFor: 'p-read-sw' }, 'Bu sayfada oku'),
          h('input.sw', { id: 'p-read-sw', type: 'checkbox', role: 'switch', checked: reading, on: { change: e => toggleReader(e.target.checked) } }))),
      acts: reading ? null : [act('.small', 'Videoda altyazıyı aç', attachVideo), act('.small', 'Kendi filmini aç', openKino)]
    });
  }

  function recentBlock() {
    if (!ready) return h('section.p-recent', { 'aria-hidden': 'true' }, Z.part.load(3));
    const missNote = wg && wg.ready && !wg.on && wg.ended
      ? h('div.p-rec-note', null,
          h('span', null, wg.waiting > 0 ? `Wortgarten oturumu kapanmış · ${wg.waiting} sırada` : 'Wortgarten oturumu kapanmış'),
          act('.small', 'Giriş yap', () => home('ayarlar')))
      : (wg && wg.missing > 0
        ? h('div.p-rec-note', null,
            h('span', null, `${wg.missing} kelimenin Türkçesi eksik`),
            act('.small', 'Tamamla', () => home('kelimeler')))
        : (wg && wg.ready && !wg.on && wg.waiting > 0
          ? h('div.p-rec-note', null,
              h('span', null, `Wortgarten bağlı değil · ${wg.waiting} sırada`),
              act('.small', 'Bağla', () => home('ayarlar')))
          : null));

    return h('section.p-recent', { 'aria-label': 'Son eklenen kelimeler' },
      h('div.p-rec-hd', null,
        h('h2', null, 'Son kelimeler'),
        recent.length ? h('button.p-rec-all', { type: 'button', on: { click: () => home('kelimeler') } }, 'Tümü') : null),
      recent.length
        ? h('div.p-rec-list', null, recent.map(r => {
            const speakWord = (r.rx === 2 ? 'sich ' : '') + Z.withArticle(r.w, r.cls);
            return h('div.p-rec-row', null,
              h('button.p-rec-btn', { type: 'button', on: { click: () => openSaved(r) } },
                h('span.p-rec-w', { lang: 'de' }, Z.title(r.w, r.cls, r.rx === 2)),
                h('span.p-rec-g', { lang: r.tr || r.made ? 'tr' : 'en' }, r.tr || r.made || r.en || '—')),
              h('button.act.bare.small.icon', {
                type: 'button', title: 'Dinle', 'aria-label': `${r.w} kelimesini dinle`,
                on: { click: e => (Z.speakFrom ? Z.speakFrom(e.currentTarget, speakWord, S) : Z.speak(speakWord, S)) }
              }, Z.icon('speak', 15)));
          }))
        : h('p.p-rec-empty', null, 'Videolarda veya sayfalarda kaydettiğin kelimeler burada görünür.'),
      missNote);
  }

  function draw() {
    if (field.value.trim().length >= 2 && !err) return;
    $('main').replaceChildren(...[
      err ? h('p.p-alert', { role: 'alert' }, err) : null,
      pageBlock(),
      recentBlock()
    ].filter(Boolean));
  }

  const PLACES = [
    ['bugun', 'Bugün', 'home'],
    ['sahneler', 'Sahneler', 'film'],
    ['kelimeler', 'Kelimeler', 'bookmark'],
    ['kitaplik', 'Kitaplık', 'book'],
    ['ayarlar', 'Ayarlar', 'gear']
  ];
  function drawFoot() {
    const miss = wg && wg.missing > 0;
    $('foot').replaceChildren(...PLACES.map(([k, t, ic]) =>
      h('button', { type: 'button', on: { click: () => home(k) } },
        Z.icon(ic, 18),
        h('span', null, t),
        k === 'kelimeler' && miss ? h('i.p-miss', { 'aria-hidden': 'true' }) : null)));
  }

  async function refreshWords() {
    const [d, words] = await Promise.all([Z.send('today').catch(() => null), Z.send('words').catch(() => null)]);
    if (words) recent = words.sort((a, b) => b.at - a.at).slice(0, 3);
    if (d) { wg = d.wg; drawFoot(); }
    draw();
  }

  darkMq.addEventListener('change', syncThemeBtn);
  addEventListener('online', draw);
  addEventListener('offline', draw);
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && card.isOpen) {
      e.preventDefault();
      card.close();
    }
  });

  drawFoot();
  draw();
  if (Z.hover) field.focus();

  Promise.all([
    Z.send('boot').catch(() => null),
    browser.tabs.query({ active: true, currentWindow: true }).catch(() => []),
    Z.send('today').catch(() => null),
    Z.send('words').catch(() => null)
  ]).then(async ([b, tabs, d, words]) => {
    if (b && b.settings) {
      S = { ...Z.DEFAULTS, ...b.settings };
      paintTheme(S.theme);
      syncThemeBtn();
    }
    if (words) recent = words.sort((a, b) => b.at - a.at).slice(0, 3);
    if (d) wg = d.wg;
    tab = (tabs && tabs[0]) || {};
    await probeTab();
    ready = true;
    drawFoot();
    draw();
  }).catch(e => { ready = true; fail(e); });
})(globalThis.Zeile ||= {});
