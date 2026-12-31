#!/usr/bin/env python3
"""German -> Turkish pairs from translation tables.

    python3 -I pivot.py en <English entries .jsonl.gz> <out.jsonl> [worker] [workers]   German and Turkish listed under the same English sense
    python3 -I pivot.py tr <Turkish entries .jsonl.gz> <out.jsonl>                      German listed under a Turkish headword
Rows: [german, class, turkish, weight, english headword or "", gender or ""]
"""
import gzip
import json
import re
import sys

POS = {'noun': 'n', 'verb': 'v', 'adj': 'a', 'adv': 'd', 'pron': 'p', 'det': 't', 'article': 't', 'prep': 'r', 'conj': 'c', 'particle': 'q', 'num': 'u',
       'intj': 'i', 'name': 'e', 'phrase': 'h', 'prep_phrase': 'h', 'proverb': 'h', 'contraction': 'k', 'postp': 'r'}
BAD = {'obsolete', 'archaic', 'dialectal', 'historical', 'rare', 'dated', 'Ottoman', 'Swiss', 'Austrian', 'regional', 'Alemannic-German', 'alternative', 'misspelling'}


def clean(w):
    w = re.sub(r'\s*\([^)]*\)', '', w or '').strip(' ,;.')
    return w if w and len(w) <= 48 and not re.search(r'[\[\]{}|<>=:]', w) else ''


def code(t):
    return t.get('lang_code') or t.get('code') or ''


def main():
    kind, src, out = sys.argv[1:4]
    worker, workers = (int(sys.argv[4]), int(sys.argv[5])) if len(sys.argv) > 5 else (0, 1)
    n = 0
    with gzip.open(src, 'rb') as fh, open(out, 'w', encoding='utf-8') as dst:
        for i, raw in enumerate(fh):
            if i % workers != worker or b'"de"' not in raw or (kind == 'en' and b'"tr"' not in raw):
                continue
            d = json.loads(raw)
            p = POS.get(d.get('pos', ''))
            if not p:
                continue
            groups = {}
            for t in d.get('translations', []):
                if code(t) in ('de', 'tr'):
                    groups.setdefault(t.get('sense', ''), []).append(t)
            for s in d.get('senses', []):
                for t in s.get('translations', []):
                    if code(t) in ('de', 'tr'):
                        groups.setdefault((s.get('glosses') or [''])[0], []).append(t)
            for si, ts in enumerate(groups.values()):
                pick = lambda c: [w for w in dict.fromkeys(clean(t.get('word')) for t in ts if code(t) == c and not set(t.get('tags', [])) & BAD) if w]
                de = pick('de')
                gen = {clean(t.get('word')): ''.join(x for y, x in (('masculine', 'm'), ('feminine', 'f'), ('neuter', 'n'), ('neutral', 'n')) if y in t.get('tags', [])) for t in ts if code(t) == 'de'}
                tr = pick('tr') if kind == 'en' else [d['word']]
                if kind == 'tr' and (len(d['word']) > 40):
                    continue
                for a, g in enumerate(de[:8]):
                    for b, m in enumerate(tr[:4]):
                        q = 'n' if g[:1].isupper() and p not in 'eh' else p
                        w = 1 / (1 + .35 * a) / (1 + .45 * b) / (1 + .08 * si)
                        dst.write(json.dumps([g, q, m, round(w, 3), d['word'] if kind == 'en' else '', gen.get(g, '')], ensure_ascii=False) + '\n')
                        n += 1
    print(kind, worker, n)


if __name__ == '__main__':
    main()
