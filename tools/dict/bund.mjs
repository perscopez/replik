/* dict/bund.json for lib/bund.js: which words belong together although they stand apart.
   Read out of the finished dictionary (phrases with their verb, patterns, "sein" verbs, reflexive verbs) and bund.tsv (grammar).
   node tools/dict/bund.mjs [dictionary folder] [--list]      after build.py */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const here = path.dirname(new URL(import.meta.url).pathname), dir = process.argv[2] && process.argv[2][0] !== '-' ? path.resolve(process.argv[2]) : path.join(here, '../../extension/dict'), list = process.argv.includes('--list');
const Z = createRequire(import.meta.url)('../../extension/lib/dict.js');
const D = await Z.openDict(async p => { const b = await fs.promises.readFile(path.join(dir, p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); });

const SLOT = /^(?:jemand(?:e[mns])?s?|jmd[mns]?|jd[mns]|etwas|etw|was|irgendwas|irgendwo|irgendwohin|irgendwie|(?:zwei|einer?|dem|den|der|die|das) (?:Sachen?|Dinge?n?))$/i;
const DET = /^(?:der|die|das|dem|den|des|(?:k?ein|mein|dein|sein|ihr|unser|euer|eur)(?:e[mnrs]?)?)$/i;
const PREP = 'an auf aus bei durch für gegen in mit nach ohne über um unter von vor zu zwischen hinter neben'.split(' ');
const verbs = new Map(), nouns = new Map(), adjs = new Map(), rank = h => h[2] || 90000;
const keep = (m, k, id, h) => { const o = m.get(k); if (o == null || rank(h) < rank(D.head(o))) m.set(k, id); };
// Light-verb groups without an entry of their own: taken only if the dictionary's German texts use them, and without a translation.
const groups = ['zur Verfügung stellen', 'zur Verfügung stehen', 'eine Rolle spielen', 'sich Mühe geben', 'sich Sorgen machen', 'Lust haben', 'Glück haben', 'Pech haben', 'einen Gefallen tun', 'zum Lachen bringen', 'einen Blick werfen', 'zu tun haben'];
const found = new Set();
const sein = [], sich = [], pats = [], heads = [];
for (let id = 0; id < D.size; id++) {
  const h = D.head(id);
  if (!h) continue;
  if (h[1][0] === 'h') heads.push(id);
  else if (h[1] === 'v') keep(verbs, h[0], id, h);
  else if (h[1][0] === 'n') keep(nouns, h[0], id, h);
  else if (h[1][0] === 'a') keep(adjs, h[0], id, h);
  const e = await D.entry(id);
  if (!e) continue;
  if (h[1] === 'v' && (e.aux || []).includes('sein')) sein.push(id * 2 + (e.aux.length > 1 ? 1 : 0));   // odd: haben or sein
  if (h[1] === 'v' && e.rx) sich.push(id * 2 + (e.rx > 1 ? 1 : 0));                                      // odd: always
  if (found.size < groups.length) { const all = JSON.stringify(e); for (const g of groups) if (!found.has(g) && all.includes(g)) found.add(g); }
  for (const [text, tr] of e.pat || []) pats.push([id, h[1][0], text, tr]);
}

// "jemandem auf die Nerven gehen" -> verb gehen, words "auf die *nerven"; the rarest word is the one to look for
const often = w => Math.min(90000, ...D.forms(w).map(([id]) => D.head(id)).filter(h => h[1][0] !== 'h' && !'eb'.includes(h[1][0])).map(rank));
function template(text, verb) {
  let t = text.replace(/\s*\([^)]*\)/g, '').replace(/\b(?:einer|eine) Sache\b/g, 'etwas').replace(/\bjmd([mns])?\./g, 'jemand').replace(/\bjd([mns])\./g, 'jemand').replace(/\betw\./g, 'etwas').replace(/\bjemande[mns]\/etwas\b/g, 'etwas').trim();
  if (/[,:;/"„“.!?…]|\d/.test(t)) return null;                               // sentences and variants
  let words = t.split(/\s+/);
  const last = words[words.length - 1];
  if (!verb && verbs.has(last)) verb = last;
  if (!verb) return null;
  const at = words.lastIndexOf(verb);
  if (at < 0 || at !== words.length - 1) return null;                    // sentences: "ich habe mich verlaufen"
  words.splice(at, 1);
  if (words[words.length - 1] === 'zu') return null;
  const self = words.includes('sich');
  // "etwas auf dem Kasten haben": a slot; "so etwas", "etwas Gutes" stay out of the table
  words = words.filter(w => !SLOT.test(w) && w !== 'sich' && w !== 'es');
  if (!words.length || words.length > 7) return null;
  if (words.some(w => !/^[\p{L}\-]+$/u.test(w))) return null;
  const plain = words.filter(w => !DET.test(w) && !PREP.includes(w));
  if (!plain.length) return null;
  let a = -1, max = -1;
  words.forEach((w, i) => { if (DET.test(w) || PREP.includes(w)) return; const r = often(w) + (/^\p{Lu}/u.test(w) ? 100000 : 0); if (r > max) { max = r; a = i; } });
  return { verb, self, es: / es |^es /.test(' ' + t), words, key: (self ? '~' : '') + words.map((w, i) => (i === a ? '*' : '') + w).join(' ') };
}

const H = [], seen = new Set();
for (const id of heads) {
  const h = D.head(id), t = template(h[0], h[5]);
  if (!t || t.verb === 'sein' && t.words.length === 1 && !/^\p{Lu}/u.test(t.words[0])) continue;       // "kaputt sein"
  H.push(id.toString(36) + '|' + t.verb + '|' + t.key);
  seen.add(t.verb + '|' + t.key.replace(/[*~]/g, '').toLowerCase());
}

// word groups worth learning as one: a verb that means little without its noun ("eine Entscheidung treffen"), not "Wasser trinken"
const LIGHT = new Set('machen geben nehmen haben stellen treffen halten bringen kommen gehen fahren ziehen schließen leisten führen setzen legen stehen stecken fallen schaffen bekommen kriegen lassen tun üben sparen ausgeben ausstellen bestehen ablegen abschließen erheben einlegen fassen begehen feiern verlieren gewinnen spielen erstatten aufgeben verdienen'.split(' '));
const plain = t => t.verb === 'haben' || t.verb === 'kriegen' || t.verb === 'bekommen' ? !DET.test(t.words[0]) : !/^(?:gehen|kommen|fahren|bringen|stehen|ziehen)$/.test(t.verb) || !(PREP.includes(t.words[0]) && DET.test(t.words[1] || ''));

// patterns with a preposition and an open object: "auf jemanden warten · auf + Akkusativ" -> warten + auf + A
const P = [], O = [], done = new Map();
const OBJ = { A: 'jemanden/etwas', D: 'jemandem/etwas' };
const turk = new Map();
for (const [id, p, text, tr] of pats) {
  const [body, tail] = text.split(' · '), m = tail && /^(\S+) \+ (Akkusativ|Dativ)$/.exec(tail);
  if (m && PREP.includes(m[1])) {
    const w = body.replace(/\s*\([^)]*\)/g, '').split(' '), i = w.findIndex((x, j) => x === m[1] && /^(?:jemande[mn]|etwas|jemand)$/.test(w[j + 1] || '')), verb = [...w].reverse().find(x => verbs.has(x));
    if (i < 0) continue;
    const c = m[2][0], self = w.includes('sich');
    const noun = w.find((x, j) => /^\p{Lu}/u.test(x) && j !== i + 1), adj = !noun && w.find((x, j) => j !== i && j !== i + 1 && x !== verb && adjs.has(x) && !/^(?:sich|sehr)$/.test(x));
    turk.set([noun || adj || verb, m[1], self ? 1 : 0].join('|'), [body.trim(), tr, noun || adj ? verb || '' : '', c]);
    continue;
  }
  if (tail) continue;
  // word groups from the lists: "eine Prüfung bestehen", "jemandem die Hand geben"
  const t = template(text.replace(/\s*\((?:Akkusativ|Dativ)\)\s*$/, ''), '');
  if (!t || !LIGHT.has(t.verb) || !plain(t) || !t.words.some(w => /^\p{Lu}/u.test(w))) continue;
  const k = t.verb + '|' + t.key.replace(/[*~]/g, '').toLowerCase();
  if (seen.has(k)) continue;
  seen.add(k);
  O.push([t.verb, t.key, text.replace(/\s*\([^)]*\)\s*$/, ''), tr]);
}
for (const text of groups) if (found.has(text)) {
  const t = template(text, '');
  if (t) O.push([t.verb, t.key, text, '']);
}
// Only try a contiguous forms key if a non-verbal phrase can start with those words.
const fixed = new Map();
for (const id of heads) {
  const h = D.head(id);
  if (h[5]) continue;
  const words = h[0].toLowerCase().match(/[^\s,;.!?…()\[\]\/]+/gu);
  if (words && words.length >= 2) {
    const key = words[0] + ' ' + words[1];
    fixed.set(key, Math.max(fixed.get(key) || 0, words.length));
  }
}
const C = [], T = ['', '', ''], off = [];
for (const line of fs.readFileSync(path.join(here, 'bund.tsv'), 'utf8').split('\n')) {
  if (!line || line[0] === '#') continue;
  const f = line.split('\t');
  if (f[0] === 'c') { C.push(f.slice(1)); continue; }
  if (f[0] === 't') {                                                      // "kaputt" + machen, gehen …: is there such a verb?
    T[f[1]] = f[2].split(' ').filter(w => { const [t, only] = w.split('='), l = only ? only.split(',') : [...verbs.keys()], ok = l.some(v => verbs.has(t + v) && verbs.has(v)); if (!ok) off.push(t); return ok; }).join(' ');
    continue;
  }
  if (f[0] === 's') { for (const w of f[1].split(' ')) if (verbs.has(w) && !sich.some(n => n >> 1 === verbs.get(w))) sich.push(verbs.get(w) * 2); continue; }
  const [, prep, c, cls, words] = f;
  for (let w of words.split(' ')) {
    const es = w[0] === '!'; if (es) w = w.slice(1);
    const self = w[0] === '~'; if (self) w = w.slice(1);
    const id = (cls === 'v' ? verbs : cls === 'n' ? nouns : adjs).get(w);
    if (id == null) { off.push(w); continue; }
    const got = turk.get([w, prep, self ? 1 : 0].join('|')), fit = got && got[3] === c, whole = fit && got[2];
    const text = (es ? 'es ' : '') + (cls === 'v' ? (self ? 'sich ' : '') + prep + ' ' + OBJ[c] + ' ' + w : w + ' ' + prep + ' ' + OBJ[c]);
    P.push([id, prep, c, (self ? 1 : 0) + (es ? 2 : 0), text, fit && !whole ? got[1] : '', ...(whole ? [got[2], got[0], got[1]] : [])]);
    done.set([w, prep].join('|'), 1);
  }
}
// what the user's own patterns know beyond the table
for (const [k, [text, tr, verb, c]] of turk) {
  const [w, prep, self] = k.split('|');
  if (done.has(w + '|' + prep)) continue;
  const big = /^\p{Lu}/u.test(w), id = big ? nouns.get(w) ?? (D.forms(w).find(([x]) => D.head(x)[1][0] === 'n') || [])[0] : verbs.has(w) ? verbs.get(w) : adjs.get(w);
  if (id == null) { off.push(w + '?'); continue; }
  const cls = D.head(id)[1][0], short = cls === 'v' ? (+self ? 'sich ' : '') + prep + ' ' + OBJ[c] + ' ' + w : D.head(id)[0] + ' ' + prep + ' ' + OBJ[c];
  P.push([id, prep, c, +self, short, verb && cls !== 'v' ? '' : tr, ...(verb && cls !== 'v' ? [verb, text, tr] : [])]);
}
const delta = l => { let o = 0; return l.sort((a, b) => a - b).map(x => { const d = x - o; o = x; return d.toString(36); }).join(' '); };
const out = { v: 1, f: [...fixed].map(([key, n]) => n + key), h: H, o: O, p: P, c: C, t: T.slice(1), s: delta(sein), r: delta(sich) };
const text = JSON.stringify(out);
fs.writeFileSync(path.join(dir, 'bund.json'), text);
console.log(`bund.json ${(Buffer.byteLength(text) / 1024).toFixed(0)} kB · ${H.length} phrases · ${O.length} word groups · ${P.length} patterns (${P.filter(p => p[5] || p[8]).length} with Turkish) · ${C.length} connectors · ${sein.length} sein · ${sich.length} sich`);
if (off.length) console.log('not in the dictionary:', off.join(' '));
if (list) { console.log(P.map(p => p.join(' | ')).join('\n')); console.log(O.map(p => p.join(' | ')).join('\n')); console.log(H.map(s => { const [i, v, k] = s.split('|'); return D.head(parseInt(i, 36))[0] + ' => ' + v + ' | ' + k; }).join('\n')); }
