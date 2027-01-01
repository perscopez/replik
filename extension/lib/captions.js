/* Replik: YouTube json3 captions -> readable lines ("units").
   unit = { i, s, e, t, w?: [[start, end, ms]…], sp?: 1 (new speaker), x?: 1 ([Musik] etc.), a, b? (its words, only from Z.mender) } ; times in ms */
(function (Z) {
  'use strict';

  const ABBR = /(?:^|[\s(„"'])(?:z\.\s?B|d\.\s?h|u\.\s?a|o\.\s?ä|s\.\s?o|v\.\s?a|z\.\s?T|i\.\s?d\.\s?R|usw|bzw|ca|Dr|Nr|St|Prof|Hr|Fr|Mr|Mrs|evtl|ggf|inkl|etc|vgl|Mio|Mrd|Std|Min|Str|Tel|geb|max|min|bspw|sog|Abs|Art|[A-Za-zÄÖÜäöü]|\d{1,2})\.$/;
  const isEnd = t => /[.!?…][)"“”»«'’]*$/.test(t) && !ABBR.test(t);
  const TAG = /^\s*(?:\[[^\]]*\]|\([^)]*\)|[♪♫♬][^♪♫♬]*[♪♫♬])(?:\s*(?:\[[^\]]*\]|\([^)]*\)|[♪♫♬][^♪♫♬]*[♪♫♬]))*\s*$/;
  const MAX = 110, MIN = 25;

  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bdquo: '„', laquo: '«', raquo: '»', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß' };
  /** a character by its number; broken numbers are left out instead of ending the whole file */
  const char = n => n > 0 && n <= 0x10FFFF && !(n >= 0xD800 && n < 0xE000) ? String.fromCodePoint(n) : '';
  const clean = t => t.replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, '').replace(/\s+/g, ' ');
  const scrub = s => clean(String(s || '')
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/\\[Nh]/g, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (m, d, x, n) => d ? char(+d) : x ? char(parseInt(x, 16)) : ENT[n] ?? ENT[n.toLowerCase()] ?? m));

  /** Words with their own start time. Automatic tracks carry word offsets, human ones do not. */
  function pieces(j) {
    const out = [];
    let auto = false;
    for (const ev of j.events || []) {
      if (!ev.segs || ev.aAppend) continue;
      if (ev.segs.some(s => s.tOffsetMs)) auto = true;
      out.push({ s: ev.tStartMs || 0, d: ev.dDurationMs || 0, segs: ev.segs.map(g => ({ s: (ev.tStartMs || 0) + (g.tOffsetMs || 0), t: scrub(g.utf8 || '') })) });
    }
    return { auto, cues: out };
  }

  /** what the machine heard, word by word: [{s, e, t, sp?}] */
  function heard(cues) {
    const words = [];
    for (const c of cues) for (const g of c.segs) {
      for (const part of clean(g.t).split(/(?=>>)|(?<=>>)/)) {
        if (part.trim() === '>>') { words.push({ sp: 1, s: g.s, t: '' }); continue; }
        // one segment can hold several words ("Los geht's."); keep them together, they share one time
        if (part.trim()) words.push({ s: g.s, t: part.trim() });
      }
    }
    // a tag such as "[Musik]" can be cut into pieces: "[", "Musik", "]"
    const joined = [];
    for (const w of words) {
      const p = joined[joined.length - 1];
      if (p && p.t[0] === '[' && !p.t.includes(']')) { p.t = (p.t + ' ' + w.t).replace(/\[\s+/, '[').replace(/\s+\]/, ']'); continue; }
      joined.push({ ...w });
    }
    return timed(joined);
  }
  function timed(words) {
    words.forEach((w, i) => {
      const n = words[i + 1], guess = Math.max(260, 75 * w.t.length + 120);
      w.e = Math.min(n ? Math.max(n.s, w.s + 80) : Infinity, w.s + guess + (isEnd(w.t) ? 150 : 0));
    });
    return words;
  }
  /** newer automatic tracks have full stops, older ones have none at all */
  const punctuated = words => words.length < 12 || words.filter(w => isEnd(w.t)).length * 60 >= words.length;

  /** words -> units. marks: the track has full stops. A word with m got its marks later (Z.mender). */
  function cut(words, marks) {
    const groups = [];
    let cur = [], sp = 0;
    const len = g => g.reduce((n, w) => n + w.t.length + 1, 0);
    const flush = () => { if (cur.length) groups.push({ w: cur, sp }); cur = []; sp = 0; };
    for (let idx = 0; idx < words.length; idx++) {
      const w = words[idx];
      if (w.sp) { flush(); sp = 1; continue; }
      if (TAG.test(w.t)) {
        const prevW = cur[cur.length - 1];
        // A noise tag ([musik], [japst], [räuspern]) in the middle of an unfinished sentence must not shatter it.
        if (prevW && !isEnd(prevW.t)) {
          let nextW = null;
          for (let k = idx + 1; k < words.length; k++) {
            if (words[k].sp) break;
            if (!TAG.test(words[k].t)) { nextW = words[k]; break; }
          }
          if (nextW && nextW.s - prevW.e < 2200) continue;
        }
        flush();
        const prevG = groups[groups.length - 1];
        if (prevG && prevG.x && prevG.w[0].t.toLowerCase() === w.t.toLowerCase() && w.s - prevG.w[prevG.w.length - 1].e < 4000) {
          prevG.w[prevG.w.length - 1] = { ...prevG.w[prevG.w.length - 1], e: Math.max(prevG.w[prevG.w.length - 1].e, w.e) };
        } else groups.push({ w: [w], x: 1 });
        continue;
      }
      const last = cur[cur.length - 1];
      if (last) {
        const gap = w.s - last.e;
        const noMarks = !(marks || last.m && w.m);
        if (isEnd(last.t) || gap > 1500 || noMarks && (gap > 1100 || gap > 650 && len(cur) >= MIN)) flush();
      }
      cur.push(w);
    }
    flush();

    const split = g => {
      if (g.x || len(g.w) <= MAX) return [g];
      const total = len(g.w);
      let best = 0, score = -Infinity, pos = 0;
      for (let i = 1; i < g.w.length; i++) {
        pos += g.w[i - 1].t.length + 1;
        if (pos < MIN || total - pos < MIN) continue;
        const a = g.w[i - 1], b = g.w[i];
        let v = -Math.abs(pos - total / 2) / total * 3;
        if (/[,;:–—]$/.test(a.t)) v += 1.8;
        if (/^(?:und|oder|aber|denn|sondern|weil|dass|wenn|als|ob|obwohl|damit|bis|bevor|nachdem|während|also|deshalb|deswegen|trotzdem|jedoch)$/i.test(b.t)) v += 1.0;
        if (/^(?:der|die|das|dem|den|des|ein\w*|mein\w*|dein\w*|sein\w*|ihr\w*|unser\w*|euer\w*|kein\w*|zu|zum|zur|im|am|vom|beim|ins|in|an|auf|mit|von|für|über|unter|nach|vor|bei|aus|durch|um|ohne|gegen|und|oder|aber|weil|dass|wenn|ob|sehr|so|nicht)$/i.test(a.t)) v -= 1.5;
        v += Math.min(1.2, Math.max(0, b.s - a.e) / 500);
        if (v > score) { score = v; best = i; }
      }
      if (!best) return [g];
      return [...split({ w: g.w.slice(0, best), sp: g.sp }), ...split({ w: g.w.slice(best) })];
    };
    const parts = groups.flatMap(split);

    // very short lines ("Oh je.") or dangling 1-2 word orphans are hard to read on their own
    const merged = [];
    for (const g of parts) {
      const p = merged[merged.length - 1];
      const dur = x => x.w[x.w.length - 1].e - x.w[0].s;
      const gap = p ? g.w[0].s - p.w[p.w.length - 1].e : Infinity;
      const pEnd = p && !p.x && isEnd(p.w[p.w.length - 1].t);
      const tiny = p && !p.x && !g.x && !g.sp && (
        len(p.w) + len(g.w) <= 70 && gap < 500 && (dur(p) < 900 || dur(g) < 700) ||
        !pEnd && len(p.w) + len(g.w) <= MAX && gap < 950 && (p.w.length <= 2 && len(p.w) < MIN || g.w.length <= 2 && len(g.w) < MIN)
      );
      if (tiny) p.w.push(...g.w);
      else merged.push({ ...g, w: [...g.w] });
    }
    return merged.map(unit);
  }
  function unit(g) {
    const w = [], z = g.w[g.w.length - 1];
    let t = '';
    for (const p of g.w) { if (t) t += ' '; w.push([t.length, t.length + p.t.length, p.s]); t += p.t; }
    const u = { s: g.w[0].s, e: z.e, t };
    if (g.x) u.x = 1; else u.w = w;
    if (g.sp) u.sp = 1;
    if (z.i != null) { u.a = g.w[0].i; u.b = z.i + 1; }
    return u;
  }
  const bare = ({ w, ...u }) => u;                                      // no word times: they were only shared out

  /** Normalizes SDH speaker tags & dashes cleanly without touching German noun casing, negative numbers ("-5 °C"), or compound fragments ("-teil"). */
  function normLine(t) {
    let s = String(t || '')
      .replace(/^(\s*(?:[-–—]{1,2}\s*)?)(?:\[[^\]]{1,30}\]|\([^)]{1,30}\)):\s+(?=\S)/u, '$1')
      .replace(/^(\s*(?:[-–—]{1,2}\s*)?):\s+(?=\S)/u, '$1')
      .replace(/\](?=[\p{L}\d])/gu, '] ')
      .replace(/(?<=[\p{L}\d.!?…])\[/gu, ' [')
      .replace(/^(\s*(?:[-–—]{1,2}\s*)?\([^)]{3,30}\))(?=\p{Lu}\p{Ll})/u, '$1 ')
      .replace(/(?<=\b\p{Lu}{2,}):(?=\p{Lu}\p{Ll})/gu, ': ')
      .trim();
    s = s.replace(/^[-–—]{1,2}(?:\s+(?=["„“»«¿¡'‘]?[\p{L}\d])|\s*(?=["„“»«¿¡'‘]?\p{Lu}))/u, '– ');
    if (s.startsWith('– ')) {
      s = s.replace(/(?<=[.!?…]["”“»«'’]?) [-–—]{1,2}\s*(?=["„“»«¿¡'‘]?[\p{Lu}\d])/gu, ' – ');
    }
    return clean(s).trim();
  }

  /** "- Wo bist du? - Hier drüben." -> a line for each of the two, unless one would be gone too soon to read */
  function voices(u, minMs = 900) {
    const parts = /^[-–—]/.test(u.t) ? u.t.split(/(?<=[.!?…]["”“»«'’]?) (?=[-–—] ?["„“»«¿¡'‘]?[\p{Lu}\d])/u) : [];
    if (parts.length < 2) return [u];
    const all = u.t.length + 1; let at = 0;
    const out = parts.map(t => { const s = Math.round(u.s + (u.e - u.s) * at / all); at += t.length + 1; return { s, e: Math.round(u.s + (u.e - u.s) * at / all), t: normLine(t) }; });
    return out.some(x => x.e - x.s < minMs) ? [u] : out;
  }

  /** Captions written by people keep their own lines. Only cues that stop in the middle of a sentence are cut again. */
  function humanUnits(cues, voiceMin = 900) {
    const list = [], out = [];
    for (const c of cues) {
      const t = normLine(clean(c.segs.map(g => g.t).join('')).trim());
      if (!t) continue;
      for (const u of voices({ s: c.s, e: c.s + (c.d || 2000), t }, voiceMin)) {
        const p = list[list.length - 1];
        if (TAG.test(u.t)) u.x = 1;
        if (p && p.x && u.x && u.t.toLowerCase() === p.t.toLowerCase() && u.s - p.e < 4000) p.e = Math.max(p.e, u.e);
        else if (p && !p.x && !u.x && u.t === p.t && u.s - p.e < 80) p.e = u.e; // rolling repeats
        else list.push(u);
      }
    }
    for (let i = 0, j; i < list.length; i = j) {
      j = i + 1;
      while (list[j] && !list[j - 1].x && !list[j].x && !isEnd(list[j - 1].t) && !/\]$/.test(list[j - 1].t) && !/^[-–—]/.test(list[j].t) && !/^\[/.test(list[j].t) && !/^\p{Lu}{2,}(?: \p{Lu}{2,})?:\s/u.test(list[j].t) && list[j].s - list[j - 1].e < (list[j - 1].t.length < MIN ? 900 : 400)) j++;
      out.push(...(j - i > 1 || !list[i].x && list[i].t.length > MAX ? sentences(list.slice(i, j)) : [list[i]]));
    }
    return out;
  }

  /** Cues that run into each other -> whole sentences. A cue's time is shared out over its words.
      A sentence too long for one line keeps cue boundaries, shifting up to 3 words only when a short stub (<40 chars) splits right before a clause comma. */
  function sentences(chain) {
    const words = chain.flatMap((c, k) => {
      const all = c.t.length + 1, span = c.e - c.s; let at = 0;
      return c.t.split(' ').map(t => { const s = Math.round(c.s + span * at / all); at += t.length + 1; return { t, k, s, e: Math.round(c.s + span * at / all) }; });
    });
    const out = []; let parts = [];                                   // one part for each cue the sentence runs through
    words.forEach((w, i) => {
      const p = parts[parts.length - 1], n = words[i + 1];
      if (p && p.k === w.k) { p.t += ' ' + w.t; p.e = w.e; p.ws.push(w); } else parts.push({ ...w, ws: [w] });
      if (n && (/^\p{Ll}/u.test(n.t) || !isEnd(parts[parts.length - 1].t))) return;
      const whole = parts.reduce((a, x) => a + x.t.length + 1, 0) <= MAX && w.e - parts[0].s < 9000, lines = [];
      for (const part of parts) {
        const { t, s, e, ws } = part;
        const l = lines[lines.length - 1], small = t.length < MIN || l && l.t.length < MIN;
        if (l && (whole || l.t.length + t.length < (small ? MAX : 90) && e - l.s < (small ? 9500 : 8000))) { l.t += ' ' + t; l.e = e; l.ws.push(...ws); }
        else lines.push({ s, e, t, ws: [...ws] });
      }
      // Rebalance an awkward stub ("Die Gattung Mola ist ein falsch" | "gebauter Fisch, ...") onto the nearby comma if 1–3 words away
      for (let k = 0; k + 1 < lines.length; k++) {
        const a = lines[k], b = lines[k + 1];
        if (a.t.length < 40 && b.t.length > 55 && !/[,;:–—]$/.test(a.t)) {
          const hit = b.ws.slice(0, 3).findIndex(x => /[,;:–—]$/.test(x.t));
          if (hit >= 0 && b.ws.length - hit > 3) {
            const moved = b.ws.splice(0, hit + 1);
            const nt = a.t + ' ' + moved.map(x => x.t).join(' '), bt = b.ws.map(x => x.t).join(' ');
            if (nt.length <= MAX && bt.length >= MIN) { a.ws.push(...moved); a.t = nt; a.e = moved[moved.length - 1].e; b.t = bt; b.s = b.ws[0].s; }
            else b.ws.unshift(...moved);
          }
        }
      }
      // Single mega-cue > MAX with no internal cue cuts: split once at best natural clause boundary
      const sized = lines.flatMap(l => {
        if (l.t.length <= MAX || l.ws.length < 6) return [{ s: l.s, e: l.e, t: l.t }];
        let best = 0, score = -Infinity, pos = 0, total = l.t.length;
        for (let m = 1; m < l.ws.length; m++) {
          pos += l.ws[m - 1].t.length + 1;
          if (pos < MIN || total - pos < MIN) continue;
          let v = -Math.abs(pos - total / 2) / total * 3;
          if (/[,;:–—]$/.test(l.ws[m - 1].t)) v += 1.8;
          if (/^(?:und|oder|aber|denn|sondern|weil|dass|wenn|als|ob|obwohl|damit|also)$/i.test(l.ws[m].t)) v += 1.0;
          if (/^(?:der|die|das|dem|den|des|ein\w*|zu|im|am|in|an|auf|mit|von|für|sehr|so|nicht)$/i.test(l.ws[m - 1].t)) v -= 1.5;
          if (v > score) { score = v; best = m; }
        }
        if (!best) return [{ s: l.s, e: l.e, t: l.t }];
        const a = l.ws.slice(0, best), b = l.ws.slice(best);
        return [{ s: a[0].s, e: a[a.length - 1].e, t: a.map(x => x.t).join(' ') }, { s: b[0].s, e: b[b.length - 1].e, t: b.map(x => x.t).join(' ') }];
      });
      const l = out[out.length - 1], f = sized[0];
      if (l && l.t.length + f.t.length < 70 && (l.e - l.s < 900 || f.e - f.s < 700)) { l.t += ' ' + f.t; l.e = f.e; sized.shift(); } // "Ja." is hard to read on its own
      out.push(...sized); parts = [];
    });
    return out;
  }

  /** an automatic track without word times: share each cue's time out over its words, so sentences can still be found */
  function spread(cues) {
    return cues.map((c, i) => {
      const words = clean(c.segs.map(g => g.t).join('')).trim().split(' ').filter(Boolean), n = cues[i + 1];
      const span = Math.max(200, Math.min(c.d || 2000, n && n.s > c.s ? n.s - c.s : Infinity)), all = words.reduce((a, w) => a + w.length + 1, 0);
      let at = 0;
      return { ...c, segs: words.map(t => { const s = Math.round(c.s + span * at / all); at += t.length + 1; return { s, t }; }) };
    });
  }

  /** json3 object -> units; asr: the track is YouTube's own speech recognition */
  Z.units = function (j, asr) {
    const { auto, cues } = pieces(j), all = w => cut(w, punctuated(w));
    return inOrder(auto ? all(heard(cues)) : asr ? all(heard(spread(cues))).map(bare) : humanUnits(cues));
  };
  function inOrder(u) {
    u.sort((a, b) => a.s - b.s);
    u.forEach((x, i) => {
      x.i = i;
      const n = u[i + 1];
      if (!(x.e > x.s)) x.e = n && n.s > x.s ? Math.min(n.s, x.s + 2000) : x.s + 2000;
      if (n) {
        if (x.e > n.s) x.e = Math.max(x.s + 80, n.s);
        else if (!x.x && !n.x && n.s - x.e <= 80) x.e = n.s;
      } else if (x.e < x.s + 80) {
        x.e = x.s + 80;
      }
    });
    return u;
  }

  /* ---------- marks for tracks that have none ---------- */
  const core = t => t.toLowerCase().replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}]/gu, '');
  /** The shortest way from one list of words to the other: for each word of a its place in b, or -1 */
  function match(a, b) {
    const w = b.length + 1, D = new Uint16Array((a.length + 1) * w), to = a.map(() => -1);
    for (let i = 0; i <= a.length; i++) D[i * w] = i;
    for (let k = 0; k < w; k++) D[k] = k;
    for (let i = 1; i <= a.length; i++) for (let k = 1; k < w; k++)
      D[i * w + k] = Math.min(D[(i - 1) * w + k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1), D[(i - 1) * w + k] + 1, D[i * w + k - 1] + 1);
    for (let i = a.length, k = b.length; i && k;) {
      const d = D[i * w + k], x = D[(i - 1) * w + k - 1];
      if (a[i - 1] === b[k - 1] && d === x) to[--i] = --k;
      else if (d === x + 1) { i--; k--; }
      else if (d === D[(i - 1) * w + k] + 1) i--; else k--;
    }
    return to;
  }

  /** For an automatic track without full stops (null for every other one): a language model may add marks and capitals, piece by piece.
      Which words were said is never taken from it, because it also makes things up.
      parts [{t, h, s, e}]: what to ask · take(k, answer): false if it is another text · units(line): the lines as they are now, `line` keeps its words */
  Z.mender = function (j) {
    const { auto, cues } = pieces(j), words = heard(auto ? cues : spread(cues)), NEAR = 8;
    if (punctuated(words)) return null;
    words.forEach((w, i) => { w.i = i; });
    const say = words.filter(w => !w.sp && !TAG.test(w.t)), parts = [];
    for (let a = 0, b; a < say.length; a = b) {
      b = say.length;
      if (b - a > 75) {                                                 // about 60 words, as far as the longest pause
        let long = -1;
        for (let i = a + 45; i <= a + 75; i++) { const gap = say[i].s - say[i - 1].e; if (gap > long) { long = gap; b = i; } }
      }
      const from = Math.max(0, a - NEAR), t = say.slice(from, b + NEAR).map(w => w.t).join(' ');     // the neighbours are only there so that the edges make sense
      parts.push({ a, b, from, t, h: Z.hash(t), s: say[a].s, e: say[b - 1].e });
    }
    return {
      parts,
      take(k, answer) {
        const p = parts[k], ours = [], theirs = String(answer).replace(/[*_#`„“”"»«]/g, '').split(/\s+/).filter(core);
        say.slice(p.from, p.b + NEAR).forEach((w, n) => w.t.split(' ').forEach((t, m) => { if (core(t)) ours.push({ n: p.from + n, m, c: core(t) }); }));
        const to = match(ours.map(x => x.c), theirs.map(core));
        if (to.filter(x => x >= 0).length < .6 * Math.max(ours.length, theirs.length)) return false;
        for (const w of say.slice(p.a, p.b)) { w.m = 1; w.n = w.t.split(' '); }
        ours.forEach((x, i) => { if (to[i] >= 0 && x.n >= p.a && x.n < p.b) say[x.n].n[x.m] = theirs[to[i]]; });
        return true;
      },
      units(line) {
        const w = timed(words.map(x => x.n ? { ...x, t: x.n.join(' ') } : { ...x }));
        const kept = line ? (line.x ? w.slice(line.a, line.b) : w.slice(line.a, line.b).filter(x => !x.sp && !TAG.test(x.t))) : null;
        const u = line && kept.length ? [...cut(w.slice(0, line.a)), unit({ w: kept, sp: line.sp, x: line.x }), ...cut(w.slice(line.b))] : cut(w);
        return inOrder(auto ? u : u.map(bare));
      }
    };
  };

  /** Text of a second track, laid over the units by time. */
  Z.align = function (units, j) {
    const cues = humanUnits(pieces(j).cues, 450).filter(c => !c.x), out = units.map(() => []);
    const add = (i, t) => { if (t && out[i][out[i].length - 1] !== t) out[i].push(t); };
    let from = 0;
    for (const c of cues) {
      while (from < units.length && units[from].e <= c.s) from++;
      let best = -1, bestOv = 0;
      const hits = [];
      for (let i = from; i < units.length && units[i].s < c.e; i++) {
        const u = units[i];
        if (u.x) continue;
        const ov = Math.min(u.e, c.e) - Math.max(u.s, c.s);
        if (ov > bestOv) { bestOv = ov; best = i; }
        if (ov >= .55 * (u.e - u.s) || ov >= .5 * (c.e - c.s)) hits.push({ i, ov, span: ov >= .55 * (u.e - u.s) });
      }
      if (hits.length > 1) {
        const spans = hits.filter(h => h.span);
        if (spans.length) for (const h of spans) add(h.i, c.t);
        else if (best >= 0) add(best, c.t);
      } else if (hits.length === 1) add(hits[0].i, c.t);
      else if (best >= 0) add(best, c.t);
      else {
        // Tiny timing jitter (< 450ms) right next to an empty non-sound German unit
        let near = -1, dist = 450;
        for (const k of [from - 1, from]) {
          const u = units[k];
          if (!u || u.x || out[k].length) continue;
          const d = c.e <= u.s ? u.s - c.e : c.s - u.e;
          if (d >= 0 && d < dist) { dist = d; near = k; }
        }
        if (near >= 0) add(near, c.t);
      }
    }
    return out.map(a => a.join(' '));
  };

  /** Semi-global word alignment of a unit against an ASR window: free edge skips in b, small interior skip penalty, time tie-break. */
  function fitWords(a, b, s, e) {
    const m = a.length, n = b.length, w = n + 1, span = Math.max(1, Math.min(e - s, m * 360));
    const C = new Float64Array((m + 1) * w), P = new Uint8Array((m + 1) * w), to = a.map(() => -1);
    for (let i = 1; i <= m; i++) { C[i * w] = i; P[i * w] = 3; }
    for (let i = 1; i <= m; i++) {
      const exp = s + span * (i - 1) / m;
      for (let k = 1; k <= n; k++) {
        const eq = a[i - 1] === b[k - 1].c;
        let best = C[(i - 1) * w + k - 1] + (eq ? Math.abs(b[k - 1].s - exp) / 1e6 : 1), op = eq ? 1 : 2;
        const del = C[(i - 1) * w + k] + 1;
        if (del < best) { best = del; op = 3; }
        const ins = C[i * w + k - 1] + 0.55;
        if (ins < best) { best = ins; op = 4; }
        C[i * w + k] = best; P[i * w + k] = op;
      }
    }
    let bk = 0, bc = C[m * w];
    for (let k = 1; k <= n; k++) if (C[m * w + k] < bc) { bc = C[m * w + k]; bk = k; }
    for (let i = m, k = bk; i > 0;) {
      const op = P[i * w + k];
      if (op === 1) { to[i - 1] = k - 1; i--; k--; }
      else if (op === 2) { i--; k--; }
      else if (op === 3) i--;
      else k--;
    }
    return to;
  }

  /** Real spoken-word timestamps from an automatic German track, attached to human units in place.
      Tracks running drift (EMA + local anchor recovery) so long videos stay locked without jumping across distant cues. */
  Z.alignWords = function (units, j) {
    if (!j || !units || !units.length) return 0;
    const { auto, cues } = pieces(j);
    if (!auto) return 0;
    const asr = [];
    for (const w of heard(cues)) {
      if (w.sp || TAG.test(w.t)) continue;
      for (const tok of w.t.split(' ')) {
        const c = core(tok);
        if (c) asr.push({ s: w.s, e: w.e, c });
      }
    }
    if (!asr.length) return 0;

    let cursor = 0, usedIdx = 0, aligned = 0, drift = 0, driftCount = 0, misses = 0;
    const MAX_DRIFT = 25000;
    for (const u of units) {
      if (u.x || !u.t || u.w) continue;
      const masked = u.t.replace(/\[[^\]]*\]|[♪♫♬][^♪♫♬]*[♪♫♬]/g, m => ' '.repeat(m.length));
      const coreTokens = [], re = /\S+/g;
      for (let m; (m = re.exec(masked));) {
        const c = core(m[0]);
        if (c) coreTokens.push({ a: m.index, b: m.index + m[0].length, c });
      }
      if (!coreTokens.length) continue;

      const n = coreTokens.length;
      const expS = Math.max(0, u.s + drift), expE = Math.max(expS + 200, u.e + drift);
      const wide = misses >= 2 && n >= 3;
      const win = wide ? 12000 : 3500;
      const maxCand = wide ? 340 : 250;

      while (cursor > 0 && asr[cursor - 1].s >= expS - win) cursor--;
      while (cursor < asr.length && asr[cursor].s < expS - win) cursor++;
      let lo = wide ? cursor : Math.max(cursor, usedIdx);
      if (lo >= asr.length || asr[lo].s > expE + win) lo = cursor;
      let hi = lo;
      while (hi < asr.length && asr[hi].s <= expE + win) hi++;
      if (hi - lo > maxCand) {
        const mid = (expS + expE) / 2;
        let c = lo;
        while (c < hi && asr[c].s < mid) c++;
        lo = Math.max(lo, Math.min(hi - maxCand, c - (maxCand >> 1)));
        hi = lo + maxCand;
      }
      if (hi <= lo) { if (n >= 2) misses++; continue; }

      const cand = asr.slice(lo, hi);
      const to = fitWords(coreTokens.map(x => x.c), cand, expS, expE);
      const anchors = [];
      let drifted = false;
      const limit = wide ? 12000 : 3000;
      for (let i = 0; i < to.length; i++) {
        if (to[i] < 0) continue;
        const ms = cand[to[i]].s;
        if (ms < expS - limit || ms > expE + limit) { drifted = true; break; }
        anchors.push(i);
      }
      const hits = anchors.length;
      const ok = !drifted && hits >= 1 && (wide
        ? hits >= 3 && hits / n >= 0.65
        : n === 1 ? hits === 1 : n === 2 ? hits >= 1 : hits >= 2 && hits / n >= 0.4);
      if (!ok) { if (n >= 2) misses++; continue; }

      const first = anchors[0], last = anchors[anchors.length - 1];
      const spreadMs = cand[to[last]].s - cand[to[first]].s;
      const maxSpread = Math.max(wide ? 2500 : 3000, (u.e - u.s) * (wide ? 1.8 : 2.2) + 1500);
      if (hits > 1 && spreadMs > maxSpread) { if (n >= 2) misses++; continue; }

      const times = new Array(n);
      for (const i of anchors) times[i] = Math.max(0, cand[to[i]].s);

      for (let a = 0; a + 1 < anchors.length; a++) {
        const li = anchors[a], ri = anchors[a + 1], lms = times[li], rms = times[ri];
        for (let i = li + 1; i < ri; i++) times[i] = Math.round(lms + (rms - lms) * (i - li) / (ri - li));
      }

      if (first > 0) {
        const fms = times[first], floor = Math.max(0, Math.min(expS, fms));
        const step = Math.min(220, (fms - floor) / first);
        for (let i = 0; i < first; i++) times[i] = Math.round(fms - (first - i) * step);
      }

      const count = n - 1 - last;
      if (count > 0) {
        const lms = times[last], cap = Math.min(Math.max(expE, lms + 120 * count), lms + 260 * count);
        const step = Math.max(120, (cap - lms) / count);
        for (let k = 1; k <= count; k++) times[last + k] = Math.round(Math.min(Math.max(expE, lms + 120 * k), lms + step * k));
      }

      for (let i = 1; i < n; i++) if (times[i] < times[i - 1]) times[i] = times[i - 1];
      u.w = coreTokens.map((tok, i) => [tok.a, tok.b, times[i]]);
      usedIdx = Math.max(wide ? 0 : usedIdx, lo + to[first] + 1, lo + to[last] - 2);
      aligned++;

      if ((hits >= 2 && hits / n >= 0.5) || (n <= 2 && hits === n)) {
        const span = Math.max(1, Math.min(u.e - u.s, n * 350));
        const meas = first === 0 ? times[0] - u.s : times[first] - (u.s + span * first / n);
        if (Math.abs(meas) <= MAX_DRIFT) {
          drift = driftCount === 0 || (wide && hits >= 3 && hits / n >= 0.65)
            ? Math.round(meas)
            : Math.round(drift * 0.72 + meas * 0.28);
          drift = Math.max(-MAX_DRIFT, Math.min(MAX_DRIFT, drift));
          driftCount++;
        }
      }
      misses = 0;
    }
    return aligned;
  };

  /** Moves the units by ms (and stretches them by rate), counted from the times they came with (u.at): moving them back restores every one of them. */
  Z.shift = function (units, ms, rate = 1) {
    const to = t => Math.max(0, Math.round(t * rate) + ms);
    for (const u of units) {
      const at = u.at ||= { s: u.s, e: u.e };
      if (u.w && !at.w) at.w = u.w.map(x => x[2]);
      u.s = to(at.s); u.e = Math.max(u.s + 80, to(at.e));
      if (u.w) u.w = u.w.map((x, i) => [x[0], x[1], to(at.w[i])]);
    }
    return units;
  };

  /** Index of the last unit that has started at t (ms), or -1. */
  Z.at = function (units, t) {
    if (!units || !units.length || !Number.isFinite(t)) return -1;
    let lo = 0, hi = units.length - 1, r = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (units[m].s <= t) { r = m; lo = m + 1; } else hi = m - 1; }
    return r;
  };

  /* ---------- WebVTT / SRT and pre-parsed cue arrays ---------- */
  const TURK = { 'ý': 'ı', 'þ': 'ş', 'ð': 'ğ', 'Ý': 'İ', 'Þ': 'Ş', 'Ð': 'Ğ' };
  /** Turkish read as Western European ("deðil", "ýþýk"): the two differ in these six letters only. Icelandic, which really has them, has æ too. */
  function turk(s) {
    const odd = s.match(/[ýþðÝÞÐ]/g);
    return odd && odd.length > 5 && odd.length * 200 > s.length && new Set(odd.map(c => c.toLowerCase())).size > 1 && !/æ/i.test(s) ? s.replace(/[ýþðÝÞÐ]/g, c => TURK[c]) : s;
  }
  /** Repairs double-encoded UTF-8 (UTF-8 decoded as Windows-1252 or Latin-1). */
  const CP1252 = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };
  function fixMojibake(s) {
    if (!/(?:Ã[\u0080-\u00bf\u2013\u2014\u2018-\u2022\u2026\u2030\u2039\u203a\u20ac\u2122\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u0192\u02c6\u02dc]|Â[\u0080-\u00bf]|Ä[\u0080-\u00bf\u0178\u0153\u201e\u2021]|Å[\u0080-\u00bf\u0160\u0161]|â[\u0080-\u00bf\u20ac\u201a\u201e])/.test(s)) return s;
    const decode = str => {
      const b = new Uint8Array(str.length);
      for (let i = 0; i < str.length; i++) {
        const c = str.charCodeAt(i), m = c <= 255 ? c : CP1252[c];
        if (m == null) return str;
        b[i] = m;
      }
      try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return str; }
    };
    const whole = decode(s);
    if (whole !== s) return whole;
    return s.split('\n').map(decode).join('\n');
  }
  const stripCue = s => scrub(s).trim();

  function parseStamp(s) {
    const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?$/.exec(s.trim());
    if (!m) return -1;
    const h = +(m[1] || 0), min = +m[2], sec = +m[3], ms = +(m[4] || '0').padEnd(3, '0');
    return ((h * 60 + min) * 60 + sec) * 1000 + ms;
  }

  const SPRITE_CUE = /(?:^|\s)(?:https?:\/\/|\/|[\w.-]+\/)?[^\s]*\.(?:jpe?g|png|webp|avif|gif)(?:[?#][^\s]*)?$|#xywh=\d+,\d+,\d+,\d+/i;

  /** Decodes subtitle bytes cleanly as UTF-8, falling back to Windows-1252 when legacy German SRTs are not valid UTF-8. */
  Z.decodeSub = function (buf) {
    if (typeof buf === 'string') return buf;
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf || 0);
    if (!bytes.length) return '';
    if (bytes.length >= 2 && ((bytes[0] === 0xFF && bytes[1] === 0xFE) || (bytes[0] === 0xFE && bytes[1] === 0xFF))) {
      try { return new TextDecoder(bytes[0] === 0xFF ? 'utf-16le' : 'utf-16be').decode(bytes); } catch {}
    }
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch {
      try { return new TextDecoder('windows-1252').decode(bytes); } catch { return new TextDecoder().decode(bytes); }
    }
  };

  /** WebVTT or SRT text -> json3-shaped { events } so Z.units and Z.align work identically. */
  Z.parseVtt = function (text) {
    const events = [], lines = turk(fixMojibake(String(text || '').replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'))).split('\n');
    let spriteCount = 0;
    for (let i = 0; i < lines.length;) {
      const line = lines[i].trim();
      if (!line || /^(?:WEBVTT(?:\s|$)|NOTE(?:\s|$)|STYLE(?:\s|$)|REGION(?:\s|$))/.test(line)) {
        if (/^(?:NOTE|STYLE|REGION)(?:\s|$)/.test(line)) { while (i < lines.length && lines[i].trim()) i++; }
        i++; continue;
      }
      let timeLine = line;
      if (!timeLine.includes('-->')) {
        if (i + 1 < lines.length && lines[i + 1].includes('-->')) timeLine = lines[++i].trim();
        else { i++; continue; }
      }
      const m = /^(\S+)\s*-->\s*(\S+)/.exec(timeLine);
      i++;
      const body = [];
      while (i < lines.length && lines[i].trim() !== '') body.push(lines[i++]);
      if (!m) continue;
      const s = parseStamp(m[1]), e = parseStamp(m[2]);
      if (s < 0 || e < 0) continue;
      const l = body.map(stripCue).filter(Boolean), t = l.join(' ');
      if (!t) continue;
      if (SPRITE_CUE.test(t)) { spriteCount++; continue; }
      events.push({ tStartMs: s, dDurationMs: Math.max(200, e - s), segs: [{ utf8: t }], ...(l.length > 1 ? { l } : {}) });
    }
    if (spriteCount && spriteCount >= events.length) return { events: [] };
    return { events };
  };

  /** Pre-parsed [{start, end, text}] cues (seconds) + optional sync offset (s) and rate -> json3-shaped { events }. */
  Z.fromCues = function (cues, offset = 0, rate = 1) {
    const off = Number.isFinite(+offset) ? +offset : 0;
    const r = Number.isFinite(+rate) && +rate > 0.5 && +rate < 2 ? +rate : 1;
    const events = [];
    let spriteCount = 0;
    for (const c of cues || []) {
      if (!c || typeof c.start !== 'number' || typeof c.end !== 'number') continue;
      const l = String(c.text || '').split('\n').map(stripCue).filter(Boolean), t = l.join(' ');
      if (!t) continue;
      if (SPRITE_CUE.test(t)) { spriteCount++; continue; }
      const s = Math.max(0, Math.round((c.start * r + off) * 1000));
      const e = Math.max(s + 200, Math.round((c.end * r + off) * 1000));
      events.push({ tStartMs: s, dDurationMs: e - s, segs: [{ utf8: t }], ...(l.length > 1 ? { l } : {}) });
    }
    if (spriteCount && spriteCount >= events.length) return { events: [] };
    return { events };
  };

  /** Best German track, its automatic sibling (when German is human), a human target-language track (tr/en/fr), and (when there is no German) the best other track(s) to translate on-device. */
  Z.pickTracks = function (tracks, trLang = 'tr') {
    // Ignore YouTube AI auto-dub ASR tracks that belong to an inactive dubbed audio track (t.dub === 1).
    const usable = (tracks || []).filter(t => t && t.dub !== 1);
    const active = usable.find(t => t.active) || null;
    const tgt = /^(tr|en|fr)$/i.test(trLang || '') ? trLang.toLowerCase() : 'tr';
    const tgtRe = new RegExp('^' + tgt + '\\b', 'i');
    const de = usable.filter(t => /^de\b/i.test(t.lang)), tr = usable.filter(t => tgtRe.test(t.lang) && t.kind !== 'asr');
    const human = de.filter(t => t.kind !== 'asr'), spoken = usable.find(t => t.kind === 'asr')?.lang || '';
    const nonDe = usable.filter(t => t.lang && !/^de\b/i.test(t.lang) && t.lang !== 'und'), humOther = nonDe.filter(t => t.kind !== 'asr');
    const cleanName = t => !/cc|sdh|hörgesch/i.test(t.name || '');
    const byLang = (list, re) => list.find(t => re.test(t.lang) && cleanName(t)) || list.find(t => re.test(t.lang));
    const spRe = spoken ? new RegExp('^' + spoken.split('-')[0].replace(/[^a-z]/gi, '') + '\\b', 'i') : null;
    const note = active && active.note || '';
    const byNote = list => note && (list.find(t => t.note === note && cleanName(t)) || list.find(t => t.note === note));
    const picked = (active && /^de\b/i.test(active.lang) && active)
      || byNote(human) || human.find(cleanName) || human[0] || de[0] || null;
    const deAsr = picked && picked.kind !== 'asr' ? (de.find(t => t.kind === 'asr') || null) : null;
    const others = [];
    if (!de.length) {
      const seen = new Set(), add = t => { if (!t || !t.lang) return; const k = t.lang.split('-')[0].toLowerCase(); if (!seen.has(k)) { seen.add(k); others.push(t); } };
      if (active && active.lang && !/^de\b/i.test(active.lang) && active.lang !== 'und') add(active);
      if (spRe) add(byLang(humOther, spRe));
      add(byLang(humOther, /^en\b/i));
      add(byLang(humOther, /^tr\b/i));
      add(byLang(humOther, /^fr\b/i));
      for (const t of humOther) add(t);
      if (spRe) add(byLang(nonDe, spRe));
      for (const t of nonDe) add(t);
    }
    const other = others[0] || null;
    const trPick = (active && tgtRe.test(active.lang) && active.kind !== 'asr' && active)
      || byNote(tr) || tr.find(cleanName) || tr[0] || null;
    return { de: picked, deAsr, tr: trPick, spoken, other, others };
  };

  Z.isSentenceEnd = isEnd;
  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
