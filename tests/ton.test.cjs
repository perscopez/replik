const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Z } = require('./helpers.cjs');
require('../extension/lib/ton.js');

const cat = (...x) => Buffer.concat(x.flat());
const text = s => Buffer.from(s);
const zeros = n => Buffer.alloc(n);
const byte = (...n) => Buffer.from(n);
const u16 = n => { const b = zeros(2); b.writeUInt16BE(n); return b; };
const u32 = n => { const b = zeros(4); b.writeUInt32BE(n >>> 0); return b; };
const u64 = n => { const b = zeros(8); b.writeBigUInt64BE(BigInt(n)); return b; };
const le16 = n => { const b = zeros(2); b.writeUInt16LE(n); return b; };
const le32 = n => { const b = zeros(4); b.writeUInt32LE(n >>> 0); return b; };
const le64 = n => { const b = zeros(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const box = (type, ...bits) => { const b = cat(...bits); return cat(u32(b.length + 8), text(type), b); };
const full = (type, ...args) => box(type, u32(0), ...args);
const array = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const asFile = (b, name = 'false-name.mp3') => ({
  name, size: b.length, type: 'video/webm', slice(a, z) { return { arrayBuffer: async () => array(b.subarray(a, z)) }; }
});
const duration = (rate, n) => cat(zeros(8), u32(rate), u32(n));
const lang = s => u16([...s].reduce((v, c) => (v << 5) | (c.charCodeAt(0) - 96), 0));
const bits = (...items) => {
  let str = items.map(([n, len]) => n.toString(2).padStart(len, '0')).join('');
  str = str.padEnd(Math.ceil(str.length / 8) * 8, '0');
  return Buffer.from(str.match(/.{8}/g).map(s => parseInt(s, 2)));
};
const lc = bits([2, 5], [8, 4], [1, 4], [0, 3]);
const desc = (type, ...data) => { const b = cat(...data); return cat(byte(type, b.length), b); };
function stsd({ config = lc, wave = 0, codec = 'mp4a', oti = 0x40 } = {}) {
  const es = full('esds', desc(3, u16(1), byte(0), desc(4, byte(oti), zeros(12), desc(5, config)), desc(6, byte(2))));
  const sample = zeros(wave === 1 ? 44 : wave === 2 ? 64 : 28);
  sample.writeUInt16BE(wave, 8);
  sample.writeUInt16BE(1, 16);
  sample.writeUInt32BE(16000 << 16, 24);
  if (wave === 2) sample.writeUInt32BE(72, 28);
  return full('stsd', u32(1), box(codec, sample, wave ? box('wave', es, box('\0\0\0\0')) : es));
}
function track({ id = 1, language = 'deu', enabled = true, ext, count = 0, rate = 16000, tick = 1024,
  offset = 0, co64 = false, compressed = false, edit, bad, size = 2, ...format } = {}) {
  const n = u32(count ? 1 : 0);
  const stbl = box('stbl', stsd(format),
    full('stts', n, count ? cat(u32(count), u32(tick)) : zeros(0)),
    full('stsc', n, count ? cat(u32(1), u32(count), u32(1)) : zeros(0)),
    compressed ? full('stz2', byte(0, 0, 0, 4), u32(count + (bad ? 2 : 0)), Buffer.alloc(Math.ceil(count / 2), size * 17)) :
      full('stsz', u32(bad ? 0 : size), u32(count)),
    co64 ? full('co64', n, count ? u64(offset) : zeros(0)) : full('stco', n, count ? u32(offset) : zeros(0)));
  return box('trak', box('tkhd', u32(enabled ? 1 : 0), zeros(8), u32(id)),
    box('mdia', full('mdhd', duration(rate, count * tick), lang(language), zeros(2)),
      ...(ext ? [full('elng', text(ext + '\0'))] : []),
      full('hdlr', zeros(4), text('soun')), box('minf', stbl)),
    ...(edit ? [box('edts', full('elst', u32(edit.length), ...edit.map(([len, time]) => cat(u32(len), u32(time), u32(65536)))))] : []));
}
const ftyp = box('ftyp', text('isom'), zeros(4)), movie = (...tracks) => box('moov', full('mvhd', duration(1000, 60000)), ...tracks);
const media = (n, value = i => i) => cat(Array.from({ length: n }, (_, i) => u16(value(i))));
function classic({ count = 50, late = false, two = false, ...opts } = {}) {
  const en = two ? media(count, () => 180) : zeros(0);
  const make = at => movie(
    ...(two ? [track({ id: 7, language: 'eng', count, offset: at })] : []),
    track({ count, offset: at + en.length, ...opts }));
  const at = ftyp.length + (late ? 0 : make(0).length) + 8;
  const mdat = box('mdat', en, media(count));
  return late ? cat(ftyp, mdat, make(at)) : cat(ftyp, make(at), mdat);
}
const makeAudio = (samples, rate = 16000, more = []) => ({
  sampleRate: rate, length: samples.length, numberOfChannels: 1 + more.length, getChannelData: i => [samples, ...more][i]
});
function fake({ delay = 0, frequency = 16000, index = 8, tail = 0, head = 7 } = {}) {
  return async b => {
    const d = Buffer.from(b), frames = [];
    for (let p = 0; p < d.length;) {
      assert.equal(d[p], 255);
      assert.equal((d[p + 2] >> 2) & 15, index);
      assert.equal((d[p + 2] >> 6) + 1, 2);
      const n = ((d[p + 3] & 3) << 11) | d[p + 4] << 3 | d[p + 5] >> 5;
      assert.equal(n, head + 2);
      frames.push(d.readUInt16BE(p + head));
      p += n;
    }
    const mult = frequency / 16000, a = new Float32Array(frames.length * 1024 * mult);
    frames.forEach((x, i) => a.fill((x + 40) / 1024, i * 1024 * mult, (i + 1) * 1024 * mult));
    return makeAudio(a.subarray(delay * mult, a.length - tail * mult), frequency);
  };
}
const pieces = async (sound, opts) => { const a = []; for await (const p of sound.pieces(opts)) a.push(p); return a; };
function join(out, first, end) {
  let pos = first;
  for (const p of out) { assert.equal(p.t, pos / 16000); assert.equal(p.sec, p.pcm.length / 16000); pos += p.pcm.length; }
  assert.equal(pos, end);
  const samples = new Int16Array(pos - first);
  let n = 0;
  for (const p of out) { samples.set(p.pcm, n); n += p.pcm.length; }
  return samples;
}
function expectedFrames(samples, from = 0, delay = 0, tail = Infinity) {
  for (let i = 0; i < samples.length; i += 11) {
    const k = from + i, v = k < delay || k >= tail ? 0 : (Math.floor(k / 1024) + 40) * 32;
    assert.equal(samples[i], v, 'absolute sample ' + k);
  }
}
test('MP4 first/last moov, co64, stz2 and a leading edit with trimmed media', async () => {
  for (const late of [false, true]) {
    const b = classic({ late, co64: late, compressed: late, edit: [[700, -1], [2800, 2048]] });
    const snd = await Z.openSound(asFile(b), { decode: fake() });
    assert.equal(snd.kind, 'mp4'); assert.equal(snd.codec, 'mp4a'); assert.equal(snd.sec, 3.5);
    expectedFrames(join(await pieces(snd, { min: 0.4, max: 0.6 }), 11200, 56000), 2048);
    expectedFrames(join(await pieces(snd, { from: 1.125, min: 0.4, max: 0.6 }), 18000, 56000), 8848);
  }
});
test('selects German by mdhd or extended language and reports all audio tracks', async () => {
  for (const [language, ext] of [['ger', undefined], ['und', 'de-DE']]) {
    const b = classic({ two: true, language, ext });
    const snd = await Z.openSound(asFile(b), { decode: fake() });
    assert.deepEqual(snd.tracks, [{ id: 7, lang: 'eng', codec: 'mp4a', picked: false },
      { id: 1, lang: ext || language, codec: 'mp4a', picked: true }]);
    assert.equal((await pieces(snd))[0].pcm[0], 40 * 32);
    const en = await Z.openSound(asFile(b), { lang: 'en', decode: fake() });
    assert.equal((await pieces(en))[0].pcm[0], 220 * 32);
  }
  const fallback = await Z.openSound(asFile(classic({ two: true, language: 'ita', enabled: false })), { decode: fake() });
  assert.equal(fallback.tracks[0].picked, true);
});
test('fragment defaults, signed data offset, tfdt v1, and a gap on the timeline', async () => {
  const init = movie(track(), box('mvex', full('trex', u32(1), u32(1), u32(1024), u32(2), u32(0))));
  const frag = (t, first, count, absolute) => {
    const make = (off, base) => box('moof', box('traf',
      absolute === undefined ? box('tfhd', u32(0x20000), u32(1)) : box('tfhd', u32(1), u32(1), u64(base)),
      box('tfdt', u32(1 << 24), u64(t)), box('trun', u32(1), u32(count), u32(off))));
    const rel = make(0, 0).length + 8;
    return cat(absolute === undefined ? make(rel) : make(-16, absolute + rel + 16), box('mdat', media(count, i => i + first)));
  };
  const part = cat(ftyp, init, frag(8192, 0, 20));
  const snd = await Z.openSound(asFile(cat(part, frag(8192 + 24 * 1024, 24, 15, part.length))), { decode: fake() });
  const pcm = join(await pieces(snd, { min: 0.4, max: 0.6 }), 8192, 8192 + 39 * 1024);
  expectedFrames(pcm.subarray(0, 20 * 1024));
  assert.ok(pcm.subarray(20 * 1024, 24 * 1024).every(x => x === 0));
  expectedFrames(pcm.subarray(24 * 1024), 24 * 1024);
});
test('QuickTime wave entries, explicit HE/PS and implicit SBR keep the AAC core in ADTS', async () => {
  const profiles = [
    bits([5, 5], [8, 4], [1, 4], [5, 4], [2, 5], [0, 3]),
    bits([29, 5], [8, 4], [1, 4], [5, 4], [2, 5], [0, 3]),
    cat(lc, bits([0x2b7, 11], [5, 5], [1, 1], [5, 4]))
  ];
  for (let i = 0; i < profiles.length; i++) {
    const snd = await Z.openSound(asFile(classic({ wave: i === 0 ? 1 : 2, config: profiles[i] })), { decode: fake({ frequency: 32000 }) });
    const p = join(await pieces(snd, { min: 0.3, max: 0.5 }), 0, 50 * 1024);
    for (let j = 0; j < 50; j++) assert.equal(p[j * 1024 + 512], (j + 40) * 32);
  }
});
test('an AAC decoder trimming 2112 samples does not shift later runs', async () => {
  const snd = await Z.openSound(asFile(classic({ count: 201 })), { decode: fake({ delay: 2112 }) });
  const p = join(await pieces(snd, { min: 0.42, max: 0.7 }), 0, 201 * 1024);
  expectedFrames(p, 0, 2112);
  const seek = join(await pieces(snd, { from: 1.234, min: 0.42, max: 0.7 }), 19744, 201 * 1024);
  expectedFrames(seek, 19744);
});
test('unexplained short decodes keep their start and do not shift timestamps', async () => {
  const snd = await Z.openSound(asFile(classic()), { decode: fake({ tail: 441 }) });
  const p = join(await pieces(snd, { min: 0.4, max: 0.6 }), 0, 50 * 1024);
  expectedFrames(p, 0, 0, p.length - 441);
});
test('rejects damaged tables, unknown and unsupported formats, and missing tracks', async () => {
  const cases = [
    [asFile(classic({ bad: true })), 'broken'],
    [asFile(classic({ compressed: true, bad: true, count: 51 })), 'broken'],
    [asFile(classic({ codec: 'alac' })), 'codec', 'alac'],
    [asFile(cat(ftyp, movie())), 'none'],
    [asFile(text('no match at all')), 'format'],
    [{ ...asFile(text('OggS'.padEnd(64, '0'))), size: 61 * 1024 * 1024 }, 'big']
  ];
  for (const [b, why, codec] of cases) await assert.rejects(Z.openSound(b, { decode: fake() }), e =>
    e instanceof Error && e.why === why && e.codec === codec);
  const snd = await Z.openSound(asFile(classic().subarray(0, classic().length - 9)), { decode: fake() });
  expectedFrames(join(await pieces(snd), 0, 45 * 1024));
});
test('ADTS and MPEG audio work without names; MP3 skips ID3v2 and Xing and decodes with preroll', async () => {
  const frame = i => cat(byte(255, 241, 96, 64, 1, 63, 252), u16(i));
  const raw = cat(Array.from({ length: 120 }, (_, i) => frame(i)), frame(0).subarray(0, 8));
  const aac = await Z.openSound(asFile(raw, 'mystery'), { decode: fake() });
  assert.equal(aac.kind, 'aac');
  expectedFrames(join(await pieces(aac, { min: 0.6, max: 1 }), 0, 120 * 1024));

  const mpFrame = i => {
    const f = zeros(417); f.set(byte(255, 251, 144, 0)); f.writeUInt16BE(i, 4);
    if (i === 0) f.write('Xing', 36);
    return f;
  };
  const id3 = cat(text('ID3'), byte(4, 0, 0, 0, 0, 0, 7), zeros(7));
  const mp = cat(id3, Array.from({ length: 250 }, (_, i) => mpFrame(i)), text('TAG'), zeros(125));
  const seen = [];
  const mpFake = async b => {
    const buf = Buffer.from(b), pcm = new Float32Array(buf.length / 417 * 1152);
    seen.push(buf.readUInt16BE(4));
    for (let p = 0; p < buf.length; p += 417) {
      const i = p / 417 * 1152, x = buf.readUInt16BE(p + 4);
      assert.ok(x > 0);
      pcm.fill(x / 1024, i, i + 1152);
    }
    return makeAudio(pcm, 44100);
  };
  const sound = await Z.openSound(asFile(mp, 'audio.wav'), { decode: mpFake });
  assert.equal(sound.kind, 'mp3'); assert.equal(sound.sec, Math.round(249 * 1152 / 44100 * 16000) / 16000);
  const p = join(await pieces(sound, { min: 0.8, max: 1.1 }), 0, sound.sec * 16000);
  assert.equal(seen[0], 1); assert.ok(seen[seen.length - 1] < 210);
  for (let i = 0; i < 249; i++) assert.equal(p[Math.round((i * 1152 + 576) * 16000 / 44100)], (i + 1) * 32);

  for (const oti of [0x69, 0x6b]) {
    const count = 30, make = offset => movie(track({ count, tick: 1152, rate: 44100, size: 417, offset, oti }));
    const b = cat(ftyp, make(ftyp.length + make(0).length + 8),
      box('mdat', Array.from({ length: count }, (_, i) => mpFrame(i + 1))));
    const wrapped = await Z.openSound(asFile(b), { decode: mpFake });
    const s = (await pieces(wrapped))[0];
    assert.equal(s.pcm[200], 32);
  }
});

function waveChunk(id, b, fakeSize = b.length) {
  return cat(text(id), le32(fakeSize), b, zeros(b.length & 1));
}
function waveFormat(bits, rate = 16000, channels = 1, code = 1, ext = false) {
  const align = channels * bits / 8;
  return waveChunk('fmt ', cat(le16(ext ? 65534 : code), le16(channels), le32(rate), le32(rate * align), le16(align), le16(bits),
    ext ? cat(le16(22), le16(bits), le32(0), le32(code), byte(0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113)) : zeros(0)));
}
function waveFile(data, fmt, rf = false) {
  const chunk = waveChunk('data', data, rf ? -1 : data.length);
  const junk = waveChunk('JUNK', byte(7));
  const body = cat(text('WAVE'),
    rf ? waveChunk('ds64', cat(le64(4 + 36 + fmt.length + junk.length + chunk.length), le64(data.length), le64(0), le32(0))) : zeros(0),
    junk, fmt, chunk);
  return cat(text(rf ? 'RF64' : 'RIFF'), le32(rf ? -1 : body.length), body);
}
test('WAV PCM 8/16/24/32, float and extensible, including RF64 and stereo downmix', async () => {
  for (const [bits, sample, code, ext, rf] of [
    [8, byte(192), 1, false, false], [16, le16(16384), 1, false, false], [24, byte(0, 0, 64), 1, true, true],
    [32, le32(0x40000000), 1, false, false], [32, le32(0x3f000000), 3, true, false]
  ]) {
    const data = Buffer.alloc(10000 * sample.length).fill(sample);
    const snd = await Z.openSound(asFile(waveFile(data, waveFormat(bits, 16000, 2, code, ext), rf)), { decode: () => assert.fail('no decode for WAV') });
    assert.equal(snd.kind, 'wav');
    const p = join(await pieces(snd), 0, 5000);
    assert.ok(p.every(x => x === 16384));
  }
  const stereo = Buffer.alloc(16000 * 4).fill(cat(le16(20000), le16(-12000 & 65535)));
  const snd = await Z.openSound(asFile(waveFile(stereo, waveFormat(16, 16000, 2))));
  assert.equal((await pieces(snd))[0].pcm[600], 4000);
});
test('cut favors the latest quiet window and flags silent pieces', async () => {
  const a = Buffer.alloc(6 * 16000 * 2);
  for (let i = 0; i < 6 * 16000; i++) if (i < 1.6 * 16000 || (i >= 2.6 * 16000 && i < 3 * 16000)) a.writeInt16LE(14000, i * 2);
  const snd = await Z.openSound(asFile(waveFile(a, waveFormat(16))));
  const p = await pieces(snd, { min: 1, max: 3 });
  assert.ok(p[0].sec >= 2.48 && p[0].sec <= 2.51, p[0].sec);
  assert.deepEqual(p.map(x => x.quiet), [false, false, true]);
  join(p, 0, 6 * 16000);
});
test('high-band tones are filtered before downsampling, and fallback decodes once', async () => {
  const x = new Float32Array(48000), y = new Float32Array(48000);
  for (let i = 0; i < x.length; i++) { x[i] = Math.sin(i * Math.PI / 2); y[i] = x[i] / 2; }
  let calls = 0;
  const snd = await Z.openSound(asFile(text('fLaC')), { decode: () => { calls++; return makeAudio(x, 48000, [y]); } });
  const pcm = (await pieces(snd))[0].pcm.subarray(200, 15800);
  assert.equal(calls, 1); assert.ok(pcm.every(v => Math.abs(v) < 12));
});
test('a film language probe does not decode or retain an audio reader', async () => {
  const decode = () => assert.fail('language probe must not decode');
  const fallback = await Z.openSound(asFile(text('fLaC')), { probe: true, decode });
  assert.deepEqual(fallback.tracks, [{ id: 1, lang: 'und', codec: 'flac', picked: true }]);
  assert.equal(fallback.pieces, undefined);
  const iso = await Z.openSound(asFile(classic({ two: true, language: 'ger' })), { probe: true, lang: 'de', decode });
  assert.equal(iso.tracks.find(t => t.picked).lang, 'ger');
  assert.equal(iso.pieces, undefined);
});
test('pcm64 round-trips one, two and sixty seconds worth of samples in little endian', () => {
  for (const n of [1, 2, 960000]) {
    const a = new Int16Array(n);
    const expected = Buffer.alloc(n * 2);
    for (let i = 0; i < n; i++) { a[i] = i * 14567 - 32768; expected.writeInt16LE(a[i], i * 2); }
    assert.deepEqual(Buffer.from(Z.pcm64(a), 'base64'), expected);
  }
});
test('3 GB sparse movie only reads metadata and a piece, even with a 64-bit mdat and a late moov', async t => {
  const size = 3 * 1024 ** 3, begin = ftyp.length + 16, count = 1000;
  const m = movie(track({ count, co64: true, offset: size - count * 2 }));
  const at = size - count * 2;
  const files = [[0, ftyp], [ftyp.length, cat(u32(1), text('mdat'), u64(size - ftyp.length))],
    [at, media(count)], [size, m]];
  let read = 0;
  const sparse = { size: size + m.length, slice(a, b) {
    read += b - a; assert.ok(read < 3 * 1024 * 1024);
    const r = Buffer.alloc(b - a);
    for (const [t, buf] of files) {
      const lo = Math.max(a, t), hi = Math.min(b, t + buf.length);
      if (hi > lo) buf.copy(r, lo - a, lo - t, hi - t);
    }
    return { arrayBuffer: async () => array(r) };
  } };
  assert.ok(begin < at);
  const snd = await Z.openSound(sparse, { decode: fake() });
  const gen = snd.pieces();
  const first = await gen.next();
  assert.equal(first.value.t, 0);
  assert.ok(first.value.sec >= 10 && first.value.sec <= 24);
  assert.ok(read < 1400, 'only reads bounded media near the first piece: ' + read);
  t.diagnostic('Read before first piece: ' + read + ' bytes');
  await gen.return();
});

test('afconvert: AAC over 65 seconds keeps original tone positions', { skip: !fs.existsSync('/usr/bin/afconvert') }, async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zeile-ton-'));
  const src = path.join(dir, 'source.wav'), m4a = path.join(dir, 'movie.m4a');
  const rate = 44100, duration = 65.25, starts = [0.30, 9.6, 17.32, 26.3, 34.98, 48.11, 56.93, 64.5];
  const convert = (...args) => execFileSync('/usr/bin/afconvert', args, { stdio: 'pipe', timeout: 5000 });
  let fd, jobs = 0;
  try {
    const raw = zeros(Math.round(duration * rate) * 2);
    for (const t of starts) {
      const start = Math.round(t * rate), len = Math.round(0.35 * rate);
      for (let i = 0; i < len; i++) raw.writeInt16LE(Math.round(Math.sin(i * 2 * Math.PI * 731 / rate) * 18000), (start + i) * 2);
    }
    fs.writeFileSync(src, waveFile(raw, waveFormat(16, rate)));
    convert(src, m4a, '-f', 'm4af', '-d', 'aac', '-b', '64000');
    fd = fs.openSync(m4a, 'r');
    const file = { size: fs.fstatSync(fd).size, slice(a, b) {
      const bytes = zeros(b - a);
      assert.equal(fs.readSync(fd, bytes, 0, bytes.length, a), bytes.length);
      return { arrayBuffer: async () => array(bytes) };
    } };
    const snd = await Z.openSound(file, { decode: async bytes => {
      const a = path.join(dir, 'run-' + jobs + '.aac'), w = path.join(dir, 'run-' + jobs++ + '.wav');
      fs.writeFileSync(a, Buffer.from(bytes));
      convert(a, w, '-f', 'WAVE', '-d', 'LEI16@16000');
      const wav = fs.readFileSync(w);
      for (let i = 12; i < wav.length - 8;) {
        const n = wav.readUInt32LE(i + 4), at = i + 8;
        if (wav.toString('ascii', i, i + 4) === 'data') {
          const x = new Float32Array(n / 2);
          for (let j = 0; j < x.length; j++) x[j] = wav.readInt16LE(at + j * 2) / 32768;
          return makeAudio(x);
        }
        i = at + n + (n & 1);
      }
      assert.fail('afconvert did not produce a data chunk');
    } });
    const out = await pieces(snd), pcm = join(out, 0, Math.round(snd.sec * 16000));
    assert.ok(out.length >= 3 && jobs >= 3);
    assert.ok(Math.abs(snd.sec - duration) < 0.03, 'duration: ' + snd.sec);
    const detected = [];
    let on = false;
    for (let i = 0; i + 80 <= pcm.length; i += 80) {
      let sum = 0;
      for (let j = 0; j < 80; j++) sum += pcm[i + j] ** 2;
      const active = sum / 80 > 2000 ** 2;
      if (active && !on) detected.push(i / 16000);
      on = active;
    }
    assert.equal(detected.length, starts.length, JSON.stringify(detected));
    const drift = detected.map((x, i) => Math.abs(x - starts[i]) * 1000);
    t.diagnostic('afconvert tone onset error: first ' + drift[0].toFixed(2) + ' ms, last ' +
      drift[drift.length - 1].toFixed(2) + ' ms, max ' + Math.max(...drift).toFixed(2) + ' ms');
    assert.ok(drift.every(x => x < 30), 'offset in ms: ' + drift.join(', '));
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/** An MP4 whose lines lie as ffmpeg writes them: a rest of two bytes between two lines, a last sample without a duration. */
function writtenFilm() {
  const line = (s, style = zeros(0)) => { const b = Buffer.isBuffer(s) ? s : text(s); return cat(u16(b.length), b, style); };
  const utf16 = s => cat(byte(0xfe, 0xff), Buffer.from(s, 'utf16le').swap16());
  const sets = [
    { id: 2, lang: 'eng', samples: [[line(''), 1000], [line('Good <i>evening</i>.', box('styl', zeros(14))), 2000], [line(''), 500], [line('Two\r\nrows'), 1500], [line(''), 0]] },
    { id: 3, lang: 'tur', forced: true, samples: [[line('{\\an8}İyi akşamlar'), 2000], [line(utf16('Çıkış')), 1000]], lead: 2500, skip: 500 },
    { id: 4, lang: 'deu', codec: 'wvtt', kind: 'subt', samples: [[box('vtte'), 1000], [box('vttc', box('payl', text('Guten Abend.'))), 1000]] },
    { id: 5, lang: 'eng', kind: 'text', codec: 'text', samples: [[line('Chapter 1'), 4000]] }
  ];
  const make = at => box('moov', full('mvhd', duration(600, 60000)),
    box('trak', box('tkhd', u32(1), zeros(8), u32(1)), box('tref', box('chap', u32(5))),
      box('mdia', full('mdhd', duration(16000, 0), lang('eng'), zeros(2)), full('hdlr', zeros(4), text('vide')), box('minf', box('stbl')))),
    ...sets.map(({ id, lang: l, forced, codec = 'tx3g', kind = 'sbtl', samples, lead, skip = 0 }) => {
      const start = at; for (const [b] of samples) at += b.length;
      return box('trak', box('tkhd', u32(1), zeros(8), u32(id)),
        ...(lead ? [box('edts', full('elst', u32(2), u32(lead * 600 / 1000), u32(0xffffffff), u32(65536), u32(1800), u32(skip), u32(65536)))] : []),
        box('mdia', full('mdhd', duration(1000, 60000), lang(l), zeros(2)), full('hdlr', zeros(4), text(kind)),
          box('minf', box('stbl', full('stsd', u32(1), box(codec, zeros(8), u32(forced ? 0x80000000 : 0), zeros(26))),
            full('stts', u32(samples.length), ...samples.map(([, d]) => cat(u32(1), u32(d)))),
            full('stsc', u32(1), cat(u32(1), u32(samples.length), u32(1))),
            full('stsz', u32(0), u32(samples.length), ...samples.map(([b]) => u32(b.length))), full('stco', u32(1), u32(start))))));
    }));
  const at = ftyp.length + make(0).length + 8;
  return cat(ftyp, make(at), box('mdat', ...sets.flatMap(s => s.samples.map(([b]) => b))));
}
test('An MP4 gives its written subtitles: rests, markup, UTF-16, late starts, forced lines; chapters stay out', async () => {
  const film = await Z.openText(asFile(writtenFilm()));
  assert.deepEqual(film.tracks.map(t => [t.id, t.lang, t.forced]), [[2, 'en', false], [3, 'tr', true], [4, 'de', false]]);
  assert.deepEqual(await film.lines(2), [[1, 3, 'Good evening.'], [3.5, 5, 'Two\nrows']]);
  assert.deepEqual(await film.lines(3), [[2, 4, 'İyi akşamlar'], [4, 5, 'Çıkış']]);
  assert.deepEqual(await film.lines(4), [[1, 2, 'Guten Abend.']]);
  const stop = new AbortController(); stop.abort();
  await assert.rejects(film.lines(2, { signal: stop.signal }), { name: 'AbortError' });
});
test('A film without written subtitles, or one that is no MP4, offers none', async () => {
  assert.deepEqual((await Z.openText(asFile(classic()))).tracks, []);
  await assert.rejects(Z.openText(asFile(text('no film at all, only words'))));
});
