/* A stand-in for the Wortgarten server: answers like Supabase Auth and PostgREST; commit() follows wortgarten_sync_commit in
   wortgarten/supabase/migrations/20261027184000_sync_private_verification.sql line by line. */
module.exports = function cloud({ email = 'ben@ornek.de', password = 'geheim123', confirmed = true, now = Date.now } = {}) {
  const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
  const sorted = x => x && typeof x === 'object' ? Array.isArray(x) ? x.map(sorted) : Object.fromEntries(Object.keys(x).sort().map(k => [k, sorted(x[k])])) : x;
  const copy = x => JSON.parse(JSON.stringify(x));
  const C = {
    items: new Map(), log: [], user: { id: '11111111-2222-4333-8444-555555555555', email, email_confirmed_at: confirmed ? '2026-01-01T00:00:00Z' : null },
    down: false, loseAnswer: false, blind: false, refuse: null, life: 3600, access: new Set(), refresh: new Set(), n: 0,
    put(id, body, more) { C.items.set('card:' + id, { key: 'card:' + id, body: { id, ...body }, deleted: false, version: 1, updated_at: new Date(now()).toISOString(), ...more }); },
    change(id, p) { const x = C.items.get('card:' + id); x.body = { ...x.body, ...p }; x.version++; x.updated_at = new Date(now()).toISOString(); },
    drop(id) { const x = C.items.get('card:' + id); x.body = null; x.deleted = true; x.version++; x.updated_at = new Date(now()).toISOString(); },
    cards: () => [...C.items.values()].filter(x => !x.deleted).map(x => x.body),
    count: re => C.log.filter(x => re.test(x)).length
  };
  const answer = (status, j) => ({ ok: status < 300, status, text: async () => j === null ? '' : JSON.stringify(j) });
  const session = () => { const at = 'at' + ++C.n, rt = 'rt' + C.n; C.access.add(at); C.refresh.add(rt); return answer(200, { access_token: at, refresh_token: rt, expires_in: C.life, token_type: 'bearer', user: C.user }); };
  const raise = (message, code = 'P0001') => { throw { message, code }; };

  function commit(ops) {
    if (!C.user.email_confirmed_at) raise('Verified email authentication required', '42501');
    if (!Array.isArray(ops) || ops.length > 100) raise('Invalid batch');
    if (new Set(ops.map(o => o.key)).size !== ops.length) raise('Duplicate mutation key');
    const items = new Map([...C.items].map(([k, v]) => [k, copy(v)])), out = [];                    // an exception takes everything back
    for (const op of [...ops].sort((a, b) => a.key < b.key ? -1 : 1)) {
      if (typeof op.key !== 'string' || !/^(card|learning|setting):[^\u0000-\u001f\u007f]{1,500}$/.test(op.key) || op.key.includes('__proto__')
        || typeof op.deleted !== 'boolean' || typeof op.expected_version !== 'number' || !/^\d+$/.test(String(op.expected_version)) || !('body' in op)) raise('Invalid mutation');
      const desired = op.deleted ? null : op.body;
      if (Buffer.byteLength(JSON.stringify(desired)) > 2e6) raise('Payload too large');
      if (C.refuse && desired && C.refuse.test(desired.word)) raise('Refused by the test');
      let cur = items.get(op.key), ok = false;
      if (op.expected_version === 0 && !cur) { items.set(op.key, cur = { key: op.key, body: copy(desired), deleted: op.deleted, version: 1, updated_at: new Date(now()).toISOString() }); ok = true; }
      if (!ok) {
        if (!cur) raise('Expected record missing');
        if (cur.deleted === op.deleted && same(cur.body, desired)) ok = true;
        else if (cur.version === op.expected_version) { Object.assign(cur, { body: copy(desired), deleted: op.deleted, version: cur.version + 1, updated_at: new Date(now()).toISOString() }); ok = true; }
      }
      out.push({ accepted: ok, item: { key: cur.key, body: cur.body, deleted: cur.deleted, version: cur.version } });
    }
    C.items = items;
    return out;
  }

  function list(q) {
    let rows = [...C.items.values()].sort((a, b) => a.key < b.key ? -1 : 1);
    for (const [name, value] of q) {
      if (['select', 'order', 'limit'].includes(name)) continue;
      const [, op, x] = /^(\w+)\.(.*)$/s.exec(value), get = r => name === 'user_id' ? C.user.id : name === 'updated_at' ? Date.parse(r.updated_at) : r[name], y = name === 'updated_at' ? Date.parse(x) : x;
      rows = rows.filter(r => op === 'eq' ? get(r) === y : op === 'gt' ? get(r) > y : op === 'gte' ? get(r) >= y : op === 'like' ? get(r).startsWith(y.replace('*', '')) : raise('unknown operator ' + op));
    }
    if (C.blind || !C.user.email_confirmed_at) rows = [];
    return rows.slice(0, +q.get('limit')).map(r => {
      const b = r.body || {}, text = x => x == null ? null : String(x);
      return { key: r.key, deleted: r.deleted, updated_at: r.updated_at, word: text(b.word), article: text(b.article), pos: text(b.partOfSpeech), meaning: text(b.meaning), reviews: b.reviews ?? null, interval: b.interval ?? null, lemma: text(b.inflections && b.inflections.lemma) };
    });
  }

  C.fetch = async (url, opt = {}) => {
    const u = new URL(url), body = opt.body ? JSON.parse(opt.body) : null, name = (opt.method || 'GET') + ' ' + u.pathname + (u.searchParams.get('grant_type') ? '?' + u.searchParams.get('grant_type') : '');
    C.log.push(name);
    if (C.down) throw new TypeError('Load failed');
    if (opt.headers.apikey !== 'sb_publishable_test') return answer(401, { message: 'Invalid API key' });
    if (name === 'POST /auth/v1/token?password') return body.email === email && body.password === password ? session() : answer(400, { code: 'invalid_credentials', message: 'Invalid login credentials' });
    if (name === 'POST /auth/v1/token?refresh_token') { if (!C.refresh.delete(body.refresh_token)) return answer(400, { code: 'refresh_token_not_found', message: 'Invalid Refresh Token' }); return session(); }
    if (name === 'POST /auth/v1/otp') return body.email === email ? answer(200, {}) : answer(422, { code: 'otp_disabled', message: 'Signups not allowed for otp' });
    if (name === 'POST /auth/v1/verify') return body.token === '123456' && body.type === 'email' ? session() : answer(403, { code: 'otp_expired', message: 'Token has expired or is invalid' });
    const token = (opt.headers.Authorization || '').replace('Bearer ', '');
    if (!C.access.has(token)) return answer(401, { code: 'PGRST303', message: 'JWT expired' });
    if (name === 'POST /auth/v1/logout') { C.access.delete(token); return answer(204, null); }
    try {
      if (name === 'GET /rest/v1/wortgarten_sync_items') return answer(200, list(u.searchParams));
      if (name === 'POST /rest/v1/rpc/wortgarten_sync_commit') { const r = commit(body.operations); if (C.loseAnswer) { C.loseAnswer = false; throw new TypeError('The network connection was lost.'); } return answer(200, r); }
    } catch (e) { if (e instanceof Error) throw e; return answer(e.code === '42501' ? 403 : 400, e); }
    return answer(404, { message: 'no such path' });
  };
  return C;
};
