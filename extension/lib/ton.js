(function (Z) {
  'use strict';

  const RATE = 16000, MB = 1024 * 1024, PAGE = 8192;
  const error = (why, message, codec) => Object.assign(new Error(message || why), { why, ...(codec && { codec }) });
  const check = (ok, message) => { if (!ok) throw error('broken', message); };
  const view = b => new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tag = (b, i = 0) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
  const safe = n => Number.isSafeInteger(n) && n >= 0;
  function wide(d, p, le = false, signed = false) {
    const n = Number(signed ? d.getBigInt64(p, le) : d.getBigUint64(p, le));
    check(Number.isSafeInteger(n), '64-bit value exceeds safe range');
    return n;
  }
  async function read(blob, a, b) {
    check(safe(a) && safe(b) && a <= b && b <= blob.size, 'Read outside file');
    const bytes = new Uint8Array(await blob.slice(a, b).arrayBuffer());
    check(bytes.length === b - a, 'Short read');
    return bytes;
  }
  function header(b, p, end) {
    check(p <= b.length - 8 && end >= 8, 'Short box header');
    const d = view(b), short = d.getUint32(p), h = short === 1 ? 16 : 8;
    check(p <= b.length - h, 'Short extended box header');
    const n = short === 1 ? wide(d, p + 8) : short || end;
    check(n >= h, 'Invalid box size');
    return { type: tag(b, p + 4), n, h };
  }
  function boxes(b, p = 0) {
    const out = [];
    while (p < b.length) {
      const { type, n, h } = header(b, p, b.length - p);
      check(n <= b.length - p, 'Box exceeds parent: ' + type);
      out.push({ type, b: b.subarray(p + h, p + n) });
      p += n;
    }
    return out;
  }
  const get = (list, type) => list.find(x => x.type === type)?.b;
  function need(b, n, what) {
    check(b && b.length >= n, 'Short or missing ' + what);
    return view(b);
  }
  async function* top(blob) {
    for (let p = 0; p <= blob.size - 8;) {
      const b = await read(blob, p, p + 8);
      const headerBytes = view(b).getUint32(0) === 1 ? await read(blob, p, Math.min(blob.size, p + 16)) : b;
      const { type, n, h } = header(headerBytes, 0, blob.size - p);
      const short = n > blob.size - p;
      yield { type, p, a: p + h, end: p + Math.min(n, blob.size - p), short, declaredEnd: p + n, open: view(b).getUint32(0) === 0 };
      if (short) break;
      p += n;
    }
  }
  function table(list, type, width) {
    const b = get(list, type), d = need(b, 8, type), n = d.getUint32(4);
    check(n <= (b.length - 8) / width, 'Truncated ' + type);
    return { d, n };
  }
  const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
  function asc(bytes, fourcc) {
    if (!bytes) throw error('codec', 'AAC configuration missing', fourcc);
    let i = 0;
    function bits(n) {
      check(i + n <= bytes.length * 8, 'Short AudioSpecificConfig');
      let v = 0;
      for (; n--; i++) v = (v << 1) | ((bytes[i >> 3] >> (7 - (i & 7))) & 1);
      return v;
    }
    const object = () => { const x = bits(5); return x === 31 ? 32 + bits(6) : x; };
    const freq = () => { const x = bits(4); return x === 15 ? RATES.indexOf(bits(24)) : x; };
    let obj = object();
    const index = freq(), channels = bits(4);
    // SBR/PS (explicit or a later sync extension) does not change the ADTS core rate.
    if (obj === 5 || obj === 29) { freq(); obj = object(); }
    if (obj !== 2 || !RATES[index] || channels > 7) throw error('codec', 'AAC profile cannot be wrapped in ADTS', fourcc);
    const short = bits(1);
    // ADTS has no frameLengthFlag field; it cannot describe 960-sample AAC.
    if (short) throw error('codec', '960-sample AAC cannot be wrapped in ADTS', fourcc);
    return { mode: 'aac', index, channels, rate: RATES[index], frame: 1024 };
  }
  function esds(b) {
    need(b, 4, 'esds');
    const d = view(b), out = {};
    function scan(p, end, depth = 0) {
      check(depth <= 4, 'Nested esds');
      while (p < end) {
        const kind = b[p++];
        let n = 0, count = 0, x;
        do {
          check(p < end && count++ < 4, 'Invalid descriptor length');
          x = b[p++]; n = n * 128 + (x & 127);
        } while (x & 128);
        const next = p + n;
        check(next <= end, 'Truncated descriptor');
        if (kind === 3) {
          check(n >= 3, 'Short ES descriptor');
          const flags = b[p + 2]; let start = p + 3 + ((flags & 128) ? 2 : 0);
          if (flags & 64) { check(start < next, 'Short ES URL'); start += 1 + b[start]; }
          if (flags & 32) start += 2;
          check(start <= next, 'Short ES flags');
          scan(start, next, depth + 1);
        } else if (kind === 4) {
          check(n >= 13, 'Short decoder descriptor');
          out.oti = d.getUint8(p);
          scan(p + 13, next, depth + 1);
        } else if (kind === 5) out.config = b.subarray(p, next);
        p = next;
      }
    }
    scan(4, b.length);
    return out;
  }
  function descriptions(stbl) {
    const b = get(stbl, 'stsd'), d = need(b, 8, 'stsd'), entries = boxes(b, 8);
    check(entries.length === d.getUint32(4), 'Wrong stsd entry count');
    return entries.map(({ type: codec, b }) => ({ codec, parse() {
      if (codec === '.mp3' || codec === 'mp3 ') return { mode: 'mp3' };
      if (codec !== 'mp4a') throw error('codec', 'Unsupported audio sample entry', codec);
      const d = need(b, 28, codec), version = d.getUint16(8);
      const skip = version === 0 ? 28 : version === 1 ? 44 : version === 2 ? need(b, 64, codec).getUint32(28) - 8 : NaN;
      check(skip >= (version === 2 ? 64 : 28) && skip <= b.length, 'Invalid audio sample entry version');
      const children = boxes(b, skip), wave = get(children, 'wave');
      const desc = get(children, 'esds') || (wave && get(boxes(wave), 'esds'));
      if (!desc) throw error('codec', 'Missing decoder descriptor', codec);
      const { oti, config } = esds(desc);
      if (oti === 0x69 || oti === 0x6b) return { mode: 'mp3' };
      if (oti !== 0x40 && oti !== 0x67) throw error('codec', 'Unsupported MPEG audio object', codec);
      return asc(config, codec);
    } }));
  }
  function timeHeader(b, label) {
    const d = need(b, 4, label), v = d.getUint8(0), p = v === 1 ? 20 : 12;
    check(v <= 1, 'Unknown ' + label + ' version');
    need(b, p + (v === 1 ? 12 : 8), label);
    const rate = d.getUint32(p);
    check(rate > 0, 'Zero timescale');
    return { d, rate, duration: v ? Number(d.getBigUint64(p + 4)) : d.getUint32(p + 4), langAt: p + (v === 1 ? 12 : 8) };
  }
  function track(b, kinds = ['soun']) {
    const tr = boxes(b), mdia = get(tr, 'mdia');
    if (!mdia) return null;
    const md = boxes(mdia), h = get(md, 'hdlr');
    need(h, 12, 'hdlr');
    if (!kinds.includes(tag(h, 8))) return null;
    const tk = get(tr, 'tkhd'), d = need(tk, 16, 'tkhd'), v = tk[0];
    check(v <= 1, 'Unknown tkhd version');
    const id = need(tk, v ? 24 : 16, 'tkhd').getUint32(v ? 20 : 12);
    check(id !== 0, 'Zero track ID');
    const m = get(md, 'mdhd'), { d: clock, rate, duration, langAt } = timeHeader(m, 'mdhd');
    need(m, langAt + 2, 'mdhd');
    const code = clock.getUint16(langAt);
    let lang = code === 2 ? 'deu' : code === 0 ? 'und' :
      String.fromCharCode(96 + ((code >> 10) & 31), 96 + ((code >> 5) & 31), 96 + (code & 31));
    if (!/^[a-z]{3}$/.test(lang)) lang = 'und';
    const elng = get(md, 'elng');
    if (elng) {
      need(elng, 5, 'elng');
      const ext = new TextDecoder().decode(elng.subarray(4)).split('\0')[0].trim();
      if (ext && ext.toLowerCase() !== 'und') lang = ext;
    }
    const stbl = boxes(get(boxes(get(md, 'minf') || new Uint8Array()), 'stbl') || new Uint8Array());
    const descs = descriptions(stbl), edts = get(tr, 'edts');
    return { id, enabled: !!(d.getUint32(0) & 1), lang, rate, duration, descs, stbl, metadata: get(tr, 'udta'), edits: edts && get(boxes(edts), 'elst') };
  }
  // The written subtitles inside an MP4 or MOV: timed text (tx3g, QuickTime text) and WebVTT.
  const none = new Uint8Array();
  /** An empty edit in front says how much later the first line begins. */
  function lead(t, movie) {
    if (!t.edits) return 0;
    const b = t.edits, d = need(b, 8, 'elst'), v = b[0], w = v ? 20 : 12, rate = timeHeader(get(movie, 'mvhd'), 'mvhd').rate;
    let sec = 0;
    for (let i = 0, p = 8; i < d.getUint32(4) && p + w <= b.length; i++, p += w) {
      const from = v ? wide(d, p + 8, false, true) : d.getInt32(p + 4);
      if (from >= 0) return sec - from / t.rate;
      sec += (v ? wide(d, p) : d.getUint32(p)) / rate;
    }
    return sec;
  }
  /** Looser than sound: rests of two bytes and a last sample without a duration are normal here. */
  function places(t) {
    const { stbl } = t, sizes = sampleSizes(stbl), w = get(stbl, 'co64') ? 8 : 4, out = [];
    const off = table(stbl, w === 8 ? 'co64' : 'stco', w), map = table(stbl, 'stsc', 12), ts = table(stbl, 'stts', 8);
    let i = 0, time = 0, q = 0, left = ts.n ? ts.d.getUint32(8) : 0;
    for (let k = 0, j = 0; k < off.n && map.n; k++) {
      while (j + 1 < map.n && map.d.getUint32(20 + j * 12) <= k + 1) j++;
      let at = w === 8 ? wide(off.d, 8 + k * 8) : off.d.getUint32(8 + k * 4);
      for (let n = map.d.getUint32(12 + j * 12); n && i < sizes.n; n--, i++) {
        while (!left && q + 1 < ts.n) left = ts.d.getUint32(8 + ++q * 8);
        const size = sizes.size(i), dur = left ? ts.d.getUint32(12 + q * 8) : 0;
        if (size > 2 && size < 65536) out.push({ at, size, time, dur });
        at += size; time += dur; if (left) left--;
      }
    }
    return out;
  }
  function said(codec, b) {
    let s;
    if (codec === 'wvtt') s = boxes(b).filter(x => x.type === 'vttc').map(x => new TextDecoder().decode(get(boxes(x.b), 'payl') || none)).join('\n');
    else {
      const t = b.subarray(2, 2 + view(b).getUint16(0));
      s = new TextDecoder(t[0] === 0xfe && t[1] === 0xff ? 'utf-16be' : t[0] === 0xff && t[1] === 0xfe ? 'utf-16le' : 'utf-8').decode(t);
    }
    return s.replace(/\r\n?/g, '\n').replace(/\{\\[^}]*\}|<\/?[a-z][^>]*>/gi, '').trim();
  }
  async function written(blob, t, { signal, on } = {}) {
    const rows = [], list = places(t), done = () => rows.sort((a, b) => a[0] - b[0]);
    let last = Date.now();
    for (let i = 0; i < list.length;) {
      // A film keeps its lines all over the file: neighbours are read together, and several places at once.
      const batch = [];
      while (i < list.length && batch.length < 16) {
        const a = list[i].at, group = [];
        let end = a;
        while (i < list.length && list[i].at >= a && list[i].at - end < 4096 && list[i].at + list[i].size - a < 262144) {
          end = Math.max(end, list[i].at + list[i].size); group.push(list[i++]);
        }
        batch.push({ a, end, group });
      }
      await Promise.all(batch.map(async ({ a, end, group }) => {
        const b = await read(blob, a, end).catch(() => null); // what an incomplete file lacks costs these lines only
        for (const x of b ? group : []) {
          let text = '';
          try { text = said(t.codec, b.subarray(x.at - a, x.at - a + x.size)); } catch {}
          const from = t.lead + x.time / t.rate;
          if (text) rows.push([Math.max(0, from), from + (x.dur / t.rate || 3), text]);
        }
      }));
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      if (on && Date.now() - last >= 500) { last = Date.now(); on(done().slice(), i / list.length); }
    }
    on?.(done().slice(), 1);
    return done();
  }
  Z.openText = async function (blob) {
    let movie;
    for await (const box of top(blob)) if (box.type === 'moov') {
      check(!box.short && box.end - box.a <= 200 * MB, 'Invalid moov');
      movie = boxes(await read(blob, box.a, box.end));
      break;
    }
    check(movie, 'No movie metadata');
    const traks = movie.filter(x => x.type === 'trak'), chapters = new Set(), found = new Map();
    // A chapter list is a text track as well: what another track names as its chapters stays out.
    for (const { b } of traks) {
      const list = get(boxes(get(boxes(b), 'tref') || none), 'chap');
      for (let p = 0; list && p + 4 <= list.length; p += 4) chapters.add(view(list).getUint32(p));
    }
    for (const { b } of traks) try {
      const t = track(b, ['sbtl', 'subt', 'text']), codec = t?.descs[0]?.codec;
      if (!t || chapters.has(t.id) || !['tx3g', 'text', 'wvtt'].includes(codec)) continue;
      const entry = boxes(get(t.stbl, 'stsd'), 8)[0].b, name = new TextDecoder().decode(get(boxes(t.metadata || none), 'name') || none);
      found.set(t.id, { ...t, codec, lead: lead(t, movie), info: { id: t.id, kind: 'text', lang: language(t.lang), name, can: true,
        forced: codec === 'tx3g' && entry.length >= 12 && !!(view(entry).getUint32(8) & 0x80000000) || /forced|zorunlu|erzwungen/i.test(name),
        commentary: /comment|yorum|kommentar/i.test(name) } });
    } catch {}
    return { tracks: [...found.values()].map(t => t.info), lines: (id, options) => written(blob, found.get(id), options) };
  };
  function index() {
    const pages = [], groups = [];
    let n = 0, end = 0;
    return { groups, get n() { return n; }, get end() { return end; }, at(i, field) {
      return pages[Math.floor(i / PAGE)][(i % PAGE) * 4 + field];
    }, add(off, size, time, dur, desc = 1) {
      check(safe(off) && safe(size) && size > 0 && safe(time) && safe(time + dur) && dur > 0 && time >= end, 'Invalid sample bounds or time');
      if (!(n % PAGE)) pages.push(new Float64Array(PAGE * 4));
      const row = pages[pages.length - 1], p = (n % PAGE) * 4;
      row[p] = off; row[p + 1] = size; row[p + 2] = time; row[p + 3] = dur;
      let g = groups[groups.length - 1];
      if (!g || time !== end || desc !== g.desc) groups.push(g = { first: n, time, desc });
      g.last = ++n;
      g.end = end = time + dur;
    } };
  }
  function sampleSizes(stbl) {
    let b = get(stbl, 'stsz');
    if (b) {
      const d = need(b, 12, 'stsz'), size = d.getUint32(4), n = d.getUint32(8);
      check(size || n <= (b.length - 12) / 4, 'Truncated stsz');
      return { n, size: size ? () => size : i => d.getUint32(12 + i * 4) };
    }
    b = get(stbl, 'stz2');
    const d = need(b, 12, 'stz2'), field = d.getUint8(7), n = d.getUint32(8);
    check([4, 8, 16].includes(field) && n * field <= (b.length - 12) * 8, 'Invalid stz2');
    return { n, size: i => field === 16 ? d.getUint16(12 + 2 * i) : field === 8 ? b[12 + i] :
      (b[12 + (i >> 1)] >> (i & 1 ? 0 : 4)) & 15 };
  }
  function classic(track, data, out, truncated) {
    const { stbl, descs } = track;
    if (!['stsz', 'stz2', 'stts', 'stsc', 'stco', 'co64'].some(x => get(stbl, x))) return;
    const sizes = sampleSizes(stbl), w = get(stbl, 'co64') ? 8 : 4;
    const off = table(stbl, w === 8 ? 'co64' : 'stco', w), map = table(stbl, 'stsc', 12), ts = table(stbl, 'stts', 8);
    let count = 0;
    for (let j = 0; j < ts.n; j++) {
      const c = ts.d.getUint32(8 + j * 8), d = ts.d.getUint32(12 + j * 8);
      check(c && d, 'Invalid stts entry'); count += c;
    }
    check(count === sizes.n, 'stts and sample sizes disagree');
    count = 0;
    for (let j = 0, end = 1; j < map.n; j++) {
      const p = 8 + j * 12, first = map.d.getUint32(p), each = map.d.getUint32(p + 4), desc = map.d.getUint32(p + 8);
      const next = j + 1 < map.n ? map.d.getUint32(p + 12) : off.n + 1;
      check(first === end && first < next && next <= off.n + 1 && each && desc && desc <= descs.length, 'Invalid stsc entry');
      count += (next - first) * each; end = next;
      check(count <= sizes.n, 'stsc exceeds sample count');
    }
    check(count === sizes.n && (!off.n || map.n), 'stsc and sample sizes disagree');
    let i = 0, time = 0, j = 0, clock = 0, left = 0, dur = 0, stop = false;
    for (let k = 0; k < off.n && !stop; k++) {
      const p = 8 + k * w;
      let at = w === 8 ? wide(off.d, p) : off.d.getUint32(p);
      const m = data(at);
      check(m || truncated(at), 'Chunk is not in media data');
      if (!m) break;
      for (let a = map.d.getUint32(12 + j * 12); a--; i++) {
        if (!left) {
          const q = 8 + clock++ * 8;
          left = ts.d.getUint32(q); dur = ts.d.getUint32(q + 4);
        }
        const size = sizes.size(i);
        check(size > 0, 'Empty sample');
        if (size > m.end - at) {
          check(m.short || m.open, 'Sample exceeds media data');
          stop = true; break;
        }
        out.add(at, size, time, dur, map.d.getUint32(16 + j * 12));
        at += size; time += dur; left--;
      }
      if (j + 1 < map.n && map.d.getUint32(20 + j * 12) === k + 2) j++;
    }
  }
  function fragment(b, moof, defaults, track, data, out, truncated) {
    let previous = moof.p, missing = false;
    for (const { type, b: traf } of boxes(b)) {
      if (type !== 'traf') continue;
      const list = boxes(traf), h = get(list, 'tfhd'), hd = need(h, 8, 'tfhd'), f = hd.getUint32(0);
      const id = hd.getUint32(4), def = defaults.get(id) || {}, picked = id === track.id;
      let hp = 8;
      const base = (f & 1) ? (hp += 8, wide(hd, hp - 8)) : (f & 0x20000) ? moof.p : previous;
      const opt = (flag, fallback) => f & flag ? (hp += 4, hd.getUint32(hp - 4)) : fallback;
      const desc = opt(2, def.desc || 1), dur = opt(8, def.dur), size = opt(16, def.size);
      opt(32, 0);
      let at = base, time = out.end;
      const tfdt = get(list, 'tfdt');
      if (picked && tfdt) {
        const d = need(tfdt, 8, 'tfdt'), v = tfdt[0];
        check(v <= 1, 'Unknown tfdt version');
        time = v ? wide(d, 4) : d.getUint32(4);
      }
      if (picked) check(desc && desc <= track.descs.length, 'Invalid fragment description');
      for (const { type, b: run } of list) {
        if (type !== 'trun') continue;
        const d = need(run, 8, 'trun'), f = d.getUint32(0), n = d.getUint32(4);
        let p = 8;
        if (f & 1) { at = base + d.getInt32(p); p += 4; }
        if (f & 4) p += 4;
        const stride = 4 * ((f >> 8 & 1) + (f >> 9 & 1) + (f >> 10 & 1) + (f >> 11 & 1));
        check(p <= run.length && n * stride <= run.length - p && safe(at), 'Invalid trun');
        if (!picked) {
          if (!(f & 0x200)) at += n * (size || 0);
          else for (let i = 0; i < n; i++, p += stride) at += d.getUint32(p + (f & 0x100 ? 4 : 0));
          check(safe(at), 'Invalid end of fragment');
          continue;
        }
        let m;
        for (let i = 0; i < n; i++) {
          const dd = f & 0x100 ? (p += 4, d.getUint32(p - 4)) : dur;
          const ss = f & 0x200 ? (p += 4, d.getUint32(p - 4)) : size;
          p += 4 * ((f >> 10 & 1) + (f >> 11 & 1));
          check(ss && dd, 'No fragment sample size or duration');
          if (!m || at >= m.end) m = data(at);
          if (!m || ss > m.end - at) {
            check(m?.short || m?.open || (!m && truncated(at)), 'Fragment points outside media data');
            missing = true; break;
          }
          out.add(at, ss, time, dd, desc);
          at += ss; time += dd;
        }
        if (missing) return false;
      }
      previous = at;
    }
    return true;
  }
  const language = s => {
    const key = String(s).toLowerCase().split(/[-_]/)[0];
    return /^(de|deu|ger)$/.test(key) ? 'de' : /^(en|eng)$/.test(key) ? 'en' : /^(tr|tur)$/.test(key) ? 'tr' : Z.shortLang?.(key) ?? key;
  };
  function edits(b, movieRate, scale, first, end) {
    if (!b) return [{ a: first / scale, b: end / scale, media: first / scale }];
    const d = need(b, 8, 'elst'), version = b[0], w = version ? 20 : 12, n = d.getUint32(4);
    check(version <= 1 && n <= (b.length - 8) / w, 'Invalid elst');
    if (!n) return edits(null, movieRate, scale, first, end);
    let t = 0;
    const spans = [];
    for (let i = 0; i < n; i++) {
      const p = 8 + i * w, dur = (version ? wide(d, p) : d.getUint32(p)) / movieRate;
      const start = version ? wide(d, p + 8, false, true) : d.getInt32(p + 4);
      check(start >= -1, 'Invalid edit start');
      if (start >= 0 && dur > 0) {
        if (d.getInt32(p + w - 4) !== 65536) throw error('format', 'Non-unit audio edit rates are not supported');
        const media = Math.max(start, first) / scale;
        const a = t + media - start / scale, endAt = Math.min(t + dur, t + (end - start) / scale);
        if (endAt > a) spans.push({ a, b: endAt, media });
      }
      t += dur;
    }
    return spans;
  }
  // Core Audio can store gapless timing in a freeform tag instead of an edit list.
  function gapless(udta, track, format, idx) {
    if (!udta || format.mode !== 'aac' || idx.at(0, 2) !== 0) return;
    try {
      const meta = get(boxes(udta), 'meta');
      if (!meta || meta.length < 4) return;
      const list = get(boxes(meta, 4), 'ilst');
      if (!list) return;
      const decoder = new TextDecoder();
      for (const item of boxes(list)) {
        if (item.type !== '----') continue;
        const children = boxes(item.b), name = get(children, 'name'), value = get(children, 'data');
        if (!name || decoder.decode(name.subarray(4)).replace(/\0+$/, '') !== 'iTunSMPB' || !value || value.length > 1024) continue;
        const match = /^\s*[0-9a-f]{8}\s+([0-9a-f]{8})\s+([0-9a-f]{8})\s+([0-9a-f]{16})(?:\s|$)/i.exec(decoder.decode(value.subarray(8)));
        if (!match) return;
        const [priming, padding, count] = match.slice(1).map(x => parseInt(x, 16));
        const total = (priming + padding + count) * track.rate / format.rate;
        if (!safe(count) || !count || !safe(total) || total !== track.duration || idx.end > total) return;
        const media = priming / format.rate, b = Math.min(count / format.rate, idx.end / track.rate - media);
        return b > 0 ? [{ a: 0, b, media }] : [];
      }
    } catch {
      // Optional metadata cannot invalidate otherwise sound sample tables.
    }
  }
  async function iso(blob, decode, lang, probe) {
    const media = [], moofs = [];
    let movie;
    for await (const box of top(blob)) {
      if (box.type === 'mdat') media.push(box);
      if (box.type === 'moof') moofs.push(box);
      if (box.type === 'moov') {
        check(!movie && !box.short && box.end - box.a <= 200 * MB, 'Invalid moov');
        movie = boxes(await read(blob, box.a, box.end));
      }
    }
    check(movie, 'No movie metadata');
    const audio = movie.filter(x => x.type === 'trak').map(x => track(x.b)).filter(Boolean);
    if (!audio.length) throw error('none', 'No sound track');
    const chosen = audio.find(x => language(x.lang) === language(lang) && x.enabled) ||
      audio.find(x => language(x.lang) === language(lang)) || audio.find(x => x.enabled) || audio[0];
    if (probe) return { tracks: audio.map(x => ({ id: x.id, lang: x.lang, codec: x.descs[0]?.codec || '', picked: x === chosen })) };
    const defaults = new Map(), mvex = get(movie, 'mvex');
    if (mvex) for (const { type, b } of boxes(mvex)) if (type === 'trex') {
      const d = need(b, 24, 'trex');
      defaults.set(d.getUint32(4), { desc: d.getUint32(8), dur: d.getUint32(12), size: d.getUint32(16) });
    }
    function data(at) {
      const i = lower(0, media.length, j => media[j].end <= at);
      const m = media[i];
      return m && m.a <= at ? m : undefined;
    }
    const truncated = at => {
      const last = media[media.length - 1];
      return at >= blob.size && (last?.short && at < last.declaredEnd || last?.open && at === blob.size);
    };
    const idx = index();
    classic(chosen, data, idx, truncated);
    for (const m of moofs) {
      if (m.short) break;
      check(m.end - m.a <= 200 * MB, 'Invalid moof size');
      if (!fragment(await read(blob, m.a, m.end), m, defaults, chosen, data, idx, truncated)) break;
    }
    if (!idx.n) throw error('none', 'No complete sound samples');
    const tracks = audio.map(x => ({ id: x.id, lang: x.lang, codec: x.descs[x === chosen ? idx.groups[0].desc - 1 : 0]?.codec || '', picked: x === chosen }));
    const codec = tracks.find(x => x.picked).codec;
    const formats = new Map();
    for (const g of idx.groups) if (!formats.has(g.desc)) formats.set(g.desc, chosen.descs[g.desc - 1].parse());
    const scale = chosen.rate;
    const movieRate = chosen.edits ? timeHeader(get(movie, 'mvhd'), 'mvhd').rate : scale;
    const tagSpans = !chosen.edits && gapless(chosen.metadata || (audio.length === 1 && get(movie, 'udta')),
      chosen, formats.get(idx.groups[0].desc), idx);
    return framed(blob, 'mp4', codec, idx, scale, formats, decode, tracks,
      tagSpans || edits(chosen.edits, movieRate, scale, idx.at(0, 2), idx.end));
  }

  const MP3_RATES = [44100, 48000, 32000];
  const MP3_BR = [[0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
    [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]];
  function mp3(b, p) {
    if (p + 4 > b.length || b[p] !== 255 || (b[p + 1] & 230) !== 226) return;
    const v = (b[p + 1] >> 3) & 3, sr = (b[p + 2] >> 2) & 3, br = b[p + 2] >> 4;
    if (v === 1 || sr === 3 || !br || br === 15) return;
    const one = v === 3, rate = MP3_RATES[sr] / (one ? 1 : v === 2 ? 2 : 4);
    const size = Math.floor((one ? 144000 : 72000) * MP3_BR[+one][br] / rate) + ((b[p + 2] >> 1) & 1);
    const mono = (b[p + 3] >> 6) === 3, x = 4 + ((b[p + 1] & 1) ? 0 : 2) + (one ? (mono ? 17 : 32) : (mono ? 9 : 17));
    return { rate, size, frame: one ? 1152 : 576, x };
  }
  function adts(b, p) {
    if (p + 7 > b.length || b[p] !== 255 || (b[p + 1] & 246) !== 240) return;
    const rate = RATES[(b[p + 2] >> 2) & 15], h = b[p + 1] & 1 ? 7 : 9;
    const size = ((b[p + 3] & 3) << 11) | (b[p + 4] << 3) | (b[p + 5] >> 5);
    if (!rate || size <= h) return;
    return { rate, size, frame: ((b[p + 6] & 3) + 1) * 1024 };
  }
  async function skipTags(blob, head) {
    let p = 0;
    while (head[0] === 73 && head[1] === 68 && head[2] === 51) { // ID3
      check(head.length >= 10 && head[3] >= 2 && head[3] <= 4, 'Invalid ID3v2 header');
      let size = 0;
      for (let i = 6; i < 10; i++) {
        check(head[i] < 128, 'Invalid ID3v2 size'); size = size * 128 + head[i];
      }
      p += size + 10 + (head[3] === 4 && (head[5] & 16) ? 10 : 0);
      check(p <= blob.size, 'Truncated ID3v2');
      head = await read(blob, p, Math.min(blob.size, p + 64));
    }
    return { p, head };
  }
  async function elementary(blob, start, parse, mode, decode) {
    const idx = index();
    let block = new Uint8Array(), base = start, p = start, rate = 0, first = true;
    while (p < blob.size) {
      if (p + 64 > base + block.length && base + block.length < blob.size) {
        base = p; block = await read(blob, base, Math.min(base + MB, blob.size));
      }
      const j = p - base, head = parse(block, j);
      if (!head || head.size > blob.size - p) break;
      if (rate && head.rate !== rate) throw error('broken', 'Audio sample rate changes');
      rate = head.rate;
      const info = mode === 'mp3' && first &&
        (head.x + 4 <= head.size && ['Xing', 'Info'].includes(tag(block, j + head.x)) ||
          head.size >= 40 && tag(block, j + 36) === 'VBRI');
      if (!info) idx.add(p, head.size, idx.end, head.frame);
      p += head.size; first = false;
    }
    if (!idx.n) throw error('none', 'No complete audio frames');
    return framed(blob, mode, mode, idx, rate, new Map([[1, { mode: mode === 'aac' ? 'adts' : 'mp3' }]]), decode,
      [{ id: 1, lang: 'und', codec: mode, picked: true }], [{ a: 0, b: idx.end / rate, media: 0 }]);
  }

  async function wav(blob) {
    const header = await read(blob, 0, 12), d0 = view(header), rf = tag(header) === 'RF64';
    let declared = rf ? Infinity : d0.getUint32(4, true) + 8, end = Math.min(blob.size, declared);
    check(declared >= 12, 'Invalid RIFF size');
    let format, ds, ranges = [], frames = 0;
    const huge = new Map();
    for (let p = 12; p + 8 <= end;) {
      const h = await read(blob, p, p + 8), id = tag(h), a = p + 8;
      let n = view(h).getUint32(4, true);
      if (rf && n === 0xffffffff) {
        if (id === 'data' && !ranges.length) n = ds;
        else {
          const entries = huge.get(id);
          if (entries) n = entries.values[entries.i++];
          else n = undefined;
        }
        check(safe(n), 'RF64 chunk has no ds64 size');
      }
      check(n <= declared - a, 'Chunk exceeds RIFF container');
      const have = Math.min(n, end - a);
      if (id === 'ds64' && rf) {
        check(have >= 28 && !ranges.length && ds === undefined, 'Invalid ds64');
        const d = view(await read(blob, a, a + 28)), count = d.getUint32(24, true);
        check(count <= (have - 28) / 12 && count <= 65536, 'Invalid ds64 table');
        ds = wide(d, 8, true);
        const riffEnd = wide(d, 0, true) + 8;
        check(safe(riffEnd) && riffEnd >= a + n, 'Invalid RF64 size');
        declared = riffEnd; end = Math.min(end, declared);
        if (count) {
          const t = view(await read(blob, a + 28, a + 28 + count * 12));
          for (let j = 0; j < count; j++) {
            const p = j * 12, name = tag(new Uint8Array(t.buffer), p);
            if (!huge.has(name)) huge.set(name, { i: 0, values: [] });
            huge.get(name).values.push(wide(t, p + 4, true));
          }
        }
      } else if (id === 'fmt ') {
        check(!format && have >= 16 && have === n, 'Invalid WAV fmt');
        const bytes = await read(blob, a, a + Math.min(40, have)), d = view(bytes);
        let code = d.getUint16(0, true);
        const channels = d.getUint16(2, true), rate = d.getUint32(4, true);
        const align = d.getUint16(12, true), bits = d.getUint16(14, true);
        let valid = bits;
        if (code === 65534) {
          check(have >= 40 && d.getUint16(16, true) >= 22 && d.getUint16(16, true) <= have - 18, 'Invalid extensible WAV fmt');
          valid = d.getUint16(18, true) || bits;
          check(valid <= bits, 'Invalid WAV valid bits');
          const guid = [0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113];
          code = guid.every((x, i) => x === bytes[28 + i]) ? d.getUint32(24, true) : -1;
        }
        if (!(code === 1 && [8, 16, 24, 32].includes(bits) || code === 3 && bits === 32)) {
          throw error('codec', 'Unsupported WAV sample format', code === -1 ? 'fffe' : code.toString(16));
        }
        check(channels > 0 && channels <= 256 && rate >= 1000 && rate <= 768000 && align === channels * bits / 8, 'Invalid WAV sample layout');
        format = { code, channels, rate, align, bits };
      } else if (id === 'data') {
        check(format, 'WAV data appears before fmt');
        const len = Math.floor(have / format.align);
        if (len) { ranges.push({ off: a, a: frames, b: frames + len }); frames += len; }
      }
      if (have < n) break;
      p = a + n + (n & 1);
    }
    if (!format || !frames) throw error('none', 'No complete WAV samples');
    const { rate, align, channels, code, bits } = format, bytes = bits / 8;
    const codec = code === 3 ? 'float' : 'pcm';
    const filter = resampler(rate);
    async function render(a, out) {
      const step = Math.max(1, Math.min(RATE, Math.floor((2 * MB / align - 2 * filter.radius) * RATE / rate)));
      for (let i = 0; i < out.length; i += step) {
        const len = Math.min(step, out.length - i), t = (a + i) * rate / RATE;
        const start = Math.max(0, Math.floor(t) - filter.radius);
        const last = Math.min(frames, Math.floor((a + i + len - 1) * rate / RATE) + filter.radius + 1);
        const mono = new Float32Array(last - start);
        let j = lower(0, ranges.length, k => ranges[k].b <= start);
        for (; j < ranges.length && ranges[j].a < last; j++) {
          const r = ranges[j], u = Math.max(start, r.a), v = Math.min(last, r.b);
          const at = r.off + (u - r.a) * align;
          const d = view(await read(blob, at, at + (v - u) * align));
          for (let f = u, p = 0; f < v; f++) {
            let sum = 0;
            for (let c = 0; c < channels; c++, p += bytes) {
              const s = code === 3 ? d.getFloat32(p, true) : bits === 8 ? (d.getUint8(p) - 128) / 128 :
                bits === 16 ? d.getInt16(p, true) / 32768 :
                bits === 24 ? ((d.getInt8(p + 2) << 16) | d.getUint16(p, true)) / 8388608 : d.getInt32(p, true) / 2147483648;
              if (Number.isFinite(s)) sum += s;
            }
            mono[f - start] = sum / channels;
          }
        }
        filter.put(mono, t - start, out.subarray(i, i + len));
      }
    }
    return sound('wav', codec, [{ id: 1, lang: 'und', codec, picked: true }], 0, Math.round(frames * RATE / rate), render);
  }

  // First index for which the predicate is false.
  function lower(a, b, before) {
    while (a < b) {
      const m = a + Math.floor((b - a) / 2);
      if (before(m)) a = m + 1;
      else b = m;
    }
    return a;
  }
  function adtsHead(out, p, size, { index, channels }) {
    const n = size + 7;
    check(n <= 8191, 'AAC frame exceeds ADTS size');
    out.set([255, 241, 64 | index << 2 | channels >> 2, (channels & 3) << 6 | n >> 11,
      (n >> 3) & 255, (n & 7) << 5 | 31, 252], p);
  }
  async function pack(blob, idx, first, last, fmt) {
    const extra = fmt.mode === 'aac' ? 7 : 0;
    let len = 0;
    for (let i = first; i < last; i++) {
      const n = idx.at(i, 1);
      check(!extra || n <= 8184, 'AAC frame exceeds ADTS size');
      len += n + extra;
      check(len <= 16 * MB, 'Audio decode run exceeds size limit');
    }
    const out = new Uint8Array(len);
    for (let i = first, dest = 0; i < last;) {
      const a = idx.at(i, 0);
      let end = a + idx.at(i, 1), j = i + 1;
      // Nearby chunks can share a read; do not load the video between distant chunks.
      for (; j < last; j++) {
        const next = idx.at(j, 0), tail = next + idx.at(j, 1);
        if (next < end || next - end > 1024 || tail - a > MB) break;
        end = tail;
      }
      const bytes = await read(blob, a, end);
      for (; i < j; i++) {
        const n = idx.at(i, 1), p = idx.at(i, 0) - a;
        if (extra) { adtsHead(out, dest, n, fmt); dest += extra; }
        out.set(bytes.subarray(p, p + n), dest); dest += n;
      }
    }
    return out;
  }

  const quantize = x => Math.max(-32768, Math.min(32767, Math.round(x * 32768)));
  function resampler(rate) {
    const ratio = rate / RATE, radius = Math.ceil(16 * Math.max(1, ratio)), width = radius * 2;
    const phases = 128, cutoff = Math.min(1, 1 / ratio) * 0.90;
    let kernels;
    function kernel() {
      const table = new Float32Array((phases + 1) * width);
      for (let p = 0; p <= phases; p++) {
        let sum = 0;
        for (let j = 0; j < width; j++) {
          const x = j - radius + 1 - p / phases, a = Math.PI * x / radius;
          // Blackman window keeps frequencies above the new Nyquist out of the result.
          const w = Math.abs(x) >= radius ? 0 : 0.42 + 0.5 * Math.cos(a) + 0.08 * Math.cos(2 * a);
          const k = Math.PI * x * cutoff, h = (k ? Math.sin(k) / k : 1) * w;
          table[p * width + j] = h; sum += h;
        }
        for (let j = 0; j < width; j++) table[p * width + j] /= sum;
      }
      return table;
    }
    return { radius: rate === RATE ? 1 : radius, put(mono, start, out) {
      const round = Math.round(start);
      if (rate === RATE) {
        for (let i = 0; i < out.length; i++) out[i] = quantize(mono[round + i] || 0);
        return;
      }
      kernels ||= kernel();
      for (let i = 0; i < out.length; i++) {
        const x = start + i * ratio, pos = Math.floor(x), at = pos - radius + 1;
        if (x < 0 || x >= mono.length) continue;
        const k = Math.round((x - pos) * phases) * width;
        let s = 0;
        for (let j = Math.max(0, -at); j < width && at + j < mono.length; j++) s += mono[at + j] * kernels[k + j];
        out[i] = quantize(s);
      }
    } };
  }
  function mono(decoded, maxSec = Infinity) {
    const { numberOfChannels: n, length, sampleRate: rate } = decoded;
    check(safe(n) && n > 0 && n <= 256 && safe(length) && Number.isFinite(rate) && rate >= 1000 &&
      rate <= 768000 && length <= rate * maxSec, 'Invalid decoded audio dimensions');
    const mono = new Float32Array(length);
    for (let c = 0; c < n; c++) {
      const data = decoded.getChannelData(c);
      check(data?.length >= length, 'Short decoded channel');
      for (let i = 0; i < length; i++) if (Number.isFinite(data[i])) mono[i] += data[i] / n;
    }
    return mono;
  }
  async function decodedBy(decode, bytes, codec) {
    try { return await decode(bytes.buffer); }
    catch (e) { throw error('codec', 'Audio decoder: ' + (e?.message || String(e)), codec); }
  }
  function leadingLoss(expected, actual, rate, source, mode) {
    const missing = expected - actual;
    // Only infer a prefix loss when it matches a known decoder delay, within rate rounding.
    const known = mode === 'mp3' ? [529, 1105] : [2112];
    for (const delay of known) {
      const count = delay * rate / source;
      if (missing > 0 && Math.abs(missing - count) <= 2) return missing;
    }
    return 0;
  }
  function framed(blob, kind, codec, idx, scale, fmt, decode, tracks, edits) {
    if (!edits.length) throw error('none', 'No audio on the movie timeline');
    const filter = new Map();
    async function run(g, start, out) {
      const f = fmt.get(g.desc), target = start * scale;
      const at = lower(g.first, g.last, i => idx.at(i, 2) + idx.at(i, 3) <= target + 1e-7);
      if (at === g.last) return;
      const rewind = f.mode === 'mp3' ? 40 : 8, first = Math.max(g.first, at - rewind);
      const stop = (start + out.length / RATE) * scale;
      const last = Math.min(g.last, lower(at, g.last, i => idx.at(i, 2) < stop) + 3);
      const bytes = await pack(blob, idx, first, last, f);
      const mp = f.mode === 'mp3' && mp3(bytes, 0);
      const origin = idx.at(first, 2) / scale;
      const source = f.rate || mp?.rate || scale;
      // stts can shorten the final packet; the decoder still receives the full packet.
      const tail = f.frame ? f.frame / source : mp ? mp.frame / source : idx.at(last - 1, 3) / scale;
      const decoded = await decodedBy(decode, bytes, codec);
      const samples = mono(decoded, 20), rate = decoded.sampleRate;
      const nominal = (idx.at(last - 1, 2) / scale + tail - origin) * rate;
      const loss = leadingLoss(Math.round(nominal), samples.length, rate, source, f.mode);
      if (!filter.has(rate)) filter.set(rate, resampler(rate));
      filter.get(rate).put(samples, (start - origin) * rate - loss, out);
    }
    async function render(a, out) {
      const end = a + out.length;
      for (let i = lower(0, edits.length, k => Math.round(edits[k].b * RATE) <= a); i < edits.length; i++) {
        const e = edits[i], begin = Math.round(e.a * RATE);
        if (begin >= end) break;
        const u = Math.max(a, begin), v = Math.min(end, Math.round(e.b * RATE));
        if (v <= u) continue;
        const mediaAt = x => e.media + (x - begin) / RATE;
        const groups = idx.groups;
        for (let j = lower(0, groups.length, k => groups[k].end <= mediaAt(u) * scale); j < groups.length; j++) {
          const g = groups[j], start = Math.round(begin + (g.time / scale - e.media) * RATE);
          if (start >= v) break;
          const stop = Math.min(v, Math.round(begin + (g.end / scale - e.media) * RATE));
          for (let p = Math.max(u, start); p < stop;) {
            const q = Math.min(stop, p + 8 * RATE);
            await run(g, mediaAt(p), out.subarray(p - a, q - a));
            p = q;
          }
        }
      }
    }
    return sound(kind, codec, tracks, Math.round(edits[0].a * RATE), Math.round(edits[edits.length - 1].b * RATE), render);
  }
  function quietCut(pcm, min, max) {
    const half = RATE / 10, step = RATE / 100;
    const candidates = [];
    let lo = Math.max(0, min - half), hi = lo, energy = 0, best = Infinity;
    for (let k = min;; k = Math.min(max, k + step)) {
      const a = Math.max(0, k - half), b = Math.min(pcm.length, k + half);
      while (hi < b) { const x = pcm[hi++]; energy += x * x; }
      while (lo < a) { const x = pcm[lo++]; energy -= x * x; }
      const score = energy / (b - a);
      candidates.push([k, score]); best = Math.min(best, score);
      if (k === max) break;
    }
    const near = best * 1.03 + 4;
    for (let i = candidates.length - 1; i >= 0; i--) if (candidates[i][1] <= near) return candidates[i][0];
    return max;
  }
  function sound(kind, codec, tracks, start, end, render) {
    check(safe(start) && safe(end) && end >= start, 'Invalid audio timeline');
    return { kind, codec, tracks, sec: end / RATE, async *pieces(options) {
      try {
        const { from = 0, to = end / RATE, max = 24, min = 10 } = options ?? {};
        check(Number.isFinite(from) && safe(Math.round(Math.max(0, from) * RATE)) &&
          max > 0 && Number.isFinite(max) && min > 0 && Number.isFinite(min), 'Invalid piece bounds');
        const upper = Math.max(1, Math.floor(max * RATE));
        const lower = Math.min(upper, Math.max(1, Math.ceil(min * RATE)));
        check(safe(upper) && upper <= 600 * RATE, 'Piece length exceeds limit');
        check(Number.isFinite(to) && to >= 0, 'Invalid piece end');
        const stop = Math.min(end, Math.round(to * RATE));
        let p = Math.max(start, Math.round(from * RATE)), carry = new Int16Array();
        while (p < stop) {
          const remain = stop - p, want = Math.min(remain, upper + (remain > upper ? RATE / 10 : 0));
          const pcm = new Int16Array(want);
          pcm.set(carry);
          if (want > carry.length) await render(p + carry.length, pcm.subarray(carry.length));
          const n = remain <= upper ? remain : quietCut(pcm, lower, upper);
          const piece = pcm.slice(0, n);
          carry = pcm.subarray(n);
          const t = p / RATE; p += n;
          yield { t, sec: n / RATE, pcm: piece, quiet: !piece.some(x => Math.abs(x) >= 103) };
        }
      } catch (e) { throw e?.why ? e : error('broken', e?.message || String(e)); }
    } };
  }
  function fallback(head) {
    const first = tag(head), next = tag(head, 8);
    if (first === 'OggS') return 'ogg';
    if (first === 'fLaC') return 'flac';
    if (first === 'caff') return 'caf';
    if (first === 'FORM' && (next === 'AIFF' || next === 'AIFC')) return 'aiff';
    if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return 'webm';
  }
  Z.ton = { sound, resampler, mono, asc, adtsHead, mp3, leadingLoss };

  Z.openSound = async function (blob, options) {
    try {
      let { decode, lang = 'de', probe = false } = options ?? {};
      check(decode == null || typeof decode === 'function', 'Invalid audio decoder');
      check(safe(blob?.size), 'Invalid file size');
      let ctx;
      decode ||= b => (ctx ||= new OfflineAudioContext(1, 1, RATE)).decodeAudioData(b);
      const bytes = await read(blob, 0, Math.min(blob.size, 64)), kind = tag(bytes);
      if ((kind === 'RIFF' || kind === 'RF64') && tag(bytes, 8) === 'WAVE') {
        const s = await wav(blob); return probe ? { tracks: s.tracks } : s;
      }
      if (/^(ftyp|styp|moov|mdat|free|skip|wide|pdin|uuid|sidx|moof|pnot)$/.test(tag(bytes, 4))) return await iso(blob, decode, lang, probe);
      const { p, head } = await skipTags(blob, bytes);
      const mode = mp3(head, 0) ? 'mp3' : adts(head, 0) ? 'aac' : null;
      const tracks = codec => ({ tracks: [{ id: 1, lang: 'und', codec, picked: true }] });
      if (mode) return probe ? tracks(mode) : await elementary(blob, p, mode === 'mp3' ? mp3 : adts, mode, decode);
      const fmt = fallback(head);
      if (!fmt) throw error('format', 'Unknown audio container');
      if (blob.size > 60 * MB) throw error('big', 'Audio container needs a single decode');
      if (probe) return tracks(fmt);
      const decoded = await decodedBy(decode, await read(blob, 0, blob.size), fmt);
      const samples = mono(decoded), rate = decoded.sampleRate, filter = resampler(rate);
      if (!samples.length) throw error('none', 'No decoded sound');
      return sound(fmt, fmt, [{ id: 1, lang: 'und', codec: fmt, picked: true }], 0, Math.round(samples.length * RATE / rate),
        (a, out) => filter.put(samples, a * rate / RATE, out));
    } catch (e) { throw e?.why ? e : error('broken', e?.message || String(e)); }
  };
  // Keep the recognizer's words and times. A pause of 650 ms is a boundary,
  // even if the recognizer supplied no full stop; long runs still wrap.
  /** A written track with a few lines (signs, foreign words) and what the device hears belong together: the written lines stand, the heard ones fill the rest. */
  Z.kinoBlend = function (heard, written) {
    if (!written?.length) return heard;
    const free = u => !written.some(x => Math.min(u.e, x.e) - Math.max(u.s, x.s) > (u.e - u.s) * .4);
    const rows = heard.kinoUnits.map((u, i) => [u, heard.events[i]]).filter(([u]) => free(u))
      .concat(written.map(u => [u, { tStartMs: u.s, dDurationMs: u.e - u.s, segs: [{ utf8: u.t }] }])).sort(([a], [b]) => a.s - b.s);
    return { events: rows.map(x => x[1]), kinoUnits: rows.map(([u], i) => ({ ...u, i })) };
  };
  Z.kinoWordTrack = function (words) {
    const events = [], kinoUnits = [], ms = t => Math.round(t * 1000);
    const sentence = t => /[.!?…][)"“”»'’]*$/.test(t) &&
      !/(?:^(?:[\p{L}\d]|dr|prof|bzw|usw|ca|z\.b|d\.h|nr|ggf|etc)\.)$/iu.test(t);
    let group = [], chars = 0;
    const flush = () => {
      // Sounds the recognizer could only write as "…" or "-" are not a line.
      if (!group.some(([, , word]) => /[\p{L}\p{N}]/u.test(word))) { group = []; chars = 0; return; }
      const s = ms(group[0][0]), e = Math.max(s + 1, ms(group.at(-1)[1]));
      const segs = group.map(([a, , word], k) => ({ utf8: (k ? ' ' : '') + word, tOffsetMs: Math.max(0, ms(a) - s) }));
      let t = '';
      const w = group.map(([a, , word]) => {
        if (t) t += ' ';
        const start = t.length; t += word;
        return [start, t.length, ms(a)];
      });
      events.push({ tStartMs: s, dDurationMs: e - s, segs });
      kinoUnits.push({ i: kinoUnits.length, s, e, t, w });
      group = []; chars = 0;
    };
    for (const row of words) {
      const [a, b, word] = row, last = group.at(-1);
      if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a || typeof word !== 'string' || !word.trim()) continue;
      if (last && (a - last[1] >= .65 - 1e-6 || sentence(last[2]) || chars + word.length > 98 || b - group[0][0] > 8)) flush();
      group.push(row); chars += word.length + 1;
    }
    flush();
    return { events, kinoUnits };
  };
  Z.pcm64 = function (int16) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', parts = [];
    for (let i = 0; i < int16.length; i += 3 * 4096) {
      const end = Math.min(int16.length, i + 3 * 4096);
      let s = '', x = i * 2;
      const byte = p => (int16[p >> 1] >> ((p & 1) * 8)) & 255;
      for (; x + 2 < end * 2; x += 3) {
        const n = byte(x) << 16 | byte(x + 1) << 8 | byte(x + 2);
        s += alphabet[n >> 18] + alphabet[n >> 12 & 63] + alphabet[n >> 6 & 63] + alphabet[n & 63];
      }
      if (x < end * 2) {
        const two = x + 1 < end * 2, n = byte(x) << 16 | (two ? byte(x + 1) << 8 : 0);
        s += alphabet[n >> 18] + alphabet[n >> 12 & 63] + (two ? alphabet[n >> 6 & 63] : '=') + '=';
      }
      parts.push(s);
    }
    return parts.join('');
  };
})(globalThis.Zeile = globalThis.Zeile || {});
