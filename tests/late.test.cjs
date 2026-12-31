'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { frame, sleep } = require('./world.cjs');

const cue = (s, text) => ({ startTime: s, endTime: s + 2, text });
/** a text track as browsers have them: switched off, it shows no cues */
const track = (language, cues, mode = 'disabled') => { const own = [...cues]; return { kind: 'subtitles', language, label: '', mode, own, get cues() { return this.mode === 'disabled' ? null : own; } }; };
const DE = [cue(1, 'Guten Morgen zusammen.'), cue(4, 'Wir fangen gleich an.'), cue(8, 'Das ist der dritte Satz.')];
const ops = { extSubs: () => ({ tracks: [] }), canTranslate: () => ({ ok: true }), translate: a => ({ tr: a.peek ? {} : Object.fromEntries(a.lines.map(l => [l.h, `<${a.to || 'tr'}> ${l.t}`])), native: !a.peek }) };

test('German subtitles the player adds later are taken, also a track that is still switched off', async () => {
  const textTracks = [], f = await frame({ ops, video: { textTracks } });
  try {
    await f.full('none');
    textTracks.push(track('de', DE));
    const m = await f.full('ok');
    assert.equal(m.units.length, 3); assert.equal(textTracks[0].mode, 'hidden');
  } finally { f.end(); }
  assert.equal(textTracks[0].mode, 'disabled');
});
test('a German track that comes later replaces a translation from English', async () => {
  const textTracks = [track('en', [cue(1, 'Good morning.'), cue(4, 'We are about to start.')])], f = await frame({ ops, video: { textTracks } });
  try {
    assert.equal((await f.full('ok')).from, 'en');
    textTracks.push(track('de', DE));
    const m = await f.until(() => { const m = f.last('full'); return m.status === 'ok' && !m.from && m; });
    assert.equal(m.units[0].t, 'Guten Morgen zusammen.');
  } finally { f.end(); }
});
test('subtitles that come piece by piece: the lines grow with them', async () => {
  const de = track('de', DE.slice(0, 2)), f = await frame({ ops, video: { textTracks: [de] } });
  try {
    assert.equal((await f.full('ok')).units.length, 2);
    de.own.push(...DE.slice(2));
    const m = await f.until(() => { const m = f.last('full'); return m.units.length === 3 && m; }, 9000);
    assert.equal(m.units[2].s, 8000);
  } finally { f.end(); }
});
test('and so does the translation of foreign ones', async () => {
  const en = track('en', [cue(1, 'Good morning.')]), f = await frame({ ops, video: { textTracks: [en] } });
  try {
    await f.full('ok'); await sleep(200);
    en.own.push(cue(5, 'We are about to start.'));
    await f.until(() => f.relayed.some(m => m.kind === 'lines' && m.units.some(u => u.t === '<de> We are about to start.')), 9000);
  } finally { f.end(); }
});
test('the site\'s own subtitles come back when Zeile closes, unless the viewer switched them off meanwhile', async () => {
  const de = track('de', DE, 'showing'), en = track('en', [cue(1, 'Good morning.')], 'showing'), f = await frame({ ops, video: { textTracks: [de, en] } });
  try {
    await f.full('ok'); assert.deepEqual([de.mode, en.mode], ['hidden', 'hidden']);
    en.mode = 'disabled';
    f.say({ kind: 'close' });
    assert.deepEqual([de.mode, en.mode], ['showing', 'disabled']);
  } finally { f.end(); }
});
