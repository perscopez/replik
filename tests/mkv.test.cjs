const { test } = require('node:test'), assert = require('node:assert/strict');
const { deflateSync } = require('node:zlib'), { execFileSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const { Z } = require('./helpers.cjs');
require('../extension/lib/ton.js');
require('../extension/lib/mkv.js');

const cat = (...xs) => Buffer.concat(xs.flat().map(x => typeof x === 'string' ? Buffer.from(x) : x));
const byte = (...xs) => Buffer.from(xs);
const num = (n, width = Math.max(1, Math.ceil(Math.log2(n + 1) / 8))) => {
  const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b.subarray(8 - width);
};
const float = n => { const b = Buffer.alloc(8); b.writeDoubleBE(n); return b; };
const size = n => {
  let i = 1;
  while (n >= 2 ** (7 * i) - 1) i++;
  return num(n + 2 ** (7 * i), i);
};
const el = (k, ...parts) => { const b = cat(...parts); return cat(num(k), size(b.length), b); };
const value = (k, n) => el(k, num(n));
const open = (k, ...xs) => cat(num(k), byte(255), ...xs);
const head = (type = 'matroska') => el(0x1a45dfa3, el(0x4282, type));
const info = (sec = 4, scale = 1000000) => el(0x1549a966, el(0x7ba9, 'Film'), value(0x2ad7b1, scale), el(0x4489, float(sec * 1e9 / scale)));
const entry = (id, kind, raw, ...rest) => el(0xae, value(0xd7, id), value(0x83, kind), el(0x86, raw), ...rest);
const avc = (...xs) => entry(1, 1, 'V_MPEG4/ISO/AVC', el(0x63a2, byte(1, 100, 0, 40, 255)),
  el(0xe0, value(0xb0, 1920), value(0xba, 1080), ...xs), value(0x23e383, 40000000));
const audio = (id, raw, ...xs) => entry(id, 2, raw, el(0xe1, el(0xb5, float(16000)), value(0x9f, 1), value(0x6264, 16)), ...xs);
const text = (id, raw = 'S_TEXT/UTF8', ...xs) => entry(id, 17, raw, ...xs);
const tracks = (...xs) => el(0x1654ae6b, ...xs);
const block = (id, time, data, flags = 128) => cat(size(id), byte(time >> 8, time, flags), data);
const simple = (...xs) => el(0xa3, block(...xs));
const nal = text => cat(num(text.length, 4), text);
const group = (id, time, data, dur, ...xs) => el(0xa0, el(0xa1, block(id, time, data)), value(0x9b, dur), ...xs);
const cluster = (time, ...xs) => el(0x1f43b675, value(0xe7, time), ...xs);
const mkv = (...xs) => cat(head(), open(0x18538067, ...xs));
const enc = (algo, data = byte()) => el(0x6d80, el(0x6240, el(0x5034, value(0x4254, algo), el(0x4255, data))));
const can = () => true;
const film = b => Z.openMkv(new Blob([b]), { can });
const seek = (id, offset) => el(0x114d9b74, el(0x4dbb, value(0x53ab, id), el(0x53ac, num(offset, 8))));
const wait = ms => new Promise(ok => setTimeout(ok, ms));

test('track order, flags, language precedence, webm and unsupported tracks', async () => {
  const t = tracks(avc(), audio(2, 'A_AAC', el(0x22b59c, 'ger'), value(0x88, 0), value(0x55af, 1)),
    audio(3, 'A_TRUEHD', el(0x22b59c, 'tur')), text(4, 'S_TEXT/ASS', el(0x22b59c, 'deu'), el(0x22b59d, 'hi-IN'),
      value(0x55aa, 1), value(0x55ab, 1), el(0x536e, 'Words')),
    text(5, 'S_HDMV/PGS'), text(6, 'S_TEXT/UTF8', enc(1)),
    text(7, 'S_TEXT/UTF8', el(0x6d80, el(0x6240, el(0x5035)))));
  const f = await film(cat(head('webm'), el(0xec, 'test'), open(0x18538067, info(), t, cluster(0, simple(1, 0, 'x')))));
  assert.equal(f.type, 'webm'); assert.equal(f.title, 'Film'); assert.equal(f.sec, 4);
  assert.deepEqual(f.tracks.map(x => x.lang), ['en', 'de', 'tr', 'hi', 'en', 'en', 'en']);
  assert.deepEqual(f.tracks.map(x => x.can), [true, true, false, true, false, false, false]);
  assert.equal(f.tracks[0].codec, 'avc1.640028'); assert.equal(f.tracks[0].fps, 25);
  assert.equal(f.tracks[1].codec, 'mp4a.40.2');
  assert.ok(!f.tracks[1].default && f.tracks[1].commentary);
  assert.ok(f.tracks[3].forced && f.tracks[3].hearing && f.tracks[3].name === 'Words');
  assert.throws(() => f.sound(3), { why: 'codec', codec: 'A_TRUEHD' });
  await assert.rejects(f.lines(7), { why: 'codec' }); await assert.rejects(f.lines(15), { why: 'none' });
});

test('unknown clusters, signed relative timestamps, stripping, zlib, ASS drawings and VTT', async () => {
  const t = tracks(text(1, 'S_TEXT/UTF8', enc(3, '<i>')), text(2, 'S_TEXT/ASS', enc(0)), text(3, 'S_TEXT/WEBVTT'));
  const a = open(0x1f43b675, el(0xbf, Buffer.alloc(4)), value(0xe7, 100), group(1, -50, '{\\an8}Hallo</i>\\Ndu', 500),
    group(2, 100, deflateSync('1,0,Default,,0,0,0,,{\\p1}m 0 1 l 7 8'), 500));
  const b = cluster(1000, group(1, 0, 'Welt', 500), group(2, 0, deflateSync('2,0,Default,,0,0,0,,{\\b1}A,B\\NC'), 250),
    group(3, 0, '<v Anna><c.blue>Hi &amp; bye</c></v>', 500));
  const f = await film(mkv(info(4, 2000000), t, a, b)), calls = [];
  assert.deepEqual(await f.lines(1, { from: 2.1, on: (v, p) => calls.push([v, p]) }), [[0.1, 1.1, 'Hallo\ndu'], [2, 3, 'Welt']]);
  assert.equal(calls[0][0][0][0], 2); assert.equal(calls.at(-1)[1], 1);
  assert.deepEqual(await f.lines(2), [[2, 2.5, 'A,B\nC']]); assert.deepEqual(await f.lines(3), [[2, 3, 'Hi & bye']]);
  await assert.rejects(f.lines(1, { signal: AbortSignal.abort() }), { name: 'AbortError' });
});

test('Xiph, fixed and signed EBML lacing; raw and decoded sound pieces', async () => {
  const t = tracks(text(1, 'S_TEXT/UTF8', value(0x23e383, 100000000)), audio(2, 'A_PCM/INT/LIT'), audio(3, 'A_AAC'));
  const data = Buffer.alloc(3200); for (let i = 0; i < data.length; i += 2) data.writeInt16LE(-1234, i);
  const f = await film(mkv(info(0.1), t, cluster(0, simple(1, 0, cat(byte(1, 2), 'aab'), 2),
    simple(1, 200, cat(byte(1), 'cdee'), 4), simple(1, 400, cat(byte(2, 130, 190), 'ffghi'), 6),
    simple(2, 0, data), simple(3, 0, 'aac'), simple(3, 64, 'aac'))));
  assert.deepEqual((await f.lines(1)).map(x => x[2]), ['aa', 'b', 'cd', 'ee', 'ff', 'g', 'hi']);
  const pcm = f.sound(2);
  assert.equal(pcm.kind, 'mkv'); assert.equal(pcm.tracks[0].picked, true);
  const { value: piece } = await pcm.pieces({ from: 0.05 }).next();
  assert.equal(piece.t, 0.05); assert.equal(piece.pcm.length, 800); assert.ok(piece.pcm.every(x => x === -1234));
  const decode = async b => {
    assert.deepEqual([...new Uint8Array(b, 0, 2)], [255, 241]);
    return { sampleRate: 16000, length: 2048, numberOfChannels: 1, getChannelData: () => new Float32Array(2048).fill(0.5) };
  };
  const x = (await f.sound(3, { decode }).pieces().next()).value;
  assert.equal(x.pcm[600], 16384); assert.equal(x.quiet, false);
  await assert.rejects(f.sound(3, { decode: () => { throw Error(); } }).pieces().next(), { why: 'codec', codec: 'A_AAC' });
});

test('several SeekHeads, late Tracks and subtitle CueRelativePosition above 4 GiB, bounded slices', async () => {
  const pos = 2 ** 32 + 1200, header = cat(head(), num(0x18538067), byte(255)), body = group(1, 700, 'Sparse', 400);
  const t = tracks(text(1)), clock = value(0xe7, 0), skip = el(0xec, Buffer.alloc(500000));
  const c = el(0x1f43b675, clock, skip, body);
  const cues = el(0x1c53bb6b, el(0xbb, value(0xb3, 700), el(0xb7, value(0xf7, 1), value(0xf1, pos), value(0xf0, clock.length + skip.length))));
  const late = cat(t, cues), next = seek(0x1c53bb6b, pos + c.length + t.length);
  const prefix = cat(info(), seek(0x114d9b74, pos + c.length + late.length), seek(0x1654ae6b, pos + c.length));
  const bytes = pos - prefix.length - 9;
  const a = cat(header, prefix, num(0x1941a469), size(bytes)), b = cat(c, late, next);
  const off = header.length + pos, reads = [];
  const blob = { size: off + b.length, slice(p, q) {
    reads.push([p, q]); assert.ok(q - p <= 1048576);
    const out = Buffer.alloc(q - p);
    if (p < a.length) a.copy(out, 0, p, q);
    if (p >= off) b.copy(out, 0, p - off, q - off);
    return new Blob([out]);
  } };
  const f = await Z.openMkv(blob, { can }); reads.length = 0;
  const rows = await f.lines(1);
  assert.ok(Math.abs(rows[0][0] - 0.7) < 1e-6); assert.equal(rows[0][2], 'Sparse');
  assert.ok(reads.some(([p]) => p > 2 ** 32)); assert.ok(reads.every(([p, q]) => q - p < 65536));
});

test('invalid, unreadable, damaged and truncated files', async () => {
  await assert.rejects(film(byte(1, 2, 3)), { why: 'format' });
  await assert.rejects(film(mkv(info())), { why: 'broken' });
  await assert.rejects(Z.openMkv({ size: 1000, slice() { throw Error('removed'); } }), { why: 'gone' });
  const data = cat(head(), el(0x18538067, info(), tracks(text(1)), cluster(0, group(1, 0, 'a', 200)), byte(0, 0, 2),
    cluster(1000, group(1, 0, 'b', 200), group(1, 300, 'cut off', 200))));
  const f = await film(data.subarray(0, -6));
  assert.deepEqual(await f.lines(1), [[0, 0.2, 'a'], [1, 1.2, 'b']]);
});

const none = { length: 0 };
function fake(t, managed = false) {
  let latest, count = 0;
  class Source extends EventTarget {
    static isTypeSupported(type) { return type.startsWith('video/') || type.startsWith('audio/'); }
    constructor() {
      super(); latest = this; this.readyState = 'closed'; this.buffers = [];
      queueMicrotask(() => {
        this.readyState = 'open'; this.dispatchEvent(new Event('sourceopen'));
        if (managed) this.dispatchEvent(new Event('startstreaming'));
      });
    }
    addSourceBuffer(type) {
      const b = new EventTarget();
      b.type = type; b.parts = []; b.buffered = none;
      b.appendBuffer = data => {
        if (!count++) throw new DOMException('full', 'QuotaExceededError');
        b.parts.push(Buffer.from(data)); b.dispatchEvent(new Event('updateend'));
        if (!video.readyState) { video.readyState = 1; video.dispatchEvent(new Event('loadedmetadata')); }
      };
      this.buffers.push(b); return b;
    }
    removeSourceBuffer() {}
    endOfStream() { this.readyState = 'ended'; }
  }
  class Video extends EventTarget {
    paused = true; currentTime = 0; readyState = 0; playbackRate = 1.5; buffered = none;
    load() { this.readyState = 0; this.paused = true; this.currentTime = 0; }
    async play() { this.paused = false; }
    removeAttribute() { this.src = ''; }
  }
  const video = new Video(), name = managed ? 'ManagedMediaSource' : 'MediaSource';
  const prev = globalThis[name];
  globalThis[name] = Source;
  t.after(() => { if (prev == null) delete globalThis[name]; else globalThis[name] = prev; });
  t.mock.method(URL, 'createObjectURL', () => 'blob:test');
  t.mock.method(URL, 'revokeObjectURL', () => {});
  return { video, source: () => latest };
}
async function until(ok) {
  for (let i = 0; i < 100 && !ok(); i++) await wait(5);
  assert.ok(ok());
}
test('separate source buffers, init boxes, signed PTS offsets, voice, seek, stop, single failure', async t => {
  const { video, source } = fake(t), errors = [];
  const hdr = el(0x55b0, value(0x55bb, 9), value(0x55bc, 1000), el(0x55d0, el(0x55d1, float(0.7))));
  const f = await film(mkv(info(2.16), tracks(avc(hdr), audio(2, 'A_AAC', value(0x88, 0)), audio(3, 'A_AAC')),
    cluster(2000, simple(1, 0, nal('I')), simple(3, 0, 'A'), simple(2, 0, 'B'), simple(1, 80, nal('P'), 0),
      group(1, 40, nal('B'), 40, value(0xfb, 1)), simple(1, 120, nal('I')), simple(3, 64, 'A'), simple(2, 64, 'B'))));
  const run = f.play(video, { onerror: e => errors.push(e) });
  assert.equal(run.audio, 3); await run.ready; await until(() => source().readyState === 'ended');
  const [v, a] = source().buffers;
  assert.ok(v.type.includes('avc1.640028') && a.type.includes('mp4a.40.2'));
  for (const box of ['ftyp', 'moov', 'trak', 'mdhd', 'stsd', 'avcC', 'mvex', 'colr', 'clli', 'mdcv']) assert.ok(v.parts[0].includes(box), box);
  assert.ok(a.parts[0].includes('esds'));
  const frag = v.parts[1], p = frag.indexOf('trun'), off = frag.indexOf('tfdt');
  assert.equal(frag[p + 4], 1); assert.equal(frag.readBigUInt64BE(off + 8), 0n);
  assert.equal(frag.readUInt32BE(p + 8), 3); assert.equal(frag.readUInt32BE(p + 12), frag.indexOf('mdat') + 4);
  assert.deepEqual([0, 1, 2].map(i => frag.readInt32BE(p + 28 + i * 16)), [0, 40000, -40000]);
  assert.equal(v.parts[2].readBigUInt64BE(v.parts[2].indexOf('tfdt') + 8), 120000n);
  video.currentTime = 0.05; video.paused = false;
  await run.voice(2); assert.equal(run.audio, 2); assert.equal(video.currentTime, 0.05); assert.equal(video.paused, false);
  await assert.rejects(run.voice(88), { why: 'none' });
  await run.voice(null); assert.equal(source().buffers.length, 1);
  video.dispatchEvent(new Event('error')); video.dispatchEvent(new Event('error'));
  run.stop(); run.stop(); assert.deepEqual(errors.map(x => x.why), ['broken']);
  assert.equal(URL.revokeObjectURL.mock.callCount(), 3);
});
test('ManagedMediaSource, AC-3 stripping and unsupported video rejection', async t => {
  const { video, source } = fake(t, true);
  const f = await film(mkv(info(), tracks(avc(), audio(2, 'A_AC3', enc(3, byte(11, 119)))),
    cluster(0, simple(1, 0, nal('I')), simple(2, 0, byte(0, 0, 30, 64, 64)))));
  const run = f.play(video); await run.ready;
  assert.equal(video.disableRemotePlayback, true);
  assert.ok(source().buffers[1].parts[0].includes('dac3')); run.stop();
  const bad = await film(mkv(info(), tracks(entry(1, 1, 'V_UNSUPPORTED')), cluster(0, simple(1, 0, 'x'))));
  await assert.rejects(bad.play(video).ready, { why: 'codec', codec: 'V_UNSUPPORTED' });
});

test('zeroed AVC, invalid lengths and dependent samples cannot bridge a hole', async t => {
  const { video, source } = fake(t);
  const f = await film(mkv(info(11), tracks(avc()),
    cluster(0, simple(1, 0, nal('a')), simple(1, 40, nal('b'), 0),
      simple(1, 80, byte(0, 0, 0, 0, 1), 0), simple(1, 120, nal('discard'), 0)),
    Buffer.alloc(8192), cluster(5000, simple(1, 0, nal('c')), simple(1, 40, byte(0, 0, 0, 3, 1), 0)),
    cluster(10000, simple(1, 0, nal('d')))));
  assert.equal(await f.incomplete(), true);
  const run = f.play(video);
  await run.ready; await until(() => source().readyState === 'ended');
  const fragments = source().buffers[0].parts.slice(1);
  assert.deepEqual(fragments.map(b => b.readBigUInt64BE(b.indexOf('tfdt') + 8)), [0n, 5000000n, 10000000n]);
  assert.deepEqual(fragments.map(b => b.readUInt32BE(b.indexOf('trun') + 16)), [40000, 40000, 40000]);
  assert.ok(!cat(fragments).includes('discard'));
  run.stop();
});

const ffmpeg = '/opt/homebrew/bin/ffmpeg';
test('ffmpeg reads the repackaged AVC and AAC streams (no Cues or Duration)', { skip: !existsSync(ffmpeg) }, async t => {
  const { video, source } = fake(t);
  const input = execFileSync(ffmpeg, ['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=96x64:rate=24',
    '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '1', '-c:v', 'libx264', '-g', '12', '-bf', '2',
    '-c:a', 'aac', '-f', 'matroska', '-live', '1', 'pipe:1']);
  const f = await film(input);
  assert.ok(f.sec >= 0.95 && f.sec < 1.1);
  const run = f.play(video); await run.ready; await until(() => source().readyState === 'ended');
  assert.equal(source().buffers.length, 2);
  for (const b of source().buffers) {
    execFileSync(ffmpeg, ['-loglevel', 'error', '-xerror', '-i', 'pipe:0', '-f', 'null', '-'], { input: cat(b.parts) });
  }
  run.stop();
});

test('CodecDelay and DiscardPadding trim decoded PCM on the movie timeline', async () => {
  const b = Buffer.alloc(3200);
  for (let i = 0; i < 1600; i++) b.writeInt16LE(i, 2 * i);
  const t = audio(2, 'A_PCM/INT/LIT', value(0x56aa, 10000000), value(0x56bb, 80000000));
  const f = await film(mkv(info(0.1), tracks(t), cluster(0, group(2, 0, b, 100, el(0x75a2, num(10000000, 4))))));
  const { value: p } = await f.sound(2).pieces().next();
  assert.equal(p.pcm.length, 1600);
  assert.equal(p.pcm[0], 160); assert.equal(p.pcm[1279], 1439);
  assert.ok(p.pcm.slice(1280).every(x => !x));
});

test('a useless cue falls back to cluster scanning; continued reads can fail with gone', async () => {
  const c = cluster(0, group(1, 20, 'line', 200)), t = tracks(text(1)), i = info(), prefix = seek(0x1c53bb6b, 0);
  const p = prefix.length + i.length + t.length;
  const cues = el(0x1c53bb6b, el(0xbb, value(0xb3, 20), el(0xb7, value(0xf7, 1), value(0xf1, p + 5))));
  const b = mkv(seek(0x1c53bb6b, p + c.length), i, t, c, cues);
  let removed = false;
  const f = await Z.openMkv({ size: b.length, slice(a, z) {
    if (removed) throw Error('disk');
    return new Blob([b.subarray(a, z)]);
  } }, { can });
  assert.deepEqual(await f.lines(1), [[0.02, 0.22, 'line']]);
  removed = true;
  await assert.rejects(f.lines(1), { why: 'gone' });
});

test('explicit HE-AAC and HEVC in-band parameter sets are advertised to MediaSource', async () => {
  const config = Buffer.alloc(23); config[0] = 1; config[1] = 1; config[2] = 96; config[12] = 93; config[21] = 3;
  const v = entry(1, 1, 'V_MPEGH/ISO/HEVC', el(0x63a2, config), el(0xe0, value(0xb0, 320), value(0xba, 180)));
  const a = audio(2, 'A_AAC', el(0x63a2, byte(0x2b, 0x92, 0x08, 0)));
  const asked = [];
  const f = await Z.openMkv(new Blob([mkv(info(), tracks(v, a), cluster(0, simple(1, 0, byte(0, 0, 0, 2, 64, 1))))]),
    { can: type => { asked.push(type); return true; } });
  assert.equal(f.tracks[0].codec, 'hev1.1.6.L93');
  assert.deepEqual(asked, ['video/mp4; codecs="hev1.1.6.L93"', 'audio/mp4; codecs="mp4a.40.5"']);
});
