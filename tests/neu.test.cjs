const test = require('node:test'), assert = require('node:assert/strict');
const { Z, area } = require('./helpers.cjs');

// 3.3.0 wrote no version anywhere, so an update is told apart from a first start by what is already stored.
test('a fresh installation is never told what is new, also after the first word', async () => {
  const a = area(), S = Z.openStore(a);
  assert.equal(await S.news(), 'seen');
  await S.save({ w: 'Haus', cls: 'nn', tr: 'ev' });
  assert.equal(await S.news(), 'seen');
});

test('data from an older version makes the news due until it was opened or closed', async () => {
  for (const key of ['w:Haus|nn', 'q:abc', 'tx:metin:1', 'days:2026-12', 'vids', 'known']) {
    const a = area(); a.data[key] = {};
    assert.equal(await Z.openStore(a).news(), 'due', key);
    assert.equal(await Z.openStore(a).news(), 'due', key);             // still due after a restart
    assert.equal(await Z.openStore(a).news(true), 'seen', key);
    assert.equal(await Z.openStore(a).news(), 'seen', key);
  }
});

test('settings alone are not old data, and the old data stays as it was', async () => {
  const a = area(); a.data.settings = { theme: 'dark' };
  assert.equal(await Z.openStore(a).news(), 'seen');
  const b = area(); b.data.vids = { x: { at: 1 } }; b.data['w:Weg|nm'] = { w: 'Weg' };
  const before = JSON.stringify(b.data);
  await Z.openStore(b).news();
  const { news, ...rest } = b.data;
  assert.equal(news, 'due');
  assert.equal(JSON.stringify(rest), before);
});
