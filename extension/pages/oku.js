/* Replik: reading a book or a transcript from the offline library. */
(function (Z) {
  'use strict';

  const SIZES = [16, 18, 19.5, 22, 25];
  const DEFAULT_SIZE = 2;

  Z.bookParagraphs = function (r) {
    const lines = Z.shelfLines(r), timed = Z.shelfTimed(r, lines);
    if (!timed && r.text) {
      const had = new Map(lines.filter(l => l[3]).map(l => [l[2], l[3]]));
      return r.text.trim().split(/\n[ \t]*\n+/).filter(Boolean).map(p => {
        const de = p.trim().replace(/\s+/g, ' '), tr = Z.plainLines(p).map(l => had.get(l[2])).filter(Boolean).join(' ');
        return { timed: false, lines: [[0, 0, de, tr]] };
      });
    }
    const out = []; let group = [], chars = 0;
    const flush = () => { if (group.length) out.push({ timed, lines: group }); group = []; chars = 0; };
    for (const l of lines) {
      const prev = group[group.length - 1], gap = prev && timed ? l[0] - prev[1] : 0, end = prev && Z.isSentenceEnd(prev[2].trim());
      if (prev && (gap >= 2 || end && (chars >= 150 || gap >= .7) || chars >= 530)) flush();
      group.push(l); chars += l[2].length + 1;
    }
    flush(); return out;
  };

  /** Encode paragraph index, intra-paragraph offset (0..0.99) and overall share (0..1) into one spot number (>= 1e6). */
  Z.okuSpotEncode = function (index, offset = 0, total = 1) {
    const n = Math.max(1, Math.floor(Number(total) || 1));
    const idx = Math.max(0, Math.min(n - 1, Math.floor(Number(index) || 0)));
    const off = Math.round(Math.max(0, Math.min(0.99, Number(offset) || 0)) * 100) / 100;
    if (idx === 0 && off <= 0.02) return 0;
    const share = Math.max(0, Math.min(1, (idx + off) / n));
    const pct = Math.max(1, Math.min(100, Math.round(share * 100)));
    return (pct + 1) * 1e6 + idx + off;
  };

  /** Decode a saved oku spot value: legacy (1..1000 thousandths) or paragraph-based (>= 1e6). */
  Z.okuSpotDecode = function (val) {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return { kind: 'none', index: 0, offset: 0, share: 0 };
    if (n <= 1000) return { kind: 'legacy', index: 0, offset: 0, share: Math.max(0, Math.min(1, n / 1000)) };
    if (n >= 1e6) {
      const pct = Math.floor(n / 1e6) - 1;
      const rest = n - (pct + 1) * 1e6;
      const index = Math.floor(rest);
      const offset = Math.round((rest - index) * 100) / 100;
      return { kind: 'para', index, offset, share: Math.max(0, Math.min(1, pct / 100)) };
    }
    return { kind: 'none', index: 0, offset: 0, share: 0 };
  };

  /** Migrate a legacy thousandth spot (1..1000) into a paragraph-encoded spot for `total` paragraphs. */
  Z.okuSpotMigrate = function (legacyVal, total) {
    const d = Z.okuSpotDecode(legacyVal);
    if (d.kind !== 'legacy') return d.kind === 'para' ? Number(legacyVal) : 0;
    const n = Math.max(1, Math.floor(Number(total) || 1));
    if (n === 1) return Z.okuSpotEncode(0, Math.min(0.99, d.share), 1);
    const pos = d.share * (n - 1);
    const idx = Math.min(n - 1, Math.floor(pos));
    const off = Math.round((pos - idx) * 100) / 100;
    return Z.okuSpotEncode(idx, off, n);
  };

  Z.okuSizes = SIZES;

  if (typeof module !== 'undefined') module.exports = Z;
  if (typeof document === 'undefined') return;

  Z.useStyle(document, 'form');

  const h = Z.h, byId = id => document.getElementById(id);
  const id = new URLSearchParams(location.search).get('id');
  const bar = byId('oku-bar'), backLink = byId('oku-back'), barTitle = byId('oku-bar-title');
  const decBtn = byId('oku-dec'), incBtn = byId('oku-inc'), watchSlot = byId('oku-watch-slot');
  const progFill = byId('oku-prog-fill');
  const book = byId('book'), top = byId('book-top'), article = byId('book-text'), endFoot = byId('book-end');
  const toggle = byId('tr-switch'), check = toggle.querySelector('input');

  backLink.prepend(Z.icon('left', 16));

  const read = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const SWITCH_KEY = 'oku:turkish', SIZE_KEY = 'oku:size';

  const rawSize = read(SIZE_KEY);
  const savedSize = rawSize === null || rawSize === '' ? NaN : Number(rawSize);
  let sizeIdx = Number.isInteger(savedSize) && savedSize >= 0 && savedSize < SIZES.length ? savedSize : DEFAULT_SIZE;
  let allParts = [];
  let currentRecord = null;
  let recordTrLang = 'tr', recordTrName = 'Türkçe';
  let updateProgress = () => {};

  function barHeight() { return bar ? bar.getBoundingClientRect().height : 52; }

  function findAnchor() {
    if (!allParts.length) return null;
    const edge = barHeight() + 8;
    for (const el of allParts) {
      const r = el.getBoundingClientRect();
      if (r.bottom > edge) return { el, top: r.top };
    }
    const last = allParts[allParts.length - 1];
    return { el: last, top: last.getBoundingClientRect().top };
  }

  function keepAnchor(fn) {
    const a = findAnchor();
    fn();
    if (a && a.el.isConnected) {
      const delta = a.el.getBoundingClientRect().top - a.top;
      if (Math.abs(delta) > 0.5) scrollBy(0, delta);
    }
    updateProgress();
  }

  function applySize(idx, anchor = true) {
    sizeIdx = Math.max(0, Math.min(SIZES.length - 1, idx));
    const run = () => {
      document.documentElement.style.setProperty('--oku-sz', SIZES[sizeIdx] + 'px');
      decBtn.disabled = sizeIdx === 0;
      incBtn.disabled = sizeIdx === SIZES.length - 1;
    };
    if (anchor && allParts.length) keepAnchor(run); else run();
    write(SIZE_KEY, String(sizeIdx));
  }
  applySize(sizeIdx, false);
  decBtn.addEventListener('click', () => applySize(sizeIdx - 1, true));
  incBtn.addEventListener('click', () => applySize(sizeIdx + 1, true));

  check.checked = read(SWITCH_KEY) === '1';
  document.body.classList.toggle('tr-all', check.checked);
  function setOneTr(part, open) {
    const box = part.querySelector('.oku-tr');
    const b = part.querySelector('.oku-tr-btn');
    if (!box || !b) return;
    box.hidden = !open;
    const lbl = open ? `${recordTrName} çeviriyi gizle` : `${recordTrName} çeviriyi göster`;
    b.setAttribute('aria-expanded', String(open));
    b.setAttribute('aria-label', lbl);
    b.title = lbl;
    part.classList.toggle('tr-open', open);
  }
  function revealAll(anchor = false) {
    document.body.classList.toggle('tr-all', check.checked);
    const run = () => { for (const part of allParts) setOneTr(part, check.checked); };
    if (anchor && allParts.length) keepAnchor(run); else run();
  }
  check.addEventListener('change', () => { write(SWITCH_KEY, check.checked ? '1' : '0'); revealAll(true); });

  const theme = s => Z.applyTheme(document.documentElement, s && s.theme || 'auto');
  if (globalThis.browser?.storage?.onChanged) {
    browser.storage.onChanged.addListener(c => { if (c.settings) theme(c.settings.newValue); });
  }
  Z.send('boot').then(b => theme(b.settings)).catch(() => {});

  function watchElement(r, cls = '.bare.small') {
    if (!r) return null;
    if (r.kind === 'file') {
      return h('a.act' + cls + '.oku-watch', { href: 'kino.html#' + encodeURIComponent(r.id) }, Z.icon('play', 14), 'İzle');
    }
    if (r.kind === 'video' && navigator.onLine !== false && /^https?:\/\//i.test(r.url || '')) {
      return h('a.act' + cls + '.oku-watch', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, Z.icon('external', 14), 'İzle');
    }
    return null;
  }

  function makeTimeNode(r, at) {
    const label = Z.clock(at);
    if (r.kind === 'file') {
      return h('button.oku-time.oku-jump', {
        type: 'button',
        'data-no-read': '',
        title: `${label} anından izle`,
        'aria-label': `${label} anından izle`,
        on: {
          click: async () => {
            try { await Z.send('spot', { id: r.id, t: Math.max(0.1, at) }); } catch {}
            location.href = 'kino.html#' + encodeURIComponent(r.id);
          }
        }
      }, label);
    }
    if (r.kind === 'video' && navigator.onLine !== false && /^https?:\/\//i.test(r.url || '')) {
      return h('a.oku-time.oku-jump', {
        href: Z.exampleLink({ url: r.url, t: at }),
        target: '_blank',
        rel: 'noopener noreferrer',
        'data-no-read': '',
        title: `${label} anından izle`,
        'aria-label': `${label} anından izle`
      }, label);
    }
    return h('span.oku-time', { 'data-no-read': '', 'aria-hidden': 'true' }, label);
  }

  function syncOnlineUI() {
    if (!currentRecord) return;
    const w = watchElement(currentRecord, '.bare.small');
    watchSlot.replaceChildren(...(w ? [w] : []));
    const endWatch = watchElement(currentRecord, '');
    endFoot.replaceChildren(...[
      h('a.act.bare', { href: 'home.html#kitaplik' }, Z.icon('left', 16), 'Kitaplığa dön'),
      endWatch
    ].filter(Boolean));
  }
  addEventListener('online', syncOnlineUI);
  addEventListener('offline', syncOnlineUI);

  function showEmpty(title, text) {
    top.hidden = true;
    top.replaceChildren();
    article.replaceChildren();
    endFoot.hidden = true;
    toggle.hidden = true;
    const sz = byId('oku-dec')?.parentElement;
    if (sz) sz.hidden = true;
    article.append(Z.part.empty({
      icon: 'book',
      title,
      text,
      act: h('a.act.main', { href: 'home.html#kitaplik' }, Z.icon('left', 16), 'Kitaplığa dön')
    }));
  }

  function setupPlace(parts) {
    const key = 'oku:' + id;
    let last = 0, timer = 0, ready = false;
    history.scrollRestoration = 'manual';

    const measurePlace = () => {
      if (!parts.length) return { code: 0, share: 0 };
      const edge = barHeight() + 14;
      const extent = Math.max(0, document.documentElement.scrollHeight - innerHeight);
      if (scrollY <= 8) return { code: 0, share: 0 };
      let idx = 0, off = 0;
      for (let i = 0; i < parts.length; i++) {
        const r = parts[i].getBoundingClientRect();
        if (r.bottom > edge) {
          idx = i;
          off = r.height > 1 ? Math.max(0, Math.min(0.99, (edge - r.top) / r.height)) : 0;
          break;
        }
        idx = i; off = 0.99;
      }
      const share = extent > 0 ? Math.max(0, Math.min(1, scrollY / extent)) : 0;
      return { code: Z.okuSpotEncode(idx, off, parts.length), share };
    };

    updateProgress = () => {
      const extent = Math.max(0, document.documentElement.scrollHeight - innerHeight);
      const p = extent > 0 ? Math.max(0, Math.min(1, scrollY / extent)) : 0;
      progFill.style.transform = `scaleX(${p})`;
    };

    const save = () => {
      clearTimeout(timer);
      if (!ready) return;
      const { code } = measurePlace();
      if (code === last) return;
      last = code;
      write(key, String(code));
      Z.send('spot', { id: key, t: code }).catch(() => {});
    };

    const restoreTo = (index, offset) => {
      const el = parts[Math.max(0, Math.min(parts.length - 1, index))];
      if (!el) return;
      const edge = barHeight() + 14;
      el.scrollIntoView({ block: 'start', behavior: 'instant' });
      requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const targetY = scrollY + r.top + offset * r.height - edge;
        scrollTo(0, Math.max(0, Math.round(targetY)));
        updateProgress();
        ready = true;
      });
    };

    Z.send('spot', { id: key }).catch(() => +read(key) || 0).then(raw => {
      const val = Number.isFinite(raw) && raw > 0 ? raw : (+read(key) || 0);
      const decoded = Z.okuSpotDecode(val);
      if (decoded.kind === 'para') {
        last = val;
        restoreTo(decoded.index, decoded.offset);
      } else if (decoded.kind === 'legacy') {
        const migrated = Z.okuSpotMigrate(val, parts.length);
        const m = Z.okuSpotDecode(migrated);
        last = migrated;
        write(key, String(migrated));
        Z.send('spot', { id: key, t: migrated }).catch(() => {});
        restoreTo(m.index, m.offset);
      } else {
        updateProgress();
        ready = true;
      }
    });

    addEventListener('scroll', () => {
      updateProgress();
      if (ready) { clearTimeout(timer); timer = setTimeout(save, 350); }
    }, { passive: true });
    addEventListener('resize', updateProgress, { passive: true });
    addEventListener('pagehide', save);
  }

  function render(r) {
    currentRecord = r;
    recordTrLang = Z.trLang(r.trLang || 'tr');
    recordTrName = Z.trLangName(recordTrLang);
    const swSpan = toggle.querySelector('span');
    if (swSpan) swSpan.textContent = recordTrName;
    check.setAttribute('aria-label', `${recordTrName} çevirileri göster`);
    const groups = Z.bookParagraphs(r);
    const words = Z.shelfLines(r).reduce((n, l) => n + (l[2].match(/[\p{L}\p{M}]+(?:[-’'][\p{L}\p{M}]+)*/gu) || []).length, 0);
    const source = r.by || ({ video: 'Video', file: 'Kendi filmin', page: 'Web sayfası', text: 'Eklediğin metin' }[r.kind]);
    const title = r.title || 'İsimsiz metin';
    document.title = title + ' · Replik';
    barTitle.textContent = title;

    const h1 = h('h1', { lang: 'de' }, title);
    const meta = [r.sec > 0 && Z.clock(r.sec), words && words.toLocaleString('tr') + ' kelime', r.asr && 'Dinlenerek yazıldı', r.from && 'Cihaz çevirisi'].filter(Boolean).join(' · ');
    top.replaceChildren(...[
      source ? h('p.oku-src', null, source) : null,
      h1,
      meta ? h('p.oku-meta', null, meta) : null
    ].filter(Boolean));

    if (globalThis.IntersectionObserver) {
      new IntersectionObserver(([entry]) => {
        const away = !entry.isIntersecting;
        bar.classList.toggle('scrolled', away);
        barTitle.setAttribute('aria-hidden', String(!away));
      }, { rootMargin: `-${Math.round(barHeight())}px 0px 0px 0px`, threshold: 0 }).observe(h1);
    }

    syncOnlineUI();

    if (!groups.length) {
      article.replaceChildren();
      endFoot.hidden = true;
      toggle.hidden = true;
      article.append(Z.part.empty({
        icon: 'book',
        title: 'Okunacak metin yok',
        text: 'Bu kayıtta henüz metin bulunmuyor.',
        act: h('a.act.main', { href: 'home.html#kitaplik' }, Z.icon('left', 16), 'Kitaplığa dön')
      }));
      return;
    }

    const frag = document.createDocumentFragment();
    const parts = [];
    let translations = 0;

    for (let gi = 0; gi < groups.length; gi++) {
      const { timed, lines } = groups[gi];
      const spans = lines.flatMap(([at, , de], i) => [i ? ' ' : null, h('span', { data: timed ? { second: at } : {} }, de)]);
      const charLen = lines.reduce((n, l) => n + l[2].length, 0);
      const tr = lines.map(l => l[3]).filter(Boolean).join(' ');
      if (tr) translations++;

      const part = h('section.oku-part' + (timed ? '.has-time' : '') + (charLen > 1500 ? '.oku-huge' : ''), { data: { i: String(gi) } },
        timed ? makeTimeNode(r, lines[0][0]) : null,
        h('p.oku-de', { lang: 'de', tabIndex: 0 }, spans));

      if (tr) {
        const open = check.checked;
        const lbl = open ? `${recordTrName} çeviriyi gizle` : `${recordTrName} çeviriyi göster`;
        const trBox = h('div.oku-tr', { lang: recordTrLang, 'data-no-read': '', hidden: !open }, h('p', null, tr));
        const trBtn = h('button.oku-tr-btn', {
          type: 'button',
          'data-no-read': '',
          'aria-expanded': String(open),
          'aria-label': lbl,
          title: lbl,
          on: { click: () => setOneTr(part, trBox.hidden) }
        }, recordTrName);
        if (open) part.classList.add('tr-open');
        part.append(trBtn, trBox);
      }

      parts.push(part);
      frag.append(part);
    }

    allParts = parts;
    article.classList.toggle('oku-long', parts.length >= 120);
    article.replaceChildren(frag);
    toggle.hidden = !translations;
    endFoot.hidden = false;

    Z.readerRoot = article;
    Z.source = node => {
      const sec = (node && (node.nodeType === 1 ? node : node.parentElement))?.closest('[data-second]')?.dataset.second;
      return { title, url: r.kind === 'file' ? '' : r.url || '', id: r.id, ...(sec == null ? {} : { t: +sec }) };
    };
    Z.ops.read();
    setupPlace(parts);
  }

  top.replaceChildren(Z.part.load(3));
  (id ? Z.send('shelved', { id }) : Promise.resolve(null)).then(r => {
    if (!r) { showEmpty('Metin bulunamadı', 'Kitaplığa dönüp başka bir metin açabilirsin.'); return; }
    render(r);
  }).catch(() => {
    showEmpty('Metin açılamadı', 'Kitaplıktan yeniden açmayı dene.');
  }).finally(() => book.setAttribute('aria-busy', 'false'));
})(globalThis.Zeile ||= {});
