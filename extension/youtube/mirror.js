/* Replik top-frame companion for pages with an embedded video iframe:
   The <video> and #zeile-stage live inside the player iframe (so captions also work in fullscreen).
   This script collects page media metadata (TMDB/IMDb/title/season/episode), mounts #zeile-meter and #zeile-panel below the player, and relays with the iframe via background.js. */
(function (Z) {
  'use strict';
  if (!Z.web) return;
  const h = Z.h, doc = document;

  doc.dispatchEvent(new CustomEvent('zeile:neu'));
  const life = new AbortController(), ends = [];
  const listen = (el, type, f, o) => el.addEventListener(type, f, { ...o, signal: life.signal });
  listen(doc, 'zeile:neu', () => { life.abort(); stop(); for (const f of ends) f(); });

  let st = { settings: { ...Z.DEFAULTS }, known: {}, saved: {} }, booted = false;
  let todayBase = 0, playerFrame = null, V = null, panel = null, meter = null, keysOpen = false;
  let lastMetaJson = '';

  const relay = (msg, to = playerFrame) => to != null ? Z.send('relay', { to, msg }).catch(() => false) : Promise.resolve(false);
  const broadcast = msg => Z.send('relay', { msg }).catch(() => false);

  /** Finds the clean block-level mount point right under the embedded video player. */
  function findAnchor() {
    const sel = '#mainPlayer, .video-player-container iframe, #player iframe, .player-container iframe, .video-container iframe, iframe[allowfullscreen]';
    let target = doc.querySelector(sel);
    if (!target) {
      let best = null, bestArea = 0;
      for (const f of doc.querySelectorAll('iframe')) {
        const r = f.getBoundingClientRect();
        const a = r.width * r.height;
        if (r.width >= 240 && r.height >= 135 && a > bestArea) { bestArea = a; best = f; }
      }
      target = best;
    }
    if (!target) {
      const box = doc.querySelector('.video-player-container, .player-container, .video-container, #player');
      return box && Z.under(box);
    }
    let box = target;
    if (getComputedStyle(box).position === 'fixed' && box.parentElement && box.parentElement !== doc.body) box = box.parentElement;
    for (let i = 0; i < 4 && box.parentElement && box.parentElement !== doc.body; i++) {
      const p = box.parentElement;
      const cs = getComputedStyle(p);
      const isWrap = p.matches('.video-player-container, .embed-responsive, .player-wrapper, .video-wrapper, .aspect-video, [class*="player-box"], [class*="video-box"]')
        || (p.children.length === 1 && (cs.overflow === 'hidden' || cs.aspectRatio !== 'auto' || parseFloat(cs.paddingBottom) > 120 || p.classList.contains('h-dvh') || p.classList.contains('h-screen')));
      if (!isWrap) break;
      box = p;
    }
    return Z.under(box);
  }

  function currentMeta() {
    const meta = typeof Z.collectMeta === 'function' ? Z.collectMeta(doc, window) : { url: location.href, title: doc.title };
    return { ...meta, lang: doc.documentElement && doc.documentElement.lang || '' };
  }

  function pushMeta(force, to) {
    const meta = currentMeta(), s = JSON.stringify(meta);
    if (!force && s === lastMetaJson) return;
    lastMetaJson = s;
    const msg = { kind: 'meta', meta };
    if (typeof to === 'number') relay(msg, to);
    else if (playerFrame != null) relay(msg, playerFrame);
    else broadcast(msg);
  }

  function example(i) {
    if (!V || !V.units[i]) return form => ({ form });
    const U = V.units, near = (a, b) => U[b].s - U[a].e < 1500 && !U[a].x && !U[b].x && !U[b].sp;
    let a = i, b = i;
    while (a > 0 && i - a < 2 && near(a - 1, a) && !Z.isSentenceEnd(U[a - 1].t)) a--;
    while (b < U.length - 1 && b - i < 2 && near(b, b + 1) && !Z.isSentenceEnd(U[b].t)) b++;
    const text = (x, y) => U.slice(x, y + 1).map(u => u.t).join(' ');
    if (text(a, b).length > 230) a = b = i;
    const lines = V.tr.slice(a, b + 1), tr = lines.length === b - a + 1 && lines.every(Boolean) ? lines.join(' ') : '';
    const ex = { de: text(a, b), tr, title: V.title || doc.title, url: location.href, t: Math.floor(U[a].s / 1000) };
    if (tr && V.trKind === 'auto') ex.trAuto = 1;
    return form => ({ ...ex, form });
  }

  function look(card, i, j, rect) {
    if (!V || !V.tok[i] || !V.tok[i][j]) return;
    const t = V.tok[i][j];
    const says = (a, b) => { const x = V.tok[a] && V.tok[a][b]; return x ? V.units[a].t.slice(x.a, x.b) : '…'; };
    return card.open(Z.request(t, V.heads, V.units[i].t, j, V.tok[i], example(i), undefined, says), rect);
  }

  const move = d => { if (V && V.status === 'ok') relay({ kind: 'go', i: Math.max(0, (V.cur < 0 ? 0 : V.cur) + d) }); };
  const transport = () => [['prev', 'Önceki satır (A)', -1], ['repeat', 'Satırı tekrarla (S)', 0], ['next', 'Sonraki satır (D)', 1]]
    .map(([icon, title, d]) => h('button', { type: 'button', title, 'aria-label': title, on: { click: () => move(d) } }, Z.icon(icon, 20)));

  function makeMeter() {
    return Z.makeMeter({
      getSt: () => st, getSec: () => todayBase, classes: ['web'], ends,
      place: host => Z.placeUnder(host, findAnchor())
    });
  }

  async function saveQuote(i, btn) {
    if (!V || !V.units[i]) return false;
    const ok = playerFrame != null && await relay({ kind: 'quote', i });
    if (!ok) {
      const ex = example(i)('');
      await Z.send('saveQuote', { d: { de: ex.de, tr: ex.tr || '', title: ex.title || V.title || doc.title, url: ex.url || location.href, t: ex.t, channel: V.channel || '', ...(ex.trAuto ? { trAuto: 1 } : {}) }, pic: '' });
    }
    (V.quoted ||= new Set()).add(i);
    if (btn) {
      btn.classList.add('saved');
      if (Z.icon) btn.replaceChildren(Z.icon('bookmarkFill', 14));
      btn.title = 'Replik defterine kaydedildi';
      btn.setAttribute('aria-label', 'Replik defterine kaydedildi');
    }
    if (panel) panel.refresh();
    return true;
  }

  const app = {
    get V() { return V; }, get st() { return st; }, ends,
    mountAnchor: findAnchor,
    go: i => relay({ kind: 'go', i }),
    look, transport, saveQuote,
    toggleKeys: () => relay({ kind: 'keys' }),
    nudge: d => { if (V) V.userOffset = Math.round(((V.userOffset || 0) + d) * 100) / 100; relay({ kind: 'nudge', d }); },
    setRate: rate => { const r = Number(rate) || 1; if (V) V.fpsRate = r; relay({ kind: 'rate', rate: r }); },
    uploadVtt: (text, name) => relay({ kind: 'vtt', text, name }),
    pickTrack: id => relay({ kind: 'pick', id }),
    searchSubs: query => relay({ kind: 'search', query }),
    episode: (s, e) => relay({ kind: 'episode', s, e }),
    repair: enabled => relay({ kind: 'repair', enabled: !!enabled }),
    set: p => { Object.assign(st.settings, p); draw(); if (panel) panel.refresh(); if (meter) meter.update(true); return Z.send('settings', { p }).catch(() => {}); },
    keep: list => Z.send('saveMany', { list: list.map(x => { const t = V.tok[x.i][x.j]; return { id: x.id, ex: example(x.i)(V.units[x.i].t.slice(t.a, t.b)) }; }) }),
    retry: () => relay({ kind: 'retry' })
  };

  function draw() {
    const s = V && V.status, active = ['ok', 'load', 'err'].includes(s) || (s === 'none' && V && V.canExt), list = st.settings.panel && active;
    if (active) { meter ||= makeMeter(); meter.mount(); } else if (meter) meter.unmount();
    if (list) { panel ||= Z.makePanel(app); panel.mount(); panel.draw(); } else if (panel) panel.unmount();
  }
  function stop() { V = null; playerFrame = null; pendingSnapshot = ''; keysOpen = false; draw(); }

  const RANK = { ok: 2, load: 1 };
  let pendingSnapshot = '';
  function needSnapshot(from, rev) {
    const request = from + ':' + rev;
    if (pendingSnapshot === request) return;
    pendingSnapshot = request;
    relay({ kind: 'hello', meta: currentMeta() }, from);
  }
  let heardAt = -1e9;         // when the player shown here last reported a line
  function onRelay(m) {
    if (!m || !m.zeileRelay || !m.msg) return false;
    const msg = m.msg, from = typeof m.from === 'number' && m.from > 0 ? m.from : null;
    if (msg.kind === 'hello') { pushMeta(true, m.from); return false; }
    // A page can hold several players: the film, a trailer, an ad. Only one of them is shown here, and one that
    // has its text is not displaced by one that is still looking or has none.
    if (from != null && from !== playerFrame) {
      if (msg.kind === 'cur' && performance.now() - heardAt > 6000) relay({ kind: 'hello', meta: currentMeta() }, from);     // ours is quiet, that one runs: ask it for everything
      if (msg.kind !== 'full' || V && playerFrame != null && (RANK[msg.status] || 0) < (RANK[V.status] || 0)) return false;
      playerFrame = from;
    }
    if (msg.kind === 'bye') { stop(); broadcast({ kind: 'hello', meta: currentMeta() }); return false; }
    if (msg.kind === 'cur') heardAt = performance.now();
    const revision = +msg.revision || 0, sequence = +msg.sequence || 0;
    const sameSource = V && V.frame === from;
    if (msg.kind === 'full') {
      if (sameSource && revision && V.revision > revision) return false;
      if (sameSource && revision && revision === V.revision && sequence < V.relayMax) {
        needSnapshot(from, revision); return false;
      }
      pendingSnapshot = '';
      const same = sameSource && V.id === msg.id && V.revision === revision && V.status === msg.status && V.units.length === (msg.units || []).length && (V.trackId || '') === (msg.trackId || '');
      const prevQuoted = same && V && V.quoted ? V.quoted : null;
      V = {
        id: msg.id, frame: from, revision, sequence, relayMax: sequence, trSequence: {}, waitSequence: sequence, kindSequence: sequence, url: msg.url || location.href, title: msg.title || '', channel: msg.channel || '', status: msg.status || '', err: msg.err || '', kind: msg.kindErr || '',
        asr: !!msg.asr, from: msg.from || '', trKind: msg.trKind || '', trLang: msg.trLang || '', userOffset: msg.userOffset || 0, fpsRate: typeof msg.fpsRate === 'number' ? msg.fpsRate : 1,
        quoted: Array.isArray(msg.quoted) ? new Set(msg.quoted) : (prevQuoted || new Set()),
        choices: Array.isArray(msg.choices) ? msg.choices : [], trackId: msg.trackId || '', extSub: !!msg.extSub,
        canExt: !!msg.canExt, searchHint: msg.searchHint || '', searchError: msg.searchError || '', needLang: msg.needLang || '',
        plain: !!msg.plain, trWait: !!msg.trWait, did: Array.isArray(msg.did) ? msg.did : [], show: msg.show || null,
        units: msg.units || [], tok: msg.tok || [], heads: msg.heads || {}, tr: msg.tr || [], cur: msg.cur ?? -1
      };
      if (typeof msg.todaySec === 'number') todayBase = msg.todaySec;
      draw();
      if (same && panel) panel.refresh();
      if (panel && V.cur >= 0) panel.current(V.cur);
      if (meter) meter.update(true);
    } else if (revision && (!sameSource || V.id !== msg.id || V.revision !== revision)) {
      if (!sameSource || V.revision < revision) needSnapshot(from, revision);
    } else if (msg.kind === 'tr' && V && V.id === msg.id) {
      let touched = [];
      if (Array.isArray(msg.changes) && revision && sequence > V.sequence) {
        for (const pair of msg.changes) {
          if (!Array.isArray(pair)) continue;
          const [i, value] = pair;
          if (!Number.isInteger(i) || i < 0 || i >= V.units.length || typeof value !== 'string' ||
              sequence <= (V.trSequence[i] || V.sequence)) continue;
          V.trSequence[i] = sequence;
          V.tr[i] = value;
          touched.push(i);
        }
        V.relayMax = Math.max(V.relayMax, sequence);
      } else if (!revision && !V.revision) {
        if (Array.isArray(msg.tr)) V.tr = msg.tr; // older frame still open during extension updates
        touched = msg.indices || V.units.map(u => u.i);
      }
      const badgeChanged = typeof msg.trWait === 'boolean' && V.trWait !== msg.trWait && (!revision || sequence > V.waitSequence);
      if (typeof msg.trWait === 'boolean' && (!revision || sequence > V.waitSequence)) {
        V.trWait = msg.trWait; V.waitSequence = sequence; V.relayMax = Math.max(V.relayMax, sequence);
      }
      if (typeof msg.trKind === 'string' && (!revision || sequence > V.kindSequence)) {
        V.trKind = msg.trKind; V.kindSequence = sequence;
      }
      if (panel && (touched.length || badgeChanged)) panel.turkish(touched);
    } else if (msg.kind === 'lines' && V && V.id === msg.id) {
      Object.assign(V.heads, msg.heads || {});
      (msg.indices || []).forEach((idx, k) => {
        if (V.units[idx] && msg.units[k]) V.units[idx] = msg.units[k];
        if (msg.tok[k]) V.tok[idx] = msg.tok[k];
      });
      if (panel) panel.lines(msg.indices || []);
      if (meter) meter.update(true);
    } else if (msg.kind === 'quoted' && V && V.id === msg.id && typeof msg.i === 'number') {
      (V.quoted ||= new Set()).add(msg.i);
      if (panel) panel.refresh();
    } else if (msg.kind === 'cur' && V && V.id === msg.id) {
      if (typeof msg.cur === 'number' && msg.cur !== V.cur) { V.cur = msg.cur; if (panel) panel.current(V.cur); }
      if (typeof msg.todaySec === 'number') todayBase = msg.todaySec;
      if (meter) meter.update();
    } else if (msg.kind === 'peek' && V && V.id === msg.id && panel) panel.reveal(!!msg.open);
    else if (msg.kind === 'keysState' && V && V.id === msg.id) { keysOpen = !!msg.open; }
    return false;
  }

  if (globalThis.browser && browser.runtime && browser.runtime.onMessage) {
    browser.runtime.onMessage.addListener(onRelay);
    ends.push(() => browser.runtime.onMessage.removeListener(onRelay));
  }

  // Watch for episode and URL changes on single-page video sites.
  const metaWatch = setInterval(() => { if (!doc.hidden && booted) pushMeta(false); }, 1100);
  ends.push(() => clearInterval(metaWatch));
  listen(window, 'popstate', () => pushMeta(false));
  listen(window, 'hashchange', () => pushMeta(false));

  const garden = Z.watch(() => booted ? st : null, () => { draw(); if (panel) panel.refresh(); if (meter) meter.update(true); });
  ends.push(() => garden.dispose());
  if (globalThis.browser && browser.storage && browser.storage.onChanged) {
    const syncDay = (ch, area) => {
      if (area !== 'local') return;
      const d = Z.day(), k = 'days:' + d.slice(0, 7);
      if (ch[k] && ch[k].newValue) { const l = (ch[k].newValue[d.slice(8)] || {}).l; if (typeof l === 'number') { todayBase = l; if (meter) meter.update(); } }
    };
    browser.storage.onChanged.addListener(syncDay);
    ends.push(() => browser.storage.onChanged.removeListener(syncDay));
  }

  listen(doc, 'visibilitychange', () => {
    if (!doc.hidden && V) { garden(3e5); if (panel && panel.card) panel.card.refresh(); }
  });
  listen(window, 'keydown', e => {
    if (e.code === 'Escape') {
      if (panel && panel.card && panel.card.isOpen) { panel.card.close(); e.stopPropagation(); e.preventDefault(); return; }
      if (keysOpen && V && V.status === 'ok') { relay({ kind: 'keys', open: false }); e.stopPropagation(); e.preventDefault(); }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey || !V || V.status !== 'ok' || !st.settings.keys) return;
    const el = e.composedPath()[0];
    if (el && el.nodeType === 1 && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
    if (e.key === '?' || (e.shiftKey && e.code === 'Slash' && (e.key === '/' || e.key === '?'))) {
      e.preventDefault(); e.stopImmediatePropagation();
      relay({ kind: 'keys' });
      return;
    }
    if (e.shiftKey && !(e.code === 'KeyS' || e.code === 'BracketLeft' || e.code === 'BracketRight')) return;
    const step = e.shiftKey ? 2 : 0.5;
    const msg = e.shiftKey
      ? { KeyS: { kind: 'slow' }, BracketLeft: { kind: 'nudge', d: -step }, BracketRight: { kind: 'nudge', d: step } }[e.code]
      : {
          KeyA: { kind: 'move', d: -1 }, KeyS: { kind: 'move', d: 0 }, KeyD: { kind: 'move', d: 1 },
          KeyL: { kind: 'loop' }, KeyB: { kind: 'quote' }, KeyQ: { kind: 'autoPause' },
          KeyW: { kind: 'cycleDe' }, KeyE: { kind: 'cycleTr' }, KeyP: { kind: 'panel' },
          BracketLeft: { kind: 'nudge', d: -step }, BracketRight: { kind: 'nudge', d: step }
        }[e.code];
    if (!msg) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (panel && panel.card && panel.card.isOpen) panel.card.close();
    relay(msg);
  }, { capture: true });

  const state = () => {
    const site = 'web';
    if (!V) return { site, id: '', title: doc.title, status: 'wait' };
    const sum = V.status === 'ok' ? Z.summary(V, st) : null;
    return { site, id: V.id, title: V.title, audio: 'de', status: V.status, asr: V.asr, from: V.from, needLang: V.needLang || '', tr: V.trKind, err: V.err, cov: sum && sum.all ? sum.ok / sum.all : null, fresh: sum ? sum.fresh.length : 0 };
  };
  Object.assign(Z.ops, {
    state,
    open() { relay({ kind: 'open' }); return state(); },
    close() { relay({ kind: 'close' }); return state(); }
  });

  Z.send('boot', null, 3000).then(s => {
    if (life.signal.aborted || !s) return;
    st = { ...s, settings: { ...Z.DEFAULTS, ...s.settings } };
    if (typeof s.todaySec === 'number') todayBase = s.todaySec;
    booted = true;
    const meta = currentMeta();
    lastMetaJson = JSON.stringify(meta);
    broadcast({ kind: 'hello', meta });
  }).catch(() => {});
})(globalThis.Zeile ||= {});
