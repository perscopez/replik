#!/usr/bin/env python3
"""Step 2 of the dictionary build: merge the extracted sources and write the packed files the extension reads.

    python3 -I build.py <extract dir> <de_50k.txt> <wikdict de-tr.json> <output dir> <own-lists dir or -> [tr_full.txt]

tr_full.txt is the Turkish list of the same frequency project; with it, words hardly anyone uses in Turkish
(beeilen = "ivmek") move behind the usual ones ("acele etmek").

Output (see extension/lib/dict.js for the reader):
    forms.bin   every inflected form -> entry numbers, hashed into buckets
    heads.bin   one short line per entry: word, class, rank, first Turkish meanings
    e/NNN.bin   full entries as deflated JSON, SHARD entries each
    meta.json   counts, sources and licences
"""
import collections
import glob
import json
import math
import os
import re
import struct
import sys
import zlib

SHARD = 512
BUCKETS = 4096
HEAD_BLOCK = 64
PARTICLES = ['zusammen', 'zurück', 'weiter', 'wieder', 'vorbei', 'voraus', 'herunter', 'hinunter', 'herein', 'hinein', 'heraus',
             'hinaus', 'herauf', 'hinauf', 'herum', 'umher', 'daran', 'darauf', 'dabei', 'dazu', 'durch', 'entgegen', 'entlang',
             'empor', 'fern', 'fest', 'fort', 'frei', 'gegenüber', 'gleich', 'heim', 'hoch', 'klar', 'kennen', 'runter', 'raus',
             'rein', 'rauf', 'rüber', 'rum', 'statt', 'teil', 'über', 'unter', 'vorher', 'vorwärts', 'nieder', 'nach', 'hinter',
             'vor', 'auf', 'aus', 'bei', 'ein', 'her', 'hin', 'los', 'mit', 'um', 'weg', 'ab', 'an', 'da', 'zu']


def tr_lower(s):
    return s.replace('İ', 'i').replace('I', 'ı').lower()


FOLD = str.maketrans('ıâîûçğöşü', 'iaiucgosu')
NAME_NOTE = re.compile(r'soyad|erkek ad|kadın ad|bir ad$|\bisim$|kelimesiyle|çoğulu|tamlayan', re.I)


def norm_tr(s):
    s = re.sub(r'\([^)]*\)', '', tr_lower(s))
    return re.sub(r'[^a-zçğıöşüâîû ]', '', s).translate(FOLD).strip()


UML = str.maketrans('äöü', 'aou')


def near(form, lemma, noun=False):
    """Drops table noise such as old spellings: a form starts like its lemma, or with ge-."""
    def k(c):
        c = c.lower()
        return 'v' if c in 'aeiouyäöü' else c
    if noun:
        a, b = form.lower().translate(UML), lemma.lower().translate(UML)
        return a[:2] == b[:2] and len(a) >= len(b) - 3
    return k(form[0]) == k(lemma[0]) or form.lower().startswith('ge') or lemma in ('sein', 'gut', 'viel', 'gern', 'gerne', 'wenig', 'bald')


def split_top(text, seps):
    """Split on separators that are not inside parentheses."""
    out, depth, cur = [], 0, ''
    for ch in text:
        if ch in '([':
            depth += 1
        elif ch in ')]':
            depth = max(0, depth - 1)
        if depth == 0 and ch in seps:
            out.append(cur)
            cur = ''
        else:
            cur += ch
    out.append(cur)
    return [x.strip(' .:') for x in out if x.strip(' .:')]


def atomic(gloss):
    """'çabuk, hızlı, seri' -> three meanings; a long definition stays whole and is marked."""
    gloss = re.sub(r'^\(?[a-zçğıöşü ]{3,24}\)?:\s+', '', gloss).strip().rstrip('.')
    gloss = re.sub(r'\s*\[[^\]]*\]', '', gloss)
    parts = split_top(gloss, ',;/')
    if parts and all(len(p) <= 34 for p in parts):
        return parts, False
    head = split_top(gloss, ';')
    if head and len(head[0]) <= 34 and len(head) > 1:
        return [head[0]], False
    first = split_top(gloss, ',')
    if first and len(first[0]) <= 24 and len(first) > 1 and ' ' not in first[0]:
        return [first[0]], False
    return [gloss], len(gloss) > 34


LIGHT = set('etmek olmak yapmak vermek almak kılmak bir şey şeyi şeye birini birine birinden bir şeyden ile için gibi çok daha en ve ya da veya -i -e -de -den'.split())
TENSES = 'di dı du dü ti tı tu tü iyor ıyor uyor üyor er ar ir ır ur ür r ecek acak yecek yacak miş mış muş müş me ma mek mak'.split()


def commonness(path):
    """How usual a Turkish gloss is, 0.25 .. 1, from counts in film subtitles; verbs are counted over their tenses."""
    count = {}
    with open(path, encoding='utf-8') as fh:
        for line in fh:
            w, _, n = line.rstrip('\n').rpartition(' ')
            count[w] = count.get(w, 0) + int(n)
    seen = {}

    def one(w):
        if w not in seen:
            stem = w[:-3] if re.search(r'm[ae]k$', w) else ''
            n = count.get(w, 0)
            if stem:
                soft = stem[:-1] + 'd' if stem.endswith('t') else stem
                n = sum(count.get(x + t, 0) for x in {stem, soft} for t in TENSES)
            seen[w] = n
        return seen[w]

    def factor(m):
        words = [w for w in re.findall(r"[^\W\d_]+", tr_lower(re.sub(r'\([^)]*\)', '', m))) if w not in LIGHT]
        if not words:
            return 1
        n = min(one(w) for w in words)
        return 1 if n >= 300 else .8 if n >= 60 else .5 if n >= 10 else .25

    return factor


class Entry:
    __slots__ = ('w', 'p', 'g', 'pl', 'gen', 'pr3', 'pt', 'pp', 'aux', 'co', 'su', 'ipa', 'hy', 'senses', 'tr_de', 'tr_tr', 'tr_wd',
                 'tr_own', 'en', 'en_de', 'xp', 'forms', 'split', 'tags', 'pat', 'weight', 'rank', 'src', 'vb', 'note', 'own_ex', 'pv', 'closed', 'main')

    def __init__(self, w, p, g=''):
        self.w, self.p, self.g = w, p, g
        self.pl, self.senses, self.tr_de, self.tr_tr, self.tr_wd, self.tr_own = [], [], [], [], [], []
        self.en, self.en_de, self.xp, self.aux, self.pat, self.own_ex = [], [], [], [], [], []
        self.forms, self.split, self.tags = {}, {}, set()
        self.gen = self.pr3 = self.pt = self.pp = self.co = self.su = self.ipa = self.hy = self.vb = self.note = ''
        self.weight, self.rank, self.src = 0.0, 0, set()
        self.main = False
        self.pv, self.closed = {}, False

    @property
    def id(self):
        return self.w + '|' + self.p + (self.g if self.p == 'n' else '')


def rows(pattern):
    for name in sorted(glob.glob(pattern)):
        with open(name, encoding='utf-8') as fh:
            for line in fh:
                yield json.loads(line)


def main():
    src, freq_path, wikdict_path, out_dir = sys.argv[1:5]
    own_dir = sys.argv[5] if len(sys.argv) > 5 and sys.argv[5] != '-' else ''
    usual = commonness(sys.argv[6]) if len(sys.argv) > 6 else lambda m: 1

    entries, by_word = {}, collections.defaultdict(list)

    def get(w, p, g=''):
        key = (w, p, g if p == 'n' else '')
        e = entries.get(key)
        if not e:
            e = entries[key] = Entry(w, p, g)
            by_word[w].append(e)
        return e

    def find(w, p, g=''):
        """Existing entries this row should merge into (same word and class; gender only separates homographs)."""
        same = [e for e in by_word.get(w, []) if e.p == p]
        if p != 'n':
            return same
        if not g:
            return sorted(same, key=lambda e: -len(e.senses))[:1]
        exact = [e for e in same if e.g == g or not e.g]
        return exact or [e for e in same if set(e.g) & set(g)]

    form_of = collections.defaultdict(list)

    # --- German Wiktionary: grammar, definitions, translations by sense
    for r in rows(src + '/de.*.jsonl'):
        if 'of' in r:
            form_of[r['w']].append((r['p'], r['of']))
            continue
        e = get(r['w'], r['p'], r.get('g', ''))
        e.src.add('d')
        for k in ('gen', 'pr3', 'pt', 'pp', 'co', 'su', 'ipa', 'hy'):
            if r.get(k) and not getattr(e, k):
                setattr(e, k, r[k])
        for k in ('pl', 'aux'):
            for v in r.get(k, []):
                if v not in getattr(e, k):
                    getattr(e, k).append(v)
        for f, c in r.get('f', {}).items():
            e.forms.setdefault(f, c)
        for f, c in r.get('fs', {}).items():
            e.split.setdefault(f, c)
        for s in r.get('s', []):
            if not e.senses and 'reflexive' in s['t'] and 'transitive' not in s['t']:
                e.tags.add('R')                 # reflexive in its first meaning: learned as "sich …"
            e.senses.append(s)
            if s['tr']:
                e.tr_de.append(s['tr'])
            if s['en']:
                e.en_de.append(s['en'])
            if 'reflexive' in s['t']:
                e.tags.add('r')
        if r.get('tr0'):
            e.tr_de.append(r['tr0'])
        if r.get('en0'):
            e.en_de.append(r['en0'])
        for x in r.get('xp', []):
            e.xp.append(x)

    # --- English Wiktionary: glosses, plus words the German one lacks
    for r in rows(src + '/en.*.jsonl'):
        if 'of' in r:
            form_of[r['w']].append((r['p'], r['of']))
            continue
        g = r.get('g', '')
        targets = find(r['w'], r['p'], g)
        if not targets:
            if r['p'] in 'te':
                targets = [e for e in by_word.get(r['w'], []) if e.p in 'pt'] if r['p'] == 't' else []
        if not targets:
            targets = [get(r['w'], r['p'], g)]
        for e in targets[:2]:
            e.src.add('e')
            if not e.g and g:
                e.g = g if e.p != 'n' else e.g
            for x in r['en']:
                if x not in e.en:
                    e.en.append(x)
            for f, c in r.get('f', {}).items():
                e.forms.setdefault(f, c)
            for f, c in r.get('fs', {}).items():
                e.split.setdefault(f, c)
            for k in ('gen', 'pr3', 'pt', 'pp', 'co', 'su', 'ipa'):
                if r.get(k) and not getattr(e, k):
                    setattr(e, k, r[k])
            if not e.pl and r.get('pl'):
                e.pl = r['pl'][:3]
            if not e.aux and r.get('aux'):
                e.aux = r['aux']

    # --- Turkish Wiktionary
    for r in rows(src + '/tr.*.jsonl'):
        if r['w'].startswith('sich ') and r['w'].count(' ') == 1:
            r['w'], r['p'] = r['w'][5:], 'v'
        targets = find(r['w'], r['p'], r.get('g', ''))
        if not targets and r['p'] in 'ptcdqar':
            targets = [e for e in by_word.get(r['w'], []) if e.p in 'ptcdqaru']
        if not targets:
            targets = [get(r['w'], r['p'], r.get('g', ''))]
        for e in targets[:2]:
            e.src.add('t')
            e.tr_tr.extend(r['tr'])
            # a plural only the Turkish edition knows is mostly a declension table filled by habit ("die Glücken")
            if not e.pl and r.get('pl') and not e.src & {'d', 'e'}:
                e.pl = r['pl'][:2]

    # --- WikDict (only where the others are silent, it is derived from the same tables)
    wd = json.load(open(wikdict_path, encoding='utf-8'))
    for w, (meanings, gender) in wd['words'].items():
        cands = by_word.get(w) or by_word.get(w[:1].upper() + w[1:]) or []
        cands = [e for e in cands if not (e.tr_de or e.tr_tr)]
        if gender:
            cands = [e for e in cands if e.p in 'ne'] or cands
        for e in cands[:1]:
            e.tr_wd = [m for m in meanings if m]
            e.src.add('w')

    # --- the learner's own checked lists (optional, private build only)
    own_words = 0
    if own_dir and os.path.isdir(own_dir):
        posmap = {'noun': 'n', 'verb': 'v', 'adjective': 'a', 'adverb': 'd'}
        art = {'der': 'm', 'die': 'f', 'das': 'n'}
        def own(word, meaning, pos='', article='', ex=None):
            nonlocal own_words
            cands = by_word.get(word, [])
            if article in art:
                cands = [e for e in cands if e.p == 'n' and art[article] in (e.g or art[article])] or cands
            if pos in posmap:
                cands = [e for e in cands if e.p == posmap[pos]] or cands
            elif word[:1].isupper():
                cands = [e for e in cands if e.p == 'n'] or cands
            cands = sorted(cands, key=lambda e: (e.p in 'eb', -len(e.senses)))
            if not cands or not meaning:
                return
            e = cands[0]
            e.src.add('o')
            for m in split_top(meaning, ';,'):
                m = re.sub(r'^[A-ZÄÖÜ][^:]{0,40}:\s*', '', m)
                if m and m not in e.tr_own and len(m) <= 48:
                    e.tr_own.append(m)
            if ex and ex[0] and ex[1]:
                e.own_ex.append(list(ex))
            own_words += 1
        fix = json.load(open(own_dir + '/data/frequency-meaning-corrections.json', encoding='utf-8'))
        for name in ('lib/b1-words.json', 'lib/frequency-words.json'):
            for c in json.load(open(own_dir + '/' + name, encoding='utf-8'))['words']:
                own(c['word'], fix.get(c['word'], c['meaning']), c.get('partOfSpeech', ''), c.get('article', ''), (c.get('example'), c.get('translation')))
        for name in ('compact-verb-patterns', 'compact-adjective-patterns', 'compact-more-patterns', 'compact-nouns'):
            for line in open(own_dir + '/data/' + name + '.tsv', encoding='utf-8'):
                word, *pats = line.rstrip('\n').split('\t')
                cands = sorted((e for e in by_word.get(word, []) if e.p in 'nvad'), key=lambda e: -len(e.senses))
                seen = {}
                for pat in pats:
                    if ' = ' not in pat:
                        continue
                    left, right = pat.split(' = ', 1)
                    better = ' · ' in left
                    k = norm_tr(right)
                    if k not in seen or (better and ' · ' not in seen[k][0]):
                        seen[k] = [left.strip(), right.strip()]
                if cands and seen:
                    cands[0].pat = list(seen.values())[:4]
                    cands[0].src.add('o')

    # --- function words: one hand-checked entry per spelling replaces the scattered ones
    closed_index = collections.defaultdict(dict)
    FUNC = 'ptcqrdki'
    endings = {'e': 'De', 'en': 'Den', 'em': 'Dem', 'er': 'Der', 'es': 'Des'}
    here = os.path.dirname(os.path.abspath(__file__))
    rows_closed = [l.rstrip('\n').split('\t') for l in open(here + '/closed.tsv', encoding='utf-8') if l.strip() and l[0] != '#']
    done = collections.defaultdict(set)
    for w, p, tr, note, forms in rows_closed:
        e = get(w, p)
        e.closed = True
        e.src.add('z')
        e.tr_own = [x.strip() for x in tr.split(';')]
        e.note = note
        if p != 'v':
            e.forms, e.split, e.co, e.su, e.g, e.pl = {}, {}, '', '', '', []
        for f in forms.split():
            if f[0] == '@':
                e.forms.update({f[1:] + end: c for end, c in endings.items()})
            else:
                f, c = f.split(':')
                e.forms[f] = c
        for o in by_word.get(w, []):
            if o is not e and o.p in FUNC and p in FUNC and not o.closed:
                e.senses += [x for x in o.senses if x['g'] not in [y['g'] for y in e.senses]]
                e.en += [x for x in o.en if x not in e.en]
                e.src |= o.src
        done[w].add(p)
        if p != 'v':
            closed_index[w.lower()][e] = 'x'
            for f, c in e.forms.items():
                closed_index[f.lower()].setdefault(e, c)

    for l in open(here + '/prefer.tsv', encoding='utf-8'):
        if l.strip() and l[0] != '#':
            w, p, tr, note = (l.rstrip('\n').split('\t') + ['', ''])[:4]

            cands = sorted((e for e in by_word.get(w, []) if e.p == p[0] and (len(p) == 1 or set(p[1:]) & set(e.g))), key=lambda e: (set(p[1:]) != set(e.g), -len(e.senses)))
            if not cands:
                print('prefer.tsv: no entry for', w, p)
                continue
            cands[0].tr_own = [x.strip() for x in tr.split(';')] + cands[0].tr_own
            cands[0].src.add('z')
            cands[0].note = note
            cands[0].main = len(p) > 1          # row names a gender: the everyday one of two nouns that look the same
    for l in open(here + '/sich.tsv', encoding='utf-8'):
        if l[0] in '+-':
            for w in l[1:].split():
                verbs = [e for e in by_word.get(w, []) if e.p == 'v']
                if not verbs:
                    print('sich.tsv: no entry for', w)
                for e in verbs:
                    e.tags = e.tags | {'r', 'R'} if l[0] == '+' else e.tags - {'R'}
    veto = collections.defaultdict(set)
    for l in open(here + '/veto.tsv', encoding='utf-8'):
        if l.strip() and l[0] != '#':
            w, tr = l.rstrip('\n').split('\t')
            veto[w] |= {norm_tr(x) for x in tr.split(';')}
    slips = dict(l.rstrip('\n').split('\t') for l in open(here + '/spelling.tsv', encoding='utf-8') if l[0] != '#' and '\t' in l)
    slip_words = re.compile(r'(?<![^\W\d_])(?:' + '|'.join(sorted(map(re.escape, slips), key=len, reverse=True)) + r')(?![^\W\d_])')
    def spell(m):
        return slip_words.sub(lambda x: slips[x[0]], m)
    dull = {x.strip() for x in ';'.join(l.split('\t')[1] for l in open(here + '/veto.tsv', encoding='utf-8') if l[0] == '~').split(';')}

    # --- translation tables: German and Turkish under one sense (English Wiktionary), German under a Turkish headword
    compat = {'d': 'daqpt', 'a': 'adpt', 'p': 'ptd', 't': 'tpa', 'q': 'qdc', 'c': 'cdq', 'r': 'rd', 'i': 'iqdh', 'n': 'n', 'v': 'v', 'e': 'en', 'u': 'uapt', 'h': 'hi', 'k': 'k'}
    loose = []
    for pattern, direct in ((src + '/pt.*.jsonl', True), (src + '/pe.*.jsonl', False)):
        for g, q, m, w, eng, gender in rows(pattern):
            reflexive = g.startswith('sich ') and g.count(' ') == 1
            if reflexive:
                g, q = g[5:], 'v'
            cands = by_word.get(g, [])
            hit = []
            for c in compat.get(q, q):
                hit = [e for e in cands if e.p == c]
                if hit:
                    break
            if not hit:
                if ' ' in g:
                    loose.append((g, m, w * (2 if direct else 1)))
                continue
            if hit[0].p == 'n' and len(hit) > 1:
                hit = [e for e in hit if gender and set(gender) & set(e.g)] or hit
                hit = sorted(hit, key=lambda e: -len(e.senses))[:1]
            for e in hit[:2]:
                if direct:
                    f = 2.2
                else:
                    f = .55
                    for i, x in enumerate(e.en[:5]):
                        if re.search(r'\b' + re.escape(eng.lower()) + r'\b', x.lower()):
                            f = 1.9 / (1 + .35 * i)
                            break
                e.pv[m] = e.pv.get(m, 0) + w * f
                if reflexive:
                    e.tags.add('r')

    # --- inflected forms listed on their own pages
    for w, items in form_of.items():
        for p, targets in items:
            for lemma, code in targets:
                for e in by_word.get(lemma, []):
                    if e.closed and e.p != 'v':
                        continue
                    if e.p == p or (p == 'a' and e.p in 'aupt') or (p == 'v' and e.p == 'v') or (p == 'n' and e.p in 'ne') or (p in 'pt' and e.p in 'pt'):
                        e.forms.setdefault(w, code)

    # --- frequency: spread the surface counts over candidate lemmas (EM)
    counts = {}
    for line in open(freq_path, encoding='utf-8'):
        w, _, c = line.strip().rpartition(' ')
        if w and c.isdigit():
            counts[w.lower()] = counts.get(w.lower(), 0) + int(c)

    def old(e):
        s = e.senses
        return bool(s) and all(set(x['t']) & {'obsolete', 'archaic', 'outdated'} for x in s)

    def useful(e):
        return bool(e.tr_de or e.tr_tr or e.tr_wd or e.tr_own or e.pv or e.en or e.en_de)

    for e in entries.values():
        if e.p == 'e':
            e.tr_tr = [x for x in e.tr_tr if not NAME_NOTE.search(x)]
        elif not e.closed:
            e.tr_tr = [x for x in e.tr_tr if not NAME_NOTE.search(x)] if len(e.tr_tr) > 1 or e.pv else e.tr_tr

    prior_code = {'k0': .01, 'x': 1, 'pl': 1, 'pr': .8, 'pt': .8, 'pp': .8, 'ac': .9, 'da': .9, 'ge': .7, 'co': .8, 'su': .8, 'zu': .8, 'k2': .5, 'k1': .15, 'im': .25, 'di': .3, 'pa': .7}
    index = collections.defaultdict(dict)
    all_entries = list(entries.values())
    adjectives = {e.w.lower() for e in all_entries if e.p in 'aq' and e.senses}
    def nominal(e):
        """The stem of a noun that is declined like an adjective ("Beamter", "Neues", "Angestellte"), else ''."""
        if e.p == 'n' and e.g == 'n' and e.w.endswith('e') and e.gen == e.w + 'n':       # listed as "das Junge" already
            return e.w[:-1]
        end = {'m': 'er', 'n': 'es', 'f': 'e'}.get(e.g) if e.p == 'n' and e.w not in ('Alternative', 'Randale') else None
        if not end or not e.w.endswith(end) or len(e.w) < len(end) + 2:
            return ''
        x = e.w[:-len(end)]
        if e.g == 'f':
            return x if x + 'e' in e.pl and x + 'en' in e.pl else ''
        if e.gen:
            return x if e.gen == x + 'en' else ''
        return x if (e.pl[:1] == [x + 'e'] if e.g == 'm' else x.lower() in adjectives) else ''

    def leans(e):
        x = nominal(e).lower()
        return x if x in adjectives or x and x + 'e' in adjectives else ''

    spelled = {e.w.lower() for e in all_entries if (e.closed or e.senses) and e.p != 'e' and not nominal(e)}
    for e in all_entries:
        if e.p == 'h':
            continue
        e.forms[e.w] = 'x'
        for f, c in e.forms.items():
            if e.closed or near(f, e.w, e.p == 'n'):
                # an old spelling variant that is a word of its own ("wieder" for Widder) must not outrank that word
                if c == 'x' and e.p == 'v' and f != e.w and re.fullmatch(r'(?:[a-zäöüß]{2,7})?ge\w+(?:t|en)', f):
                    c = 'pp'
                index[f.lower()].setdefault(e, 'x' if f.lower() == e.w.lower() else 'k0' if c == 'x' and f.lower() in spelled else c)
    for f, cand in closed_index.items():
        rest = {e: c for e, c in index.get(f, {}).items() if e.p not in FUNC and e not in cand}
        index[f] = {**cand, **rest}

    # "Eltern", "Leute" are words of their own; the rare singulars must not claim them
    plural_only = {e.w for e in all_entries if e.p == 'n' and not e.g and e.senses}

    def prior(e, c):
        v = prior_code.get(c, .6)
        if e.p == 'n' and c == 'pl' and e.g and any(f in plural_only for f, k in e.forms.items() if k == 'pl'):
            v *= .02
        if e.closed:
            return v * 8
        if not (e.tr_de or e.tr_tr or e.tr_wd or e.tr_own or e.pv):
            v *= .3
        if e.p == 'n':
            v *= .4 + min(len(e.senses), 6) / 10
        if e.main:
            v *= 8
        if len(e.w) == 1:
            v *= .001
        if e.p == 'n' and any(o.p in 'dapcqirtu' for o in by_word.get(e.w[:1].lower() + e.w[1:], [])):
            v *= .6 if len(e.senses) >= 3 else .05
        if e.p == 'n' and leans(e):                                               # they get their share below
            v *= .001
        if e.p == 'e' and any(o.p != 'e' for o in by_word.get(e.w, [])):
            v *= .1
        if e.p in 'ra' and any(o.p == 'n' for o in by_word.get(e.w[:1].upper() + e.w[1:], [])) and not e.tr_de:
            v *= .2
        if e.p in 'eb':
            v *= .12
        if old(e):
            v *= .05
        if not useful(e):
            v *= .2
        if not e.senses and e.p not in 'tprcq':
            v *= .5
        return v

    for e in all_entries:
        e.weight = 1.0
    surf = [(w, c, [(e, prior(e, k)) for e, k in index[w].items()]) for w, c in counts.items() if w in index]
    for _ in range(12):
        new = collections.defaultdict(float)
        for w, c, cand in surf:
            total = sum(p * (e.weight + .5) for e, p in cand)
            for e, p in cand:
                new[e] += c * p * (e.weight + .5) / total
        for e in all_entries:
            e.weight = new.get(e, 0.0)
    # "kleine" is hardly ever "die Kleine", "erwachsene" mostly "der Erwachsene": such a noun gets a part of its forms
    mostly_noun = set('abgeordnet angehörig angeklagt angestellt arbeitslos auszubildend bekannt beschäftigt betroffen deutsch erwachsen freiwillig '
                      'gefangen heilig jugendlich krank kriminell obdachlos reisend schwanger tot überlebend verdächtig verletzt verlobt verwandt vorgesetzt vorsitzend'.split())
    for e in all_entries:
        x = leans(e)
        if x:
            e.weight = (.4 if x in mostly_noun else .05) * sum(counts.get(x + end, 0) for end in ('e', 'en', 'er'))
    ranked = sorted((e for e in all_entries if e.weight > 1 and e.p != 'h'), key=lambda e: -e.weight)
    for i, e in enumerate(ranked, 1):
        e.rank = i
    # Function words that look the same share their frequency ("ihr" as "siz" and as "onun"), otherwise
    # one of them ends up with a rare rank and is offered as a new word to somebody who has known it for years.
    shared = {}
    def family(e):
        w = e.w.lower()
        return w[:-1] if e.p == 'p' and w.endswith('s') and any(o.p in 'pt' for o in by_word.get(w[:-1], [])) else w
    for e in ranked:
        if e.p in 'ptrcq':
            shared.setdefault(family(e), e.rank)
    for e in ranked:
        if e.p in 'ptrcq':
            e.rank = shared[family(e)]

    # --- choose what ships
    def keep(e):
        if e.p == 'h':
            return False
        if e.p == 'e':
            return bool(e.tr_de or e.tr_tr or e.tr_wd or e.pv or e.rank)
        if useful(e):
            return True
        return bool(e.senses) and (e.rank > 0)
    kept = [e for e in all_entries if keep(e)]

    # --- fixed phrases and idioms
    place = {'jemanden', 'jemandem', 'jemand', 'jemandes', 'etwas', 'sich', 'einer', 'einem', 'jmdn.', 'jmdm.', 'etw.', 'eine', 'einen', 'sache'}
    phrase_keys = collections.defaultdict(list)
    phrases = {}
    def phrase(text, note='', tr=None, en=None):
        if text.lower() in dull or re.search(r'\w\s*(?:\.\.\.|…)\s*\w', text):
            return
        words = re.findall(r"[^\s,;.!?…()\[\]/]+", text)
        if not 2 <= len(words) <= 7 or len(text) > 56 or '/' in text or '(' in text:
            return
        low = [w.lower() for w in words]
        verb = ''
        if words[-1] == words[-1].lower() and any(e.p == 'v' for e in by_word.get(words[-1], [])) and len(words) > 2:
            verb = words[-1]
            low = low[:-1]
            while low and low[0] in place:
                low = low[1:]
            if len(low) < 2 or any(w in place for w in low):
                return
        elif any(w in ('jemand', 'jemandem', 'jemanden', 'etwas') for w in low):
            return
        key = ' '.join(low)
        full = (text, verb)
        e = phrases.get(full)
        if not e:
            e = phrases[full] = Entry(text, 'h')
            e.vb = verb
            phrase_keys[key].append(e)
        if note and not e.note:
            e.note = note[:140]
        if tr:
            e.tr_tr.extend(tr)
        if en:
            e.en.extend(x for x in en if x not in e.en)
    for e in all_entries:
        if e.p == 'h':
            note = e.senses[0]['g'] if e.senses else ''
            phrase(e.w, note, e.tr_tr + [w for t in e.tr_de for w in t], e.en or [w for t in e.en_de for w in t])
    for e in all_entries:
        if e.p != 'h' and e.rank and e.rank < 12000:
            for text, note in e.xp:
                if not note.startswith('['):
                    phrase(text, note)
    for g, m, w in loose:
        if w >= .4:
            phrase(g, '', [m])
    kept_phrases = [e for v in phrase_keys.values() for e in v if e.note or e.en or e.tr_tr]

    order = sorted(kept, key=lambda e: (e.rank or 10**9, e.w.lower(), e.p, e.g)) + sorted(kept_phrases, key=lambda e: e.w.lower())
    number = {e: i for i, e in enumerate(order)}

    # --- "Tuhaf", "Aslan": some sources write every gloss with a capital; what most rows do decides
    cased = {}
    def vote(m, n=1):
        m = re.sub(r'^\([^)]*\)\s*', '', m)
        if len(m) > 1 and m[0].isalpha() and not m[1].isupper():
            cased.setdefault(norm_tr(m), [0, 0])[m[0].isupper()] += n
    for e in all_entries:
        if e.p != 'e':
            for g in e.tr_tr:
                for m in atomic(g)[0]:
                    vote(m)
            for m in {x for group in e.tr_de for x in group} | set(e.tr_wd) | set(e.pv):
                vote(m)

    proper = {norm_tr(x) for x in ('tanrı', 'kazak', 'polonez', 'aborjin', 'ağu', 'ara', 'yay', 'oğlak', 'majesteleri', 'grönland balinası', 'führer')}
    def small(m, k, e):
        low, up = (0, 0) if k in proper else cased.get(k, (0, 0))
        first, *rest = m.split()
        a, b = cased.get(norm_tr(first), (0, 0))
        if not m[0].isupper() or m[1:2].isupper() or low < max(up, 1) or (rest and b > a) or any(w[0].isupper() for w in rest):
            return m
        en = re.sub(r'^\([^)]*\)\s*', '', next(iter(e.en), '') or next((x for group in e.en_de for x in group), ''))
        if en[:1].isupper() or (not en and (low < 3 or low < 2 * up or e.p not in 'vad')):
            return m                            # English writes the names of peoples, places and languages with a capital too
        return tr_lower(m[0]) + m[1:]

    # --- Turkish meanings: agreement between sources and brevity decide the order
    def meanings(e):
        score, text, lead = {}, {}, {}
        definitions = []
        named = e.p == 'e'
        def add(m, value, keep_long=False):
            plain = re.sub(r'\s*\((?:[^()]|\([^()]*\))*\)\s*', ' ', m).strip(' /,')
            m = spell(plain if len(plain) > 1 and value < 6 else m.strip())
            k = norm_tr(m)
            if not k or (len(m) > 48 and not keep_long) or k in veto['*'] or k in veto[e.w] or k in veto[f'{e.w}.{e.g}']:
                return
            value *= {0: 1, 1: .9, 2: .7}.get(m.count(' '), .5) * usual(m) if value < 6 else 1
            score[k] = score.get(k, 0) + value
            if value > lead.get(k, 0):
                text[k], lead[k] = m, value
        for i, m in enumerate(e.tr_own):
            add(m, 12 / (i + 1))
        if e.closed:
            return [m for m in e.tr_own]
        gi = 0
        for g in e.tr_tr:
            parts, long = atomic(g)
            if long:
                definitions.append(parts[0])
                continue
            for k, m in enumerate(parts):
                add(m, 4 / (1 + .6 * gi) / (1 + .5 * k))
            gi += 1
        for si, group in enumerate(e.tr_de):
            for k, m in enumerate(group):
                add(m, 3.4 / (1 + .5 * si) / (1 + .5 * k))
        for i, m in enumerate(e.tr_wd):
            add(m, 2 / (i + 1))
        if not e.closed:
            for m, v in e.pv.items():
                add(m, min(v, 6))
        if e.p == 'v' and any(re.search(r'm[ae]k$', k) for k in score):
            verbs = sum(1 for k in score if re.search(r'm[ae]k$', k))
            for k in score:
                if not re.search(r'm[ae]k$', k) and text[k] not in e.tr_own:
                    score[k] *= .3 if verbs == 1 else 0
        best = sorted(score, key=lambda k: -score[k])
        if best:
            best = [k for k in best if score[k] >= .06 * score[best[0]] and score[k] > 0]
            short = [k for k in best if len(text[k]) <= 26]
            if len(short) >= 2:
                best = short
        first = {}                              # "büyükanne" and "büyük anne" are one meaning: the first spelling stays
        for k in best:
            first.setdefault(re.sub(r'(.)\1', r'\1', k.replace(' ', '')) if len(k) > 3 else k, k)
        best = [k for k in best if k in first.values()]
        out = [text[k] if named or text[k] in e.tr_own else small(text[k], k, e) for k in best[:7]]
        if not out:
            out = [d for d in definitions[:2] if len(d) <= 110]
        return out

    def full(e):
        d = {'w': e.w, 'p': e.p}
        if e.p in 'ne' and e.g:
            d['g'] = e.g
        if e.p in 'ne':
            if e.pl:
                d['pl'] = e.pl[:2]
            if e.gen and e.p == 'n':
                d['gen'] = e.gen
            x = nominal(e)
            if x:                               # "der Beamte", "das Neue": the form that goes with the article; st = "ein Beamter"
                d['w'], d['st'] = x + 'e', e.w
                if e.pl:
                    d['pl'] = [x + 'en']
                if e.g != 'f':
                    d['gen'] = x + 'en'
        if e.p == 'v':
            parts = [e.pr3, e.pt, e.pp]
            if any(parts):
                d['v'] = parts
            if e.aux:
                d['aux'] = e.aux[:2]
            sep = separable(e)
            if sep:
                d['sep'] = sep
            if 'r' in e.tags:
                d['rx'] = 2 if 'R' in e.tags else 1
        if e.p in 'ad' and (e.co or e.su):
            d['c'] = [e.co, e.su]
        if e.ipa:
            d['ipa'] = e.ipa
        if e.hy and (e.rank or e.p == 'n'):
            d['hy'] = e.hy
        tr = meanings(e)
        if tr:
            d['tr'] = tr
        en = [x for x in (e.en[:4] or [w for g in e.en_de for w in g][:4])]
        if en:
            d['en'] = [x[:90] for x in en]
        senses = []
        for s in e.senses[:5 if e.rank else 2]:
            if not s['g']:
                continue
            item = {'d': s['g'] if len(s['g']) <= 150 else s['g'][:147].rsplit(' ', 1)[0] + ' …'}
            words = [spell(m) for m in s['tr'] if norm_tr(m) not in veto['*'] | veto[e.w] | veto[f'{e.w}.{e.g}']][:3]
            if words:
                item['t'] = words
            if s['ex']:
                item['x'] = s['ex'][:1]
            if s['t']:
                item['k'] = s['t'][:2]
            senses.append(item)
        if senses:
            d['s'] = senses
        if e.own_ex:
            d['ox'] = e.own_ex[:1]
        if e.pat:
            d['pat'] = e.pat
        if e.xp and e.rank and e.rank < 12000:
            d['xp'] = [x for x in e.xp if not x[1].startswith('[')][:3]
            if not d['xp']:
                del d['xp']
        if e.vb:
            d['vb'] = e.vb
        if e.note:
            d['note'] = e.note
        if e.rank:
            d['r'] = e.rank
        d['q'] = ''.join(sorted(e.src))
        return d

    def separable(e):
        if e.split:
            tail = collections.Counter(f.split()[1] for f in e.split)
            return tail.most_common(1)[0][0]
        return ''

    os.makedirs(out_dir + '/e', exist_ok=True)
    for name in glob.glob(out_dir + '/e/*.bin'):
        os.remove(name)

    fulls = [full(e) for e in order]
    # full entries
    size_e = 0
    for i in range(0, len(fulls), SHARD):
        raw = json.dumps(fulls[i:i + SHARD], ensure_ascii=False, separators=(',', ':')).encode()
        comp = zlib.compressobj(9, zlib.DEFLATED, -15)
        data = comp.compress(raw) + comp.flush()
        size_e += len(data)
        with open(out_dir + '/e/%03d.bin' % (i // SHARD), 'wb') as fh:
            fh.write(data)

    # heads
    lines = []
    for e, d in zip(order, fulls):
        short = '; '.join(d.get('tr', [])[:3])
        lang = 't'
        if not short and d.get('en'):
            short, lang = '; '.join(d['en'][:2]), 'e'
        if not short and d.get('note'):
            short, lang = d['note'], 'd'
        if not short and d.get('s'):
            short, lang = d['s'][0]['d'], 'd'
        lines.append('\t'.join([d['w'], e.p + (e.g if e.p in 'ne' else ''), str(e.rank or ''), lang, short.replace('\t', ' ')[:110], e.vb or ('+' if 'st' in d else '')]))
    blocks = ['\n'.join(lines[i:i + HEAD_BLOCK]).encode() for i in range(0, len(lines), HEAD_BLOCK)]
    write_pack(out_dir + '/heads.bin', blocks)

    # forms
    buckets = [[] for _ in range(BUCKETS)]
    n_forms = 0
    def b36(n):
        s = ''
        while True:
            n, r = divmod(n, 36)
            s = '0123456789abcdefghijklmnopqrstuvwxyz'[r] + s
            if n == 0:
                return s
    def put(key, cands):
        nonlocal n_forms
        n_forms += 1
        buckets[fnv(key) % BUCKETS].append(key + '|' + ','.join(b36(number[e]) + ('' if c in ('x', 'k0') else ':' + c) for e, c in cands))
    for f, cand in index.items():
        if len(f) > 44:
            continue
        ok = [(e, c) for e, c in cand.items() if e in number]
        if not ok:
            continue
        ok.sort(key=lambda t: (-(t[0].weight + .01) * prior(t[0], t[1]), t[0].rank or 10**9, len(t[0].w)))
        put(f, ok[:7])
    splits = collections.defaultdict(dict)
    for e in kept:
        for f, c in e.split.items():
            splits[f.lower()].setdefault(e, c)
    for f, cand in splits.items():
        ok = sorted(cand.items(), key=lambda t: -t[0].weight)
        put(f, ok[:3])
    for key, es in phrase_keys.items():
        ok = [(e, 'x') for e in es if e in number]
        if ok and key not in splits:
            put(key, ok[:4])
    write_pack(out_dir + '/forms.bin', [('\n' + '\n'.join(sorted(b)) + '\n').encode() for b in buckets])

    tops = [e for e in order if e.rank and e.rank <= 5000 and e.p != 'e']
    meta = {
        'version': 1, 'entries': len(order), 'phrases': len(kept_phrases), 'forms': n_forms, 'shard': SHARD, 'headBlock': HEAD_BLOCK, 'buckets': BUCKETS,
        'turkish': sum(1 for d in fulls if d.get('tr')), 'own': own_words,
        'sources': [
            {'k': 'd', 'name': 'Deutsches Wiktionary', 'url': 'https://de.wiktionary.org', 'licence': 'CC BY-SA 4.0', 'via': 'https://kaikki.org/dewiktionary/'},
            {'k': 't', 'name': 'Vikisözlük (Türkçe)', 'url': 'https://tr.wiktionary.org', 'licence': 'CC BY-SA 4.0', 'via': 'https://kaikki.org/trwiktionary/'},
            {'k': 'e', 'name': 'English Wiktionary', 'url': 'https://en.wiktionary.org', 'licence': 'CC BY-SA 4.0', 'via': 'https://kaikki.org/dictionary/German/'},
            {'k': 'w', 'name': 'WikDict de-tr ' + str(wd.get('edition', '')), 'url': 'https://www.wikdict.com', 'licence': 'CC BY-SA 3.0'},
            {'k': 'f', 'name': 'FrequencyWords (OpenSubtitles 2018)', 'url': 'https://github.com/hermitdave/FrequencyWords', 'licence': 'CC BY-SA 4.0'},
            {'k': 'z', 'name': 'Replik: işlev kelimeleri ve sık kelimelerin ilk anlamı (tools/dict/closed.tsv, prefer.tsv)', 'url': '', 'licence': 'elle yazıldı'},
        ] + ([{'k': 'o', 'name': 'Wortgarten listelerin', 'url': '', 'licence': 'kişisel'}] if own_words else []),
    }
    json.dump(meta, open(out_dir + '/meta.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

    print('entries', len(order), 'phrases', len(kept_phrases), 'forms', n_forms, 'own', own_words)
    print('Turkish: all', meta['turkish'], '| top 1000/2000/5000:', *[f"{sum(1 for e in tops if e.rank <= n and fulls[number[e]].get('tr'))}/{sum(1 for e in tops if e.rank <= n)}" for n in (1000, 2000, 5000)])
    if os.environ.get('GAPS'):
        print('no Turkish:', ' | '.join(f"{e.w}.{e.p}={(fulls[number[e]].get('en') or ['?'])[0][:30]}" for e in tops if not fulls[number[e]].get('tr') and e.p != 'b'))
    hit = sum(c for w, c in counts.items() if w in index)
    print('surface coverage of the 50k list: %.2f%%' % (100 * hit / sum(counts.values())))
    print('sizes MB: entries %.1f heads %.1f forms %.1f' % (size_e / 1e6, os.path.getsize(out_dir + '/heads.bin') / 1e6, os.path.getsize(out_dir + '/forms.bin') / 1e6))


def fnv(s):
    h = 2166136261
    for b in s.encode():
        h = ((h ^ b) * 16777619) & 0xffffffff
    return h


def write_pack(path, blocks):
    """uint32 count, count+1 uint32 offsets (from the end of the table), then the blocks."""
    offs, pos = [], 0
    for b in blocks:
        offs.append(pos)
        pos += len(b)
    offs.append(pos)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<I', len(blocks)))
        fh.write(struct.pack('<%dI' % len(offs), *offs))
        for b in blocks:
            fh.write(b)


if __name__ == '__main__':
    main()
