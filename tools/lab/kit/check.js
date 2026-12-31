// looks at the page as it stands: overflow, cut-off text, contrast, names and states of controls, heading outline, pictures without a text choice, broken strings, tiny type; on a touch copy (REPLIK_FINGER=1) also targets under 44 px and controls only a pointer can find. Returns findings only.
const out = {}, add = (k, e, x) => { const l = out[k] ||= []; const s = label(e) + (x ? ' · ' + x : ''); if (!l.includes(s)) l.push(s); };
const label = e => { let c = typeof e.className === 'string' ? e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''; const h = e.getRootNode().host; return (h ? (h.id ? '#' + h.id : h.tagName.toLowerCase()) + ' ' : '') + e.tagName.toLowerCase() + (e.id ? '#' + e.id : c ? '.' + c : '') + ' "' + (e.textContent || e.value || '').trim().replace(/\s+/g, ' ').slice(0, 34) + '"'; };
const all = [], walk = r => { for (const e of r.querySelectorAll('*')) { all.push(e); if (e.shadowRoot) walk(e.shadowRoot); } }; walk(document);
const up = e => e.parentElement || (e.assignedSlot) || e.getRootNode().host || null;
const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true }), memo = new Map();
const rgba = c => { if (memo.has(c)) return memo.get(c); cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data, r = [d[0], d[1], d[2], d[3] / 255]; memo.set(c, r); return r; };
const over = (a, b) => { const k = a[3]; return [0, 1, 2].map(i => a[i] * k + b[i] * (1 - k)).concat(1); };
const lum = c => { const f = v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
// (text with a shadow sits over a moving picture, where no one colour is behind it)
const back = e => { if (getComputedStyle(e).textShadow !== 'none') return null; const st = []; for (let p = e; p; p = up(p)) { const s = getComputedStyle(p); if (s.backgroundImage !== 'none' || p.tagName === 'VIDEO' || p.tagName === 'IMG') return null; const c = rgba(s.backgroundColor); if (c[3] > 0) { st.push(c); if (c[3] > .99) break; } if (s.position === 'fixed' || s.position === 'absolute') { if (!st.length || st[st.length - 1][3] < .99) { let q = up(p), solid = false; for (; q; q = up(q)) if (rgba(getComputedStyle(q).backgroundColor)[3] > .99) { solid = true; break; } if (!solid) break; } } } let b = matchMedia('(prefers-color-scheme:dark)').matches ? [0, 0, 0, 1] : [255, 255, 255, 1]; for (const c of st.reverse()) b = over(c, b); return b; };
const NAMED = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=menuitem],[role=option],[role=checkbox],[role=switch]';
const refs = (e, ids) => ids.trim().split(/\s+/).map(i => e.getRootNode().getElementById?.(i) || null);
// what VoiceOver reads from inside a control: decoration and hidden parts are not said
const said = e => [...e.childNodes].map(n => n.nodeType === 3 ? n.data : n.nodeType !== 1 || n.getAttribute('aria-hidden') === 'true' || getComputedStyle(n).display === 'none' ? '' : n.getAttribute('aria-label') || n.getAttribute('alt') || (n.tagName.toLowerCase() === 'svg' ? n.querySelector('title')?.textContent || '' : said(n))).join(' ').replace(/\s+/g, ' ');
const seen = e => e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true }) !== false && (() => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; })();
const W = innerWidth, sw = document.scrollingElement.scrollWidth; if (sw > W + 1) out.page = ['page is ' + sw + ' px wide in a ' + W + ' px window'];
const inScroller = e => { for (let p = up(e); p; p = up(p)) { const s = getComputedStyle(p); if (/auto|scroll|hidden|clip/.test(s.overflowX) && p !== document.body && p !== document.documentElement) return true; } return false; };
const finger = !!globalThis.Zeile?.finger, CTL = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=menuitem],[role=checkbox],[role=switch]';
// a finger target: the control (or its label) is 44 px each way, or the 44 px around its middle answer for it; links and words inside running text are not targets of their own
const small = e => { const inline = getComputedStyle(e).display === 'inline' && [...e.parentNode.childNodes].some(n => n.nodeType === 3 && n.data.trim()); if (inline) return null; const b = [e, e.closest('label'), ...(e.labels || [])].filter(Boolean).map(x => x.getBoundingClientRect()); if (b.some(r => r.width >= 43.5 && r.height >= 43.5)) return null; const x0 = scrollX, y0 = scrollY; e.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }); const r = e.getBoundingClientRect(), cx = r.x + r.width / 2, cy = r.y + r.height / 2, root = e.getRootNode(), mine = (x, y) => { const h = root.elementFromPoint?.(x, y); return !h && (x < 0 || y < 0 || x > innerWidth || y > innerHeight) || h === e || e.contains(h) || h?.closest?.('label')?.contains(e); }; const hit = cy > 0 && cy < innerHeight && [[-21, 0], [21, 0], [0, -21], [0, 21]].every(([x, y]) => mine(cx + x, cy + y)); scrollTo(x0, y0); return hit ? null : Math.round(r.width) + '×' + Math.round(r.height); };
for (const e of all) {
  if (/^(SCRIPT|STYLE|LINK|META|HEAD|TITLE|TEMPLATE|NOSCRIPT)$/.test(e.tagName) || e.closest('svg') && e.tagName !== 'svg') continue;
  if (e.tagName === 'IMG' && e.complete && !e.naturalWidth && e.getAttribute('src') && seen(e)) add('brokenImage', e, e.src.slice(0, 80));
  if (finger && e.matches(CTL) && !e.disabled) { const r = e.getBoundingClientRect(); let op = 1; for (let p = e; p; p = up(p)) op *= +getComputedStyle(p).opacity; if (r.width > 1 && r.height > 1 && op === 0 && getComputedStyle(e).visibility === 'visible' && !e.closest('[inert]') && e.type !== 'file' && !e.getAnimations().length) add('pointerOnly', e); }
  if (!seen(e)) continue;
  if (finger && e.matches(CTL) && !e.disabled) { const x = small(e); if (x) add('smallTarget', e, x); }
  const s = getComputedStyle(e), r = e.getBoundingClientRect();
  if (sw > W + 1 && r.right > W + 1 && !inScroller(e) && r.width <= W * 3) add('wide', e, Math.round(r.right) + ' px');
  const own = [...e.childNodes].filter(n => n.nodeType === 3 && n.data.trim()).map(n => n.data.trim()).join(' ');
  if (own) {
    if (/(^|[\s·(>])(null|undefined|NaN|\[object \w+\])($|[\s·)<,.])/.test(own)) add('badText', e);
    const px = parseFloat(s.fontSize), ghost = e.closest('[aria-hidden=true]');
    if (px < 11.9 && !ghost) add('tinyType', e, px + ' px');
    const bg = back(e); if (bg) { const c = rgba(s.color); let op = 1, fading = false; for (let p = e; p; p = up(p)) { op *= parseFloat(getComputedStyle(p).opacity); fading ||= p.getAnimations?.().some(x => x.playState === 'running'); } const fg = over([c[0], c[1], c[2], c[3] * op], bg), a = lum(fg), b = lum(bg), k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05), big = px >= 24 || px >= 18.6 && +s.fontWeight >= 700; const off = e.closest(':disabled,[aria-disabled=true]'); if (k < (big ? 3 : 4.5) && !off && !ghost && !fading) add('contrast', e, k.toFixed(2)); }
    if (/hidden|clip/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1 && s.textOverflow !== 'ellipsis' && s.display !== 'inline' && !s.webkitLineClamp?.match(/\d/) && e.clientWidth > 4) add('cut', e, e.scrollWidth + '>' + e.clientWidth);
  }
  if (e.matches(NAMED) && !e.closest('[aria-hidden=true]')) {
    const lb = e.getAttribute('aria-labelledby'), nm = e.getAttribute('aria-label') || lb && refs(e, lb).map(x => x?.textContent || '').join(' ') || (/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) ? [...(e.labels || [])].map(l => l.textContent).join(' ') || e.title || (e.type === 'submit' || e.type === 'button' ? e.value : '') : said(e) || e.title);
    if (!nm || !nm.trim()) add('noName', e, e.placeholder ? 'only placeholder: ' + e.placeholder : (e.outerHTML || '').slice(0, 90));
  }
  if (e.matches('[role=dialog],[role=radiogroup],[role=group],[role=region],[role=menu],[role=listbox],[role=tablist]') && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby')) add('noGroupName', e);
  if (e.closest('[aria-hidden=true]')) { if (e.matches(NAMED) && e.tabIndex >= 0 && !e.disabled && !e.closest('[inert]')) add('hiddenButFocusable', e); continue; }
  if (e.tagName === 'IMG' && !e.hasAttribute('alt')) add('pictureReadOut', e, (e.getAttribute('src') || '').slice(-40));
  if (e.tagName.toLowerCase() === 'svg' && !e.getAttribute('aria-label') && !e.querySelector('title') && !e.closest('button[aria-label],a[aria-label]')) add('pictureReadOut', e, e.parentElement?.className);
  if (e.hasAttribute('aria-haspopup') && !e.hasAttribute('aria-expanded')) add('state', e, 'opens something, no aria-expanded');
  if (e.getAttribute('role') === 'tab' && !e.hasAttribute('aria-selected')) add('state', e, 'tab without aria-selected');
  if (e.hasAttribute('aria-selected') && !e.matches('[role=tab],[role=option],[role=row],[role=gridcell]')) add('state', e, 'aria-selected means nothing on this role');
  if (e.matches('button,[role=button]') && e.matches('.on,.active,.sel,.is-on,.open') && !['aria-pressed', 'aria-selected', 'aria-current', 'aria-expanded', 'aria-checked'].some(k => e.hasAttribute(k))) add('state', e, 'looks chosen, no state');
  for (const k of ['aria-labelledby', 'aria-controls', 'aria-describedby', 'aria-activedescendant']) { const v = e.getAttribute(k); if (v && refs(e, v).some(x => !x) && !(k === 'aria-controls' && e.getAttribute('aria-expanded') === 'false')) add('deadRef', e, k + '=' + v); }
  if (e.hasAttribute('aria-live') || /^(status|alert|log)$/.test(e.getAttribute('role'))) for (let p = up(e); p; p = up(p)) if (p.hasAttribute?.('aria-live') || /^(status|alert|log)$/.test(p.getAttribute?.('role'))) { add('saidTwice', e, 'live region inside a live region'); break; }
}
// the outline: what a VoiceOver user jumps through; headings hidden for the eye count, headings in closed or hidden parts do not
const heads = all.filter(e => (/^H[1-6]$/.test(e.tagName) || e.getAttribute('role') === 'heading') && !e.closest('[aria-hidden=true],[inert]') && e.checkVisibility({ visibilityProperty: true }) && !e.getRootNode().host).map(e => [e, +e.getAttribute('aria-level') || +e.tagName[1] || 2]);
const article = document.body.matches('[data-foreign]') || !/^(safari-web-extension|moz-extension|chrome-extension|replik-lab|file):$/.test(location.protocol) && !document.querySelector('#main');
if (!article) { let last = 0; for (const [e, n] of heads) { if (!e.textContent.trim()) add('outline', e, 'empty heading'); if (n > last + 1) add('outline', e, last ? 'h' + n + ' after h' + last : 'first heading is h' + n); last = n; } const h1 = heads.filter(x => x[1] === 1); if (h1.length > 1) for (const [e] of h1) add('outline', e, 'second h1'); if (!h1.length && !document.querySelector('[role=dialog]')) out.outline = (out.outline || []).concat('no h1'); }
const ids = {}; for (const e of document.querySelectorAll('[id]')) ids[e.id] = (ids[e.id] || 0) + 1; const dup = Object.keys(ids).filter(k => ids[k] > 1); if (dup.length) out.doubleId = dup;
for (const k in out) if (out[k].length > 7) out[k] = out[k].slice(0, 7).concat('… ' + (out[k].length - 7) + ' more');
return Object.keys(out).length ? out : 'ok';
