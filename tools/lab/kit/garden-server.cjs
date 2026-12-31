/* A stand-in Wortgarten server for the lab, with invented accounts only. It listens on this computer alone.
   node garden-server.cjs [port]      (0 or nothing = any free port; prints the port it took)
   POST /ctl {"do": …}   down · up · slow {ms} · fail {status} · lose · refuse {word} · expire · put {id, card} · drop {id} · reset · state
   Accounts: ben@ornek.de / geheim123 and ela@ornek.de / geheim456. The e-mail code is 123456. */
const http = require('node:http');
const cloud = require('../../../tests/cloud.cjs');

const ACCOUNTS = [
  { email: 'ben@ornek.de', password: 'geheim123', id: '11111111-2222-4333-8444-555555555555' },
  { email: 'ela@ornek.de', password: 'geheim456', id: '99999999-2222-4333-8444-555555555555' }
];
let clouds, net;
function reset() {
  clouds = ACCOUNTS.map((a, i) => { const c = cloud(a); c.user.id = a.id; c.n = i * 100000; return c; });
  net = { down: false, ms: 0, status: 0 };
}
reset();

const holds = (set, token) => clouds.findIndex(c => c[set].has(token));
/** which account a request is about: the address it names, else the token it carries */
function whose(path, headers, body) {
  if (body && body.email) return Math.max(0, clouds.findIndex(c => c.user.email === body.email));
  if (body && body.refresh_token) return Math.max(0, holds('refresh', body.refresh_token));
  return Math.max(0, holds('access', String(headers.authorization || '').replace('Bearer ', '')));
}

function control(q) {
  const c = clouds[q.account || 0];
  if (q.do === 'down' || q.do === 'up') net.down = q.do === 'down';
  else if (q.do === 'slow') net.ms = +q.ms || 0;
  else if (q.do === 'fail') net.status = +q.status || 0;
  else if (q.do === 'lose') c.loseAnswer = true;
  else if (q.do === 'refuse') c.refuse = q.word ? new RegExp('^' + q.word + '$') : null;
  else if (q.do === 'expire') { c.access.clear(); c.refresh.clear(); }
  else if (q.do === 'put') c.put(q.id, q.card);
  else if (q.do === 'drop') c.drop(q.id);
  else if (q.do === 'reset') reset();
  else if (q.do !== 'state') throw new Error('unknown action ' + q.do);
  return clouds.map(x => ({ email: x.user.email, cards: x.cards(), commits: x.count(/wortgarten_sync_commit/), requests: x.log.length,
    rows: [...x.items.values()].map(r => ({ key: r.key, version: r.version, deleted: r.deleted })) }));
}

const server = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
  const send = (status, text) => { res.writeHead(status, { ...cors, 'Content-Type': 'application/json' }); res.end(text); };
  const chunks = [];
  req.on('data', d => chunks.push(d));
  req.on('end', async () => {
    const raw = Buffer.concat(chunks).toString();
    if (req.method === 'OPTIONS') return send(204, '');
    try {
      if (req.url === '/ctl') {
        if (req.headers.origin) return send(403, '{}');            // the script's alone, no page may change the server
        return send(200, JSON.stringify(control(JSON.parse(raw))));
      }
      if (net.down) return req.socket.destroy();
      if (net.ms) await new Promise(ok => setTimeout(ok, net.ms));
      if (net.status) return send(net.status, '<html>Server error</html>');
      const url = new URL(req.url, 'http://127.0.0.1'), c = clouds[whose(url.pathname, req.headers, raw && url.pathname.startsWith('/auth/') ? JSON.parse(raw) : null)];
      const r = await c.fetch(url.href, { method: req.method, body: raw || undefined, headers: { apikey: req.headers.apikey, Authorization: req.headers.authorization } });
      send(r.status, await r.text());
    } catch (e) {
      if (e instanceof TypeError) return req.socket.destroy();     // what the stand-in throws for a lost connection
      send(500, JSON.stringify({ message: e.message }));
    }
  });
});
server.listen(+process.argv[2] || 0, '127.0.0.1', () => console.log(server.address().port));
