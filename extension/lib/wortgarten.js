/* Replik → Wortgarten: puts saved words into the user's own Wortgarten account and knows which words are there already.
   It only adds new cards (expected_version 0, an id made here) and takes back cards it added itself; it never changes a card.
   storage.local: "wg:session" tokens · "wg:garden" what is in Wortgarten · "wg:drop" cards still to take back. None of them goes into a backup. */
(function (Z) {
  'use strict';
  const PAGE = 500, PART = 40, MIN = 6e4, DAY = 864e5;
  const FIELDS = 'key,deleted,updated_at,word:body->>word,article:body->>article,pos:body->>partOfSpeech,meaning:body->>meaning,reviews:body->reviews,interval:body->interval,lemma:body->inflections->>lemma';
  const OLD = { substantiv: 'noun', nomen: 'noun', adjektiv: 'adjective', präposition: 'preposition', konjunktion: 'conjunction', subjunktion: 'conjunction', pronomen: 'pronoun', artikel: 'article',
    numerale: 'numeral', zahlwort: 'numeral', partikel: 'particle', interjektion: 'interjection', redewendung: 'phrase', wendung: 'phrase', kontraktion: 'contraction', unknown: '' };
  const SAY = {
    invalid_credentials: 'E-posta veya şifre hatalı.', email_not_confirmed: 'E-posta adresin henüz doğrulanmamış. Wortgarten’da doğrulayıp yeniden dene.',
    otp_expired: 'Kod hatalı ya da süresi dolmuş.', over_email_send_rate_limit: 'Çok sık denendi. Birkaç dakika sonra yeniden dene.', over_request_rate_limit: 'Çok sık denendi. Birkaç dakika sonra yeniden dene.',
    otp_disabled: 'Bu e-postayla bir Wortgarten hesabı bulunamadı.', signup_disabled: 'Bu e-postayla bir Wortgarten hesabı bulunamadı.', user_not_found: 'Bu e-postayla bir Wortgarten hesabı bulunamadı.',
    validation_failed: 'E-posta adresi geçersiz görünüyor.', captcha_failed: 'Sunucu robot doğrulaması istiyor; uzantıdan giriş yapılamıyor.'
  };
  /** kind: offline (try again later) · signin · input (wrong password …) · server (refused) · config */
  const fault = (kind, text, more) => Object.assign(new Error(text), { kind }, more);
  const str = s => typeof s === 'string' ? s : '';

  /** Settled (interval of three weeks or more) 2 · being learned, or a word the user added 1 · ready-made card never studied 0 */
  const level = (id, c) => c[4] > 0 && c[5] >= 21 ? 2 : c[4] > 0 || !/^(?:pack|basic|seed)-/.test(id) ? 1 : 0;

  function row(x) {
    const article = /^(?:der|die|das)$/.test(x.article) ? x.article : '', pos = str(x.pos).toLowerCase(), lemma = str(x.lemma);
    const c = [str(x.word).slice(0, 200), article, pos in OLD ? OLD[pos] : pos, str(x.meaning).slice(0, 160), +x.reviews || 0, +x.interval || 0];
    if (!c[2] && article) c[2] = 'noun';
    if (lemma && lemma !== c[0]) c.push(lemma.slice(0, 200));
    return c;
  }

  /** config(): {url, key} or null · store: Z.openStore(…) · area: storage.local */
  Z.openWortgarten = function ({ config, store: S, area, fetch = (...a) => globalThis.fetch(...a), now = () => Date.now(), patience = 4000 }) {
    let ses, gar, drop, byWord, marks = null, problem = null, queued = null, tail = Promise.resolve();
    const one = f => { const p = tail.then(f); tail = p.catch(() => {}); return p; };       // one at a time: a refresh token works only once

    async function read() {
      if (ses !== undefined) return;
      const a = await area.get(['wg:session', 'wg:garden', 'wg:drop']);
      if (ses !== undefined) return;
      gar = a['wg:garden'] || null; drop = a['wg:drop'] || {}; ses = a['wg:session'] || null;
      if (gar && (!ses || gar.uid !== ses.uid)) gar = null;
      index();
    }
    const signedIn = () => !!(ses && ses.rt);
    const keepSession = async s => { ses = s; s ? await area.set({ 'wg:session': s }) : await area.remove('wg:session'); };
    const keepGarden = async g => { g ? await area.set({ 'wg:garden': g }) : await area.remove('wg:garden'); gar = g; index(); };
    let dropTail = Promise.resolve();
    const changeDrop = (id, value) => {
      const p = dropTail.then(async () => {
        const next = { ...drop };
        if (value) next[id] = value; else delete next[id];
        await area.set({ 'wg:drop': next });
        drop = next;
      });
      dropTail = p.catch(() => {}); return p;
    };

    // ---- the list of what is there

    function list(id) {
      const c = gar.cards[id];
      for (const w of new Set([Z.canon(c[0]), Z.canon(c[6])])) if (w) byWord.has(w) ? byWord.get(w).add(id) : byWord.set(w, new Set([id]));
    }
    function index() { byWord = new Map(); marks = null; if (gar) for (const id in gar.cards) list(id); }

    function find(word, cls) {
      let best = null;
      for (const id of byWord.get(Z.canon(word)) || []) {
        const c = gar.cards[id];
        if (!c || !Z.sameWord(cls, c[2], c[1])) continue;
        const l = level(id, c);
        if (!best || l > best.level) best = { id, word: c[0], article: c[1], meaning: c[3], reviews: c[4], level: l };
      }
      return best;
    }

    // ---- talking to the server

    async function http(path, { method = 'GET', body, token } = {}) {
      const away = () => fault('offline', 'Wortgarten’a ulaşılamadı. Bağlantı gelince yeniden denenecek.');
      if (globalThis.navigator?.onLine === false) throw away();
      const stop = new AbortController();
      let timer, r, text;
      try {
        [r, text] = await Promise.race([(async () => {
          const raw = await config(), c = raw && typeof raw.url === 'string' && raw.url.trim() && typeof raw.key === 'string' && raw.key.trim() ? raw : null;
          if (!c) throw fault('config', 'Wortgarten bağlantısı bu kurulumda yok.');
          if (stop.signal.aborted) throw away();
          const res = await fetch(c.url + path, {
            method, signal: stop.signal, cache: 'no-store', credentials: 'omit', body: body === undefined ? undefined : JSON.stringify(body),
            headers: { apikey: c.key, Authorization: 'Bearer ' + (token || c.key), 'Content-Type': 'application/json;charset=UTF-8', ...(path.startsWith('/auth/') ? { 'X-Supabase-Api-Version': '2024-01-01' } : {}) }
          });
          return [res, await res.text()];
        })(), new Promise((_, no) => { timer = setTimeout(() => { no(away()); stop.abort(); }, patience); })]);
      } catch (e) { throw e?.kind === 'config' ? e : away(); }
      finally { clearTimeout(timer); stop.abort(); }
      let j = null;
      try { j = text ? JSON.parse(text) : null; } catch { /* an error page */ }
      if (r.ok) return j;
      const code = String(j && (typeof j.code === 'string' && j.code || j.error_code) || ''), more = { status: r.status, code };
      if (r.status >= 500 && !/^[0-9A-Z]{5}$/.test(code)) throw fault('offline', 'Wortgarten sunucusu şu an yanıt vermiyor. Yeniden denenecek.', more);
      if (r.status === 429 && !path.startsWith('/auth/')) throw fault('offline', 'Wortgarten sunucusu biraz beklememizi istedi. Yeniden denenecek.', more);
      if (path.startsWith('/auth/')) throw fault('input', SAY[code] || (r.status === 429 ? SAY.over_request_rate_limit : 'Giriş yapılamadı' + (code ? ' (' + code + ')' : '') + '.'), more);
      if (code === '42501') throw fault('server', 'Wortgarten hesabı bu işlemi kabul etmedi: e-posta doğrulanmamış görünüyor.', more);
      throw fault('server', 'Wortgarten kabul etmedi: ' + str(j && (j.message || j.msg) || 'hata ' + r.status).slice(0, 160), more);
    }

    async function take(j) {
      const u = j && j.user;
      if (!j || !j.access_token || !j.refresh_token || !u || !u.id) throw fault('server', 'Wortgarten beklenmeyen bir yanıt verdi.');
      const other = gar && gar.uid !== u.id;
      await keepSession({ at: j.access_token, rt: j.refresh_token, exp: now() + (+j.expires_in || 3600) * 1000, uid: u.id, email: str(u.email) });
      if (other) await keepGarden(null);
      return u;
    }
    async function renew() {
      let j;
      try { j = await http('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: ses.rt } }); }
      catch (e) {
        if (e.kind !== 'input' || e.status === 429) throw e.status === 429 ? fault('offline', SAY.over_request_rate_limit) : e;
        await keepSession({ uid: ses.uid, email: ses.email, ended: true });                  // the address stays for the form, the box says what happened
        throw fault('signin', 'Wortgarten oturumu kapanmış. Bir kez daha giriş yap.');
      }
      await take(j);
    }
    /** request as the user; a token that ran out is renewed once */
    async function call(path, opt) {
      if (!signedIn()) throw fault('signin', 'Wortgarten’a giriş yapılmamış.');
      if (ses.exp - now() < MIN) await renew();
      try { return await http(path, { ...opt, token: ses.at }); }
      catch (e) { if (e.status !== 401) throw e; }
      await renew();
      return http(path, { ...opt, token: ses.at });
    }
    async function commit(operations) {
      const a = await call('/rest/v1/rpc/wortgarten_sync_commit', { method: 'POST', body: { operations } }), out = {};
      if (!Array.isArray(a)) throw fault('server', 'Wortgarten beklenmeyen bir yanıt verdi.');
      for (const x of a) if (x && x.item) out[x.item.key] = x;
      return out;
    }

    // ---- reading

    /** Brings the list up to date: everything the first time and once a day, otherwise what changed since. */
    async function pull(all) {
      if (!signedIn()) throw fault('signin', 'Wortgarten’a giriş yapılmamış.');
      const pending = Object.keys(drop).filter(id => !drop[id][1] || drop[id][1] === ses.uid);
      // A withdrawal can have committed even if its reply never arrived. Check restored
      // ids against a fresh list rather than inferring their existence from the cache.
      const reconcile = pending.length && (pending.some(id => !gar?.cards[id]) || (await S.words()).some(r => pending.includes(r.wg?.id)));
      const whole = all || reconcile || !gar || !gar.seen || now() - gar.full > DAY, cards = whole ? {} : { ...gar.cards };
      const deleted = new Set();
      let seen = whole ? 0 : Date.parse(gar.seen) || 0, after = '', got = 0;
      const since = seen ? new Date(seen - 2 * MIN).toISOString() : '';
      for (let n = 0; n < 60; n++) {
        const q = new URLSearchParams({ select: FIELDS, order: 'key', limit: PAGE, user_id: 'eq.' + ses.uid });
        q.append('key', 'like.card:*');
        if (after) q.append('key', 'gt.' + after);
        if (since) q.append('updated_at', 'gte.' + since);
        const part = await call('/rest/v1/wortgarten_sync_items?' + q);
        if (!Array.isArray(part)) throw fault('server', 'Wortgarten beklenmeyen bir yanıt verdi.');
        for (const x of part) {
          const id = str(x.key).slice(5);
          if (x.deleted === true) deleted.add(id);
          if (x.deleted || !x.word) delete cards[id]; else cards[id] = row(x);
          seen = Math.max(seen, Date.parse(x.updated_at) || 0);
        }
        got += part.length;
        if (part.length < PAGE) break;
        after = part[part.length - 1].key;
      }
      // an account the server does not let read gets an empty list instead of an error (deleted cards would still be rows)
      if (whole && !got && gar && Object.keys(gar.cards).length) throw fault('server', 'Wortgarten bu sefer boş bir liste gönderdi. Eldeki liste korunuyor.');
      await keepGarden({ uid: ses.uid, at: now(), full: whole ? now() : gar.full, seen: seen ? new Date(seen).toISOString() : '', cards });
      await settle(deleted);
      for (const id of pending) if (deleted.has(id)) await changeDrop(id, null);
    }

    /** What the fresh list says about the words Zeile saved. wg.uid: the account a word was last seen in. */
    async function settle(deleted) {
      const uid = gar.uid;
      for (const r of await S.words()) {
        const w = r.wg;
        if (!w) continue;
        if (deleted.has(w.id) && drop[w.id] && (!drop[w.id][1] || drop[w.id][1] === uid)) {
          // Persist the replacement before clearing the withdrawal, including across restarts.
          await S.transfer(r.k, w.id, { s: 'wait', id: crypto.randomUUID(), at: now() });
          continue;
        }
        if (gar.cards[w.id]) {
          if (w.s === 'wait' || w.s === 'gone') await S.transfer(r.k, w.id, { s: 'sent', id: w.id, at: now(), uid });
          else if (w.uid !== uid) await S.transfer(r.k, w.id, { ...w, uid });
          continue;
        }
        if (w.s === 'wait') continue;
        const same = find(r.w, r.cls);
        if (same) await S.transfer(r.k, w.id, { s: 'have', id: same.id, at: now(), uid });
        else if (w.s === 'gone') continue;
        // another account than the one the word went to: nothing was deleted here, the word has to come here too
        // (a card Zeile made keeps its id, so going back to the first account finds it again)
        else if (w.uid && w.uid !== uid) await S.transfer(r.k, w.id, { s: 'wait', id: w.s === 'sent' ? w.id : crypto.randomUUID(), at: now() });
        else await S.transfer(r.k, w.id, { s: 'gone', id: w.id, at: now(), uid });
      }
    }

    // ---- writing

    /** Takes back cards Zeile added, as long as they have not been studied. */
    async function takeBack() {
      const pending = Object.entries(drop), kept = new Set((await S.words()).map(r => r.wg?.id));
      for (const [id, request] of pending) {
        if (drop[id] !== request) continue;
        const [, uid] = request, c = gar.cards[id];
        if (uid && uid !== ses.uid) continue;
        if (kept.has(id)) { await changeDrop(id, null); continue; }                             // local deletion failed or the word was restored
        if (!c) continue; // neither a card nor a confirmed tombstone yet
        if (!(c[4] > 0)) {
          for (let version = 1, n = 0; n < 4; n++) {
            const x = (await commit([{ key: 'card:' + id, expected_version: version, deleted: true, body: null }]))['card:' + id];
            if (x?.item.deleted === true) { delete gar.cards[id]; await keepGarden(gar); await changeDrop(id, null); break; }
            if (!x || x.item.body?.id !== id) break; // incomplete response: retry on the next flush
            if (x.item.body.reviews > 0) { await changeDrop(id, null); break; }
            if (!Number.isInteger(x.item.version) || x.item.version <= version) break;
            version = x.item.version;                                                               // Wortgarten has filled the card in
          }
        } else await changeDrop(id, null); // studied
      }
    }

    async function add(batch) {
      const part = [];
      for (const x of batch) if (await S.transfer(x.r.k, x.card.id, { s: 'wait', id: x.card.id, at: x.r.wg.at, tried: 1 })) part.push(x);      // from now on the card may be there
      if (!part.length) return;                                                                      // taken back in the last moment
      let res;
      try { res = await commit(part.map(({ card }) => ({ key: 'card:' + card.id, expected_version: 0, deleted: false, body: card }))); }
      catch (e) {
        if (e.kind !== 'server' || e.code === '42501') throw e;
        if (part.length > 1) { for (const x of part) await add([x]); return; }                      // one refused card must not hold up the others
        await S.transfer(part[0].r.k, part[0].card.id, { s: 'wait', id: part[0].card.id, at: part[0].r.wg.at, tried: 1, err: e.message });
        return;
      }
      for (const { r, card } of part) {
        const x = res['card:' + card.id];
        if (!x) continue;
        if (x.item.deleted) { await S.transfer(r.k, card.id, { s: 'gone', id: card.id, at: now(), uid: ses.uid }); continue; }
        gar.cards[card.id] = row({ word: card.word, article: card.article, pos: card.partOfSpeech, meaning: card.meaning }); list(card.id); marks = null;
        await S.transfer(r.k, card.id, { s: 'sent', id: card.id, at: now(), uid: ses.uid });
      }
      await area.set({ 'wg:garden': gar });
    }

    async function push() {
      if (!Object.keys(drop).length && !(await S.words()).some(r => r.wg && r.wg.s === 'wait' && !Z.cardProblem(r))) return;
      await pull();                                                                                 // the newest list, right before writing
      await takeBack();
      for (let round = 0, later = true; later && round < 4; round++) {
        later = false;
        const batch = [], here = [];
        for (const r of await S.words()) {
          if (!r.wg || r.wg.s !== 'wait' || Z.cardProblem(r) || r.wg.err && round) continue;
          const same = find(r.w, r.cls);
          if (same) { await S.transfer(r.k, r.wg.id, { s: 'have', id: same.id, at: now(), uid: ses.uid }); continue; }
          if (here.some(x => Z.canon(x.w) === Z.canon(r.w) && Z.sameWord(r.cls, Z.KIND[(x.cls || '')[0]] || '', ''))) { later = true; continue; }      // the same word twice in this batch
          here.push(r); batch.push({ r, card: Z.toCard(r, r.wg.id) });
        }
        for (let i = 0; i < batch.length; i += PART) await add(batch.slice(i, i + PART));
      }
    }

    /** Runs f and remembers what went wrong for the status line; the words simply keep waiting. */
    async function attempt(f) {
      await read();
      try { await f(); problem = null; } catch (e) { if (!e.kind) throw e; problem = { kind: e.kind, text: e.message }; }
    }

    async function state() {
      await read();
      const w = await S.words(), wait = w.filter(r => r.wg && r.wg.s === 'wait');
      const raw = await config(), hasConfig = !!(raw && typeof raw.url === 'string' && raw.url.trim() && typeof raw.key === 'string' && raw.key.trim());
      return {
        ready: hasConfig, on: signedIn(), ended: !signedIn() && !!ses?.ended, email: ses && ses.email || '', cards: gar ? Object.keys(gar.cards).length : 0, at: gar ? gar.at : 0,
        waiting: wait.length, missing: wait.filter(r => Z.cardProblem(r) === 'meaning').length, problem,
        pending: wait.some(r => !r.wg.err && !Z.cardProblem(r)) || Object.keys(drop).length > 0             // something another try could bring forward
      };
    }
    const enter = f => one(async () => {
      await read();
      const u = await take(await f());
      if (!u.email_confirmed_at && !u.confirmed_at) { await keepSession({ uid: u.id, email: str(u.email) }); throw fault('input', SAY.email_not_confirmed); }
      await attempt(async () => { await pull(true); await push(); });
      return state();
    });
    const mail = e => { e = str(e).trim(); if (!/^\S+@\S+\.\S+$/.test(e)) throw fault('input', SAY.validation_failed); return e; };

    return {
      state,
      signIn: (email, password) => enter(() => http('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: mail(email), password: str(password), gotrue_meta_security: {} } })),
      sendCode: email => one(async () => {
        await http('/auth/v1/otp', { method: 'POST', body: { email: mail(email), data: {}, create_user: false, gotrue_meta_security: {}, code_challenge: null, code_challenge_method: null } });
        return true;
      }),
      verifyCode: (email, code) => enter(() => http('/auth/v1/verify', { method: 'POST', body: { email: mail(email), token: str(code).replace(/\s+/g, ''), type: 'email', gotrue_meta_security: {} } })),
      signOut: () => one(async () => {
        await read();
        if (signedIn()) await http('/auth/v1/logout?scope=local', { method: 'POST', token: ses.at }).catch(() => {});
        await keepSession(null); await keepGarden(null); problem = null;
        return state();
      }),
      /** the best card for a word, whatever its level */
      find: async (word, cls) => { await read(); return gar ? find(word, cls) : null; },
      /** for Z.status: words that are being learned or settled */
      async marks() {
        await read();
        if (!marks) {
          marks = {};
          if (gar) for (const [w, ids] of byWord) { const a = [...ids].filter(id => gar.cards[id]).map(id => [gar.cards[id][2], gar.cards[id][1], level(id, gar.cards[id])]).filter(x => x[2] > 0); if (a.length) marks[w] = a; }
        }
        return marks;
      },
      /** older: ms, leave a list alone that is younger than this */
      refresh: ({ older = 0, all = false } = {}) => one(async () => {
        await read();
        if (signedIn() && !(gar && now() - gar.at < older)) await attempt(() => pull(all));
        return gar ? gar.at : 0;
      }),
      /** Sends what is waiting. Calls that come in meanwhile share the next run. */
      flush: () => queued ||= one(async () => { queued = null; await attempt(push); }),
      /** "Geri al": the word leaves Zeile's list, and Wortgarten too if Zeile put it there and nobody studied it. */
      async undo(key) {
        await read();
        return S.unsave(key, async ({ wg: w }) => {
          if (w && (w.s === 'sent' || w.s === 'wait' && w.tried)) await changeDrop(w.id, [now(), w.uid || ses?.uid || '']);
        });
      },
      /** The way back: the record as it was, or waiting under a new id when its card has already been taken out of Wortgarten. */
      redo: rec => one(async () => {
        await read();
        const w = rec.wg;
        if (drop[w.id]) rec = { ...rec, wg: { ...w, s: 'wait', tried: 1 } };
        else if ((w.s === 'sent' || w.s === 'wait' && w.tried) && !(gar && gar.cards[w.id])) rec = { ...rec, wg: { s: 'wait', id: crypto.randomUUID(), at: now() } };
        return S.restore(rec); // the queued withdrawal is cleared by takeBack only after seeing the restored local word.
      })
    };
  };

  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
