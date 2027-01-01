/* Replik: the user's data (words, saved quotes/repliks, known words, days). Only the background script writes, one change at a time.
   storage.local:  settings · known {key:1|0} · "w:<key>" word records · "q:<id>" bookmarked repliks · "days:YYYY-MM" · vids · "tr:<video>" translations
                   "sc:<key>" scene still of a word · "qs:<id>" scene still of a replik · "pv:<video>" last still of a video · "pk:<video>" chosen subtitle
                   "tx:<id>" a German text to read again without the internet · txs the list of them
   ("wg:…" belongs to wortgarten.js). Stills, translations and choices stay on this device: they are neither sent nor part of a backup.
   key = word|class, e.g. "Haus|nn". Dates are ISO strings or ms numbers, so a JSON backup is complete.
   A record's wg field says how far the word has come on its way to Wortgarten: {s: 'wait'|'sent'|'have'|'gone', id, at}. */
(function (Z) {
  'use strict';

  const FIELDS = ['w', 'cls', 'tr', 'en', 'rank', 'pl', 'gen', 'st', 'v', 'aux', 'rx', 'ipa', 'q', 'note', 'made'];
  const waiting = () => ({ s: 'wait', id: crypto.randomUUID(), at: Date.now() });
  const copy = (d, r) => { for (const f of FIELDS) if (d[f] != null && d[f] !== '') r[f] = d[f]; return r; };
  const object = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const fault = (kind, message) => Object.assign(new Error(message), { kind });
  const capacity = what => fault('quota', what + ' sınırına ulaşıldı; yer açıp tekrar dene.');
  const conflict = () => fault('failed', 'Bu kayıt başka bir işlemde değişti; listeyi yenileyip tekrar dene.');
  const bag = data => Object.assign(Object.create(null), object(data) ? data : {});
  const HEAVY = /^(tr|sc|qs|pv|pk|wg|tx):/;                                          // never read all of these at once
  const isPic = p => typeof p === 'string' && p.length < 400000 && /^data:image\/(jpeg|webp|png);base64,/.test(p);
  const SCENES = 600, QUOTES = 300, VIDEOS = 30, LINES = 60, PICKS = 60, TEXTS = 200, SPOTS = 300;     // how many are kept

  /* ---------- a text of the library ----------
     {id, kind, title, by, url, sec, asr, at, made} and either lines [[from, to, German, Turkish]] or text
     an own recording also has heard [[from, to, word]], lang: what is spoken in it, and done: how many seconds the device has listened to so far
     from: the language the German lines were translated from by the device; none when they are real German
     kind: video (watched on a site, kept by itself) · file (the user's own recording) · page (a saved web page) · text (pasted or opened) */
  const KINDS = ['video', 'file', 'page', 'text'];
  const short = (x, n) => typeof x === 'string' ? x.trim().slice(0, n) : '';
  const time = x => Math.max(0, Math.round((+x || 0) * 100) / 100);
  function checkSize(d, id) {
    if (d.text?.length > 600000 || d.lines?.length > 20000 || d.heard?.length > 80000 ||
        d.lines?.some?.(l => l?.[2]?.length > 1000 || l?.[3]?.length > 1000) || d.heard?.some?.(w => w?.[2]?.length > 80))
      throw capacity('Kitaplık kaydı (' + id + ') boyutu');
  }
  function tidy(d) {
    const r = {};
    if (KINDS.includes(d.kind)) r.kind = d.kind;
    for (const [f, n] of [['title', 200], ['by', 120]]) if (typeof d[f] === 'string') r[f] = short(d[f], n);
    if (typeof d.url === 'string') r.url = /^https?:\/\//i.test(d.url) ? d.url.slice(0, 2000) : '';      // an address of the extension itself is a different one tomorrow
    for (const f of ['sec', 'done']) if (Number.isFinite(d[f])) r[f] = time(d[f]);
    if (d.asr != null) r.asr = d.asr ? 1 : 0;
    for (const f of ['lang', 'from', 'trLang']) if (typeof d[f] === 'string') r[f] = /^[a-z]{2,3}$/.test(d[f]) ? d[f] : '';
    if (Array.isArray(d.lines)) r.lines = d.lines.filter(l => Array.isArray(l) && typeof l[2] === 'string' && l[2].trim()).slice(0, 20000).map(l => [time(l[0]), time(l[1]), short(l[2], 1000), short(l[3], 1000)]);
    if (Array.isArray(d.heard)) r.heard = d.heard.filter(w => Array.isArray(w) && typeof w[2] === 'string' && w[2]).slice(0, 80000).map(w => [time(w[0]), time(w[1]), w[2].slice(0, 80)]);
    if (typeof d.text === 'string') r.text = d.text.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 600000);
    return r;
  }
  /** how much of a text has Turkish, 0 to 1; lines without words ("♪") need none. 1 only when nothing is missing */
  const share = lines => { const all = lines.filter(l => /\p{L}/u.test(l[2])), n = all.filter(l => l[3]).length; return all.length ? n === all.length ? 1 : Math.min(.99, Math.round(100 * n / all.length) / 100) : 0; };
  /** what the list knows about a text without opening it */
  const label = r => ({
    id: r.id, kind: r.kind, title: r.title || '', by: r.by || '', url: r.url || '', sec: r.sec || 0, at: r.at, made: r.made,
    n: r.lines ? r.lines.length : 0, words: (r.lines ? r.lines.map(l => l[2]).join(' ') : r.text || (r.heard || []).map(w => w[2]).join(' ')).split(/\s+/).filter(x => /\p{L}/u.test(x)).length,
    tr: share(r.lines || []), ...(r.done != null ? { done: r.done } : {}), ...(r.lang ? { lang: r.lang } : {}), ...(r.from ? { from: r.from } : {}), ...(r.trLang ? { trLang: r.trLang } : {})
  });

  Z.openStore = function (area) {
    let mem = null, tail = Promise.resolve();
    const one = f => { const p = tail.then(f).catch(e => {
      mem = null;
      if (/quota|no space|disk full/i.test(e?.message || '') && !e.kind) throw capacity('Cihaz depolama');
      throw e;
    }); tail = p.catch(() => {}); return p; };     // writes wait for each other
    /** names of what is stored. Safari before 18.4 cannot list them without reading everything. */
    const names = async () => area.getKeys ? area.getKeys() : Object.keys(await area.get(null));
    const load = () => mem ||= names().then(async ks => {
      const all = await area.get(['settings', 'known', 'vids', ...ks.filter(k => k.startsWith('w:') || k.startsWith('q:'))]);
      // A stop between persisting history and removing its old previews is recoverable.
      if (Array.isArray(all.vids) && all.vids.every(x => object(x) && x.id)) {
        const live = new Set(all.vids.map(x => 'pv:' + x.id)), orphan = ks.filter(k => k.startsWith('pv:') && !live.has(k));
        if (orphan.length) await area.remove(orphan).catch(() => {}); // retry on the next cold load
      }
      const words = bag(), quotes = bag(), damaged = new Set();
      for (const k in all) {
        if (k.startsWith('w:')) {
          const r = all[k];
          if (!object(r) || r.k !== k.slice(2) || typeof r.w !== 'string' || !Array.isArray(r.ex) || r.ex.some(x => !object(x))) { damaged.add(k); continue; }
          words[r.k] = { ...r, wg: object(r.wg) ? r.wg : waiting() };
        } else if (k.startsWith('q:')) {
          const r = all[k];
          if (!object(r) || r.id !== k.slice(2) || typeof r.de !== 'string') { damaged.add(k); continue; }
          quotes[r.id] = r;
        }
      }
      const settings = { ...Z.DEFAULTS, ...all.settings };
      settings.sites = { ...settings.sites };
      return { settings, known: bag(all.known), words, quotes, damaged, vids: Array.isArray(all.vids) ? all.vids.filter(object) : [] };
    }).catch(e => { mem = null; throw e; });
    const put = rec => area.set({ ['w:' + rec.k]: rec });
    const bin = new Map(), qbin = new Map();                                        // stills of items just removed, for "Geri al"
    const fold = new Map();                                                         // video -> translated lines that are not written yet
    let folding = 0;

    /** keeps the newest `max` entries of one kind; reads them only when there are clearly too many */
    async function prune(kind, max, evictable = () => true) {
      const ks = (await names()).filter(k => k.startsWith(kind));
      if (ks.length <= max * 1.15) return;
      const all = await area.get(ks);
      await area.remove(ks.filter(k => evictable(all[k])).sort((a, b) => (all[b]?.at || 0) - (all[a]?.at || 0)).slice(max));
    }
    /** Lines arrive one sentence at a time. They are written together, not the whole video again for each of them. */
    const settle = () => one(async () => {
      clearTimeout(folding); folding = 0;
      for (const [vid, lines] of [...fold]) {
        const id = 'tr:' + vid, old = (await area.get(id))[id] || { l: {} };
        await area.set({ [id]: { at: Date.now(), l: { ...old.l, ...lines } } });
        if (fold.get(vid) === lines) fold.delete(vid);
        if (!Object.keys(old.l || {}).length) await prune('tr:', LINES);
      }
    });

    async function count(field, n, at = new Date(), set = null) {
      const day = Z.day(at), id = 'days:' + day.slice(0, 7);
      const m = (await area.get(id))[id] || {}, d = m[day.slice(8)] ||= {};
      d[field] = Math.max(0, (d[field] || 0) + n);
      if (set) set[id] = m; else await area.set({ [id]: m });
      return d;
    }

    const read = async () => { await tail; return load(); };
    // Text records are authoritative. The list can be rebuilt after interrupted writes.
    async function catalog() {
      const keys = (await names()).filter(k => k.startsWith('tx:'));
      const ids = new Set(keys.map(k => k.slice(3))), data = (await area.get('txs')).txs, list = [];
      for (const x of Array.isArray(data) ? data : []) if (object(x) && ids.delete(x.id)) list.push(x);
      if (ids.size) {
        const missing = await area.get([...ids].map(id => 'tx:' + id));
        for (const [k, r] of Object.entries(missing)) if (object(r) && r.id === k.slice(3)) {
          list.push(label({ ...r, ...tidy(r), kind: KINDS.includes(r.kind) ? r.kind : 'text' }));
        }
      }
      return list;
    }
    const check = (m, key) => { if (m.damaged.has(key)) throw fault('failed', 'Bu kayıt hasarlı; önce bir yedek al.'); };
    /** Stage the selection, including examples, scene quota, known answers and the daily count, in one write. */
    const saveMany = batch => one(async () => {
      if (!batch.length) return [];
      const m = await load(), set = {}, rows = [], now = Date.now();
      let scenes, added = 0;
      for (const { d, ex, pic } of batch) {
        const k = Z.key(d.w, d.cls || ''), key = 'w:' + k, old = m.words[k];
        check(m, key);
        if (!set[key] && !old) added++;
        const r = set[key] ||= old ? { ...old, ex: old.ex.map(x => ({ ...x })) }
          : { ...copy(d, { k, w: d.w, cls: '' }), at: now, ex: [], wg: waiting() };
        if (r.wg.s === 'gone') r.wg = waiting();
        if (d.tr && !r.tr) r.tr = d.tr;
        if (ex && ex.de && !r.ex.some(x => x.de === ex.de)) r.ex = [{ ...ex, at: now }, ...r.ex].slice(0, 5);
        if (m.known[k] != null) { set.known ||= bag(m.known); delete set.known[k]; }
        const here = ex && ex.de && m.settings.scenes && isPic(pic) && r.ex.find(x => x.de === ex.de);
        if (here) {
          scenes ||= new Set((await names()).filter(x => x.startsWith('sc:')));
          if (!scenes.has('sc:' + k) && scenes.size >= SCENES) throw capacity('Sahne görseli');
          scenes.add('sc:' + k);
          set['sc:' + k] = { p: pic, at: now };
          for (const x of r.ex) delete x.p;
          here.p = 1;
        }
        rows.push(r);
      }
      if (added) await count('n', added, new Date(now), set);
      await area.set(set);
      if (set.known) m.known = set.known;
      for (const r of rows) m.words[r.k] = r;
      return rows;
    });
    return {
      load: read,
      /** saved: {key: transfer state} */
      async state() {
        const m = await read(), saved = bag();
        for (const k in m.words) saved[k] = m.words[k].wg.s;
        return { settings: m.settings, known: { ...m.known }, saved: { ...saved }, ...(m.damaged.size ? { storageWarning: 'Bazı kayıtlar hasarlı; silmeden önce yedek al.' } : {}) };
      },
      /** "What is new" is for people who used an earlier version: 'due' until it was opened or closed, then 'seen'.
          No version was ever stored, so words or videos from before the mark exists stand for one. */
      news: done => one(async () => {
        const was = (await area.get('news')).news;
        const v = done ? 'seen' : was === 'due' || was === 'seen' ? was
          : (await names()).some(k => /^(w:|q:|tx:|days:)|^(vids|known)$/.test(k)) ? 'due' : 'seen';
        if (v !== was) await area.set({ news: v });
        return v;
      }),
      settings: patch => one(async () => {
        const m = await load(), saved = { ...(await area.get('settings')).settings };
        // Persist only the keys addressed by the patch. Runtime defaults aren't user choices.
        for (const k in patch) if (Object.hasOwn(Z.DEFAULTS, k) && k !== 'sites') {
          if (typeof patch[k] === typeof Z.DEFAULTS[k]) m.settings[k] = patch[k];
          saved[k] = m.settings[k];
        }
        await area.set({ settings: saved });
        return m.settings;
      }),
      /** what the user decided about one web site: 'always' look for subtitles by itself · 'off' stay away · null no answer */
      site: (host, v) => one(async () => {
        const m = await load(), h = String(host || '').toLowerCase().replace(/^www\./, '');
        if (!/^[a-z0-9.-]{1,253}$/.test(h)) return m.settings;
        if (v === 'always' || v === 'off') m.settings.sites[h] = v; else delete m.settings.sites[h];
        await area.set({ settings: { ...(await area.get('settings')).settings, sites: m.settings.sites } });
        return m.settings;
      }),
      /** v: 1 known, 0 not known, null forget the answer */
      known: (key, v) => one(async () => {
        const m = await load();
        if (v == null) delete m.known[key]; else m.known[key] = v ? 1 : 0;
        await area.set({ known: m.known });
      }),
      knownMany: keys => one(async () => {
        const m = await load();
        let n = 0;
        for (const k of keys) if (m.known[k] !== 1) { m.known[k] = 1; n++; }
        await area.set({ known: m.known });
        return n;
      }),

      save: (d, ex, pic) => saveMany([{ d, ex, pic }]).then(rows => rows[0]),
      saveMany,
      unsave: (key, before) => one(async () => {
        const m = await load(), r = m.words[key];
        if (!r) return null;
        if (before) await before(r);
        delete m.words[key];
        const sc = 'sc:' + key, pic = r.ex.some(x => x.p) && (await area.get(sc))[sc];
        if (pic) { bin.set(key, pic); if (bin.size > 8) bin.delete(bin.keys().next().value); }
        await area.remove(['w:' + key, sc]);
        if (Z.day(new Date(r.at)) === Z.day()) await count('n', -1).catch(e => console.warn('Replik', e));
        return r;
      }),
      restore: rec => one(async () => {
        const m = await load();
        check(m, 'w:' + rec.k);
        if (m.words[rec.k]) throw conflict();
        const set = { ['w:' + rec.k]: rec };
        if (bin.has(rec.k)) set['sc:' + rec.k] = bin.get(rec.k);
        else rec = set['w:' + rec.k] = { ...rec, ex: rec.ex.map(({ p, ...x }) => x) };
        if (Z.day(new Date(rec.at)) === Z.day()) await count('n', 1, new Date(), set);
        await area.set(set);
        m.words[rec.k] = rec; bin.delete(rec.k);
        return rec;
      }),
      patch: (key, p, before) => one(async () => {
        const m = await load(), r = m.words[key];
        if (!r) throw new Error('Kelime bulunamadı: ' + key);
        if (before) for (const f of ['tr', 'note']) {
          if (f in p && (r[f] || '') !== before[f] && r[f] !== p[f]) throw conflict();
        }
        if (!Object.keys(p).length) return r;
        const had = r.ex.some(x => x.p);
        for (const f of ['tr', 'note', 'ex', 'pl']) if (f in p) r[f] = p[f];
        await put(r);
        if (had && !r.ex.some(x => x.p)) await area.remove('sc:' + key);
        return r;
      }),
      /** Saved words that came up again in what was played: [{k, n, title, url, t}]. Only a count and the last place, no schedule. */
      met: list => one(async () => {
        const m = await load(), set = {};
        for (const x of Array.isArray(list) ? list.slice(0, 200) : []) {
          const r = object(x) && m.words[x.k];
          // The line the word was saved from is not a new meeting, however often it is repeated.
          if (!r || (r.ex || []).some(e => (e.url || '') === (x.url || '') && (e.url || e.title && e.title === x.title) && Math.abs((+e.t || 0) - (+x.t || 0)) < 10)) continue;
          r.met = (r.met || 0) + Math.max(1, Math.min(50, Math.round(x.n) || 1));
          r.last = { title: String(x.title || '').slice(0, 200), url: String(x.url || ''), t: +x.t || 0, at: Date.now() };
          set['w:' + r.k] = r;
        }
        const n = Object.keys(set).length;
        if (n) await area.set(set);
        return n;
      }),
      /** forget every still, of words, repliks and videos */
      dropPics: () => one(async () => {
        const m = await load(), set = {}, ks = (await names()).filter(k => /^(sc|qs|pv):/.test(k));
        for (const r of Object.values(m.words)) if (r.ex.some(x => x.p)) { for (const x of r.ex) delete x.p; set['w:' + r.k] = r; }
        for (const q of Object.values(m.quotes)) if (q.p) { delete q.p; set['q:' + q.id] = q; }
        if (ks.length) await area.remove(ks);
        await area.set(set);
        return ks.length;
      }),
      async words() { return Object.values((await read()).words); },
      /** Bookmarked memorable German lines ("Replik Defteri") with optional cinema still. */
      saveQuote: (d, pic) => one(async () => {
        const m = await load(), de = String(d && d.de || '').replace(/\s+/g, ' ').trim().slice(0, 400);
        if (!de) throw new Error('Kaydedilecek satır boş.');
        const url = String(d.url || '').slice(0, 500), now = Date.now();
        const existing = Object.values(m.quotes).find(q => q.de === de && (q.url || '') === url);
        if (!existing && Object.keys(m.quotes).length >= QUOTES) throw capacity('Replik defteri');
        const id = existing ? existing.id : Z.hash(de + '|' + url) + '-' + now.toString(36);
        const r = existing ? { ...existing, at: now } : { id, de, tr: '', title: '', url, channel: '', at: now };
        if (!r.tr && d.tr) {
          r.tr = String(d.tr).replace(/\s+/g, ' ').trim().slice(0, 400);
          if (r.tr && d.trAuto) r.trAuto = 1; else delete r.trAuto;
        }
        if (d.title) r.title = String(d.title).trim().slice(0, 180);
        if (d.channel) r.channel = String(d.channel).trim().slice(0, 120);
        if (Number.isFinite(+d.t)) r.t = Math.max(0, Math.floor(+d.t));
        if (d.note != null) r.note = String(d.note).trim().slice(0, 500);
        const set = { ['q:' + id]: r };
        check(m, 'q:' + id);
        if (m.settings.scenes && isPic(pic)) { r.p = 1; set['qs:' + id] = { p: pic, at: now }; }
        await area.set(set);
        m.quotes[id] = r;
        return r;
      }),
      async quotes() { return Object.values((await read()).quotes).sort((a, b) => (b.at || 0) - (a.at || 0)); },
      unsaveQuote: id => one(async () => {
        const m = await load(), r = m.quotes[id];
        if (!r) return null;
        delete m.quotes[id];
        const qs = 'qs:' + id, pic = r.p && (await area.get(qs))[qs];
        if (pic) { qbin.set(id, pic); if (qbin.size > 8) qbin.delete(qbin.keys().next().value); }
        await area.remove(['q:' + id, qs]);
        return r;
      }),
      restoreQuote: rec => one(async () => {
        if (!object(rec) || !rec.id) return null;
        const m = await load();
        check(m, 'q:' + rec.id);
        if (m.quotes[rec.id]) throw conflict();
        const set = { ['q:' + rec.id]: rec };
        if (qbin.has(rec.id)) set['qs:' + rec.id] = qbin.get(rec.id);
        else if (rec.p) { const { p, ...rest } = rec; rec = set['q:' + rec.id] = rest; }
        await area.set(set);
        m.quotes[rec.id] = rec; qbin.delete(rec.id);
        return rec;
      }),
      patchQuote: (id, p, fillOnly = false) => one(async () => {
        const m = await load(), r = m.quotes[id];
        if (!r) throw new Error('Replik bulunamadı.');
        if ('note' in p) r.note = String(p.note || '').trim().slice(0, 500);
        if ('tr' in p && (!fillOnly || !r.tr)) {
          r.tr = String(p.tr || '').trim().slice(0, 400);
          if (fillOnly && r.tr) r.trAuto = 1; else delete r.trAuto;
        }
        await area.set({ ['q:' + id]: r });
        return r;
      }),
      removeVideo: id => one(async () => {
        const m = await load();
        m.vids = m.vids.filter(x => x.id !== id);
        await area.set({ vids: m.vids });
        await area.remove('pv:' + id);
        return m.vids;
      }),

      /** The transfer moved on. Ignored when the record was replaced or removed in the meantime. */
      transfer: (key, id, wg) => one(async () => {
        const r = (await load()).words[key];
        if (!r || r.wg.id !== id) return null;
        r.wg = wg;
        await put(r);
        return r;
      }),
      /** Send a word once more that was deleted in Wortgarten: as a new card. */
      again: key => one(async () => {
        const r = (await load()).words[key];
        if (!r) throw new Error('Kelime bulunamadı: ' + key);
        if (r.wg.s === 'gone') { r.wg = waiting(); await put(r); }
        return r;
      }),

      listened: sec => one(async () => (await count('l', Math.max(0, Math.min(600, Math.round(sec))))).l),
      /** last n days, oldest first: [{day, l seconds, n saved words}] */
      async days(n = 7, now = new Date()) {
        const list = [];
        for (let i = n - 1; i >= 0; i--) list.push(Z.day(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 12)));
        const ids = [...new Set(list.map(d => 'days:' + d.slice(0, 7)))], all = await area.get(ids);
        return list.map(day => ({ day, l: 0, n: 0, ...((all['days:' + day.slice(0, 7)] || {})[day.slice(8)]) }));
      },
      video: v => one(async () => {
        const m = await load();
        const old = m.vids.find(x => x.id === v.id);
        const { p, ...rest } = v, all = [{ ...old, ...rest, at: Date.now() }, ...m.vids.filter(x => x.id !== v.id)];
        m.vids = all.slice(0, VIDEOS);
        const set = { vids: m.vids }, out = all.slice(VIDEOS).map(x => 'pv:' + x.id);
        if (m.settings.scenes && isPic(p)) set['pv:' + v.id] = { p, at: Date.now() };
        await area.set(set);
        if (out.length) await area.remove(out);
      }),
      async videos() { return (await read()).vids; },
      /** the subtitle the user chose or opened for a video, and how far it was shifted: {id, name, off, text} */
      picked: async id => (await area.get('pk:' + id))['pk:' + id] || null,
      pick: (id, v) => one(async () => {
        const k = 'pk:' + id;
        if (!object(v)) return area.remove(k);
        const old = (await area.get(k))[k] || {}, next = { ...old, ...v, at: Date.now() };
        if (typeof next.text === 'string' && next.text.length > 600000) throw capacity('Altyazı dosyası boyutu');
        await area.set({ [k]: next });
        await prune('pk:', PICKS, x => !x?.text);
      }),

      /* ---------- the library ---------- */
      /** the list, newest first */
      async shelf() { await tail; return (await catalog()).sort((a, b) => b.at - a.at); },
      shelved: async id => (await area.get('tx:' + id))['tx:' + id] || null,
      /** Adds a text or changes one. `tr` {hash of the German line: Turkish} fills in Turkish later. Transcripts of watched videos: only the newest stay. What the user added stays. */
      shelve: d => one(async () => {
        const id = short(d && d.id, 160), k = 'tx:' + id; if (!id) throw new Error('Kitaplık kaydının kimliği yok.');
        const got = await area.get(k), old = got[k] || null;
        if (Object.hasOwn(got, k) && (!object(old) || old.id !== id)) throw conflict();
        if (old && d.kind && old.kind !== d.kind) throw conflict();
        if (d.kind !== 'video') checkSize(d, id);
        const now = Date.now(), r = { ...old, ...tidy(d), id };
        if (!old && !r.lines && !r.text && !r.heard) return null;                               // Turkish for a text that is not here (any more)
        if (d.lines && old && old.lines && (old.trLang || 'tr') === (d.trLang || old.trLang || 'tr')) { const had = new Map(old.lines.map(l => [l[2], l[3]])); for (const l of r.lines) l[3] ||= had.get(l[2]) || ''; }
        if (object(d.tr) && r.lines) for (const l of r.lines) { const t = d.tr[Z.hash(l[2])]; if (typeof t === 'string' && t.trim()) l[3] = short(t, 1000); }
        r.kind ||= 'text'; r.made ||= +d.made || now; r.at = d.tr && !d.lines && !d.text && old ? old.at : +d.at || now;
        const all = [label(r), ...(await catalog()).filter(x => x.id !== id)], out = all.filter(x => x.kind === 'video').sort((a, b) => b.at - a.at).slice(TEXTS).map(x => x.id);
        await area.set({ [k]: r, txs: all.filter(x => !out.includes(x.id)) });
        if (out.length) await area.remove(out.map(x => 'tx:' + x));
        return label(r);
      }),
      /** → the text as it was, for "Geri al" */
      unshelve: id => one(async () => {
        const k = 'tx:' + id, got = await area.get(k);
        await area.remove(k);
        return got[k] || null;
      }),
      /** forgets the transcripts of watched videos, not what the user added → how many */
      dropTexts: () => one(async () => {
        const out = (await catalog()).filter(x => x.kind === 'video');
        if (out.length) await area.remove(out.map(x => 'tx:' + x.id));
        return out.length;
      }),
      /** Where the user stopped in a film (seconds) or a text (share). An extension page has no storage of its own that lasts. t: remembers it, 0 forgets it; without t → the place, or 0 */
      async spot(id, t) {
        const k = short(id, 170), has = m => Object.hasOwn(m, k) && Array.isArray(m[k]);
        if (!k) return 0;
        if (t == null) { const m = (await area.get('spots')).spots || {}; return has(m) ? m[k][0] : 0; }
        return one(async () => {
          const m = { ...(await area.get('spots')).spots }, n = Number.isFinite(t) ? time(t) : 0;
          delete m[k];
          await area.set({ spots: Object.fromEntries((n ? [[k, [n, Date.now()]], ...Object.entries(m)] : Object.entries(m)).sort((a, b) => b[1][1] - a[1][1]).slice(0, SPOTS)) });
          return n;
        });
      },

      /** machine translations per video, newest 60 videos kept */
      async cached(vid) { const id = 'tr:' + vid; return { ...((await area.get(id))[id] || {}).l, ...fold.get(vid) }; },
      async cache(vid, lines) {
        if (!Object.keys(lines).length) return;
        fold.set(vid, { ...fold.get(vid), ...lines });
        if (Object.keys(fold.get(vid)).length >= 24) await settle().catch(() => {}); else folding ||= setTimeout(() => { settle().catch(() => {}); }, 1500);
      },
      settle,

      /** Everything except stills, cached translations, transcripts of watched videos and the Wortgarten sign-in. Texts the user added are part of it. */
      async backup() {
        await tail;
        const own = (await catalog()).filter(x => x.kind !== 'video').map(x => 'tx:' + x.id);
        const data = await area.get([...(await names()).filter(k => !HEAVY.test(k) && k !== 'txs'), ...own]);
        for (const k in data) {
          if (k.startsWith('w:') && Array.isArray(data[k]?.ex)) for (const x of data[k].ex) if (object(x)) delete x.p;
          if (k.startsWith('q:') && data[k]) delete data[k].p;
        }
        return { app: 'replik', version: 2, at: new Date().toISOString(), data };
      },
      /** Adds what is missing. Accepts both Replik and legacy Zeile backups. What is here already stays as it is, nothing is deleted. */
      merge: b => one(async () => {
        if (!object(b) || (b.app !== 'replik' && b.app !== 'zeile') || !object(b.data)) throw new Error('Bu dosya bir Replik veya Zeile yedeği değil.');
        const m = await load(), set = {}, isSet = x => object(x) && ['wait', 'sent', 'have', 'gone'].includes(x.s) && typeof x.id === 'string';
        let added = 0, shelf = null, taken = null;
        for (const [k, v] of Object.entries(b.data)) {
          if (k.startsWith('w:') && object(v) && v.k === k.slice(2) && typeof v.w === 'string' && typeof v.cls === 'string' && Z.key(v.w, v.cls) === v.k && Array.isArray(v.ex)) {
            if (m.words[v.k] || m.damaged.has(k)) continue;
            const r = m.words[v.k] = set[k] = { ...copy(v, { k: v.k, w: v.w, cls: '' }), at: +v.at || Date.now(), ex: v.ex.filter(x => object(x) && typeof x.de === 'string').slice(0, 5).map(({ p, ...x }) => x), wg: isSet(v.wg) ? v.wg : waiting() };
            for (const f of ['tr', 'en', 'note', 'gen', 'st', 'ipa', 'q']) if (typeof r[f] !== 'string') delete r[f];
            for (const f of ['v', 'pl', 'aux']) {
              if (!Array.isArray(r[f]) || !r[f].every(x => typeof x === 'string' || (f === 'v' && x === null))) delete r[f];
            }
            if (typeof r.made !== 'string' && r.made !== 1) delete r.made;
            for (const f of ['rank', 'rx']) if (!Number.isFinite(r[f])) delete r[f];
            if (v.met > 0) r.met = Math.floor(+v.met);
            if (object(v.last)) r.last = { title: String(v.last.title || '').slice(0, 200), url: String(v.last.url || ''), t: +v.last.t || 0, at: +v.last.at || 0 };
            added++;
          } else if (k.startsWith('q:') && object(v) && v.id === k.slice(2) && typeof v.de === 'string' && v.de.trim()) {
            if (m.quotes[v.id] || m.damaged.has(k)) continue;
            const { p: _, ...clean } = v;
            m.quotes[v.id] = set[k] = { ...clean, at: +v.at || Date.now() };
          } else if (/^days:\d{4}-\d\d$/.test(k) && object(v)) {
            const cur = (await area.get(k))[k] || {};
            for (const [d, x] of Object.entries(v)) if (/^\d\d$/.test(d) && object(x)) { const o = cur[d] ||= {}; for (const f of ['l', 'n']) if ((+x[f] || 0) > (o[f] || 0)) o[f] = +x[f]; }
            set[k] = cur;
          } else if (k.startsWith('tx:') && object(v) && v.id === k.slice(3) && v.id && v.id.length <= 160 && v.kind !== 'video') {
            shelf ||= await catalog(); taken ||= new Set(await names());
            if (taken.has(k)) continue;
            checkSize(v, v.id);
            const r = { ...tidy(v), id: v.id, at: +v.at || Date.now(), made: +v.made || +v.at || Date.now() }; r.kind ||= 'text';
            if (!(r.lines?.length || r.text || r.heard?.length)) continue;
            set[k] = r; shelf = set.txs = [...shelf, label(r)];
          }
        }
        for (const [k, v] of Object.entries(object(b.data.known) ? b.data.known : {})) if (!(k in m.known)) m.known[k] = v ? 1 : 0;
        set.known = m.known;
        // watched videos and the places the user stopped at
        const newest = (a, b) => (b.at || 0) - (a.at || 0), seen = new Set(m.vids.map(x => x.id));
        const vids = (Array.isArray(b.data.vids) ? b.data.vids : []).filter(x => object(x) && typeof x.id === 'string' && x.id).sort(newest);
        for (const { p, ...x } of vids) {
          if (m.vids.length >= VIDEOS) break;
          if (!seen.has(x.id)) { seen.add(x.id); m.vids.push(x); set.vids = m.vids; }
        }
        if (set.vids) set.vids.sort(newest);
        const places = Object.entries(object(b.data.spots) ? b.data.spots : {}).filter(([k, v]) => k.length <= 170 && Array.isArray(v) && v[0] > 0 && Number.isFinite(v[0]) && Number.isFinite(v[1]));
        if (places.length) {
          const cur = (await area.get('spots')).spots || {};
          const extra = places.filter(([k]) => !Object.hasOwn(cur, k)).sort((a, b) => b[1][1] - a[1][1]);
          set.spots = { ...cur, ...Object.fromEntries(extra.slice(0, Math.max(0, SPOTS - Object.keys(cur).length))) };
        }
        // settings: only where nothing was changed here
        const s = object(b.data.settings) ? b.data.settings : {}, saved = { ...(await area.get('settings')).settings };
        for (const k in Z.DEFAULTS) if (k !== 'sites' && typeof s[k] === typeof Z.DEFAULTS[k] && !Object.hasOwn(saved, k)) saved[k] = m.settings[k] = s[k];
        if (object(s.sites)) for (const [h, v] of Object.entries(s.sites)) if ((v === 'always' || v === 'off') && /^[a-z0-9.-]{1,253}$/.test(h) && !Object.hasOwn(m.settings.sites, h)) m.settings.sites[h] = v;
        if (object(s.sites)) saved.sites = m.settings.sites;
        if (Object.keys(saved).length) set.settings = saved;
        await area.set(set);
        return { added };
      })
    };
  };

  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
