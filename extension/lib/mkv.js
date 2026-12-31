(function (Z) {
  'use strict';

  const MB = 1048576, CLOCK = 1000000, RATE = 16000;
  const SEG = 0x18538067, SEEK = 0x114d9b74, INFO = 0x1549a966, TRACKS = 0x1654ae6b;
  const CLUSTER = 0x1f43b675, CUES = 0x1c53bb6b;
  const level = new Set([CLUSTER, SEEK, INFO, TRACKS, CUES, 0x1941a469, 0x1043a770, 0x1254c367]);
  const error = (why, codec) => Object.assign(new Error(why), { why, ...(codec && { codec }) });
  const check = x => { if (!x) throw error('broken'); };
  const abort = () => new DOMException('Aborted', 'AbortError');
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const bytes = (...x) => new Uint8Array(x);
  const empty = bytes(), decoder = new TextDecoder();
  const view = b => new DataView(b.buffer, b.byteOffset, b.length);
  const str = b => decoder.decode(b).replace(/\0+$/, '');
  const ascii = s => new TextEncoder().encode(s);
  const hex = n => n.toString(16).padStart(2, '0');
  function join(parts) {
    const b = new Uint8Array(parts.reduce((n, x) => n + x.length, 0));
    let p = 0;
    for (const x of parts) { b.set(x, p); p += x.length; }
    return b;
  }
  function uint(b, signed = false) {
    check(b.length <= 8);
    let n = signed && b[0] >= 128 ? -1 : 0;
    for (const x of b) n = n * 256 + x;
    return n;
  }
  function vint(b, p, id = false) {
    const len = Math.clz32(b[p]) - 23;
    check(len <= (id ? 4 : 8) && p + len <= b.length);
    const mask = 255 >> len;
    let n = b[p] & (id ? 255 : mask), unknown = !id && n === mask;
    for (let i = 1; i < len; i++) {
      n = n * 256 + b[p + i];
      unknown &&= b[p + i] === 255;
    }
    return { n, len, unknown };
  }
  function header(b, off, p) {
    const id = vint(b, off, true), size = vint(b, off + id.len);
    const a = p + id.len + size.len, end = size.unknown ? Infinity : a + size.n;
    check(size.unknown || Number.isSafeInteger(end));
    return { id: id.n, p, a, end };
  }
  function* fields(b) {
    for (let i = 0; i < b.length;) {
      const { id, a, end } = header(b, i, i);
      check(end <= b.length);
      yield [id, b.subarray(a, end)];
      i = end;
    }
  }
  const map = (b = empty) => new Map(fields(b));
  const num = (m, k, d = 0) => m.has(k) ? uint(m.get(k)) : d;
  const word = (m, k) => str(m.get(k) || empty);
  function float(m, k, d = 0) {
    const b = m.get(k);
    return b?.length === 4 ? view(b).getFloat32(0) : b?.length === 8 ? view(b).getFloat64(0) : d;
  }
  // Only a single window per cursor. Scans yield between reads to the player.
  function cursor(f, signal, fast = false) {
    let start = 0, page = empty, last = Date.now();
    function alive() { if (signal?.aborted) throw abort(); }
    async function read(p, n) {
      alive();
      if (!fast && (f.busy || Date.now() - last >= 24)) {
        await wait(f.busy ? 4 : 0); alive(); last = Date.now();
      }
      if (fast) f.busy++;
      try {
        const b = new Uint8Array(await f.blob.slice(p, p + n).arrayBuffer());
        if (b.length !== n) throw error('gone');
        alive();
        return b;
      } catch (e) { alive(); throw error('gone'); }
      finally { if (fast) f.busy--; }
    }
    async function get(p, n, window = 256 * 1024) {
      alive();
      check(p >= 0 && n >= 0 && p + n <= f.end && n <= 32 * MB);
      if (n > MB) {
        const out = new Uint8Array(n);
        for (let i = 0; i < n; i += MB) out.set(await read(p + i, Math.min(n - i, MB)), i);
        return out;
      }
      if (p < start || p + n > start + page.length) {
        page = await read(p, Math.min(f.end - p, Math.max(n, window))); start = p;
      }
      return page.subarray(p - start, p - start + n);
    }
    const head = async (p, w = 4096) => header(await get(p, Math.min(12, f.end - p), w), 0, p);
    return { get, head, alive };
  }
  async function inflate(b) {
    const reader = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    const list = [];
    let n = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return join(list);
        n += value.length; check(n <= 16 * MB); list.push(value);
      }
    } catch { await reader.cancel().catch(() => {}); throw error('broken'); }
  }
  async function unpack(t, b, scope) {
    for (const c of t.enc) if (c.scope & scope) b = c.algo === 3 ? join([c.data, b]) : await inflate(b);
    return b;
  }
  const languages = new Map();
  for (const s of ('aar aa abk ab ave ae afr af aka ak amh am arg an ara ar asm as ava av aym ay aze az ' +
    'bak ba bel be bul bg bih bh bis bi bam bm ben bn bod bo tib bo bre br bos bs cat ca che ce cha ch cos co cre cr ces cs cze cs chu cu chv cv cym cy wel cy ' +
    'dan da deu de ger de div dv dzo dz ewe ee ell el gre el eng en epo eo spa es est et eus eu baq eu fas fa per fa ful ff fin fi fij fj fao fo fra fr fre fr fry fy ' +
    'gle ga gla gd glg gl grn gn guj gu glv gv hau ha heb he hin hi hmo ho hrv hr hat ht hun hu hye hy arm hy her hz ina ia ind id ile ie ibo ig iii ii ipk ik ido io isl is ice is ita it iku iu ' +
    'jpn ja jav jv kat ka geo ka kon kg kik ki kua kj kaz kk kal kl khm km kan kn kor ko kau kr kas ks kur ku kom kv cor kw kir ky lat la ltz lb lug lg lim li lin ln lao lo lit lt lub lu lav lv ' +
    'mlg mg mah mh mri mi mao mi mkd mk mac mk mal ml mon mn mar mr msa ms may ms mlt mt mya my bur my nau na nob nb nde nd nep ne ndo ng nld nl dut nl nno nn nor no nbl nr nav nv nya ny ' +
    'oci oc oji oj orm om ori or oss os pan pa pli pi pol pl pus ps por pt que qu roh rm run rn ron ro rum ro rus ru kin rw san sa srd sc snd sd sme se sag sg sin si slk sk slo sk slv sl ' +
    'smo sm sna sn som so sqi sq alb sq srp sr ssw ss sot st sun su swe sv swa sw tam ta tel te tgk tg tha th tir ti tuk tk tgl tl tsn tn ton to tur tr tso ts tat tt twi tw tah ty ' +
    'uig ug ukr uk urd ur uzb uz ven ve vie vi vol vo wln wa wol wo xho xh yid yi yor yo zha za zho zh chi zh zul zu').match(/\w{3} \w{2}/g)) languages.set(s.slice(0, 3), s.slice(4));
  Z.shortLang = code => languages.get(code) || code;
  const rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
  function identify(t) {
    const b = t.config, raw = t.raw;
    if (raw === 'V_MPEG4/ISO/AVC' && b.length >= 5) return 'avc1.' + [...b.slice(1, 4)].map(hex).join('');
    if (raw === 'V_MPEGH/ISO/HEVC' && b.length >= 23) {
      let flags = 0;
      for (let i = 0; i < 32; i++) flags += (b[2 + (i >> 3)] >> (7 - i % 8) & 1) * 2 ** i;
      const c = [...b.slice(6, 12)];
      while (c.length && !c.at(-1)) c.pop();
      return ['hvc1', ['', 'A', 'B', 'C'][b[1] >> 6] + (b[1] & 31), flags.toString(16),
        (b[1] & 32 ? 'H' : 'L') + b[12], ...c.map(hex)].join('.');
    }
    if (raw === 'V_VP9') return 'vp09.' + (t.depth > 8 ? '02' : '00') + '.10.' + String(t.depth).padStart(2, '0');
    if (raw === 'V_AV1' && b.length >= 4) return 'av01.' + (b[1] >> 5) + '.' + String(b[1] & 31).padStart(2, '0') +
      (b[2] & 128 ? 'H' : 'M') + (b[2] & 64 ? b[2] & 32 ? '.12' : '.10' : '.08');
    if (/^A_AAC(\/|$)/.test(raw)) {
      if (!b.length) {
        const i = rates.indexOf(t.core);
        if (i < 0 || t.channels > 8) return raw;
        t.config = bytes(16 | i >> 1, i << 7 | (t.channels === 8 ? 7 : t.channels) << 3);
      }
      const index = (t.config[0] & 7) << 1 | t.config[1] >> 7;
      t.core = rates[index] || t.core;
      t.samples = t.config[1] & 4 && t.config[0] >> 3 === 2 ? 960 : 1024;
      return 'mp4a.40.' + (t.config[0] >> 3);
    }
    return ({ A_AC3: 'ac-3', A_EAC3: 'ec-3', A_FLAC: 'fLaC', A_ALAC: 'alac', A_OPUS: 'opus',
      A_TRUEHD: 'mlpa', A_DTS: 'dtsc', 'A_MPEG/L3': 'mp4a.6B' })[raw] || raw;
  }
  const mime = t => t.kind + '/mp4; codecs="' + t.codec + '"';
  async function track(b) {
    const m = map(b), id = num(m, 0xd7), kind = ({ 1: 'video', 2: 'audio', 17: 'text' })[num(m, 0x83)];
    if (!kind) return;
    const raw = word(m, 0x86), name = word(m, 0x536e);
    check(id && raw);
    const code = (word(m, 0x22b59d) || (m.has(0x22b59c) ? word(m, 0x22b59c) : 'eng')).toLowerCase().split(/[-_]/)[0];
    const lang = languages.get(code) || (/^[a-z]{2,3}$/.test(code) ? code : 'und');
    const info = { id, kind, raw, lang, name, default: !!num(m, 0x88, 1), forced: !!num(m, 0x55aa),
      commentary: !!num(m, 0x55af), hearing: !!num(m, 0x55ab) };
    const t = { ...info, info, enc: [], dur: num(m, 0x23e383) / 1e9, delay: num(m, 0x56aa) / 1e9,
      preroll: num(m, 0x56bb) / 1e9, config: m.get(0x63a2) || empty };
    for (const [key, data] of fields(m.get(0x6d80) || empty)) if (key === 0x6240) {
      const e = map(data), c = map(e.get(0x5034)), algo = num(c, 0x4254), scope = num(e, 0x5032, 1);
      if (num(e, 0x5033) || e.has(0x5035) || !e.has(0x5034) || scope > 3 || !scope ||
          !(algo === 3 || algo === 0 && globalThis.DecompressionStream)) t.blocked = true;
      t.enc.push({ order: num(e, 0x5031), algo, scope, data: c.get(0x4255) || empty });
    }
    t.enc.sort((a, b) => b.order - a.order);
    if (!t.blocked && t.config.length) t.config = await unpack(t, t.config, 2);
    if (kind === 'video') {
      const v = map(m.get(0xe0));
      t.colour = map(v.get(0x55b0)); t.depth = num(t.colour, 0x55b2, 8);
      info.width = num(v, 0xb0); info.height = num(v, 0xba);
      if (t.dur) info.fps = 1 / t.dur;
    } else if (kind === 'audio') {
      const a = map(m.get(0xe1));
      t.core = float(a, 0xb5, 8000); t.bits = num(a, 0x6264, 16);
      info.rate = t.rate = float(a, 0x78b5, t.core);
      info.channels = t.channels = num(a, 0x9f, 1);
      if (!(t.rate >= 1000 && t.rate <= 768000 && t.channels > 0 && t.channels <= 256)) t.blocked = true;
    }
    t.codec = identify(t);
    return t;
  }
  function support(t, can) {
    const text = /^(S_TEXT\/(UTF8|ASS|SSA|WEBVTT)|S_ASS|S_SSA|D_WEBVTT\/\w+)$/.test(t.raw);
    t.info.codec = t.codec;
    t.info.can = !t.blocked && (t.kind === 'text' ? text : /^(avc1|hvc1|hev1|vp09|av01|mp4a\.40|[ae]c-3|fLaC|alac)/.test(t.codec) && !!can(mime(t)));
  }

  async function cluster(f, r, h) {
    if (h.id !== CLUSTER) return;
    const end = Math.min(h.end, f.end);
    for (let p = h.a; p + 2 <= end && p - h.a < 65536;) {
      const e = await r.head(p);
      if (e.end > end || level.has(e.id)) return;
      if (e.id === 0xe7) return { ...h, time: uint(await r.get(e.a, e.end - e.a)) * f.scale };
      p = e.end;
    }
  }
  async function attempt(fn) {
    try { return await fn(); }
    catch (e) { if (e.why !== 'broken') throw e; }
  }
  async function find(f, r, p, end = f.end) {
    for (; p + 4 < end; p += MB - 3) {
      const b = await r.get(p, Math.min(MB, end - p));
      for (let i = b.indexOf(31); i >= 0; i = b.indexOf(31, i + 1)) {
        if (b[i + 1] !== 67 || b[i + 2] !== 182 || b[i + 3] !== 117) continue;
        const c = await attempt(async () => cluster(f, r, await r.head(p + i)));
        if (c) return c;
      }
    }
  }
  async function next(f, r, p) {
    while (p + 2 <= f.end) {
      const h = await attempt(() => r.head(p));
      if (h?.id === CLUSTER) {
        const c = await attempt(() => cluster(f, r, h));
        if (c) return c;
      }
      if (!h || !(level.has(h.id) || h.id === 0xec || h.id === 0xbf) || h.end > f.end)
        return find(f, r, p + 1);
      p = h.end;
    }
  }
  async function after(f, r, c) {
    if (c.next !== undefined) return c.next;
    let p = c.end;
    if (p === Infinity) {
      p = c.a;
      while (p < f.end) {
        const h = await attempt(() => r.head(p, 65536));
        if (!h || level.has(h.id)) break;
        p = h.end;
      }
    }
    const result = p > f.end && p !== Infinity ? undefined : await next(f, r, p);
    return c.next = result || null;
  }
  function previous(items, time) {
    let a = 0, b = items.length;
    while (a < b) {
      const m = (a + b) >> 1;
      if (items[m].time <= time) a = m + 1; else b = m;
    }
    return a - 1;
  }
  async function locate(f, r, time, t) {
    time += f.origin;
    if (time <= f.first.time) return f.first;
    const cues = f.cues.get(t?.id) || f.cues.get(f.video?.id) || [];
    const cue = cues[previous(cues, time)];
    if (cue) {
      const c = await attempt(async () => cluster(f, r, await r.head(cue.p)));
      if (c && c.time <= time + 0.25) return c;
    }
    const a = f.index;
    while (a.at(-1).time < time) {
      const last = a.at(-1), c = await after(f, r, last);
      if (!c) break;
      if (a.at(-1) === last) a.push(c);
    }
    return a[Math.max(0, previous(a, time))];
  }
  function lace(b, p, mode) {
    if (!mode) return [b.subarray(p)];
    const n = b[p++] + 1, sizes = [];
    check(n > 0);
    for (let i = 0; i < n - 1; i++) {
      let size = 0;
      if (mode === 1) {
        do { check(p < b.length); size += b[p]; } while (b[p++] === 255);
      } else if (mode === 2) size = (b.length - p) / n;
      else {
        const v = vint(b, p); p += v.len;
        size = i ? sizes[i - 1] + v.n - (2 ** (7 * v.len - 1) - 1) : v.n;
      }
      check(Number.isInteger(size) && size > 0 && size <= b.length);
      sizes.push(size);
    }
    const list = [];
    for (const len of sizes) { list.push(b.subarray(p, p + len)); p += len; }
    check(p < b.length);
    list.push(b.subarray(p));
    return list;
  }
  function duration(t, b) {
    if (t.samples) return t.samples / t.core;
    if (t.raw === 'A_FLAC' && b[0] === 255) {
      const code = b[2] >> 4, p = 4 + Math.max(1, Math.clz32(b[4] ^ 255) - 24);
      const n = code === 1 ? 192 : code >= 2 && code <= 5 ? 576 << (code - 2) :
        code === 6 ? b[p] + 1 : code === 7 ? (b[p] << 8 | b[p + 1]) + 1 : code >= 8 ? 256 << (code - 8) : 0;
      if (n) return n / t.rate;
    }
    if (t.raw === 'A_AC3') return 1536 / t.rate;
    if (t.raw === 'A_EAC3') return (b[4] >> 6 === 3 ? 6 : [1, 2, 3, 6][b[4] >> 4 & 3]) * 256 / t.rate;
    if (t.raw === 'A_MPEG/L3') return (Z.ton?.mp3(b, 0)?.frame || 1152) / t.rate;
    if (t.raw.startsWith('A_PCM/')) return b.length * 8 / (t.bits * t.channels * t.rate);
    if (t.raw === 'A_OPUS') {
      const mode = b[0] >> 3, code = b[0] & 3;
      return (code === 0 ? 1 : code === 3 ? b[1] & 63 : 2) *
        (mode >= 16 ? 2.5 * 2 ** (mode & 3) : mode >= 12 ? 10 << (mode & 1) : [10, 20, 40, 60][mode & 3]) / 1000;
    }
    return t.dur;
  }
  async function parse(f, c, h, b, wanted) {
    const group = h.id === 0xa0 ? map(b) : null;
    if (group) b = group.get(0xa1);
    check(b);
    const { n, len } = vint(b, 0), t = f.byId.get(n);
    if (!t || t.blocked || !wanted(t)) return [];
    check(b.length >= len + 3);
    const flags = b[len + 2], key = group ? !group.has(0xfb) : !!(flags & 128);
    let time = c.time + view(b).getInt16(len) * f.scale - t.delay - f.origin;
    const span = group && num(group, 0x9b) * f.scale;
    const pad = group?.has(0x75a2) ? uint(group.get(0x75a2), true) / 1e9 : 0;
    const list = lace(b, len + 3, flags >> 1 & 3), out = [];
    for (let i = 0; i < list.length; i++) {
      const data = t.enc.length ? await unpack(t, list[i], 1) : list[i];
      const d = span ? span / list.length : duration(t, data);
      const trim = i === 0 ? Math.max(0, -pad) : 0;
      out.push({ t, key, data, time: time + trim, trim, dur: Math.max(0, d - trim - (i === list.length - 1 ? Math.max(pad, 0) : 0)) });
      time += d;
    }
    return out;
  }
  async function block(f, r, c, h, wanted) {
    if (h.id !== 0xa3 && h.id !== 0xa0 || h.end - h.a > 32 * MB) return [];
    if (h.id === 0xa3) {
      const { n } = vint(await r.get(h.a, Math.min(h.end - h.a, 8)), 0);
      if (!wanted(f.byId.get(n))) return [];
    }
    return parse(f, c, h, await r.get(h.a, h.end - h.a), wanted);
  }
  async function* packets(f, r, c, wanted, gaps = false) {
    const end = Math.min(f.end, c.end);
    for (let p = c.a; p + 2 <= end;) {
      const h = await attempt(() => r.head(p, 256 * 1024));
      if (!h || h.end > end || level.has(h.id)) {
        if (!h || h.id === CLUSTER || h.end > end && c.end <= f.end) {
          const found = await find(f, r, p, end);
          if (found) c.next = found;
        }
        if (gaps && !level.has(h?.id)) yield null;
        break;
      }
      const frames = await attempt(() => block(f, r, c, h, wanted));
      if (frames) yield* frames;
      else if (gaps) yield null;
      p = h.end;
    }
  }
  function clean(t, data) {
    let s = str(data).replace(/\r/g, '');
    if (/(?:ASS|SSA)$/.test(t.raw)) {
      const fields = s.split(',');
      if (fields.length >= 9) s = fields.slice(/^Dialogue:/i.test(s) ? 9 : 8).join(',');
      let draw = false, out = '';
      for (const part of s.split(/(\{[^}]*\})/)) {
        if (part.startsWith('{')) {
          for (const m of part.matchAll(/\\p(\d+)|\\r/g)) draw = !!Number(m[1]);
        } else if (!draw) out += part;
      }
      s = out;
    }
    if (t.raw.startsWith('D_WEBVTT')) s = s.split('\n').slice(2).join('\n');
    const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', lrm: '', rlm: '' };
    return s.replace(/\{\\[^}]*\}|<\/?[a-z][^>]*>|<\d[\d:.]*>/gi, '').replace(/\\[Nn]/g, '\n').replace(/\\h/g, ' ')
      .replace(/&(amp|lt|gt|quot|apos|nbsp|lrm|rlm);/g, (_, x) => entities[x]).trim();
  }
  function pick(f, id, kind, playable = true) {
    const t = f.byId.get(id);
    if (!t || t.kind !== kind) throw error('none');
    if (t.blocked || playable && !t.info.can) throw error('codec', t.raw);
    return t;
  }
  async function lines(f, id, { signal, on, from = 0 } = {}) {
    const r = cursor(f, signal), t = pick(f, id, 'text'), rows = [];
    r.alive();
    let last = -Infinity;
    function add(x, cue) {
      const text = clean(t, x.data);
      if (text) rows.push([Math.max(0, x.time), x.time + (x.dur || cue?.dur || 3), text]);
    }
    function progress(share) {
      if (on && (share === 1 || Date.now() - last >= 500)) {
        last = Date.now(); on(rows.slice().sort((a, b) => a[0] - b[0]), share); r.alive();
      }
    }
    const cues = f.cues.get(id);
    let scan = true;
    if (cues?.length) {
      scan = false;
      const groups = new Map();
      for (const x of cues) {
        if (!groups.has(x.p)) groups.set(x.p, []);
        groups.get(x.p).push(x);
      }
      let i = 0;
      for (const [p, list] of groups) {
        const c = await attempt(async () => cluster(f, r, await r.head(p)));
        if (!c) { scan = true; break; }
        const wanted = v => v === t, found = [];
        for (const cue of list) {
          if (!cue.rel) break;
          const frames = await attempt(async () => {
            const h = await r.head(c.a + cue.rel);
            check(h.end <= Math.min(f.end, c.end));
            return block(f, r, c, h, wanted);
          });
          if (!frames?.length) break;
          found.push(frames);
        }
        if (found.length === list.length) found.forEach((a, j) => a.forEach(x => add(x, list[j])));
        else {
          let n = 0;
          for await (const x of packets(f, r, c, wanted)) add(x, list[n++]);
          if (!n) { scan = true; break; }
        }
        progress(++i / (groups.size + 1));
      }
    }
    if (scan) {
      rows.length = 0;
      const start = await locate(f, r, from);
      let n = 0;
      for (const first of start.p === f.first.p ? [start] : [start, f.first]) {
        for (let c = first; c && (first === start || c.p < start.p); c = await after(f, r, c)) {
          for await (const x of packets(f, r, c, v => v === t)) add(x);
          n += Math.min(c.end, f.end) - c.p;
          progress(Math.min(0.999, n / (f.end - f.first.p)));
        }
      }
    }
    progress(1);
    return rows.sort((a, b) => a[0] - b[0]);
  }

  function readCues(f, data) {
    const out = new Map();
    for (const [id, b] of fields(data)) if (id === 0xbb) {
      const time = num(map(b), 0xb3) * f.scale;
      for (const [k, v] of fields(b)) if (k === 0xb7) {
        const m = map(v), track = num(m, 0xf7), p = f.base + num(m, 0xf1);
        if (!track || p < f.first.p || p >= f.end) continue;
        if (!out.has(track)) out.set(track, []);
        out.get(track).push({ time, p, rel: num(m, 0xf0), dur: num(m, 0xb2) * f.scale });
      }
    }
    for (const list of out.values()) list.sort((a, b) => a.time - b.time);
    f.cues = out;
  }
  function inband(t, data) {
    const w = (t.config[21] & 3) + 1;
    for (let p = 0; p + w < data.length;) {
      const n = uint(data.subarray(p, p + w)); p += w;
      if ([32, 33, 34].includes(data[p] >> 1 & 63)) return true;
      p += n;
    }
    return false;
  }
  function intact(t, data) {
    const h = /^(?:hvc1|hev1)/.test(t.codec), a = t.codec.startsWith('avc1');
    if (!a && !h) return true;
    const w = (t.config[h ? 21 : 4] & 3) + 1;
    let p = 0;
    while (p + w < data.length) {
      const n = uint(data.subarray(p, p + w));
      if (!n || h && n < 2) return false;
      p += w + n;
    }
    return p > 0 && p === data.length;
  }
  // Probe small, scattered allocations without holding up metadata or reading the movie through.
  async function incomplete(f, signal) {
    if (f.partial) return true;
    const r = cursor(f, signal);
    let blank = 0;
    for (let i = 1; i <= 24; i++) {
      const p = Math.floor(f.first.p + (f.end - f.first.p - 256) * i / 25);
      if (p < f.first.p) break;
      const b = await r.get(p, 256, 256);
      if (!b.some(Boolean) && ++blank >= 2) return true;
    }
    return false;
  }
  async function tail(f, r) {
    let last;
    for (let end = f.end; !last && end > Math.max(f.first.p, f.end - 8 * MB); end -= MB - 4) {
      const start = Math.max(f.first.p, end - MB);
      last = await find(f, r, start, end);
      if (start === f.first.p) break;
    }
    if (!last) {
      last = f.first;
      for (let c; (c = await after(f, r, last));) last = c;
    }
    let sec = 0;
    for (let c = last; c; c = await after(f, r, c)) {
      for await (const x of packets(f, r, c, v => v && v.kind !== 'text'))
        sec = Math.max(sec, x.time + (x.dur || 1 / 25));
    }
    return sec;
  }
  async function open(blob, can) {
    const f = { blob, end: blob.size, byId: new Map(), cues: new Map(), origin: 0, busy: 0 };
    const r = cursor(f);
    if (f.end < 4 || uint(await r.get(0, 4, 128)) !== 0x1a45dfa3) throw error('format');
    const ebml = await r.head(0), type = word(map(await r.get(ebml.a, ebml.end - ebml.a, 128)), 0x4282);
    if (!['matroska', 'webm'].includes(type)) throw error('format');
    let seg = await r.head(ebml.end);
    while (seg.id === 0xec || seg.id === 0xbf) seg = await r.head(seg.end);
    check(seg.id === SEG);
    f.base = seg.a; f.end = Math.min(f.end, seg.end); f.partial = seg.end !== Infinity && seg.end > f.end;
    const seen = new Set(), todo = [];
    let info, tracks, first, cues;
    async function visit(h) {
      if (seen.has(h.p)) return;
      seen.add(h.p);
      if (h.id === CLUSTER) { first ||= h; return; }
      if (h.end > f.end || h.end - h.a > 32 * MB) return;
      if (h.id === CUES) cues = h;
      if (h.id === INFO) info = map(await r.get(h.a, h.end - h.a, 4096));
      if (h.id === TRACKS) tracks = await r.get(h.a, h.end - h.a, 4096);
      if (h.id === SEEK) for (const [k, b] of fields(await r.get(h.a, h.end - h.a, 4096))) {
        if (k !== 0x4dbb) continue;
        const m = map(b), id = num(m, 0x53ab), p = f.base + num(m, 0x53ac);
        if ([SEEK, INFO, TRACKS, CUES].includes(id) && p < f.end && todo.length < 512) todo.push({ p, id });
      }
    }
    for (let p = f.base; p < f.end;) {
      const h = await attempt(() => r.head(p));
      if (!h) {
        if (tracks) { first = await find(f, r, p); f.partial = true; }
        break;
      }
      await visit(h);
      while (todo.length) {
        const target = todo.pop();
        if (seen.has(target.p)) continue;
        const child = await attempt(() => r.head(target.p));
        if (child?.id === target.id) await visit(child);
      }
      if (first && tracks) break;
      p = h.end;
    }
    check(tracks && first);
    info ||= new Map();
    f.scale = num(info, 0x2ad7b1, 1000000) / 1e9;
    check(f.scale > 0);
    for (const [id, b] of fields(tracks)) if (id === 0xae) {
      const t = await track(b);
      if (t) { check(!f.byId.has(t.id)); f.byId.set(t.id, t); }
    }
    f.all = [...f.byId.values()];
    check(f.all.length);
    f.first = await attempt(() => cluster(f, r, first)) || await find(f, r, first.a);
    if (f.first?.p !== first.p) f.partial = true;
    check(f.first);
    f.index = [f.first];
    if (cues) await attempt(async () => readCues(f, await r.get(cues.a, cues.end - cues.a)));
    const initial = new Set();
    let count = 0, found = false, origin;
    for await (const x of packets(f, r, f.first, Boolean)) {
      const t = x.t;
      found = true;
      if (!initial.has(t)) {
        if (t.codec.startsWith('hvc1') && inband(t, x.data)) t.codec = 'hev1' + t.codec.slice(4);
        if (t.kind === 'video' && origin == null) origin = intact(t, x.data) ? x.time : 0;
        initial.add(t);
      }
      if (++count >= 24 || initial.size === f.all.length) break;
    }
    if (origin > 0.1 || origin < 0) f.origin = origin;
    if (!found) { f.partial = true; check(await after(f, r, f.first) || f.all.every(t => t.blocked)); }
    for (const t of f.all) support(t, can);
    const choose = kind => f.all.find(t => t.kind === kind && t.info.can && t.default) || f.all.find(t => t.kind === kind && t.info.can);
    f.video = choose('video'); f.audio = choose('audio');
    f.sec = float(info, 0x4489) * f.scale - f.origin;
    if (!(f.sec > 0 && Number.isFinite(f.sec))) f.sec = 0;
    if (!f.sec) f.sec = await tail(f, r);
    return { type, sec: f.sec, title: word(info, 0x7ba9), tracks: f.all.map(t => t.info),
      incomplete: signal => incomplete(f, signal),
      play: (video, options) => play(f, video, options), lines: (id, options) => lines(f, id, options),
      sound: (id, options) => sound(f, pick(f, id, 'audio', false), options) };
  }
  Z.openMkv = async function (blob, { can } = {}) {
    const Media = globalThis.MediaSource || globalThis.ManagedMediaSource;
    try { return await open(blob, can || (s => Media?.isTypeSupported(s))); }
    catch (e) { throw e?.why ? e : error('broken'); }
  };


  const zeros = n => new Uint8Array(n);
  const u16 = n => bytes(n >> 8, n);
  const u32 = n => bytes(n >> 24, n >> 16, n >> 8, n);
  const u64 = n => join([u32(Math.floor(n / 4294967296)), u32(n)]);
  const box = (name, ...parts) => join([u32(8 + parts.reduce((s, b) => s + b.length, 0)), ascii(name), ...parts]);
  const full = (name, flags, ...parts) => box(name, u32(flags), ...parts);
  function desc(id, ...parts) {
    const b = join(parts), size = [b.length & 127];
    for (let i = b.length >>> 7; i; i >>>= 7) size.unshift(i & 127 | 128);
    return join([bytes(id, ...size), b]);
  }
  function dolby(t, b) {
    check(b?.length >= 7 && b[0] === 11 && b[1] === 119);
    const sr = b[4] >> 6, bsid = b[5] >> 3;
    if (t.codec === 'ec-3') {
      const kb = Math.round(b.length * 8 / duration(t, b) / 1000);
      const mode = b[4] & 15;
      return box('dec3', u16(kb << 3), bytes(sr << 6 | bsid << 1, mode << 1, 0));
    }
    const mode = b[6] >> 5, mix = +(mode === 2 || mode > 2 && mode % 2) + +!!(mode & 4);
    const lfe = (b[6] >> (4 - mix * 2)) & 1, br = b[4] >> 1 & 31;
    return box('dac3', bytes(sr << 6 | bsid << 1 | b[5] >> 2 & 1, b[5] << 6 | mode << 3 | lfe << 2 | br >> 3, br << 5));
  }
  function entry(t, sample) {
    const type = t.codec.slice(0, 4), b = t.config, header = join([zeros(6), u16(1)]);
    if (t.kind === 'audio') {
      let config;
      if (type === 'mp4a') config = full('esds', 0, desc(3, u16(1), bytes(0),
        desc(4, bytes(64, 21), zeros(11), desc(5, b)), desc(6, bytes(2))));
      else if (type === 'fLaC') config = full('dfLa', 0, b.subarray(4));
      else if (type === 'alac') config = full('alac', 0, b.slice(-24));
      else config = dolby(t, sample);
      return box(type, header, zeros(8), u16(t.channels), u16(t.bits), zeros(4), u32(t.rate * 65536), config);
    }
    const { width, height } = t.info, c = t.colour;
    const prim = num(c, 0x55bb, 2), transfer = num(c, 0x55ba, 2), mat = num(c, 0x55b1, 2), range = +(num(c, 0x55b9) === 2);
    const extras = [];
    if (type === 'vp09') extras.push(full('vpcC', 0x1000000, bytes(t.depth > 8 ? 2 : 0, 10,
      t.depth << 4 | 2 | range, prim, transfer, mat), u16(0)));
    else extras.push(box(type === 'avc1' ? 'avcC' : type === 'av01' ? 'av1C' : 'hvcC', b));
    if (c.size) extras.push(box('colr', ascii('nclx'), u16(prim), u16(transfer), u16(mat), bytes(range << 7)));
    if (c.has(0x55bc) || c.has(0x55bd)) extras.push(box('clli', u16(num(c, 0x55bc)), u16(num(c, 0x55bd))));
    if (c.has(0x55d0)) {
      const m = map(c.get(0x55d0));
      extras.push(box('mdcv', ...[3, 4, 5, 6, 1, 2, 7, 8].map(i => u16(Math.round(float(m, 0x55d0 + i) * 50000))),
        u32(Math.round(float(m, 0x55d9) * 10000)), u32(Math.round(float(m, 0x55da) * 10000))));
    }
    return box(type, header, zeros(16), u16(width), u16(height), u32(0x480000), u32(0x480000),
      zeros(4), u16(1), zeros(32), u16(24), u16(65535), ...extras);
  }
  function init(t, sample) {
    const video = t.kind === 'video', id = u32(t.id);
    const matrix = join([u32(65536), zeros(12), u32(65536), zeros(12), u32(0x40000000)]);
    const mvhd = full('mvhd', 0, zeros(8), u32(1000), u32(0), u32(65536), u16(256), zeros(10), matrix, zeros(24), u32(t.id + 1));
    const tkhd = full('tkhd', 7, zeros(8), id, zeros(20), u16(video ? 0 : 256), u16(0), matrix,
      u32(t.info.width << 16), u32(t.info.height << 16));
    const mdhd = full('mdhd', 0, zeros(8), u32(CLOCK), u32(0), u16(0x55c4), u16(0));
    const hdlr = full('hdlr', 0, u32(0), ascii(video ? 'vide' : 'soun'), zeros(13));
    const dinf = box('dinf', full('dref', 0, u32(1), full('url ', 1)));
    const stbl = box('stbl', full('stsd', 0, u32(1), entry(t, sample)), full('stts', 0, u32(0)),
      full('stsc', 0, u32(0)), full('stsz', 0, zeros(8)), full('stco', 0, u32(0)));
    const minf = box('minf', video ? full('vmhd', 1, zeros(8)) : full('smhd', 0, zeros(4)), dinf, stbl);
    const trak = box('trak', tkhd, box('mdia', mdhd, hdlr, minf));
    const mvex = box('mvex', full('trex', 0, id, u32(1), zeros(12)));
    return join([box('ftyp', ascii('iso6'), u32(1), ascii('iso6mp41')), box('moov', mvhd, trak, mvex)]);
  }
  const ticks = n => Math.round(n * CLOCK);
  function fragment(t, rows, seq, end) {
    const video = t.kind === 'video', data = new Uint8Array(16 * rows.length), d = view(data);
    // Blocks arrive in decode order. The same timestamps in presentation order form the DTS clock.
    const times = rows.map(x => ticks(x.time));
    if (video) times.sort((a, b) => a - b);
    times.push(ticks(end));
    for (let i = 0; i < rows.length; i++) {
      const x = rows[i], p = i * 16;
      d.setUint32(p, Math.max(1, times[i + 1] - times[i]));
      d.setUint32(p + 4, x.data.length);
      d.setUint32(p + 8, !video || x.key ? 0x2000000 : 0x1010000);
      d.setInt32(p + 12, ticks(x.time) - times[i]);
    }
    const head = box('moof', full('mfhd', 0, u32(seq)), box('traf', full('tfhd', 0x20000, u32(t.id)),
      full('tfdt', 0x1000000, u64(times[0])), full('trun', 0x1000f01, u32(rows.length), u32(0), data)));
    view(head).setUint32(head.length - data.length - 4, head.length + 8);
    return join([head, u32(8 + rows.reduce((n, x) => n + x.data.length, 0)), ascii('mdat'), ...rows.map(x => x.data)]);
  }

  async function* runs(f, r, target, audio) {
    const video = f.video;
    let c = await locate(f, r, Math.max(0, target - (audio?.preroll || 0)), video);
    // A cluster may start with sound or a dependent frame, not a sync sample.
    while (c.p > f.first.p) {
      let usable = false;
      for await (const x of packets(f, r, c, v => v === video)) {
        if (x.time > target || x.key) { usable = x.key && x.time <= target; break; }
      }
      if (usable) break;
      const prev = await locate(f, r, c.time - f.origin - f.scale, video);
      c = prev.p < c.p ? prev : f.first;
    }
    let frames = [], sounds = [], start = 0, clock, size = 0, synced = false, latest;
    const finish = next => {
      const last = frames.reduce((a, b) => a.time > b.time ? a : b);
      const edge = last.time + (last.dur || video.dur || (last.time - start) / Math.max(1, frames.length - 1) || 0.04);
      const end = next != null && next - last.time <= 2 ? next : edge;
      const audioRows = sounds.filter(x => x.time < end);
      return { frames, sounds: audioRows, start, end, clock: audioRows.at(-1) ? audioRows.at(-1).time + audioRows.at(-1).dur : clock };
    };
    for (; c; c = await after(f, r, c)) {
      for await (const x of packets(f, r, c, v => v === video || v === audio, true)) {
        if (!x || x.t === video && (!intact(video, x.data) || latest != null && x.time - latest > 2)) {
          if (frames.length) yield finish();
          frames = []; sounds = []; size = 0; synced = false; latest = undefined; clock = undefined;
          if (!x || !intact(video, x.data)) continue;
        }
        if (x.t === video) {
          if (!synced && !x.key) continue;
          synced = true;
          if (x.key && frames.length || size >= 48 * MB || frames.length >= 1000) {
            yield finish(x.time);
            frames = []; sounds = sounds.filter(y => y.time >= x.time); size = 0;
          }
          if (!frames.length) {
            if (!start && x.time > 0 && x.time < 0.1) x.time = 0;
            start = x.time;
            if (sounds.length && sounds[0].time < start - 0.1) sounds = sounds.filter(y => y.time + y.dur > start);
          }
          frames.push(x); size += x.data.length;
          latest = Math.max(latest ?? x.time, x.time);
        } else {
          if (x.time + x.dur <= 0.001) continue;
          if (clock != null && Math.abs(x.time - clock) < Math.max(f.scale * 1.5, 0.002)) x.time = clock;
          clock = x.time + x.dur;
          if (x.time < 0 || !sounds.length && x.time < 0.05) x.time = 0;
          sounds.push(x);
          if (!frames.length && sounds.length > 2048) sounds.splice(0, 1024);
        }
      }
    }
    if (frames.length) yield finish();
  }


  function play(f, video, { audio = f.audio?.id ?? null, onerror, onskip } = {}) {
    const ahead = 24, behind = 9;
    const Media = globalThis.MediaSource || globalThis.ManagedMediaSource;
    let stopped = false, failed = false, dispose, current = audio, retries = 0;
    function fail(e) {
      if (!stopped && !failed) {
        failed = true;
        dispose?.();
        onerror?.(e);
      }
    }
    function start(sound, position, resume, recovering = false) {
      let resolve, reject;
      const ready = new Promise((ok, no) => { resolve = ok; reject = no; });
      const listeners = [], buffers = [], pending = new Set();
      let ms, url, running = false, closed = false, timer, stream = !!globalThis.MediaSource;
      let iter, reader, generation = 0, reset = false, eof = false, seq = 1, at = position, to = position;
      let trimmed = 0, first = true, metadata = false, soundInit = false, moved = false, started = false, trying = true, groupStart;
      const rate = video.playbackRate;
      function listen(o, event, fn) {
        o.addEventListener(event, fn);
        listeners.push(() => o.removeEventListener(event, fn));
      }
      function dropReader() {
        reader?.abort(); reader = null;
        if (iter) { iter.return().catch(() => {}); iter = null; }
      }
      dispose = (settle = true) => {
        if (closed) return;
        closed = true; clearTimeout(timer); dropReader(); if (settle) reject(abort());
        for (const off of listeners.splice(0)) off();
        for (const cancel of pending) cancel();
        for (const b of buffers.splice(0)) {
          try { if (b.updating) b.abort(); ms.removeSourceBuffer(b); } catch {}
        }
        if (url) {
          if (video.src === url) { video.removeAttribute('src'); video.load(); }
          URL.revokeObjectURL(url);
        }
      };
      function fatal(e) {
        if (closed) return;
        const err = e.why ? e : e.name === 'NotSupportedError' ? error('codec', sound?.raw || f.video?.raw) : error('broken');
        reject(err); fail(err);
      }
      function decode(t, e) {
        if (closed) return;
        if (retries >= 3 || f.sec && t >= f.sec - 0.05) return fatal(e);
        retries++;
        const resumeNext = !video.paused || resume && !started;
        dispose(false);
        start(sound, t, resumeNext, true).then(resolve, reject);
      }
      function update(b, op) {
        return new Promise((ok, no) => {
          function done(e) {
            b.removeEventListener('updateend', done);
            b.removeEventListener('error', bad);
            pending.delete(cancel);
            if (e instanceof Error || e instanceof DOMException) no(e); else ok();
          }
          const cancel = () => done(abort()), bad = () => done(error('decode'));
          pending.add(cancel);
          b.addEventListener('updateend', done);
          b.addEventListener('error', bad);
          try { op(); } catch (e) { done(e); }
        });
      }
      async function evict(cut, all = false) {
        for (const b of buffers) {
          const ranges = b.buffered;
          if (!ranges?.length) continue;
          const end = ranges.end(ranges.length - 1);
          if (all || cut > ranges.start(0) + 0.5) await update(b, () => b.remove(0, all ? end + 1 : Math.min(end, cut)));
        }
      }
      async function append(b, data) {
        try { await update(b, () => b.appendBuffer(data)); }
        catch (e) {
          if (e.name !== 'QuotaExceededError') throw e;
          await evict(video.currentTime - 4);
          while (!closed && !reset) {
            try { await update(b, () => b.appendBuffer(data)); return; }
            catch (again) {
              if (again.name !== 'QuotaExceededError' || to < video.currentTime + 3) throw again;
              await wait(300);
              if (!closed && !reset) await evict(video.currentTime - 2);
            }
          }
        }
      }
      function buffered(t) {
        const ranges = video.buffered;
        for (let i = 0; i < ranges?.length; i++)
          if (ranges.start(i) <= t + 0.001 && ranges.end(i) > t) return true;
        return false;
      }
      function across(t, natural = false) {
        const ranges = video.buffered;
        if (!natural && buffered(t)) return false;
        for (let i = 0; i < ranges?.length; i++) {
          const p = ranges.start(i);
          if (p <= t || natural && (i ? t < ranges.end(i - 1) - 0.2 : p - t > 0.12)) continue;
          video.currentTime = p;
          if (p - t > 0.12) onskip?.(p, t);
          return true;
        }
        return false;
      }
      function schedule(ms = 0) {
        if (closed || !stream || !buffers.length) return;
        clearTimeout(timer); timer = setTimeout(pump, ms);
      }
      function seek() {
        if (!moved || closed || buffered(video.currentTime) && !reset || eof && Math.abs(video.currentTime - to) < 0.05) return;
        at = video.currentTime;
        generation++; reset = true; eof = false; trying = true; recovering = false; dropReader();
        schedule(35);
      }
      function loaded() {
        metadata = true;
        if (!moved) return;
        if (rate > 0) video.playbackRate = rate;
        if (resume && !started) { started = true; video.play().catch(fatal); }
        resolve();
      }
      async function pump() {
        if (running || closed || !stream) return;
        running = true;
        const token = generation;
        try {
          if (reset) {
            await evict(0, true);
            if (token !== generation) return;
            reset = false; iter = null; to = at; trimmed = 0;
          }
          if (eof) {
            if (video.currentTime > trimmed + 4 && video.currentTime < video.duration - 1) {
              trimmed = video.currentTime;
              await evict(trimmed - behind);
              if (!closed && !reset && ms.readyState === 'open') ms.endOfStream();
            }
            return;
          }
          if (to > video.currentTime + ahead && moved) return;
          if (!iter) {
            reader = new AbortController();
            iter = runs(f, cursor(f, reader.signal, true), at, sound);
          }
          const { value: g, done } = await iter.next();
          if (token !== generation || closed) return;
          if (done) {
            dropReader();
            if (first || sound && !soundInit) throw error('broken');
            eof = true;
            if (trying && !buffered(at) && !across(at) && at >= to && at - to > 0.1) {
              video.currentTime = to;
              onskip?.(null, at);
            }
            if (ms.readyState === 'open') ms.endOfStream();
            return;
          }
          if (recovering && g.start <= at + 0.001) return;
          groupStart = g.start;
          if (first) {
            await append(buffers[0], init(f.video));
            first = false;
          }
          if (sound && !soundInit && g.sounds.length) {
            await append(buffers[1], init(sound, g.sounds[0].data));
            soundInit = true;
          }
          if (token !== generation || closed) return;
          await append(buffers[0], fragment(f.video, g.frames, seq, g.end));
          if (!closed && !reset && sound && g.sounds.length) await append(buffers[1], fragment(sound, g.sounds, seq, g.clock));
          seq++; to = g.end;
          if (closed || token !== generation) return;
          if (!moved) {
            moved = true;
            if (trying && g.end > at) { trying = !across(at); if (buffered(at) || trying && at > 0 && !recovering) video.currentTime = at; }
            if (metadata || video.readyState >= 1) loaded();
          }
          if (trying && g.end > at && (buffered(at) || across(at))) trying = false;
          if (!trying && !video.paused) across(video.currentTime, true);
          if (video.currentTime > trimmed + 4 && video.currentTime > behind + 3) {
            trimmed = video.currentTime; await evict(trimmed - behind);
          }
        } catch (e) {
          if (token === generation && !closed) {
            if (e.why === 'decode' && groupStart != null) decode(groupStart, error('broken')); else fatal(e);
          }
        }
        finally {
          running = false;
          if (reset || !eof && (!moved || to <= video.currentTime + ahead)) schedule(reset ? 35 : 0);
        }
      }
      try {
        if (!Media || !f.video) throw error('codec', f.all.find(t => t.kind === 'video')?.raw);
        ms = new Media();
        listen(ms, 'sourceopen', () => {
          if (buffers.length) return;
          try {
            if (f.sec) ms.duration = f.sec;
            buffers.push(ms.addSourceBuffer(mime(f.video)));
            if (sound) buffers.push(ms.addSourceBuffer(mime(sound)));
            schedule();
          } catch (e) { fatal(e); }
        });
        if (!stream) {
          video.disableRemotePlayback = true;
          listen(ms, 'startstreaming', () => { stream = true; schedule(); });
          listen(ms, 'endstreaming', () => { stream = false; });
        }
        listen(video, 'loadedmetadata', loaded);
        listen(video, 'error', () => video.error?.code === 3 ? decode(Math.max(at, video.currentTime), error('broken')) : fatal(error('broken')));
        listen(video, 'waiting', () => { if (!trying && !video.paused && !reset) across(video.currentTime, true); });
        listen(video, 'seeking', seek);
        listen(video, 'timeupdate', () => { if (eof ? video.currentTime > trimmed + 4 : to < video.currentTime + ahead - 3) schedule(); });
        listen(video, 'play', () => { if (moved && !buffered(video.currentTime)) seek(); else schedule(); });
        url = URL.createObjectURL(ms);
        video.src = url;
      } catch (e) { fatal(e); }
      return ready;
    }
    async function begin(id, time, resume) {
      let t;
      try { t = id == null ? null : pick(f, id, 'audio'); }
      catch (e) { fail(e); throw e; }
      return start(t, time, resume);
    }
    const ready = begin(audio, 0, false);
    return { ready, get audio() { return current; }, async voice(id) {
      if (stopped || failed) throw abort();
      if (id === current) return;
      if (id != null) pick(f, id, 'audio');
      const time = video.currentTime, resume = !video.paused, rate = video.playbackRate;
      dispose(); current = id;
      video.playbackRate = rate;
      await begin(id, time, resume);
    }, stop() { stopped = true; dispose?.(); } };
  }

  function ogg(t, frames) {
    const opus = t.raw === 'A_OPUS', pages = [];
    let seq = 0, granule = 0;
    function page(data, flags, samples) {
      const n = 1 + Math.floor(data.length / 255);
      check(n <= 255);
      const h = zeros(27 + n), d = view(h);
      h.set(ascii('OggS')); h[5] = flags;
      d.setUint32(6, samples, true); d.setUint32(14, 1, true); d.setUint32(18, seq++, true);
      h[26] = n; h.fill(255, 27); h[h.length - 1] = data.length % 255;
      let crc = 0;
      for (const b of [h, data]) for (const x of b) {
        crc ^= x << 24;
        for (let k = 0; k < 8; k++) crc = crc << 1 ^ (crc < 0 ? 0x04c11db7 : 0);
      }
      d.setUint32(22, crc, true);
      pages.push(h, data);
    }
    if (opus) {
      const head = t.config.slice();
      check(head.length >= 19);
      head[10] = head[11] = 0; // CodecDelay is already part of the movie clock.
      page(head, 2, 0); page(join([ascii('OpusTags'), zeros(8)]), 0, 0);
    } else {
      const headers = lace(t.config, 0, 1);
      check(headers.length === 3);
      headers.forEach((x, i) => page(x, i ? 0 : 2, 0));
    }
    for (let i = 0; i < frames.length; i++) {
      const x = frames[i];
      granule += Math.round((duration(t, x.data) || x.dur) * (opus ? 48000 : t.rate));
      page(x.data, i === frames.length - 1 ? 4 : 0, granule);
    }
    return join(pages);
  }
  function pcm(t, b) {
    const d = view(b), n = t.bits / 8, le = t.raw !== 'A_PCM/INT/BIG', fp = t.raw === 'A_PCM/FLOAT/IEEE';
    const out = new Float32Array(Math.floor(b.length / n / t.channels));
    for (let i = 0, p = 0; i < out.length; i++) {
      let sum = 0;
      for (let j = 0; j < t.channels; j++, p += n) {
        const x = fp ? (n === 4 ? d.getFloat32(p, true) : d.getFloat64(p, true)) :
          n === 1 ? (b[p] - 128) / 128 : n === 2 ? d.getInt16(p, le) / 32768 :
          n === 4 ? d.getInt32(p, le) / 2147483648 :
          ((d.getInt8(p + (le ? 2 : 0)) << 16) | d.getUint16(p + (le ? 0 : 1), le)) / 8388608;
        if (Number.isFinite(x)) sum += x;
      }
      out[i] = sum / t.channels;
    }
    return out;
  }
  function sound(f, t, { decode } = {}) {
    const { asc, adtsHead, resampler, mono, sound, leadingLoss } = Z.ton;
    const aac = t.samples && asc(t.config, t.raw), mp = t.raw === 'A_MPEG/L3', wrap = ['A_OPUS', 'A_VORBIS'].includes(t.raw);
    const raw = t.raw === 'A_PCM/FLOAT/IEEE' ? [32, 64].includes(t.bits) :
      /^A_PCM\/INT\/(LIT|BIG)$/.test(t.raw) && [8, 16, 24, 32].includes(t.bits);
    if (!(aac || mp || raw || wrap || ['A_AC3', 'A_EAC3'].includes(t.raw))) throw error('codec', t.raw);
    const tracks = f.all.filter(v => v.kind === 'audio').map(v => ({ id: v.id, lang: v.lang, codec: v.codec, picked: t === v }));
    let ctx;
    decode ||= b => (ctx ||= new OfflineAudioContext(1, 1, RATE)).decodeAudioData(b);
    const filters = new Map();
    async function render(group, a, out) {
      const begin = group[0], last = group.at(-1), origin = begin.time - begin.trim, end = last.time + last.dur;
      const u = Math.max(0, Math.round(begin.time * RATE) - a), v = Math.min(out.length, Math.round(end * RATE) - a);
      if (v <= u) return;
      const data = wrap ? ogg(t, group) : join(group.map(x => {
        if (!aac) return x.data;
        const b = zeros(x.data.length + 7); adtsHead(b, 0, x.data.length, aac); b.set(x.data, 7);
        return b;
      }));
      let rate = t.rate, samples, loss = 0;
      if (raw) samples = pcm(t, data);
      else {
        let decoded;
        try { decoded = await decode(data.buffer); } catch { throw error('codec', t.raw); }
        rate = decoded.sampleRate;
        samples = mono(decoded, 20);
        if (aac || mp) loss = leadingLoss(Math.round((end - origin) * rate), samples.length, rate, t.core, mp ? 'mp3' : 'aac');
      }
      if (!filters.has(rate)) filters.set(rate, resampler(rate));
      filters.get(rate).put(samples, ((a + u) / RATE - origin) * rate - loss, out.subarray(u, v));
    }
    async function* frames(start, signal) {
      const r = cursor(f, signal);
      let last;
      for (let c = await locate(f, r, start, t); c; c = await after(f, r, c)) {
        for await (const x of packets(f, r, c, v => v === t)) {
          if (last) {
            if (!last.dur) last.dur = x.time - last.time;
            const at = last.time + last.dur;
            if (Math.abs(at - x.time) < f.scale * 1.5) x.time = at;
            if (at > start) yield last;
          }
          x.data = x.data.slice();
          last = x;
        }
      }
      if (last) { last.dur ||= Math.min(0.1, f.sec - last.time); yield last; }
    }
    const rewind = Math.max(t.preroll, mp ? 1.2 : 0.3);
    return { kind: 'mkv', codec: t.codec, tracks, sec: f.sec, async *pieces(options) {
      const iter = frames(Math.max(0, (options?.from || 0) - rewind), options?.signal), queue = [];
      let done = false;
      async function fill(a, out) {
        for (let i = 0; i < out.length; i += RATE * 6) {
          const dest = out.subarray(i, i + RATE * 6), from = (a + i) / RATE, to = from + dest.length / RATE;
          while (queue.length && queue[0].time + queue[0].dur < from - rewind) queue.shift();
          while (!done && (!queue.length || queue.at(-1).time < to + 0.1)) {
            const next = await iter.next();
            if (next.done) done = true;
            else if (next.value.time + next.value.dur >= from - rewind) queue.push(next.value);
            check(queue.length <= 32768);
          }
          let group = [], size = 0;
          for (const x of queue) {
            const prev = group.at(-1);
            if (prev && (Math.abs(prev.time + prev.dur - x.time) > 0.002 || size > 12 * MB)) {
              await render(group, a + i, dest); group = []; size = 0;
            }
            size += x.data.length; group.push(x);
          }
          if (group.length) await render(group, a + i, dest);
        }
      }
      try { yield* sound('mkv', t.codec, tracks, 0, Math.round(f.sec * RATE), fill).pieces(options); }
      finally { queue.length = 0; await iter.return(); }
    } };
  }
})(globalThis.Zeile = globalThis.Zeile || {});
