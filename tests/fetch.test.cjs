'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { background, vtt } = require('./world.cjs');

const FILE = vtt([[1, 'Guten Tag.']]);
const get = (url, page, web = () => new Response(FILE)) => { const b = background({ web }); return b.ask('fetchSub', { url }, { url: page, tab: { id: 1 } }).then(r => ({ ...r, asked: b.asked }), e => ({ no: e.message, asked: b.asked })); };

test('addresses inside the viewer\'s own network are not even asked', async () => {
  for (const h of ['http://127.0.0.1/a.vtt', 'http://localhost:8080/a.vtt', 'https://192.168.1.1/a.vtt', 'https://10.0.0.5/a.vtt', 'https://172.20.1.1/a', 'https://169.254.169.254/x', 'https://2130706433/a', 'https://0x7f.1/a', 'https://[::1]/a', 'https://[::ffff:192.168.0.1]/a', 'https://[fd00::1]/a', 'https://nas.local/a', 'https://router/a', 'https://localhost./a', 'http://subs.example.org/a.vtt', 'file:///etc/passwd', 'ext:geheim']) {
    const r = await get(h, 'https://www.example.org/film');
    assert.match(r.no || '', /adresi/, h); assert.deepEqual(r.asked, [], h);
  }
});
test('public https addresses are, and the page\'s own server whatever it is', async () => {
  for (const [h, p] of [['https://subs.example.org/a.vtt', 'https://www.example.org/'], ['https://172.32.0.1/a', 'https://x.org/'], ['https://[2606:4700::1]/a', 'https://x.org/'], ['http://127.0.0.1:8791/a.vtt', 'http://127.0.0.1:8791/film.html'], ['https://nas.local/a.vtt', 'https://nas.local/film']]) assert.equal((await get(h, p)).text, FILE, h);
  assert.match((await get('http://127.0.0.1:22/a', 'http://127.0.0.1:8791/')).no, /güvenli/);     // another port is another server
});
test('a redirect must not lead there either', async () => {
  const to = url => () => Object.defineProperty(new Response(FILE), 'url', { value: url });
  assert.match((await get('https://subs.example.org/a', 'https://x.org/', to('http://192.168.1.1/secret'))).no, /güvenli/);
  assert.equal((await get('https://subs.example.org/a', 'https://x.org/', to('https://cdn.example.org/a'))).text, FILE);
});
test('a file that is too large is dropped on the way', async () => {
  let sent = 0;
  const flood = () => new Response(new ReadableStream({ pull(c) { sent++; c.enqueue(new Uint8Array(500_000)); if (sent > 100) c.close(); } }));
  assert.match((await get('https://a.org/a', 'https://x.org/', flood)).no, /geçersiz/); assert.ok(sent < 15, String(sent));
  assert.match((await get('https://a.org/a', 'https://x.org/', () => new Response('x', { headers: { 'content-length': '9000000' } }))).no, /geçersiz/);
});

test('download does not follow redirects and a stalled body meets the same deadline', async () => {
  let option;
  const b = background({ speed: 100, web(_href, o) { option = o.redirect; return new Response(new ReadableStream()); } });
  await assert.rejects(b.ask('fetchSub', { url: 'https://subs.example.org/a' }), e => e.kind === 'offline');
  assert.equal(option, 'error');
});

test('subtitle searches return an offline result after rejection, a stall or a known disconnection', async () => {
  for (const setup of [{ web: () => { throw new TypeError('offline'); } }, { web: () => new Promise(() => {}) }, { online: false }]) {
    const b = background({ ...setup, speed: 100 });
    const r = await b.ask('extSubs', { query: 'Inception' });
    assert.equal(r.net, true);
    assert.deepEqual(r.tracks, []);
    if (setup.online === false) assert.equal(b.asked.length, 0); else assert.ok(b.asked.length >= 1 && b.asked.length <= 2);
  }
});
