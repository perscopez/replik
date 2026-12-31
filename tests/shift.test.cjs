'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const Z = require('../extension/lib/captions.js');
const { frame, vtt } = require('./world.cjs');

const times = u => u.map(x => [x.s, x.e]);
test('moving lines there and back changes nothing, word times included', () => {
  const u = Z.units({ events: [{ tStartMs: 500, dDurationMs: 1400, segs: [{ utf8: 'Hallo.' }] }, { tStartMs: 2500, dDurationMs: 900, segs: [{ utf8: 'Wie geht es dir?' }] }] }, false);
  u[0].w = [[0, 6, 700]];
  const was = times(u);
  Z.shift(u, -2000); assert.deepEqual(times(u), [[0, 80], [500, 1400]]); assert.equal(u[0].w[0][2], 0);
  Z.shift(u, 1500); assert.deepEqual(times(u), [[2000, 3400], [4000, 4900]]); assert.equal(u[0].w[0][2], 2200);
  Z.shift(u, 0); assert.deepEqual(times(u), was); assert.equal(u[0].w[0][2], 700);
  Z.shift(u, 100, 1.04); assert.deepEqual(times(u), [[620, 2076], [2700, 3636]]);
});

test('−2 s and +2 s on the page: every line is where it was', async () => {
  const src = 'https://www.example.org/de.vtt', track = { kind: 'subtitles', srclang: 'de', label: 'de', src, getAttribute: () => src, track: null };
  const f = await frame({ speed: 40, video: { querySelectorAll: () => [track] }, ops: { translate: () => ({ tr: {}, native: true }) }, web: h => h === src ? new Response(vtt([[.5, 'Hallo.'], [4, 'Das ist ein ganzer Satz.'], [8, 'Und noch einer.']], 1.4)) : null });
  const was = times((await f.full('ok')).units);
  const at = async o => { await f.until(() => f.last('full').userOffset === o); return times(f.last('full').units); };
  f.say({ kind: 'nudge', d: -2 }); assert.deepEqual((await at(-2))[0], [0, 80]);
  f.say({ kind: 'nudge', d: 2 }); assert.deepEqual(await at(0), was);
  f.end();
});
