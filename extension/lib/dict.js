/* Replik: reader for the packed dictionary in dict/ (written by tools/dict/build.py). */
(function (Z) {
  'use strict';
  const utf8 = new TextDecoder();

  function pack(buf) {
    const dv = new DataView(buf), n = dv.getUint32(0, true), base = 8 + 4 * n, bytes = new Uint8Array(buf);
    return { n, text: i => (i < 0 || i >= n ? '' : utf8.decode(bytes.subarray(base + dv.getUint32(4 + 4 * i, true), base + dv.getUint32(8 + 4 * i, true)))) };
  }
  function bucket(key) {
    let h = 2166136261;
    for (let i = 0, n = key.length; i < n; i++) {
      const c = key.charCodeAt(i);
      if (c < 0x80) {
        h = Math.imul(h ^ c, 16777619);
      } else if (c < 0x800) {
        h = Math.imul(h ^ (0xC0 | (c >> 6)), 16777619);
        h = Math.imul(h ^ (0x80 | (c & 63)), 16777619);
      } else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < n) {
        const cp = 0x10000 + ((c - 0xD800) << 10) + (key.charCodeAt(++i) - 0xDC00);
        h = Math.imul(h ^ (0xF0 | (cp >> 18)), 16777619);
        h = Math.imul(h ^ (0x80 | ((cp >> 12) & 63)), 16777619);
        h = Math.imul(h ^ (0x80 | ((cp >> 6) & 63)), 16777619);
        h = Math.imul(h ^ (0x80 | (cp & 63)), 16777619);
      } else {
        h = Math.imul(h ^ (0xE0 | (c >> 12)), 16777619);
        h = Math.imul(h ^ (0x80 | ((c >> 6) & 63)), 16777619);
        h = Math.imul(h ^ (0x80 | (c & 63)), 16777619);
      }
    }
    return (h >>> 0) & 4095;
  }
  const VARIANT = /^(?:([^;(]{0,70}\b)(?:(?:mis)?spelling|form) of ([\p{L}'’-]+)|contraction of ([\p{L}'’-]+)\.?$)/u;          // "Switzerland and Liechtenstein standard spelling of heißen", "misspelling of fürs", "contraction of darunter"
  const inflate = buf => new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).json();

  /** load(path) -> Promise<ArrayBuffer> */
  Z.openDict = async function (load) {
    const [fb, hb, bund] = await Promise.all([load('forms.bin'), load('heads.bin'), Promise.resolve().then(() => load('bund.json')).then(b => JSON.parse(utf8.decode(b))).catch(() => null)]);
    const F = pack(fb), H = pack(hb), buckets = new Map(), heads = new Map(), shards = new Map(), fcache = new Map();
    const EMPTY = [];
    let flat = null;

    const listed = key => {
      const b = bucket(key);
      let t = buckets.get(b);
      if (t === undefined) {
        if (buckets.size >= 512) buckets.delete(buckets.keys().next().value);
        buckets.set(b, t = F.text(b));
      }
      const i = t.indexOf('\n' + key + '|');
      if (i < 0) return EMPTY;
      const from = i + key.length + 2;
      return t.slice(from, t.indexOf('\n', from)).split(',').map(c => { const k = c.indexOf(':'); return k < 0 ? [parseInt(c, 36), ''] : [parseInt(c.slice(0, k), 36), c.slice(k + 1)]; });
    };
    /* An entry that is only another way to write a word (mußte, heisst, Strasse, wär, für's, nich) -> the word itself, if that one has a Turkish meaning */
    const written = new Map();
    const today = id => {
      let to = written.get(id);
      if (!to) {
        const h = D.head(id), parts = h[3] === 'e' ? h[4].split(';') : [];
        const m = parts.length && parts.every(g => VARIANT.test(g.trim())) && VARIANT.exec(parts[0].trim());
        const target = m && (m[2] || m[3]);
        const same = x => { const c = D.head(x)[1][0], k = h[1][0]; return (c === k || ('dq'.includes(c) && 'dq'.includes(k))) && D.head(x)[3] === 't'; };
        to = target && target !== h[0] ? listed(target.toLowerCase()).filter(([x]) => same(x)) : [];
        if (!to.length && /ss/.test(h[0])) {
          const w = h[0].replace(/ss/g, 'ß');
          to = listed(w.toLowerCase()).filter(([x, c]) => !c && same(x) && D.head(x)[0] === w && D.head(x)[2] && D.head(x)[2] < (h[2] || 1e6));
        }
        to.old = !!m && /obsolete|archaic|dated/i.test(m[1] || '');
        if (written.size >= 8192) written.clear();
        written.set(id, to);
      }
      return to;
    };

    const D = {
      size: 0,
      /** which words belong together: tools/dict/bund.mjs; null when the file is missing */
      bund,
      /** is this very spelling a word or a form of one? */
      has: form => listed(form.toLowerCase()).length > 0,
      /** surface form (any case) -> [[entry id, form code], …], best first */
      forms(form) {
        const key = form.toLowerCase();
        const cached = fcache.get(key);
        if (cached !== undefined) return cached;
        const other = key.includes('ss') ? key.replace(/ss/g, 'ß') : key.includes('ß') ? key.replace(/ß/g, 'ss') : '';
        let l = listed(key);
        if (other) {
          const [id, code] = l[0] || [], w = l.length ? D.head(id)[0].toLowerCase() : '', at = w.indexOf('ß');
          if (!l.length || today(id).length || (key.includes('ß') ? !code && w === other : at > 0 && key.startsWith(w.slice(0, at) + 'ss'))) { const o = listed(other); if (o.length) l = o; }
          // Swiss spelling with multiple "ss" where only a subset is "ß" (e.g. Süsswasserseen -> Süßwasserseen)
          if (!l.length && key.includes('ss')) {
            const parts = key.split('ss'), k = parts.length - 1;
            if (k > 1 && k <= 4) {
              for (let mask = 1; mask < (1 << k) - 1; mask++) {
                let cand = parts[0];
                for (let j = 0; j < k; j++) cand += ((mask >> j) & 1 ? 'ß' : 'ss') + parts[j + 1];
                const o = listed(cand);
                if (o.length) { l = o; break; }
              }
            }
          }
        }
        let res = l;
        if (l.some(([id]) => today(id).length || today(id).old)) {
          const out = [], seen = new Set();
          for (const [id, code] of l) {
            const to = today(id);
            if (to.old && l.length > 1) continue;
            for (const [x, c] of to.length ? to : [[id, code]]) if (!seen.has(x)) { seen.add(x); out.push([x, code || c]); }
          }
          if (out.length) res = out;
        }
        if (fcache.size >= 16384) fcache.clear();
        fcache.set(key, res);
        return res;
      },
      /** -> [word, class, rank, gloss language, short gloss, phrase verb; "+" = noun declined like an adjective] */
      head(id) {
        if (heads.has(id)) return heads.get(id);
        // A single uncommon word should not keep its 63 neighbours alive.
        const line = H.text(id >> 6).split('\n')[id & 63];
        if (!line) return null;
        const h = line.split('\t'), head = [h[0], h[1], +h[2] || 0, h[3] || '', h[4] || '', h[5] || ''];
        if (heads.size >= 8192) heads.clear();
        heads.set(id, head);
        return head;
      },
      async entry(id) {
        const n = id >> 9;
        let p = shards.get(n);
        if (!p) {
          p = load(`e/${String(n).padStart(3, '0')}.bin`).then(inflate);
          p.catch(() => shards.delete(n));
          shards.set(n, p);
          if (shards.size > 24) shards.delete(shards.keys().next().value);
        }
        const e = (await p)[id & 511];
        return e ? { ...e, id } : null;
      },
      /**
       * One field for both languages. Order: the German word itself (inflected forms too) · the three most frequent words
       * that mean exactly this in Turkish · German words that begin like this · everything else with it in the meaning.
       */
      search(q, limit = 30) {
        q = q.trim();
        if (!q) return [];
        const got = new Map(), add = (id, score) => { const h = D.head(id); if (h && (!got.has(id) || got.get(id) < score)) got.set(id, score); };
        const bare = q.replace(/^(?:der|die|das|sich)\s+/i, ''), turkish = /[ığşçİ]/i.test(q), small = bare === bare.toLowerCase();
        D.forms(bare).forEach(([id, c], i) => add(id, (small && (D.head(id) || [])[1] === 'b' ? 650 : 1000) - i - (c ? 5 : 0)));
        if (!flat) {
          // Fold 64 rows per locale call. Tabs/newlines isolate the fields;
          // keep only searchable text, not another copy of every source row.
          const w = [], g = [], tr = new Uint8Array(D.size);
          for (let b = 0; b < H.n; b++) for (const line of fold(H.text(b)).split('\n')) {
            const end = line.indexOf('\t'), lang = line.indexOf('\t', line.indexOf('\t', end + 1) + 1) + 1;
            tr[w.length] = line[lang] === 't';
            w.push(line.slice(0, end));
            g.push(line[lang] === 't' || line[lang] === 'e' ? ';' + line.slice(lang + 2, line.lastIndexOf('\t')) + ';' : '');
          }
          flat = { w, g, tr };
        }
        const f = fold(bare), t = fold(q);
        for (let i = 0, n = 0; i < flat.w.length && n < limit; i++) if (flat.w[i].startsWith(f)) {
          const name = /^[eb]/.test((D.head(i) || [])[1]);
          add(i, (turkish ? 100 : 500) + (flat.w[i] === f ? 300 : 0) - (name ? 150 : 0) - Math.min(90, i / 1500));
          if (!name) n++;
        }
        if (t.length > 1) {
          for (let i = 0, n = 0, top = 0; i < flat.g.length; i++) {
            const g = flat.g[i], at = g.indexOf(t);
            if (at < 1 || /[\p{L}]/u.test(g[at - 1])) continue;
            const whole = !/[\p{L}]/u.test(g[at + t.length] || ' ');
            if (t.length < 3 && !whole) continue;
            const alone = /;\s?$/.test(g.slice(0, at)) && /^\s?;/.test(g.slice(at + t.length)) && flat.tr[i];
            if (!alone && ++n > limit) continue;
            add(i, (alone ? turkish || top++ < 3 ? 700 : 390 : whole ? 330 : 300) - Math.min(80, i / 1000) - Math.min(20, at / 5));
          }
        }
        return [...got].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => ({ id, h: D.head(id) }));
      }
    };
    D.size = H.n * 64;
    return D;
  };
  const fold = s => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/ß/g, 'ss');

  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
