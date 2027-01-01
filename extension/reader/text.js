/* Replik: finds the German text of a web page and cuts it into sentences. Draws nothing. */
(function (Z) {
  'use strict';

  /** Keeps the German runs. On a German page also the ones too short to tell; elsewhere only what is German for sure. */
  Z.germanRuns = function (runs, lang) {
    let de = 0, no = 0, all = 0;
    for (const r of runs) {
      if (r.ev == null) { r.ev = Z.tongue(r.text); r.n = (r.text.match(/\p{L}+/gu) || []).length; }
      if (r.n > 7) { all += r.n; if (r.ev > 0) de += r.n; if (r.ev < 0) no += r.n; }
    }
    const german = /^de\b/i.test(lang || '') ? !(no > 60 && no > 3 * de)
      : all ? de >= all / 2 : Z.tongue(runs.map(r => r.text).join(' ')) > 0;
    return runs.filter(r => german ? r.ev >= 0 : r.ev > 0);
  };

  /** Ignore sub-8px scroll jitter; a return to the top always reveals the tools. */
  Z.readerScroll = function (y) {
    let travel = 0, hidden = false;
    return next => {
      const dy = next - y; y = next;
      if (dy) travel = Math.sign(dy) === Math.sign(travel) ? travel + dy : dy;
      if (next <= 0 || Math.abs(travel) >= 8) { hidden = next > 0 && travel > 0; travel = 0; }
      return hidden;
    };
  };

  /* ---------- sentences ---------- */
  const cutter = new Intl.Segmenter('de', { granularity: 'sentence' });
  /** → [{at, t}]: a line break always ends a sentence, an abbreviation or an ordinal number never does */
  Z.sentences = function (text) {
    const out = []; let buf = '', at = 0, pos = 0;
    const flush = () => { const t = buf.trim(); if (t) out.push({ at: at + buf.indexOf(t), t }); buf = ''; };
    for (const line of text.split('\n')) {
      for (const { segment, index } of cutter.segment(line)) {
        if (!buf) at = pos + index;
        buf += segment;
        if (Z.isSentenceEnd(buf.trimEnd())) flush();
      }
      flush(); pos += line.length + 1;
    }
    return out;
  };

  /** Soft line breaks within a paragraph are not sentence boundaries. Offsets stay the same. */
  Z.readerSentences = text => Z.sentences(text.replace(/\n/g, ' ')).map(({ at, t }) => ({ at, t: text.slice(at, at + t.length).replace(/\n/g, ' ') }));

  Z.plainLines = text => String(text || '').trim().split(/\n[ \t]*\n+/).flatMap(p => {
    const out = [];
    for (const { t } of Z.readerSentences(p)) {
      let rest = t;
      while (rest.length > 980) {
        const n = rest.lastIndexOf(' ', 980);
        out.push([0, 0, rest.slice(0, n > 0 ? n : 980)]);
        rest = rest.slice(n > 0 ? n + 1 : 980);
      }
      if (rest) out.push([0, 0, rest]);
    }
    return out;
  });

  /** A long sentence cut down to `max` characters around the word at a…b, at a comma if there is one */
  Z.clip = function (t, a, b, max = 230) {
    if (t.length <= max) return t;
    let l = Math.max(0, a - (max - (b - a) >> 1)), r = Math.min(t.length, l + max); l = Math.max(0, r - max);
    if (l) { const m = /[,;:–—]\s+/.exec(t.slice(l, a)); l = Math.min(a, m ? l + m.index + m[0].length : t.indexOf(' ', l) + 1); }
    if (r < t.length) { const s = t.slice(b, r), m = [...s.matchAll(/[,;:–—]\s/g)].pop(); r = Math.max(b, b + (m ? m.index : s.lastIndexOf(' '))); }
    return (l ? '… ' : '') + t.slice(l, r).trim() + (r < t.length ? ' …' : '');
  };

  /* ---------- the text of the page ---------- */
  const SKIP = 'script,style,noscript,template,textarea,input,select,option,code,pre,kbd,samp,svg,math,canvas,audio,video,iframe,object,nav,footer,[data-no-read],button,sup,rt,rp,.mw-editsection,[contenteditable]:not([contenteditable=false]),i[aria-hidden=true],zeile-lesen';
  const PIECE = /[\u00AD\u200B-\u200D\u2060\uFEFF]+|\s+|[^\s\u00AD\u200B-\u200D\u2060\uFEFF]+/g;
  const drop = c => c === 0xAD || c >= 0x200B && c <= 0x200D || c === 0x2060 || c === 0xFEFF;

  /**
   * → [{el, text, seg: [{node, from, at, len}]}] in reading order. One run is the text of one block, whatever tags are inside it.
   * `seg` leads from a place in `text` back to the text node: invisible characters and doubled spaces are left out.
   */
  Z.textRuns = function (top) {
    const runs = []; let no = 0, cur = null, block = top;
    const end = () => { if (cur && /\p{L}{2}/u.test(cur.text)) runs.push(cur); cur = null; };
    const run = () => cur || (cur = { no: no++, el: block, text: '', seg: [], gap: false });
    const gap = () => { if (cur) cur.gap = true; };

    function text(node, lines) {
      for (const m of node.data.matchAll(PIECE)) {
        const s = m[0]; let put = s;
        if (drop(s.charCodeAt(0))) continue;
        if (!s.trim()) {
          if (!cur || !cur.text) continue;
          put = lines && s.includes('\n') ? '\n' : ' ';
          if (/\s$/.test(cur.text)) { if (put === '\n' && !cur.text.endsWith('\n')) cur.text = cur.text.slice(0, -1) + '\n'; continue; }
        }
        const c = run(), last = c.seg[c.seg.length - 1];
        if (c.gap) { c.gap = false; if (c.text && !/[\s([„‚“»/-]$/.test(c.text) && !/^[\s.,;:!?)\]“”‘’«…%/-]/.test(put)) c.text += ' '; }
        if (last && last.node === node && last.from + last.len === m.index && last.at + last.len === c.text.length) last.len += put.length;
        else c.seg.push({ node, from: m.index, at: c.text.length, len: put.length });
        c.text += put;
      }
    }

    /** text that stands beside the flow (a floated box, a layer): its own run, the one around it goes on afterwards */
    function aside(el) { const c = cur, b = block; cur = null; block = el; walk(el); end(); cur = c; block = b; gap(); }

    function visit(el) {
      const tag = el.localName;
      if (tag === 'br') { if (cur && cur.text && !cur.text.endsWith('\n')) cur.text = cur.text.replace(/ $/, '') + '\n'; return; }
      if (tag === 'wbr') return;
      const cs = getComputedStyle(el), d = cs.display;
      if (d === 'none') return;
      const inline = d === 'inline' || d === 'contents' || d.startsWith('ruby');
      if (cs.visibility !== 'visible' || el.matches(SKIP)) { inline || d.startsWith('inline') ? gap() : end(); return; }
      if (el.lang && !/^de\b/i.test(el.lang) && el !== document.body) { inline || d.startsWith('inline') ? gap() : end(); return; }
      if (inline && cs.float === 'none' && cs.position !== 'absolute' && cs.position !== 'fixed') return walk(el, cs);
      if (el.checkVisibility && d !== 'contents' && !el.checkVisibility()) return;
      if (cs.position === 'absolute' || cs.position === 'fixed') {
        if (el.offsetWidth <= 2 && el.offsetHeight <= 2 && (cs.overflow !== 'visible' || cs.clipPath !== 'none' || cs.clip !== 'auto')) return;   // for screen readers only
        return aside(el);
      }
      if (cs.float !== 'none') return el.textContent.trim().length <= 2 ? walk(el, cs) : aside(el);                                                    // a drop cap belongs to its word
      if (d.startsWith('inline')) { const b = block; gap(); walk(el, cs); gap(); block = b; return; }
      const b = block; end(); block = el; walk(el, cs); end(); block = b;
    }

    function walk(el, cs) {
      const lines = /^(pre|break)/.test((cs || getComputedStyle(el)).whiteSpace);
      for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3) text(n, lines); else if (n.nodeType === 1) visit(n);
    }

    walk(top); end();
    return runs.sort((a, b) => a.no - b.no);
  };

  /** the place in the page of position p of a run; `end`: p is the end of a word, not the beginning */
  Z.seat = function (run, p, end) {
    let l = 0, r = run.seg.length - 1;
    while (l <= r) {
      const m = l + r >> 1, s = run.seg[m];
      if (end ? p <= s.at : p < s.at) r = m - 1; else if (end ? p > s.at + s.len : p >= s.at + s.len) l = m + 1; else return [s.node, s.from + p - s.at];
    }
    return null;
  };
  /** the other way round: position in the run of a place in the page, -1 if it is not part of the text */
  Z.unseat = function (run, node, off) {
    const s = run.seg.find(s => s.node === node && s.from <= off && off <= s.from + s.len);
    return s ? s.at + off - s.from : -1;
  };

  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
