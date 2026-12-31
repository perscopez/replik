#!/usr/bin/env python3
"""Step 1 of the dictionary build: reduce the big Wiktionary extracts to the fields we need.

    python3 -I extract.py <de|en|tr> <input.jsonl.gz> <output.jsonl> [worker] [workers]

Inputs are the public wiktextract dumps from kaikki.org (see README, "Dictionary").
Run several workers side by side; each one keeps every n-th line.
"""
import json
import re
import subprocess
import sys

WORD = re.compile(r"^[A-Za-zÄÖÜäöüßéèêàâçñôûîáóíúëï][A-Za-zÄÖÜäöüßéèêàâçñôûîáóíúëï’'\-]*$")

POS = {
    'noun': 'n', 'verb': 'v', 'adj': 'a', 'adv': 'd', 'name': 'e', 'pron': 'p', 'det': 't', 'article': 't',
    'prep': 'r', 'conj': 'c', 'particle': 'q', 'num': 'u', 'intj': 'i', 'phrase': 'h', 'abbrev': 'b',
    'contraction': 'k', 'prep_phrase': 'd', 'proverb': 'h', 'postp': 'r', 'circumpos': 'r', 'adv_phrase': 'd',
}
GENDER = {'masculine': 'm', 'feminine': 'f', 'neuter': 'n', 'neutral': 'n'}
MOOD = {'present', 'past', 'subjunctive-i', 'subjunctive-ii', 'imperative', 'subjunctive', 'preterite', 'indicative'}


def clean(text):
    return re.sub(r'\s+', ' ', text or '').strip()


def add_form(out, form, code):
    form = clean(form).rstrip('!').strip()
    if form.startswith('am '):
        form = form[3:]
    if not form or len(form) > 48:
        return
    out.setdefault(form, code)


def form_code(tags):
    """Two-letter hint shown to the learner ("çoğul", "geçmiş zaman" …)."""
    if 'participle-2' in tags or ('participle' in tags and 'past' in tags) or 'participle-ii' in tags:
        return 'pp'
    if 'participle-1' in tags or ('participle' in tags and 'present' in tags) or 'participle-i' in tags:
        return 'pa'
    if 'extended' in tags and 'infinitive' in tags:
        return 'zu'
    if 'imperative' in tags:
        return 'im'
    if 'subjunctive-ii' in tags:
        return 'k2'
    if 'subjunctive-i' in tags:
        return 'k1'
    if 'past' in tags or 'preterite' in tags or 'imperfect' in tags:
        return 'pt'
    if 'present' in tags:
        return 'pr'
    if 'comparative' in tags:
        return 'co'
    if 'superlative' in tags:
        return 'su'
    if 'diminutive' in tags:
        return 'di'
    if 'plural' in tags:
        return 'pl'
    if 'genitive' in tags:
        return 'ge'
    if 'dative' in tags:
        return 'da'
    if 'accusative' in tags:
        return 'ac'
    return 'x'


SKIP_FORM = {'abbreviation', 'auxiliary', 'table-tags', 'inflection-template', 'class', 'romanization'}


def collect_forms(row, word):
    single, split, info = {}, {}, {}
    for f in row.get('forms') or []:
        tags = set(f.get('tags') or [])
        form = clean(f.get('form'))
        if not form or form in ('-', '—', '–'):
            continue
        if 'auxiliary' in tags:
            for aux in re.findall(r'haben|sein', form):
                info.setdefault('aux', [])
                if aux not in info['aux']:
                    info['aux'].append(aux)
            continue
        if tags & SKIP_FORM:
            continue
        bare = form.rstrip('!').strip()
        tokens = bare.split()
        if tokens and tokens[0] in ('der', 'die', 'das', 'des', 'dem', 'den', 'ein', 'eine', 'einem', 'einen', 'einer', 'eines') and len(tokens) == 2:
            tokens = tokens[1:]
            bare = tokens[0]
        if tokens and tokens[0] == 'am' and len(tokens) == 2:
            tokens = tokens[1:]
            bare = tokens[0]
        code = form_code(tags)
        if len(tokens) == 1:
            if WORD.match(bare):
                add_form(single, bare, code)
        elif len(tokens) == 2 and row.get('pos') == 'verb':
            a, b = tokens
            if word.lower().startswith(b.lower()) and code in ('pr', 'pt', 'im', 'k1', 'k2') and len(b) < len(word) - 2:
                split.setdefault(a + ' ' + b, code)
        # principal parts / plural for the card
        pron = f.get('pronouns') or []
        flex = 'Flexion' in (f.get('source') or '')
        if row.get('pos') == 'verb' and not flex:
            if 'present' in tags and ('er' in pron or 'third-person' in tags) and 'pr3' not in info:
                info['pr3'] = bare
            elif 'past' in tags and 'participle' not in tags and 'subjunctive' not in tags and 'pt' not in info:
                info['pt'] = bare
            elif code == 'pp' and 'pp' not in info and len(tokens) == 1:
                info['pp'] = bare
        if row.get('pos') in ('noun', 'name') and 'plural' in tags and ('nominative' in tags or tags <= {'plural'}) and len(tokens) == 1 and not (tags & {'diminutive', 'archaic', 'obsolete', 'rare'}):
            info.setdefault('pl', [])
            if bare not in info['pl'] and len(info['pl']) < 3:
                info['pl'].append(bare)
        if row.get('pos') in ('noun', 'name') and 'genitive' in tags and 'singular' in tags and 'gen' not in info and len(tokens) == 1:
            info['gen'] = bare
        if row.get('pos') == 'adj' and not flex and len(tokens) == 1:
            if code == 'co' and 'co' not in info:
                info['co'] = bare
            if code == 'su' and 'su' not in info:
                info['su'] = bare
    return single, split, info


def first_ipa(row):
    for s in row.get('sounds') or []:
        ipa = s.get('ipa')
        if ipa and '…' not in ipa and '-' not in ipa[:3]:
            return ipa.strip('[]/ ')
    return ''


def genders(row):
    found = []
    def take(tags):
        for t in tags or []:
            g = GENDER.get(t)
            if g and g not in found:
                found.append(g)
    take(row.get('tags'))
    if not found:
        for s in row.get('senses') or []:
            take(s.get('tags'))
    for h in row.get('head_templates') or []:
        if not found:
            m = re.search(r'\b([mfn])\b', clean(h.get('expansion', ''))[len(row['word']):][:24])
            if m:
                found.append(m.group(1))
    return ''.join(found[:3])


def is_form_of(row):
    return 'form-of' in (row.get('tags') or []) or any(s.get('form_of') for s in row.get('senses') or [])


def base(row):
    pos = POS.get(row.get('pos'))
    word = row.get('word', '')
    if not pos or not word or len(word) > 60 or not WORD.match(word.split(' ')[0]):
        return None
    if ' ' in word and pos in 'drciq':
        pos = 'h'
    if pos != 'h' and ' ' in word and pos != 'v':
        return None
    if ' ' in word and pos == 'v' and not word.startswith('sich '):
        return None
    return {'w': word, 'p': pos}


def de(row):
    if row.get('lang_code') != 'de':
        return None
    out = base(row)
    if not out:
        return None
    title = row.get('pos_title') or ''
    if title in ('Nachname', 'Vorname', 'Ortsnamengrundwort', 'Gebundenes Lexem'):
        return None
    if is_form_of(row):
        targets = []
        for s in row.get('senses') or []:
            for f in s.get('form_of') or []:
                item = [clean(f.get('word')), form_code(set(s.get('tags') or []))]
                if item[0] and item not in targets:
                    targets.append(item)
        if not targets:
            return None
        return {'w': out['w'], 'p': out['p'], 'of': targets[:4]}
    single, split, info = collect_forms(row, out['w'])
    out.update(info)
    if out['p'] in 'ne':
        out['g'] = genders(row)
    out['f'] = single
    if split:
        out['fs'] = split
    ipa = first_ipa(row)
    if ipa:
        out['ipa'] = ipa
    hyph = row.get('hyphenations') or []
    if hyph and len(hyph[0].get('parts') or []) > 1:
        out['hy'] = '·'.join(hyph[0]['parts'])
    by_index = {}
    for t in row.get('translations') or []:
        code = t.get('lang_code')
        if code in ('tr', 'en') and t.get('word'):
            for idx in re.split(r'[,;\s]+', str(t.get('sense_index') or '0')):
                slot = by_index.setdefault(idx, {'tr': [], 'en': []})[code]
                w = clean(t['word'])
                if w not in slot and len(slot) < 6:
                    slot.append(w)
    senses = []
    used = set()
    for s in row.get('senses') or []:
        gloss = clean('; '.join(s.get('glosses') or []))
        idx = str(s.get('sense_index') or '')
        tr = by_index.get(idx, {}).get('tr', []) if idx not in used else []
        en = by_index.get(idx, {}).get('en', []) if idx not in used else []
        used.add(idx)
        ex = []
        for e in s.get('examples') or []:
            text = clean(e.get('text'))
            if e.get('ref') or not (18 <= len(text) <= 95) or '…' in text or '[' in text:
                continue
            text = text.strip('„“"')
            if '„' in text or '“' in text:
                continue
            ex.append(text)
            if len(ex) == 2:
                break
        tags = [t for t in s.get('tags') or [] if t in ('transitive', 'intransitive', 'reflexive', 'colloquial', 'outdated', 'archaic', 'obsolete', 'vulgar', 'pejorative', 'figurative', 'regional', 'plural-only', 'impersonal', 'dated', 'derogatory')]
        senses.append({'g': gloss[:180], 'tr': tr, 'en': en, 'ex': ex, 't': tags})
    rest_tr = [w for i, v in by_index.items() if i not in used for w in v['tr']]
    rest_en = [w for i, v in by_index.items() if i not in used for w in v['en']]
    if rest_tr:
        out['tr0'] = rest_tr[:6]
    if rest_en:
        out['en0'] = rest_en[:6]
    out['s'] = senses[:9]
    if 'irregular' in (row.get('tags') or []):
        out['irr'] = 1
    xp = []
    for e in row.get('expressions') or []:
        w, n = clean(e.get('word')), clean(e.get('note'))
        if w and n and len(w) <= 60 and len(n) <= 110:
            xp.append([w, n])
    if xp:
        out['xp'] = xp[:4]
    return out


BAD_TR = re.compile(r'(sözcüğünün|kelimesinin|fiilinin|sözünün|eyleminin|adının|sıfatının|ulacı|çekimi|çoğulu|ortacı|belirtme|yönelme hâli|yalın hâli|tamlayan hâli|\bbak(ınız)?\b|→)')


def tr(row):
    if row.get('lang_code') != 'de':
        return None
    out = base(row)
    if not out:
        return None
    glosses = []
    for s in row.get('senses') or []:
        if s.get('form_of') or 'form-of' in (s.get('tags') or []):
            continue
        g = clean('; '.join(s.get('glosses') or []))
        if g and not BAD_TR.search(g) and len(g) <= 140:
            glosses.append(g)
    if not glosses:
        return None
    out['tr'] = glosses[:8]
    if out['p'] in 'ne':
        out['g'] = genders(row)
        _, _, info = collect_forms(row, out['w'])
        if info.get('pl'):
            out['pl'] = info['pl']
    return out


def en(row):
    if row.get('lang_code') != 'de':
        return None
    out = base(row)
    if not out:
        return None
    glosses, tags_all = [], []
    ofs = []
    for s in row.get('senses') or []:
        for f in s.get('form_of') or []:
            item = [clean(f.get('word')), form_code(set(s.get('tags') or []))]
            if item[0] and item not in ofs:
                ofs.append(item)
        if s.get('form_of') or 'form-of' in (s.get('tags') or []) or 'no-gloss' in (s.get('tags') or []):
            continue
        if s.get('alt_of') and not s.get('glosses'):
            continue
        g = clean((s.get('glosses') or [''])[-1])
        if not g:
            continue
        old = bool(set(s.get('tags') or []) & {'obsolete', 'archaic', 'dated'})
        glosses.append([g[:120], 1 if old else 0])
        tags_all += [t for t in s.get('tags') or [] if t in ('reflexive', 'transitive', 'intransitive')]
    if not glosses:
        if ofs:
            return {'w': out['w'], 'p': out['p'], 'of': ofs[:4]}
        return None
    glosses.sort(key=lambda x: x[1])
    single, split, info = collect_forms(row, out['w'])
    out.update(info)
    out['en'] = [g for g, _ in glosses[:7]]
    out['f'] = single
    if split:
        out['fs'] = split
    if out['p'] in 'ne':
        out['g'] = genders(row)
    ipa = first_ipa(row)
    if ipa:
        out['ipa'] = ipa
    if tags_all:
        out['t'] = sorted(set(tags_all))
    return out


def main():
    kind, src, dst = sys.argv[1:4]
    worker, workers = (int(sys.argv[4]), int(sys.argv[5])) if len(sys.argv) > 5 else (0, 1)
    fn = {'de': de, 'tr': tr, 'en': en}[kind]
    proc = subprocess.Popen(['gzip', '-dc', src], stdout=subprocess.PIPE)
    seen = kept = 0
    with open(dst, 'w', encoding='utf-8') as out:
        for n, line in enumerate(proc.stdout):
            if n % workers != worker:
                continue
            seen += 1
            row = fn(json.loads(line))
            if row:
                kept += 1
                out.write(json.dumps(row, ensure_ascii=False, separators=(',', ':')) + '\n')
    proc.wait()
    print(kind, worker, 'rows', seen, 'kept', kept)


if __name__ == '__main__':
    main()
