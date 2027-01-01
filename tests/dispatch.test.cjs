'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { background } = require('./world.cjs');
const tab = { url: 'https://film.example/watch', tab: { id: 8 } };

test('background grants web content only the player vocabulary', async () => {
  const b = background();
  assert.equal(await b.ask('ping', {}, tab), true);
  assert.ok((await b.ask('analyse', { lines: ['Ich stehe morgen früh auf.'] }, tab)).lines[0].length);
  for (const op of ['export', 'signOut', 'dropTexts', 'attachTab', 'constructor']) {
    await assert.rejects(b.ask(op, {}, tab), /Replik sayfasından/);
  }
  await assert.rejects(b.ask('export', {}, { ...tab, url: 'https://film.example/pages/home.html' }), /Replik sayfasından/);
  await assert.rejects(b.ask('export', {}, { url: 'ext:dict/home.html' }), /Replik sayfasından/);
  await assert.rejects(b.ask('analyse', { lines: [42] }, tab), /geçersiz/);
  await assert.rejects(b.ask('settings', { p: { scenes: false } }, tab), /geçersiz/);
  assert.equal((await b.ask('settings', { p: { tr: 'off' } }, tab)).tr, 'off');
  assert.equal((await b.ask('settings', { p: { trLang: 'fr' } }, tab)).trLang, 'fr');
  assert.equal(JSON.parse(await b.ask('export', {})).app, 'replik');
});

test('on-device German translation caches Turkish, English and French independently', async () => {
  const b = background({
    native(m) {
      if (m.op === 'translate' && m.from === 'de' && m.to === 'tr') return { ok: true, texts: m.texts.map(t => 'TR:' + t) };
      if (m.op === 'translate' && m.from === 'de' && m.to === 'en') return { ok: true, texts: m.texts.map(t => 'EN:' + t) };
      if (m.op === 'translate' && m.from === 'de' && m.to === 'fr') return { ok: true, texts: m.texts.map(t => 'FR:' + t) };
      return { ok: false, error: 'supported' };
    }
  });
  const lines = [{ h: 'h1', t: 'Guten Abend.' }];
  const rTr = await b.ask('translate', { vid: 'v1', from: 'de', to: 'tr', lines }, tab);
  const rEn = await b.ask('translate', { vid: 'v1', from: 'de', to: 'en', lines }, tab);
  const rFr = await b.ask('translate', { vid: 'v1', from: 'de', to: 'fr', lines }, tab);
  assert.deepEqual([rTr.tr.h1, rEn.tr.h1, rFr.tr.h1], ['TR:Guten Abend.', 'EN:Guten Abend.', 'FR:Guten Abend.']);
  assert.equal(b.told.length, 3);
  // Cached reads hit local storage without invoking native again
  const pEn = await b.ask('translate', { vid: 'v1', from: 'de', to: 'en', peek: true, lines }, tab);
  const pFr = await b.ask('translate', { vid: 'v1', from: 'de', to: 'fr', peek: true, lines }, tab);
  assert.deepEqual([pEn.tr.h1, pFr.tr.h1], ['EN:Guten Abend.', 'FR:Guten Abend.']);
  assert.equal(b.told.length, 3);
});

test('duplicate frame attachment joins one attempt and a failed attempt can retry', async () => {
  let scripts = 0, marked = false;
  const b = background({ scripting: {
    async executeScript(x) {
      if (x.files) { if (++scripts === 1) throw Error('temporary'); }
      else if (x.func.toString().includes('===')) return [{ result: marked }];
      else marked = true;
      return [];
    }
  } });
  assert.deepEqual(await Promise.all([b.ask('attach', {}, tab), b.ask('attach', {}, tab)]), [false, false]);
  assert.equal(scripts, 1);
  assert.deepEqual(await Promise.all([b.ask('attach', {}, tab), b.ask('attach', {}, tab)]), [true, true]);
  assert.equal(await b.ask('attach', {}, tab), true);
  assert.equal(scripts, 2);
});
