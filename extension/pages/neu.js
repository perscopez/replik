/* Replik: what is new since the last version, and how the five gestures work. Every example is made of the app's own parts (subtitle plate, word card,
   cover) with real dictionary answers, and works without a network. */
(Z => {
  const { h } = Z;

  /* ---------- the sample text: our own words, so the first word can be saved without a network ---------- */
  const SAMPLE = {
    title: 'Ein Morgen am Bahnhof',
    text: [
      'Der Wecker klingelt um sechs Uhr. Mila steht sofort auf und macht das Fenster auf. Draußen ist es noch dunkel, aber die Bäckerei an der Ecke hat schon Licht.',
      'Sie kauft zwei Brötchen und läuft zum Bahnhof. „Guten Morgen“, sagt der Verkäufer. „Fährst du heute wieder nach Hamburg?“ – „Ja, ich besuche meine Schwester. Wir haben uns lange nicht gesehen.“',
      'Am Gleis drei warten schon viele Leute. Der Zug kommt leider zwanzig Minuten später an. Mila setzt sich auf eine Bank, holt ihr Buch heraus und fängt an zu lesen.',
      'Als der Zug endlich einfährt, vergisst sie fast ihre Tasche. Ein alter Mann ruft: „Entschuldigung, gehört die Ihnen?“ Mila bedankt sich, steigt ein und freut sich auf den Tag.'
    ].join('\n\n')
  };
  /** puts the sample on the shelf (again is harmless) and opens it */
  Z.openSample = async app => {
    try {
      const d = Z.shelfRecord(SAMPLE.text, SAMPLE.title);
      await Z.send('shelve', { d });
      location.href = Z.okuLink(d.id);
    } catch (x) { app.fail(x); }
  };

  /* ---------- the strip on Bugün ---------- */
  Z.newsStrip = () => {
    const strip = h('aside.neu-strip', { 'aria-label': 'Yenilikler' },
      h('p', null, 'Replik yenilendi: artık kendi filmlerini açabilir, metin okuyabilirsin.'),
      h('a.act.small', { href: '#yenilikler' }, 'Yeniliklere bak'),
      h('button.act.bare.icon.small', {
        type: 'button', 'aria-label': 'Kapat', title: 'Kapat',
        on: {
          click() {
            // the heading takes the focus, so that a keyboard user is not thrown back to the top of the document
            const title = strip.closest('main')?.querySelector('h1');
            if (title) { title.tabIndex = -1; title.focus(); }
            strip.remove();
            Z.send('news', { done: true }).catch(() => {});
          }
        }
      }, Z.icon('close', 16)));
    return strip;
  };

  /* ---------- the view ---------- */
  const LINES = {
    bond: ['Der Zug kommt um acht Uhr an.', 'Tren saat sekizde varıyor.'],
    card: ['Um fünf ist endlich Feierabend.', 'Saat beşte nihayet paydos.'],
    title: ['Wie entsteht eine Zeitung?', 'Bir gazete nasıl hazırlanır?'],
    tap: ['Wir treffen uns nach der Arbeit.', 'İşten sonra buluşuyoruz.'],
    wait: ['Ich rufe dich heute Abend an.', 'Seni bu akşam arıyorum.'],
    pick: ['Der Bäcker an der Ecke macht schon um sechs auf.', 'Köşedeki fırın daha altıda açılıyor.'],
    p1: ['Guten Morgen, Frau Weber.', 'Günaydın, Frau Weber.'],
    p2: ['Haben Sie gut geschlafen?', 'İyi uyudunuz mu?'],
    p3: ['Der Kaffee ist gleich fertig.', 'Kahve birazdan hazır.']
  };
  const KEYS = Object.keys(LINES);

  let worded = false;
  Z.viewNews = async app => {
    if (!worded) { worded = true; Z.useStyle(document, 'word'); }   // the examples outside the plates underline words as the reader does
    const hover = Z.hover, waits = [], timers = [];
    let data = null;
    const ready = Promise.all([Z.send('analyse', { lines: KEYS.map(k => LINES[k][0]) }), Z.send('boot').catch(() => ({}))])
      .then(([a, b]) => { data = { heads: a.heads, lines: a.lines, state: { settings: app.S, known: b.known || {}, saved: b.saved || {} } }; });
    /** runs when the dictionary has answered (the text stands there before that, so nothing moves) */
    const linked = paint => waits.push(paint);

    const word = (i, j) => { const t = data.lines[i][j]; return LINES[KEYS[i]][0].slice(t.a, t.b); };
    const openCard = (i, j, at, byKey) => {
      const [text, tr] = LINES[KEYS[i]], toks = data.lines[i];
      app.card.open(Z.request(toks[j], data.heads, text, j, toks, () => ({ de: text, tr }), '', word), at, byKey);
    };
    const about = (i, j) => {
      const t = data.lines[i][j], hd = data.heads[t.c[0][0]];
      return [h('b', { lang: 'de' }, Z.title(hd[0], hd[1])), ' ', Z.gloss(word(i, j), hd) || '',
        (t.l || []).map(l => h('span', null, Z.bondLine(l, t, data.heads, word)))];
    };

    /** puts a sentence into el, every known word ready to be pointed at, tapped or reached by Tab */
    function words(el, key, { root, say, hint, picked } = {}) {
      const i = KEYS.indexOf(key), [text] = LINES[key];
      el.textContent = text;
      linked(() => {
        const scope = root || el, spans = [];
        let p = 0;
        el.replaceChildren();
        data.lines[i].forEach((t, j) => {
          if (t.a > p) el.append(text.slice(p, t.a));
          p = t.b;
          if (!t.c[0] || !data.heads[t.c[0][0]]) return el.append(text.slice(t.a, t.b));
          const show = () => { Z.light(scope, t, w); say?.replaceChildren(...about(i, j).flat().filter(Boolean)); };
          const clear = () => { Z.light(scope); say?.replaceChildren(hint || ''); };
          const w = h('span', {
            className: Z.wordClass(t, data.heads, data.state) || 'w', tabIndex: 0, role: 'button',
            on: {
              pointerenter: e => { if (e.pointerType === 'mouse') show(); }, pointerleave: e => { if (e.pointerType === 'mouse') clear(); },
              focus: show, blur: clear,
              click: () => { if (picked?.()) return; show(); openCard(i, j, w, false); },
              keydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(); openCard(i, j, w, true); } }
            }
          }, text.slice(t.a, t.b));
          w._z = [i, j];
          spans.push(w); el.append(w);
        });
        if (p < text.length) el.append(text.slice(p));
      });
    }

    /** the player's subtitle plate on a dark screen; lines = 1 German, 2 with the Turkish one */
    function screen(label, ...extra) {
      const de = h('div.de', { lang: 'de' }), tr = h('div.tr', { lang: 'tr' }), box = h('div.box', null, de, tr);
      const host = h('div'), root = host.attachShadow({ mode: 'open' });
      Z.useStyle(root, 'player', '.stage { bottom: 50%; transform: translateY(50%); } .box::before { content: none; } .de .w:focus-visible { outline: 2px solid var(--mark); outline-offset: 1px; }');
      root.append(h('div.stage', null, box));
      return { el: h('div.neu-screen', { role: 'group', 'aria-label': label }, host, extra), de, tr, box, root };
    }
    const sayLine = hint => h('p.neu-say', { 'aria-live': 'polite' }, hint);
    function subtitle(key, hint, label) {
      const s = screen(label), say = sayLine(hint);
      words(s.de, key, { root: s.root, say, hint });
      s.tr.textContent = LINES[key][1];
      return { s, say, el: [s.el, say] };
    }

    /* ---------- chapters ---------- */
    const act = (label, href) => h('a.act', { href }, label);
    const press = (label, run) => h('button.act', { type: 'button', on: { click: run } }, label);
    const item = (title, text, demo, button) => h('section.neu-item', null,
      h('h2', null, title), h('p', null, text), h('div.neu-demo', null, demo), button);

    const bond = subtitle('bond', hover ? 'İmleci “kommt” üstüne getir.' : '“kommt” kelimesine dokun.', 'Bağlı kelime örneği');

    const film = h('div.neu-film', null,
      Z.part.cover({ src: '../art/cinema.jpg', time: '42:10', p: .4 }),
      h('p', null, h('code', null, 'film.mp4'), ' + ', h('code', null, 'film.de.srt')));

    const book = h('button.neu-book', { type: 'button', 'aria-label': 'Örnek metni aç: ' + SAMPLE.title, on: { click: () => Z.openSample(app) } },
      h('span.sh-typo', { data: { tint: String(Z.shelfTint(SAMPLE.title)) } },
        h('span.sh-typo-title', { lang: 'de' }, SAMPLE.title), h('span.sh-typo-src', null, 'Örnek metin')),
      h('span.neu-excerpt', { lang: 'de', 'aria-hidden': 'true' }, SAMPLE.text.slice(0, 400)));

    const titles = (() => {
      const de = h('p.neu-video-title', { lang: 'de' }, LINES.title[0]);
      const open = h('div.neu-both', { hidden: true }), deWords = h('p', { lang: 'de' });
      words(deWords, 'title');
      open.append(deWords, h('p', { lang: 'tr' }, LINES.title[1]));
      const pill = h('button.act.small', {
        type: 'button', 'aria-expanded': 'false', 'aria-label': 'Başlığın Almancasını ve Türkçesini göster',
        on: { click() { open.hidden = !open.hidden; de.hidden = !open.hidden; pill.setAttribute('aria-expanded', String(!open.hidden)); } }
      }, 'Türkçe', Z.icon('down', 14));
      return h('div.neu-video', null, Z.part.cover({ src: '../art/press.jpg', icon: 'play', time: '8:24' }), de, open, pill);
    })();

    // the real word card, inline: a root of its own that the card does not float in
    const cardHost = h('div.neu-card'), cardRoot = cardHost.attachShadow({ mode: 'open' });
    Z.useStyle(cardRoot, 'card', ':host { display: block; min-height: 300px; } .card { position: static; width: auto; max-width: none; max-height: 420px; animation: none; }');
    const reopen = h('button.act', { type: 'button', hidden: true, on: { click: () => showCard() } }, 'Kartı yeniden aç');
    const inline = Z.makeCard({ root: cardRoot, settings: () => app.S, onClose: () => { reopen.hidden = false; }, onChange() { app.count(); } });
    function showCard() {
      const i = KEYS.indexOf('card'), [text, tr] = LINES.card, toks = data.lines[i];
      const j = toks.findIndex(t => text.slice(t.a, t.b) === 'Feierabend');
      reopen.hidden = true;
      // handed the button that reopens it: the card does not take the focus from the heading
      if (j >= 0 && cardHost.isConnected) inline.open(Z.request(toks[j], data.heads, text, j, toks, () => ({ de: text, tr }), '', word), reopen);
    }
    linked(showCard);

    const apple = /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
    // with a keyboard the example is the keys themselves; on a finger it is a field that really opens the search
    const keys = hover
      ? h('div.neu-keys', { 'aria-hidden': 'true' }, (apple ? ['⌘', 'K'] : ['Ctrl', 'K']).map(k => h('kbd', null, k)))
      : h('button.neu-field', { type: 'button', on: { click: () => app.search() } }, Z.icon('search', 18), 'Kelime, sahne ya da sayfa ara');

    const chapters = [
      item('Bağlı kelimeler', 'Ayrılabilir fiilin iki ucu birlikte yanar ve tek fiil olarak anlatılır.', bond.el, act('Bir video aç', '#kesfet')),
      item('Kendi filmlerin', 'Cihazındaki filmi aç; altyazısındaki her kelime YouTube’daki gibi çalışır.', film, act('Sinema’yı aç', 'kino.html')),
      item('Kitaplık', 'Almanca bir metni ya da altyazı dosyasını ekle, sözlük elinin altında oku.', book, press('Örnek metni oku', () => Z.openSample(app))),
      item('Almanca başlıklar', 'YouTube’da başlığın altındaki “Türkçe” düğmesi iki dili birlikte gösterir.', titles, act('Keşfet’e bak', '#kesfet')),
      item('İnternetsiz sözlük', 'Anlamlar, artikeller ve çekimler cihazında durur; internet olmadan da açılır.', [cardHost, reopen],
        press('Çevrimdışı ayarları', () => { app.jumpSet = 'cevrimdisi'; location.hash = 'ayarlar'; })),
      item('Hızlı arama', hover ? `${apple ? '⌘K' : 'Ctrl K'} sayfaları, kelimeleri ve sahneleri tek yerden bulur.` : 'Üstteki arama düğmesi sayfaları, kelimeleri ve sahneleri tek yerden bulur.', keys,
        hover ? press('Aramayı aç', () => app.search()) : null)
    ];

    /* ---------- the five gestures ---------- */
    const gesture = (title, text, demo) => h('section.neu-item', null, h('h3', null, title), h('p', null, text), h('div.neu-demo', null, demo));

    /** a line that "plays" only when asked: a bar runs below the words; holding it (pointer, tap) stops it */
    function player(key, { label, wait }) {
      const bar = h('i'), track = h('span.neu-track', { 'aria-hidden': 'true' }, bar);
      const go = h('button.act.small', { type: 'button' }, 'Oynat'), say = sayLine('');
      const s = screen(label);
      s.tr.textContent = LINES[key][1];
      let at = 0, timer = 0, playing = false, held = false;
      const SPAN = 40;
      const draw = () => { bar.style.transform = `scaleX(${at / SPAN})`; };
      const stop = text => { playing = false; clearInterval(timer); go.textContent = at >= SPAN ? 'Yeniden oynat' : 'Oynat'; say.textContent = text; };
      const tick = () => {
        if (!bar.isConnected) return clearInterval(timer);
        if (held) return;
        at++; draw();
        if (at >= SPAN) stop(wait ? 'Satır bitti.' : 'Satır bitti, video bekliyor.');
      };
      go.addEventListener('click', () => {
        if (playing) return stop('Durdu.');
        if (at >= SPAN) at = 0;
        playing = true; held = false; go.textContent = 'Durdur'; say.textContent = 'Oynuyor.'; draw();
        clearInterval(timer); timer = setInterval(tick, 100); timers.push(timer);
      });
      const hold = on => { if (!wait || !playing || held === on) return; held = on; say.textContent = on ? 'Bekliyor.' : 'Oynuyor.'; };
      words(s.de, key, { root: s.root });
      if (wait) {
        s.box.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hold(true); });
        s.box.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hold(false); });
        // by finger a tapped word holds the video; a tap beside the words lets it go on
        s.box.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') hold(e.composedPath().some(n => n.classList?.contains('w'))); });
      }
      return [s.el, track, h('div.neu-row', null, go, say)];
    }

    /** selecting words with the pointer offers their meanings, as the reading page does */
    function picking() {
      const text = h('p.neu-pick', { lang: 'de' }), list = h('dl.neu-picked', { hidden: true }), say = sayLine(hover ? 'Birkaç kelimenin üstünden sürükle.' : 'Bir kelimeye basılı tut, tutamaçları sürükle.');
      let chosen = [];
      const offer = h('button.act.small', {
        type: 'button', hidden: true,
        on: {
          click() {
            const i = KEYS.indexOf('pick');
            // both halves of a bond, and a word said twice, are explained once
            const once = new Map(chosen.map(([, j]) => [data.lines[i][j].c[0][0], j]));
            list.replaceChildren(...[...once].flatMap(([id, j]) => { const hd = data.heads[id]; return [h('dt', { lang: 'de' }, Z.title(hd[0], hd[1])), h('dd', null, Z.gloss(word(i, j), hd) || '—')]; }));
            list.hidden = false; offer.hidden = true;
          }
        }
      }, 'Kelimeleri göster');
      const selected = () => {
        const sel = getSelection();
        return sel && !sel.isCollapsed ? [...text.querySelectorAll('.w')].filter(w => sel.containsNode(w, true)) : [];
      };
      words(text, 'pick', { picked: () => selected().length > 1 });
      const watch = () => {
        if (!text.isConnected) return document.removeEventListener('selectionchange', watch);
        const got = selected();
        if (got.length > 1) { chosen = got.map(w => w._z); offer.hidden = false; list.hidden = true; say.textContent = got.length + ' kelime seçili.'; }
      };
      document.addEventListener('selectionchange', watch);
      timers.push(() => document.removeEventListener('selectionchange', watch));
      return [text, h('div.neu-row', null, offer, say), list];
    }

    /** the text panel: a line per row, the chosen one stands on the screen */
    function panel() {
      const s = screen('Metin paneli örneği'), rows = ['p1', 'p2', 'p3'];
      const pick = (key, b) => {
        for (const x of list.querySelectorAll('button')) x.removeAttribute('aria-current');
        b.setAttribute('aria-current', 'true');
        s.de.textContent = LINES[key][0]; s.tr.textContent = LINES[key][1];
      };
      const list = h('ol.neu-lines', null, rows.map((key, n) => h('li', null, h('button', {
        type: 'button', on: { click: e => pick(key, e.currentTarget) }
      }, h('time', null, '0:0' + (2 + n * 3)), h('span', { lang: 'de' }, LINES[key][0])))));
      pick('p1', list.querySelector('button'));
      return [s.el, list];
    }

    const gestures = [
      gesture(hover ? 'Kelimeye gel ya da tıkla' : 'Kelimeye dokun', hover ? 'Üstüne gelince anlamı, tıklayınca kartı açılır.' : 'Anlamı ve kartı açılır; kartta kelimeyi cümlesiyle saklarsın.',
        subtitle('tap', hover ? 'Bir kelimeyi dene.' : 'Bir kelimeye dokun.', 'Kelime örneği').el),
      gesture('Satırda bekle', hover ? 'İmleç altyazının üstündeyken video bekler, çekince sürer.' : 'Bir kelimeye dokununca video bekler; kartı kapatınca sürer.',
        player('wait', { label: 'Bekleme örneği', wait: true })),
      gesture('Birkaç kelime seç', hover ? 'Metinde kelimelerin üstünden sürükle; hepsinin anlamını birlikte gör.' : 'Metinde basılı tutup birkaç kelime seç; hepsinin anlamını birlikte gör.', picking()),
      gesture('Satır sonunda dur', hover ? 'Q ile video her satırın sonunda durur; okumaya vaktin olur.' : 'Altyazının ayarlarından aç: video her satırın sonunda durur.',
        player('p3', { label: 'Satır sonunda durma örneği' })),
      gesture('Metin paneli', hover ? 'Videonun bütün satırları listede durur; birine tıkla, oraya git.' : 'Videonun bütün satırları listede durur; birine dokun, oraya git.', panel())
    ];

    return {
      nodes: [h('div.neu', null,
        Z.part.head({ title: 'Yenilikler', lead: 'Replik’e yeni gelenler ve nasıl kullanıldıkları.' }),
        chapters,
        h('h2.neu-how', { id: 'nasil', tabIndex: -1 }, 'Nasıl kullanılır'),
        gestures)],
      ready() {
        Z.send('news', { done: true }).catch(() => {});
        ready.then(() => { for (const paint of waits.splice(0)) paint(); }).catch(app.fail);
      },
      leave() { inline.close(); for (const t of timers) typeof t === 'function' ? t() : clearInterval(t); }
    };
  };
})(globalThis.Zeile ||= {});
