/* Replik background: owns the dictionary, the user's words & repliks, the way to Wortgarten and on-device translation. Everyone else asks by message {op, …}. */
(function (Z) {
  'use strict';
  /* Content blockers in Safari also decide about the files of extensions (EasyPrivacy blocks every "/analyse.js"): then say which part is missing. */
  const gone = Object.entries({ core: 'send', captions: 'units', media: 'parseMedia', dict: 'openDict', bund: 'bind', satz: 'analyse', grammar: 'usedPattern', sinn: 'fit', heil: 'heal', store: 'openStore', export: 'toCSV', wortgarten: 'openWortgarten' }).filter(([, f]) => typeof Z[f] !== 'function').map(([file]) => file + '.js');
  if (gone.length) {
    const error = `${Z.browserName || 'Safari'}’deki bir içerik engelleyici Replik’in bir parçasını durdurdu (${gone.join(', ')}). Engelleyiciyi kapatıp yeniden dene.`;
    browser.runtime.onMessage.addListener((m, sender, reply) => { if (m && m.op) reply({ error, kind: 'blocked' }); return false; });
    return;
  }

  const url = p => browser.runtime.getURL(p), root = url('');
  const offline = () => globalThis.navigator?.onLine === false;
  const netError = () => Object.assign(new Error('Altyazı sunucusuna ulaşılamadı; bağlantıyı kontrol edip tekrar dene.'), { kind: 'offline' });
  async function bounded(ms, task, timeout) {
    const stop = new AbortController(); let timer;
    try {
      return await Promise.race([task(stop.signal), new Promise((_, no) => { timer = setTimeout(() => { no(timeout()); stop.abort(); }, ms); })]);
    } finally { clearTimeout(timer); stop.abort(); }
  }
  const S = Z.openStore(browser.storage.local);
  let dict = null, meta = null, native = null, conf = null, run = null;          // native: null unknown · true · false
  const readConf = () => conf ||= fetch(url('wortgarten.json')).then(r => r.ok ? r.json() : null).then(c => c && typeof c.url === 'string' && c.url.trim() && typeof c.key === 'string' && c.key.trim() ? c : null).catch(() => null);
  const W = Z.openWortgarten({ store: S, area: browser.storage.local, config: readConf });
  const D = () => dict ||= Z.openDict(p => fetch(url('dict/' + p)).then(r => { if (!r.ok) throw new Error('Sözlük okunamadı: ' + p); return r.arrayBuffer(); })).catch(e => { dict = null; throw e; });
  const READER = ['lib/core.js', 'lib/captions.js', 'lib/tongue.js', 'lib/sinn.js', 'ui/style.js', 'ui/parts.js', 'ui/card.js', 'reader/text.js', 'reader/reader.js'];
  const VIDEO_FILES = ['lib/core.js', 'lib/captions.js', 'lib/tongue.js', 'lib/sinn.js', 'lib/media.js', 'ui/style.js', 'ui/parts.js', 'ui/card.js', 'youtube/phone.js', 'youtube/panel.js', 'youtube/app.js', 'youtube/titel.js'];
  const MIRROR_FILES = ['lib/core.js', 'lib/captions.js', 'lib/tongue.js', 'lib/sinn.js', 'lib/media.js', 'ui/style.js', 'ui/parts.js', 'ui/card.js', 'youtube/phone.js', 'youtube/panel.js', 'youtube/mirror.js'];

  /* ---------- external subtitle resolution (CORS-safe in background, cached) ---------- */
  /** an address in a home or company network, or this computer */
  function inside(host) {
    const h = host.toLowerCase().replace(/^\[|\]$|\.$/g, ''), v4 = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h);
    if (v4) { const a = +v4[1], b = +v4[2]; return a === 0 || a === 10 || a === 127 || a > 223 || a === 169 && b === 254 || a === 172 && b > 15 && b < 32 || a === 192 && b === 168 || a === 100 && b > 63 && b < 128; }
    if (h.includes(':')) return !/^[23]/.test(h);                       // public IPv6 addresses all begin with 2 or 3
    return !h.includes('.') || /\.(?:localhost|local|lan|home|internal|intranet|corp|arpa)$/.test(h);
  }
  /** the bytes of an answer, or null as soon as there are more than max */
  async function upTo(r, max) {
    if (+r.headers.get('content-length') > max) return null;
    const got = [], from = r.body.getReader(); let n = 0;
    for (;;) {
      const { done, value } = await from.read();
      if (done) break;
      if ((n += value.length) > max) { from.cancel().catch(() => {}); return null; }
      got.push(value);
    }
    const all = new Uint8Array(n); n = 0;
    for (const x of got) { all.set(x, n); n += x.length; }
    return all;
  }

  const imdbCache = new Map(), subListCache = new Map(), subTextCache = new Map(), explains = new Map();
  const putCache = (m, k, v, max) => { m.delete(k); m.set(k, v); if (m.size > max) m.delete(m.keys().next().value); return v; };

  /** null: the service has nothing. No connection, no time or an overloaded service: also null, but trip.net says so, and such an answer is never kept. */
  async function fetchJson(trip, href, ms = 9000, headers = {}) {
    const left = Math.min(ms, trip.deadline - Date.now());
    if (offline() || trip.offline || left <= 0) { trip.net = true; return null; }
    try {
      return await bounded(left, async signal => {
        const r = await fetch(href, { headers, credentials: 'omit', signal });
        if (r.ok) {
          const bytes = await upTo(r, 2_000_000);
          if (bytes) return JSON.parse(new TextDecoder().decode(bytes));
          trip.net = true;
        } else if (r.status === 429 || r.status >= 500) trip.net = true;
        return null;
      }, netError);
    } catch (e) {
      trip.net = true;
      if (e?.name === 'TypeError' || e?.kind === 'offline') trip.offline = true;
      return null;
    }
  }

  const normMatch = s => String(s || '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const releaseYear = s => +(String(s || '').match(/\b(?:19|20)\d{2}\b/) || [])[0] || 0;
  const imdbId = s => /^tt\d{6,9}$/i.test(String(s || '')) ? String(s).toLowerCase() : '';
  const matchesTitle = (queries, labels) => !queries.length || labels.some(label => queries.some(q => normMatch(q) === normMatch(label)));
  const uniqueMedia = rows => {
    const ids = new Map(rows.map(row => [row.type + ':' + row.imdb, row]));
    return ids.size > 1 ? { ambiguous: true } : ids.values().next().value || null;
  };
  function fitsRuntime(runtime, duration) {
    // Only a corroborating check for film-length playback and a known minute runtime.
    const m = /^\s*(\d{2,3})(?:\s*(?:min(?:utes)?\.?)?)\s*$/i.exec(String(runtime || ''));
    return !m || !(duration >= 1800) || Math.abs(+m[1] * 60 - duration) <= Math.max(900, duration * .22);
  }

  async function tmdbToImdb(trip, tmdb, type, queries, year) {
    if (!/^\d{2,9}$/.test(String(tmdb || ''))) return null;
    const where = type === 'series' ? `?x wdt:P4983 "${tmdb}"`
      : type === 'movie' ? `?x wdt:P4947 "${tmdb}"`
      : `{ ?x wdt:P4983 "${tmdb}" } UNION { ?x wdt:P4947 "${tmdb}" }`;
    const sparql = `SELECT ?i ?p ?m ?l (MIN(?date) AS ?y) WHERE { ${where} . ?x wdt:P345 ?i . OPTIONAL { ?x wdt:P4983 ?p } OPTIONAL { ?x wdt:P4947 ?m } OPTIONAL { ?x wdt:P577 ?date } OPTIONAL { ?x rdfs:label ?l . FILTER(LANG(?l) IN ("en","de")) } } GROUP BY ?i ?p ?m ?l LIMIT 12`;
    const d = await fetchJson(trip, 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(sparql), 7000, { Accept: 'application/sparql-results+json' });
    const rows = d && d.results && Array.isArray(d.results.bindings) ? d.results.bindings : [];
    return uniqueMedia(rows.flatMap(r => {
      const imdb = imdbId(r.i?.value), p = r.p?.value, m = r.m?.value;
      // Do not confuse identically numbered TMDB movie and TV entries.
      const kind = p === tmdb && m !== tmdb ? 'series' : m === tmdb && p !== tmdb ? 'movie' : '';
      const title = r.l?.value || '';
      return imdb && kind && (!type || type === kind) && matchesTitle(queries, [title]) && (!year || releaseYear(r.y?.value) === year)
        ? [{ imdb, type: kind, resolvedTitle: title }] : [];
    }));
  }

  async function cinemetaLookup(trip, queries, type, year, duration) {
    const kinds = type ? [type] : ['series', 'movie'];
    const search = q => kinds.map(async kind => {
      const d = await fetchJson(trip, `https://v3-cinemeta.strem.io/catalog/${kind}/top/search=${encodeURIComponent(q)}.json`, 6500);
      const metas = d && Array.isArray(d.metas) ? d.metas : [];
      return metas.slice(0, 12).flatMap(m => {
        const imdb = imdbId(m?.id);
        return imdb && (!m.type || m.type === kind) && matchesTitle(queries, [m.name])
          && (!year || releaseYear(m.releaseInfo) === year)
          && (kind !== 'movie' || fitsRuntime(m.runtime, duration))
          ? [{ imdb, type: kind, resolvedTitle: m.name }] : [];
      });
    });
    return uniqueMedia((await Promise.all(queries.slice(0, 2).flatMap(search))).flat());
  }

  async function wikidataTitleLookup(trip, queries, type, year, duration) {
    const claim = (c, p) => c[p]?.[0]?.mainsnak?.datavalue?.value;
    const search = async q => {
      const s = await fetchJson(trip, `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(q)}&language=de&format=json&limit=5&origin=*`, 4000);
      const hits = (s && Array.isArray(s.search) ? s.search : []).filter(x => /^Q\d+$/.test(x?.id || ''));
      if (!hits.length) return [];
      const ids = hits.map(x => x.id).join('|');
      const ent = await fetchJson(trip, `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(ids)}&props=claims|labels&languages=de|en&format=json&origin=*`, 4000);
      return hits.flatMap(h => {
        const e = ent?.entities?.[h.id], c = e?.claims;
        if (!c) return [];
        const imdb = imdbId(claim(c, 'P345')), tv = !!claim(c, 'P4983'), film = !!claim(c, 'P4947');
        const kind = tv && !film ? 'series' : film && !tv ? 'movie' : '';
        const labels = [e.labels?.de?.value, e.labels?.en?.value, h.label].filter(Boolean);
        const years = (c.P577 || []).map(row => releaseYear(row?.mainsnak?.datavalue?.value?.time)).filter(Boolean);
        const runtime = claim(c, 'P2047');
        const matchesLength = !(runtime && String(runtime.unit).endsWith('/Q7727')) || fitsRuntime(+runtime.amount, duration);
        return imdb && kind && (!type || type === kind) && matchesTitle(queries, labels)
          && (!year || Math.min(...years) === year) && (kind !== 'movie' || matchesLength)
          ? [{ imdb, type: kind, resolvedTitle: labels[0] }] : [];
      });
    };
    return uniqueMedia((await Promise.all(queries.slice(0, 2).map(search))).flat());
  }

  async function resolveImdb(trip, meta, duration) {
    if (meta.imdb) return { imdb: meta.imdb, type: meta.type, resolvedTitle: meta.title || meta.origTitle || '' };
    const queries = [...new Map([meta.origTitle, meta.title].filter(normMatch).map(q => [normMatch(q), q])).values()];
    const ck = [meta.tmdb, meta.type, ...queries.map(normMatch), meta.year || '', Math.round((+duration || 0) / 60)].join('|');
    if (imdbCache.has(ck)) return imdbCache.get(ck);

    const jobs = [meta.tmdb ? tmdbToImdb(trip, meta.tmdb, meta.type, queries, meta.year) : null,
      queries.length ? cinemetaLookup(trip, queries, meta.type, meta.year, duration) : null];
    const [wd, cm] = await Promise.all(jobs);
    // If two independently strong candidates disagree, leave the choice to the
    // viewer (more specific title/year or an explicit IMDb link).
    const verifiedId = wd?.imdb ? wd : null, verifiedTitle = cm?.imdb ? cm : null;
    let hit = verifiedId && verifiedTitle ? uniqueMedia([verifiedId, verifiedTitle]) : verifiedId || verifiedTitle;
    if (!hit && !wd && !cm && queries.length) hit = await wikidataTitleLookup(trip, queries, meta.type, meta.year, duration);
    if (!hit?.imdb) return null;
    if (!trip.net) putCache(imdbCache, ck, hit, 80);
    return hit;
  }

  const injections = new Map();
  function injectFrame(tabId, frameId, files, withCss) {
    const key = tabId + ':' + frameId + ':' + withCss;
    if (injections.has(key)) return injections.get(key);
    const target = { tabId, frameIds: [frameId] };
    const p = (async () => {
      try {
        const [chk] = await browser.scripting.executeScript({ target, func: k => window[k[0]] === k[1], args: [[withCss ? '__zeileAttached' : '__zeileMirror', root]] });
        if (chk && chk.result) return true;
        if (withCss && browser.scripting.insertCSS) await browser.scripting.insertCSS({ target, files: ['youtube/page.css'] }).catch(() => {});
        await browser.scripting.executeScript({ target, files });
        await browser.scripting.executeScript({ target, func: k => { window[k[0]] = k[1]; }, args: [[withCss ? '__zeileAttached' : '__zeileMirror', root]] });
        return true;
      } catch { return false; }
    })().finally(() => injections.delete(key));
    injections.set(key, p); return p;
  }

  /** What is kept of a word. tr is Turkish only; for a word read from its parts the meaning is a guess ("made"), which the user confirms. */
  function record(e, h) {
    const few = (list, lang) => (list && list.length ? list.slice(0, 3) : h[3] === lang && h[4] ? [h[4]] : []).join('; ');
    return { w: h[0], cls: h[1], rank: h[2], tr: e.made ? '' : few(e.tr, 't'), en: e.made ? '' : few(e.en, 'e'), made: e.made ? h[4] || 1 : undefined,
      pl: e.pl && e.pl.slice(0, 2), gen: e.gen, st: e.st, v: e.v, aux: e.aux, rx: e.rx, ipa: e.ipa, q: e.q };
  }

  const state = async () => ({ ...(await S.state()), garden: await W.marks() });

  /** Sends what is waiting; the alarm comes back for what could not go out now. */
  function kick() {
    return run = W.flush().catch(e => console.error('Replik', e)).then(async () => {
      if (!browser.alarms) return;
      const s = await W.state();
      if (s.ready && s.on && s.pending) await browser.alarms.create('wg', { periodInMinutes: 10 }); else await browser.alarms.clear('wg');
    }).catch(() => {});
  }

  /** dictionary entry, or one put together from its parts (string id) */
  const lookup = async (d, id) => typeof id === 'string' ? Z.madeEntry(d, id) : { h: d.head(id), e: await d.entry(id) };

  /** "warten" + "auf" -> the pattern that explains the case */
  async function demand(d, verbs, prep) {
    for (const id of verbs || []) {
      const { e } = await lookup(d, id);
      if (!e || !e.pat) continue;
      const i = Z.usedPattern(e.pat, [{ t: prep }]);
      if (i >= 0) return { w: e.w, pat: e.pat[i] };
    }
    return null;
  }

  const tell = async msg => {
    let t;
    const limit = ['translate', 'hear'].includes(msg.op) ? 120000 : msg.op === 'prepare' ? 75000 : 14000;
    try { return await Promise.race([Z.sendDevice ? Z.sendDevice(msg) : browser.runtime.sendNativeMessage('zeile', msg), new Promise(ok => { t = setTimeout(ok, limit, { ok: false, error: 'failed' }); })]); }
    finally { clearTimeout(t); }
  };
  async function callNative(msg) {
    try {
      const r = await tell(msg);
      if (!r || r.error !== 'failed') native = !!(r && r.ok);                     // one sentence that failed does not switch the translation off
      return r;
    } catch (e) { native = false; return null; }
  }

  /** Which meaning a word has in this sentence: the language model is asked twice, once with the bare words and once with explanations and the Turkish line.
      Only the same answer both times counts (measured: 21 right, 3 wrong, 11 left open where the Turkish line says nothing; one question alone: 26 right, 9 wrong). */
  const senses = new Map(); let mute = false;
  async function choose(word, e, text, tr) {
    const about = o => { const d = (e.s || []).filter(s => s.d && (s.t || []).includes(o)).slice(0, 2).map(s => s.d.slice(0, 80)).join(' / '); return d ? `${o} (${d})` : o; };
    const q = (text, options) => tell({ op: 'choose', text, options }).catch(() => null).then(r => {
      if (r && r.ok) return r.i;
      if (!r || !['failed', 'modelNotReady'].includes(r.error)) mute = true;                  // no app or no model on this device: do not ask for every word
      throw new Error('model');
    });
    const a = await q(`Satz: „${text}“\nWelches türkische Wort übersetzt „${word}“ in diesem Satz richtig?`, e.tr);
    const b = await q(`Satz: „${text}“\n${tr ? `Türkische Übersetzung: „${tr}“\n` : ''}Welche türkische Bedeutung hat „${word}“ in diesem Satz?`, e.tr.map(about));
    return a === b && e.tr[a] ? a : -1;
  }

  /** The files only load the reader (once per page); `op` says what to do: 'read' on/off, 'look' for the selected text */
  async function readPage(tab, op = 'read', text) {
    const run = x => browser.scripting.executeScript({ target: { tabId: tab.id }, ...x });
    let old = false;
    try {
      [{ result: old }] = await run({ func: u => (globalThis.browser ||= globalThis.chrome).runtime.getURL('') !== u, args: [url('')] });
      if (!old) await run({ files: READER });
    } catch (e) { console.warn('Replik', e); throw new Error(`${Z.browserName} bu sayfada eklentilere izin vermiyor.`); }
    // a page that was open while Replik was replaced keeps the dead copy until it is loaded again
    if (old) return void run({ func: () => { if (confirm('Replik güncellendi. Sayfa yenilensin mi?')) location.reload(); } }).catch(() => {});
    await Z.tell(tab.id, op, text);
  }

  const OPS = {
    ping: () => true,
    async boot(_, sender) {
      const tabId = sender && sender.tab && sender.tab.id;
      const frameId = sender && sender.frameId || 0;
      const framesP = frameId > 0 && tabId != null && browser.scripting
        ? browser.scripting.executeScript({ target: { tabId, allFrames: true }, func: () => location.href })
          .then(res => res.map(r => r && r.result).filter(u => typeof u === 'string' && /^https?:\/\//i.test(u))).catch(() => [])
        : Promise.resolve([]);
      const [s, d, frameUrls] = await Promise.all([state(), S.days(1), framesP]);
      return { ...s, todaySec: d[0].l, tabUrl: sender && sender.tab && sender.tab.url || '', tabTitle: sender && sender.tab && sender.tab.title || '', frameId, frameUrls };
    },
    /** Stateless relay between an embedded player frame and the top page of the same tab. */
    async relay({ to, msg }, sender) {
      const tabId = sender && sender.tab && sender.tab.id;
      if (tabId == null) return false;
      const opt = typeof to === 'number' ? { frameId: to } : undefined;
      try { await browser.tabs.sendMessage(tabId, { zeileRelay: true, from: sender.frameId || 0, msg }, opt); return true; } catch { return false; }
    },
    /** Called by probe.js when a qualifying <video> is found on any website: injects Zeile only into that frame (plus mirror.js in top frame when embedded). */
    async attach(_, sender) {
      const tabId = sender && sender.tab && sender.tab.id;
      const frameId = sender && typeof sender.frameId === 'number' ? sender.frameId : 0;
      if (tabId == null) return false;
      const ok = await injectFrame(tabId, frameId, VIDEO_FILES, true);
      if (ok && frameId > 0) await injectFrame(tabId, 0, MIRROR_FILES, false);
      return ok;
    },
    /** Manual 1-click video attachment from the popup (works via activeTab even when "All Websites" permission is not granted). */
    async attachTab({ tabId }) {
      const tab = tabId != null ? { id: tabId } : (await browser.tabs.query({ active: true, currentWindow: true }))[0];
      if (!tab || tab.id == null) return { ok: false };
      let hits = [];
      try {
        hits = await browser.scripting.executeScript({
          target: { tabId: tab.id, allFrames: true },
          func: () => {
            const KNOWN = '.jwplayer, .video-js, .plyr, .artplayer-app, .shaka-video-container, [data-player], #vplayer, .fp-player, media-controller, media-player, mux-player, .rp, .fluid_video_wrapper, .dplayer, .clappr-player';
            const vids = [...document.querySelectorAll('video')];
            const best = vids.reduce((m, v) => { const r = v.getBoundingClientRect(); const a = r.width * r.height; return a > m ? a : m; }, 0);
            const known = !!document.querySelector(KNOWN);
            let iframeHost = '';
            if (window === window.top && !vids.length) {
              let bestIf = 0;
              for (const f of document.querySelectorAll('iframe[src]')) {
                const r = f.getBoundingClientRect(), a = r.width * r.height;
                if (r.width >= 240 && r.height >= 135 && a > bestIf) {
                  try { const u = new URL(f.src); if (u.origin !== location.origin) { bestIf = a; iframeHost = u.hostname; } } catch {}
                }
              }
            }
            return { area: best, count: vids.length, known, top: window === window.top, iframeHost };
          }
        });
      } catch { return { ok: false, error: `${Z.browserName} bu sayfada eklentilere izin vermiyor.` }; }
      const pick = hits.filter(r => r && r.result && (r.result.count > 0 || r.result.known))
        .sort((a, b) => (b.result.area || 0) - (a.result.area || 0) || (b.result.known ? 1 : 0) - (a.result.known ? 1 : 0))[0];
      if (!pick) {
        const topHit = hits.find(r => r && r.result && r.result.top && r.result.iframeHost);
        return { ok: false, none: true, iframeHost: topHit ? topHit.result.iframeHost : '' };
      }
      const ok = await injectFrame(tab.id, pick.frameId || 0, VIDEO_FILES, true);
      if (ok && (pick.frameId || 0) > 0) await injectFrame(tab.id, 0, MIRROR_FILES, false);
      return { ok, frameId: pick.frameId || 0 };
    },
    /** Viewer-initiated search (Wikidata / Cinemeta -> OpenSubtitles v3). */
    async extSubs({ meta, query, duration }) {
      const info = query ? Z.parseQuery(query) : Z.parseMedia(meta || {});
      if (!info.imdb && !info.tmdb && !info.title && !info.origTitle) return { ok: false, tracks: [] };
      const trip = { net: false, deadline: Date.now() + 6500 }, id = await resolveImdb(trip, info, duration);
      if (!id || !id.imdb) return { ok: false, tracks: [], net: trip.net };
      const type = id.type || 'movie';
      const bounded = (n, max) => Number.isInteger(n) && n > 0 && n <= max ? n : 0;
      const season = type === 'series' ? bounded(info.season, 99) : 0;
      const episode = type === 'series' ? bounded(info.episode, 999) : 0;
      const result = { imdb: id.imdb, resolvedTitle: id.resolvedTitle || info.title, type, season, episode };
      if (type === 'series' && (!season || !episode)) return { ...result, ok: false, tracks: [], needsEpisode: true };

      trip.net = false; // Metadata lookup succeeded even if an optional service was offline.
      const key = `${type}:${id.imdb}:${season}:${episode}`;
      let raw = subListCache.get(key);
      if (!raw) {
        const path = type === 'series' ? `series/${id.imdb}:${season}:${episode}` : `movie/${id.imdb}`;
        const d = await fetchJson(trip, `https://opensubtitles-v3.strem.io/subtitles/${path}.json`, 11000);
        raw = d && Array.isArray(d.subtitles) ? d.subtitles : [];
        if (!trip.net) putCache(subListCache, key, raw, 60);
      }
      if (!raw.length && !trip.net && !id.type && info.imdb) {
        // An IMDb ID by itself does not tell us whether it is a show. If a
        // movie lookup was empty, confirm the series ID without guessing S/E.
        const d = await fetchJson(trip, `https://v3-cinemeta.strem.io/meta/series/${id.imdb}.json`, 4500);
        if (imdbId(d?.meta?.id) === id.imdb && d.meta.type === 'series') {
          return { ...result, type: 'series', resolvedTitle: d.meta.name, ok: false, tracks: [], needsEpisode: true };
        }
      }
      const tracks = Z.rankSubs(raw, { duration, season, episode });
      return { ...result, ok: tracks.length > 0, tracks, net: !tracks.length && trip.net };
    },
    /** Fetches an external https subtitle text from the background (avoids iframe CORS/CSP restrictions). */
    async fetchSub({ url: href }, sender) {
      let u, page = '';
      try { u = new URL(String(href || '')); } catch { throw new Error('Altyazı adresi geçersiz.'); }
      try { page = new URL(sender.url).origin; } catch {}
      // the background reaches further than a page does: it must not be sent into the viewer's own network
      const may = u => !u.username && !u.password && (/^https?:$/.test(u.protocol) && u.origin === page || u.protocol === 'https:' && !inside(u.hostname));
      if (!may(u)) throw new Error('Altyazı adresi güvenli değil.');
      if (subTextCache.has(u.href)) return { text: subTextCache.get(u.href) };
      if (offline()) throw netError();
      return bounded(6500, async signal => {
        let r;
        try { r = await fetch(u.href, { credentials: 'omit', redirect: 'error', signal }); }
        catch { throw netError(); }
        if (r.url && !may(new URL(r.url))) throw new Error('Altyazı adresi güvenli değil.');
        if (!r.ok) throw new Error('Altyazı indirilemedi; başka bir kaynak dene (' + r.status + ').');
        const buf = await upTo(r, 4_000_000);
        if (!buf || !buf.length) throw new Error('Altyazı dosyası geçersiz; başka bir kaynak dene.');
        const text = Z.decodeSub ? Z.decodeSub(buf) : new TextDecoder().decode(buf);
        return { text: putCache(subTextCache, u.href, text, 16) };
      }, netError);
    },
    async meta() { return meta ||= await (await fetch(url('dict/meta.json'))).json(); },
    async analyse({ lines, apart }) { return Z.analyse(await D(), lines, apart); },
    async search({ q, limit }) {
      const d = await D(), st = await state();
      return d.search(q, limit).map(({ id, h }) => ({ id, h, s: Z.status(st, h[0], h[1], h[2]) }));
    },
    /** Everything the word card shows. text + i = where the word was met; verbs = verb ids of the same line. */
    async entry({ id, code, form, text, i, verbs }) {
      const d = await D(), { h, e } = await lookup(d, id);
      if (!h || !e) throw new Error('Sözlükte bulunamadı');
      const key = Z.key(h[0], h[1]), st = await state(), wg = await W.state(), rec = (await S.load()).words[key] || null;
      const out = { id, e, h, key, s: Z.status(st, h[0], h[1], h[2]), saved: rec, garden: await W.find(h[0], h[1]), wg: { ready: wg.ready, on: wg.on }, note: Z.formNote(code, form || h[0], h[1], e), use: -1 };
      if (text != null && i >= 0) {
        const words = Z.words(text);
        if (h[1][0] === 'n') {
          const c = Z.nounCase(text, words, i, h[1], code, !!(e.pl && e.pl.includes(h[0])));
          if (c && (c.only || (c.label && c.label.length < 36))) { out.cas = c; if (c.prep) out.demand = await demand(d, verbs, c.prep); }
        }
        if (h[1] === 'r') out.demand = await demand(d, verbs, h[0].toLowerCase());
        if (e.pat) out.use = Z.usedPattern(e.pat, words);
        if (h[1] === 'r') { const n = words[i + 1], c = n && d.forms(n.t)[0]; const z = c && (c[1] === 'zu' || d.head(c[0])[1] === 'v') ? Z.zuNote(words, i, true) : ''; if (z) out.note = z; }
      }
      return out;
    },
    /** Which of the Turkish meanings (entry.tr) the word text[a…b] has here -> {i, by}: 'tr' it is in the Turkish line · 'ki' chosen by the model on the device · -1 not sure */
    /** what is broken in a German subtitle file written by people, put right: { cues, did } or {} */
    async heal({ cues }) { return Array.isArray(cues) && cues.length ? Z.heal(await D(), cues) || {} : {}; },
    async sense({ id, text, tr }) {
      const { h, e } = await lookup(await D(), id), no = { i: -1, by: '' };
      if (!e || !e.tr || !e.tr.length || !text) return no;
      const i = Z.fit(e.tr, tr);
      if (i >= 0) return { i, by: 'tr' };
      if (e.tr.length < 2 || e.tr.length > 12 || mute) return no;
      const key = [id, text, tr].join('|');
      let p = senses.get(key);
      if (!p) {
        senses.set(key, p = choose(h[0], e, text.slice(0, 400), String(tr || '').slice(0, 400)));
        p.catch(() => senses.delete(key));
        if (senses.size > 400) senses.delete(senses.keys().next().value);
      }
      const k = await Promise.race([p, new Promise(ok => setTimeout(ok, 2500, -1))]).catch(() => -1);
      return k >= 0 ? { i: k, by: 'ki' } : no;
    },
    /** saved word ("Glück|nn") -> dictionary entry number, or the id put together from its parts */
    async find({ key }) {
      const d = await D(), at = key.lastIndexOf('|'), w = key.slice(0, at), cls = key.slice(at + 1);
      const hit = d.forms(w).find(([id]) => { const hd = d.head(id); return hd && hd[0] === w && hd[1] === cls; });
      if (hit) return hit[0];
      const made = Z.analyse(d, [w]).lines[0].map(t => t.c[0] && t.c[0][0]).find(id => typeof id === 'string');
      return made || null;
    },
    /** Keeps the word and starts sending it to Wortgarten. "send" tells how that went. */
    async save({ id, ex, pic }) {
      const { h, e } = await lookup(await D(), id);
      if (!h || !e) throw new Error('Kelime sözlükte bulunamadı; başka bir biçimini dene.');
      const r = await S.save(record(e, h), example(ex), pic);
      kick(); return r;
    },
    /** many at once: [{id, ex, pic}] */
    async saveMany({ list }) {
      const d = await D(), batch = [];
      for (const x of list) {
        const { h, e } = await lookup(d, x.id);
        if (!h || !e) throw new Error('Kelime sözlükte bulunamadı; listeyi yenileyip tekrar dene.');
        batch.push({ d: record(e, h), ex: example(x.ex), pic: x.pic });
      }
      await S.saveMany(batch);
      kick(); return list.length;
    },
    /** waits for the transfer that is under way: {rec, wg} */
    async send({ key }) { await (run || kick()); return { rec: key ? (await S.load()).words[key] || null : null, wg: await W.state() }; },
    /** send what is waiting and look at what is in Wortgarten now */
    async sync() { await kick(); await W.refresh(); return W.state(); },
    /** "Geri al": out of the list and out of Wortgarten. left: the card stays there, somebody has studied it already. */
    async undo({ key }) {
      const rec = await W.undo(key); await kick();
      const wg = await W.state(), c = rec && !wg.problem ? await W.find(rec.w, rec.cls) : null;
      return { rec, wg, left: !!(c && c.id === rec.wg.id) };
    },
    /** "Listeden kaldır": a word that is still waiting is never sent; one that arrived stays in Wortgarten. */
    async unsave({ key }) {
      const r = (await S.load()).words[key];
      if (!r || r.wg.s !== 'wait') return S.unsave(key);
      const rec = await W.undo(key); kick(); return rec;
    },
    async restore({ rec }) { const r = await W.redo(rec); kick(); return r; },
    async again({ key }) { const r = await S.again(key); kick(); return r; },
    async patch({ key, p, before }) { const r = await S.patch(key, p, before); if (p.tr) kick(); return r; },

    wortgarten: () => W.state(),
    async wortgartenSite() { const c = await readConf(); return { url: c && c.site || '' }; },
    signIn: ({ email, password }) => W.signIn(email, password),
    sendCode: ({ email }) => W.sendCode(email),
    verifyCode: ({ email, code }) => W.verifyCode(email, code),
    signOut: () => W.signOut(),
    /** max: ms; look again when the list of Wortgarten's words is older than this */
    async garden({ max }) { const at = max == null ? (await W.state()).at : await W.refresh({ older: max }); return { garden: await W.marks(), at }; },

    known: ({ key, v }) => S.known(key, v),
    knownMany: ({ keys }) => S.knownMany(keys),
    settings: ({ p }) => S.settings(p),
    news: ({ done }) => S.news(done === true),
    site: ({ host, v }) => S.site(host, v),
    words: () => S.words(),
    quotes: () => S.quotes(),
    saveQuote: ({ d, pic }) => S.saveQuote(d, pic),
    unsaveQuote: ({ id }) => S.unsaveQuote(id),
    restoreQuote: ({ rec }) => S.restoreQuote(rec),
    patchQuote: ({ id, p }, sender, own) => S.patchQuote(id, p, !own),
    removeVideo: ({ id }) => S.removeVideo(id),
    /* the library: German texts that can be read again without the internet */
    shelf: () => S.shelf(),
    shelved: ({ id }) => S.shelved(id),
    async shelve({ d }) { return d && d.kind === 'video' && !(await S.load()).settings.texts ? null : S.shelve(d); },
    unshelve: ({ id }) => S.unshelve(id),
    dropTexts: () => S.dropTexts(),
    spot: ({ id, t }) => S.spot(id, t),
    met: ({ list }) => S.met(list),
    dropPics: () => S.dropPics(),
    pick: ({ id, v }) => S.pick(id, v && fields(v, ['id', 'name', 'lang', 'off', 'fpsRate', 'text', 'track'])),
    picked: ({ id }) => S.picked(id),

    listened: ({ sec }) => S.listened(sec),
    video: ({ v }) => S.video(fields(v, ['id', 'url', 'poster', 'title', 'channel', 'sec', 'cov', 'fresh', 'pos', 'de', 'trl', 'p'])),
    async today() {
      const st = await S.state();
      const [words, quotes, days, vids, wg] = await Promise.all([S.words(), S.quotes(), S.days(30), S.videos(), W.state()]);
      const now = Z.day();
      return { days: days.slice(-7), month: days, goal: st.settings.goal, words: words.length, quotes: quotes.length, added: words.filter(r => Z.day(new Date(r.at)) === now).length, vids, wg };
    },
    days: ({ n }) => S.days(n),

    /** lines [{h, t}] -> {tr: {h: text}, native}. Order: cache, then Apple's on-device translation (peek: only the cache). Never a web service. */
    async translate({ vid, lines, from = 'de', to = 'tr', peek }) {
      const have = vid ? await S.cached(vid) : {}, tr = {}, todo = [], key = h => from === 'de' && to === 'tr' ? h : `${from}>${to}:${h}`;
      for (const l of lines) have[key(l.h)] ? tr[l.h] = have[key(l.h)] : todo.push(l);
      if (!todo.length || peek) return { tr, native: todo.length ? (from === 'de' && to === 'tr' ? native : null) : true };
      const r = from === 'de' && to === 'tr'
        ? await callNative({ op: 'translate', from, to, texts: todo.map(l => l.t) })
        : await tell({ op: 'translate', from, to, texts: todo.map(l => l.t) }).catch(() => null);
      if (!r || !r.ok) return { tr, native: false, why: r && r.error || 'app' };       // not `error`: Z.send throws on that
      const fresh = {};
      (Array.isArray(r.texts) ? r.texts : []).slice(0, todo.length).forEach((t, i) => { if (typeof t === 'string' && t) fresh[key(todo[i].h)] = tr[todo[i].h] = t; });
      if (vid) await S.cache(vid, fresh);
      return { tr, native: true };
    },
    async canTranslate({ from, to = 'de' }) {
      const r = await tell({ op: 'status', from, to }).catch(() => null);
      return { ok: !!(r && r.ok), state: r && r.state || 'unsupported' };
    },
    /** pieces of a caption track [{h, t}] -> {text: {h: the same with marks and capitals}, why}: cache, then the language model on the device. why: 'busy', 'failed' or why there is no model */
    async mend({ vid, parts, peek }) {
      const have = await S.cached(vid), text = {}, todo = [], key = p => 'm:' + p.h;
      for (const p of parts) have[key(p)] ? text[p.h] = have[key(p)] : todo.push(p);
      if (!todo.length || peek) return { text };
      const r = await tell({ op: 'mend', texts: todo.map(p => p.t) }).catch(() => null);
      if (!r || !r.ok) return { text, why: r && r.error || 'app' };
      const fresh = {};
      (Array.isArray(r.texts) ? r.texts : []).slice(0, todo.length).forEach((t, i) => { if (typeof t === 'string' && t) fresh[key(todo[i])] = text[todo[i].h] = t; });
      await S.cache(vid, fresh);
      return { text };
    },
    /** Deterministic, dictionary-backed Turkish grammatical breakdown for one German sentence -> { ok: true, notes } or { ok: false, why }. Zero hallucinations, works on every device. */
    async explain({ text } = {}) {
      const clean = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
      if (clean.length < 2) return { ok: false, why: 'input' };
      if (explains.has(clean)) {
        const hit = explains.get(clean);
        putCache(explains, clean, hit, 150);
        return { ok: true, notes: hit.slice() };
      }
      const notes = await Z.explain(await D(), clean);
      if (!notes.length) return { ok: false, why: 'empty' };
      putCache(explains, clean, notes, 150);
      return { ok: true, notes: notes.slice() };
    },
    /** what the device can do; `lang`: whether it can also write down speech in this language → `hear[lang]` */
    async native({ lang } = {}) { const r = await callNative({ op: 'status', ...(lang && { lang }) }); return r || { ok: false }; },
    /** 16 kHz sound as base64 → {words: [[from, to, word, confidence]]} from Apple's speech recognition on this device, or {why}. Never a web service. */
    async hear({ pcm, lang = 'de' }) { const r = await tell({ op: 'hear', pcm, lang }).catch(() => null); return r && r.ok ? { words: r.words || [] } : { words: null, why: r && r.error || 'app' }; },
    /** takes the speech model of a language into use and lets the system download it if it is missing → its state */
    async prepare({ lang = 'de' } = {}) { const r = await tell({ op: 'prepare', lang }).catch(() => null); return { state: r && r.state || 'app' }; },

    async export({ kind }) {
      const list = (await S.words()).sort((a, b) => b.at - a.at);
      if (kind === 'csv') return Z.toCSV(list);
      if (kind === 'anki') return Z.toAnki(list);
      if (kind === 'wortgarten') return JSON.stringify(Z.toWortgarten(list), null, 1);
      return JSON.stringify(await S.backup());
    },
    /** A Replik or legacy Zeile backup is merged: what is here stays. */
    async import({ text }) {
      let b;
      try { b = JSON.parse(text); } catch { throw new Error('Dosya okunamadı. Replik’ten indirdiğin yedek dosyasını seç.'); }
      if (!b || (b.app !== 'replik' && b.app !== 'zeile')) throw new Error('Bu dosya bir Replik veya Zeile yedeği değil. Replik’ten indirdiğin yedek dosyasını seç.');
      const r = await S.merge(b); kick(); return r;
    },

    async home({ hash }) { await browser.tabs.create({ url: url('pages/home.html') + (hash ? '#' + hash : '') }); return true; },
    async read({ tab }) { await readPage(tab || (await browser.tabs.query({ active: true, currentWindow: true }))[0]); return true; }
  };

  // Default deny: extension pages may manage the library, backup and account; web content cannot.
  const contentOps = new Set(('ping boot attach relay extSubs fetchSub analyse entry heal sense save saveMany send undo again patch garden ' +
    'known knownMany settings saveQuote unsaveQuote patchQuote shelve met pick picked listened video translate canTranslate mend explain native home').split(' '));
  const contentSettings = new Set('de tr trLang size place gender sign markNew hoverPause autoPause follow slowRate mend foreign known aboutTr'.split(' '));
  const shape = x => x && typeof x === 'object' && !Array.isArray(x);
  const str = (x, n) => typeof x === 'string' && x.length <= n;
  const maybe = (x, f) => x == null || f(x);
  const list = (x, max, f) => Array.isArray(x) && x.length <= max && x.every(f);
  const id = x => str(x, 190) && x.length > 0;
  const index = x => Number.isInteger(x) && x >= 0;
  const wordId = x => index(x) || id(x);
  const number = Number.isFinite;
  const lang = x => typeof x === 'string' && /^[a-z]{2,3}$/.test(x);
  const hash = x => str(x, 100) && x.length > 0 && !Object.hasOwn(Object.prototype, x);
  const pic = x => str(x, 400000);
  const keys = x => id(x) && x.includes('|');
  const fields = (x, names) => Object.fromEntries(Object.entries(x || {}).filter(([k]) => names.includes(k)));
  const exFields = ['de', 'tr', 'form', 'title', 'url', 't', 'auto', 'trAuto', 'textId'];
  const example = x => x == null ? null : fields(x, exFields);
  const ex = x => shape(x) && Object.entries(example(x)).every(([k, v]) => v == null ||
    (k === 't' ? number(v) : k === 'auto' || k === 'trAuto' ? typeof v === 'boolean' || v === 0 || v === 1 : str(v, k === 'url' ? 4096 : 6000)));
  const packet = (x, max) => shape(x) && JSON.stringify(x).length <= max;
  const rows = (x, peek) => list(x, peek ? 20000 : 256, a => shape(a) && hash(a.h) && str(a.t, 12000));
  const validates = {
    relay: m => maybe(m.to, index) && packet(m.msg, 16_000_000) && str(m.msg.kind, 24),
    fetchSub: m => str(m.url, 4096),
    extSubs: m => maybe(m.query, x => str(x, 300)) && maybe(m.meta, x => packet(x, 20000)) && maybe(m.duration, number),
    analyse: m => list(m.lines, 30000, x => str(x, 16000)) && m.lines.reduce((n, t) => n + t.length, 0) <= 3_000_000,
    entry: m => wordId(m.id) && maybe(m.text, x => str(x, 16000)) && maybe(m.code, x => str(x, 60)) &&
      maybe(m.form, x => str(x, 190)) && maybe(m.i, x => Number.isInteger(x) && x >= -1) && maybe(m.verbs, x => list(x, 200, wordId)),
    heal: m => list(m.cues, 30000, x => Array.isArray(x) && number(x[0]) && number(x[1]) && str(x[2], 16000)) && packet(m, 4_000_000),
    sense: m => wordId(m.id) && maybe(m.text, x => str(x, 16000)) && maybe(m.tr, x => str(x, 16000)),
    save: m => wordId(m.id) && maybe(m.ex, ex) && maybe(m.pic, pic),
    saveMany: m => list(m.list, 500, x => shape(x) && validates.save(x)) && packet(m, 8_000_000),
    send: m => maybe(m.key, keys), undo: m => keys(m.key), again: m => keys(m.key),
    patch: (m, own) => keys(m.key) && packet(m.p, 50000) && (own || Object.keys(m.p).every(k => k === 'tr')) &&
      maybe(m.p.tr, x => str(x, 6000)) && maybe(m.p.note, x => str(x, 6000)) && maybe(m.p.ex, x => list(x, 5, ex)),
    garden: m => maybe(m.max, x => number(x) && x >= 0),
    known: m => keys(m.key) && [0, 1, true, false, null, undefined].includes(m.v),
    knownMany: m => list(m.keys, 2000, keys),
    settings: (m, own) => packet(m.p, 4000) && (own || Object.keys(m.p).every(k => contentSettings.has(k))),
    saveQuote: m => packet(m.d, 22000) && str(m.d.de, 12000) && maybe(m.pic, pic),
    unsaveQuote: m => id(m.id), patchQuote: (m, own) => id(m.id) && packet(m.p, 4000) && (own || Object.keys(m.p).every(k => k === 'tr')),
    shelve: (m, own) => packet(m.d, 18_000_000) && id(m.d.id) && (own || ['video', 'page'].includes(m.d.kind)),
    met: m => list(m.list, 2000, x => shape(x) && keys(x.k) && maybe(x.url, u => str(u, 4096)) && maybe(x.title, t => str(t, 1000))),
    pick: m => id(m.id) && maybe(m.v, x => packet(x, 650000)), picked: m => id(m.id),
    listened: m => number(m.sec) && m.sec >= 0,
    video: m => packet(m.v, 430000) && id(m.v.id),
    translate: m => maybe(m.vid, id) && rows(m.lines, m.peek === true) && packet(m, 5_000_000) && maybe(m.from, lang) && maybe(m.to, lang),
    canTranslate: m => lang(m.from) && maybe(m.to, lang),
    mend: m => id(m.vid) && rows(m.parts, m.peek === true) && packet(m, 5_000_000),
    explain: m => typeof m.text !== 'string' || str(m.text, 16000),
    home: (m, own) => maybe(m.hash, x => str(x, 150) && (own || /^(bugun|ayarlar)$/.test(x))),
    days: m => maybe(m.n, x => index(x) && x <= 3660),
    hear: m => str(m.pcm, 4_000_000) && maybe(m.lang, lang),
    prepare: m => maybe(m.lang, lang)
  };
  // The content card needs transfer state and example matches, not account details or private notes.
  function contentReply(op, r) {
    const card = x => x && ({ ...fields(x, ['at', 'tr', 'made']), wg: { s: x.wg.s }, ex: x.ex.map(e => ({ de: e.de })) });
    switch (op) {
      case 'send': return { rec: card(r.rec), wg: fields(r.wg, ['ready', 'on', 'ended']) };
      case 'undo': return { left: r.left };
      case 'save': case 'patch': case 'again': return card(r);
      case 'entry': return { ...r, saved: r.saved && { ...card(r.saved), ...fields(r.saved, ['k', 'ex', 'met', 'last']) } };
      case 'saveQuote': case 'patchQuote': case 'unsaveQuote': return r && { id: r.id };
      default: return r;
    }
  }
  browser.runtime.onMessage.addListener((m, sender, reply) => {
    const address = sender?.url || '', own = address.startsWith(root) &&
      /^pages\/[a-z0-9-]+\.html(?:[?#]|$)/i.test(address.slice(root.length));
    const content = index(sender?.tab?.id) && /^https?:\/\//i.test(address);
    const fail = error => { reply({ error, kind: 'failed' }); return false; };
    if (!shape(m) || typeof m.op !== 'string' || !Object.hasOwn(OPS, m.op) ||
        (sender?.id && browser.runtime.id && sender.id !== browser.runtime.id) ||
        (!own && (!content || !contentOps.has(m.op)))) return fail('Bu istek burada kullanılamaz; Replik sayfasından tekrar dene.');
    try {
      if (Object.hasOwn(validates, m.op) && !validates[m.op](m, own)) return fail('İstek geçersiz veya çok büyük; küçültüp tekrar dene.');
    } catch { return fail('İstek geçersiz veya çok büyük; küçültüp tekrar dene.'); }
    Promise.resolve().then(() => OPS[m.op](m, sender, own)).then(r => own ? r : contentReply(m.op, r)).then(r => reply(r === undefined ? null : r), e => {
      reply({ error: e instanceof TypeError ? 'İşlem tamamlanamadı; sayfayı yenileyip tekrar dene.' : String(e?.message || e), kind: e?.kind || 'failed' });
    });
    return true;
  });

  if (browser.commands) browser.commands.onCommand.addListener((c, tab) => { if (c === 'read-page') OPS.read({ tab }).catch(() => {}); });

  if (browser.contextMenus) {
    const add = () => browser.contextMenus.create({ id: 'zeile-look', title: 'Replik: “%s” ne demek?', contexts: ['selection'] }, () => void browser.runtime.lastError);
    browser.runtime.onInstalled.addListener(() => browser.contextMenus.removeAll().then(add, add));
    browser.contextMenus.onClicked.addListener((info, tab) => { if (info.menuItemId === 'zeile-look') readPage(tab, 'look', info.selectionText).catch(() => {}); });
  }
  // marked at install, before there is any data: a fresh installation is never told what is new
  browser.runtime.onInstalled?.addListener(() => { S.news().catch(() => {}); });
  if (browser.alarms) browser.alarms.onAlarm.addListener(a => { if (a.name === 'wg') kick(); });
  if (browser.runtime.onStartup) browser.runtime.onStartup.addListener(kick);
  if (browser.runtime.onSuspend) browser.runtime.onSuspend.addListener(() => { S.settle().catch(() => {}); });
  addEventListener('online', kick);
  // Idle signed-out installs need neither the dictionary nor the stored word list at startup.
  browser.storage.local.get('wg:session').then(a => { if (a['wg:session']?.rt) return W.state().then(s => { if (s.ready && s.pending) kick(); }); }).catch(e => console.error('Replik', e));
})(globalThis.Zeile);
