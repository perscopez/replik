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
  assert.equal(JSON.parse(await b.ask('export', {})).app, 'replik');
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
