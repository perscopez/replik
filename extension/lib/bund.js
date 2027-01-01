/* Replik: links between words, including across subtitle lines. Grammar index: tools/dict/bund.mjs. */
(function (Z) {
  'use strict';

  const set = s => new Set(s.split(' ')), cache = new WeakMap();
  const COORD = set('und oder aber denn sondern doch'), SUB = set('weil dass daß ob wenn als bevor nachdem obwohl damit falls sobald solange während seit seitdem bis indem sodass sofern soweit soviel sooft ehe obgleich wohingegen wie');
  const REL = set('der die das den dem denen dessen deren welcher welche welches welchen welchem wer wen wem was wessen wo wie warum wieso wann wohin woher weshalb weswegen');
  const NOM = set('ich du er sie es wir ihr man wer'), PL = set('wir sie die alle beide viele manche einige diese welche andere');
  const IMP = set('bitte und oder aber dann also komm los jetzt nun so na ach ja nein doch mal');
  const PRE = set('an auf aus bei durch für gegen in mit nach ohne über um unter von vor zu zwischen hinter neben ab bis seit während trotz wegen gegenüber außer entlang statt');
  const SHORT = { am:'anD', ans:'anA', aufs:'aufA', im:'inD', ins:'inA', vom:'vonD', zum:'zuD', zur:'zuD', beim:'beiD', fürs:'fürA', ums:'umA', übers:'überA', durchs:'durchA', unters:'unterA', vors:'vorA', vorm:'vorD', hinterm:'hinterD' };
  const DA = { dran:'an', drauf:'auf', drin:'in', drum:'um', drüber:'über', drunter:'unter', draus:'aus', dadurch:'durch', wodurch:'durch' };
  for (const p of PRE) for (const root of ['da', 'wo']) DA[root + (/^[aeiouü]/.test(p) ? 'r' : '') + p] = p;
  const AFTER = set('dann danach da jetzt heute morgen gestern hier dort nachher vorher später gerade nicht mal auch');
  const END = set('an auf aus bei mit nach vor zu um durch über unter ab ein'), CLEAR = set('weg los zurück raus rein rauf runter rüber rum vorbei teil heim fort kennen empor');
  const FROM = set('hier da dort mir dir ihm ihr uns euch ihnen hause haus anfang nun jetzt klein heute morgen kindheit natur weit oben unten außen innen vorn vorne hinten dortmals daheim selbst geburt grund kind beginn ersten montag dienstag mittwoch donnerstag freitag samstag sonntag');
  // particles people also write apart from their verb ("kennen gelernt", "zurück zu kommen")
  const APART = set('stehen kennen spazieren statt teil los weg zurück raus rein runter rüber vorbei heim fest frei');
  // "mit sehr guten Noten", "auf etwa zehn Meter": the preposition has its noun still to come
  const ABOUT = set('je jeweils etwa nur fast rund circa ca sehr ganz meist genau mindestens höchstens beinahe ungefähr wenigstens knapp ziemlich relativ völlig allzu besonders mehr bis über');
  const REF = set('sich mich mir dich dir uns euch'), MODAL = set('können sollen müssen dürfen wollen mögen');
  const order = { phrase:0, verb:1, pattern:2, pair:3, tense:4 };
  const add = (map, k, v) => { const a = map.get(k); if (a) a.push(v); else map.set(k, [v]); };
  function flags(s) {
    let n = 0;
    const m = new Map();
    if (s) for (const v of s.split(' ')) { n += parseInt(v, 36); m.set(n >> 1, n & 1); }
    return m;
  }
  function index(b) {
    if (b && cache.has(b)) return cache.get(b);
    const ix = { anchors:new Map(), patterns:new Map(), pairs:new Map(), verbs:new Set(), fixed:null, sein:flags(b?.s), self:flags(b?.r), part:new Map() };
    if (!b) return ix;
    const put = (verb, key, id, title, gloss) => {
      const words = key.replace(/^~/, '').split(' '), at = words.findIndex(w => w[0] === '*');
      words[at] = words[at].slice(1);
      add(ix.anchors, words[at].toLowerCase(), { verb, words:words.map(w => w.toLowerCase()), at, id, title, gloss, self:key[0] === '~' });
      if (id != null) ix.verbs.add(id);
    };
    for (const row of b.h) { const [id, v, k] = row.split('|'); put(v, k, parseInt(id, 36)); }
    for (const [v, k, t, g] of b.o) put(v, k, null, t, g);
    if (b.f) ix.fixed = new Map(b.f.map(s => [s.slice(1), +s[0]]));
    for (const p of b.p) add(ix.patterns, p[0], p);
    for (const [a, b2, t, g] of b.c) for (const first of a.split('|')) {
      const left = first.split(' ');
      add(ix.pairs, left[0], { left, right:b2.split('|').map(s => s.split(' ')), t, g });
    }
    (b.t || []).forEach((s, i) => { for (const w of s.split(' ')) { const [t, only] = w.split('='); ix.part.set(t, { n:i + 1, only:only ? new Set(only.split(',')) : null }); } });
    cache.set(b, ix);
    return ix;
  }

  // Keep coordinates private to each token: the reader rebases them in place.
  const pos = x => [x.w.u, x.w.i];
  function link(ctx, k, parts, t, id, g, n) {
    const sorted = [...new Set(parts)].sort((a, b) => a.i - b.i);
    if (sorted.length < 2) return;
    const h = id != null && ctx.use(id);
    for (const x of sorted) {
      const a = x.w.tok.l ||= [], l = { k, t, p:sorted.map(pos) };
      if (h) l.id = id;
      if (g && g !== h?.[4]) l.g = g;
      if (n) l.n = n;
      if (a.some(y => y.k === k && y.t === t && y.p.length === l.p.length && y.p.every(([u, i], j) => l.p[j][0] === u && l.p[j][1] === i))) continue;
      let j = a.length;
      while (j && order[a[j - 1].k] > order[k]) j--;
      if (j < 4) a.splice(j, 0, l);
      if (a.length > 4) a.pop();
    }
  }
  const prep = t => PRE.has(t) || Object.hasOwn(SHORT, t);
  const apostrophe = /'s?$/;
  function word(ctx, w, i) {
    const t = w.t.toLowerCase().replace(apostrophe, ''), cap = ctx.cased && /^\p{Lu}/u.test(w.t);
    let top = null, v = null;
    for (const c of w.cand) {
      if (!top || c.s > top.s) top = c;
      if (c.p === 'v' && (!v || c.s > v.s)) v = c;
    }
    // A clitic can be a dictionary entry in its own right ("geht's").
    if (!v && /'s$/i.test(w.t)) {
      const hit = ctx.look(t).find(([id]) => ctx.D.head(id)[1][0] === 'v');
      if (hit) { ctx.use(hit[0]); v = top = { id:hit[0], code:hit[1], p:'v', s:1 }; }
    }
    const name = v && ctx.heads[v.id][0];
    // Some fused zu-forms share the dictionary's infinitive code.
    if (v && !v.code && t.length === name.length + 2 && t.includes('zu') && t.replace(/(.+?)zu/, '$1') === name) v = { ...v, code:'zu' };
    return { w, i, t, cap, top, p:top?.p || '', v, name, fin:false, imp:false, f:null, part:null, base:null, self:null, pair:false };
  }
  function finite(ctx, a, i, lo, hi) {
    const x = a[i], { t, v } = x, l = i > lo ? a[i - 1].t : '', r = i < hi ? a[i + 1].t : '';
    if (x.p === 'c' && SUB.has(t) || l === 'als' && i === hi && /^(ge.+t|.+iert|.+tet)$/.test(t)) return 0;
    if (!v || x.cap && !x.w.start || t === 'sein' || t === 'worden' || t === 'bitte' && l !== 'ich' && l !== 'wir') return 0;
    if (t === 'äußerst' && l !== 'du' && r !== 'du') return 0;
    if (ctx.AUX.has(t)) return t === 'werden' && !l && !r ? 1 : 2;
    // In uncased captions, a noun or attributive adjective can masquerade as another verb.
    if (l && ctx.determiner(l) && a[i + 1]?.cap && /e[nmrs]?$/.test(t)) return 0;
    if (i > lo + 1 && x.w.cand.some(c => c.p === 'n') && !NOM.has(r) &&
        (ctx.determiner(l) && !/^(die|das|der)$/.test(l) || a[i - 1].p === 'a' && ctx.determiner(a[i - 2].t) ||
         l === 'die' && prep(a[i - 2].t) || REF.has(l) && a[i - 2].p === 'v')) return 0;
    if (v.code === 'im' && l && !IMP.has(l) && l !== 'ich' && r !== 'ich') return 0;
    if (v.code && !/^(pr|pt|im|k1|k2)$/.test(v.code)) return 0;
    if (l && (prep(l) || ctx.determiner(l)) && x.w.cand.some(c => c.p === 'n') && !NOM.has(r) && !/^(die|das|der|ein|sie)$/.test(l)) return 0;
    if (v.s < x.top.s * .5) return !l && x.p === 'n' ? 1 : 0;
    if (!v.code) return l === 'zu' ? 0 : PL.has(l) || PL.has(r) ? 2 : 1;
    if (x.p !== 'v' && !NOM.has(l) && !NOM.has(r)) return !l || v.code === 'im' ? 1 : 0;
    return 2;
  }
  const subStart = (a, i, hi) => SUB.has(a[i].t) || REL.has(a[i].t) || /^wo.+/.test(a[i].t) || prep(a[i].t) && i < hi && REL.has(a[i + 1].t);
  function vorfeld(ctx, a, start, j) {
    const x = a[j - 1];
    if (j <= start + 1 || ctx.PARTICLES.has(x.t) && NOM.has(a[j + 1]?.t) && ctx.look(a[start].t + ' ' + x.t).length) return j;
    if (NOM.has(x.t) || x.p === 'd' || Object.hasOwn(DA, x.t)) return j - 1;
    for (let k = j - 1; k > start && j - k <= 5; k--) {
      if (prep(a[k].t)) return k;
      if (ctx.determiner(a[k].t)) return k > start + 1 && prep(a[k - 1].t) ? k - 1 : k;
    }
    return j - 1;
  }
  // A subordinate clause temporarily suspends its parent, even inside the subject.
  // "überlegt", "studiert", "vergessen": the participle looks like the present or the infinitive, and the dictionary may only list those
  const SAME = /^(be|emp|ent|er|ge|miss|ver|zer|über|unter|um|durch|hinter|voll|wider|wieder).{3}|ieren$/;
  function participles(ctx, a) {
    const aux = y => y && y.p === 'v' && /^(haben|sein|werden)$/.test(y.name) && y.t !== 'sein';
    // "hat versucht das Auto zu reparieren": the group with "zu" follows, often without a comma
    const group = i => {
      for (let j = i; j < Math.min(a.length, i + 7) && (j === i || !a[j - 1].w.pause); j++) {
        if (a[j].v?.code === 'zu' || a[j].t === 'zu' && infinitive(a[j + 1])) return true;
        if (a[j].p === 'v' && !infinitive(a[j])) return false;
      }
      return false;
    };
    a.forEach((x, i) => {
      const l = a[i - 1], r = x.w.pause ? null : a[i + 1], same = x.t === x.name;
      if (!x.v || !SAME.test(x.name) || x.cap && !x.w.start || (same ? x.v.code : x.v.code && x.v.code !== 'pr' || !/[^s]t$/.test(x.t))) return;
      if (!l || l.w.pause || /^(zu|ich|du|er|wir|ihr|man|der|die|das)$/.test(l.t) || r && !aux(r) && !/^(und|oder|aber|worden)$/.test(r.t) && !group(i + 1)) return;
      let y = aux(r) ? r : null;
      for (let j = i - 1; !y && j >= 0 && !a[j].w.pause && !(a[j].p === 'c' && (SUB.has(a[j].t) || /^(und|oder|aber|denn|sondern)$/.test(a[j].t))); j--) if (aux(a[j])) y = a[j];
      if (!y || (same ? y.name === 'sein' && !ctx.ix.sein.has(x.v.id) || y.name === 'werden' && !/^wurde/.test(y.t) : x.p !== 'v' && y.name !== 'haben')) return;
      x.v = { ...x.v, code:'pp' };
      x.p = 'v';
    });
  }
  function frames(ctx, a) {
    const all = [];
    let open;
    function append(lo, hi, fin, sub, fresh) {
      if (lo > hi) return;
      let f = open;
      if (!f || sub || fresh || fin && f.fin) {
        // A coordinated predicate can omit the first clause's subject.
        const subject = open && COORD.has(a[lo].t) && open.words.find(y => NOM.has(y.t));
        f = { words:[], fin:null, sub, parent:sub ? open : null, subject };
        all.push(f);
      }
      if (fin) { f.fin = fin; fin.fin = true; fin.imp = fin.v.code === 'im' || !sub && !f.words.length && (fin.i === lo || IMP.has(a[fin.i - 1]?.t)) && !NOM.has(a[fin.i + 1]?.t); }
      for (let j = lo; j <= hi; j++) { a[j].f = f; f.words.push(a[j]); }
      open = f.sub && f.fin ? f.parent : f;
    }
    for (let lo = 0, hi; lo < a.length; lo = hi + 1) {
      hi = lo;
      while (!a[hi].w.pause && hi + 1 < a.length) hi++;
      const strong = [], weak = [];
      for (let j = lo; j <= hi; j++) {
        const n = finite(ctx, a, j, lo, hi);
        if (n) (n === 2 ? strong : weak).push(j);
      }
      for (let k = strong.length - 1; k > 0; k--) {
        const j = strong[k], last = strong[k - 1], x = a[j];
        if (!NOM.has(a[j + 1]?.t) && !NOM.has(a[j - 1].t) && !COORD.has(a[j - 1].t) &&
            (x.w.cand.some(c => c.p === 'n') && ctx.determiner(a[j - 1].t) ||
             a[j - 1].t === 'als' && x.w.cand.some(c => c.code === 'pp') ||
             x.w.cand.some(c => c.code === 'pp') && ctx.PARTICLES.has(a[j + 1]?.t) && ctx.look(a[last].t + ' ' + a[j + 1].t).length)) strong.splice(k, 1);
      }
      for (const j of weak) {
        if (!strong.length || PL.has(a[j - 1]?.t) && !a[j].v.code || COORD.has(a[j - 1]?.t) && !a[j].v.code && !MODAL.has(a[strong[0]].name)) strong.push(j);
      }
      if (!strong.length) {
        append(lo, hi, null, SUB.has(a[lo].t) && hi > lo && !Object.hasOwn(DA, a[lo].t), false);
        continue;
      }
      if (weak.length) strong.sort((a, b) => a - b);
      let start = lo, sub = subStart(a, lo, hi) && strong[0] > lo + 1 && (strong[0] === hi || strong.length > 1 || SUB.has(a[lo].t));
      for (let k = 0; k < strong.length; k++) {
        const j = strong[k], next = strong[k + 1];
        let end = hi, nextSub = false;
        if (next != null) {
          let cut = -1;
          for (let m = j + 1; m < next; m++) {
            if (COORD.has(a[m].t) && !(a[m - 1].t === 'hin' && /^(her|wieder)$/.test(a[m + 1].t))) { cut = m; nextSub = sub && next === hi; break; }
            if ((SUB.has(a[m].t) || /^(was|wer|wo|warum|wann)$/.test(a[m].t)) && next > m + 1 && (next === hi || !/^(als|wie|bis|seit|während|damit)$/.test(a[m].t))) { cut = m; nextSub = true; break; }
          }
          end = cut >= 0 ? cut - 1 : sub ? j : vorfeld(ctx, a, j, next) - 1;
        } else if (sub && open?.fin && j < hi && !prep(a[j + 1].t)) end = j;
        append(start, end, a[j], sub, false);
        start = end + 1; sub = nextSub;
      }
      append(start, hi, null, false, false);
    }
    return all;
  }

  function fromPair(a, i) {
    const t = a[i].t, prev = a[i - 1]?.t;
    if (!/^(an|aus|ab|auf|her)$/.test(t)) return -1;
    if (t !== 'aus' && /^(mir|dir|ihm|ihr|uns|euch|ihnen|selbst)$/.test(prev) ||
        t === 'an' && /^(vorne?|hinten|oben|unten|innen|außen)$/.test(prev)) return -1;
    for (let j = i - 2; j >= 0 && i - j <= 4 && !a[j].w.pause; j--) {
      if (/^(von|vom)$/.test(a[j].t) && FROM.has(a[i - 1].t) && a[j].f === a[i].f) return j;
    }
    return -1;
  }
  const infinitive = x => x?.v && !x.v.code && x.p === 'v';
  function closing(ctx, a, x) {
    const far = ctx.ix.part.get(x.t)?.n, { t, i } = x, prev = a[i - 1]?.t, nx = a[i + 1], n = nx?.t;
    if (x.cap || x.fin || x.pair || fromPair(a, i) >= 0) return false;
    if (t === 'hin' && n === 'und' && /^(her|wieder)$/.test(a[i + 2]?.t) || prev === 'und' && a[i - 2]?.t === 'hin') return false;
    if (t === 'zu' && prev === 'und' && a[i - 2]?.t === 'ab') return false;
    if (t === 'gleich' || t === 'ab' && n === 'und' && a[i + 2]?.t === 'zu') return false;
    if (CLEAR.has(t) || /^(her|hin).+/.test(t)) return true;
    if (!nx || x.w.pause || nx.f !== x.f || COORD.has(n) || SUB.has(n)) return true;
    if (far === 2) return Object.hasOwn(DA, n) || n === 'zu' && !!infinitive(a[i + 2]);
    if (t === 'nach' && /^(oben|unten|vorne?|hinten|links|rechts|draußen|drinnen|drüben|hause)$/.test(n) ||
        t === 'ab' && /^(heute|morgen|jetzt|sofort|hier|da|dann|und)$/.test(n) ||
        t === 'auf' && /^(einmal|morgen|heute|später)$/.test(n) ||
        t === 'vor' && n === 'allem' || t === 'um' && n === 'so') return false;
    // "schon wieder von uns", "zusammen mit dem Hirsch", "gegenüber von": an adverb with what follows it
    if (/^(wieder|gegenüber)$/.test(t) || t === 'zusammen' && n === 'mit') return false;
    if (prep(n) || Object.hasOwn(DA, n)) return true;
    if (!END.has(t) && t !== 'statt') return far === 1 && NOM.has(n);
    if (t === 'auf' && x.f.fin?.name === 'hören') {
      let j = i + 1;
      while (j < i + 4 && /^(so|viel|ständig|immer|laut|weiter|damit)$/.test(a[j]?.t)) j++;
      if (a[j]?.v?.code === 'zu' || a[j]?.t === 'zu' && infinitive(a[j + 1])) return true;
    }
    if (ABOUT.has(n)) return false;
    if (/^(ich|du|er|wir|man|wer)$/.test(n)) return true;
    if (t === 'an' && a[i + 2]?.t === 'zu' && infinitive(a[i + 3])) return true;
    return t !== 'zu' && nx.p === 'd' && !nx.cap && !ctx.determiner(n) && (t !== 'ein' || AFTER.has(n));   // "um ein pseudonym erschienenes Buch"
  }
  // The verb a first part from the table makes with this one: "schwer" + fallen, never vollenden or "lässt fallen" -> fallen.
  function whole(ctx, t, key, stem) {
    const { D, look, ix } = ctx, rule = ix.part.get(t);
    const fits = ([id]) => { const h = D.head(id); return h[1][0] === 'v' && (!rule || h[0].startsWith(t) && (!rule.only || rule.only.has(h[0].slice(t.length)))); };
    const hit = look(key).filter(fits);
    if (hit.length || !rule || !stem) return hit;
    return look(t + stem.name).filter(([id]) => D.head(id)[0] === t + stem.name && fits([id])).map(([id]) => [id, stem.v.code]);
  }
  function join(ctx, b, x, hit) {
    const { heads, use } = ctx, front = hit.map(([id, code], i) => { use(id); return { id, code:code || (b.fin || b.i < x.i ? 'pr' : ''), s:16 - i, p:'v' }; });
    for (const y of [b, x]) y.w.cand = [...front, ...y.w.cand.filter(c => !front.some(v => v.id === c.id))];
    if (b.part) link(ctx, 'verb', [b, b.part], b.name, b.v.id);
    b.v = front[0]; b.name = heads[b.v.id][0]; b.part = x; x.base = b;
    b.w.tok.k = pos(x); x.w.tok.k = pos(b);
  }
  // "kaputt gemacht", "wenn es weh tut", "stehen zu bleiben": both halves side by side but written apart
  function beside(ctx, a, f) {
    for (const x of f.words) {
      const zu = a[x.i + 1]?.t === 'zu', y = a[x.i + (zu ? 2 : 1)];
      if (!y || y.f !== f || y.cap || x.cap || x.fin || x.part || x.base || x.pair || x.w.pause || !(ctx.ix.part.has(x.t) || APART.has(x.t) || /^(her|hin).+/.test(x.t))) continue;
      if (!y.v || y.p !== 'v' || y.part || (zu ? a[x.i + 1].w.pause || !infinitive(y) : y.fin ? !f.sub : !/^(|pp)$/.test(y.v.code))) continue;
      const hit = whole(ctx, x.t, x.t + y.t, null);
      if (hit.length) join(ctx, y, x, zu ? hit.map(([id]) => [id, 'zu']) : hit);
    }
  }
  function split(ctx, a, f) {
    const { D, heads, look, FREE, PARTICLES, particle, AUX, ix } = ctx;
    beside(ctx, a, f);
    // "hat sich wieder gemeldet": an auxiliary with its participle has no particle of its own
    const aux = f.fin && AUX.has(f.fin.t) && f.words.some(y => y !== f.fin && !y.cap && y.p === 'v' && y.v && (y.v.code === 'pp' || f.fin.name === 'werden' && !y.v.code && !y.base)) ? f.fin : null;
    let last = Infinity;
    for (let j = f.words.length - 1; j > 0; j--) {
      const x = f.words[j], t = x.t;
      if (x.base || !(PARTICLES.has(t) || ix.part.has(t)) || !closing(ctx, a, x)) continue;
      if (last < Infinity && !f.words.slice(j, last).some(y => y.w.pause || /^(und|oder)$/.test(y.t))) continue;
      let b = f.fin, hit;
      if (b && (b.i >= x.i || b === aux || b.part && ix.part.has(t))) b = null;
      if (b) hit = whole(ctx, t, b.t + ' ' + t, b);
      // Some split forms have no independent stem in the dictionary ("flaut ab").
      if (!b || !hit.length || f.words.slice(0, j).some(y => y.i > b.i && COORD.has(y.t))) for (let k = j - 1; k >= 0 && j - k <= 22; k--) {
        const y = f.words[k];
        if (y === b || y === aux || y.cap && !y.w.start || y.part || y.base || y.t === 'bitte' || y.t === 'mal' || y.t === 'halt' && !y.w.start || y.p && !y.v && !y.w.start && y.p !== 'n') continue;
        if (b && !y.w.start && y.p && y.i < b.i || b && hit.length && y.i < b.i) continue;
        const alt = whole(ctx, t, y.t + ' ' + t, null).filter(([, c]) => (c !== 'im' || y.w.start || !y.i || a[y.i - 1].w.pause || IMP.has(a[y.i - 1].t) || a[y.i - 1].t === 'ich' || a[y.i + 1]?.t === 'ich'));
        if (alt.length) { b = y; hit = alt; break; }
      }
      if (!b || b.name === 'lassen' && f.words.some(y => y.i > x.i && infinitive(y))) continue;
      if (!hit.length && FREE[t] && !Object.hasOwn(DA, t) && b.v && !AUX.has(b.t) && (!MODAL.has(b.name) || CLEAR.has(t) && !f.words.some(y => y !== b && infinitive(y))) && !(t === 'zusammen' && /^(machen|sein|haben)$/.test(b.name)) && typeof b.v.id === 'number' && !b.name.includes(' ')) {
        const pt = particle(D, t);
        if (pt != null) {
          const z = [pt, b.v.id], m = Z.madeHead(D, z, t + b.name, 'v');
          heads[m.id] = m.h; hit.push([m.id, b.v.code]); b.w.tok.z = z; x.w.tok.z = z.slice();
        }
      }
      if (!hit.length || t === 'wieder' && MODAL.has(b.name)) continue;                    // "was willst du schon wieder"
      join(ctx, b, x, hit);
      last = j;
    }
  }

  const parts = x => x.part ? [x, x.part] : [x];
  function reflexive(f, x) {
    // "bei ihr": the dative is not the subject "ihr"
    const subject = f.words.find((y, j) => NOM.has(y.t) && y !== x && y.t !== 'es' && !(y.t === 'ihr' && PRE.has(f.words[j - 1]?.t) && !/^(bis|seit|während)$/.test(f.words[j - 1].t))) || f.subject;
    const who = subject?.t;
    // A following infinitive clause can have a different reflexive object.
    const left = f.words.findLastIndex(y => y.i < x.i && y.w.pause);
    const right = f.words.findIndex(y => y.i >= x.i && y.w.pause);
    return f.words.find((y, j) => j > left && (right < 0 || j <= right) && REF.has(y.t) && y !== x && (y.t === 'sich' ? !/^(ich|du|wir|ihr)$/.test(who) || subject.w.t === 'Sie' :
      y.t === 'uns' ? who === 'wir' : y.t === 'euch' ? who === 'ihr' || !who && x.imp :
      /^m/.test(y.t) ? who === 'ich' : who === 'du' || !who && x.imp));
  }
  function verbs(ctx, f) {
    f.verbs = [];
    for (const x of f.words) {
      if (!x.v || x.base || x.v.code === 'pp' && /te[nmrs]$/.test(x.t) && f.words[f.words.indexOf(x) + 1]?.p === 'n' || !x.part && !x.fin && (x.cap && !x.w.start || x.p !== 'v' || !/^(|pp|zu)$/.test(x.v.code))) continue;
      f.verbs.push(x);
      const ix = ctx.ix, id = x.v.id;
      if (x.name !== 'haben' && (x.v.code || x === f.fin || f.fin?.name !== 'lassen') && (ix.self.has(id) || ix.patterns.get(id)?.some(p => p[3] & 1))) x.self = reflexive(f, x);
      if (x.self && (x.name === 'geben' && f.words.some(y => y.t === 'mühe') || PRE.has(f.words[f.words.indexOf(x.self) - 1]?.t))) x.self = null;
      // A reflexive object of the infinitive is not a meaning of the causative verb.
      if (x.self && (x.name === 'lassen' && f.words.some(y => y !== x && infinitive(y)) ||
          x.name === 'sehen' && f.words.some(y => y.t === 'ähnlich') ||
          x.name === 'setzen' && f.words.some((y, j) => y.t === 'wehr' && f.words[j - 1]?.t === 'zur'))) x.self = null;
      if (x.self) link(ctx, 'verb', [...parts(x), x.self], 'sich ' + x.name, id);
      else if (x.part) link(ctx, 'verb', parts(x), x.name, id);
    }
  }
  const nearest = (f, name, i) => {
    let v;
    for (const x of f.verbs) if (x.name === name && (!v || Math.abs(i - x.i) < Math.abs(i - v.i))) v = x;
    return v;
  };
  function match(ctx, a, x, q) {
    const v = nearest(x.f, q.verb, x.i);
    if (!v || v === x || MODAL.has(v.name) || v.name === 'werden' && x.f.verbs.some(y => y !== v && (y.v.code === 'pp' || !y.v.code))) return;
    if (q.words[0] === 'zu' && v.i < x.i && a.slice(v.i, x.i).some(z => z.w.pause)) return;
    if (q.words.length === 1 && /^(wird|werden|werde|wurde|nicht|es)$/.test(x.t)) return;
    // "Keine Angst, es ist leicht, das zu machen"; "Ich will ihr etwas sagen" is not "will sagen"
    if (v.i > x.i && !v.fin && a.slice(x.i, v.i).some(z => z.w.pause) || x.v && MODAL.has(x.name) && Math.abs(v.i - x.i) > 1) return;
    const self = q.self && (v.self || reflexive(x.f, v));
    if (q.self && !self) return;
    const found = [x], words = q.words;
    let skips = 0, first = x.i;
    for (const d of [-1, 1]) {
      let j = x.i;
      for (let k = q.at + d; k >= 0 && k < words.length; k += d) {
        const key = words[k], det = ctx.determiner(key);
        for (;;) {
          const y = a[j += d];
          if (!y || y.f !== x.f || y === v) return;
          if (key === y.t || det.startsWith('ein') && ctx.determiner(y.t) === det && !(key.startsWith('kein') && !y.t.startsWith('kein'))) {
            found.push(y); first = Math.min(first, j); break;
          }
          if (++skips > 2 || !'adqp'.includes(y.p) || !y.p || y.cap) return;
        }
      }
    }
    if (words.length === 1) {
      let j = first - 1;
      while (j >= first - 3 && a[j]?.p === 'a' && !a[j].cap && !a[j].w.pause) j--;
      const prev = a[j];
      if (prev && prev.f === x.f && !prev.w.pause && !prev.t.startsWith('kein') && (prep(prev.t) || ctx.determiner(prev.t))) return;
      if (v.name === 'haben' && x.f.verbs.some(y => y !== v && y.v.code === 'pp' && y.name !== 'haben')) return;
    }
    if (self) found.push(self);
    const h = q.id != null && ctx.use(q.id);
    return { words:[...found, ...parts(v)], id:q.id, t:h ? h[0] : q.title, g:q.gloss, v, length:words.length + 1, skips };
  }
  function phrases(ctx, a) {
    const { ix, look, use } = ctx, matches = [];
    for (const x of a) {
      const options = ix.anchors.get(x.t);
      if (options) for (const q of options) {
        const m = match(ctx, a, x, q);
        if (m) matches.push(m);
      }
      if (x.w.pause || !a[x.i + 1]) continue;
      let key = x.t + ' ' + a[x.i + 1].t;
      const max = ix.fixed ? ix.fixed.get(key) || 0 : 6;
      for (let n = 2; n <= max && x.i + n <= a.length; n++) {
        if (n > 2) {
          if (a[x.i + n - 2].w.pause) break;
          key += ' ' + a[x.i + n - 1].t;
        }
        for (const [id] of look(key)) {
          const h = ctx.D.head(id);
          if (h[1][0] !== 'h' || ix.verbs.has(id)) continue;
          const v = h[5] && nearest(x.f, h[5], x.i);
          if (h[5] && !v) continue;
          const words = a.slice(x.i, x.i + n);
          // An inverted subject after a fronted constituent isn't a hortative.
          if (n === 2 && words[1].t === 'wir' && x.fin && !x.w.start && !x.w.quote) continue;
          if (/!$/.test(h[0]) && !words[n - 1].w.pause) continue;
          // "so gut wie ich" compares; "die Darbietung des Abends" is not "in the evening"
          if (h[0] === 'so gut wie' && words[0].pair || words[0].t === 'des' && a[x.i - 1]?.p === 'n') continue;
          if (n === 2 && !v && words[0].base === words[1] && ctx.ix.part.has(words[0].t)) continue;
          if (words.some(y => y.part && !words.includes(y.part) || y.base && !words.includes(y.base))) continue;
          if (words[n - 1].p === 'a' && a[x.i + n]?.cap && !words[n - 1].w.pause) continue;
          if (v) words.push(...parts(v));
          matches.push({ words, id, t:h[0], length:n + (v ? 1 : 0), skips:0 });
          break;
        }
      }
    }
    if (!matches.length) return;
    const seen = new Set();
    for (const m of matches.sort((a, b) => b.length - a.length || !!b.v - !!a.v || a.skips - b.skips)) {
      if (m.words.some(x => seen.has(x))) continue;
      for (const x of m.words) { seen.add(x); if (m.id != null) x.w.tok.h = m.id; }
      const id = m.id ?? look(m.t).find(([i]) => ctx.D.head(i)[0] === m.t)?.[0] ?? m.v.v.id;
      link(ctx, 'phrase', m.words, m.t, id, m.g);
    }
  }

  const TIME = /^(?:uhr|sekunden?|minuten?|stunden?|tag(?:e[nrs]?)?|wochen?|monate?n?|jahre?n?|morgen|abend|nacht|mittag|wochenende|zeit|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|heute|gestern|damals|jetzt|bald|später|früh)$/;
  const WITH = /^(?:auto|bus|zug|bahn|flugzeug|fahrrad|rad|schiff|wagen|motorrad|taxi|hilfe|absicht|freude|vergnügen|stimme)$/;
  const PLACE = /^(?:uni|ort|see|wand|ecke|tür)$|(?:bahnhof|schule|universität|theke|straße|küste|grenze|meer|strand|hafen|tisch|fenster|platz|kasse|haus|klinik|institut|theater|ufer|fluss|stelle)$/;
  function object(ctx, a, y) {
    if (Object.hasOwn(DA, y.t)) return { prep:DA[y.t], da:true, c:'' };
    const short = Object.hasOwn(SHORT, y.t) && SHORT[y.t], p = short ? short.slice(0, -1) : y.t;
    const x = a[y.i + 1];
    if (!x || y.w.pause || x.base || x.fin || p === 'nach' && (x.p === 'd' || x.t === 'hause' || a[y.i - 1]?.t === 'je') ||
        p === 'zu' && (/^(hause|fuß|ende|besuch|zweit|dritt|viert|mittag|beginn|anfang|weihnachten|ostern|silvester)$/.test(x.t) || infinitive(x) || x.p === 'a' && !/e[nmrs]?$/.test(x.t))) return;
    const d = ctx.determiner(x.t);
    let noun = d && !short ? a[y.i + 2] : x;
    while (noun?.p === 'a' && !noun.cap && noun.i < y.i + 4 && /e[nmrs]?$/.test(noun.t) && a[noun.i + 1]) noun = a[noun.i + 1];
    const time = x.w.tok.f === 'd' || x.p === 'u' || TIME.test(noun?.t);
    if (p === 'nach' && /^(studium|arbeit|schule|essen|vorstellung|urlaub|prüfung|pause|schluss|ende|beginn|krieg|tod)$/.test(noun?.t)) return;
    if (time && p !== 'auf') return;
    const way = p === 'mit' && WITH.test(noun?.t);
    let c = short ? short.slice(-1) : '';
    if (!c) {
      if (/^(mir|dir|ihm|ihnen)$/.test(x.t) || /^(dem|einem|der|einer)$/.test(d) || x.p === 'a' && /em$/.test(x.t)) c = 'D';
      else if (d === 'den' && noun?.w.cand.some(z => z.p === 'n' && z.code === 'pl')) c = 'D';
      else if (/^(mich|dich|ihn|es)$/.test(x.t) || /^(den|einen|die|das|eine)$/.test(d)) c = 'A';
    }
    return { prep:p, c, time, noun, way };
  }
  function patterns(ctx, a, f) {
    const rows = [];
    for (const x of f.words) {
      if (x.base) continue;
      if (f.verbs.includes(x)) {
        const ps = ctx.ix.patterns.get(x.v.id);
        if (ps) for (const p of ps) rows.push({ x, p, cls:'v' });
      }
      for (const c of x.w.cand) if (c.p === 'n' || c.p === 'a') {
        const ps = ctx.ix.patterns.get(c.id);
        if (ps && (c === x.top || !x.cap && c.p === 'n' && !x.fin && x.t === ctx.heads[c.id][0].toLowerCase()))
          for (const p of ps) rows.push({ x, p, cls:c.p });
      }
    }
    if (!rows.length) return;
    for (const y of f.words) {
      if (y.base || y.pair || !prep(y.t) && !Object.hasOwn(DA, y.t)) continue;
      const obj = object(ctx, a, y);
      if (!obj) continue;
      let best;
      for (const { x, p, cls } of rows) {
        const [id, pre, c, flags, title, g, verb, whole, tr] = p;
        if (x.name === 'fragen' && pre === 'nach' && reflexive(f, x)) continue;
        if (obj.prep !== pre || obj.c && obj.c !== c || obj.time && c !== 'A' || obj.way && cls !== 'a' || x === y || flags & 1 && !x.self) continue;
        if (cls === 'v' && x.i < y.i && a.slice(x.i, y.i).some(z => z.w.pause) &&
            f.verbs.some(z => z.i > y.i && (z.v.code === 'zu' || a[z.i - 1]?.t === 'zu'))) continue;
        if (cls === 'v' && !obj.da && (x.name === 'liegen' && pre === 'an' && (PLACE.test(obj.noun?.t) || !f.words.some(z => /^(es|was|dies)$/.test(z.t) || z.t === 'das' && !a[z.i + 1]?.cap && a[z.i + 1]?.p !== 'a') && !/^(mir|dir|ihm|ihr|uns|euch|ihnen)$/.test(a[y.i + 1]?.t)) ||
            x.name === 'halten' && pre === 'für' && f.words.some(z => z.i > y.i && z.t === 'für') ||
            /^(spielen|bleiben|sehen)$/.test(x.name) && y.i < x.i && y.i === f.words[0].i || x.name === 'spielen' && pre === 'mit' && a[y.i + 1]?.p === 'a' ||
            // "Auf ihrer Reise nach Mexiko sahen sie …": inside what stands before the verb
            !f.sub && f.fin && y.i < f.fin.i && f.words.slice(0, f.words.indexOf(y)).some(z => !/^[dcq]$/.test(z.p)) ||
            x.name === 'lesen' && pre === 'über' && a[y.i - 1]?.p === 'n')) continue;
        // Nominal complements and temporal adjuncts compete with verb government.
        if (cls === 'v' && !obj.da && (pre === 'von' && (/^(teil|zahl|reihe|menge|gruppe|vielzahl|anzahl|hunderte|tausende)$/.test(a[y.i - 1]?.t) || a[y.i + 2]?.t === 'her') ||
            x.name === 'gelten' && pre === 'für' && a.slice(x.i + 1, y.i).some(z => z.t === 'als' && !z.pair) ||
            x.name === 'bleiben' && pre === 'bei' && f.words.some(z => z.i > y.i && (/^(in|im|am|auf)$/.test(z.t) ||
              z.p === 'a' && z.i > obj.noun?.i && (z === f.words.at(-1) || z.i + 1 === x.i))))) continue;
        if (x.name === 'arbeiten' && PLACE.test(obj.noun?.t)) continue;
        const d = y.i - x.i, words = cls === 'v' ? parts(x) : [x];
        if (cls === 'n' && !(d === 1 || d > 1 && d <= 3 && a.slice(x.i + 1, y.i).every(z => z.p === 'd' || z.p === 'q') || d < 0 && (y === f.words[0] || obj.da))) continue;
        // "Mit dem neuen Auto ist er sehr zufrieden"
        if (cls === 'a' && !(d === 1 || d < 0 && (d >= -4 || d >= -9 && y === f.words[0] && f.verbs.some(z => z.name === 'sein')))) continue;
        // "zu einer guten Rede" is not "gut zu"; "die dazu bereiten Leute" is
        const next = a[x.i + 1], of = cls === 'a' && next && !x.w.pause && (next.p === 'n' || /e[nmrs]?$/.test(x.t) && x.t !== x.name && next.w.cand.some(z => z.p === 'n'));
        if (of && d < 0 && !(y.i && ctx.determiner(a[y.i - 1].t))) continue;
        const es = flags & 2 && f.words.find(z => z.t === 'es' || /'s$/i.test(z.w.t));
        if (flags & 2 && !es && !obj.da) continue;
        if (es) words.push(es);
        if (flags & 1) words.push(x.self);
        // "Das Interesse an X hatte einen Höhepunkt": the noun is the subject
        const v = verb && !of && !(cls === 'n' && !f.sub && f.fin && x.i < f.fin.i && /^(das|die|der)$/.test(a[x.i - 1]?.t)) && nearest(f, verb, x.i);
        if (v) words.push(...parts(v));
        const score = (cls === 'n' && d > 0 ? 100 : cls === 'a' ? 60 : cls === 'n' ? 25 : 30) + (flags & 1) * 5 - Math.abs(d);
        // "damit kann ich nichts anfangen": to have no use for it, not to begin with it
        const use = x.name === 'anfangen' && pre === 'mit' && f.words.find(z => /^(nichts|etwas|was|viel|wenig)$/.test(z.t));
        if (use) words.push(use);
        if (!best || score > best.score) best = { score, words, t:use ? 'etwas mit jemandem/etwas anfangen können' : v ? whole : title, id, g:use ? null : v ? tr : g, n:pre + (c === 'A' ? ' + Akkusativ' : ' + Dativ') };
      }
      if (best) link(ctx, 'pattern', [...best.words, y], best.t, best.id, best.g, best.n);
    }
  }

  function pairs(ctx, a) {
    const used = new Set();
    for (let i = a.length - 1; i >= 0; i--) {
      const x = a[i], t = /^kein(e[nmrs]?)?$/.test(x.t) ? 'kein' : x.t, prev = a[i - 1], start = !i || prev.w.pause;
      const rows = ctx.ix.pairs.get(t);
      if (!rows || used.has(i) || t === 'und' || t === 'zwar' && prev?.t === 'und' || t === 'wenn' && !start && prev.t !== 'und') continue;
      if (t === 'mal' && /^(schon|noch|doch|ein|erst|guck|sag|hör|schau|komm|warte?)$/.test(prev?.t)) continue;
      outer: for (const { left, right, t:title, g } of rows) {
        if (left.length > 1 && a[i + 1]?.t !== left[1]) continue;
        const zu = right[0][0] === 'zu';
        for (let j = i + left.length; j < a.length && j <= i + 48; j++) {
          const y = a[j], before = a[j - 1];
          if (zu && (before.w.pause || y.fin)) break;
          if (used.has(j)) continue;
          const fused = zu && y.v?.code === 'zu', end = fused ? ['zu'] : right.find(r => r[0] === y.t && (r.length === 1 || a[j + 1]?.t === r[1]));
          if (!end || zu && !fused && !infinitive(a[j + 1])) continue;
          if (t === 'sowohl' && end.length === 1 && a.slice(j + 1, j + 9).some(z => /^(wie|als)$/.test(z.t) && a[z.i + 1]?.t === 'auch')) continue;
          if (t === 'ohne' && a[i + 1]?.p === 'n' && prep(a[i + 2]?.t)) continue;
          if (t === 'mal' && (!before.w.pause && before.t !== 'und' || j === i + 1)) continue;
          if (t === 'was' && (j - i > 4 || !a[j + 1] || !(/^(ein(e[nmrs]?)?|welche)$/.test(a[j + 1].t) || !ctx.determiner(a[j + 1].t) && /^[naq]$/.test(a[j + 1].p))) || t === 'wenn' && !before.w.pause && !before.fin ||
              y.t === 'bis' && (j - i > 5 || j === i + 1 || a.slice(i + 1, j).some(z => z.fin)) || /^(an|aus)$/.test(y.t) && fromPair(a, j) !== i) continue;
          if (t === 'um' && prev?.t === 'rund' || t === 'ohne' && a[i - 1]?.t === 'um' || y.t === 'wie' && before.w.pause && a[j + 1]?.fin) continue;
          // "so gut wie nie": almost
          if (y.t === 'wie' && t === 'so' && before.t === 'gut' && a[j + 1] && !NOM.has(a[j + 1].t) && (/^(gar|nichts|niemand|alle|alles|jeder|jede|jedes|kein.*)$/.test(a[j + 1].t) || !a[j + 1].cap && /^[ad]$/.test(a[j + 1].p) && !ctx.determiner(a[j + 1].t) || a[j + 1].v?.code === 'pp')) continue;
          if (y.t === 'wie' && /^(so|genauso|ebenso)$/.test(t) && (j - i > 3 || t === 'so' && j === i + 1)) continue;
          if (t === 'so' && y.t === 'als' && (j - i > 8 || x.w.pause && j > i + 1)) continue;
          if (t === 'so' && y.t === 'dass' && (!/^[ad]$/.test(a[i + 1]?.p) || a[i + 2]?.t === 'wie' || a.slice(i, j - 1).some(z => z.w.pause))) continue;
          const parts = [...a.slice(i, i + left.length), ...a.slice(j, j + end.length)];
          if (left.length === 2 && y.t === 'sondern' && end.length === 1) {
            for (let k = j + 1; k <= j + 3 && a[k] && !a[k - 1].w.pause; k++) if (a[k].t === 'auch') { parts.push(a[k]); break; }
          }
          for (const w of parts) { w.pair = true; used.add(w.i); }
          link(ctx, 'pair', parts, title, null, g);
          break outer;
        }
      }
    }
  }
  function tense(ctx, f) {
    const { words, fin } = f;
    for (const aux of f.verbs) {
      const v = aux.name;
      if (aux.part || !/^(haben|sein|werden)$/.test(v) || aux.t === 'worden' || aux !== fin && (v !== 'werden' || aux.v.code)) continue;
      const idx = words.indexOf(aux), back = idx > 0 && (f.sub || idx === words.length - 1 || aux !== fin);
      let j = back ? idx - 1 : words.length - 1;
      if (!back) {
        // The purpose clause is outside the right bracket, even without a comma.
        for (let i = idx + 1; i < j; i++) {
          if (words[i].pair && /^(um|ohne|statt|anstatt)$/.test(words[i].t)) { j = i - 1; break; }
          if (words[i].w.pause && (words[i].v?.code === 'pp' || infinitive(words[i]))) { j = i; break; }
        }
        while (j > idx && /^(aber|und|oder|doch|als|wie|denn)$/.test(words[j].t)) j--;
        // "hat aufgehört zu rauchen": the infinitive with "zu" hangs on the participle
        if (words[j].v?.code === 'zu' || infinitive(words[j]) && words[j - 1]?.t === 'zu') for (let i = j - 1; i > idx; i--) if (words[i].v?.code === 'pp' && words[i].p === 'v') { j = i; break; }
      }
      let x = words[j], passive = false;
      const rest = [aux];
      if (v === 'sein' && x?.t === 'worden') { rest.push(x); x = words[--j]; passive = true; }
      if (!x || x === aux || x.w.pause && x.i + 1 === aux.i || !x.v || x.p !== 'v' && !(v === 'haben' && x.v.code === 'pp') || x.part && x.part.i > x.i || x.base || x.cap && !x.w.start || MODAL.has(x.name)) continue;
      let n;
      // Infinitive and strong participle coincide. A preceding modal forces passive;
      // without context neither Futur nor Passiv is safe.
      const same = !x.v.code && /^(?:be|ver|er|ent|zer|über|unter)(?:fallen|lesen|geben|nehmen|halten|tragen|lassen|fahren|rufen|schlagen|fangen|essen|treten|sehen|laufen|schlafen)$|^vergessen$/.test(x.name);
      if (v === 'werden' && same) {
        if (words.some(y => y.i < x.i && MODAL.has(y.name))) n = 'Passiv';
      } else if (x.v.code === 'pp') {
        if (v === 'sein' && !passive && (x.name === 'scheren' || x.name === 'liegen' && words.some(y => y.t === 'daran'))) continue;
        if (v === 'sein' && !passive && ctx.ix.sein.get(x.v.id) === 1 && /^(unterbrechen|tauchen|öffnen|schließen|ziehen)$/.test(x.name)) continue;
        if (v === 'werden' || passive) n = 'Passiv';
        else if (v === 'sein' ? ctx.ix.sein.has(x.v.id) : ctx.ix.sein.get(x.v.id) !== 0)
          n = aux.v.code === 'k2' ? 'Konjunktiv II' : aux.v.code === 'pt' ? 'Plusquamperfekt' : 'Perfekt';
      } else if (!x.v.code && words[j - 1]?.t !== 'zu' && v === 'werden' && aux === fin && !/^(wurde|wurden|wurdest|wurdet)$/.test(aux.t)) n = /^würd/.test(aux.t) ? 'Konjunktiv II' : 'Futur';
      if (n) link(ctx, 'tense', [...parts(x), ...rest], x.name, x.v.id, null, n);
    }
  }
  Z.bind = function (ctx) {
    ctx.ix = index(ctx.D.bund);
    let a = [];
    for (const w of ctx.W) {
      a.push(word(ctx, w, a.length));
      // Bound work on long streams of unpunctuated automatic captions.
      if (!w.stop && (a.length < 96 || !w.pause && a.length < 160)) continue;
      if (a.length >= 2) {
        participles(ctx, a);
        const clauses = frames(ctx, a);
        pairs(ctx, a);
        for (const f of clauses) {
          split(ctx, a, f);
          verbs(ctx, f);
          patterns(ctx, a, f);
          tense(ctx, f);
        }
        phrases(ctx, a);
      }
      a = [];
    }
  };

  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
