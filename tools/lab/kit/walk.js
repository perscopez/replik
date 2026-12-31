// Used by `walk`: describes the focused element after each Tab. The page keeps the styles every control had before it was focused, so a ring is "something visibly changed".
const roots = [], scan = r => { roots.push(r); for (const e of r.querySelectorAll('*')) if (e.shadowRoot) scan(e.shadowRoot); }; scan(document);
const every = sel => roots.flatMap(r => [...r.querySelectorAll(sel)]);
const FOCUS = 'a[href],button,input,select,textarea,summary,video,audio,[tabindex],[contenteditable=true]';
const look = e => { if (!e) return ''; const c = getComputedStyle(e), b = getComputedStyle(e, '::before'), a = getComputedStyle(e, '::after'); return [c.outlineStyle, c.outlineWidth, c.outlineColor, c.boxShadow, c.borderTopColor, c.backgroundColor, c.textDecorationLine, c.opacity, a.boxShadow, a.borderTopColor, b.backgroundColor, a.backgroundColor, a.opacity].join(); };
const near = e => [e, e.parentElement, e.parentElement?.parentElement, e.nextElementSibling];
if (!window.__walk) {
  const w = window.__walk = { base: new Map(), id: new Map(), n: 0 };
  for (const e of every(FOCUS)) for (const x of near(e)) if (x && !w.base.has(x)) w.base.set(x, look(x));
  return 'ready';
}
const w = window.__walk;
let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
if (!a || a === document.body || a === document.documentElement) return { out: true };
const txt = e => (e?.textContent || '').replace(/\s+/g, ' ').trim();
const byIds = (e, ids) => ids.split(/\s+/).map(i => txt(e.getRootNode().getElementById(i))).join(' ').trim();
const nameOf = e => (e.getAttribute('aria-labelledby') && byIds(e, e.getAttribute('aria-labelledby'))) || e.getAttribute('aria-label') || [...(e.labels || [])].map(txt).join(' ') || (e.matches('input,select,textarea') ? e.getAttribute('title') || e.placeholder : [...e.childNodes].map(n => n.nodeType === 3 ? n.data : n.getAttribute?.('aria-hidden') === 'true' ? '' : n.getAttribute?.('aria-label') || n.getAttribute?.('alt') || n.textContent).join(' ').replace(/\s+/g, ' ').trim()) || e.getAttribute('title') || '';
const roleOf = e => e.getAttribute('role') || ({ a: 'link', button: 'button', select: 'list', textarea: 'textbox', summary: 'disclosure', video: 'video' })[e.localName] || (e.localName === 'input' ? ({ search: 'search', checkbox: 'checkbox', radio: 'radio', range: 'slider', file: 'file', button: 'button' })[e.type] || 'textbox' : e.localName);
let id = w.id.get(a); const again = !!id; if (!id) w.id.set(a, id = ++w.n);
await new Promise(r => setTimeout(r, 40));
const r = a.getBoundingClientRect();
const c = getComputedStyle(a), outlined = c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0 && !/rgba\([^)]*, 0\)|transparent/.test(c.outlineColor);
const changed = near(a).some(x => x && w.base.has(x) && w.base.get(x) !== look(x));
const caret = a.matches('input:not([type=checkbox],[type=radio],[type=range],[type=file]),textarea');
const root = a.getRootNode(), hit = r.width && root.elementFromPoint?.(Math.min(Math.max(r.x + r.width / 2, 0), innerWidth - 1), Math.min(Math.max(r.y + r.height / 2, 0), innerHeight - 1));
const flags = [];
if (!outlined && !changed && !caret) flags.push('no-ring');
if (!r.width || !r.height || a.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) === false) flags.push('unseen');
else if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) flags.push('off-screen');
else if (hit && hit !== a && !a.contains(hit) && !hit.contains(a) && !(a.labels && [...a.labels].some(l => l.contains(hit)))) flags.push('covered-by ' + hit.localName + '.' + hit.className.toString().split(' ')[0]);
if (!nameOf(a)) flags.push('no-name');
const states = ['aria-expanded', 'aria-pressed', 'aria-selected', 'aria-current', 'aria-checked'].filter(k => a.hasAttribute(k)).map(k => k.slice(5) + '=' + a.getAttribute(k));
return { id, again, line: `${roleOf(a)} "${nameOf(a).slice(0, 60)}" ${a.localName}${a.id ? '#' + a.id : ''}${a.classList.length ? '.' + [...a.classList].slice(0, 2).join('.') : ''} @${Math.round(r.x)},${Math.round(r.y + scrollY)} ${states.join(' ')}${flags.length ? '  !! ' + flags.join(' · ') : ''}` };
