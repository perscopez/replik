/* Replik: the shared controls. Every page and panel builds its search field, choice list, filter row, fold, menu, picture frame
   and empty state here, so that they look and behave the same everywhere. Their styles are the sheet 'ctl' in ui/style.js. */
(function (Z) {
  'use strict';
  const h = Z.h, P = Z.part = {};
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const NOW = '[aria-pressed=true], [aria-current]:not([aria-current=false]), [aria-selected=true]';

  /** Search field. on(text) runs shortly after typing stops, at once with Enter. → element; .input is the field, .set(text) fills it silently */
  P.search = function ({ placeholder = 'Ara', label, value = '', on, wait = 140, key, ...rest } = {}) {
    let t = 0, last = value;
    const say = () => { clearTimeout(t); if (input.value !== last) { last = input.value; if (on) on(last); } };
    const mark = () => { box.toggleAttribute('data-full', !!input.value); };
    const input = h('input', { type: 'search', placeholder, 'aria-label': label || placeholder, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search', ...rest, value, on: {
      input: e => { mark(); clearTimeout(t); if (!e.isComposing) t = setTimeout(say, wait); },
      compositionend: () => { mark(); say(); },
      keydown: e => { if (e.isComposing) return; if (e.key === 'Enter') say(); else if (e.key === 'Escape' && input.value) { e.preventDefault(); e.stopPropagation(); wipe(); } }
    } });
    const wipe = () => { input.value = ''; mark(); say(); input.focus(); };
    const box = h('div.r-search', { role: 'search' }, Z.icon('search', 17), input, key && h('kbd', { 'aria-hidden': 'true' }, key),
      h('button.r-wipe', { type: 'button', 'aria-label': 'Aramayı temizle', title: 'Temizle', on: { click: wipe } }, Z.icon('close', 14)));
    box.input = input; box.set = v => { input.value = last = v || ''; mark(); }; mark();
    return box;
  };

  /** Choice list. options: [value, label] pairs, plain texts or {value, label, off}. → element; .select is the native list */
  P.pick = function ({ options = [], value, label, on, ...rest } = {}) {
    const select = h('select', { 'aria-label': label, title: label, ...rest, on: { change: () => on && on(select.value) } },
      options.map(o => { const [v, l, off] = Array.isArray(o) ? o : typeof o === 'object' ? [o.value, o.label, o.off] : [o, o]; return h('option', { value: v, disabled: !!off, selected: String(v) === String(value) }, l); }));
    const box = h('span.r-pick', null, select, Z.icon('down', 16)); box.select = select; return box;
  };

  /** A row that may be wider than its place: soft edges where more follows, and the chosen entry is always in sight. → el */
  P.rail = function (el, chosen = NOW) {
    el.classList.add('r-rail');
    const edge = () => { const x = Math.abs(el.scrollLeft), more = el.scrollWidth - el.clientWidth; el.toggleAttribute('data-l', x > 4); el.toggleAttribute('data-r', more - x > 4); };
    el.see = (quick = false) => {
      const c = el.querySelector(chosen); edge(); if (!c || el.scrollWidth <= el.clientWidth + 1) return;
      const a = el.getBoundingClientRect(), b = c.getBoundingClientRect();
      if (b.left < a.left + 24 || b.right > a.right - 24) el.scrollBy({ left: b.left - a.left - (a.width - b.width) / 2, behavior: quick || calm() ? 'auto' : 'smooth' });
    };
    el.addEventListener('scroll', edge, { passive: true });
    if (globalThis.ResizeObserver) { let first = true; new ResizeObserver(() => { el.see(first); first = false; }).observe(el); }
    return el;
  };

  /** Filter row, one choice at a time. items: [id, text, count?]. → element; .set(id) marks silently, .count(id, n) */
  P.tabs = function ({ items = [], value, on, label, wrap = false, small = false } = {}) {
    const all = new Map(), box = h('div.r-tabs' + (wrap ? '.wrap' : '') + (small ? '.small' : ''), { role: 'group', 'aria-label': label });
    box.count = (id, n) => { const b = all.get(id); if (!b) return; const s = b.querySelector('small'); if (s) s.remove(); if (n != null) b.append(h('small', null, Z.num ? Z.num(n) : String(n))); };
    box.set = id => { for (const [k, b] of all) b.setAttribute('aria-pressed', String(k === id)); if (box.see) box.see(); };
    for (const it of items) { if (!it) continue; const [id, text, n] = it, b = h('button', { type: 'button', on: { click: () => { box.set(id); if (on) on(id); } } }, text); all.set(id, b); box.append(b); if (n != null) box.count(id, n); }
    box.set(value); return wrap ? box : P.rail(box);
  };

  /** Something to open, with a turning arrow. → details; .body holds the kids */
  P.fold = function (label, { open = false, hint, on, cls = '' } = {}, ...kids) {
    const body = h('div.r-in', null, ...kids), box = h('details.r-fold' + cls, { open, on: { toggle: () => on && on(box.open) } }, h('summary', null, Z.icon('right', 16), h('span', null, label), hint && h('small', null, hint)), body);
    box.body = body; return box;
  };

  let shut = null;
  /** Button with a small menu. items: {label, icon, hint, on, off, danger}, or a function giving them. → button */
  P.menu = function (label, items, { icon = 'more', cls = '' } = {}) {
    const btn = h('button.act.bare.icon' + cls, { type: 'button', 'aria-label': label, title: label, 'aria-haspopup': 'menu', 'aria-expanded': 'false', on: { click: () => (btn.getAttribute('aria-expanded') === 'true' ? shut && shut() : open()) } }, Z.icon(icon, 18));
    const open = () => {
      if (shut) shut();
      const root = btn.getRootNode(), stop = new AbortController(), on = (t, f, o) => addEventListener(t, f, { capture: true, signal: stop.signal, ...o });
      const close = back => { if (shut !== close) return; shut = null; stop.abort(); box.remove(); btn.setAttribute('aria-expanded', 'false'); if (back !== false) btn.focus({ preventScroll: true }); };
      const rows = (typeof items === 'function' ? items() : items).filter(Boolean).map(it => h('button', { type: 'button', role: 'menuitem', tabindex: '-1', disabled: !!it.off, data: it.danger ? { danger: '' } : null, on: { click: e => { close(); if (it.on) it.on(e); } } }, it.icon && Z.icon(it.icon, 16), h('span', null, it.label), it.hint && h('small', null, it.hint)));
      const box = h('div.r-menu', { role: 'menu', 'aria-label': label }, rows), live = rows.filter(r => !r.disabled);
      (root === document ? document.body : root).append(box);
      const r = btn.getBoundingClientRect(), w = box.offsetWidth, t = box.offsetHeight, up = r.bottom + 6 + t > innerHeight - 8 && r.top - t - 6 > 8;
      box.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px'; box.style.top = Math.max(8, up ? r.top - t - 6 : r.bottom + 6) + 'px'; box.dataset.from = up ? 'below' : 'above';
      btn.setAttribute('aria-expanded', 'true'); shut = close; if (live[0]) live[0].focus({ preventScroll: true });
      on('pointerdown', e => { const p = e.composedPath(); if (!p.includes(box) && !p.includes(btn)) close(false); });
      on('scroll', e => { if (e.target !== box) close(false); }); on('resize', () => close(false)); on('blur', e => { if (e.target === window) close(false); });
      on('keydown', e => {
        const i = live.indexOf(root.activeElement), go = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: live.length - 1 }[e.key];
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } else if (e.key === 'Tab') close(); // the default Tab then goes on from the button
        else if (go != null && live.length) { e.preventDefault(); e.stopPropagation(); live[(go + live.length) % live.length].focus(); }
      });
    };
    return btn;
  };

  /** A list that is drawn again must not throw the keyboard back to the top of the page. When the focused control inside root is replaced or removed,
   *  focus goes to its new copy, else to the same control of the item that took its place, else to the heading. Call the returned function when the page changes. */
  P.hold = function (root) {
    const CAN = 'button:not(:disabled),a[href],input:not(:disabled),select,textarea,[tabindex]:not([tabindex="-1"])', OWN = ['data-qid', 'data-id', 'data-key'];
    const key = e => e.localName + '|' + (e.getAttribute('aria-label') || e.textContent.trim().slice(0, 60));
    const all = (sel, box = root) => [...box.querySelectorAll(sel)];
    let last = null;
    root.addEventListener('focusin', ({ target: e }) => {
      const owner = e.closest(OWN.map(a => '[' + a + ']').join()), attr = owner && OWN.find(a => owner.hasAttribute(a)), k = key(e);
      last = { e, k, cls: e.className, i: all(CAN).filter(x => key(x) === k).indexOf(e), attr, id: attr && owner.getAttribute(attr), at: attr ? all('[' + attr + ']').indexOf(owner) : -1 };
    });
    root.addEventListener('focusout', ({ target }) => setTimeout(() => { if (last && last.e === target && target.isConnected && document.activeElement !== target && target.checkVisibility()) last = null; }));
    new MutationObserver(() => {
      const l = last;
      if (!l || l.e.isConnected || document.activeElement !== document.body) return;
      const own = l.attr && root.querySelector('[' + l.attr + '="' + CSS.escape(l.id) + '"]');
      let t = own && (all(CAN, own).find(x => key(x) === l.k) || all(CAN, own).find(x => x.className === l.cls));
      if (!t) { const same = all(CAN).filter(x => key(x) === l.k); t = same[Math.min(Math.max(l.i, 0), same.length - 1)]; }
      if (!t && l.attr) { const list = all('[' + l.attr + ']'), item = list[Math.min(Math.max(l.at, 0), list.length - 1)]; t = item && (item.matches(CAN) ? item : item.querySelector(CAN)); }
      if (!t && (t = root.querySelector('h1,h2'))) t.tabIndex = -1;
      if (t) t.focus({ preventScroll: true });
    }).observe(root, { childList: true, subtree: true });
    return () => { last = null; };
  };

  /** Nothing here yet: says what belongs here and how to get it. act: one button or several */
  P.empty = ({ icon = 'book', title, text, act } = {}) => h('div.r-empty', null, icon && Z.icon(icon, 30), title && h('h3', null, title), text && h('p', null, text), act && h('div.r-acts', null, act));

  /** Thin line of progress, 0..1. → element with .set(v) */
  P.prog = function (v = 0, label) {
    const bar = h('i'), box = h('div.r-prog', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': label }, bar);
    box.set = x => { x = Math.max(0, Math.min(1, x || 0)); bar.style.width = x * 100 + '%'; box.setAttribute('aria-valuenow', Math.round(x * 100)); }; box.set(v); return box;
  };

  /** Top of a page: title, one line below it, actions on the right */
  P.head = ({ title, lead, kids } = {}) => h('header.r-head', null, h('div', null, h('h1', null, title), lead && h('p', null, lead)), kids && h('div.r-acts', null, kids));

  /** Picture in 16:9 with time and progress; without a picture an icon on a quiet ground, never an empty hole */
  P.cover = function ({ src, icon = 'film', time, p, alt = '' } = {}) {
    const box = h('span.r-cover', null, Z.icon(icon, 26), time && h('small', null, time), p > 0 && h('i', { style: { width: Math.min(1, p) * 100 + '%' } }));
    if (src) box.prepend(h('img', { src, alt, loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer', on: { error: e => e.target.remove() } }));
    return box;
  };

  /** Runs fn while the button shows that it works; a second click changes nothing. */
  P.busy = async function (btn, fn) {
    if (btn.getAttribute('aria-busy') === 'true') return;
    btn.setAttribute('aria-busy', 'true');
    try { return await fn(); } finally { btn.removeAttribute('aria-busy'); }
  };

  /** One line to notice. kind: info, warn, error, ok */
  P.note = ({ kind = 'info', text, act } = {}) => h('div.r-note', { data: { kind }, role: kind === 'error' ? 'alert' : 'status' }, Z.icon(kind === 'ok' ? 'check' : kind === 'info' ? 'info' : 'warn', 18), h('span', null, text), act);

  /** Quiet bars where text will come */
  P.load = (n = 3) => h('div.r-wait', { 'aria-hidden': 'true' }, Array.from({ length: n }, (_, i) => h('i', { style: { width: [92, 78, 85, 64][i % 4] + '%' } })));
})(globalThis.Zeile ||= {});
