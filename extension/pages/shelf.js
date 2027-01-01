/* Replik: offline library and text formats. */
(function (Z) {
  'use strict';
  const h = (...a) => Z.h(...a);
  const KINDS = { video: 'Video', file: 'Film', page: 'Sayfa', text: 'Metin' };
  const TAB_LABELS = { video: 'Videolar', file: 'Filmler', page: 'Sayfalar', text: 'Metinler' };
  const KIND_ORDER = ['video', 'file', 'page', 'text'];
  const KIND_ICONS = { video: 'play', file: 'film', page: 'compass', text: 'page' };
  const KIND_SEARCH = { video: 'video videolar', file: 'film filmler ses', page: 'web sayfasi sayfa sayfalar', text: 'metin metinler' };
  const ORDERS = [['at', 'Son açılan'], ['made', 'Yeni eklenen'], ['title', 'Ada göre']];
  const ORDER_KEY = 'shelf:order';
  const normalize = text => String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  const hayCache = new WeakMap();
  const haystack = r => {
    let s = hayCache.get(r);
    if (s == null) {
      s = Z.fold([r.title, r.by, r.url, KINDS[r.kind], KIND_SEARCH[r.kind]].join(' '));
      hayCache.set(r, s);
    }
    return s;
  };
  const readPref = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const writePref = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

  Z.shelfTitle = text => normalize(text).split(/\s+/).slice(0, 7).join(' ').slice(0, 100) || 'İsimsiz metin';

  Z.shelfOrder = (rows, order = 'at') => {
    const list = [...rows];
    if (order === 'made') return list.sort((a, b) => (b.made || b.at || 0) - (a.made || a.at || 0));
    if (order === 'title') {
      return list.sort((a, b) => {
        const cmp = String(a.title || '').localeCompare(String(b.title || ''), 'de', { sensitivity: 'base', numeric: true });
        return cmp || (b.at || b.made || 0) - (a.at || a.made || 0);
      });
    }
    return list.sort((a, b) => (b.at || b.made || 0) - (a.at || a.made || 0));
  };

  Z.shelfFilter = (rows, query, kind, order = 'at') => {
    const terms = Z.fold(query).trim().split(/\s+/).filter(Boolean);
    const hit = rows.filter(r => (!kind || r.kind === kind) && (!terms.length || terms.every(t => haystack(r).includes(t))));
    return Z.shelfOrder(hit, order);
  };

  /** Count entries per kind; used to omit 0-entry tabs */
  Z.shelfCounts = rows => {
    const out = { all: 0, video: 0, file: 0, page: 0, text: 0 };
    for (const r of rows || []) {
      out.all++;
      if (Object.hasOwn(out, r.kind)) out[r.kind]++;
    }
    return out;
  };

  /** Warm paper tint index 0..5 from the title hash, deterministic across sessions */
  Z.shelfTint = title => {
    const s = String(title || '').trim();
    let v = 2166136261;
    for (let i = 0; i < s.length; i++) v = Math.imul(v ^ s.charCodeAt(i), 16777619);
    return (v >>> 0) % 6;
  };

  /** Turkish relative date ("bugün", "dün", "3 gün önce", "2 hafta önce"…) */
  Z.shelfDate = (ts, now = Date.now()) => {
    if (!ts || !Number.isFinite(+ts)) return '';
    const a = new Date(+ts), b = new Date(+now);
    const dA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    const dB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    const days = Math.round((dB - dA) / 86400000);
    if (days <= 0) return 'bugün';
    if (days === 1) return 'dün';
    if (days < 7) return `${days} gün önce`;
    if (days < 30) return `${Math.floor(days / 7)} hafta önce`;
    if (days < 365) return `${Math.floor(days / 30)} ay önce`;
    return `${Math.floor(days / 365)} yıl önce`;
  };

  /** Reading progress share 0..1 extracted from a saved oku spot (legacy 1..1000 or paragraph-encoded >= 1e6) */
  Z.spotShare = v => {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return 0;
    if (n >= 1e6) return Math.max(0, Math.min(1, (Math.floor(n / 1e6) - 1) / 100));
    if (n <= 1000) return Math.max(0, Math.min(1, n / 1000));
    return 0;
  };

  Z.shelfVideoId = r => {
    if (!r) return '';
    if (Z.videoId) { const fromUrl = Z.videoId(r.url); if (fromUrl) return fromUrl; }
    const m = /^https:\/\/(?:www\.|m\.)?youtube\.com\/watch\?(?:.*&)?v=([\w-]{11})/.exec(r.url || '');
    if (m) return m[1];
    if (typeof r.id === 'string') {
      if (r.id.startsWith('yt:') && /^[\w-]{11}$/.test(r.id.slice(3))) return r.id.slice(3);
      if (/^[\w-]{11}$/.test(r.id)) return r.id;
    }
    return '';
  };

  /** Progress 0..1 for a shelf entry (watching or reading); 0 when not begun */
  Z.shelfProgress = (r, spots = {}, vids = []) => {
    if (!r) return 0;
    let p = 0;
    const okuRaw = spots && spots['oku:' + r.id];
    const okuVal = Array.isArray(okuRaw) ? okuRaw[0] : okuRaw;
    p = Math.max(p, Z.spotShare(okuVal));
    if (r.kind === 'file' && r.sec > 0) {
      const filmRaw = spots && spots[r.id];
      const filmSec = Number(Array.isArray(filmRaw) ? filmRaw[0] : filmRaw) || 0;
      if (filmSec > 0) p = Math.max(p, Math.min(1, filmSec / r.sec));
    } else if (r.kind === 'video' && Array.isArray(vids) && vids.length) {
      const vid = Z.shelfVideoId(r);
      const hit = vids.find(v => v && (vid && v.id === vid || r.url && v.url === r.url));
      if (hit && hit.sec > 0 && hit.pos > 0) p = Math.max(p, Math.min(1, hit.pos / hit.sec));
    }
    return p < 0.01 ? 0 : p >= 0.98 ? 1 : Math.round(p * 100) / 100;
  };

  /** Detect whether decoded text shows replacement chars or mojibake so encoding selector should appear */
  Z.shelfBadDecode = text => {
    const s = String(text || '');
    if (!s) return false;
    if (s.includes('\uFFFD')) return true;
    return /Ã[\x80-\xBF]|Å[\x80-\xBF]|Ä[\x80-\xBF]|Â[\x80-\xBF]/.test(s);
  };

  Z.shelfRecord = (text, title) => {
    text = normalize(text);
    if (!text || !/\p{L}/u.test(text)) throw new Error('Okunacak metin bulunamadı.');
    if (text.length > 600000) throw new Error('Metin çok uzun (en fazla 600.000 karakter).');
    return { id: 'metin:' + Z.hash(text), kind: 'text', title: (title || '').trim() || Z.shelfTitle(text), text, lines: Z.plainLines(text) };
  };
  Z.shelfDecode = (buf, encoding = '') => {
    if (encoding) return new TextDecoder(encoding).decode(buf);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch {}
    const bytes = new Uint8Array(buf);
    if (bytes[0] === 255 && bytes[1] === 254 || bytes[0] === 254 && bytes[1] === 255) return Z.decodeSub(buf);
    return new TextDecoder(bytes.some(b => [208, 221, 222, 240, 253, 254].includes(b)) ? 'windows-1254' : 'windows-1252').decode(buf);
  };
  Z.shelfFile = (name, buf, encoding) => {
    if (/\.(html?|xhtml)$/i.test(name)) throw new Error('HTML yerine açık sayfayı okuma modundan kaydet.');
    const text = normalize(Z.shelfDecode(buf, encoding)), title = name.replace(/\.[^.]+$/, '') || Z.shelfTitle(text);
    if (/\.(srt|vtt)$/i.test(name) || /^WEBVTT\b/i.test(text)) {
      const lines = Z.parseVtt(text).events.map(e => [e.tStartMs / 1000, (e.tStartMs + e.dDurationMs) / 1000, e.segs.map(s => s.utf8).join('').trim()]).filter(l => l[2]);
      if (!lines.length) throw new Error('Altyazıda okunacak satır bulunamadı.');
      return { id: 'metin:' + Z.hash(text), kind: 'text', title, lines, sec: lines[lines.length - 1][1] };
    }
    if (text.includes('\0')) throw new Error('Yalnız düz metin veya altyazı açılabilir.');
    return Z.shelfRecord(text, title);
  };
  Z.shelfLines = r => r.lines && r.lines.length ? r.lines : Z.plainLines(r.text || '');
  Z.shelfTimed = (r, lines = Z.shelfLines(r)) => lines.some(l => l[0] > 0 || l[1] > 0);
  const stamp = n => {
    let ms = Math.max(0, Math.round(n * 1000));
    return [3600000, 60000, 1000, 1].map((unit, i) => { const v = Math.floor(ms / unit); ms %= unit; return String(v).padStart(i === 3 ? 3 : 2, '0'); }).join(':').replace(/:(\d{3})$/, ',$1');
  };
  Z.shelfExport = r => {
    const lines = Z.shelfLines(r), timed = Z.shelfTimed(r, lines), ext = timed ? 'srt' : 'txt';
    return { ext, text: lines.map(([a, b, de, tr], i) => (timed ? `${i + 1}\n${stamp(a)} --> ${stamp(b)}\n` : '') + de + (tr ? '\n' + tr : '')).join('\n\n') + '\n' };
  };
  Z.okuLink = id => 'oku.html?id=' + encodeURIComponent(id);
  Z.shelfMatch = (rows, item) => {
    const url = s => { try { const u = new URL(s); u.hash = ''; return u.href; } catch { return ''; } };
    return rows.find(r => r.id === (item.textId || item.id)) || rows.find(r => r.url && url(r.url) === url(item.url));
  };
  const dl = r => {
    const f = Z.shelfExport(r), href = URL.createObjectURL(new Blob([f.text], { type: 'text/plain;charset=utf-8' }));
    h('a', { href, download: (r.title || 'Metin').replace(/[\\/:*?"<>|]/g, '_') + '.' + f.ext }).click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };
  const button = (label, click, cls = '') => h('button.act' + cls, { type: 'button', on: { click } }, label);

  function buildCover(r, pics, prog, online) {
    if (r.kind === 'file' || r.kind === 'video') {
      const vid = r.kind === 'video' ? Z.shelfVideoId(r) : '';
      const localPic = pics['pv:' + r.id] || (vid && pics['pv:' + vid]) || '';
      const remote = !localPic && r.kind === 'video' && vid && online
        ? [...new Set([Z.frame && Z.frame(vid, 'hq720'), ...(Z.frames ? Z.frames(vid, 0, r.sec) : [])].filter(Boolean))]
        : [];
      const srcs = [localPic, ...remote].filter(Boolean);
      const cov = Z.part.cover({
        src: Z.picture ? '' : (srcs[0] || ''),
        icon: r.kind === 'file' ? 'film' : 'play',
        time: r.sec > 0 ? Z.clock(r.sec) : '',
        p: prog,
        alt: ''
      });
      if (Z.picture && srcs.length) {
        const img = Z.picture(srcs, true);
        if (img) cov.prepend(img);
      }
      return cov;
    }
    const title = r.title || 'İsimsiz metin';
    const src = r.by || (r.kind === 'page' ? 'Web sayfası' : 'Metin');
    return h('span.sh-typo', { data: { tint: String(Z.shelfTint(title)) } },
      h('span.sh-typo-title', { lang: 'de' }, title),
      h('span.sh-typo-src', null, src),
      prog > 0 ? h('i.sh-typo-prog', { style: { width: Math.min(1, prog) * 100 + '%' } }) : null);
  }

  Z.viewShelf = async function (app) {
    const [initRows, stored] = await Promise.all([
      Z.send('shelf'),
      globalThis.browser?.storage?.local ? browser.storage.local.get(['spots', 'vids']).catch(() => ({})) : {}
    ]);
    let rows = initRows || [], spots = stored?.spots || {}, vids = stored?.vids || [], pics = {};
    let kind = '', queryText = '', alive = true, version = 0, chunkToken = 0, dragDepth = 0;
    const savedOrder = readPref(ORDER_KEY);
    let order = ORDERS.some(o => o[0] === savedOrder) ? savedOrder : 'at';
    const work = new Map(), cards = new Map();
    const grid = h('div.sh-grid'), emptyHost = h('div.sh-empty-host', { hidden: true });

    const loadPics = async list => {
      if (!Z.pictures || !list.length) return {};
      const keys = [];
      for (const r of list) {
        if (r.kind === 'file') keys.push('pv:' + r.id);
        else if (r.kind === 'video') {
          keys.push('pv:' + r.id);
          const vid = Z.shelfVideoId(r);
          if (vid) keys.push('pv:' + vid);
        }
      }
      return keys.length ? Z.pictures([...new Set(keys)]) : {};
    };
    pics = await loadPics(rows);

    /* ---------- Add text panel & file import ---------- */
    const pasteTitle = h('input.in1', { type: 'text', placeholder: 'Başlık', 'aria-label': 'Metin başlığı', maxLength: 140 });
    const paste = h('textarea.in2', { rows: 5, placeholder: 'Almanca metni buraya yapıştır veya .txt, .srt, .vtt dosyası bırak', 'aria-label': 'Almanca metin', on: { input: () => { if (!pasteTitle.dataset.edited) pasteTitle.value = paste.value.trim() ? Z.shelfTitle(paste.value) : ''; } } });
    pasteTitle.addEventListener('input', () => { pasteTitle.dataset.edited = pasteTitle.value ? '1' : ''; });

    const noteHost = h('div.sh-note-host', { hidden: true });
    const showError = text => {
      if (!text) { noteHost.hidden = true; noteHost.replaceChildren(); return; }
      noteHost.hidden = false;
      noteHost.replaceChildren(Z.part.note({ kind: 'error', text }));
    };

    let badFile = null;
    const encPick = Z.part.pick({
      options: [['', 'Otomatik'], ['utf-8', 'UTF-8'], ['windows-1252', 'Windows-1252'], ['windows-1254', 'Windows-1254']],
      value: '',
      label: 'Dosya kodlaması'
    });
    const encRow = h('div.sh-enc-row', { hidden: true },
      h('span.dim', null, 'Karakterler bozuk görünüyorsa kodlama seç:'),
      encPick,
      button('Tekrar dene', () => { if (badFile) importBuffers([badFile], encPick.select.value); }, '.small'));

    const saveBtn = button('Kaydet', () => Z.part.busy(saveBtn, saveText), '.main');
    async function saveText() {
      showError('');
      try {
        const rec = Z.shelfRecord(paste.value, pasteTitle.value);
        const saved = await Z.send('shelve', { d: rec });
        paste.value = pasteTitle.value = ''; delete pasteTitle.dataset.edited;
        encRow.hidden = true; badFile = null;
        toggleAdd(false);
        await refresh();
        if (alive && saved) app.toast('Kitaplığa eklendi.', 'Oku', () => { location.href = Z.okuLink(saved.id); });
      } catch (e) { showError(e.message || 'Metin kaydedilemedi.'); }
    }

    async function importBuffers(entries, encoding = '') {
      showError('');
      const errors = [];
      let good = 0, lastSaved = null, sawBad = null;
      for (const { name, size, type, buf } of entries) {
        try {
          if (size > 3e6) throw new Error('Dosya 3 MB’tan büyük. Daha kısa bir metin ya da altyazı seç.');
          if (/^(image|audio|video)\//.test(type)) throw new Error('Film veya ses dosyaları için yukarıdaki Film aç’ı kullan.');
          const rec = Z.shelfFile(name, buf, encoding);
          const sample = rec.text || (rec.lines || []).slice(0, 40).map(l => l[2]).join(' ');
          if (Z.shelfBadDecode(sample)) sawBad = { name, size, type, buf };
          const saved = await Z.send('shelve', { d: rec });
          if (saved) lastSaved = saved;
          good++;
        } catch (e) {
          errors.push(`${name}: ${e.message || 'Dosya açılamadı. Yalnız .txt, .srt veya .vtt eklenebilir.'}`);
          if (/kodlama|karakter|metin/i.test(e.message || '')) sawBad = { name, size, type, buf };
        }
      }
      if (sawBad) {
        badFile = sawBad;
        encRow.hidden = false;
        toggleAdd(true, false);
      } else {
        badFile = null;
        encRow.hidden = true;
      }
      if (errors.length) {
        toggleAdd(true, false);
        showError(errors.join(' '));
      } else if (good && !sawBad) {
        toggleAdd(false);
      }
      if (good) {
        await refresh();
        if (alive && lastSaved) {
          app.toast(
            good === 1 ? 'Kitaplığa eklendi.' : `${good} dosya kitaplığa eklendi.`,
            good === 1 ? 'Oku' : 'Sonuncuyu oku',
            () => { location.href = Z.okuLink(lastSaved.id); }
          );
        }
      }
    }

    async function importFiles(files) {
      if (!files || !files.length) return;
      const entries = [];
      for (const file of files) {
        try {
          entries.push({ name: file.name, size: file.size, type: file.type, buf: await file.arrayBuffer() });
        } catch {
          showError(`${file.name}: Dosya okunamadı. Tekrar seçmeyi dene.`);
        }
      }
      if (entries.length) await importBuffers(entries, encRow.hidden ? '' : encPick.select.value);
    }

    const fileInput = h('input', {
      type: 'file', multiple: true, hidden: true, accept: '.txt,.srt,.vtt,text/plain,text/vtt',
      on: { change: () => { const files = [...fileInput.files]; fileInput.value = ''; importFiles(files); } }
    });

    const addPanel = h('section.sh-add', {
      hidden: true,
      'aria-label': 'Metin ekle',
      on: { keydown: e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); toggleAdd(false); addBtn.focus(); } } }
    },
      h('div.sh-add-box', null,
        pasteTitle,
        paste,
        noteHost,
        encRow,
        h('div.sh-add-acts', null,
          saveBtn,
          h('button.act', { type: 'button', on: { click: () => fileInput.click() } }, Z.icon('page', 16), 'Dosya seç'),
          fileInput,
          h('span.sh-add-hint', null, '.txt, .srt veya .vtt sürükleyip bırakabilirsin'),
          button('Kapat', () => toggleAdd(false), '.bare.sh-add-close'))));

    const addBtn = h('button.act', { type: 'button', 'aria-expanded': 'false', on: { click: () => toggleAdd() } }, Z.icon('plus', 16), 'Metin ekle');
    function toggleAdd(open = addPanel.hidden, focus = true) {
      addPanel.hidden = !open;
      addBtn.setAttribute('aria-expanded', String(open));
      if (!open) showError('');
      else if (focus) paste.focus();
    }

    const head = Z.part.head({
      title: 'Kitaplık',
      lead: 'İzlediğin videolar, filmlerin ve kaydettiğin metinler çevrimdışı da burada.',
      kids: [
        h('a.act.main', { href: 'kino.html' }, Z.icon('film', 16), 'Film aç'),
        addBtn
      ]
    });

    /* ---------- ONE control row: search + kind tabs (non-zero only) + sort pick ---------- */
    const searchBox = Z.part.search({
      placeholder: 'Kitaplıkta ara',
      label: 'Kitaplıkta ara',
      key: '/',
      wait: 90,
      on: text => { queryText = text; draw(); }
    });
    const tabsHost = h('div.sh-tabs-host');
    let tabsSig = '', tabsEl = null;

    function syncTabs() {
      const c = Z.shelfCounts(rows);
      const present = KIND_ORDER.filter(k => c[k] > 0);
      if (kind && !c[kind]) kind = '';
      const sig = present.map(k => k + ':' + c[k]).join(',') + '|' + c.all;
      if (sig === tabsSig && tabsEl) {
        tabsEl.set(kind);
        return;
      }
      tabsSig = sig;
      if (present.length <= 1) {
        tabsEl = null;
        tabsHost.hidden = true;
        tabsHost.replaceChildren();
        return;
      }
      tabsHost.hidden = false;
      const items = [['', 'Tümü', c.all], ...present.map(k => [k, TAB_LABELS[k], c[k]])];
      tabsEl = Z.part.tabs({
        items,
        value: kind,
        label: 'Tür filtresi',
        on: next => { kind = next; draw(); }
      });
      tabsHost.replaceChildren(tabsEl);
    }

    const orderPick = Z.part.pick({
      options: ORDERS,
      value: order,
      label: 'Sıralama',
      on: next => {
        order = next;
        writePref(ORDER_KEY, next);
        draw();
      }
    });

    const controlRow = h('div.sh-bar', null, searchBox, tabsHost, h('div.sh-order', null, orderPick));
    const dropCue = h('div.sh-drop', { 'aria-hidden': 'true' },
      Z.icon('page', 20),
      h('span', null, 'Metin ya da altyazıyı buraya bırak (.txt, .srt, .vtt)'));

    /* ---------- Delete & Turkish translation ---------- */
    async function remove(r) {
      try {
        const old = await Z.send('unshelve', { id: r.id }); if (!old) return;
        app.toast('Kitaplıktan silindi.', 'Geri al', async () => {
          try { await Z.send('shelve', { d: old }); await refresh(); } catch (e) { app.fail(e); }
        });
        await refresh();
      } catch (e) { app.fail(e); }
    }

    async function translate(r) {
      if (work.has(r.id)) return;
      const toLang = Z.trLang(app.S), toName = Z.trLangName(toLang);
      const ac = new AbortController();
      const prog = Z.part.prog(0, `${toName} çeviri`);
      const msg = h('span.sh-work-txt', { role: 'status' }, `${toName} çeviri hazırlanıyor…`);
      const stop = h('button.act.bare.small', { type: 'button', on: { click: () => { ac.abort(); stop.disabled = true; msg.textContent = 'Durduruluyor…'; } } }, 'Durdur');
      const el = h('div.sh-work', null, prog, h('div.sh-work-row', null, msg, stop));
      work.set(r.id, { el, ac });
      const entry = cards.get(r.id);
      if (entry) entry.setWork(el);
      try {
        const rec = await Z.send('shelved', { id: r.id });
        if (!rec) return;
        let lines = Z.shelfLines(rec).map(l => [...l]); if (!lines.length) throw new Error('Çevrilecek metin yok.');
        const switching = (rec.trLang || 'tr') !== toLang;
        if (switching) for (const l of lines) l[3] = '';
        if (!rec.lines || !rec.lines.length || switching) await Z.send('shelve', { d: { id: r.id, kind: rec.kind, trLang: toLang, lines } });
        await Z.inTurkish(r.id, lines, {
          to: toLang,
          signal: ac.signal,
          on: ({ done, all }) => {
            if (!ac.signal.aborted) {
              prog.set(all ? done / all : 0);
              msg.textContent = `${toName} çeviri hazırlanıyor · ${done} / ${all}`;
            }
          }
        });
        if (alive) app.toast(ac.signal.aborted ? 'Durduruldu. Hazırlanan kısmı sakladım.' : `${toName} çeviri hazır.`);
      } catch (e) { if (alive && !ac.signal.aborted) app.fail(e); }
      finally { work.delete(r.id); await refresh(); }
    }

    function cardSig(r, prog, online) {
      const vid = r.kind === 'video' ? Z.shelfVideoId(r) : '';
      const pic = pics['pv:' + r.id] || (vid && pics['pv:' + vid]) || '';
      return [r.kind, r.title, r.by, r.url, r.sec, r.words, r.tr >= 0.98 ? 1 : 0, r.trLang || 'tr', r.at || r.made || 0, prog, online ? 1 : 0, pic ? 1 : 0].join('\x1f');
    }

    function makeCard(r, prog, online) {
      const title = r.title || 'İsimsiz metin';
      const coverSlot = h('span.sh-cov-wrap', { 'aria-hidden': 'true' });
      const titleEl = h('span.sh-title', { lang: 'de' });
      const openLink = h('a.sh-open', { href: Z.okuLink(r.id) }, coverSlot, titleEl);
      const metaEl = h('div.sh-meta');
      const footEl = h('div.sh-foot');
      const workSlot = h('div.sh-work-slot');
      const el = h('article.sh-card', { data: { id: r.id, kind: r.kind } },
        openLink,
        h('div.sh-body', null, metaEl, footEl),
        workSlot);

      let current = r;
      const menuBtn = Z.part.menu(title + ' seçenekleri', () => {
        const toLang = Z.trLang(app.S), toName = Z.trLangName(toLang);
        return [
          work.has(current.id) ? null : { label: toLang === 'tr' ? 'Türkçesini hazırla' : `${toName} çeviriyi hazırla`, icon: 'translate', on: () => translate(current) },
          { label: 'Metni indir', icon: 'download', on: async () => { try { const rec = await Z.send('shelved', { id: current.id }); if (rec) dl(rec); } catch (e) { app.fail(e); } } },
          { label: 'Sil', icon: 'trash', danger: true, on: () => remove(current) }
        ];
      }, { cls: '.small' });

      const entry = {
        el,
        sig: '',
        setWork(node) {
          if (node) { if (workSlot.firstChild !== node) workSlot.replaceChildren(node); }
          else if (workSlot.childNodes.length) workSlot.replaceChildren();
        },
        update(next, nextProg, nextOnline) {
          current = next;
          const sig = cardSig(next, nextProg, nextOnline);
          if (entry.sig === sig) return;
          entry.sig = sig;
          const t = next.title || 'İsimsiz metin';
          openLink.href = Z.okuLink(next.id);
          titleEl.textContent = t;
          titleEl.title = t;
          menuBtn.setAttribute('aria-label', t + ' seçenekleri');
          menuBtn.title = t + ' seçenekleri';
          coverSlot.replaceChildren(buildCover(next, pics, nextProg, nextOnline));

          const length = next.sec > 0 ? Z.clock(next.sec) : next.words > 0 ? `${next.words.toLocaleString('tr')} kelime` : '';
          const rel = Z.shelfDate(next.at || next.made);
          const parts = [next.by, length, rel].filter(Boolean);
          metaEl.replaceChildren(
            Z.icon(KIND_ICONS[next.kind] || 'page', 13),
            h('span.sh-meta-txt', null, parts.join(' · '))
          );

          const watchLink = next.kind === 'file'
            ? h('a.act.bare.small.sh-watch', { href: 'kino.html#' + encodeURIComponent(next.id), 'aria-label': 'İzle: ' + t }, Z.icon('play', 13), 'İzle')
            : next.kind === 'video' && nextOnline && /^https?:\/\//i.test(next.url || '')
              ? h('a.act.bare.small.sh-watch', { href: next.url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'İzle: ' + t }, Z.icon('external', 13), 'İzle')
              : null;
          const trName = Z.trLangName(next.trLang || 'tr');
          const trMark = next.tr >= 0.98
            ? h('span.sh-tr-ok', { title: `${trName} çeviri hazır, çevrimdışı da açılır` }, Z.icon('check', 13), trName)
            : null;
          footEl.replaceChildren(...[trMark, h('div.sh-acts', null, watchLink, menuBtn)].filter(Boolean));
        }
      };
      entry.update(r, prog, online);
      const active = work.get(r.id);
      if (active) entry.setWork(active.el);
      return entry;
    }

    function draw() {
      if (!alive) return;
      const myToken = ++chunkToken;
      const online = navigator.onLine !== false;
      controlRow.hidden = rows.length === 0;
      syncTabs();
      const shown = Z.shelfFilter(rows || [], queryText, kind, order);
      const liveIds = new Set(rows.map(r => r.id));
      for (const id of cards.keys()) if (!liveIds.has(id)) cards.delete(id);

      if (!shown.length) {
        grid.hidden = true;
        grid.replaceChildren();
        emptyHost.hidden = false;
        const hasAny = rows.length > 0;
        emptyHost.replaceChildren(Z.part.empty({
          icon: hasAny ? 'search' : 'book',
          title: hasAny ? 'Eşleşme yok' : 'Kitaplığın henüz boş',
          text: hasAny ? 'Başka bir kelime ya da tür dene.' : 'İzlediğin videoların metinleri burada birikir. Başlamak için bir film aç ya da metin ekle.',
          act: hasAny
            ? button('Filtreyi temizle', () => { queryText = ''; searchBox.set(''); kind = ''; syncTabs(); draw(); }, '.bare')
            : [h('a.act.main', { href: 'kino.html' }, Z.icon('film', 16), 'Film aç'), button('Metin ekle', () => toggleAdd(true))]
        }));
        return;
      }

      emptyHost.hidden = true;
      grid.hidden = false;

      const prepare = r => {
        const prog = Z.shelfProgress(r, spots, vids);
        let entry = cards.get(r.id);
        if (!entry) { entry = makeCard(r, prog, online); cards.set(r.id, entry); }
        else entry.update(r, prog, online);
        const active = work.get(r.id);
        entry.setWork(active ? active.el : null);
        return entry.el;
      };

      const FIRST = 36, STEP = 48;
      const headBatch = shown.slice(0, FIRST).map(prepare);
      const keepSet = new Set(shown.map(r => r.id));
      for (const child of [...grid.children]) if (!keepSet.has(child.dataset.id)) child.remove();

      const syncOrder = (els, offset) => {
        for (let i = 0; i < els.length; i++) {
          const el = els[i], target = grid.children[offset + i];
          if (target !== el) grid.insertBefore(el, target || null);
        }
      };
      syncOrder(headBatch, 0);

      if (shown.length > FIRST) {
        let pos = FIRST;
        const pump = () => {
          if (!alive || myToken !== chunkToken) return;
          const slice = shown.slice(pos, pos + STEP).map(prepare);
          syncOrder(slice, pos);
          pos += STEP;
          if (pos < shown.length) requestAnimationFrame(pump);
        };
        requestAnimationFrame(pump);
      }
    }

    async function refresh() {
      const v = ++version;
      try {
        const [got, st] = await Promise.all([
          Z.send('shelf'),
          globalThis.browser?.storage?.local ? browser.storage.local.get(['spots', 'vids']).catch(() => ({})) : {}
        ]);
        if (!alive || v !== version) return;
        rows = got || [];
        if (st) { spots = st.spots || spots; vids = st.vids || vids; }
        pics = await loadPics(rows);
        if (alive && v === version) draw();
      } catch (e) { if (alive && v === version) app.fail(e); }
    }

    const hasFiles = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    const viewRoot = h('div.sh-view', {
      on: {
        dragenter: e => { if (hasFiles(e)) { e.preventDefault(); dragDepth++; viewRoot.classList.add('sh-over'); } },
        dragover: e => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } },
        dragleave: e => { if (hasFiles(e)) { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) viewRoot.classList.remove('sh-over'); } },
        drop: e => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          dragDepth = 0;
          viewRoot.classList.remove('sh-over');
          importFiles([...e.dataTransfer.files]);
        }
      }
    }, head, addPanel, dropCue, controlRow, grid, emptyHost);

    draw();
    return {
      nodes: [viewRoot],
      keys(e) {
        if (e.key === '/') { e.preventDefault(); searchBox.input.focus(); }
        else if (e.key === 'Escape' && !addPanel.hidden) { e.preventDefault(); toggleAdd(false); addBtn.focus(); }
      },
      onTexts: refresh,
      onConnection: draw,
      leave() { alive = false; chunkToken++; for (const { ac } of work.values()) ac.abort(); }
    };
  };

  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
