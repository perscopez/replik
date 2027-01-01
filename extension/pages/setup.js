/* Replik: Ayarlar. Account, player, look, language models, offline state, sites, backup, sources; with a live preview of the subtitle. */
(function (Z) {
  'use strict';
  const h = Z.h, $ = id => document.getElementById(id);
  const isApple = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');

  /* ---------- subtitle preview: one still line, drawn with the player's own styles so the two cannot drift apart ---------- */
  // [shown, dictionary word, class, rank, meaning]: the dictionary's own classes and ranks, so marks and "Bildiğim kelimeler" act as on a video
  const LINE = [['Die', 'die', 't', 7], ['Nachbarin', 'Nachbarin', 'nf', 5025, 'komşu'], ['holt', 'holen', 'v', 214, 'getirmek'], ['das', 'das', 't', 4],
    ['Brot', 'Brot', 'nn', 1684, 'ekmek'], ['für', 'für', 'r', 38], ['den', 'den', 't', 26], ['Abend', 'Abend', 'nm', 240, 'akşam']];
  const PREVIEW_TR = {
    tr: 'Komşu akşam için ekmeği getiriyor.',
    en: 'The neighbor brings the bread for the evening.',
    fr: 'La voisine apporte le pain pour le soir.'
  };
  function subtitlePreview(app) {
    const de = h('div.de', { lang: 'de' }), tr = h('div.tr', { lang: 'tr' }), box = h('div.box', null, de, tr), stage = h('div.stage', null, box);
    const host = h('div', { inert: true }), root = host.attachShadow({ mode: 'open' });
    Z.useStyle(root, 'player');
    root.append(stage);
    const el = h('div.set-screen', { role: 'img', 'aria-label': 'Altyazı önizlemesi' }, host);
    /** the plate is as wide as its widest line, as in the player */
    function hug() {
      box.style.width = '';
      if (!box.isConnected) return;
      const r = document.createRange(), all = [];
      for (const n of [de, tr]) if (!n.hidden && n.firstChild) { r.selectNodeContents(n); all.push(...r.getClientRects()); }
      const q = all.filter(x => x.width > 0); if (!q.length) return;
      const c = getComputedStyle(box), w = Math.max(...q.map(x => x.right)) - Math.min(...q.map(x => x.left));
      box.style.width = Math.ceil(w + parseFloat(c.paddingLeft) + parseFloat(c.paddingRight)) + 2 + 'px';
    }
    function update() {
      const s = app.S, state = { settings: s, saved: { [Z.key('Abend', 'nm')]: 'wait' }, known: {}, garden: {} };
      stage.classList.toggle('top', s.place === 'top');
      host.style.setProperty('--replik-size', s.size || 1);
      de.classList.toggle('melt', s.de !== 'full'); de.classList.toggle('all', s.de === 'hide');
      const words = LINE.map(([t, word, cls, rank]) => h('span', { className: Z.wordClass({ c: [[0]] }, [[word, cls, rank]], state) }, t));
      de.replaceChildren(...words.flatMap((w, i) => i ? [' ', w] : [w]), '.');
      const toLang = Z.trLang(s);
      tr.lang = toLang;
      tr.className = 'tr' + (s.tr === 'blur' ? ' blur' : s.tr === 'new' ? ' gl' : '');
      tr.hidden = s.tr === 'hide';
      if (s.tr !== 'new') tr.textContent = PREVIEW_TR[toLang] || PREVIEW_TR.tr;
      else tr.replaceChildren(...LINE.filter(([, word, cls, rank, m]) => m && Z.status(state, word, cls, rank) === 'new').slice(0, 4)
        .flatMap(([, word, , , m], i) => [i ? h('i', null, '·') : null, h('b', { lang: 'de' }, word), ' ' + m]).filter(Boolean));
      hug();
    }
    const watch = globalThis.ResizeObserver ? new ResizeObserver(hug) : null;
    watch?.observe(el);
    update();
    return { el, update, stop: () => watch?.disconnect() };
  }

  const SHORTCUTS = [
    ['⌥⇧X', 'Replik penceresini aç'], ['⌥⇧Z', 'Açık sayfayı oku'],
    ['A / S / D', 'Önceki satır, tekrar, sonraki satır'], ['Shift S', 'Satırı yavaş tekrarla'],
    ['L', 'Satırı döngüye al'], ['B', 'Cümleyi repliklerine kaydet'],
    ['Q', 'Her satırın sonunda dur'], ['W', 'Almanca satır: tam, dinleme, gizli'],
    ['E', 'Çeviri satırı: tam, yeniler, bulanık, gizli'], ['[ / ]', 'Altyazıyı 0,5 sn kaydır (Shift ile 2 sn)'],
    ['?', 'Oynatıcıda kısayolları göster'], [isApple ? '⌘K' : 'Ctrl K', 'Replik içinde hızlı arama'],
    ['Esc', 'Açık kartı ya da pencereyi kapat']
  ];

  /* ---------- search: a row is found by what it shows and by the words someone might type instead ---------- */
  const FIND = {
    wortgarten: 'hesap giriş bağlan senkron eşitle kelime listesi internet',
    theme: 'tema karanlık koyu açık gece renk mod', on: 'kapat eklenti etkin netflix', foreign: 'dil yabancı', de: 'altyazı dinleme gizle', tr: 'altyazı çeviri gizle bulanık', trLang: 'çeviri dil türkçe ingilizce fransızca english french',
    size: 'yazı boyu büyüklük büyüt küçült font altyazı', place: 'konum yukarı aşağı', gender: 'renk der die das cinsiyet', sign: 'renk körlüğü der die das cinsiyet', markNew: 'vurgu altını çiz renk',
    known: 'seviye yeni sayısı', hoverPause: 'durdur fare imleç', autoPause: 'durdur otomatik tekrar', slowRate: 'hız yavaşlat', panel: 'yan transkript senkron', follow: 'transkript kaydır',
    scenes: 'resim görüntü ekran fotoğraf depolama', about: 'çeviri', aboutTr: 'çeviri', keys: 'kısayol tuş', shortcuts: 'kısayol tuş klavye', goal: 'süre gün dakika', voice: 'ses seslendirme telaffuz konuşma', rate: 'ses hız yavaş seslendirme',
    internet: 'internet çevrimdışı bağlantı offline', 'cast-dict': 'sözlük internet', 'cast-ear': 'ses tanıma konuşma internet indir', 'cast-ear2': 'ses tanıma konuşma internet indir',
    'cast-tr': 'çeviri internet indir türkçe', 'cast-de_en': 'çeviri internet indir ingilizce english', 'cast-de_fr': 'çeviri internet indir fransızca french', 'cast-en': 'çeviri internet indir', 'cast-mend': 'yapay zeka noktalama büyük harf', 'cast-voice': 'ses seslendirme',
    sites: 'site engelle kapat her zaman', backup: 'yedek dışa aktar indir dosya export anki csv', restore: 'yedek geri yükle içe aktar dosya import',
    texts: 'transkript depolama', 'texts-wipe': 'sil temizle kaldır transkript depolama', 'stills-wipe': 'sil temizle kaldır resim görüntü ekran fotoğraf depolama',
    sources: 'lisans kaynak wiktionary sözlük'
  };
  const SEP = /[\s.,;:!?'’"“”()\/+·…-]+/;
  const words = s => Z.fold(s).split(SEP).filter(Boolean);
  /** the words of a node, kept apart; its paragraphs only with `all` (they explain, and name what a row does not do) */
  const text = (n, all) => n.nodeType === 3 ? n.data : [...n.childNodes].filter(c => all || c.tagName !== 'P').map(c => text(c, all)).join(' ');
  /** every word typed begins a word of the text */
  const hit = (query, body) => { const have = words(body); return words(query).every(w => have.some(x => x.startsWith(w))); };
  Z.setFind = { words: FIND, text, hit };

  const UNITS = '[data-find], .r[data-key], li[data-name], .set-wipe';

  /* ---------- the page ---------- */
  Z.viewSetup = async function (app) {
    const [meta, wg, firstCast] = await Promise.all([Z.send('meta'), Z.send('wortgarten'), Z.cast().catch(() => null)]);
    const pv = subtitlePreview(app);
    // app.save puts the value into app.S at once: the preview follows before the answer is back
    const save = p => { const done = app.save(p); pv.update(); syncOffline(); return done.catch(app.fail); };
    const section = (id, title, ...kids) => h('section.set-sec', { id, 'aria-labelledby': id + '-title' }, h('h2.cap', { id: id + '-title', tabIndex: -1 }, title), kids);
    const card = (...kids) => h('div.set-card', null, ...kids);
    const forms = [], form = keys => { const f = Z.settingsForm(app.S, save, keys); forms.push(f); return f; };
    const group = (title, ...kids) => h('div', null, h('h3.set-group', null, title), kids);

    // the section list: a column beside the settings, on a phone one line under the header
    const index = [['hesap', 'Wortgarten'], ['oynatici', 'Video ve altyazı'], ['tercihler', 'Görünüm ve okuma'], ['cevrimdisi', 'Çeviri ve çevrimdışı'], ['siteler', 'Site tercihleri'], ['veri', 'Verilerin'], ['kaynaklar', 'Sözlük kaynakları']];
    const navBtns = new Map();
    let current = '', pinned = '', sections = [];
    const mark = id => {
      if (id === current) return;
      current = id;
      for (const [k, b] of navBtns) if (k === id) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      nav.see?.();
    };
    const jump = id => { const s = $(id); if (!s) return; pinned = id; mark(id); $(id + '-title').focus({ preventScroll: true }); s.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
    const nav = Z.part.rail(h('nav.set-nav', { 'aria-label': 'Ayar bölümleri' }, index.map(([id, name]) => {
      const b = h('button.act.bare', { type: 'button', on: { click: () => jump(id) } }, name);
      navBtns.set(id, b); return b;
    })));
    // the current section is the last one whose top passed under the header; a chosen one stays until the reader scrolls on
    const follow = () => {
      if (pinned) return mark(pinned);
      const line = innerHeight * .3, end = innerHeight + scrollY >= document.documentElement.scrollHeight - 2 && scrollY > 0;
      const shown = sections.filter(s => !s.hasAttribute('data-out'));
      let id = shown[0]?.id;
      for (const s of shown) if (end || s.getBoundingClientRect().top <= line) id = s.id;
      mark(id);
    };
    const release = e => { if (e.type !== 'pointerdown' && e.type !== 'keydown' || !nav.contains(e.target)) pinned = ''; };
    const MOVES = ['wheel', 'touchstart', 'pointerdown', 'keydown'];

    const side = h('div.set-side', null, nav);

    /* the search hides what does not fit, rows before sections; nothing is rebuilt */
    const none = h('p.set-none', { role: 'status' });
    const finder = Z.part.search({ placeholder: 'Ayar ara', label: 'Ayarlarda ara', on: () => sift() });
    finder.classList.add('set-find');
    /** the small heading over a row's group */
    const groupOf = (el, top) => { for (let n = el.parentElement; n && n !== top; n = n.parentElement) { const g = n.querySelector(':scope > h3.set-group'); if (g) return g.textContent; } return ''; };
    function sift() {
      const q = finder.input.value.trim(), on = words(q).length > 0;
      const out = (el, yes) => el.toggleAttribute('data-out', on && yes);
      // the first and last row left over lose the hairline towards nothing
      const edge = (list, attr, at) => { const left = [...list].filter(x => !x.hasAttribute('data-out') && !x.hidden); for (const x of list) x.toggleAttribute(attr, on && x === left.at(at)); };
      for (const s of sections) {
        const title = s.firstChild.textContent, card = s.lastChild;
        const units = [...s.querySelectorAll(UNITS)].filter(u => !u.parentElement.closest(UNITS));
        for (const u of units) {
          const d = u.dataset, key = d.find || (u.tagName === 'LI' ? 'cast-' + d.name : d.key || d.name);
          out(u, !hit(q, [title, groupOf(u, s), text(u, u.tagName === 'LI'), FIND[key]].join(' ')));
        }
        let seen = false;
        for (const part of card.children) {
          const inside = units.filter(u => part.contains(u));
          if (inside.length) seen = inside.some(u => !u.hasAttribute('data-out'));   // a part without rows (the download button) goes with the one before
          out(part, !seen);
        }
        edge(card.children, 'data-first', 0);
        for (const set of s.querySelectorAll('.set')) edge(set.children, 'data-end', -1);
        edge(s.querySelectorAll('.set-cast > li'), 'data-first', 0);
        edge(s.querySelectorAll('.set-wipe'), 'data-first', 0);
        const empty = [...card.children].every(c => c.hasAttribute('data-out'));
        out(s, empty); out(navBtns.get(s.id), empty);
      }
      edge(sections, 'data-first', 0);
      const nothing = sections.every(s => s.hasAttribute('data-out'));
      out(side, nothing);
      none.textContent = on && nothing ? `“${q}” için bir ayar bulunamadı.` : '';
      pinned = ''; follow(); nav.see?.(true);
    }

    // Site rules list
    const siteList = h('div.site-list', { data: { find: 'sites' } });
    let sitesSeen = '';
    function drawSites() {
      const entries = Object.entries(app.S.sites || {}), now = JSON.stringify(entries);
      if (now === sitesSeen) return;   // an unchanged list keeps its buttons, and the focus on them
      sitesSeen = now;
      if (!entries.length) return siteList.replaceChildren(h('p.dim', null, 'Siteye özel seçim yok. Replik penceresinden yapılır.'));
      siteList.replaceChildren(...entries.map(([host, val]) => h('div.site-row', null,
        h('b', null, host),
        h('span.dim', null, val === 'always' ? 'Her zaman aç' : 'Bu sitede kapalı'),
        h('button.act.bare', { type: 'button', 'aria-label': host + ' seçimini kaldır', on: { click: async () => {
          try {
            app.S = await app.send('site', { host, v: null }); drawSites(); app.toast(`${host} sıfırlandı.`);
            (siteList.querySelector('button') || $('siteler-title')).focus({ preventScroll: true });
          } catch (e) { app.fail(e); }
        } } }, 'Kaldır'))));
    }
    drawSites();

    const btn = (t, f, cls = '') => h('button.act' + cls, { type: 'button', on: { click: f } }, t);
    const get = k => () => app.download(k).catch(app.fail);
    const num = n => n.toLocaleString('tr');

    // A backup is merged, so restoring can only add; the line below the button says what it added.
    const restored = h('p.dim', { role: 'status' });
    const tally = () => Promise.all(['words', 'quotes', 'shelf'].map(op => app.send(op).then(x => x.length)));
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, on: { change: async e => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      restored.textContent = 'Yedek okunuyor…';
      try {
        const before = await tally();
        await app.send('import', { text: await f.text() });
        const got = (await tally()).map((n, i) => [n - before[i], ['kelime', 'replik', 'metin'][i]]).filter(x => x[0] > 0);
        restored.textContent = got.length ? `Eklendi: ${got.map(([n, what]) => num(n) + ' ' + what).join(', ')}.` : 'Yedekte yeni bir şey yok.';
        app.count();
      } catch (e) { restored.textContent = ''; app.fail(e); }
    } } });

    // Deleting asks once, in its own row, with the numbers of this moment. Focus never lands on "Sil".
    function wipe({ key, name, what, label, look, run }) {
      const ask = h('div.set-ask', { role: 'group', 'aria-label': label }), start = btn('Sil', show, '.bare.danger');
      ask.hidden = true; start.setAttribute('aria-label', label);
      const close = () => { ask.hidden = true; ask.replaceChildren(); start.hidden = false; start.focus(); };
      async function show() {
        start.disabled = true;
        let q;
        try { q = await look(); } catch (e) { return app.fail(e); } finally { start.disabled = false; }
        const back = btn(q.n ? 'Vazgeç' : 'Tamam', close);
        const yes = q.n ? btn('Sil', async () => {
          yes.disabled = true;
          try { app.toast(await run()); } catch (e) { app.fail(e); }
          close();
        }, '.danger') : null;
        ask.replaceChildren(h('p', null, q.say), h('div.row1', null, yes, back, q.n ? btn('Yedek al', get('json'), '.bare') : null));
        ask.hidden = false; start.hidden = true; back.focus();
      }
      ask.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } });
      return h('div.set-wipe', { data: { name: key } }, h('div.set-line', null, h('span', null, name, h('small', null, what)), start), ask);
    }
    const wipes = [
      wipe({
        key: 'texts-wipe', name: 'Video metinleri', what: 'İzlediğin videoların metinleri', label: 'Video metinlerini sil',
        async look() {
          const [shelf, day] = await Promise.all([app.send('shelf'), app.send('today')]), n = shelf.filter(x => x.kind === 'video').length;
          return { n, say: n ? `${num(n)} videonun metni silinir. Eklediğin ${num(shelf.length - n)} metin ve film, ${num(day.words)} kelime ve ${num(day.quotes)} replik kalır. Silinen metinler yedekten geri gelmez.` : 'Silinecek video metni yok.' };
        },
        async run() { return `${num(await app.send('dropTexts'))} video metni silindi.`; }
      }),
      wipe({
        key: 'stills-wipe', name: 'Sahne kareleri', what: 'Kelimelerin, repliklerin ve videoların resimleri', label: 'Sahne karelerini sil',
        async look() {
          const [words, quotes, shelf, day] = await Promise.all(['words', 'quotes', 'shelf', 'today'].map(op => app.send(op)));
          const keys = [...words.map(w => 'sc:' + w.k), ...quotes.map(q => 'qs:' + q.id), ...new Set([...day.vids, ...shelf].map(x => 'pv:' + x.id))];
          const n = Object.values(await Z.pictures(keys)).filter(Boolean).length;
          return { n, say: n ? `${num(n)} resim silinir. ${num(words.length)} kelime ve ${num(quotes.length)} replik kalır, yalnız resimleri gider. Resimler yedeğe girmez, geri gelmez.` : 'Silinecek sahne karesi yok.' };
        },
        async run() { await app.send('dropPics'); return 'Sahne kareleri silindi.'; }
      })
    ];

    const switches = [['about', 'YouTube açıklamasında çeviri düğmesi'], ['aboutTr', 'Açıklamayı kendiliğinden çevir'], ['texts', 'Video metinlerini kitaplıkta tut']];
    const controls = switches.map(([k]) => h('input.sw', { type: 'checkbox', role: 'switch', on: { change: e => save({ [k]: e.target.checked }) } }));
    const rows = switches.map(([k, name], i) => h('label.r', { data: { key: k } }, h('span', null, name), controls[i]));
    const syncOffline = () => switches.forEach(([k], i) => { controls[i].checked = !!app.S[k]; if (k === 'aboutTr') controls[i].disabled = !app.S.about; });
    syncOffline();

    /* ---------- what works without internet: one list, its rows made once and updated in place ---------- */
    const MARKS = { ready: ['ok', 'Hazır'], near: ['ok', 'Hazır'], fetch: ['warn', 'Eksik'], loading: ['warn', 'Hazırlanıyor'], off: ['', 'Kullanılamıyor'] };
    const castList = h('ul.set-cast'), seats = new Map();
    const mendForm = form(['mend']);
    let castSeq = 0, castTimer = 0, live = true, preparing = false, fetchable = false;
    const prepNote = h('p.dim', { role: 'status' });
    const prep = btn('Eksikleri indir', async () => {
      if (!live || preparing || !fetchable || navigator.onLine === false) return;
      preparing = true; prep.disabled = true;
      const out = [], names = { de: 'Almanca', en: 'İngilizce' }, states = { installed: 'hazır', supported: 'henüz hazır değil', downloading: 'iniyor', here: 'cihazda', unsupported: 'desteklenmiyor' };
      try {
        for (const lang of ['de', 'en']) {
          prepNote.textContent = `${names[lang]} ses modeli hazırlanıyor…`;
          const r = await Z.send('prepare', { lang }, 23000).catch(() => null);
          if (!live) return;
          out.push(names[lang] + ': ' + (states[r?.state] || 'hazırlanamadı'));
        }
        prepNote.textContent = out.join(' · ') + '.';
      } finally { preparing = false; if (live) checkCast(); }
    });
    const fetchRow = h('div.set-fetch', null, prep, prepNote);
    function drawCast(cast) {
      if (!cast) { if (!seats.size) castList.replaceChildren(h('li', null, 'Cihazın durumu okunamadı.')); return; }
      if (!seats.size) castList.replaceChildren();
      for (const x of cast) {
        let seat = seats.get(x.id);
        if (!seat) {
          const dot = h('span.sdot', { 'aria-hidden': 'true' }), state = h('span.set-state'), note = h('p.set-note');
          const li = h('li', { data: { name: x.id } }, h('h3', null, dot, x.name, state), h('p', null, x.does), note,
            x.id === 'mend' ? [mendForm, h('p.set-also', null, 'Tarama ve umlaut hataları her durumda cihazda temizlenir; altyazı panelinden özgün metne dönebilirsin.')] : null);
          seats.set(x.id, seat = { dot, state, note });
          castList.append(li);
        }
        const [cls, word] = MARKS[x.state] || MARKS.off;
        seat.dot.className = 'sdot ' + cls; seat.state.textContent = word;
        if (!seat.busy) {
          seat.note.textContent = x.note; seat.note.hidden = !x.note;
        }
        if (x.download && !seat.download) {
          // The first Chrome language-pack download requires a click in a visible document.
          const [sourceLanguage, targetLanguage] = x.download;
          seat.download = btn('Dil paketini indir', async () => {
            seat.busy = seat.download.disabled = true;
            seat.note.textContent = 'Çeviri paketi indiriliyor…';
            try {
              const session = await globalThis.Translator.create({ sourceLanguage, targetLanguage });
              session.destroy();
              seat.busy = false;
              if (live) await checkCast();
            } catch {
              seat.note.textContent = 'Paket indirilemedi. Bağlantını kontrol edip yeniden dene.';
            } finally {
              seat.busy = false;
              seat.download.disabled = false;
            }
          });
          seat.note.after(seat.download);
        }
        if (seat.download) seat.download.hidden = !x.download;
      }
      fetchable = cast.some(x => x.state === 'fetch' && (x.id === 'ear' || x.id === 'ear2'));
      prep.hidden = !fetchable;
      prep.disabled = preparing || navigator.onLine === false;
      if (fetchable && navigator.onLine === false) prepNote.textContent = 'İnternet yok. Bağlanınca indirebilirsin.';
      else if (!preparing && prepNote.textContent.startsWith('İnternet yok')) prepNote.textContent = '';
      fetchRow.hidden = !fetchable && !prepNote.textContent;
      if (finder.input.value) sift();
    }
    async function checkCast() {
      const seq = ++castSeq;
      clearTimeout(castTimer);
      const cast = await Z.cast().catch(() => null);
      if (!live || seq !== castSeq) return;
      drawCast(cast);
      if (cast && cast.some(x => x.state === 'loading') && document.visibilityState === 'visible') castTimer = setTimeout(checkCast, 3500);
    }
    drawCast(firstCast);

    const behaviour = form(['on', 'foreign', 'hoverPause', 'autoPause', 'slowRate', 'panel', 'follow', 'scenes']);
    behaviour.append(rows[0], rows[1]);

    const garden = Z.gardenBox(app, wg, { full: true });
    garden.dataset.find = 'wortgarten';

    sections = [
      section('hesap', 'Wortgarten', card(garden)),
      section('oynatici', 'Video ve altyazı', card(
        // the preview stays in sight as long as the rows that change its look are on screen
        h('div.set-look', null, h('div.set-hold', null, pv.el), group('Görünüm', form(['de', 'tr', 'trLang', 'size', 'place', 'gender', 'sign', 'markNew', 'known']))),
        group('Davranış', behaviour),
        Z.hover ? group('Klavye', form(['keys']), h('dl.set-keys', { data: { find: 'shortcuts' } }, SHORTCUTS.map(([k, t]) => h('div', null, h('dt', null, h('kbd', null, k)), h('dd', null, t))))) : null)),
      section('tercihler', 'Görünüm ve okuma', card(form(['theme', 'goal', 'voice', 'rate']))),
      section('cevrimdisi', 'Çeviri ve çevrimdışı', card(
        h('p.set-lead', { data: { find: 'internet' } }, 'Video siteleri, Wortgarten ve senin başlattığın altyazı araması internet ister; gerisi bu cihazda çalışır.'),
        castList, fetchRow)),
      section('siteler', 'Site tercihleri', card(siteList)),
      section('veri', 'Verilerin', card(
        h('div', { data: { find: 'backup' } }, h('h3.set-group', null, 'Yedek'),
          h('p.set-lead', null, 'Kelimelerin, repliklerin ve dinleme geçmişin bu cihazda saklanır.'),
          h('div.row1.after', null, btn('Yedekle', get('json'), '.main')),
          h('p.set-lead.after', null, 'Yalnız kelime listesi olarak:'),
          h('div.row1.set-other', null, btn('Anki', get('anki'), '.bare'), btn('CSV', get('csv'), '.bare'), btn('Wortgarten', get('wortgarten'), '.bare'))),
        h('div', { data: { find: 'restore' } }, h('h3.set-group', null, 'Geri yükle'),
          h('p.set-lead', null, 'Yedekte olup burada olmayanlar eklenir. Buradaki hiçbir şey silinmez ve değişmez.'),
          h('div.row1.after', null, btn('Yedek dosyası seç', () => file.click()), file), restored),
        h('div.set', null, rows[2]),
        h('div', null, h('h3.set-group', null, 'Sil'), wipes))),
      section('kaynaklar', 'Sözlük kaynakları', card(h('div', { data: { find: 'sources' } },
        h('p.dim', null, `${meta.entries.toLocaleString('tr')} sözlük maddesi, ${meta.turkish.toLocaleString('tr')} tanesinin Türkçesi var. Türkçesi olmayanlarda İngilizce anlam gösterilir.`),
        h('ul.src1.after', null, meta.sources.map(s => { const cc = /^CC BY-SA (\d\.\d)$/.exec(s.licence); return h('li', null, s.url ? h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.name) : s.name, h('span.dim', null, ' · ', cc ? h('a', { href: `https://creativecommons.org/licenses/by-sa/${cc[1]}/deed.tr`, target: '_blank', rel: 'noopener noreferrer' }, s.licence) : s.licence)); })),
        h('p.dim.after', null, 'Kaynaklar seçilip birleştirildi, kısaltıldı ve yer yer düzeltildi. Sözlük bu hâliyle CC BY-SA 4.0 ile paylaşılabilir; Wortgarten’dan gelen kendi listelerin bunun dışında.'))))
    ];

    return {
      keys(e) { if (e.key === '/') { e.preventDefault(); finder.input.focus(); } },
      nodes: [
        Z.part.head({ title: 'Ayarlar', kids: finder }),
        h('div.set-layout', null, side, h('div.set-col', null, none, sections, h('p.neu-more', null, h('a.act', { href: '#yenilikler' }, Z.icon('info', 16), 'Yenilikler ve nasıl kullanılır'))))
      ],
      ready() {
        checkCast();
        addEventListener('scroll', follow, { passive: true });
        for (const t of MOVES) addEventListener(t, release, { passive: true });
        follow();
        if (app.jumpSet) { jump(app.jumpSet); app.jumpSet = ''; }   // asked for from the page of what is new
      },
      onSettings() {
        pv.update(); syncOffline(); drawSites();
        for (const f of forms) f.show(app.S);
      },
      onVisible: checkCast, onConnection: checkCast,
      leave() {
        live = false; clearTimeout(castTimer); pv.stop();
        removeEventListener('scroll', follow);
        for (const t of MOVES) removeEventListener(t, release);
      }
    };
  };
})(globalThis.Zeile ||= {});
