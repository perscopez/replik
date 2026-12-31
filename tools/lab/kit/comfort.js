// The system's comfort settings, as far as a page can stand in for them: every media rule that asks for one is switched
// on where it is, then what still moves is listed (eval this file in a page; `k <name> eval "$(cat comfort.js)" [tab]`).
const asks = /prefers-reduced-motion:\s*reduce|prefers-contrast:\s*more|prefers-reduced-transparency:\s*reduce/;
const roots = [document], all = [];
for (let i = 0; i < roots.length; i++) for (const e of roots[i].querySelectorAll('*')) { all.push(e); if (e.shadowRoot) roots.push(e.shadowRoot); }
let switched = 0;
const walk = rules => { for (const r of rules) { if (r.media && asks.test(r.media.mediaText)) { r.media.mediaText = 'all'; switched++; } if (r.cssRules) walk(r.cssRules); } };
for (const root of roots) for (const sh of [...root.styleSheets, ...(root.adoptedStyleSheets || [])]) { try { walk(sh.cssRules); } catch {} }
const moves = /(^|, )(all|transform|translate|scale|rotate|width|height|top|left|right|bottom|inset|margin|padding|grid-template-rows|max-height|flex-basis)/;
const out = {}, add = (k, e, x) => { const n = e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : ''); (out[k] ||= new Set()).add(n + ' · ' + x); };
await new Promise(r => setTimeout(r, 60));
for (const e of all) for (const pseudo of [null, '::before', '::after']) {
  const s = getComputedStyle(e, pseudo); if (pseudo && s.content === 'none') continue; if (!e.getClientRects().length) continue;
  if (s.animationName !== 'none' && parseFloat(s.animationDuration) > 0) add('animates', e, (pseudo || '') + s.animationName + ' ' + s.animationDuration + ' ×' + s.animationIterationCount);
  const prop = s.transitionProperty.split(', '), dur = s.transitionDuration.split(', ');
  const m = prop.filter((p, i) => parseFloat(dur[i % dur.length]) > .001 && moves.test(p));
  if (m.length) add('slides', e, (pseudo || '') + m.join('+'));
  if (s.scrollBehavior === 'smooth') add('smoothScroll', e, '');
}
const res = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].slice(0, 30)]));
return Object.keys(res).length ? { switched, ...res } : 'still (' + switched + ' rules switched on)';
