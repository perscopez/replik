/* Replik: cinema stills, scene tiles, and the Sahneler film strip + listening bar. */
(function (Z) {
  'use strict';
  const h = Z.h;
  const WORD_RE = /[\p{L}\p{M}]+(?:[-’'][\p{L}\p{M}]+)*/gu;
  const BATCH = 24;

  /** {key: picture} for keys like 'sc:<word>', 'qs:<quote>' and 'pv:<video>' */
  Z.pictures = async function (keys) {
    const all = keys.length ? await browser.storage.local.get(keys).catch(() => ({})) : {};
    return Object.fromEntries(Object.entries(all).map(([k, r]) => [k, r && r.p || '']));
  };
  Z.frame = (id, name) => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/${name}.jpg`;
  /** True 16:9 YouTube frames only (never 4:3 hq1/2/3 which bake in black letterbox bars). */
  Z.frames = function (id, t, sec) {
    const n = sec ? Math.min(3, Math.max(1, Math.round((t || 0) / sec * 4))) : 1 + Math.floor((t || 0) / 20) % 3;
    return [Z.frame(id, 'hq720_' + n), Z.frame(id, 'mq' + n), Z.frame(id, 'hq720'), Z.frame(id, 'mqdefault')];
  };
  Z.videoId = url => (/^https:\/\/(?:www\.|m\.)?youtube\.com\/watch\?(?:.*&)?v=([\w-]{11})/.exec(url || '') || [])[1] || '';

  /** The first of several addresses that gives a real picture. It stays invisible until it is complete: a slow line
      would otherwise paint a narrow strip of it. Without any: `gone()`, or the box around it becomes `.plain`. */
  Z.picture = function (list, lazy, gone) {
    const usable = x => x && (navigator.onLine !== false || !/^https?:/i.test(x));
    const rest = list.filter(usable);
    if (!rest.length) return null;
    const next = e => {
      while (rest.length && !usable(rest[0])) rest.shift();
      if (rest.length) { e.target.src = rest.shift(); return; }
      if (gone) { e.target.remove(); gone(); } else { e.target.parentElement?.classList.add('plain'); e.target.remove(); }
    };
    return h('img.pic-wait', {
      loading: lazy ? 'lazy' : null,
      src: rest.shift(),
      alt: '',
      decoding: 'async',
      referrerPolicy: 'no-referrer',
      on: { error: next, load: e => { if (e.target.naturalWidth <= 120) next(e); else e.target.classList.replace('pic-wait', 'pic-in'); } }
    });
  };

  Z.around = function (x, before = 44, after = 52) {
    const at = Z.spot(x);
    if (!at) return [x.de.length > before + after ? x.de.slice(0, before + after).replace(/\s+\S*$/, '') + ' …' : x.de];
    const a = x.de.slice(0, at[0]), b = x.de.slice(at[1]);
    return [a.length > before ? '… ' + a.slice(-before).replace(/^\S*\s+/, '') : a, h('mark', null, x.de.slice(at[0], at[1])), b.length > after ? b.slice(0, after).replace(/\s+\S*$/, '') + ' …' : b];
  };

  /** Deterministic newest-first order with id as tie-breaker for same-millisecond saves. Pure, tested. */
  Z.sortQuotes = function (list) {
    return (Array.isArray(list) ? list : []).slice().sort((a, b) =>
      ((Number(b && b.at) || 0) - (Number(a && a.at) || 0)) || String(a && a.id || '').localeCompare(String(b && b.id || ''))
    );
  };

  /** Split a German sentence into alternating plain-text and tappable word segments. Pure, tested. */
  Z.splitGermanWords = function (text) {
    const s = String(text || ''), out = [];
    let last = 0;
    for (const m of s.matchAll(WORD_RE)) {
      if (m.index > last) out.push({ text: s.slice(last, m.index), word: false, start: last, end: m.index });
      out.push({ text: m[0], word: true, start: m.index, end: m.index + m[0].length });
      last = m.index + m[0].length;
    }
    if (last < s.length) out.push({ text: s.slice(last), word: false, start: last, end: s.length });
    return out;
  };

  Z.scene = function (r, pic, vids = [], small) {
    const x = r.ex.find(e => e.p) || r.ex[0] || null, id = Z.videoId(x && x.url), v = id && vids.find(y => y.id === id);
    const frames = id ? Z.frames(id, x.t, v && v.sec) : [];
    return { x, id, list: [pic, ...(small ? frames.slice(1) : frames)] };
  };

  Z.sceneTile = function (app, r, pic, vids) {
    const { x, list } = Z.scene(r, pic, vids), img = Z.picture(list, true), mean = r.tr || r.made || r.en, forms = x ? '' : Z.forms(r);
    const from = !img && x ? x.title || (/^https?:\/\/(?:www\.)?([^/]+)/.exec(x.url || '') || [])[1] : '';
    const g = Z.gender(r.cls) || '';
    return h('button.tile', { type: 'button', data: { key: r.k, ...(g ? { g } : {}) }, on: { click: e => app.word(r, e.currentTarget.getBoundingClientRect()).catch(app.fail) } },
      h('span.pic' + (img ? '' : '.plain'), null, img,
        h('span.cap1', { lang: 'de' }, x ? Z.around(x) : [Z.title(r.w, r.cls, r.rx === 2), forms ? h('small', null, forms) : null]), from ? h('span.from', null, from) : null),
      h('span.t', { lang: 'de' }, Z.title(r.w, r.cls, r.rx === 2)),
      h('span.dim.sub1' + (r.tr ? '' : '.todo'), { lang: r.tr || r.made || !mean ? 'tr' : 'en' }, r.tr ? r.tr : mean ? 'Türkçesi eksik · ' + mean : 'Türkçesi eksik'),
      r.met ? h('span.dim.sub1', null, `${r.met} kez daha duydun`) : null);
  };

  /* Lazy sentence analysis cache so tapping any German word opens the real dictionary card with zero upfront work. */
  const analysed = new Map();
  async function openWordFromQuote(app, q, pic, seg, btn) {
    const rect = btn.getBoundingClientRect();
    const text = String(q.de || '');
    let res = analysed.get(text);
    if (!res) {
      res = await Z.send('analyse', { lines: [text] }).catch(() => null);
      if (res) {
        analysed.set(text, res);
        if (analysed.size > 120) analysed.delete(analysed.keys().next().value);
      }
    }
    const line = res && res.lines && res.lines[0];
    if (line && res.heads) {
      const idx = line.findIndex(t => t.a <= seg.start && t.b >= seg.end || (t.a < seg.end && t.b > seg.start));
      const tok = idx >= 0 ? line[idx] : null;
      if (tok && tok.c && tok.c.length) {
        const req = Z.request(tok, res.heads, text, idx, line, () => ({ de: text, tr: q.tr || '', title: q.title || '', url: q.url || '', t: q.t }), () => pic || null);
        return app.card.open(req, rect);
      }
    }
    const hits = await Z.send('search', { q: seg.text, limit: 1 }).catch(() => []);
    if (hits && hits[0]) return app.card.open({ id: hits[0].id, form: seg.text, text, i: -1, ex: () => ({ de: text, tr: q.tr || '', title: q.title || '', url: q.url || '', t: q.t }) }, rect);
    app.toast(`“${seg.text}” sözlükte bulunamadı.`);
  }

  let cards = 0;

  /** One bookmarked German sentence card ("Sahneler"). Keeps exact signature for Bugün and other views. */
  Z.quoteCard = function (app, q, pic, vids, { onChange, onSpeak, shelf, onStage, staged = false } = {}) {
    const id = Z.videoId(q.url), v = id && (vids || []).find(y => y.id === id);
    const shots = [pic, ...(id ? Z.frames(id, q.t, v && v.sec) : [])];
    const r = shelf && Z.shelfMatch(shelf, { ...q, id });
    const url = r ? Z.okuLink(r.id) : shelf ? '' : Z.exampleLink(q);
    const card = h('article.qcard' + (staged ? '.is-stage' : ''), { data: { qid: q.id } });
    const said = 'sahne-' + (++cards);
    let editing = false;

    // a span, not a button: a button is a box of its own, so a full stop could wrap alone and a long word could not be hyphenated
    // the sentence is one Tab stop; left and right (Home, End) go from word to word
    const quoteNodes = () => {
      let first = true;
      return Z.splitGermanWords(q.de).map(seg => {
        if (!seg.word) return seg.text;
        const open = e => { e.preventDefault(); e.stopPropagation(); openWordFromQuote(app, q, pic, seg, e.currentTarget).catch(app.fail); };
        const keydown = e => {
          if (e.key === 'Enter' || e.key === ' ') return open(e);
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || e.metaKey || e.ctrlKey || e.altKey) return;
          e.preventDefault(); e.stopPropagation();
          const all = [...e.currentTarget.parentNode.querySelectorAll('.qword')], i = all.indexOf(e.currentTarget);
          all[e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowLeft' ? -1 : 1)))].focus();
        };
        const focus = e => { for (const w of e.currentTarget.parentNode.querySelectorAll('.qword')) w.tabIndex = w === e.currentTarget ? 0 : -1; };
        const tabindex = first ? '0' : '-1'; first = false;
        return h('span.qword', { role: 'button', tabindex, on: { click: open, keydown, focus } }, seg.text);
      });
    };

    // the keyboard goes into the note with the fields, and back to the card's menu when they close
    function edit(on) {
      editing = on; draw();
      card.querySelector(on ? '.qedit textarea' : '[aria-haspopup=menu]')?.focus({ preventScroll: true });
    }

    function draw() {
      const noteEl = editing ? (() => {
        const ta = h('textarea.in2', { 'aria-label': 'Sahne notu', value: q.note || '', placeholder: 'Bu sahneyle ilgili kısa bir not…', maxLength: 500 });
        const trIn = h('input.in1', { type: 'text', 'aria-label': 'Türkçe çeviri', lang: 'tr', value: q.tr || '', placeholder: 'Türkçe çeviri', maxLength: 400 });
        const save = async () => {
          try {
            const up = await app.send('patchQuote', { id: q.id, p: { note: ta.value.trim(), tr: trIn.value.trim() } });
            Object.assign(q, up);
            edit(false);
            app.toast('Sahne güncellendi.');
          } catch (e) { app.fail(e); }
        };
        return h('div.qedit', { on: { keydown: e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); edit(false); } } } }, trIn, ta, h('div.row1', null,
          h('button.act.main.small', { type: 'button', on: { click: save } }, 'Kaydet'),
          h('button.act.bare.small', { type: 'button', on: { click: () => edit(false) } }, 'Vazgeç')));
      })() : (q.note ? h('p.qnote', null, q.note) : null);

      const srcParts = [q.title || (q.url ? (/^https?:\/\/(?:www\.)?([^/]+)/.exec(q.url) || [])[1] : ''), q.channel && q.channel !== q.title ? q.channel : ''].filter(Boolean).join(' · ');
      const img = Z.picture(shots, true);
      const picEl = img
        ? (onStage
            ? h('button.qpic', { type: 'button', 'aria-describedby': said, 'aria-label': staged ? 'Sahneyi küçült' : 'Sahneyi büyüt', title: staged ? 'Küçült' : 'Büyüt', on: { click: () => onStage(q.id) } }, img, q.t != null && id ? h('span.at', null, Z.clock(q.t)) : null)
            : h('div.qpic', null, img, q.t != null && id ? h('span.at', null, Z.clock(q.t)) : null))
        : null;

      const moreMenu = Z.part.menu('Sahne seçenekleri', () => [
        { label: 'Kopyala', icon: 'copy', on: () => navigator.clipboard.writeText(q.de + (q.tr ? '\n' + q.tr : '')).then(() => app.toast('Replik kopyalandı.'), app.fail) },
        { label: editing ? 'Notu kapat' : (q.note ? 'Notu düzenle' : 'Not ekle'), icon: 'edit', on: () => edit(!editing) },
        onStage ? { label: staged ? 'Sahneyi küçült' : 'Sahneyi büyüt', icon: staged ? 'up' : 'down', on: () => onStage(q.id) } : null,
        { label: 'Kaldır', icon: 'trash', danger: true, on: async () => {
          try {
            const rec = await app.send('unsaveQuote', { id: q.id });
            if (onChange) onChange();
            app.toast('Replik kaldırıldı.', 'Geri al', async () => { try { await app.send('restoreQuote', { rec }); if (onChange) onChange(); } catch (e) { app.fail(e); } });
          } catch (e) { app.fail(e); }
        } }
      ], { cls: '.small' });
      // several scenes carry the same buttons: VoiceOver reads the line they belong to after the name
      moreMenu.setAttribute('aria-describedby', said);

      const bodyEl = h('div.qbody', null,
        h('blockquote' + (q.de.length > 140 ? '.is-long' : ''), { id: said, lang: 'de' }, ...quoteNodes()),
        q.tr && !editing ? h('p.qtr', { lang: 'tr' }, q.tr) : null,
        noteEl,
        srcParts ? h('div.qsrc', null, Z.icon(id ? 'film' : 'book', 14), h('span', null, srcParts)) : null);

      const footEl = h('div.qfoot', null,
        h('button.act.bare.small', { type: 'button', title: 'Dinle', 'aria-describedby': said, on: { click: () => onSpeak ? onSpeak(q) : Z.speak(q.de, app.S) } }, Z.icon('speak', 15), 'Dinle'),
        url ? h('a.act.bare.small', { href: url, target: r ? null : '_blank', rel: 'noopener noreferrer', title: r ? 'Kayıtlı metni oku' : 'Sahneyi aç', 'aria-describedby': said, 'aria-label': !r && q.t != null && id ? 'Sahneyi aç, ' + Z.clock(q.t) : null }, Z.icon(r ? 'book' : 'play', 14), r ? 'Metni oku' : q.t != null && id ? Z.clock(q.t) : 'Aç') : null,
        h('span.sp'),
        staged && onStage ? h('button.act.bare.small', { type: 'button', on: { click: () => onStage('') } }, 'Kapat') : null,
        moreMenu);

      if (staged) {
        card.replaceChildren(...[picEl, h('div.qstage-col', null, bodyEl, footEl)].filter(Boolean));
      } else {
        card.replaceChildren(...[picEl, bodyEl, footEl].filter(Boolean));
      }
    }
    draw();
    return card;
  };

  /** Dedicated Sahneler view: calm film strip, tappable words, stage, bottom listening dock, chunked 300-scene rendering. */
  Z.viewScenes = async function (app) {
    const SPEEDS = [0.75, 0.9, 1];
    const SHADOW_MS = 2200;
    const fmtRate = r => String(r).replace('.', ',') + '×';
    const srcName = x => (x && x.title || '').trim() || (x && x.url ? ((/^https?:\/\/(?:www\.)?([^/]+)/.exec(x.url) || [])[1] || '') : '');

    let words = [], quotes = [], vids = [], shelf = null;
    let tab = 'quotes', source = 'all', query = '', stageId = '';
    let qpics = {}, spics = {};
    let playlist = [], filteredQuotes = [], filteredWords = [];
    let renderedCount = 0, observer = null;
    let dockOpen = false, playing = false, phase = 'idle', repeatOne = false;
    let curIdx = 0, curId = '', curItem = null, playToken = 0, shadowTimer = 0;
    let rate = SPEEDS.reduce((best, r) => Math.abs(r - (app.S.rate || 0.9)) < Math.abs(best - (app.S.rate || 0.9)) ? r : best, 0.9);
    const cardMap = new Map();

    const load = async () => {
      const [w, q, t, texts] = await Promise.all([
        Z.send('words'),
        Z.send('quotes'),
        Z.send('today'),
        navigator.onLine === false ? Z.send('shelf').catch(() => []) : null
      ]);
      shelf = texts;
      words = (w || []).filter(r => r.ex && r.ex.length).sort((a, b) => (b.at || 0) - (a.at || 0) || String(a.k || '').localeCompare(String(b.k || '')));
      quotes = Z.sortQuotes(q || []);
      vids = t.vids || [];
      if (!quotes.length && words.length && tab === 'quotes' && !app.focusQuote) tab = 'scenes';
      const [qp, sp] = await Promise.all([
        Z.pictures(quotes.slice(0, BATCH).map(x => 'qs:' + x.id)),
        Z.pictures(words.slice(0, BATCH).map(x => 'sc:' + x.k))
      ]);
      qpics = qp;
      spics = sp;
    };
    await load();

    /* ---------- Header: Z.part.head with "Dinle" as primary button ---------- */
    const listenBtn = h('button.act.main', {
      type: 'button',
      on: {
        click: () => {
          if (tab !== 'quotes') { tab = 'quotes'; tabsCtl.set('quotes'); draw(); }
          if (!playlist.length) return;
          if (!dockOpen) { dockOpen = true; mountDock(); playAt(curIdx); }
          else if (playing) stop(true, true);
          else playAt(curIdx);
        }
      }
    }, Z.icon('play', 15), 'Dinle');

    const headEl = Z.part.head({ title: 'Sahneler', kids: [listenBtn] });
    headEl.classList.add('sc-head');

    /* ---------- ONE control row: search, tabs, source pick ---------- */
    const searchCtl = Z.part.search({
      placeholder: 'Sahnelerde ara',
      label: 'Sahnelerde ara',
      key: '/',
      on: text => { query = Z.fold(text.trim()); draw(); }
    });
    const tabsCtl = Z.part.tabs({
      items: [['quotes', 'Replikler', quotes.length], ['scenes', 'Kelimeler', words.length]],
      value: tab,
      label: 'Görünüm',
      small: true,
      on: v => { tab = v; stageId = ''; draw(); }
    });
    const pickSlot = h('span');
    const barEl = h('div.sc-bar', null, searchCtl, tabsCtl, pickSlot);
    const body = h('div');
    const padEl = h('div.sc-pad', { hidden: true });

    /* ---------- Bottom music-player listening dock ---------- */
    const dockFill = h('i.sc-dock-fill');
    const dockDe = h('p.sc-dock-de', { lang: 'de' });
    const dockTr = h('span.sc-dock-tr', { lang: 'tr' });
    const dockPos = h('span.sc-dock-pos');
    const dockPrev = h('button.act.bare.icon', { type: 'button', title: 'Önceki', 'aria-label': 'Önceki replik', on: { click: () => stepTrack(-1) } }, Z.icon('prev', 17));
    const dockPlay = h('button.act.main.icon', { type: 'button', title: 'Oynat', 'aria-label': 'Oynat veya duraklat', on: { click: () => playing ? stop(true, true) : playAt(curIdx) } }, Z.icon('play', 17));
    const dockNext = h('button.act.bare.icon', { type: 'button', title: 'Sonraki', 'aria-label': 'Sonraki replik', on: { click: () => stepTrack(1) } }, Z.icon('next', 17));
    const dockSpd = h('button.act.bare.small.sc-dock-spd', {
      type: 'button', title: 'Okuma hızı', 'aria-label': 'Okuma hızını değiştir',
      on: {
        click: () => {
          rate = SPEEDS[(SPEEDS.indexOf(rate) + 1) % SPEEDS.length];
          dockSpd.textContent = fmtRate(rate);
          if (playing) playCurrent();
        }
      }
    }, fmtRate(rate));
    const dockRep = h('button.act.bare.icon.small', {
      type: 'button', title: 'Bu cümleyi tekrarla', 'aria-label': 'Bu cümleyi tekrarla', 'aria-pressed': 'false',
      on: {
        click: () => {
          repeatOne = !repeatOne;
          dockRep.setAttribute('aria-pressed', String(repeatOne));
        }
      }
    }, Z.icon('repeat', 16));
    const dockClose = h('button.act.bare.icon.small', {
      type: 'button', title: 'Oturumu bitir', 'aria-label': 'Dinleme oturumunu bitir',
      on: { click: () => closeDock() }
    }, Z.icon('close', 16));

    const dockEl = h('aside.sc-dock', { 'aria-label': 'Sırayla dinle', hidden: true },
      h('div.sc-dock-prog', { 'aria-hidden': 'true' }, dockFill),
      h('div.sc-dock-in', null,
        h('div.sc-dock-text', null,
          dockDe,
          h('div.sc-dock-sub', null, dockTr, dockPos)),
        h('div.sc-dock-ctl', null, dockPrev, dockPlay, dockNext, dockSpd, dockRep, dockClose)));

    function mountDock() {
      if (dockOpen && !dockEl.isConnected) document.body.append(dockEl);
      if (!dockOpen && dockEl.isConnected) dockEl.remove();
      dockEl.hidden = !dockOpen;
      padEl.hidden = !dockOpen;
      syncDockUI(false);
    }

    function closeDock() {
      stop(false, false);
      dockOpen = false;
      mountDock();
    }

    function stepTrack(delta) {
      if (!playlist.length) return;
      const next = Math.max(0, Math.min(playlist.length - 1, curIdx + delta));
      playAt(next);
    }

    function syncDockUI(shouldScroll) {
      const total = playlist.length;
      const active = curItem || (total ? playlist[Math.max(0, Math.min(total - 1, curIdx))] : null);
      listenBtn.hidden = tab !== 'quotes' || !total;
      listenBtn.replaceChildren(Z.icon(playing ? 'pause' : 'play', 15), playing ? 'Duraklat' : 'Dinle');

      if (!dockOpen) return;
      dockPlay.replaceChildren(Z.icon(playing ? 'pause' : 'play', 17));
      dockPlay.title = playing ? 'Duraklat' : 'Dinle';
      dockPlay.setAttribute('aria-label', playing ? 'Duraklat' : 'Dinle');
      dockPrev.disabled = !total || curIdx <= 0;
      dockNext.disabled = !total || curIdx >= total - 1;
      dockSpd.textContent = fmtRate(rate);
      dockRep.setAttribute('aria-pressed', String(repeatOne));

      if (active) {
        dockDe.textContent = active.de || '';
        const idxInList = playlist.findIndex(x => x.id === active.id);
        dockTr.textContent = phase === 'echo'
          ? 'Tekrar sırası…'
          : (active.tr || srcName(active) || 'Sırayla dinle');
        dockPos.textContent = idxInList >= 0 ? `${idxInList + 1} / ${total}` : (total ? `– / ${total}` : '');
      } else {
        dockDe.textContent = 'Dinlenecek replik yok';
        dockTr.textContent = '';
        dockPos.textContent = '';
      }

      dockFill.classList.remove('is-echo');
      if (playing && phase === 'echo') {
        void dockFill.offsetWidth;
        dockFill.classList.add('is-echo');
      } else {
        const pct = total ? ((curIdx + 1) / total * 100) : 0;
        dockFill.style.width = pct.toFixed(1) + '%';
      }

      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      for (const [id, card] of cardMap) {
        const on = dockOpen && id === curId;
        card.classList.toggle('is-playing', on);
        if (shouldScroll && on) card.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
      }
    }

    function stop(keepPos = false, keepDock = false) {
      playToken++;
      clearTimeout(shadowTimer);
      shadowTimer = 0;
      if (globalThis.speechSynthesis) try { speechSynthesis.cancel(); } catch {}
      playing = false;
      phase = 'idle';
      if (!keepPos) { curIdx = 0; curId = ''; curItem = null; }
      if (!keepDock) { dockOpen = false; dockEl.hidden = true; padEl.hidden = true; if (dockEl.isConnected) dockEl.remove(); }
      syncDockUI(false);
    }

    function playCurrent() {
      if (!curItem) return stop(false, true);
      if (!globalThis.speechSynthesis) return app.toast('Bu tarayıcıda sesli okuma desteklenmiyor.');
      playToken++;
      const my = playToken;
      clearTimeout(shadowTimer);
      shadowTimer = 0;
      try { speechSynthesis.cancel(); } catch {}
      playing = true;
      phase = 'speaking';
      dockOpen = true;
      mountDock();
      ensureRendered(curItem.id);
      syncDockUI(true);

      const u = Z.utterance(curItem.de, { ...app.S, rate });
      u.onend = () => {
        if (my !== playToken) return;
        phase = 'echo';
        syncDockUI(false);
        shadowTimer = setTimeout(() => {
          if (my !== playToken) return;
          if (repeatOne) return playCurrent();
          const idx = playlist.findIndex(x => x.id === curId);
          const next = idx >= 0 ? idx + 1 : curIdx;
          if (next < playlist.length) playAt(next);
          else { stop(false, true); app.toast('Dinleme oturumu tamamlandı.'); }
        }, SHADOW_MS);
      };
      u.onerror = e => {
        if (my !== playToken) return;
        if (e && (e.error === 'canceled' || e.error === 'interrupted')) return;
        stop(true, true);
        app.toast('Sesli okuma başlatılamadı.');
      };
      speechSynthesis.speak(u);
    }

    function playAt(idx) {
      if (!playlist.length) return stop(false, dockOpen);
      curIdx = Math.max(0, Math.min(playlist.length - 1, idx));
      curItem = playlist[curIdx];
      curId = curItem.id;
      playCurrent();
    }

    function disconnectObserver() {
      if (observer) { observer.disconnect(); observer = null; }
    }

    function makeQuoteNode(x) {
      const c = Z.quoteCard(app, x, qpics['qs:' + x.id], vids, {
        onChange: reload,
        shelf,
        staged: stageId === x.id,
        onStage: id => { stageId = stageId === id ? '' : id; draw(); },
        onSpeak: item => {
          const i = playlist.findIndex(p => p.id === item.id);
          if (dockOpen && i >= 0) playAt(i);
          else Z.speak(item.de, { ...app.S, rate });
        }
      });
      if (dockOpen && x.id === curId) c.classList.add('is-playing');
      cardMap.set(x.id, c);
      return c;
    }

    async function appendChunk(gridEl, sentinelEl, list, isQuotes) {
      if (renderedCount >= list.length) { sentinelEl.remove(); disconnectObserver(); return; }
      const nextSlice = list.slice(renderedCount, renderedCount + BATCH);
      renderedCount += nextSlice.length;
      const missingKeys = nextSlice
        .map(x => isQuotes ? 'qs:' + x.id : 'sc:' + x.k)
        .filter(k => !(k in (isQuotes ? qpics : spics)));
      if (missingKeys.length) {
        const got = await Z.pictures(missingKeys);
        Object.assign(isQuotes ? qpics : spics, got);
      }
      const frag = document.createDocumentFragment();
      for (const x of nextSlice) {
        frag.append(isQuotes ? makeQuoteNode(x) : Z.sceneTile(app, x, spics['sc:' + x.k], vids));
      }
      gridEl.append(frag);
      if (renderedCount >= list.length) { sentinelEl.remove(); disconnectObserver(); }
    }

    function ensureRendered(id) {
      if (!id || cardMap.has(id) || tab !== 'quotes') return;
      const targetIdx = filteredQuotes.findIndex(x => x.id === id);
      if (targetIdx < 0) return;
      const gridEl = body.querySelector('.qgrid');
      if (!gridEl) return;
      const need = filteredQuotes.slice(renderedCount, targetIdx + 1);
      renderedCount = Math.max(renderedCount, targetIdx + 1);
      const frag = document.createDocumentFragment();
      for (const x of need) frag.append(makeQuoteNode(x));
      gridEl.append(frag);
    }

    function mountChunked(list, isQuotes) {
      disconnectObserver();
      renderedCount = 0;
      const gridEl = h(isQuotes ? 'div.qgrid' : 'div.tiles');
      const firstSlice = list.slice(0, BATCH);
      renderedCount = firstSlice.length;
      const frag = document.createDocumentFragment();
      for (const x of firstSlice) {
        frag.append(isQuotes ? makeQuoteNode(x) : Z.sceneTile(app, x, spics['sc:' + x.k], vids));
      }
      gridEl.append(frag);

      if (renderedCount < list.length) {
        const moreBtn = h('button.act.bare', { type: 'button', on: { click: () => appendChunk(gridEl, sentinelEl, list, isQuotes) } }, `Daha fazla göster (${list.length - renderedCount})`);
        const sentinelEl = h('div.sc-more', null, moreBtn);
        body.replaceChildren(gridEl, sentinelEl);
        if (typeof IntersectionObserver === 'function') {
          observer = new IntersectionObserver(entries => {
            if (entries.some(e => e.isIntersecting)) {
              appendChunk(gridEl, sentinelEl, list, isQuotes).then(() => {
                if (renderedCount < list.length) moreBtn.textContent = `Daha fazla göster (${list.length - renderedCount})`;
              });
            }
          }, { rootMargin: '420px' });
          observer.observe(sentinelEl);
        }
      } else {
        body.replaceChildren(gridEl);
      }
    }

    function draw() {
      const sources = [...new Set([
        ...quotes.map(srcName),
        ...words.map(r => srcName(r.ex && r.ex[0]))
      ].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
      if (source !== 'all' && !sources.includes(source)) source = 'all';

      tabsCtl.count('quotes', quotes.length);
      tabsCtl.count('scenes', words.length);
      tabsCtl.hidden = !words.length && !quotes.length;

      if (sources.length > 1) {
        const pick = Z.part.pick({
          label: 'Kaynağa göre süz',
          value: source,
          options: [['all', 'Tüm kaynaklar'], ...sources.map(s => [s, s.slice(0, 44)])],
          on: v => { source = v; stageId = ''; draw(); }
        });
        pickSlot.replaceChildren(pick);
        pickSlot.hidden = false;
      } else {
        pickSlot.replaceChildren();
        pickSlot.hidden = true;
      }

      cardMap.clear();

      if (tab === 'quotes') {
        const list = quotes.filter(x => {
          if (source !== 'all' && srcName(x) !== source) return false;
          if (!query) return true;
          return Z.fold(x.de).includes(query) || Z.fold(x.tr).includes(query) || Z.fold(x.note).includes(query) || Z.fold(x.title).includes(query);
        });
        // Put staged scene first so it opens immediately in sight without disturbing playlist order
        const displayList = stageId && list.some(x => x.id === stageId)
          ? [list.find(x => x.id === stageId), ...list.filter(x => x.id !== stageId)]
          : list;
        filteredQuotes = displayList;
        playlist = list;
        if (curId) {
          const found = playlist.findIndex(x => x.id === curId);
          if (found >= 0) curIdx = found;
        }
        syncDockUI(false);

        if (!quotes.length) {
          disconnectObserver();
          body.replaceChildren(Z.part.empty({
            icon: 'film',
            title: 'Henüz kayıtlı sahne yok',
            text: 'Video izlerken sevdiğin bir cümlede B tuşuna bas ya da altyazı çubuğundan kaydet; karesi ve Türkçesiyle burada birikir.',
            act: [h('a.act.main', { href: '#kesfet' }, 'İzleyecek video bul')]
          }));
        } else if (!list.length) {
          disconnectObserver();
          body.replaceChildren(Z.part.empty({
            icon: 'search',
            title: 'Eşleşen sahne yok',
            text: 'Aramayı ya da kaynak süzgecini temizleyip tüm sahnelere dönebilirsin.',
            act: [h('button.act', { type: 'button', on: { click: () => { searchCtl.set(''); query = ''; source = 'all'; draw(); } } }, 'Süzgeci temizle')]
          }));
        } else {
          mountChunked(displayList, true);
        }
      } else {
        const list = words.filter(r => {
          const ex = r.ex[0] || {};
          if (source !== 'all' && srcName(ex) !== source) return false;
          if (!query) return true;
          return Z.fold(r.w).includes(query) || Z.fold(r.tr).includes(query) || Z.fold(ex.de).includes(query) || Z.fold(ex.title).includes(query);
        });
        filteredWords = list;
        syncDockUI(false);

        if (!list.length) {
          disconnectObserver();
          body.replaceChildren(Z.part.empty({
            icon: 'film',
            title: words.length ? 'Eşleşen kelime sahnesi yok' : 'Henüz kelime sahnesi yok',
            text: words.length ? 'Aramayı ya da kaynak süzgecini temizlemeyi dene.' : 'Video ya da makalede kelime kaydettiğinde sahne kareleri burada görünür.',
            act: words.length ? [h('button.act', { type: 'button', on: { click: () => { searchCtl.set(''); query = ''; source = 'all'; draw(); } } }, 'Süzgeci temizle')] : [h('a.act.main', { href: '#kesfet' }, 'Keşfet’e git')]
          }));
        } else {
          mountChunked(list, false);
        }
      }
    }

    function focusQuoteById(id) {
      if (!id) return;
      if (tab !== 'quotes' || query || source !== 'all') {
        tab = 'quotes';
        tabsCtl.set('quotes');
        searchCtl.set('');
        query = '';
        source = 'all';
        draw();
      }
      ensureRendered(id);
      const card = cardMap.get(id);
      if (!card) return;
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      card.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
      card.classList.remove('spotlit');
      void card.offsetWidth;
      card.classList.add('spotlit');
      setTimeout(() => card.classList.remove('spotlit'), 2400);
    }

    const reload = async () => { await load(); draw(); };
    draw();

    return {
      stale: () => { if (!playing) reload().catch(app.fail); },
      changed: () => { if (!playing) reload().catch(app.fail); },
      focusQuote: focusQuoteById,
      ready() {
        if (app.focusQuote) { const id = app.focusQuote; app.focusQuote = ''; focusQuoteById(id); }
      },
      leave() {
        disconnectObserver();
        closeDock();
        if (dockEl.isConnected) dockEl.remove();
      },
      nodes: [headEl, barEl, body, padEl],
      keys(e) {
        if (e.key === '/') { e.preventDefault(); searchCtl.input.focus(); searchCtl.input.select(); return; }
        if (e.key === 'Escape') {
          if (stageId) { e.preventDefault(); stageId = ''; draw(); return; }
          if (dockOpen) { e.preventDefault(); closeDock(); return; }
        }
        if (!dockOpen) return;
        if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); playing ? stop(true, true) : playAt(curIdx); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); stepTrack(-1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); stepTrack(1); }
      }
    };
  };

  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
