/* Replik: reading mode for any page. Marks the German words, opens the word card on a click, reads the page aloud.
   Nothing in the page itself is changed: the marks are drawn with the CSS Custom Highlight API, everything else lives in one shadow root. */
(function (Z) {
  'use strict';
  if (Z.reader) return;                                                            // injected again on every call from the toolbar
  Z.reader = true;
  const h = Z.h, doc = document;
  const EDIT = 'input,textarea,select,[contenteditable]:not([contenteditable=false])';
  const life = new AbortController();
  let dead = false, booting = null, scrolled = false, tabbing = false;
  let st = null, garden = null, on = false, off = null, phase = '', why = '', linkLock = false;
  let host = null, root = null, card = null, ui = null, list = null, listEls = null, listQ = '', box = null, pill = null, rset = null, rsetSync = null;

  const CSS_ = `
:host { font-family: var(--body); }
@media print { :host { display: none !important; } }
.rb, .pill { pointer-events: auto; color: var(--ink); background: var(--paper); border: 1px solid var(--rule-strong); box-shadow: var(--shadow-card); font: 400 14px/1.35 var(--body); letter-spacing: 0; text-align: left; }
.rb { position: fixed; left: 50%; bottom: calc(9px + env(safe-area-inset-bottom)); transform: translateX(-50%); width: max-content; max-width: calc(100vw - 16px); display: flex; align-items: center; gap: 3px; padding: 2px 4px 2px 10px; border-radius: 15px; overflow: hidden; z-index: 3; }
.rb[hidden] { display: none; }
.rb .logo { display: grid; place-items: center; flex: none; margin-right: 3px; }
.rb .act { min-height: 42px; padding-inline: 8px; white-space: nowrap; }
.rb .act.icon { width: 42px; padding: 0; }
.rb .tx { color: var(--dim); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rb .tx.quiet { position: absolute; width: 1px; height: 1px; clip-path: inset(50%); }
.rb .line { position: absolute; left: 0; bottom: 0; height: 2px; background: var(--mark); pointer-events: none; }
.rb [aria-expanded=true], .rb [aria-pressed=true], .rset [aria-pressed=true] { color: var(--mark-ink); background: var(--marker); }
.shelf-note { position: fixed; left: 50%; bottom: calc(67px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 5; max-width: calc(100vw - 24px); padding: 9px 14px; border-radius: 12px; color: var(--ink); background: var(--paper); box-shadow: var(--shadow-card); font: 600 13px/1.4 var(--body); pointer-events: none; }
.rset .r-search { margin: 9px 12px; }
.rset .hda, .rset .reader-actions, .rset .rdr-c { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.rset .hda { margin: 0 12px 9px; }
.rset .hda:empty { display: none; }
.rset .reader-actions { padding: 9px 0; border-bottom: 1px solid var(--rule); }
.rset .reader-actions:last-child { border: 0; }
.rset .rdr { padding: 10px 14px 11px; border-bottom: 1px solid var(--rule); }
.rset .rdr-h { color: var(--dim); font-size: 12.5px; margin-bottom: 7px; }
.rset .rdr-w small { color: var(--dim); }
.pill { position: absolute; z-index: 4; border-radius: 99px; padding: 8px 15px; font-weight: 600; white-space: nowrap; }
.pill:hover { background: var(--sunk); }
.box { width: 404px; z-index: 4; } .box .top { align-items: center; padding-bottom: 8px; } .box .top b { font: 700 17.5px/1.2 var(--head); letter-spacing: -.012em; } .box .de { margin: 0 0 10px; font-size: 16px; line-height: 1.48; } .box .explain-wrap { margin: 0 0 10px; } .box .word { margin: 0 -18px; } .box .word:last-child { border-bottom: 0; } .card.box .tr { font-size: 16px; font-weight: 400; line-height: 1.48; }
.box .hint { margin: 0 0 10px; font-size: 12.5px; line-height: 1.42; color: var(--soft); }
.box .ib.qsv { color: var(--mark-ink); background: var(--marker); }
@media (max-width: 375px) { .rb { gap: 0; } .rb .act { padding-inline: 5px; } .rb .act.icon { width: 38px; } }
@media (any-pointer: coarse) { .rb .act { min-height: 44px; } .rb .act.icon { width: 44px; } }
`;

  /* ---------- the layer over the page ---------- */
  const origin = () => host.getBoundingClientRect();
  const small = matchMedia('(max-width: 600px), (max-height: 520px) and (any-pointer: coarse)');
  const bounds = () => ({ left: 0, top: 0, right: doc.documentElement.clientWidth, bottom: innerHeight - (ui && !ui.el.hidden ? 62 : 0) });

  function mount() {
    if (!host) {
      host = h('zeile-lesen');
      for (const [k, v] of Object.entries({ all: 'initial', position: 'fixed', display: 'block', visibility: 'visible', opacity: '1', 'pointer-events': 'none', 'color-scheme': 'light dark', left: '0', top: '0', width: '0', height: '0', 'z-index': '2147483000' })) host.style.setProperty(k, v, 'important');
      root = host.attachShadow({ mode: 'open' }); Z.useStyle(root, 'ctl', 'card', 'sheet', 'list', 'form', 'rset', CSS_);
      // the page's own shortcuts must not hear what is typed or clicked in here
      for (const t of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'keydown', 'keypress', 'keyup', 'input', 'change', 'contextmenu', 'touchstart']) host.addEventListener(t, e => e.stopPropagation(), { passive: true });
      card = Z.makeCard({
        root, origin, bounds, settings: () => st.settings, sheet: () => small.matches && 'aside',
        onClose: () => { open = null; tint('open'); if (voice.held && !dead) { voice.held = false; say(voice.i); } rail(); leave(); }
      });
    }
    const color = st?.settings.theme;
    host.style.setProperty('color-scheme', color === 'light' || color === 'dark' ? color : 'light dark', 'important');
    if (!host.isConnected) doc.documentElement.append(host);
  }
  /** without the reading mode the layer is there only as long as a card or a box is open */
  function leave() { if (!on && host && !card.isOpen && !box) { host.remove(); unmark(); } }

  async function boot() {
    if (st || dead) return;
    return booting ||= Z.send('boot').then(s => {
      if (dead) return;
      st = { ...s, settings: { ...Z.DEFAULTS, ...s.settings } };
      garden = Z.watch(() => st, refresh);
      Z.send('native').then(r => { if (!dead) { st.native = !!(r && r.ok); st.nativeLangs = r && r.translate || null; } }, () => {});
    }).finally(() => { booting = null; });
  }

  /* ---------- text and words ---------- */
  let runs = [], near = new Set(), io = null, mo = null, busy = false, again = false, cost = 0, timer = 0, byNode = new Map(), byEl = new Map(), sum = null, sheet = null;
  const heads = {}, texts = new Map();                                             // texts: sentence → {t, tok}: the same sentence is looked up once, whatever the page does

  const same = (a, b) => a.text === b.text && a.seg.length === b.seg.length && a.seg.every((s, i) => { const o = b.seg[i]; return s.node === o.node && s.from === o.from && s.at === o.at && s.len === o.len; });
  const says = u => (i, k) => { const o = u.frame && u.frame[i], q = o && o.tok && o.tok[k]; return q ? o.t.slice(q.a, q.b) : '…'; };   // the words a token's links point to
  const cut = run => run.s ||= Z.readerSentences(run.text).map(({ at, t }) => { let u = texts.get(t); if (!u) texts.set(t, u = { t, tok: null }); return { run, at, t, u, r: [] }; });

  async function look_up(units) {
    for (let i = 0; !dead && i < units.length; i += 200) {
      const part = units.slice(i, i + 200), r = await Z.send('analyse', { lines: part.map(u => u.t), apart: true });
      if (dead) return;
      Object.assign(heads, r.heads); part.forEach((u, k) => { u.tok = r.lines[k]; u.frame = part; u.index = k; });
      if (on) paint();
    }
  }

  async function scan() {
    if (!on) return;
    if (busy) { again = true; return; }
    busy = true; mount();
    try {
      const t0 = performance.now(), had = new Map(runs.map(r => [r.seg[0].node, r]));
      runs = Z.germanRuns(Z.textRuns(Z.readerRoot || doc.body), Z.readerRoot?.lang || doc.documentElement.lang).map(r => { const o = had.get(r.seg[0].node); return o && same(o, r) ? o : r; });
      byNode = new Map(); byEl = new Map();
      const need = new Set();
      for (const r of runs) {
        for (const s of r.seg) byNode.set(s.node, r);
        for (const s of cut(r)) if (!s.u.tok) need.add(s.u);
        const e = byEl.get(r.el); if (e) { e.runs.push(r); e.n += r.s.length; } else byEl.set(r.el, { runs: [r], n: r.s.length });
      }
      watchPlaces(); cost = performance.now() - t0;
      await look_up([...need]);
      if (!on) return;
      phase = runs.length ? 'ok' : 'none';
      paint(); count();
    } catch (e) { if (on) { phase = 'err'; why = e.message; bar(); } }
    finally { busy = false; if (again) { again = false; soon(); } }
  }
  /** the page has changed: look again, but never spend more than a twentieth of the time on it */
  function soon() { if (on && !timer) timer = setTimeout(() => { timer = 0; scan(); }, Math.max(700, 20 * cost)); }

  function watchPlaces() {
    io.disconnect(); near = new Set([...near].filter(el => byEl.has(el)));
    for (const el of byEl.keys()) io.observe(el);
  }

  function rebased(units) {
    const index = new Map(units.map((u, i) => [u, i]));
    return units.map(u => u.tok.map(t => {
      if (!t.k && !t.l) return t;
      const move = ([i, j]) => { const at = index.get(u.frame[i]); return at == null ? null : [at, j]; };
      return { ...t, ...(t.k ? { k: move(t.k) } : {}), ...(t.l ? { l: t.l.map(l => ({ ...l, p: l.p.map(move).filter(Boolean) })).filter(l => l.p.length > 1) } : {}) };
    }));
  }

  /** what is known, what is new; and the places the list needs */
  function count() {
    const seen = new Map();
    for (const r of runs) for (const s of r.s) if (s.u.tok && !seen.has(s.u)) seen.set(s.u, s);
    const places = [...seen.values()];
    sum = Z.summary({ tok: rebased(places.map(s => s.u)), heads }, st); sum.places = places;
    bar(); if (list) drawList();
  }
  function refresh() {
    if (card && card.isOpen) card.refresh();
    if (box && box.again) box.again();
    if (rsetSync) rsetSync();
    if (on && phase === 'ok') { dim = null; paint(); count(); }
    else if (ui) bar();
  }

  /* ---------- marks ---------- */
  const marks = {},
    DARK = { m: '#7daef8', f: '#f28492', n: '#67cfa0', dim: '#a1988b', saved: '#c39955' },
    LIGHT = { m: '#1e52b3', f: '#b9283d', n: '#156f48', dim: '#675e53', saved: '#9c732c' };
  const NAMES = ['m', 'f', 'n', 'm-new', 'f-new', 'n-new', 'new', 'saved'], TINTS = { now: 1, hover: 2, open: 2, say: 3 };
  function markSheet() {
    const one = (t, c) => NAMES.map(n => {
      const g = n === 'saved' ? c.saved : n[1] === '-' || n.length === 1 ? c[n[0]] : c.dim;
      return `::highlight(zeile-${t}-${n}) { text-decoration-line: underline; text-decoration-style: ${n.endsWith('new') ? 'dotted' : 'solid'}; text-decoration-color: ${g}; text-decoration-thickness: 1px; }`;
    }).join('\n');
    return `@media screen {\n${one('l', LIGHT)}\n${one('d', DARK)}
::highlight(zeile-now) { background-color: rgb(240 180 59 / .18); }
::highlight(zeile-hover) { text-decoration: underline 1px currentColor; }
::highlight(zeile-open) { text-decoration: underline 1px #b88123; }
::highlight(zeile-say) { background-color: #f0b43b; color: #15120d; }\n}`;
  }
  function mark(name) {
    if (marks[name]) return marks[name];
    const m = marks[name] = new Highlight(), k = name.slice(2);
    m.priority = TINTS[name] ?? (k === 'saved' ? 0 : 1);
    CSS.highlights.set('zeile-' + name, m); return m;
  }
  function wear() {
    if (!sheet) { sheet = new CSSStyleSheet(); sheet.replaceSync(markSheet()); }
    if (![...doc.adoptedStyleSheets].includes(sheet)) doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
  }
  function unmark() {
    for (const n of Object.keys(marks)) { marks[n].clear(); CSS.highlights.delete('zeile-' + n); delete marks[n]; }
    if (sheet) doc.adoptedStyleSheets = [...doc.adoptedStyleSheets].filter(s => s !== sheet);
  }

  /** light text means a dark background, whatever the page calls its theme */
  const seen = new Map(), dot = doc.createElement('canvas').getContext('2d', { willReadFrequently: true });
  function dark(el) {
    const c = getComputedStyle(el).color;
    if (!seen.has(c)) {
      dot.canvas.width = dot.canvas.height = 1; dot.fillStyle = '#000'; dot.fillStyle = c; dot.fillRect(0, 0, 1, 1);
      const [r, g, b] = dot.getImageData(0, 0, 1, 1).data; seen.set(c, .299 * r + .587 * g + .114 * b > 140);
    }
    return seen.get(c);
  }

  function range(s, a, b) {
    const x = Z.seat(s.run, s.at + a), y = Z.seat(s.run, s.at + b, true);
    if (!x || !y) return null;
    try { const r = doc.createRange(); r.setStart(...x); r.setEnd(...y); return r; } catch { return null; }      // the page has just changed under us
  }
  /** marks keep still ranges: hundreds of live ones would slow down every change of the page */
  function still(s, j) {
    const t = s.u.tok[j];
    if (s.r[j]) return s.r[j];
    const x = Z.seat(s.run, s.at + t.a), y = Z.seat(s.run, s.at + t.b, true);
    return x && y ? s.r[j] = new StaticRange({ startContainer: x[0], startOffset: x[1], endContainer: y[0], endOffset: y[1] }) : null;
  }

  let painting = 0, dim = null;
  const paintSoon = () => { painting ||= requestAnimationFrame(() => { painting = 0; if (on) paint(); }); };
  function paint() {
    wear();
    for (const n in marks) if (!(n in TINTS)) marks[n].clear();
    let light = 0, night = 0;
    for (const el of near) {
      const e = byEl.get(el); if (!e || !el.isConnected) continue;
      const tone = dark(el) ? 'd-' : 'l-', long = e.n > 40;
      if (tone === 'd-') night++; else light++;
      for (const run of e.runs) for (const s of run.s) {
        if (!s.u.tok || !s.u.tok.length) continue;
        if (long) { const r = range(s, 0, s.t.length), q = r && r.getBoundingClientRect(); if (!q || q.bottom < -600 || q.top > innerHeight + 600) continue; }
        s.u.tok.forEach((t, j) => {
          const c = Z.wordClass(t, heads, st).split(' '), g = c.find(x => x === 'm' || x === 'f' || x === 'n'), n = c.includes('new');
          if (!g && !n && !c.includes('saved')) return;
          const r = still(s, j); if (!r) return;
          if (g || n) mark(tone + (g ? g + (n ? '-new' : '') : 'new')).add(r);
          if (c.includes('saved')) mark(tone + 'saved').add(r);
        });
      }
    }
    const pref = st && st.settings && st.settings.theme;
    if (pref === 'light' || pref === 'dark') {
      const d = pref === 'dark';
      if (d !== dim) { dim = d; host.style.setProperty('color-scheme', pref, 'important'); }
    } else if (night + light) {
      const d = night > light;
      if (d !== dim) { dim = d; host.style.setProperty('color-scheme', d ? 'dark' : 'light', 'important'); }
    } else if (dim !== null) {
      dim = null; host.style.setProperty('color-scheme', 'light dark', 'important');
    }
  }
  /** the word under the pointer, the open word, the spoken word: with the other half of a split verb */
  function tint(name, s, j) {
    const m = mark(name); m.clear();
    if (!s) return;
    const t = s.u.tok[j], r = still(s, j); if (r) m.add(r);
    const parts = t.l?.length ? t.l.flatMap(l => l.p) : t.k ? [t.k] : [], seen = new Set([`${s.u.index}:${j}`]);
    for (const [i, k] of parts) {
      const key = `${i}:${k}`; if (seen.has(key)) continue; seen.add(key);
      const u = s.u.frame[i], other = u === s.u ? s : s.run.s?.find(x => x.u === u);
      const q = other?.u.tok[k] && still(other, k); if (q) m.add(q);
    }
  }

  /* ---------- the word under the pointer ---------- */
  function hit(x, y) {
    const c = doc.caretRangeFromPoint(x, y), run = c && byNode.get(c.startContainer);
    if (!run || !run.s) return null;
    const p = Z.unseat(run, c.startContainer, c.startOffset), s = p < 0 ? null : run.s.find(s => s.at <= p && p <= s.at + s.t.length);
    if (!s || !s.u.tok) return null;
    for (let j = 0; j < s.u.tok.length; j++) {
      const t = s.u.tok[j]; if (s.at + t.a > p) break;
      if (s.at + t.b < p || t.f === 'd') continue;
      const r = range(s, t.a, t.b), at = r && [...r.getClientRects()].findIndex(q => x >= q.left - 1 && x <= q.right + 1 && y >= q.top - 2 && y <= q.bottom + 2);
      if (at >= 0) return { s, j, at };
    }
    return null;
  }

  let open = null;                                                                 // {s, j} of the word whose card is open
  const source = node => Z.source ? Z.source(node) : { title: doc.title.trim().slice(0, 140), url: /^https?:$/.test(location.protocol) ? location.origin + location.pathname + location.search : '' };
  const example = (s, t) => form => {
    const el = s.run?.el, par = Z.readerRoot && el?.closest('.oku-part');
    const tr = par?.querySelector('.oku-de')?.textContent.trim() === s.t ? par?.querySelector('.oku-tr > p')?.textContent.trim() : '';
    return { de: Z.clip(s.t, t.a, t.b), ...(s.source || source(s.run && Z.seat(s.run, s.at + t.a)?.[0])), ...(tr ? { tr } : {}), form };
  };
  /** on a small screen the card comes up from the lower edge: the word goes up as far as it takes to stay in sight */
  function above(r) {
    const q = r.getBoundingClientRect(), max = innerHeight > innerWidth ? innerHeight * .40 : innerHeight * .8;
    if (q.bottom > max) scrollBy({ top: q.bottom - max, behavior: 'instant' });
  }
  function openWord(s, j, at = 0, keys = false) {
    const t = s.u.tok[j], node = Z.seat(s.run, s.at + t.a);
    if (voice.on) { voice.held = true; hush(); }
    open = { s, j }; closeBox(); wear(); tint('open', s, j);
    const r = small.matches && range(s, t.a, t.b); if (r) above(r);
    return card.open(Z.request(t, heads, s.t, j, s.u.tok, example(s, t), undefined, says(s.u)), {
      get isConnected() { return !!node && node[0].isConnected; },
      getBoundingClientRect() { const r = range(s, t.a, t.b), q = r && r.getClientRects(); return q && (q[at] || q[0]) || r && r.getBoundingClientRect() || new DOMRect(innerWidth / 2, 80, 0, 0); }
    }, keys);
  }

  const inside = e => e.composedPath().includes(host);
  const acts = el => !!(el && el.closest && (el.closest('a[href],button,summary,label,[role=button],[role=link],[role=tab],[onclick]') || getComputedStyle(el).cursor === 'pointer'));
  function onClick(e) {
    if (inside(e) || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.detail > 1) return;
    if (rset) toggleSettings(false);
    if (list) toggleList(false);
    const el = e.target, sel = getSelection();
    if (el.closest && el.closest(EDIT)) { card.close(); closeBox(); return; }
    if (sel && !sel.isCollapsed && sel.toString().trim()) return;
    soon();                                                                          // a click may unfold something
    const f = hit(e.clientX, e.clientY), activeEl = acts(el), grab = linkLock || e.altKey;
    if (f && activeEl && !grab) { card.close(); closeBox(); return; }                                              // links stay links unless linkLock or ⌥ asks for the word
    const was = open;
    if (f && !(was && was.s === f.s && was.j === f.j)) {
      if (e.altKey || linkLock && activeEl) { e.preventDefault(); e.stopPropagation(); }
      voice.i = Math.max(0, voice.list.indexOf(f.s)); voice.from = f.s;
      openWord(f.s, f.j, f.at);
    } else {
      if (f && (e.altKey || linkLock && activeEl)) { e.preventDefault(); e.stopPropagation(); }
      card.close(); closeBox();
    }
  }
  let frame = 0, over = null;
  function onMove(e) {
    if (e.pointerType !== 'mouse' || frame) return;
    const { clientX: x, clientY: y } = e, out = inside(e) || e.buttons;
    frame = requestAnimationFrame(() => {
      frame = 0; if (!on) return;
      const f = out ? null : hit(x, y);
      if (f ? over && over.s === f.s && over.j === f.j : !over) return;
      over = f; tint('hover', f && f.s, f && f.j);
    });
  }
  let focusWord = null;
  function focusRead(el, step = 0) {
    const runs = byEl.get(el)?.runs; if (!runs) return false;
    const words = runs.flatMap(r => r.s.flatMap(s => (s.u.tok || []).flatMap((t, j) => t.f === 'd' ? [] : [{ s, j }])));
    if (!words.length) return false;
    const old = focusWord?.el === el ? focusWord.at : 0, at = Math.max(0, Math.min(words.length - 1, old + step));
    focusWord = { el, at, ...words[at] }; tint('hover', focusWord.s, focusWord.j); return true;
  }
  function onKey(e) {
    if (on && Z.readerRoot?.contains(e.target) && e.target.matches('.oku-de') && !e.altKey && !e.ctrlKey && !e.metaKey && !e.isComposing) {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { if (focusRead(e.target, e.key === 'ArrowLeft' ? -1 : 1)) e.preventDefault(); return; }
      if (e.key === 'Enter' && focusRead(e.target)) { e.preventDefault(); openWord(focusWord.s, focusWord.j, 0, true); return; }
    }
    if (e.key !== 'Escape' || e.isComposing) return;
    if (card.isOpen) card.close();
    else if (box) closeBox();
    else if (rset) toggleSettings(false);
    else if (list && listEls?.search.input.value && e.composedPath().includes(listEls.search.input)) return;
    else if (list) toggleList(false);
    else return;
    e.preventDefault(); e.stopPropagation();
  }

  /* ---------- bar, quick settings and list ---------- */
  const fmtRate = r => String(Math.round((Number(r) || 0.9) * 100) / 100).replace('.', ',') + '×';
  function saveSetting(p, opts = {}) {
    if (!st) return;
    Object.assign(st.settings, p);
    if (!opts.localOnly) Z.send('settings', { p }).catch(() => {});
    if ('theme' in p) {
      dim = null;
      if (p.theme === 'light' || p.theme === 'dark') {
        host.style.setProperty('color-scheme', p.theme, 'important');
        dim = p.theme === 'dark';
      } else {
        host.style.setProperty('color-scheme', 'light dark', 'important');
      }
    }
    if ('rate' in p && !opts.localOnly && voice.on && !voice.held) say(voice.i);
    if (on && phase === 'ok' && ('gender' in p || 'markNew' in p || 'theme' in p)) paint();
    bar();
    if (rsetSync) rsetSync();
  }
  const button = (label, click, icon, text = label) => h(text ? 'button.act.bare' : 'button.act.bare.icon', {
    type: 'button', title: label, 'aria-label': label, on: { click }
  }, icon && Z.icon(icon, 17), text || null);

  function readerSheet(title, close, extra, body, id) {
    const exit = button('Kapat', close, 'close', '');
    const el = h('section.rset', { id, role: 'dialog', 'aria-label': title },
      h('header.rset-hd', null, h('b', null, title), exit), extra, body);
    root.append(el);
    if (root.activeElement?.matches(':focus-visible')) exit.focus({ preventScroll: true });
    return el;
  }
  function dismiss(el, opener) {
    const restore = on && el.contains(root.activeElement);
    el.remove();
    if (restore) opener?.focus({ preventScroll: true });
  }
  function rail() {
    if (ui) ui.el.hidden = scrolled && !tabbing && phase === 'ok' && !rset && !list && !box && !pill && !card?.isOpen && !(ui.el.contains(root.activeElement) && root.activeElement.matches(':focus-visible'));
  }
  function toggleSettings(want) {
    if (!want || !st) {
      if (rset) { dismiss(rset, ui?.set); rset = null; rsetSync = null; }
      ui?.set.setAttribute('aria-expanded', 'false');
      rail();
      return;
    }
    if (rset) return;
    if (list) toggleList(false);
    closeBox(); card.close();
    const s = st.settings;
    const gSw = h('input.sw', { type: 'checkbox', role: 'switch', checked: !!s.gender, on: { change: e => saveSetting({ gender: e.target.checked }) } });
    const nSw = h('input.sw', { type: 'checkbox', role: 'switch', checked: !!s.markNew, on: { change: e => saveSetting({ markNew: e.target.checked }) } });
    const rVal = h('span.range-val', null, fmtRate(s.rate));
    const clampRate = v => Math.max(0.7, Math.min(1.1, Math.round((Number(v) || 0.9) * 20) / 20));
    const rInp = h('input', {
      type: 'range', min: 0.7, max: 1.1, step: 0.05, value: clampRate(s.rate), 'aria-label': 'Okuma hızı',
      on: {
        input: e => { const n = +e.target.value; rVal.textContent = fmtRate(n); saveSetting({ rate: n }, { localOnly: true }); },
        change: e => { const n = +e.target.value; rVal.textContent = fmtRate(n); saveSetting({ rate: n }); }
      }
    });
    const trLangWrap = h('span');
    const fillTrLang = () => trLangWrap.replaceChildren(Z.choice('Çeviri dili', Z.trLang(st.settings), { tr: 'TR', en: 'EN', fr: 'FR' }, v => saveSetting({ trLang: v })));
    fillTrLang();
    const themeWrap = h('span');
    const fillTheme = () => themeWrap.replaceChildren(Z.choice('Görünüm', st.settings.theme || 'auto', { auto: 'Sistem', light: 'Açık', dark: 'Koyu' }, v => saveSetting({ theme: v })));
    fillTheme();
    rsetSync = () => {
      if (!st) return;
      gSw.checked = !!st.settings.gender;
      nSw.checked = !!st.settings.markNew;
      rInp.value = String(clampRate(st.settings.rate));
      rVal.textContent = fmtRate(st.settings.rate);
      const curLang = Z.trLang(st.settings);
      const checkedLang = trLangWrap.querySelector('input:checked');
      if (!checkedLang || checkedLang.value !== curLang) fillTrLang();
      const curTheme = st.settings.theme || 'auto';
      const checked = themeWrap.querySelector('input:checked');
      if (!checked || checked.value !== curTheme) fillTheme();
    };
    rset = readerSheet('Okuma ayarları', () => toggleSettings(false), null,
      h('div.rset-body', null,
        h('div.reader-actions', null, ui.prev, ui.next, ui.link, ui.save),
        h('label.rset-row', null, h('span', null, 'Artikel çizgisi', h('small', null, 'der · die · das renk çizgisi')), gSw),
        h('label.rset-row', null, h('span', null, 'Yeni kelimeler', h('small', null, 'Noktalı çizgiyle işaretle')), nSw),
        h('label.rset-row', null, h('span', null, 'Okuma hızı'), h('span.range-wrap', null, rInp, rVal)),
        h('div.rset-row', null, h('span', null, 'Çeviri dili'), trLangWrap),
        h('div.rset-row', null, h('span', null, 'Görünüm'), themeWrap),
        h('div.reader-actions', null, button('Okumayı kapat', stop, 'close'))), 'replik-reader-settings');
    bar();
  }
  function remainingLabel() {
    if (!voice.on || !voice.rem || voice.i < 0 || voice.i >= voice.list.length) return '';
    const wordsLeft = voice.rem[voice.i] || 0;
    const rate = Math.max(0.5, Number(st && st.settings && st.settings.rate) || 0.9);
    const mins = Math.max(1, Math.round(wordsLeft / (145 * rate)));
    return `~${mins} dk kaldı`;
  }

  let shelfNote = null, shelfTimer = 0;
  async function savePage() {
    if (!ui || Z.readerRoot || !/^https?:$/.test(location.protocol)) return;
    const b = ui.save, page = source(), url = page.url;
    const usable = runs.filter(r => !r.el.closest('nav,aside,footer,header,[role=navigation],[role=complementary],#comments,.comments,[id^=comment],[class~=comment]'));
    const within = usable.filter(r => r.el.closest('main,[role=main],article')), text = (within.length ? within : usable)
      .map(r => r.text.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n\n').slice(0, 600000);
    const note = msg => {
      clearTimeout(shelfTimer); shelfNote?.remove();
      shelfNote = h('div.shelf-note', { role: 'status' }, msg); root.append(shelfNote);
      shelfTimer = setTimeout(() => { shelfNote?.remove(); shelfNote = null; }, 4500);
    };
    if (!text) return note('Kaydedilecek Almanca metin bulunamadı.');
    b.disabled = true;
    try {
      await Z.send('shelve', { d: { id: 'sayfa:' + Z.hash(url), kind: 'page', title: page.title || location.hostname, by: location.hostname, url, text, lines: Z.plainLines(text) } });
      if (on) note('Kitaplığa eklendi. İnternetsiz de okunur.');
    } catch { if (on) note('Metin kaydedilemedi. Yeniden dene.'); }
    finally { b.disabled = false; }
  }

  function translateHere() {
    const c = chosen(); if (c && c.text.length <= 1500) return openBox(c.text, c.r);
    const visible = (s, top = 0) => {
      const r = range(s, 0, s.t.length), q = r?.getBoundingClientRect();
      return q && q.bottom > top && q.top < innerHeight - 62 ? r : null;
    };
    if (voice.from) { const r = visible(voice.from); if (r) return openBox(voice.from.t, r); }
    for (const el of near) {
      for (const run of byEl.get(el)?.runs || []) {
        for (const s of run.s) { const r = visible(s, 12); if (r && s.u.tok) return openBox(s.t, r); }
      }
    }
  }
  function makeBar() {
    ui = {
      line: h('span.line', { 'aria-hidden': 'true' }), main: h('span.tx', { role: 'status' }),
      link: button('Bağlantıdaki kelimelere de dokun', () => { linkLock = !linkLock; bar(); }, 'link', 'Bağlantı kilidi'),
      save: button('Kitaplığa kaydet', savePage, 'bookmark'),
      words: button('Bu sayfadaki kelimeler', () => toggleList(!list), null, 'Kelimeler'),
      tr: button('Türkçe', translateHere),
      prev: button('Önceki cümle', () => say(voice.i - 1), 'prev', ''),
      next: button('Sonraki cümle', () => say(voice.i + 1), 'next', ''),
      play: button('Dinle', () => (voice.on || voice.held) ? halt() : listen(), 'speak', ''),
      set: button('Okuma ayarları ve diğer işlemler', () => toggleSettings(!rset), 'sliders', ''),
      retry: button('Yeniden dene', () => { phase = 'load'; bar(); start2(); })
    };
    ui.words.setAttribute('aria-controls', 'replik-reader-words');
    ui.set.setAttribute('aria-controls', 'replik-reader-settings');
    ui.el = h('div.rb', { role: 'region', 'aria-label': 'Replik ile okuma', on: { focusout: () => queueMicrotask(rail) } },
      ui.line, h('span.logo', { 'aria-hidden': 'true', title: 'Replik' }, Z.brandMark(18)), ui.main, ui.words, ui.tr, ui.play, ui.retry, ui.set);
    root.append(ui.el);
  }
  function bar() {
    if (!ui) return;
    const ok = phase === 'ok', n = ok && sum ? sum.fresh.length : 0, v = voice, playing = v.on || v.held;
    const put = (el, t) => { if (el.textContent !== t) el.textContent = t; };
    const msg = v.note || { load: 'Sayfa okunuyor…', none: 'Almanca metin bulunamadı', err: 'Sayfa okunamadı' }[phase] || (v.on ? `Cümle ${v.i + 1} / ${v.list.length} · ${remainingLabel()}` : 'Okuma açık');
    put(ui.main, msg); ui.main.title = phase === 'err' ? [msg, why].filter(Boolean).join(': ') : msg;
    ui.main.classList.toggle('quiet', ok && !v.note);
    ui.save.hidden = !ok || !!Z.readerRoot || !/^https?:$/.test(location.protocol);
    ui.link.hidden = !ok;
    ui.link.setAttribute('aria-pressed', String(linkLock));
    ui.words.hidden = ui.play.hidden = !ok;
    ui.tr.hidden = !ok || !!(Z.readerRoot && doc.querySelector('#tr-switch:not([hidden])')); // the reading page has its own switch
    const trLabel = Z.trLangName(st?.settings);
    put(ui.tr, trLabel);
    ui.tr.title = trLabel;
    ui.tr.setAttribute('aria-label', trLabel);
    put(ui.words, n ? `${n} yeni` : 'Kelimeler');
    ui.words.setAttribute('aria-label', n ? `Bu sayfada ${n} yeni kelime` : 'Bu sayfadaki kelimeler');
    ui.words.setAttribute('aria-expanded', String(!!list));
    const label = playing ? 'Dinlemeyi durdur' : 'Dinle';
    if (ui.play.title !== label) { ui.play.title = label; ui.play.setAttribute('aria-label', label); ui.play.replaceChildren(Z.icon(playing ? 'pause' : 'speak', 17)); }
    ui.prev.hidden = ui.next.hidden = !playing;
    ui.prev.disabled = v.i < 1; ui.next.disabled = v.i >= v.list.length - 1;
    ui.retry.hidden = phase !== 'err';
    ui.set.setAttribute('aria-expanded', String(!!rset));
    ui.line.style.width = v.on ? 100 * (v.i + 1) / v.list.length + '%' : '0';
    rail();
  }
  const keep = xs => Z.send('saveMany', { list: xs.map(x => { const s = sum.places[x.i], t = s.u.tok[x.j]; return { id: x.id, ex: example(s, t)(s.t.slice(t.a, t.b)) }; }) });
  /** from the list to the place in the text, with the card at the word */
  function goTo(x) {
    const s = sum.places[x.i], t = s.u.tok[x.j], r = range(s, t.a, t.b); if (!r) return soon();
    const keys = !!root.activeElement?.matches(':focus-visible');
    show(r, .24); toggleList(false);
    return openWord(s, x.j, 0, keys);
  }
  function show(r, part) {
    const fits = q => q.top > 60 && q.bottom < innerHeight * .62, el = r.startContainer.parentElement;
    if (fits(r.getBoundingClientRect())) return;
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const q = r.getBoundingClientRect(); if (!fits(q)) scrollBy({ top: q.top - innerHeight * part, behavior: 'instant' });
  }
  function toggleList(want) {
    if (!want) {
      if (list) { dismiss(list, ui?.words); list = null; listEls = null; listQ = ''; }
      ui?.words.setAttribute('aria-expanded', 'false');
      rail();
      return;
    }
    if (list || !sum) return;
    if (rset) toggleSettings(false);
    closeBox(); card.close();
    const search = Z.part.search({
      placeholder: 'Sayfada ara…', label: 'Bu sayfadaki kelimelerde ara',
      on: text => { if (listEls?.search === search) { listQ = text; drawList(); } }
    });
    const actsEl = h('div.hda'), bodyEl = h('div.rlb');
    listEls = { search, actsEl, bodyEl };
    list = readerSheet('Bu sayfadaki kelimeler', () => toggleList(false), h('div', null, search, actsEl), bodyEl, 'replik-reader-words');
    drawList(); bar();
  }
  function drawList() {
    if (!list || !listEls || !sum) return;
    const { actsEl, bodyEl } = listEls, y = list.scrollTop;
    const top = sum.fresh.filter(x => x.h[3] === 't').slice(0, 7);
    const freq = sum.fresh.filter(x => x.n >= 2 || x.h[2] > 0 && x.h[2] <= 5000).slice(0, 10);
    actsEl.replaceChildren(...[
      top.length ? Z.doing(top.length === 1 ? 'En yararlı kelimeyi kaydet' : `En yararlı ${top.length} kelimeyi kaydet`, true, () => keep(top), 'bookmark') : null,
      freq.length > 1 ? Z.doing(`${freq.length} sık kelimeyi biliyorum`, false, () => Z.send('knownMany', { keys: freq.map(x => Z.key(x.h[0], x.h[1])) }), 'check') : null
    ].filter(Boolean));

    const raw = listQ.trim(), q = Z.fold(raw);
    const hitWord = x => !q || Z.fold(Z.withArticle(x.h[0], x.h[1])).includes(q) || Z.fold(Z.gloss('', x.h) || '').includes(q);
    const saved = sum.saved.filter(hitWord), fresh = sum.fresh.filter(hitWord).slice(0, 150);

    const strip = saved.length ? h('div.rdr', null,
      h('div.rdr-h', null, `Bu sayfada öğrendiklerin (${saved.length})`),
      h('div.rdr-c', null, saved.map(x => h('button.act.bare.rdr-w', { type: 'button', on: { click: () => goTo(x) } },
        h('span', { lang: 'de' }, Z.title(x.h[0], x.h[1])),
        x.n > 1 ? h('small', null, x.n + '×') : null)))) : null;

    const rows = fresh.map(x => Z.wordRow(x, { look: goTo, keep, where: 'Bu sayfada' }));
    const empty = !strip && !rows.length ? Z.part.empty({ title: raw ? 'Sonuç yok' : 'Yeni kelime kalmadı', text: raw ? `“${raw}” bu sayfada bulunamadı.` : '' }) : null;
    bodyEl.replaceChildren(...[strip, ...rows, empty].filter(Boolean));
    list.scrollTop = y;
  }

  /* ---------- reading aloud ---------- */
  const voice = { on: false, held: false, i: 0, list: [], rem: null, u: null, t0: 0, sec: 0, note: '', from: null };
  const metSeen = new Set();
  const german = () => { const v = speechSynthesis.getVoices(); return !v.length || v.some(x => /^de/i.test(x.lang)); };
  const spoken = s => s.u.tok && (/[.!?…:]["“”‘’«»)\]]*$/.test(s.t) || (s.t.match(/\p{L}+/gu) || []).length > 3 || !!s.run.el.closest('h1,h2,h3,h4,h5,h6'));
  const inView = s => { const r = range(s, 0, s.t.length), q = r && r.getBoundingClientRect(); return !!q && q.bottom > 0 && q.top < innerHeight - 80; };
  function recordMet(s) {
    if (!s || !s.u || !s.u.tok || !st || metSeen.has(s.u)) return;
    metSeen.add(s.u);
    const found = new Map(), title = doc.title.trim().slice(0, 140), url = location.origin + location.pathname + location.search;
    for (const t of s.u.tok) {
      const id = t.c[0] && t.c[0][0], hd = id != null && heads[id], k = hd && Z.key(hd[0], hd[1]);
      if (k && st.saved[k] && st.saved[k] !== 'gone' && !found.has(k)) found.set(k, { k, n: 1, title, url, t: 0 });
    }
    if (found.size) Z.send('met', { list: [...found.values()] }).catch(() => {});
  }
  function listen() {
    voice.list = runs.flatMap(r => r.s).filter(spoken); voice.note = '';
    if (!voice.list.length) { voice.rem = null; return; }
    const n = voice.list.length;
    voice.rem = new Array(n + 1); voice.rem[n] = 0;
    for (let k = n - 1; k >= 0; k--) voice.rem[k] = voice.rem[k + 1] + ((voice.list[k].t.match(/\p{L}+/gu) || []).length || 1);
    if (!german()) { voice.note = Z.device === 'PC' ? 'Cihazında Almanca ses yok. Sistem ayarlarından Almanca ses ekleyebilirsin.' : Z.device === 'Mac' ? 'Bu Mac’te Almanca ses yok. Sistem Ayarları › Erişilebilirlik › Seslendirilen İçerik’ten indirebilirsin.' : 'Almanca ses yok. Ayarlar’ın Erişilebilirlik bölümünden indirebilirsin.'; return bar(); }
    const from = voice.from && voice.list.indexOf(voice.from), first = voice.list.findIndex(s => { const r = range(s, 0, s.t.length); return r && r.getBoundingClientRect().bottom > 40; });
    say(from != null && from >= 0 && inView(voice.from) ? from : Math.max(0, first));
  }
  function say(i) {
    const v = voice, s = v.list[i], was = v.on ? v.list[v.i] : null;
    if (!s) return halt();
    tally();
    const u = Z.utterance(s.t, st.settings), mine = () => v.u === u;
    v.u = u; v.i = i; v.on = true; v.from = s;
    u.onstart = () => { if (mine()) v.t0 = Date.now(); };
    u.onboundary = e => { if (!mine() || e.name === 'sentence') return; const j = s.u.tok.findIndex(t => t.a <= e.charIndex && e.charIndex < t.b); const m = mark('say'); m.clear(); const r = j >= 0 && still(s, j); if (r) m.add(r); };
    u.onend = () => { if (!mine()) return; recordMet(s); say(i + 1); };
    u.onerror = e => { if (!mine()) return; if (!/interrupted|canceled/.test(e.error)) v.note = 'Ses çalınamadı.'; halt(); };
    speechSynthesis.cancel(); speechSynthesis.speak(u);
    const r = range(s, 0, s.t.length), m = mark('now'); m.clear(); mark('say').clear();
    if (r) { m.add(new StaticRange(r)); if (!was || inView(was)) { const q = r.getBoundingClientRect(); if (q.top < 40 || q.bottom > innerHeight - 100) show(r, .24); } }
    bar();
  }
  function tally(send) {
    const v = voice;
    if (v.t0) { v.sec += Math.min(90, (Date.now() - v.t0) / 1000); v.t0 = 0; }
    if (v.sec >= (send ? 1 : 20)) { const sec = Math.round(v.sec); v.sec = 0; Z.send('listened', { sec }).catch(() => { v.sec += sec; }); }
  }
  /** silent, but ready to go on with the same sentence */
  function hush() { const was = voice.u; voice.u = null; tally(true); if (was) speechSynthesis.cancel(); voice.on = false; for (const n of ['now', 'say']) if (marks[n]) marks[n].clear(); bar(); }
  function halt() { voice.held = false; hush(); }

  /* ---------- a selection: its words, and its Turkish if this Mac can translate ---------- */
  function chosen() {
    const sel = getSelection(); if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
    const r = sel.getRangeAt(0), text = sel.toString().replace(/[\u00AD\u200B]/g, '').replace(/\s+/g, ' ').trim();
    return text && doc.body.contains(r.commonAncestorContainer) ? { r, text, n: (text.match(/\p{L}{2,}/gu) || []).length } : null;
  }
  const canNative = () => {
    const l = Z.trLang(st?.settings);
    if (st?.nativeLangs) return (l === 'tr' ? st.nativeLangs.tr : st.nativeLangs['de_' + l]) === 'installed';
    return !!st?.native;
  };
  function offer() {
    const c = on && phase === 'ok' && !card.isOpen && !box ? chosen() : null;
    if (pill) { pill.remove(); pill = null; }
    rail();
    if (!c || c.n < 2 || c.text.length > 1500 || c.r.commonAncestorContainer.parentElement?.closest(EDIT)) return;
    const q = [...c.r.getClientRects()].pop(), o = origin(); if (!q) return;
    pill = h('button.pill', { type: 'button', on: { mousedown: e => e.preventDefault(), click: () => openBox(c.text, c.r) } }, canNative() ? 'Çevir' : 'Kelimeleri göster');
    root.append(pill); rail();
    pill.style.left = Math.max(8, Math.min(doc.documentElement.clientWidth - pill.offsetWidth - 8, q.right - pill.offsetWidth / 2)) - o.left + 'px';
    pill.style.top = (q.bottom + 48 < innerHeight ? q.bottom + 8 : q.top - 44) - o.top + 'px';
  }
  function closeBox() {
    if (pill) { pill.remove(); pill = null; }
    if (box) {
      if (box._scWatch) box._scWatch.stop();
      if (Z.stopSpeak) Z.stopSpeak(box);
      const back = box._back, restore = box.contains(root.activeElement);
      box.remove(); box = null; if (restore && back?.isConnected) back.focus({ preventScroll: true }); leave();
    }
    rail();
  }

  async function openBox(text, r) {
    if (dead) return;
    if (list) toggleList(false);
    if (rset) toggleSettings(false);
    const back = root.activeElement?.matches(':focus-visible') ? root.activeElement : null;
    const kept = r && r.cloneRange(); let at = r && r.getBoundingClientRect();
    if (!at || !at.width) at = new DOMRect(innerWidth / 2, 60, 0, 0);
    closeBox(); card.close(); mount();
    const toLang = Z.trLang(st?.settings), toName = Z.trLangName(toLang), langKey = toLang === 'tr' ? 'tr' : 'de_' + toLang;
    const real = source(r?.startContainer);
    const parts = Z.readerSentences(text).map(({ t }) => ({ t, tok: null, source: real })), rows = h('div'), tr = h('div', { 'aria-live': 'polite' }), me = box = h('div.card.box', { role: 'dialog', 'aria-label': `Almanca metin ve ${toName} çevirisi`, tabIndex: -1 });
    me._back = back;
    const ib = (icon, label, f) => h('button.ib', { type: 'button', title: label, 'aria-label': label, on: { click: f } }, Z.icon(icon, 18));
    let trText = '', savedQuoteId = '', savingQuote = false;

    const copyBtn = h('button.ib', {
      type: 'button', hidden: true, title: 'Çeviriyi kopyala', 'aria-label': 'Çeviriyi kopyala',
      on: {
        click: () => {
          if (!trText || !navigator.clipboard) return;
          navigator.clipboard.writeText(trText).then(() => {
            copyBtn.classList.add('copied'); copyBtn.replaceChildren(Z.icon('check', 16));
            setTimeout(() => { copyBtn.classList.remove('copied'); copyBtn.replaceChildren(Z.icon('copy', 16)); }, 1200);
          }).catch(() => {});
        }
      }
    }, Z.icon('copy', 16));

    const saveBtn = h('button.ib', {
      type: 'button', title: 'Replik Defteri’ne kaydet', 'aria-label': 'Replik Defteri’ne kaydet',
      on: {
        click: async () => {
          if (savingQuote) return;
          savingQuote = true; saveBtn.disabled = true;
          try {
            if (savedQuoteId) {
              await Z.send('unsaveQuote', { id: savedQuoteId });
              savedQuoteId = '';
              saveBtn.classList.remove('qsv');
              saveBtn.title = 'Replik Defteri’ne kaydet';
              saveBtn.setAttribute('aria-label', saveBtn.title);
              saveBtn.replaceChildren(Z.icon('bookmark', 18));
            } else {
              const rec = await Z.send('saveQuote', { d: { de: text, tr: trText, title: real.title, url: real.url, t: real.t, ...(real.id ? { textId: real.id } : {}), ...(trText ? { trAuto: 1 } : {}) }, pic: '' });
              savedQuoteId = rec && rec.id || '1';
              saveBtn.classList.add('qsv');
              saveBtn.title = 'Replik Defteri’ne kaydedildi (kaldırmak için tıkla)';
              saveBtn.setAttribute('aria-label', saveBtn.title);
              saveBtn.replaceChildren(Z.icon('bookmarkFill', 18));
            }
          } catch {}
          savingQuote = false; saveBtn.disabled = false;
        }
      }
    }, Z.icon('bookmark', 18));

    const explainEl = Z.makeExplain ? Z.makeExplain({
      getText: () => text,
      getTr: () => trText,
      onChange: () => put(),
      alive: () => box === me
    }) : null;
    const scrollEl = h('div.scroll', null, h('p.de', { lang: 'de' }, text), tr, explainEl, rows);
    me.append(h('div.top', null, h('b.grow', null, 'Seçtiğin metin'), h('button.ib', { type: 'button', title: 'Dinle', 'aria-label': 'Dinle', on: { click: ev => Z.speakFrom ? Z.speakFrom(ev.currentTarget, text, st.settings) : Z.speak(text, st.settings) } }, Z.icon('speak', 18)), copyBtn, saveBtn, ib('close', 'Kapat', closeBox)), scrollEl);
    root.append(me);
    if (Z.watchScroll) me._scWatch = Z.watchScroll(scrollEl);
    const put = () => { if (box !== me) return; const q = kept && kept.startContainer.isConnected && kept.getBoundingClientRect(); if (q && q.width) at = q; Z.place(me, at, origin(), bounds()); if (me._scWatch) me._scWatch.sync(); };
    put(); me.put = put; rail();
    if (back) me.focus({ preventScroll: true });

    const showHint = why => {
      if (box !== me || trText || tr.querySelector('.hint')) return;
      const msg = why === 'supported'
        ? Z.isChrome ? `Almanca–${toName} dil paketini Replik › Ayarlar › Çeviri ve çevrimdışı bölümünden kontrol et.` : `Almanca–${toName} dil paketi indirilmedi; Replik uygulamasından veya Ayarlar › Çeviri ve çevrimdışı bölümünden indirebilirsin.`
        : 'Cihazda çeviri kapalı; aşağıdaki kelimelere tıklayabilirsin.';
      tr.replaceChildren(h('p.hint', null, msg));
      put();
    };
    /* the Mac needs about 0.7 s for a sentence: show each part as soon as it is there */
    const translate = async () => {
      const line = h('p.tr', { lang: toLang });
      for (let i = 0, all = ''; i < parts.length; i += 2) {
        const p = parts.slice(i, i + 2), res = await Z.send('translate', { from: 'de', to: toLang, lines: p.map(p => ({ h: Z.hash(p.t), t: p.t })) }).catch(() => null);
        if (box !== me) return;
        if (!res || !res.native) {
          if (res && res.native === false) {
            if (st.nativeLangs) st.nativeLangs[langKey] = res.why || 'unsupported';
            else if (toLang === 'tr') st.native = false;
          }
          showHint(res?.why); return;
        }
        all = [all, ...p.map(p => res.tr[Z.hash(p.t)])].filter(Boolean).join(' ');
        if (!all) continue;
        trText = all; copyBtn.hidden = false;
        if (!line.isConnected) { tr.replaceChildren(h('p.lang', null, `${toName} (otomatik)`), line); tr.style.marginBottom = '10px'; }
        line.textContent = all + (i + 2 < parts.length ? ' …' : ''); put();
      }
      if (box !== me) return;
      if (savedQuoteId && trText) Z.send('patchQuote', { id: savedQuoteId, p: { tr: trText } }).catch(() => {});
      if (!trText) showHint();
    };
    if (st.nativeLangs ? st.nativeLangs[langKey] && st.nativeLangs[langKey] !== 'installed' : st.native === false && toLang === 'tr') showHint(st.nativeLangs?.[langKey]);
    else translate();
    await look_up(parts); if (box !== me) return;
    const one = { tok: rebased(parts), heads };
    me.again = () => {
      const s = Z.summary(one, st), first = new Map();
      one.tok.forEach((l, i) => l.forEach((t, j) => { const id = t.c[0] && t.c[0][0], hd = heads[id]; if (id != null && hd && !t.f && hd[1][0] !== 'e' && !(t.k && t.k[1] < j) && !first.has(id)) first.set(id, { id, h: hd, n: 1, i, j, s: Z.status(st, hd[0], hd[1], hd[2]) }); }));
      const ex = x => { const p = parts[x.i], t = p.tok[x.j]; return { p, t, ex: example(p, t) }; };
      rows.replaceChildren(...[...first.values()].filter(x => x.s !== 'known' || s.all < 9).slice(0, 60).map(x => Z.wordRow(x, {
        look: (x, q) => { const { p, t, ex: e } = ex(x); return card.open(Z.request(t, heads, p.t, x.j, p.tok, e, undefined, says(p)), q); },
        keep: xs => Z.send('saveMany', { list: xs.map(x => { const { p, t, ex: e } = ex(x); return { id: x.id, ex: e(p.t.slice(t.a, t.b)) }; }) }), where: 'Bu metinde'
      })));
      put();
    };
    me.again();
  }

  /** "Replik: “%s” ne demek?" in the context menu: a word opens its card, more than a word the box. Works without the reading mode too. */
  async function look(text) {
    if (dead) return;
    const c = chosen(); text = (c ? c.text : text).trim(); if (!text) return;
    mount(); await boot(); if (dead) return;
    if (text.split(/\s+/).length > 1) return openBox(text, c && c.r);
    let s = null, j = -1;
    if (c && c.r.startContainer.nodeType === 3) {
      let el = c.r.startContainer.parentElement; while (el !== doc.body && /^(inline|contents)/.test(getComputedStyle(el).display)) el = el.parentElement;
      const run = Z.textRuns(el).find(r => r.seg.some(x => x.node === c.r.startContainer)), lead = /^\s*/.exec(c.r.toString())[0].length, p = run ? Z.unseat(run, c.r.startContainer, Math.min(c.r.startContainer.data.length, c.r.startOffset + lead)) : -1;
      s = p < 0 ? null : cut(run).find(s => s.at <= p && p < s.at + s.t.length);
      if (s) { if (!s.u.tok) await look_up([s.u]); j = s.u.tok?.findIndex(t => s.at + t.a <= p && p < s.at + t.b) ?? -1; }
    }
    if (dead) return;
    if (j >= 0) return openWord(s, j);
    const u = { t: text, tok: null }; await look_up([u]);
    if (dead) return;
    const t = u.tok[0]; if (!t) return leave();
    const q = c ? c.r.getBoundingClientRect() : new DOMRect(innerWidth / 2, 60, 0, 0);
    card.open(Z.request(t, heads, text, 0, u.tok, () => ({})), q);
  }

  /* ---------- on and off ---------- */
  async function start2() {
    try { await boot(); if (on && !dead) { garden(3e5); await scan(); } } catch (e) { if (on) { phase = 'err'; why = e.message; bar(); } }
  }
  function start() {
    if (dead) return;
    on = true; scrolled = false; phase = 'load'; dim = null; over = open = null; linkLock = false; metSeen.clear(); mount(); makeBar(); bar();
    off = new AbortController(); const s = { signal: off.signal }, cap = { capture: true, signal: off.signal };
    io = new IntersectionObserver(es => { for (const e of es) e.isIntersecting ? near.add(e.target) : near.delete(e.target); paintSoon(); }, { rootMargin: '600px 0px' });
    mo = new MutationObserver(ms => { if (ms.some(m => m.target !== doc.documentElement || !host.isConnected || [...m.addedNodes].some(n => n !== host))) soon(); });
    mo.observe(doc.documentElement, { childList: true, characterData: true, subtree: true });
    if (Z.readerRoot) {
      Z.readerRoot.addEventListener('focusin', e => { if (e.target.matches('.oku-de')) focusRead(e.target); }, s);
      Z.readerRoot.addEventListener('focusout', () => { focusWord = null; tint('hover'); }, s);
    }
    addEventListener('click', onClick, cap); addEventListener('pointermove', onMove, { ...cap, passive: true });
    // Tab scrolls the page by itself, which must not take the bar away from the keyboard
    addEventListener('keydown', e => { if (e.key === 'Tab') { tabbing = true; rail(); } }, cap);
    for (const type of ['pointerdown', 'wheel', 'touchstart']) addEventListener(type, () => { tabbing = false; }, { ...cap, passive: true });
    let t = 0, c = 0; const direction = Z.readerScroll(scrollY);
    addEventListener('scroll', () => {
      scrolled = direction(scrollY); rail();
      if (!t) t = setTimeout(() => {
        t = 0; if (card.isOpen) card.place(); if (box) box.put();
        if (pill) offer();
        if ([...near].some(el => byEl.get(el) && byEl.get(el).n > 40)) paintSoon();
      }, 120);
    }, { ...cap, passive: true });
    doc.addEventListener('selectionchange', () => { clearTimeout(c); c = setTimeout(offer, 260); }, s);
    off.signal.addEventListener('abort', () => { clearTimeout(t); clearTimeout(c); }, { once: true });
    addEventListener('resize', () => { if (card.isOpen) card.place(); if (box) box.put(); paintSoon(); }, s);
    addEventListener('pagehide', () => { if (voice.on) halt(); }, s);
    small.addEventListener('change', bar, s);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paintSoon, s);
    start2();
  }
  function stop() {
    if (!on) return;
    halt(); on = false; linkLock = false; metSeen.clear(); off.abort(); io.disconnect(); mo.disconnect(); clearTimeout(timer); timer = 0; cancelAnimationFrame(painting); painting = 0; cancelAnimationFrame(frame); frame = 0;
    if (card.isOpen) card.close(); toggleList(false); toggleSettings(false); closeBox();
    ui.el.remove(); ui = null; runs = []; near.clear(); byNode = new Map(); byEl = new Map(); sum = null; voice.list = []; voice.rem = null; voice.from = null; voice.note = '';
    clearTimeout(shelfTimer); shelfNote?.remove(); shelfNote = null; focusWord = null;
    unmark(); host.remove();
  }
  const lifeCapture = { capture: true, signal: life.signal };
  addEventListener('keydown', e => { if (host?.isConnected) onKey(e); }, lifeCapture);
  addEventListener('click', e => { if (!on && host?.isConnected && !inside(e)) { card.close(); closeBox(); } }, lifeCapture);
  Z.stale(() => {
    dead = true; stop(); life.abort(); garden?.dispose();
    card?.close(); closeBox(); host?.remove(); unmark();
  });

  Object.assign(Z.ops, {
    read() { on ? stop() : start(); return { on }; },
    look(text) { look(text || '').catch(e => console.warn('Replik', e)); return { on }; },
    stop() { stop(); return { on }; }
  });
  Z.ops.state ||= () => on ? { reader: true, cov: sum && sum.all ? sum.ok / sum.all : null, fresh: sum ? sum.fresh.length : 0 } : null;
})(globalThis.Zeile ||= {});
