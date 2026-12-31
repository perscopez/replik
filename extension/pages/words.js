/* Replik: Kelimeler. Personal German–Turkish dictionary made from watched scenes and readings. */
(function (Z) {
  'use strict';
  const h = Z.h, CHUNK = 40, collator = new Intl.Collator('de');
  const SORT = {
    new: ['En yeni', (a, b) => b.at - a.at],
    az: ['A–Z', (a, b) => collator.compare(a.w, b.w)],
    met: ['En çok duyulan', (a, b) => (b.met || 0) - (a.met || 0) || b.at - a.at]
  };
  const there = r => /sent|have/.test((r.wg || {}).s);
  const lacks = r => (r.wg || {}).s === 'wait' && !r.tr;
  const DAY_SHORT = new Intl.DateTimeFormat('tr', { day: 'numeric', month: 'long' });
  const DAY_FULL = new Intl.DateTimeFormat('tr', { day: 'numeric', month: 'long', year: 'numeric' });

  /** Turkish possessive suffix on a number: 12 -> "12’si", 3 -> "3’ü", 100 -> "100’ü" */
  function ofN(n) {
    const k = Math.abs(Math.trunc(Number(n) || 0)), u = k % 10, t = Math.floor(k / 10) % 10;
    const end = u ? ['', 'i', 'si', 'ü', 'ü', 'i', 'sı', 'si', 'i', 'u'][u]
      : t ? ['', 'u', 'si', 'u', 'ı', 'si', 'ı', 'i', 'i', 'ı'][t]
      : k === 0 ? 'ı' : k % 1000 === 0 ? 'i' : 'ü';
    return `${k.toLocaleString('tr')}’${end}`;
  }

  /** Word transfer/learning state: { code, text, warn } */
  function wordState(r, wg, garden) {
    if (there(r)) return Z.gardenLevel(garden, r.w, r.cls) === 2
      ? { code: 'settled', text: 'Oturmuş', warn: false }
      : { code: 'there', text: 'Wortgarten’da', warn: false };
    const t = Z.transfer(r, wg);
    if (t.act === 'meaning') return { code: 'missing', text: 'Türkçesi eksik', warn: true };
    if ((r.wg || {}).s === 'gone') return { code: 'gone', text: 'Silinmiş', warn: true };
    if ((r.wg || {}).err) return { code: 'err', text: 'Gönderilemedi', warn: true };
    return { code: 'wait', text: 'Sırada', warn: false };
  }

  function fitsFilter(r, flt, garden) {
    if (!flt || flt === 'all') return true;
    if (flt === 'missing') return lacks(r);
    if (flt === 'wait') return !there(r) && (r.wg || {}).s !== 'gone' && !lacks(r);
    if (flt === 'there') return there(r);
    if (flt === 'settled') return there(r) && Z.gardenLevel(garden, r.w, r.cls) === 2;
    if (flt === 'met') return (r.met || 0) > 0;
    if (flt === 'm' || flt === 'f' || flt === 'n') return Z.genders(r.cls).includes(flt);
    return (r.cls || '')[0] === flt;
  }

  const TAB_DEFS = [
    ['all', 'Hepsi'], ['missing', 'Türkçesi eksik'], ['wait', 'Sırada'], ['there', 'Wortgarten’da'], ['settled', 'Oturmuş'],
    ['m', 'der'], ['f', 'die'], ['n', 'das'], ['v', 'Fiil'], ['a', 'Sıfat'], ['h', 'Kalıp'], ['met', 'Tekrar duyulan']
  ];

  function filterTabs(all, garden) {
    if (!all.length) return [];
    const out = [];
    for (const [id, label] of TAB_DEFS) {
      const cnt = id === 'all' ? all.length : all.filter(r => fitsFilter(r, id, garden)).length;
      if (id === 'all' || cnt > 0) out.push([id, label, cnt]);
    }
    return out;
  }

  function foldRecord(r) {
    if (r._qf != null) return r._qf;
    const w = Z.fold(r.w), tr = Z.fold(r.tr || r.made || ''), note = Z.fold(r.note || '');
    const forms = (r.pl || []).concat(r.v || []).filter(Boolean).map(Z.fold);
    return r._qf = { w, tr, note, forms };
  }

  function filterWords(all, { flt = 'all', q = '', sort = 'new', garden = null } = {}) {
    const clean = Z.fold(String(q || '').trim().replace(/^(der|die|das|sich)\s+/i, ''));
    const list = all.filter(r => {
      if (!fitsFilter(r, flt, garden)) return false;
      if (!clean) return true;
      const f = foldRecord(r);
      return f.w.includes(clean) || f.tr.includes(clean) || f.note.includes(clean) || f.forms.some(x => x.startsWith(clean));
    });
    const cmp = (SORT[sort] || SORT.new)[1];
    return list.sort(clean ? (a, b) => (foldRecord(b).w.startsWith(clean) - foldRecord(a).w.startsWith(clean)) || cmp(a, b) : cmp);
  }

  function dayLabel(ms, nowMs = Date.now()) {
    const d = new Date(ms || 0), now = new Date(nowMs);
    const key = Z.day(d), today = Z.day(now);
    if (key === today) return ['d:' + key, 'Bugün'];
    const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    if (key === Z.day(yest)) return ['d:' + key, 'Dün'];
    return ['d:' + key, d.getFullYear() === now.getFullYear() ? DAY_SHORT.format(d) : DAY_FULL.format(d)];
  }

  function letterLabel(word) {
    const ch = String(word || '').trim().charAt(0);
    if (!ch) return ['l:#', '#'];
    const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleUpperCase('de');
    return /^[A-Z]$/.test(base) ? ['l:' + base, base] : ['l:#', '#'];
  }

  /** Groups an already-sorted word list by day (sort='new') or by initial letter (sort='az'). */
  function groupWords(list, sort, nowMs = Date.now()) {
    if (!list.length) return [];
    if (sort !== 'new' && sort !== 'az') return [{ id: 'all', label: '', items: list }];
    const out = [], map = new Map();
    for (const r of list) {
      const [id, label] = sort === 'new' ? dayLabel(r.at, nowMs) : letterLabel(r.w);
      let g = map.get(id);
      if (!g) { g = { id, label, items: [] }; map.set(id, g); out.push(g); }
      g.items.push(r);
    }
    return out;
  }

  /** Shift-click range selection across visible keys. Mutates and returns picked Set. */
  function selectRange(visibleKeys, picked, anchorKey, targetKey) {
    const a = visibleKeys.indexOf(anchorKey), b = visibleKeys.indexOf(targetKey);
    if (a < 0 || b < 0) {
      if (picked.has(targetKey)) picked.delete(targetKey); else picked.add(targetKey);
      return picked;
    }
    const [lo, hi] = a < b ? [a, b] : [b, a];
    const add = !picked.has(targetKey) || a !== b;
    for (let i = lo; i <= hi; i++) {
      if (add) picked.add(visibleKeys[i]); else picked.delete(visibleKeys[i]);
    }
    return picked;
  }

  function wordEdit(r, tr, note) {
    const p = {}, before = {};
    // A displayed compound guess is not a translation until the user confirms it.
    for (const [key, value] of Object.entries({ tr: tr.trim(), note: note.trim() })) {
      const original = r[key] || '';
      if (value !== original.trim()) { p[key] = value; before[key] = original; }
    }
    return { key: r.k, p, before };
  }
  Z.wordsUtil = { ofN, wordState, fitsFilter, filterTabs, filterWords, groupWords, selectRange, dayLabel, letterLabel, wordEdit };

  Z.viewWords = async function (app) {
    let all, wg, garden, vids, flt = 'all', sort = 'new', seq = 0, openKey = '', flow = false, typing = () => false, look = 'list';
    let picking = false, anchorKey = '', arrived = false;
    const picked = new Set();
    try {
      const v = localStorage.replikView || localStorage.zeileView;
      if (v === 'gallery' || v === 'scenes') look = 'gallery';
    } catch {}
    let pics = {};
    const pendingPics = new Set();
    let curList = [], rendered = 0, lastGrpId = '', lastGrpContainer = null, io = null, picTurn = 0;
    const rowMap = new Map();

    const load = async () => {
      const r = await Promise.all([Z.send('words'), Z.send('wortgarten'), Z.send('garden', {}), Z.send('today')]);
      all = r[0]; wg = r[1]; garden = r[2].garden; vids = r[3].vids; pics = {};
      pendingPics.clear();
      const valid = new Set(all.map(x => x.k));
      for (const k of [...picked]) if (!valid.has(k)) picked.delete(k);
    };
    await load();

    const downloadBlob = (text, name, type) => {
      const url = URL.createObjectURL(new Blob([text], { type }));
      h('a', { href: url, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 6e4);
      app.toast('İndiriliyor: ' + name, 'Kopyala', () => navigator.clipboard.writeText(text).then(() => app.toast('Kopyalandı.'), app.fail));
    };

    const openPrintable = () => {
      const chosen = picking && picked.size ? all.filter(r => picked.has(r.k)) : hits();
      const list = chosen.length ? chosen : all;
      if (!list.length) return app.toast('Yazdırılacak kelime yok.');
      const sub = picking && picked.size ? `${list.length} seçili kelime` : `${list.length} kelime`;
      const html = Z.printableHTML(list, sub);
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
      // With 'noopener' window.open always answers null, so a blocked tab could not be told apart.
      const win = window.open(url, '_blank');
      if (win) win.opener = null;
      if (!win) {
        h('a', { href: url, download: `replik-kelimeler-${Z.day()}.html` }).click();
        app.toast('Yazdırılabilir sayfa indiriliyor.');
      } else {
        app.toast(`Yazdırılabilir sayfa açıldı (${list.length} kelime).`);
      }
      setTimeout(() => URL.revokeObjectURL(url), 300000);
    };

    const headSlot = h('div.w-head');
    const searchBox = Z.part.search({
      placeholder: 'Kelime ara',
      label: 'Kelime ara',
      key: '/',
      wait: 30,
      on: () => { draw(); }
    });
    const field = searchBox.input;
    const sortPick = Z.part.pick({
      options: Object.entries(SORT).map(([k, [t]]) => [k, t]),
      value: sort,
      label: 'Sırala',
      on: v => { sort = v; draw(); }
    });

    const viewBtns = [
      ['list', 'Liste', 'page'],
      ['gallery', 'Galeri', 'film']
    ].map(([id, text, ic]) => h('button.w-vbtn', {
      type: 'button', 'aria-pressed': String(look === id), 'aria-label': text + ' görünümü', title: text,
      data: { v: id },
      on: { click: () => setLook(id) }
    }, Z.icon(ic, 16), h('span', null, text)));
    const viewSwitch = h('div.w-view', { role: 'group', 'aria-label': 'Görünüm' }, viewBtns);
    function setLook(v) {
      if (look === v) return;
      look = v; flow = false;
      try { localStorage.replikView = v; } catch {}
      for (const b of viewBtns) b.setAttribute('aria-pressed', String(b.dataset.v === look));
      draw();
    }

    const moreMenu = Z.part.menu('Diğer işlemler', () => [
      { label: picking ? 'Seçimi bitir' : 'Seç', icon: 'check', off: !all.length, on: () => togglePickMode() },
      { label: 'CSV indir', icon: 'download', off: !all.length, on: () => app.download('csv').catch(app.fail) },
      { label: 'Anki için indir', icon: 'download', off: !all.length, on: () => app.download('anki').catch(app.fail) },
      { label: 'Wortgarten dosyası', icon: 'download', off: !all.length, on: () => app.download('wortgarten').catch(app.fail) },
      { label: 'Yazdır…', icon: 'page', off: !all.length, on: openPrintable }
    ], { icon: 'more' });

    const controlRow = h('div.w-bar', null, searchBox, sortPick, viewSwitch, moreMenu);
    const railSlot = h('div.w-rail');
    const stickyBar = h('div.w-sticky', null, controlRow, railSlot);
    const dictTop = h('section.w-dict', { hidden: true });
    const body = h('div.w-body');
    const foot = h('div.w-more-foot');
    const sentinel = h('div.w-sentinel', { 'aria-hidden': 'true' });

    const bulkBar = h('div.bulkbar', { role: 'region', 'aria-label': 'Toplu işlemler', hidden: true });
    document.body.append(bulkBar);

    function hits() {
      return filterWords(all, { flt, q: field.value, sort, garden });
    }

    /* ---------- Bulk selection mode ---------- */
    function drawBulkBar() {
      if (!picking) { bulkBar.hidden = true; return; }
      const n = picked.size;
      const visible = curList;
      const allVisiblePicked = visible.length > 0 && visible.every(r => picked.has(r.k));
      const chosen = () => visible.filter(r => picked.has(r.k)).concat(all.filter(r => picked.has(r.k) && !visible.includes(r)));

      bulkBar.hidden = false;
      bulkBar.replaceChildren(...[
        h('span.bulk-info', null, n ? `${n} kelime seçildi` : 'Kelime seç'),
        visible.length ? h('button.act.bare.small', { type: 'button', on: { click: () => {
          if (allVisiblePicked) picked.clear(); else for (const r of visible) picked.add(r.k);
          syncPickVisuals(); drawBulkBar();
        } } }, allVisiblePicked ? 'Temizle' : `Tümünü seç (${visible.length})`) : null,
        h('span.bulk-sep', { 'aria-hidden': 'true' }),
        h('button.act.small', { type: 'button', disabled: !n, on: { click: () => {
          const list = chosen(); if (!list.length) return;
          downloadBlob(Z.toCSV(list), 'replik-secili-kelimeler.csv', 'text/csv');
        } } }, 'CSV'),
        h('button.act.small', { type: 'button', disabled: !n, on: { click: () => {
          const list = chosen(); if (!list.length) return;
          downloadBlob(Z.toAnki(list), 'replik-secili-anki.txt', 'text/plain');
        } } }, 'Anki'),
        h('button.act.small', { type: 'button', disabled: !n, on: { click: openPrintable } }, 'Yazdır'),
        h('button.act.bare.small.danger', { type: 'button', disabled: !n, on: { click: async () => {
          const keys = [...picked];
          if (!keys.length) return;
          try {
            const recs = [];
            for (const key of keys) {
              const rec = await app.send('unsave', { key });
              if (rec) recs.push(rec);
            }
            const goneSet = new Set(keys);
            all = all.filter(r => !goneSet.has(r.k));
            picked.clear();
            draw();
            app.count().catch(() => {});
            app.toast(`${keys.length} kelime listeden kaldırıldı.`, 'Geri al', async () => {
              try {
                for (const rec of recs) await app.send('restore', { rec });
                await reload(); app.count().catch(() => {});
              } catch (e) { app.fail(e); }
            });
          } catch (e) { app.fail(e); }
        } } }, 'Kaldır'),
        h('button.act.bare.small', { type: 'button', on: { click: () => togglePickMode(false) } }, 'Vazgeç')
      ].filter(Boolean));
    }

    function syncPickVisuals() {
      body.classList.toggle('pick-mode', picking);
      for (const el of body.querySelectorAll('[data-key]')) {
        const k = el.dataset.key, isOn = picking && picked.has(k);
        el.classList.toggle('picked', isOn);
        const btn = el.querySelector('.w-row, .w-card');
        if (btn) {
          if (picking) btn.setAttribute('aria-pressed', String(isOn));
          else btn.removeAttribute('aria-pressed');
        }
        const mark = el.querySelector('.pick-mark, .chk-box');
        if (picking && !mark) {
          if (el.classList.contains('w-gitem')) {
            const pic = el.querySelector('.w-gpic');
            if (pic) pic.append(h('span.pick-mark', { 'aria-hidden': 'true' }, Z.icon('check', 13)));
          } else {
            const row = el.querySelector('.w-row');
            if (row) row.prepend(h('span.chk-box', { 'aria-hidden': 'true' }, Z.icon('check', 12)));
          }
        } else if (!picking && mark) {
          mark.remove();
        }
      }
    }

    function togglePickMode(force) {
      const next = force != null ? !!force : !picking;
      if (next === picking) return;
      picking = next;
      if (!picking) { picked.clear(); anchorKey = ''; }
      else closeOpen();
      syncPickVisuals();
      drawBulkBar();
    }

    body.addEventListener('click', e => {
      if (!picking) return;
      const el = e.target.closest('[data-key]');
      if (!el || !body.contains(el)) return;
      e.preventDefault(); e.stopPropagation();
      const k = el.dataset.key;
      if (e.shiftKey && anchorKey) {
        selectRange(curList.map(x => x.k), picked, anchorKey, k);
      } else {
        if (picked.has(k)) picked.delete(k); else picked.add(k);
      }
      anchorKey = k;
      syncPickVisuals();
      drawBulkBar();
    }, true);

    const usableSrc = s => !!s && (navigator.onLine !== false || !/^https?:/i.test(s));
    function sceneSources(r, small) {
      return Z.scene(r, pics[r.k] || '', vids, small).list.filter(usableSrc);
    }

    /* A mark is for the exception: "there" is the rule in a synced list, "waiting" is the rule in one that never synced. */
    function stateMark(r) {
      const s = wordState(r, wg, garden);
      if (s.code === 'there' || (s.code === 'wait' && (!arrived || flt === 'wait'))) return null;
      if (s.code === 'settled') return h('span.w-mark.is-ok', null, Z.icon('check', 12), s.text);
      if (s.code === 'missing' || s.code === 'err') return h('span.w-mark.is-warn', null, h('i.w-dot', { 'aria-hidden': 'true' }), s.text);
      if (s.code === 'gone') return h('span.w-mark.is-gone', null, s.text);
      return h('span.w-mark', null, s.text);
    }

    function closeOpen(restoreFocus = false) {
      const prevKey = openKey;
      openKey = '';
      for (const d of body.querySelectorAll('.w-detail')) d.remove();
      for (const e of body.querySelectorAll('.w-entry.is-open, .w-gitem.is-open')) e.classList.remove('is-open');
      for (const b of body.querySelectorAll('[aria-expanded="true"]')) b.setAttribute('aria-expanded', 'false');
      if (restoreFocus && prevKey) {
        const entry = rowMap.get(prevKey);
        const btn = entry && entry.el.querySelector('.w-row, .w-card');
        if (btn) btn.focus({ preventScroll: true });
      }
    }

    function putWord(r, nextRec) {
      const i = all.findIndex(x => x.k === r.k);
      if (nextRec) {
        delete nextRec._qf;
        if (i < 0) all.push(nextRec); else all[i] = nextRec;
      } else if (i >= 0) {
        all.splice(i, 1);
      }
    }

    function updateOne(r) {
      headDraw();
      railDraw();
      const entry = rowMap.get(r.k);
      if (!entry || !entry.el.isConnected) return draw();
      if (!fitsFilter(r, flt, garden)) return draw();
      const wasOpen = openKey === r.k;
      const hadFocus = entry.el.contains(document.activeElement);
      const nextSiblingDetail = entry.el.nextElementSibling && entry.el.nextElementSibling.dataset.detailFor === r.k ? entry.el.nextElementSibling : null;
      if (nextSiblingDetail) nextSiblingDetail.remove();
      const fresh = look === 'list' ? buildListEntry(r) : buildGalleryCard(r);
      entry.el.replaceWith(fresh);
      rowMap.set(r.k, { el: fresh, r });
      if (wasOpen && fresh.expand) fresh.expand();
      if (hadFocus) {
        const btn = fresh.querySelector('.w-row, .w-card');
        if (btn) btn.focus({ preventScroll: true });
      }
      if (picking) syncPickVisuals();
      drawBulkBar();
    }

    function buildDetail(r) {
      const wait = (r.wg || {}).s === 'wait';
      const missingTr = wait && !r.tr;
      const act = (kids, f, cls = '.bare') => h('button.act' + cls, { type: 'button', on: { click: async e => { try { await f(e); } catch (x) { app.fail(x); } } } }, kids);
      const send = async () => {
        const x = await app.send('send', { key: r.k });
        wg = x.wg;
        if (x.rec) { putWord(r, x.rec); r = x.rec; }
        app.count(wg).catch(() => {});
        updateOne(r);
        if (x.rec && x.rec.wg.s === 'wait') app.toast(Z.transfer(x.rec, wg).text);
      };

      const ex0 = r.ex && r.ex[0] || null;
      const exUrl = ex0 && Z.exampleLink(ex0) || '';
      const srcs = sceneSources(r, false);
      let picEl = null;
      if (srcs.length) {
        const box = h('span.w-dpic-box');
        const img = Z.picture(srcs, true, () => { if (picEl && picEl.isConnected) picEl.remove(); });
        if (img) {
          box.append(img);
          if (ex0 && ex0.t != null && /[?&]v=/.test(ex0.url || '')) box.append(h('small', null, Z.clock(ex0.t)));
          picEl = exUrl
            ? h('a.w-dpic', { href: exUrl, target: '_blank', rel: 'noopener noreferrer', title: 'Sahneyi aç' }, box)
            : h('div.w-dpic', null, box);
        }
      }

      const exList = r.ex || [];
      const extraEx = exList.slice(1);
      const sceneBlock = (picEl || exList.length) ? h('div.w-dscene' + (picEl ? '.has-pic' : ''), null,
        picEl,
        exList.length ? h('div.w-dsent', null,
          h('p.w-dde', { lang: 'de' }, app.marked(ex0)),
          ex0.tr ? h('p.w-dtr', { lang: 'tr' }, ex0.tr) : null,
          ex0.title || exUrl ? h('p.w-dsrc', null,
            exUrl ? h('a', { href: exUrl, target: '_blank', rel: 'noopener noreferrer' }, (ex0.title || 'Kaynak') + (ex0.t != null && /[?&]v=/.test(ex0.url || '') ? ' · ' + Z.clock(ex0.t) : ''))
              : ex0.title) : null,
          extraEx.length ? h('ul.w-dmore-ex', null, extraEx.map(x => {
            const u = Z.exampleLink(x);
            return h('li', null,
              h('span', { lang: 'de' }, app.marked(x)),
              x.tr ? h('span.dim.sub1', { lang: 'tr' }, x.tr) : null,
              u ? h('span.sub1', null, h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, (x.title || 'Kaynak') + (x.t != null && /[?&]v=/.test(x.url || '') ? ' · ' + Z.clock(x.t) : ''))) : null);
          })) : null) : null) : null;

      const t = Z.transfer(r, wg), forms = Z.forms(r), pos = Z.POS[(r.cls || '')[0]] || '';
      const lastUrl = r.last && r.last.url && Z.exampleLink(r.last);
      const showForms = look === 'gallery' && forms && !forms.endsWith(' ' + r.w);
      const metaBits = [
        pos ? h('span', null, pos) : null,
        showForms ? h('span', { lang: 'de' }, forms) : null,
        r.met ? h('span', null, `${r.met} kez daha duydun`,
          r.last ? [' · son: ', lastUrl ? h('a', { href: lastUrl, target: '_blank', rel: 'noopener noreferrer' }, (r.last.title || 'Sahne') + (r.last.t ? ', ' + Z.clock(r.last.t) : '')) : (r.last.title || '')] : null) : null
      ].filter(Boolean);
      const metaLine = metaBits.length ? h('p.w-dmeta', null, metaBits.flatMap((el, i) => i ? [' · ', el] : [el])) : null;

      const transferRow = t.act && t.act !== 'meaning' ? h('div.w-dstatus', null,
        h('span.dim', null, t.text),
        t.act === 'again' ? act('Yeniden ekle', async () => { const up = await app.send('again', { key: r.k }); putWord(r, up); r = up; await send(); }, '')
          : t.act === 'connect' ? h('a.act', { href: '#ayarlar' }, 'Bağlan')
          : t.act === 'retry' ? act('Şimdi gönder', send, '') : null) : null;

      const tr = h('input.in1', { type: 'text', lang: 'tr', value: r.tr || r.made || '', placeholder: 'Türkçe anlamını yaz', maxLength: 300 });
      const note = h('textarea.in2.w-dnote', { value: r.note || '', placeholder: 'Kendi notun…', rows: 2 });
      const saveBtn = h('button.act' + (missingTr ? '.main' : ''), {
        type: 'button',
        on: { click: () => Z.part.busy(saveBtn, () => save().catch(app.fail)) }
      }, wait ? (flow && all.filter(lacks).length > 1 ? 'Kaydet, sıradakine geç' : missingTr ? 'Kaydet ve gönder' : 'Kaydet') : 'Kaydet');

      const save = async () => {
        const val = tr.value.trim();
        if (wait && !val) { tr.focus(); throw new Error('Türkçe anlamı boş kalamaz.'); }
        const up = await app.send('patch', wordEdit(r, val, note.value));
        putWord(r, up); r = up;
        if (wait) {
          const nextMiss = flow && all.find(y => lacks(y) && y.k !== r.k);
          await send();
          if (nextMiss) open(nextMiss);
          else if (flow) { flow = false; app.toast('Hepsinin Türkçesi tamam.'); }
          else app.toast('Kaydedildi.');
        } else {
          app.toast('Kaydedildi.');
          updateOne(r);
        }
      };
      tr.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); save().catch(app.fail); } });
      const now = () => tr.value + '\n' + note.value, was = now();
      typing = () => note.isConnected && (now() !== was || [tr, note].includes(document.activeElement));
      if (missingTr && flow) setTimeout(() => tr.focus({ preventScroll: true }));

      const copyText = () => {
        const head = (r.rx === 2 ? 'sich ' : '') + Z.withArticle(r.w, r.cls);
        const lines = [head + (r.tr || r.made ? ' — ' + (r.tr || r.made) : '')];
        if (ex0 && ex0.de) lines.push(ex0.de);
        if (ex0 && ex0.tr) lines.push(ex0.tr);
        return navigator.clipboard.writeText(lines.join('\n')).then(() => app.toast('Kopyalandı.'));
      };

      return h('div.w-detail', {
        data: { detailFor: r.k },
        on: { keydown: e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeOpen(true); } } }
      },
        sceneBlock,
        metaLine,
        transferRow,
        h('div.w-dedit', null,
          h('label', null,
            r.made && !r.tr ? 'Türkçesi (parçalarından kuruldu, kontrol et)' : 'Türkçesi',
            tr,
            !r.tr && r.en ? h('small.dim', { lang: 'en' }, 'İngilizcesi: ' + r.en) : null),
          h('label', null, 'Not', note)),
        h('div.w-dacts', null,
          saveBtn,
          exUrl ? h('a.act.bare', { href: exUrl, target: '_blank', rel: 'noopener noreferrer' }, Z.icon('play', 15), 'Sahneyi aç') : null,
          act([Z.icon('speak', 15), 'Dinle'], () => Z.speak((r.rx === 2 ? 'sich ' : '') + Z.withArticle(r.w, r.cls), app.S)),
          act([Z.icon('copy', 15), 'Kopyala'], copyText),
          act([Z.icon('book', 15), 'Sözlük kartı'], e => app.word(r, e.currentTarget.getBoundingClientRect())),
          h('span.sp'),
          act([Z.icon('trash', 15), 'Kaldır'], async () => {
            const rec = await app.send('unsave', { key: r.k });
            putWord(r, null); openKey = ''; draw(); app.count().catch(() => {});
            app.toast(there(r) ? `${r.w} listeden kalktı; Wortgarten’daki kart duruyor.` : `${r.w} listeden kalktı.`, 'Geri al', async () => {
              try { await app.send('restore', { rec }); await reload(); app.count().catch(() => {}); } catch (e) { app.fail(e); }
            });
          }, '.bare.danger')));
    }

    function buildListEntry(r) {
      const formsRaw = Z.forms(r);
      const forms = formsRaw && !formsRaw.endsWith(' ' + r.w) ? formsRaw : '';
      const meanText = r.tr || r.made || r.en || '—';
      const ex0 = r.ex && r.ex[0] && r.ex[0].de ? r.ex[0] : null;
      const srcs = sceneSources(r, true);
      let thumbWrap = null;
      if (srcs.length) {
        thumbWrap = h('span.w-thumb', { 'aria-hidden': 'true' });
        const img = Z.picture(srcs, true, () => { if (thumbWrap && thumbWrap.isConnected) thumbWrap.remove(); });
        if (img) thumbWrap.append(img); else thumbWrap = null;
      }

      const mainCol = h('span.w-main', null,
        h('span.w-top', null,
          h('span.w-hw', { lang: 'de' }, Z.title(r.w, r.cls, r.rx === 2)),
          forms ? h('span.w-forms', { lang: 'de' }, forms) : null,
          sort === 'met' && r.met ? h('span.w-forms', null, `${r.met} kez`) : null,
          stateMark(r)),
        h('span.w-tr' + (r.tr ? '' : '.is-dim'), { lang: r.tr || r.made ? 'tr' : 'en' }, meanText),
        ex0 ? h('span.w-ex', { lang: 'de' }, Z.around(ex0, 38, 62)) : null);

      const btn = h('button.w-row', {
        type: 'button', 'aria-expanded': 'false',
        on: { click: () => { flow = false; toggle(); } }
      }, mainCol, thumbWrap);

      const el = h('article.w-entry', { data: { key: r.k } }, btn);

      function toggle(force) {
        const was = el.classList.contains('is-open');
        if (force === was) return;
        closeOpen();
        if (was) return;
        openKey = r.k;
        el.classList.add('is-open');
        btn.setAttribute('aria-expanded', 'true');
        el.append(buildDetail(r));
      }
      el.expand = () => toggle(true);
      el.hydrate = () => {
        if (pics[r.k]) {
          const dImg = el.querySelector('.w-dpic-box img');
          if (dImg && dImg.src !== pics[r.k]) dImg.src = pics[r.k];
        }
        if (btn.querySelector('.w-thumb')) {
          if (pics[r.k]) {
            const img = btn.querySelector('.w-thumb img');
            if (img && img.src !== pics[r.k]) img.src = pics[r.k];
          }
          return;
        }
        const s = sceneSources(r, true);
        if (!s.length) return;
        const wrap = h('span.w-thumb', { 'aria-hidden': 'true' });
        const img = Z.picture(s, true, () => { if (wrap.isConnected) wrap.remove(); });
        if (img) { wrap.append(img); btn.append(wrap); }
      };
      return el;
    }

    function buildGalleryCard(r) {
      const ex0 = r.ex && r.ex[0] && r.ex[0].de ? r.ex[0] : null;
      const meanText = r.tr || r.made || r.en || '';
      const srcs = sceneSources(r, false);
      const plainEl = () => h('span.w-gplain', { lang: 'de' }, ex0 ? Z.around(ex0, 26, 40) : Z.icon('film', 24));
      const picBox = h('span.w-gpic', null);
      const setPic = list => {
        picBox.replaceChildren();
        const img = list.length ? Z.picture(list, true, () => { picBox.classList.add('is-plain'); picBox.replaceChildren(plainEl()); }) : null;
        if (img) { picBox.classList.remove('is-plain'); picBox.append(img); }
        else { picBox.classList.add('is-plain'); picBox.append(plainEl()); }
      };
      setPic(srcs);

      const btn = h('button.w-card', {
        type: 'button', 'aria-expanded': 'false',
        on: { click: () => { flow = false; toggle(); } }
      },
        picBox,
        h('span.w-ghw', { lang: 'de' }, Z.title(r.w, r.cls, r.rx === 2)),
        h('span.w-gtr' + (r.tr ? '' : '.is-warn'), { lang: r.tr || r.made || !meanText ? 'tr' : 'en' }, r.tr ? r.tr : meanText ? 'Türkçesi eksik · ' + meanText : 'Türkçesi eksik'));

      const el = h('div.w-gitem', { data: { key: r.k } }, btn);

      function toggle(force) {
        const was = el.classList.contains('is-open');
        if (force === was) return;
        closeOpen();
        if (was) return;
        openKey = r.k;
        el.classList.add('is-open');
        btn.setAttribute('aria-expanded', 'true');
        let after = el;
        while (after.nextElementSibling && after.nextElementSibling.offsetTop === el.offsetTop) after = after.nextElementSibling;
        after.after(buildDetail(r));
      }
      el.expand = () => toggle(true);
      el.hydrate = () => {
        if (pics[r.k]) {
          setPic(sceneSources(r, false));
          const detail = body.querySelector(`.w-detail[data-detail-for="${CSS.escape(r.k)}"] .w-dpic-box img`);
          if (detail && detail.src !== pics[r.k]) detail.src = pics[r.k];
        }
      };
      return el;
    }

    async function hydratePics(records) {
      const my = picTurn;
      const need = records.filter(r => !(r.k in pics) && !pendingPics.has(r.k));
      if (!need.length) return;
      for (const r of need) pendingPics.add(r.k);
      try {
        const got = await Z.pictures(need.map(r => 'sc:' + r.k));
        if (my !== picTurn) return;
        for (const r of need) {
          pics[r.k] = got['sc:' + r.k] || '';
          pendingPics.delete(r.k);
          const entry = rowMap.get(r.k);
          if (entry && entry.el.isConnected && entry.el.hydrate) entry.el.hydrate();
        }
      } catch {
        for (const r of need) pendingPics.delete(r.k);
      }
    }

    /** Dictionary lookup for searched words not in the user's list */
    async function lookup(savedHits) {
      const q = field.value.trim(), my = ++seq;
      if (q.length < 2) {
        dictTop.hidden = true;
        dictTop.replaceChildren();
        return;
      }
      const res = await Z.send('search', { q, limit: savedHits ? 8 : 30 });
      if (my !== seq) return;
      if (savedHits) body.after(dictTop); else body.before(dictTop); // the user's own words come first
      const mine = new Set(all.map(r => r.k));
      const rest = res.filter(x => !mine.has(Z.key(x.h[0], x.h[1])));
      if (!rest.length) {
        dictTop.hidden = true;
        dictTop.replaceChildren();
        if (!savedHits) {
          body.replaceChildren(Z.part.empty({
            icon: 'search',
            title: 'Sonuç bulunamadı',
            text: `“${q}” kayıtlı kelimelerinde ve sözlükte yok.`,
            act: h('button.act', { type: 'button', on: { click: () => { searchBox.set(''); flt = 'all'; draw(); field.focus(); } } }, 'Aramayı temizle')
          }));
        }
        return;
      }
      dictTop.hidden = false;
      dictTop.classList.toggle('is-primary', !savedHits);
      if (!savedHits) body.replaceChildren();
      const rows = rest.map(({ id, h: hd, s }, idx) => {
        const pos = Z.POS[hd[1][0]] || '';
        const meta = s === 'saved' ? 'Wortgarten’da' : s === 'known' ? 'Biliyorum' : pos;
        const hasHeadMain = all.some(lacks);
        const saveBtn = h('button.act' + (!savedHits && idx === 0 && !hasHeadMain ? '.main' : ''), {
          type: 'button',
          on: { click: e => {
            e.stopPropagation();
            Z.part.busy(saveBtn, async () => {
              try {
                const rec = await app.send('save', { id });
                putWord(rec, rec);
                app.count().catch(() => {});
                app.toast(`${rec.w} kaydedildi.`);
                draw();
              } catch (x) { app.fail(x); }
            });
          } }
        }, 'Kaydet');
        return h('div.w-drow', null,
          h('button.w-dmain', {
            type: 'button',
            on: { click: e => app.card.open({ id, form: hd[0], i: -1 }, e.currentTarget.getBoundingClientRect()) }
          },
            h('span.w-top', null,
              h('span.w-hw', { lang: 'de' }, Z.title(hd[0], hd[1])),
              meta ? h('span.w-mark', null, meta) : null),
            h('span.w-tr', null, hd[4] || '—')),
          saveBtn);
      });
      dictTop.replaceChildren(
        h('h2.w-grp', null, savedHits ? 'Sözlükte' : 'Sözlükte bulundu'),
        h('div.w-dlist', null, rows));
    }

    let railKey = '';
    function railDraw() {
      const items = filterTabs(all, garden);
      if (flt !== 'all' && !items.some(x => x[0] === flt)) flt = 'all';
      if (!items.length) {
        railSlot.hidden = true;
        railKey = '';
        return;
      }
      railSlot.hidden = false;
      const sig = items.map(x => x.join(':')).join('|');
      if (sig === railKey && railSlot.firstChild) {
        railSlot.firstChild.set(flt);
        return;
      }
      railKey = sig;
      const tabs = Z.part.tabs({
        items,
        value: flt,
        label: 'Kelime süzgeci',
        on: id => { flt = id; draw(); }
      });
      const btns = [...tabs.children];
      items.forEach(([id], i) => {
        if ((id === 'm' || id === 'f' || id === 'n') && btns[i]) btns[i].dataset.g = id;
      });
      railSlot.replaceChildren(tabs);
    }

    function headDraw() {
      const n = all.length, got = all.filter(there).length, miss = all.filter(lacks).length;
      const queued = all.filter(r => !there(r) && (r.wg || {}).s !== 'gone' && !lacks(r)).length;
      let lead;
      if (!n) {
        lead = 'Videolardan ve metinlerden kaydettiğin kelimeler sahnesiyle burada durur.';
      } else {
        const parts = [`${n.toLocaleString('tr')} kelime`];
        if (wg.ready && !wg.on && wg.ended) parts.push('Wortgarten oturumu kapanmış');
        else if (wg.ready && wg.on && got === n) parts.push(n === 1 ? 'Wortgarten’da' : 'hepsi Wortgarten’da');
        else if (queued && wg.ready) parts.push(`${ofN(queued)} Wortgarten sırasında`);
        if (miss) parts.push(`${miss.toLocaleString('tr')} eksik Türkçe`);
        lead = parts.join(' · ');
      }
      const action = miss ? h('button.act.main', {
        type: 'button',
        on: { click: () => { flow = true; open(all.filter(lacks).sort(SORT[sort][1])[0]); } }
      }, miss > 1 ? 'Türkçelerini yaz' : 'Türkçesini yaz') : null;
      headSlot.replaceChildren(Z.part.head({ title: 'Kelimeler', lead, kids: action }));
    }

    function appendChunk(count = CHUNK) {
      if (rendered >= curList.length) return;
      const slice = curList.slice(rendered, rendered + count);
      const isList = look === 'list';
      const groups = groupWords(slice, isList ? sort : 'flat');
      const frag = document.createDocumentFragment();
      for (const g of groups) {
        let container;
        if (g.id === lastGrpId && lastGrpContainer) {
          container = lastGrpContainer;
        } else {
          if (g.label) frag.append(h('h2.w-grp', null, g.label));
          container = h(isList ? 'div.w-list' : 'div.w-gal');
          frag.append(container);
          lastGrpId = g.id;
          lastGrpContainer = container;
        }
        for (const r of g.items) {
          const el = isList ? buildListEntry(r) : buildGalleryCard(r);
          rowMap.set(r.k, { el, r });
          container.append(el);
        }
      }
      body.append(frag);
      rendered += slice.length;
      if (picking) syncPickVisuals();
      hydratePics(slice);
      updateFoot();
    }

    function updateFoot() {
      const rem = curList.length - rendered;
      if (rem > 0) {
        foot.replaceChildren(sentinel, h('button.act.bare', { type: 'button', on: { click: () => appendChunk(CHUNK) } }, `Devamını göster (${rem})`));
        if (io) io.observe(sentinel);
      } else {
        if (io) io.unobserve(sentinel);
        foot.replaceChildren();
      }
    }

    if (globalThis.IntersectionObserver) {
      io = new IntersectionObserver(entries => {
        if (entries.some(e => e.isIntersecting) && rendered < curList.length) appendChunk(CHUNK);
      }, { rootMargin: '420px 0px' });
    }

    function draw() {
      picTurn++;
      arrived = all.some(there);
      const keep = openKey;
      railDraw();
      headDraw();
      if (!all.length && picking) togglePickMode(false);
      curList = hits();
      rendered = 0;
      lastGrpId = '';
      lastGrpContainer = null;
      rowMap.clear();
      openKey = '';
      body.className = 'w-body' + (picking ? ' pick-mode' : '');
      body.replaceChildren();
      foot.replaceChildren();

      const q = field.value.trim();
      if (!curList.length) {
        if (!all.length && !q) {
          body.replaceChildren(Z.part.empty({
            icon: 'bookmark',
            title: 'Henüz kelime yok',
            text: 'Bir videoda ya da metinde bilmediğin kelimeye tıkla, kaydet.'
          }));
        } else if (!q) {
          body.replaceChildren(Z.part.empty({
            icon: 'filter',
            text: 'Bu süzgeçte kelime yok.',
            act: h('button.act', { type: 'button', on: { click: () => { flt = 'all'; draw(); } } }, 'Tümünü göster')
          }));
        } else if (q.length < 2) {
          body.replaceChildren(Z.part.empty({
            icon: 'search',
            title: 'Sonuç bulunamadı',
            text: `“${q}” için kayıtlı kelimelerinde eşleşme yok.`
          }));
        }
      } else {
        appendChunk(CHUNK);
        if (keep && !picking) {
          const idx = curList.findIndex(x => x.k === keep);
          if (idx >= 0) {
            if (idx >= rendered) appendChunk(idx - rendered + 1);
            const entry = rowMap.get(keep);
            if (entry && entry.el.expand) entry.el.expand();
          }
        }
      }
      drawBulkBar();
      lookup(curList.length).catch(app.fail);
    }

    async function open(r) {
      if (picking) togglePickMode(false);
      let idx = hits().findIndex(x => x.k === r.k);
      if (idx < 0) { flt = 'all'; searchBox.set(''); }
      openKey = r.k;
      draw();
      idx = curList.findIndex(x => x.k === r.k);
      if (idx >= rendered) appendChunk(idx - rendered + 1);
      const entry = rowMap.get(r.k);
      if (entry) {
        if (entry.el.expand) entry.el.expand();
        entry.el.scrollIntoView({ block: 'center' });
      }
    }

    function stepFocus(dir) {
      if (!curList.length) return false;
      const active = document.activeElement;
      const curHost = active && active.closest && active.closest('[data-key]');
      const curKey = curHost && body.contains(curHost) ? curHost.dataset.key : openKey;
      const idx = curKey ? curList.findIndex(x => x.k === curKey) : (dir > 0 ? -1 : curList.length);
      const nextIdx = Math.max(0, Math.min(curList.length - 1, idx + dir));
      if (nextIdx === idx && curKey) return true;
      if (nextIdx >= rendered) appendChunk(nextIdx - rendered + CHUNK);
      const target = rowMap.get(curList[nextIdx].k);
      if (!target) return false;
      const wasOpen = !!openKey && !picking;
      if (wasOpen && target.el.expand) target.el.expand();
      const btn = target.el.querySelector('.w-row, .w-card');
      if (btn) {
        btn.focus({ preventScroll: true });
        btn.scrollIntoView({ block: 'nearest' });
      }
      return true;
    }

    const reload = async () => { await load(); draw(); };
    draw();
    return {
      nodes: [
        headSlot,
        stickyBar,
        dictTop,
        body,
        foot
      ],
      ready() {
        const q = app.searchQuery;
        app.searchQuery = '';
        if (q) { flt = 'all'; searchBox.set(q); draw(); }
        if (app.focusSearch) { app.focusSearch = false; field.focus(); }
      },
      leave() { if (io) io.disconnect(); bulkBar.remove(); },
      openRecord: open,
      changed: () => reload().catch(app.fail),
      stale: () => { if (!typing()) reload().catch(app.fail); },
      keys(e) {
        const inField = e.target && e.target.closest && e.target.closest('input, textarea, select');
        if (e.key === 'Escape') {
          if (picking) { e.preventDefault(); togglePickMode(false); return; }
          if (openKey) { e.preventDefault(); closeOpen(true); return; }
          return;
        }
        if (inField) return;
        if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !app.card.isOpen) {
          if (stepFocus(e.key === 'ArrowDown' ? 1 : -1)) e.preventDefault();
          return;
        }
        if (e.key === '/') { e.preventDefault(); field.focus(); field.select(); }
        else if (e.key.length === 1 && /[\p{L}]/u.test(e.key) && !app.card.isOpen) field.focus();
      }
    };
  };
  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
