/* Replik on YouTube and HTML5 video players: gets German captions (native or automatic OpenSubtitles), draws the current line over the video, counts listening time. */
(function (Z) {
  'use strict';
  const h = Z.h, doc = document, WEB = !!Z.web;
  const KNOWN_PLAYER = '.jwplayer, .video-js, .plyr, .artplayer-app, .shaka-video-container, [data-player], #vplayer, .fp-player, media-controller, media-player, mux-player, .rp, .fluid_video_wrapper, .dplayer, .clappr-player';
  const BACKDROP = /hero|backdrop|banner|trailer|teaser|preview|bg-video/i;
  const SPRITE_URL = /(?:thumb|thumbs|thumbnail|sprite|sprites|storyboard|preview|bif|trickplay|chapter|seek|_search\.vtt)/i;

  /* Safari may run these files more than once in a page: for every website permission that fits, and again after an update.
     The newest copy stays, an older one takes everything of itself away. */
  doc.dispatchEvent(new CustomEvent('zeile:neu'));
  const life = new AbortController(), ends = [];
  const listen = (el, type, f, o) => el.addEventListener(type, f, { ...o, signal: life.signal });
  listen(doc, 'zeile:neu', () => { life.abort(); booted = false; stop(); for (const f of ends) f(); });

  let st = { settings: { ...Z.DEFAULTS }, known: {}, saved: {} }, booted = false;
  let page = { id: '', tracks: [] };                                   // what bridge.js (or universal web scanner) last reported
  let V = null;                                                         // the open video: see start()
  let video = null, stage = null, panel = null, meter = null;
  let todayBase = 0, tabUrl = '', tabTitle = '', inFrame = false, frameUrls = [];
  let topMeta = null;                                                   // live media identity relayed from mirror.js on embedded players
  const webNetSubs = new Map();                                         // passive .vtt/.srt URLs seen via PerformanceObserver on universal sites

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const until = async (f, ms) => { for (const end = performance.now() + ms; performance.now() < end; await sleep(90)) if (f()) return true; return !!f(); };

  function isBackdrop(v) {
    if (!v.muted || v.controls || v.closest(KNOWN_PLAYER)) return false;
    if (v.querySelector('track[kind="subtitles"], track[kind="captions"]')) return false;
    if (v.loop) return true;
    const hint = (v.currentSrc || v.src || '') + ' ' + (v.className || '') + ' ' + (v.parentElement && v.parentElement.className || '');
    return BACKDROP.test(hint);
  }

  function findWebVideo() {
    let best = null, bestScore = -1;
    const biggest = Math.max(0, ...Array.from(doc.querySelectorAll('video'), v => { const r = v.getBoundingClientRect(); return isBackdrop(v) ? 0 : r.width * r.height; }));
    for (const v of doc.querySelectorAll('video')) {
      if (isBackdrop(v)) continue;
      const r = v.getBoundingClientRect(), a = r.width * r.height;
      const known = !!v.closest(KNOWN_PLAYER);
      const hasSub = !!(v.querySelector('track[kind="subtitles"], track[kind="captions"]') || (v.textTracks && v.textTracks.length));
      if (!(a >= 240 * 135 || known || hasSub || (inFrame && a > 0))) continue;
      let sc = a;
      if (!v.paused && !v.muted) sc += 2e9;
      else if (!v.paused && a * 2 >= biggest) sc += 1e9;      // a silent clip far smaller than another video is not what is being watched
      if (known) sc += 5e8;
      if (hasSub) sc += 4e8;
      if (v.duration >= 600 || v.duration === Infinity) sc += 3e8;
      else if (v.duration >= 45) sc += 1e8;
      if (sc > bestScore) { bestScore = sc; best = v; }
    }
    // the film Replik itself has paused (word card, a line's end) keeps its place; only a video with sound takes it
    if (video && byUs && best !== video && video.isConnected && video.paused && !video.ended && !(best && !best.paused && !best.muted)) return video;
    return best;
  }

  const fsEl = () => doc.fullscreenElement || doc.webkitFullscreenElement || null;
  const sameBox = (a, b) => a.width > 0 && a.height > 0 && b.width > 0 && b.height > 0
    && Math.abs(a.width - b.width) <= 24 && Math.abs(a.height - b.height) <= 48
    && Math.abs(a.left - b.left) <= 24 && Math.abs(a.top - b.top) <= 24;
  const wrapsVideo = (par, ref) => par.width > 0 && par.height > 0 && ref.width > 0 && ref.height > 0
    && Math.abs(par.width - ref.width) <= 24 && par.height >= ref.height - 8
    && par.height <= Math.max(ref.height + 48, Math.min(innerHeight + 24, ref.height * 1.65))
    && par.left <= ref.left + 24 && par.right >= ref.right - 24 && par.top <= ref.top + 24 && par.bottom >= ref.bottom - 24;
  const uiKids = el => [...el.children].filter(c => !/^(?:SCRIPT|STYLE|LINK|META|NOSCRIPT|TEMPLATE)$/.test(c.tagName)).length;
  /** Outermost tight single-video container (within 6 levels) so sibling control overlays are seen together with the video. */
  function footScope(p, r) {
    let scope = p;
    if (!scope || !r || !(r.width > 0 && r.height > 0)) return scope;
    const fullView = r.width >= innerWidth * .85 && r.height >= innerHeight * .75;
    for (let i = 0; i < 6 && scope.parentElement && scope.parentElement !== doc.documentElement; i++) {
      const par = scope.parentElement;
      if (par === doc.body && !inFrame && !fullView) break;
      const pr = par.getBoundingClientRect();
      if (!sameBox(pr, r) && !(fullView && pr.height <= innerHeight + 40 && pr.width <= innerWidth + 40)) break;
      if (par.querySelectorAll('video').length > 1) break;
      scope = par;
    }
    return scope;
  }

  function webPlayer() {
    const v = findWebVideo(), fs = fsEl();
    if (fs && fs.tagName !== 'VIDEO' && (!v || fs.contains(v))) return fs;
    if (v) {
      const k = v.closest(KNOWN_PLAYER);
      if (k) {
        if (getComputedStyle(k).position === 'static') k.style.position = 'relative';
        return k;
      }
      let el = v.parentElement;
      if (el && el !== doc.body && el !== doc.documentElement) {
        const vr = v.getBoundingClientRect(), er = el.getBoundingClientRect();
        const ref = er.width > 0 && er.height > 0 && Math.abs(er.width - vr.width) <= 24 ? er : vr;
        let up = el;
        for (let i = 0; i < 5 && up.parentElement && up.parentElement !== doc.body && up.parentElement !== doc.documentElement; i++) {
          const par = up.parentElement;
          const pr = par.getBoundingClientRect();
          if (!sameBox(pr, ref) && !wrapsVideo(pr, vr)) break;
          if (par.querySelectorAll('video').length > 1) break;
          up = par;
          if (uiKids(par) > 1 && getComputedStyle(par).position !== 'static') el = par;
        }
        if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
        return el;
      }
      if (inFrame && doc.body) {
        if (getComputedStyle(doc.body).position === 'static') doc.body.style.position = 'relative';
        return doc.body;
      }
    }
    return doc.querySelector(KNOWN_PLAYER);
  }

  function webAnchor() {
    const p = Z.kino ? doc.querySelector('.kino-screen') : webPlayer();
    if (!p || p === doc.body || p === doc.documentElement) return null;
    let box = p;
    if (getComputedStyle(box).position === 'fixed' && box.parentElement && box.parentElement !== doc.body) box = box.parentElement;
    for (let i = 0; i < 4 && box.parentElement && box.parentElement !== doc.body; i++) {
      const par = box.parentElement, cs = getComputedStyle(par);
      const wrap = par.matches('.video-player-container, .embed-responsive, .player-wrapper, .video-wrapper, .aspect-video, .player-slot, .reel-player-mount')
        || (par.children.length === 1 && (cs.overflow === 'hidden' || cs.aspectRatio !== 'auto' || parseFloat(cs.paddingBottom) > 120));
      if (!wrap) break;
      box = par;
    }
    return Z.under(box);
  }

  function player() {
    const base = WEB ? webPlayer() : doc.getElementById('movie_player');
    const fs = fsEl();
    if (fs && fs.tagName !== 'VIDEO' && (!base || !fs.contains(base)) && (!video || fs.contains(video))) return fs;
    return base;
  }
  /** the player with everything on it that takes clicks */
  const area = () => Z.phone && Z.phone.player() || player();
  /** not started yet (autoplay is off): such a player does not ask for captions */
  const asleep = () => !video || video.paused && !video.played.length;
  const adOn = () => { if (WEB) return false; const p = player(); return !!p && p.classList.contains('ad-showing'); };
  const cmd = m => WEB ? false : !doc.dispatchEvent(new CustomEvent('zeile:cmd', { detail: JSON.stringify(m), cancelable: true }));      // true: the player did it
  /** Relay embedded player state to the top frame. */
  const relayTop = msg => { if (WEB && inFrame) Z.send('relay', { to: 0, msg }).catch(() => {}); };
  let relayRevision = Date.now() * 512, relaySequence = 0;
  const relayPatch = (me, msg) => relayTop({ ...msg, id: me.id, revision: me.revision, sequence: ++relaySequence });
  function relayFull() {
    if (!WEB || !inFrame || !V) return;
    relayPatch(V, {
      kind: 'full', url: V.url, title: V.title, channel: V.channel, sec: V.sec,
      status: V.status, err: V.err, kindErr: V.kind || '', asr: V.asr, from: V.from, trKind: V.trKind, trLang: V.trLang || targetLang(),
      userOffset: V.userOffset || 0, fpsRate: V.fpsRate || 1, quoted: V.quoted ? [...V.quoted] : [],
      trWait: !!V.trWait, did: V.did || [], plain: V.plain, choices: V.choices || [], trackId: V.trackId || '', extSub: !!V.extSub,
      canExt: !!V.canExt, searchHint: V.searchHint || '', searchError: V.searchError || '', show: V.show || null, needLang: V.needLang || '',
      units: V.units, tok: V.tok, heads: V.heads, tr: V.tr, cur: V.cur,
      todaySec: Math.round(todayBase + heard)
    });
  }
  const savedOffset = id => {
    try {
      const raw = localStorage.getItem('replik:off:' + id) ?? localStorage.getItem('zeile:off:' + id);
      const v = parseFloat(raw);
      return Number.isFinite(v) && Math.abs(v) <= 600 ? v : 0;
    } catch { return 0; }
  };
  const saveOffset = (id, v) => {
    try {
      if (v) localStorage.setItem('replik:off:' + id, String(v));
      else { localStorage.removeItem('replik:off:' + id); localStorage.removeItem('zeile:off:' + id); }
    } catch {}
  };
  /** spoken German? Many videos do not say; then the words of the title and the description decide */
  const german = p => WEB ? true : p.audio ? /^de\b/i.test(p.audio) : Z.tongue(p.title || '') > 0 || Z.tongue((p.title || '') + '\n' + (p.about || '')) > 0;

  /* ---------- captions: YouTube only answers requests that carry the player's own parameters, so read them off its request ---------- */
  const params = new Map(), mine = new Set(), kept = new Map();         // kept = the caption files of the last videos
  function guessSubLang(href) {
    const s = String(href || '').toLowerCase();
    const qp = /[?&](?:lang|language|srclang|l)=([a-z]{2,3})\b/.exec(s);
    if (qp && Z.normLang) { const n = Z.normLang(qp[1]); if (n) return n; }
    if (/(?:^|[/_.-])(de|deu|ger|deutsch|german)(?:[/_.-]|$)/.test(s)) return 'de';
    if (/(?:^|[/_.-])(tr|tur|turkish|tuerkisch)(?:[/_.-]|$)/.test(s)) return 'tr';
    if (/(?:^|[/_.-])(en|eng|english)(?:[/_.-]|$)/.test(s)) return 'en';
    if (/(?:^|[/_.-])(fr|fre|fra|french)(?:[/_.-]|$)/.test(s)) return 'fr';
    if (/(?:^|[/_.-])(es|spa|spanish)(?:[/_.-]|$)/.test(s)) return 'es';
    return '';
  }
  function note(list) {
    for (const { name } of list) {
      if (WEB && /\.(?:vtt|srt)(?:[?#]|$)/i.test(name) && !SPRITE_URL.test(name) && !webNetSubs.has(name)) {
        const lang = guessSubLang(name) || 'und';
        webNetSubs.set(name, { lang, kind: '', name: lang === 'und' ? 'Site altyazısı' : `Site (${lang.toUpperCase()})`, id: name, url: name });
        if (webNetSubs.size > 12) webNetSubs.delete(webNetSubs.keys().next().value);
        continue;
      }
      if (!name.includes('/api/timedtext') || mine.has(name)) continue;
      const q = new URL(name).searchParams, v = q.get('v');
      if (!v || !q.get('pot')) continue;
      params.delete(v); params.set(v, Object.fromEntries(['potc', 'pot', 'c'].filter(k => q.has(k)).map(k => [k, q.get(k)])));
      if (params.size > 12) params.delete(params.keys().next().value);
      if (V && V.id === v) onceMore('late');
    }
  }
  try { const o = new PerformanceObserver(l => note(l.getEntries())); o.observe({ type: 'resource', buffered: true }); ends.push(() => o.disconnect()); } catch { /* start() reports it */ }

  /** Now and then YouTube leaves a caption request waiting for ten seconds, while the same one sent again is answered at once. */
  async function grab(href) {
    const stop = new AbortController(), end = setTimeout(() => stop.abort(), 12000);
    const one = async () => { const r = await fetch(href, { credentials: 'include', signal: stop.signal }); return { status: r.status, text: r.ok ? await r.text() : '' }; };
    const first = one();
    let later;
    const delayed = new Promise(resolve => { later = setTimeout(() => resolve(Promise.any([first, one()])), 2500); });
    try { return await Promise.race([first, delayed]); } finally { clearTimeout(later); clearTimeout(end); stop.abort(); }
  }

  /* The site's own subtitles are out of sight while Replik shows its line. When it closes, they are as the viewer had them. */
  const lent = new Map();
  function borrow(tt) { if (tt.mode === 'hidden') return; lent.set(tt, tt.mode); tt.mode = 'hidden'; }
  function giveBack() { for (const [tt, mode] of lent) if (tt.mode === 'hidden') tt.mode = mode; lent.clear(); }   // another mode: the viewer changed it since
  ends.push(giveBack);
  const cuesOf = tt => [...(tt.cues || [])].map(c => ({ start: c.startTime, end: c.endTime, text: c.text || '' })).filter(c => c.text.trim());

  async function getTrack(me, t) {
    if (t.local) return Z.parseVtt(t.text);
    if (t.feed) { me.feed = t.feed; me.fed = t.feed.n; return t.feed.json(); }
    const gone = () => me !== V;
    if (t && t.ext) {
      if (kept.has(t.url)) return Z.parseVtt(kept.get(t.url));
      const r = await Z.send('fetchSub', { url: t.url }, 15000);
      if (gone()) return { events: [] };
      if (!r || !r.text) throw new Error('Altyazı dosyası indirilemedi.');
      kept.set(t.url, r.text); if (kept.size > 12) kept.delete(kept.keys().next().value);
      return Z.parseVtt(r.text);
    }
    if (t && typeof t.textTrackIdx === 'number' && video && video.textTracks && video.textTracks[t.textTrackIdx]) {
      const tt = video.textTracks[t.textTrackIdx];
      borrow(tt);
      await until(() => gone() || (tt.cues && tt.cues.length > 0), 2500);
      if (gone()) return { events: [] };
      const cues = cuesOf(tt);
      if (cues.length) { if (!t.url && t !== me.pick.tr) { me.tt = tt; me.cues = tt.cues.length; } return Z.fromCues(cues, 0, 1); }
      if (!t.url) throw new Error('Altyazı satırları okunamadı.');
    }
    if (WEB) {
      if (!t || !t.url) throw new Error('Bu videonun altyazı adresi bulunamadı.');
      const u = new URL(t.url, location.origin);
      if (kept.has(u.href)) return Z.parseVtt(kept.get(u.href));
      let text = '';
      const stop = new AbortController(), end = setTimeout(() => stop.abort(), 12000);
      try {
        const cred = u.origin === location.origin ? 'same-origin' : 'omit';
        const r = await fetch(u.href, { credentials: cred, signal: stop.signal });
        if (r.ok) {
          const buf = await r.arrayBuffer();
          text = Z.decodeSub ? Z.decodeSub(buf) : new TextDecoder().decode(buf);
        }
      } catch {} finally { clearTimeout(end); }
      if (!text && u.protocol !== 'blob:') {
        const r = await Z.send('fetchSub', { url: u.href }, 15000).catch(() => null);
        if (r && r.text) text = r.text;
      }
      if (gone()) return { events: [] };
      if (!text) throw new Error('Altyazı dosyası alınamadı.');
      kept.set(u.href, text); if (kept.size > 12) kept.delete(kept.keys().next().value);
      return Z.parseVtt(text);
    }
    const u = new URL(t.url, 'https://www.youtube.com');
    if (u.origin !== 'https://www.youtube.com' || u.pathname !== '/api/timedtext') throw new Error('Altyazı adresi beklenen yerde değil.');
    const key = [me.id, t.lang, t.kind, t.name].join(' ');
    if (kept.has(key)) return JSON.parse(kept.get(key));
    await until(() => gone() || params.has(me.id), 1200);
    for (let n = 0; n < 4 && !params.has(me.id) && !gone();) {
      if (adOn()) { await until(() => gone() || !adOn(), 3e5); continue; }                 // adverts carry their own captions
      const still = asleep();
      cmd({ op: 'load', vid: me.id, lang: t.lang, kind: t.kind, vssId: t.id, any: n >= 2 }); // a player that has only just begun may overlook it once
      await until(() => gone() || params.has(me.id) || (still ? !asleep() : adOn()), still ? 3000 : 2000);
      if (still && asleep()) break;
      if (!still) n++;
    }
    cmd({ op: 'restore', vid: me.id });
    if (!params.has(me.id) && asleep()) throw Object.assign(new Error('Videoyu başlatınca Almanca altyazı kendiliğinden gelir.'), { kind: 'idle' });   // see 'playing'
    const fetchWithPot = async () => {
      const req = new URL(u.href);
      for (const [k, v] of Object.entries(params.get(me.id) || {})) req.searchParams.set(k, v);
      req.searchParams.set('fmt', 'json3');
      mine.delete(req.href); mine.add(req.href);
      if (mine.size > 32) mine.delete(mine.values().next().value);
      return grab(req.href).catch(() => null);
    };
    for (let n = 0, r; n < 2 && !gone(); n++) {
      r = await fetchWithPot();
      if (r && r.status === 429) throw new Error('YouTube şu an fazla istek aldığını söylüyor. Birkaç dakika sonra yeniden dene.');
      if (r && r.text) {
        if (!page.live) { kept.set(key, r.text); if (kept.size > 8) kept.delete(kept.keys().next().value); }
        return JSON.parse(r.text);
      }
      if (n && !r) throw new Error('YouTube’a ulaşılamadı. Bağlantını kontrol edip yeniden dene.');
      if (!n && r && !r.text && params.has(me.id)) {
        // Stale pot token after SPA back/forward revisit: ask player for a fresh one before retrying
        params.delete(me.id);
        cmd({ op: 'load', vid: me.id, lang: t.lang, kind: t.kind, vssId: t.id, any: true });
        await until(() => gone() || params.has(me.id), 2000);
        cmd({ op: 'restore', vid: me.id });
      } else await sleep(700);
    }
    throw new Error('YouTube bu videonun altyazısını vermedi.');
  }

  /* ---------- one video ---------- */
  let fail = null;                                                      // why the background does not answer: see boot()
  const failed = (me, e) => { me.status = 'err'; me.err = e.message; me.kind = e.kind; };
  /** captions that did not come get one more try when the video starts to play, and one when the player has fetched its own */
  function onceMore(why) {
    if (!V || V.status !== 'err' || V[why] || V.kind === 'gone' || V.search || fail) return;
    V[why] = true; V.status = 'load'; draw(); load(V);
  }
  /** per-site preference ('always' | 'off' | '') from settings.sites */
  function sitePref() {
    const sites = st.settings && st.settings.sites;
    if (!sites) return '';
    const norm = s => String(s || '').toLowerCase().replace(/^www\./, '');
    let topHost = '';
    if (WEB && inFrame && tabUrl) { try { topHost = norm(new URL(tabUrl).hostname); } catch {} }
    return (topHost && sites[topHost]) || sites[norm(location.hostname)] || '';
  }
  /** Another site that says it is in another language, with nothing on it that points to German. A page that says nothing about itself is not one. */
  function elsewhere() {
    const lang = [doc.documentElement && doc.documentElement.lang, topMeta && topMeta.lang].filter(Boolean), h1 = doc.querySelector('h1');
    const text = [page.title, doc.title, tabTitle, topMeta && topMeta.title, h1 && h1.textContent].filter(Boolean).join('\n').slice(0, 600);
    const hosts = [location.hostname];
    try { hosts.push(new URL(tabUrl).hostname); } catch {}
    if (lang.some(x => /^de\b/i.test(x)) || (page.tracks || []).some(t => /^(de|und)\b/i.test(t.lang)) || hosts.some(x => /\.(de|at)$/i.test(x))) return false;
    const tongue = Z.tongue(text);
    if (tongue > 0 || /\b(deutsch(e[rsmn]?)?|german|staffel|folge|ganzer film|synchro|untertitel)\b|ß/i.test(text)) return false;
    return lang.length > 0 || tongue < 0;
  }
  /** German captions are enough, whatever language is spoken; the settings and per-site choice may say otherwise */
  function wait() {
    const pref = sitePref();
    if (pref === 'off') return 'no';
    if (!st.settings.on) return 'off';
    if (pref === 'always') return '';
    // nothing is shown until asked for (popup, or the site set to always); a film may have German subtitles elsewhere, whatever language its page is in
    if (WEB && !Z.kino && !page.film && !(st.settings.foreign && (page.tracks || []).length) && elsewhere()) return 'quiet';
    return !st.settings.foreign && !german(page) ? 'ask' : '';
  }
  /* What the viewer chose, opened or moved comes back with the same video: {id, name, lang, off, fpsRate, text of an opened file, track: where to get another one}.
     Here: this page's copy, null = nothing chosen. */
  const picks = new Map();
  function rememberPick(me, v) {
    if (!WEB || !me.keep) return;
    picks.set(me.keep, v ? { ...picks.get(me.keep), ...v } : null);
    keepSafe('pick:' + me.keep, 'Altyazı seçimin kaydedilemedi.', () => Z.send('pick', { id: me.keep, v }));
  }
  /* A write that fails is tried once more by itself, then said in the panel with a way to repeat it. The newest write under a key replaces the older one.
     When the extension itself is gone, core.js says so. */
  const writes = new Map(), trouble = () => [...writes.values()].filter(w => w.bad).map(w => ({ text: w.text, again: () => w.run(1) }));
  const tellTrouble = () => { if (panel) panel.trouble(); };
  function keepSafe(key, text, job) {
    const old = writes.get(key), w = { text, bad: !!old && old.bad, wait: 0 };
    if (old) clearTimeout(old.wait);
    const mine = () => writes.get(key) === w && !life.signal.aborted;
    w.run = async n => {
      try { await job(); if (!mine()) return; writes.delete(key); }
      catch (e) {
        if (!mine()) return;
        if (e && e.kind === 'gone') writes.delete(key);
        else if (!n) { w.wait = setTimeout(() => w.run(1), 4000); return; }
        else { if (!w.bad && !panel && stage) stage.flash(text); w.bad = true; }
      }
      tellTrouble();
    };
    writes.set(key, w); w.run(0);
  }
  ends.push(() => { for (const w of writes.values()) clearTimeout(w.wait); writes.clear(); });
  const choice = me => {
    const t = me.pick.de || me.pick.other || {}, { id, name = '', lang, text = '', ...rest } = t;
    return { id: me.trackId || id, name, lang, off: me.userOffset || 0, fpsRate: me.fpsRate || 1, text, track: t.ext ? { id, name, lang, ...rest } : null };
  };
  /** the track that was chosen last time, if there still is one */
  function before(p, tracks) {
    if (!p || !p.id) return null;
    if (p.id === 'local') return p.text ? opened(p.text, p.name, p.lang) : null;
    return tracks.find(t => t.id === p.id) || p.track || (p.name && tracks.find(t => t.lang === p.lang && t.name === p.name)) || null;
  }
  const opened = (text, name, lang) => ({ id: 'local', local: 1, lang, kind: '', name: name || 'Yüklenen dosya', text });
  function buildChoices(nativeTracks, extTracks, own) {
    const all = [own, ...(nativeTracks || []), ...(extTracks || [])], seen = new Set(), out = [];
    for (const t of all) {
      if (!t || !t.lang || seen.has(t.id)) continue;
      seen.add(t.id);
      if (/^(de|en|tr|fr)\b/i.test(t.lang)) out.push({ id: t.id, lang: t.lang, name: t.name || t.lang, ext: !!t.ext, fps: t.fps || 0 });
    }
    out.sort((a, b) => (/^de\b/i.test(b.lang) ? 1 : 0) - (/^de\b/i.test(a.lang) ? 1 : 0));
    return out;
  }
  const targetLang = () => (Z.trLang ? Z.trLang(st.settings) : 'tr');
  const targetName = () => (Z.trLangName ? Z.trLangName(st.settings) : 'Türkçe');
  function activeMeta() {
    const parts = [];
    if (topMeta && typeof topMeta === 'object') parts.push(topMeta);
    if (!inFrame && typeof Z.collectMeta === 'function') parts.push(Z.collectMeta(doc, window));
    if (typeof Z.parseMedia === 'function') {
      if (inFrame) {
        if (page.title) parts.push(Z.parseMedia({ url: location.href, title: page.title }));
        if (tabUrl || tabTitle) parts.push(Z.parseMedia({ url: tabUrl, title: tabTitle }));
        parts.push(Z.parseMedia({ url: location.href, title: doc.title || '' }));
        for (const u of frameUrls) if (u && u !== location.href && u !== tabUrl) parts.push(Z.parseMedia({ url: u }));
      } else if (!parts.length) {
        parts.push(Z.parseMedia({ url: location.href, title: page.title || doc.title }));
      }
    }
    if (typeof Z.mergeMeta === 'function' && parts.length) return Z.mergeMeta(...parts);
    return parts[0] || { url: tabUrl || location.href, title: page.title || tabTitle || doc.title };
  }
  function metaHint(m) {
    if (!m) return '';
    const se = m.season && m.episode ? ` S${m.season}E${m.episode}` : '';
    return [m.origTitle || m.title, se].filter(Boolean).join('').trim();
  }
  function start(force, opts = {}) {
    if (Z.kino) force = true;                                           // whoever opens a film here wants it read
    const badSet = new Set(opts.badExt || []), keep = page.keep || page.id, kept = opts.pickTrack || opts.ignoreKept || !WEB ? null : picks.get(keep);
    const allTracks = [...(page.tracks || []), ...(opts.extTracks || [])].filter(t => t && !badSet.has(t.id));
    const toLang = targetLang();
    let pick = Z.pickTracks(allTracks, toLang);
    const old = before(kept, allTracks);
    if (old && !badSet.has(old.id)) opts = { ...opts, pickTrack: old, manualPick: true, kept: true };
    const mine = picks.get(keep), own = mine && before(mine.id === 'local' || mine.track ? mine : null, []);
    if (opts.pickTrack) {
      if (/^de\b/i.test(opts.pickTrack.lang)) pick = { ...pick, de: opts.pickTrack, other: null };
      else pick = { ...pick, de: null, other: opts.pickTrack, others: [opts.pickTrack] };
    }
    const src = !pick.de && pick.other || null, from = src ? src.lang.split('-')[0].toLowerCase() : '';
    if (!V || V.id !== page.id) { restoreRate(); resetLoop(); }
    const url = WEB && inFrame && tabUrl ? tabUrl : (page.url || (WEB ? '' : 'https://www.youtube.com/watch?v=' + page.id));   // an own recording has no address
    const title = page.title || (WEB && inFrame ? tabTitle.trim() : '');
    const m0 = WEB ? activeMeta() : null;
    const keptRate = opts.kept && Number.isFinite(kept.fpsRate) && kept.fpsRate > 0.8 && kept.fpsRate < 1.25 ? kept.fpsRate : 1;
    const me = V = {
      id: page.id, revision: ++relayRevision, url, poster: (m0 && m0.poster) || page.poster || '', title, channel: page.channel, sec: page.sec, audio: page.audio || '', pick,
      asr: !!(pick.de ? pick.de.kind === 'asr' : src && src.kind === 'asr'), from, srcUnits: null, deGot: null, needLang: '',
      fpsRate: opts.resetOffset || !WEB ? 1 : keptRate,
      plain: !!opts.plain, keep, kept: !!opts.kept, chosen: !!opts.chosen, own, quoted: new Set(),
      userOffset: opts.resetOffset || !WEB ? 0 : opts.kept ? kept.off || 0 : savedOffset(page.id),
      extTracks: opts.extTracks || [], extDone: !!opts.extDone, choices: WEB ? buildChoices(page.tracks, opts.extTracks, own) : [],
      trackId: (pick.de || src || {}).id || '', extSub: !!((pick.de || src || {}).ext), canExt: WEB,
      searchHint: opts.searchHint || metaHint(m0) || title,
      manualPick: !!opts.manualPick, badExt: opts.badExt || [],
      knew: names(page.tracks), status: '', siteOff: false, err: '', units: [], tok: [], heads: {}, tr: [], trKind: '', trLang: toLang, trRun: 0, said: {}, mend: st.settings.mend, cur: -1, shown: -2, force: !!force
    };
    if (opts.resetOffset) saveOffset(page.id, 0);
    const ask = WEB && !opts.pickTrack && !opts.ignoreKept && !picks.has(keep);        // was something chosen here before?
    const w = !force ? wait() : '';
    if (w) { me.status = w === 'quiet' ? 'no' : w; me.quiet = w === 'quiet'; me.siteOff = w === 'no'; }
    else if (!pick.de && !src && !ask && !WEB) me.status = 'none';
    else if (fail) failed(me, fail);
    else me.status = 'load';
    draw();
    if (me.status !== 'load') return;
    if (!ask) return load(me);
    Z.send('picked', { id: keep }).catch(() => null).then(p => { picks.set(keep, p || null); if (V === me) start(force, opts); });
  }

  /** The cinema page may cut its own films differently; everywhere else this is Z.units. */
  const unitsOf = (j, asr) => Z.kino?.units?.(j, asr) ?? Z.units(j, asr);

  /** a German file written by people, without its scanning errors, credits and doubled lines. me.did says what was done; app.repair(false) shows the file as it is */
  async function healed(me, j) {
    if (me.asr || me.plain || !j || !j.events || j.events.some(e => (e.segs || []).some(s => s.tOffsetMs))) return j;
    const cues = j.events.filter(e => e.segs).map(e => [e.tStartMs || 0, e.dDurationMs || 0, (e.l || [e.segs.map(s => s.utf8).join('')]).join('\n')]);
    if (Z.tongue(cues.slice(0, 80).map(c => c[2]).join('\n').toLowerCase()) <= 0) return j;
    const r = await Z.send('heal', { cues }, 15000).catch(() => null);
    if (!r || !r.cues || !r.cues.length) return j;
    me.did = r.did;
    return { ...j, events: r.cues.map(([tStartMs, dDurationMs, t]) => ({ tStartMs, dDurationMs, segs: [{ utf8: t.replace(/\s*\n\s*/g, ' ') }], ...(t.includes('\n') ? { l: t.split('\n') } : {}) })) };
  }
  function repair(on) {
    if (!V || !V.pick.de || V.status !== 'ok') return;
    const o = V.userOffset;
    start(true, { extTracks: V.extTracks, extDone: V.extDone, pickTrack: V.pick.de, searchHint: V.searchHint, manualPick: V.manualPick, badExt: V.badExt, chosen: V.chosen, plain: !on });
    V.userOffset = o;
  }
  const names = tracks => new Set((tracks || []).map(t => t.id + (t.empty ? ' leer' : '')));
  /** Some players bring their subtitles only after the start. Is there now something better than what is shown? */
  function newcomer(me) {
    if (me.search || me.manualPick || !me.knew || !(['none', 'ok'].includes(me.status) || me.status === 'err' && !/^(?:gone|tr)$/.test(me.kind || ''))) return false;
    const fresh = (page.tracks || []).filter(t => !me.knew.has(t.id + (t.empty ? ' leer' : ''))), { de, other } = Z.pickTracks(page.tracks || [], me.trLang || targetLang());
    if (me.status !== 'ok') return fresh.includes(de || other);
    return fresh.includes(de) && (!!me.from || me.extSub && de.kind !== 'asr');
  }
  const renew = me => start(me.force, { extTracks: me.extTracks, extDone: me.extDone, searchHint: me.searchHint });
  /** Others bring them piece by piece while the video runs: the lines that came since */
  async function grow(me) {
    if (me.feed) {                                                      // the device is still listening to the recording
      const n = me.feed.n, from = performance.now();
      if (me.status !== 'ok' || n === me.fed || me.growing || from < (me.nextGrow || 0)) return;
      me.growing = true;
      try {
        const j = me.feed.json(), whole = me.from ? j : await healed(me, j);
        if (V !== me) return;
        const cut = recut(me, me.from ? foreign(me, unitsOf(whole, me.asr)) : { units: () => unitsOf(whole, me.asr) });
        if (me.kinoText) me.kinoText.cut = cut.catch(() => false);
        if (await cut) { me.fed = n; if (me.kinoText) kinoText(me); else if (me.from && me.idle) germanize(me); }
      }
      finally {
        if (me.kinoText) me.kinoText.cut = null;
        me.growing = false; me.nextGrow = performance.now() + Math.max(Z.kino ? 350 : 4000, 20 * (performance.now() - from));
      }
      return;
    }
    const n = me.tt && me.tt.cues ? me.tt.cues.length : 0;
    if (!n || me.status !== 'ok' || n === me.cues || me.growing || performance.now() < (me.nextGrow || 0)) return;
    me.growing = true; me.nextGrow = performance.now() + 4000;
    try {
      const raw = Z.fromCues(cuesOf(me.tt), 0, 1), units = unitsOf(me.from ? raw : await healed(me, raw), false);
      if (V !== me) return;
      if (!me.from) { if (await recut(me, { units: () => units })) me.cues = n; return; }
      const last = me.srcUnits[me.srcUnits.length - 1], more = units.filter(u => u.s >= last.at.e - 50);
      me.cues = n;
      if (!more.length) return;
      for (const u of more) {
        u.i = me.srcUnits.length; me.srcUnits.push(u); me.tok.push([]);
        me.units.push({ s: u.s, e: u.e, i: u.i, t: u.x ? u.t : '', ...(u.x ? { x: 1 } : {}) });
        if (me.from === (me.trLang || 'tr')) me.tr.push(u.x ? '' : u.t);
      }
      retime(me); if (panel) panel.recut();
      relayFull(); if (me.idle) germanize(me);
    } finally { me.growing = false; }
  }

  /** puts the lines where the viewer and the player want them, always counted from the times in the file: there and back changes nothing */
  function retime(me) {
    const ms = Math.round(1000 * (me.userOffset || 0));
    const rate = Number.isFinite(me.fpsRate) && me.fpsRate > 0.8 && me.fpsRate < 1.25 ? me.fpsRate : 1;
    for (const list of [me.units, me.srcUnits]) if (list) Z.shift(list, ms, rate);
  }
  function nudge(sec) {
    if (!V || V.status !== 'ok') return;
    V.userOffset = Math.round(((V.userOffset || 0) + sec) * 100) / 100;
    retime(V);
    saveOffset(V.id, 0); rememberPick(V, choice(V));                    // the offset belongs to this very file
    const o = V.userOffset;
    if (stage) { stage.refresh(); stage.flash(o ? `Altyazı zamanı: ${o > 0 ? '+' : ''}${String(o).replace('.', ',')} sn` : 'Altyazı zamanı: 0 sn'); }
    if (panel) panel.refresh();
    tick(); relayFull();
  }
  function setRate(rate) {
    if (!V || V.status !== 'ok') return;
    const r = Number(rate);
    V.fpsRate = Number.isFinite(r) && r > 0.8 && r < 1.25 ? r : 1;
    retime(V);
    rememberPick(V, choice(V));
    if (stage) {
      stage.refresh();
      const lbl = Math.abs(V.fpsRate - 1) < 1e-4 ? 'Normal' : V.fpsRate < 1 ? '23,976 → 25' : '25 → 23,976';
      stage.flash('Altyazı hızı: ' + lbl);
    }
    if (panel) panel.refresh();
    tick(); relayFull();
  }
  function pickTrack(trackId) {
    if (!V || !trackId) return;
    const t = [V.own, ...(page.tracks || []), ...(V.extTracks || [])].find(t => t && t.id === trackId);
    if (!t) return;
    start(true, { extTracks: V.extTracks, extDone: true, pickTrack: t, chosen: true, resetOffset: true, searchHint: V.searchHint, manualPick: true });
    if (stage) stage.flash('Altyazı değiştiriliyor…');
  }
  const length = () => video && Number.isFinite(video.duration) && video.duration > 60 ? Math.round(video.duration) : 0;
  const askSubs = what => Z.send('extSubs', { ...what, duration: length() }, 28000).catch(e => ({ net: true, gone: e.kind === 'gone' && e }));

  async function findExternal(me, request, hint) {
    const playing = me.status === 'ok';
    const pending = me.search = { request, hint };
    if (!playing) { me.status = 'load'; me.err = ''; me.kind = ''; }
    me.searchHint = hint; me.searchError = '';
    draw();

    // The inferred lookup is only entered after the viewer explicitly asks.
    if (!request.query && !request.meta) {
      if (inFrame && !topMeta) {
        relayTop({ kind: 'hello' });
        await until(() => V !== me || !!topMeta, 1400);
      }
      if (V !== me || me.search !== pending) return;
      request.meta = activeMeta();
      me.searchHint = metaHint(request.meta) || hint;
    }
    const res = await askSubs(request);
    if (V !== me || me.search !== pending) return;
    if (res?.net) {
      const message = 'Bağlantı kurulamadı.';
      if (playing && !res.gone) { me.search = null; me.searchError = message; draw(); if (stage) stage.flash(message); return; }
      failed(me, res.gone || Object.assign(new Error(message), { kind: 'net' }));
      draw(); return;
    }

    me.search = null;
    if (res?.needsEpisode && /^tt\d{6,9}$/i.test(res.imdb || '')) {
      if (!playing) { me.status = 'none'; me.kind = 'episode'; }
      me.show = { title: res.resolvedTitle || hint, imdb: res.imdb, season: res.season || 0, episode: res.episode || 0 };
      draw(); return;
    }
    if (!Array.isArray(res?.tracks) || !res.tracks.length) {
      const message = 'Bu arama için altyazı bulunamadı.';
      if (!playing) { me.status = 'none'; me.kind = 'noMatch'; me.show = null; }
      else me.searchError = message;
      draw(); if (stage) stage.flash(message);
      return;
    }
    if (playing) {
      // Browsing files does not replace a source that the viewer already uses.
      me.extDone = true; me.extTracks = res.tracks; me.show = null;
      me.choices = buildChoices(page.tracks, [me.pick.de || me.pick.other, ...me.extTracks].filter(Boolean), me.own);
      draw(); if (panel) panel.refresh(); return;
    }
    start(true, { extTracks: res.tracks, extDone: true, resetOffset: true,
      searchHint: hint, chosen: true, badExt: me.badExt, ignoreKept: true });
  }
  function searchSubs(query) {
    if (!V || !WEB) return;
    const q = String(query || '').trim();
    return findExternal(V, q ? { query: q } : {}, q || V.searchHint || V.title);
  }
  function episode(s, e) {
    const show = V?.show;
    s = Number(s); e = Number(e);
    if (!WEB || !show || !Number.isInteger(s) || s < 1 || s > 99 || !Number.isInteger(e) || e < 1 || e > 999) return;
    const tag = `S${s}E${e}`;
    return findExternal(V, { query: `${show.imdb} ${tag}` }, `${show.title || show.imdb} ${tag}`);
  }
  function uploadVtt(text, name) {
    if (!V) return;
    const raw = Z.units(Z.parseVtt(text), false).filter(u => !u.x);
    if (!raw.length) { if (stage) stage.flash('Altyazı dosyası okunamadı.'); return; }
    const t = opened(String(text), name, langOf(raw));
    rememberPick(V, choice({ pick: { de: t } }));
    start(true, { extTracks: V.extTracks, extDone: V.extDone, pickTrack: t, resetOffset: true, searchHint: V.searchHint, manualPick: true });
    if (stage) stage.flash(`Altyazı yüklendi (${raw.length} satır)`);
  }
  const langOf = units => {
    const s = units.slice(0, 40).map(u => u.t).join('\n');
    if (Z.tongue(s) > 0) return 'de';
    if ((s.match(/[ğşİı]/g) || []).length > 2) return 'tr';
    if ((s.match(/\b(?:le|la|les|des|une|dans|pour|vous|avec|est|sont|pas|que|qui|mais)\b/gi) || []).length >= 5) return 'fr';
    return 'en';
  };

  async function load(me) { await loading(me); if (V === me && newcomer(me)) renew(me); }
  async function loading(me) {
    // tried again with lines already there: a new round, or two of them would translate at once
    if (me.units.length) return start(me.force, { extTracks: me.extTracks, extDone: me.extDone, ...(picks.get(me.keep) ? {} : { pickTrack: me.pick.de || me.pick.other }), searchHint: me.searchHint, manualPick: me.manualPick, badExt: me.badExt, plain: me.plain });
    try {
      if (WEB && !me.pick.de && !me.pick.other) {
        const badSet = new Set(me.badExt || []);
        // A native track without a language label may still be usable locally.
        const und = (page.tracks || []).find(t => t && t.lang === 'und' && !badSet.has(t.id));
        if (und) {
          const uj = await getTrack(me, und).catch(() => null);
          if (V !== me) return;
          const uUnits = uj ? Z.units(uj, false).filter(u => !u.x) : [];
          if (uUnits.length) {
            und.lang = langOf(uUnits);
            return start(me.force, { extTracks: me.extTracks, extDone: me.extDone, pickTrack: und, searchHint: me.searchHint, badExt: me.badExt });
          }
        }
        me.status = 'none'; me.kind = me.extDone ? '' : 'ask'; draw(); return;
      }
      if (me.from) {
        const list = me.pick.others && me.pick.others.length ? me.pick.others : [me.pick.other].filter(Boolean);
        let chosen = null, chosenFrom = '', needLang = '', j = null, lastErr = null;
        for (const cand of list) {
          const lang = cand.lang.split('-')[0].toLowerCase();
          const can = await Z.send('canTranslate', { from: lang, to: 'de' }).catch(() => ({ ok: false, state: 'unsupported' }));
          if (V !== me) return;
          if (!can.ok) { if (!needLang && can.state === 'supported') needLang = lang; continue; }
          try {
            const got = await getTrack(me, cand);
            if (V !== me) return;
            const read = unitsOf(got, cand.kind === 'asr');
            if (WEB && read.length > 2 && langOf(read) === 'de') {             // German under another language's name: shown as it is, never "translated" into itself
              cand.lang = 'de';
              return start(me.force, { extTracks: me.extTracks, extDone: me.extDone, pickTrack: cand, searchHint: me.searchHint, manualPick: me.manualPick, badExt: me.badExt });
            }
            if (read.length) { chosen = cand; chosenFrom = lang; j = got; break; }
          } catch (e) { lastErr = e; }
        }
        if (!chosen) {
          if (lastErr && !needLang) throw lastErr;
          me.status = 'none'; me.kind = WEB && !me.extDone ? 'ask' : ''; me.needLang = needLang; draw(); return;
        }
        me.from = chosenFrom; me.asr = chosen.kind === 'asr';
        me.pick.other = chosen; me.trackId = chosen.id; me.extSub = !!chosen.ext;
        const srcUnits = unitsOf(j, chosen.kind === 'asr');
        if (!srcUnits.length) throw new Error('Bu altyazı dosyası boş.');
        me.srcUnits = srcUnits; me.deGot = {}; retime(me);
        const toLang = me.trLang || targetLang();
        if (Z.kino) {
          me.kinoText = { de: Object.create(null), near: '', human: !!me.pick.tr && me.from !== toLang };
          me.units = inGerman(srcUnits, me.deGot); me.tok = srcUnits.map(() => []);
          me.tr = srcUnits.map(u => me.from === toLang && !u.x ? u.t : '');
          me.trKind = me.from === toLang ? 'human' : 'auto'; me.status = 'ok';
          draw(); tick(); settled(me);
          if (me.kinoText.human) kinoHuman(me);
          kinoText(me);
          return;
        }
        const req = list => list.map(u => ({ h: key(u), t: u.t }));
        const cached = await Z.send('translate', { vid: me.id, from: me.from, to: 'de', peek: true, lines: req(srcUnits.filter(u => !u.x)) }).catch(() => ({ tr: {} }));
        if (V !== me) return;
        for (const u of srcUnits) { const d = cached.tr[key(u)]; if (d) me.deGot[u.i] = d; }
        const at0 = Math.max(0, Z.at(srcUnits, now())), first = srcUnits.slice(at0, at0 + 4).filter(u => !u.x && !me.deGot[u.i]);
        if (first.length) {
          const r = await Z.send('translate', { vid: me.id, from: me.from, to: 'de', lines: req(first) }).catch(() => null);
          if (V !== me) return;
          if (r && r.tr) for (const u of first) if (r.tr[key(u)]) me.deGot[u.i] = r.tr[key(u)];
        }
        me.units = inGerman(srcUnits, me.deGot);
        const a = await Z.send('analyse', { lines: me.units.map(u => u.x ? '' : u.t) });
        if (V !== me) return;
        me.tok = a.lines; me.heads = a.heads; me.status = 'ok'; me.shown = -2;
        if (me.from === toLang) { me.tr = srcUnits.map(u => u.x ? '' : u.t); me.trKind = 'human'; }
        draw(); tick(); settled(me);
        const c = Z.summary(me, st);
        if (!Z.kino) Z.send('video', { v: { id: me.id, url: me.url, poster: me.poster, title: me.title, channel: me.channel, sec: me.sec, cov: Math.round(100 * c.ok / Math.max(1, c.all)), fresh: c.fresh.length } }).catch(() => {});
        germanize(me);
        if (me.from !== toLang) turkish(me);
        return;
      }
      let j;
      try { j = await getTrack(me, me.pick.de); }
      catch (e) {
        if (V !== me) return;
        // On universal/external sites, never dead-end on one broken track: fall back to OpenSubtitles or the next candidate.
        if (WEB && !me.manualPick && me.badExt.length < 4) {
          const bad = [...me.badExt, me.pick.de.id];
          const more = [...(page.tracks || []), ...(me.extTracks || [])].some(t => t && !bad.includes(t.id));
          if (!me.extDone || more) return start(me.force, { extTracks: me.extTracks, extDone: me.extDone, searchHint: me.searchHint, badExt: bad });
        }
        throw e;
      }
      if (V === me) j = await healed(me, j);
      if (V !== me) return;
      const M = me.asr && me.mend && !me.feed && Z.mender(j);              // what the device hears itself comes with its marks
      if (M) { me.marks = marks(me, M); await me.marks.known(); if (V !== me) return; }
      me.units = M ? M.units() : unitsOf(j, me.asr);
      if (!me.units.length) {
        if (WEB && !me.manualPick && me.badExt.length < 4) {
          const bad = [...me.badExt, me.pick.de.id];
          const more = [...(page.tracks || []), ...(me.extTracks || [])].some(t => t && !bad.includes(t.id));
          if (!me.extDone || more) return start(me.force, { extTracks: me.extTracks, extDone: me.extDone, searchHint: me.searchHint, badExt: bad });
        }
        throw new Error('Bu altyazı dosyası boş.');
      }
      // Guard against mislabeled German tracks (e.g. a Portuguese OpenSubtitles SRT or an English site track tagged "de"): auto-skip.
      if (WEB && !me.manualPick && me.badExt.length < 4) {
        const sample = me.units.filter(u => !u.x).slice(0, 20).map(u => u.t).join('\n');
        const badLang = me.pick.de.ext ? (sample.length > 40 && Z.tongue(sample) <= 0) : (sample.length > 40 && Z.tongue(sample) < 0);
        if (badLang) {
          const bad = [...me.badExt, me.pick.de.id];
          const more = [...(page.tracks || []), ...(me.extTracks || [])].some(t => t && !bad.includes(t.id));
          if (!me.extDone || more) return start(me.force, { extTracks: me.extTracks, extDone: me.extDone, searchHint: me.searchHint, badExt: bad });
        }
      }
      retime(me);
      const a = await Z.send('analyse', { lines: me.units.map(u => u.x ? '' : u.t) });
      if (V !== me) return;
      me.tok = a.lines; me.heads = a.heads; me.status = 'ok'; me.shown = -2; me.trackId = me.pick.de.id || me.trackId;
      draw(); tick(); settled(me);
      const c = Z.summary(me, st);
      if (!Z.kino) Z.send('video', { v: { id: me.id, url: me.url, poster: me.poster, title: me.title, channel: me.channel, sec: me.sec, cov: Math.round(100 * c.ok / Math.max(1, c.all)), fresh: c.fresh.length } }).catch(() => {});
      turkish(me); if (M) me.marks.run();
      if (!WEB && !me.asr && me.pick.deAsr && !me.units.some(u => u.w)) wordTimes(me);
    } catch (e) {
      if (V !== me) return;
      if (me.kept) { picks.set(me.keep, null); return start(me.force, { extTracks: me.extTracks, extDone: me.extDone, searchHint: me.searchHint, badExt: me.badExt }); }   // the kept file cannot be had: this time as if nothing had been chosen
      failed(me, e); draw();
    }
  }
  function settled(me) {
    if (me.chosen) rememberPick(me, choice(me));
  }

  /** The text of a watched video stays on the device, with the Turkish that was made for it: the library shows it again without internet.
      Kept once a video has been open for a while, then at most once a minute. German that is itself a translation is kept only for the viewer's own films, and marked. */
  const STAY = 20;
  function shelve(me, last) {
    if (!me || me.status !== 'ok' || me.from && !Z.kino || !me.units.length || (me.open || 0) < (Z.kino ? 1 : STAY) || !Z.kino && !st.settings.texts) return;
    const now = performance.now(), sig = [me.units.length, me.revision, me.userOffset, me.fpsRate, me.trLang || 'tr', me.tr.filter(Boolean).length].join();
    if (sig === me.shelved || !last && now < (me.nextShelf || 0)) return;
    me.shelved = sig; me.nextShelf = now + 6e4;
    const lines = me.units.filter(u => u.t && !u.x).map(u => [Math.max(0, u.s) / 1000, Math.max(0, u.e) / 1000, u.t, me.tr[u.i] || '']);
    const d = { id: me.id, kind: Z.kino ? 'file' : 'video', title: me.title, by: me.channel || '', url: me.url, sec: me.sec || 0, asr: me.asr ? 1 : 0, from: me.from, trLang: me.trLang || 'tr', lines };
    keepSafe('text:' + me.id, `“${me.title || 'Bu video'}” metni kitaplığa kaydedilemedi.`, () => Promise.resolve(Z.kino?.save?.(d) ?? Z.send('shelve', { d })).catch(e => { me.shelved = ''; throw e; }));
  }

  /** Word timings from the automatic German track, aligned onto human captions in the background. */
  async function wordTimes(me) {
    if (me.pick.tr) await sleep(400);                                   // avoid bursting de + tr + deAsr timedtext requests together
    for (let n = 0; n < 2 && V === me; n++) {
      try {
        const j = await getTrack(me, me.pick.deAsr);
        if (V !== me) return;
        Z.shift(me.units, 0);                                           // both tracks as the video has them
        const n = Z.alignWords(me.units, j); retime(me);
        if (n > 0) { if (stage) stage.refresh(); tick(); }
        return;
      } catch { if (!n) await sleep(3000); }                            // retry once if YouTube briefly throttled
    }
  }

  /* The device may be busy or its app only just waking up: ask again, each time a little later. A missing language does not come by waiting. */
  const TRIES = 7, PAUSE = 1000, never = r => !!r && /^(?:supported|unsupported|input|op)$/.test(r.why || '');
  const rest = n => sleep(Math.min(16, 2 ** (n - 1)) * PAUSE);
  /** me.trWait: the translation is late and being asked for again */
  function late(me, on) {
    if (V !== me || !!me.trWait === on) return;
    me.trWait = on;
    if (stage) stage.apply();
    if (panel) panel.turkish([]);
    relayPatch(me, { kind: 'tr', changes: [], trWait: on, trKind: me.trKind });
  }

  /** The German lines for a foreign text as far as they are there. got: line → German, '' when nothing came of it */
  const inGerman = (src, got) => src.map(u => {
    const none = !u.x && got[u.i] === '';
    return { s: u.s, e: u.e, at: u.at, i: u.i, o: u.t, t: u.x ? u.t : none ? '…' : got[u.i] || '', ...(u.x || none ? { x: 1 } : {}), ...(u.sp ? { sp: 1 } : {}) };
  });
  /** A foreign text that has grown: every line that is still the same keeps its German */
  function foreign(me, src) {
    const had = me.kinoText?.de || {}, got = {};
    if (!me.kinoText) for (const u of me.srcUnits) if (u.i in me.deGot) had[key(u)] = me.deGot[u.i];
    for (const u of src) if (!u.x && key(u) in had) got[u.i] = had[key(u)];
    return {
      units: () => inGerman(src, got),
      tr: me.from === (me.trLang || 'tr') ? () => src.map(u => u.x ? '' : u.t) : null,
      took: () => { me.srcUnits = src; me.deGot = got; }
    };
  }
  async function kinoHuman(me) {
    const q = me.kinoText;
    try {
      const j = await getTrack(me, me.pick.tr);
      if (V !== me) return;
      me.people = j;
      kinoTranslations(me);
      draw();
    } catch { /* fall back to the device */ }
    q.human = false; q.near = '';
    if (V !== me) return;
    if (q.running) q.refresh = true;                                    // the previous pass may have just stopped while waiting for this track
    else kinoText(me);
  }
  function kinoTranslations(me) {
    const human = me.people ? Z.align(me.units, me.people) : [];
    me.trKind = human.some(Boolean) ? 'human' : 'auto';
    me.trAuto = [];
    me.tr = me.units.map((u, i) => {
      if (u.x || human[i]) return human[i] || '';
      const text = u.t && me.said[key(u)];
      if (text) me.trAuto[i] = true;
      return text || '';
    });
  }
  const autoTr = (me, i) => me.trKind === 'auto' || !!me.trAuto?.[i];
  // A single native request at a time. Re-read the playhead after each result, not after a batch.
  function kinoText(me) {
    const q = me.kinoText, src = () => me.srcUnits || me.units, index = () => Z.film.cueIndex(src(), now());
    if (q.running) return;
    const sig = () => [index(), me.revision, st.settings.tr, me.trLang || targetLang(), st.settings.on].join('/');
    if (q.near === sig()) return;
    q.running = true;
    const seek = async () => {
      while (V === me) {
        if (q.cut) await q.cut;
        if (V !== me) return;
        const toLang = me.trLang || targetLang();
        const at = index(), input = src(), trOn = me.from !== toLang && !q.human && st.settings.on && st.settings.tr !== 'hide';
        let job;
        const offer = i => {
          const s = input[i], d = me.units[i];
          if (!s || s.x) return;
          if (me.from && !q.noDE && !(key(s) in q.de)) job = ['de', s, me.from, q.de];
          else if (trOn && !q.noTR && d?.t && !d.x && !me.tr[i] && !(key(d) in me.said)) job = [toLang, d, 'de', me.said];
        };
        for (let d = 0; !job && d < 12; d++) { offer(at + d); if (!job && d > 5) offer(at + 5 - d); }   // what comes next first, then what was just said
        for (let d = 7; !job && d < 12; d++) offer(at - d);
        if (Z.kino) Z.kino.behind = !!job;                                  // the ear waits meanwhile: both need the same part of the device
        if (!job) { q.near = sig(); return; }
        const [to, u, from, done] = job, h = key(u);
        let r = await Z.send('translate', { vid: me.id, from, to, lines: [{ h, t: u.t }] }).catch(() => null);
        if (V !== me) return;
        if (!r?.native && !r?.tr?.[h]) {
          if (q.bad === h) { q.bad = ''; done[h] = ''; }
          else if (!never(r)) { q.bad = h; late(me, true); await rest(1); continue; }
          else if (to === 'de') q.noDE = true; else q.noTR = true;
          late(me, false);
          if (!(h in done)) continue;
        }
        q.bad = ''; late(me, false);
        if (q.cut) await q.cut;
        if (V !== me) return;
        const text = done[h] = r?.tr?.[h] || '', list = [];
        for (const row of to === 'de' ? me.srcUnits : me.units) {
          if (row.x || !row.t || key(row) !== h) continue;
          const i = row.i;
          if (to !== 'de') { if (!me.tr[i] && text) { me.tr[i] = text; (me.trAuto ||= [])[i] = true; list.push(i); } }
          else {
            me.deGot[i] = text;
            Object.assign(me.units[i], { h: '', t: text || '…', ...(text ? {} : { x: 1 }) });
            list.push(i);
          }
        }
        if (!list.length) continue;
        if (to !== 'de') { stage?.apply(); panel?.turkish(list); continue; }
        if (list.includes(me.shown)) { me.shown = -2; tick(); }
        panel?.lines(list);
        const revision = me.revision, units = me.units;
        // Tokenize the translated rows with their immediate context, without delaying the first visible text.
        const near = [...new Set(list.flatMap(i => [i - 1, i, i + 1]).filter(i => i >= 0 && i < units.length))].sort((a, b) => a - b);
        for (let p = 0; p < near.length;) {
          const first = near[p++]; let end = first;
          while (near[p] === end + 1) end = near[p++];
          const a = await Z.send('analyse', { lines: units.slice(first, end + 1).map(u => u.x ? '' : u.t) }).catch(() => null);
          if (!a || V !== me || me.revision !== revision) break;
          Object.assign(me.heads, a.heads);
          a.lines.forEach((l, i) => { me.tok[first + i] = l.map(t => Z.reline(t, first)); });
          if (me.shown >= first && me.shown <= end && !stage?.busy) { me.shown = -2; tick(); }
          panel?.lines(near);
        }
        meter?.update(true);
      }
    };
    seek().finally(() => {
      q.running = false;
      if (Z.kino) Z.kino.behind = false;
      if (q.refresh && V === me) { q.refresh = false; kinoText(me); }
    }).catch(() => {});
  }
  /** For videos with no German caption track: translates the source captions into German on-device, starting around the viewer. */
  async function germanize(me) {
    const todo = u => !u.x && !(u.i in me.deGot);
    let bad = 0; me.idle = false;
    while (V === me) {
      const from = Math.max(0, me.cur), size = bad ? 1 : 4;             // fall back to 1 if a single line chokes the translator
      const near = me.srcUnits.slice(from, from + 30).filter(todo).slice(0, size);
      const batch = near.length ? near : me.srcUnits.filter(todo).slice(0, size);
      if (!batch.length) { me.idle = true; return; }
      const r = await Z.send('translate', { vid: me.id, from: me.from, to: 'de', lines: batch.map(u => ({ h: key(u), t: u.t })) }).catch(() => null);
      if (V !== me) return;
      if (!r || !r.native) {
        if (never(r) || ++bad >= TRIES) { me.trWait = false; failed(me, Object.assign(new Error('Cihazdaki çeviri cevap vermiyor.'), { kind: 'tr' })); return draw(); }   // what is done is kept: trying again goes on from there
        if (bad % 3) { late(me, true); await rest(bad); continue; }
      } else { bad = 0; late(me, false); }
      const asked = new Set(batch.map(key)), done = [], cut = me.revision;
      for (const u of me.srcUnits) {                                    // the lines may be others by now, and a sentence that is said twice is asked for once
        if (!todo(u) || !asked.has(key(u))) continue;
        const g = r && r.tr[key(u)];
        me.deGot[u.i] = g || ''; me.units[u.i].h = ''; done.push(u.i);
        if (g) me.units[u.i].t = g; else Object.assign(me.units[u.i], { t: '…', x: 1 });      // nothing comes of this one
      }
      if (done.length) {
        // with the rest of their sentence, for its words belong together over the lines
        const runs = [], ends = i => Z.isSentenceEnd(me.units[i].t);
        for (const i of done) runs.length && i - runs.at(-1)[1] < 2 ? runs.at(-1)[1] = i : runs.push([i, i]);
        for (const [a, b] of runs) {
          let from = a, to = b;
          while (from > 0 && a - from < 4 && !ends(from - 1)) from--;
          while (to < me.units.length - 1 && to - b < 4 && !ends(to)) to++;
          const r = await Z.send('analyse', { lines: me.units.slice(from, to + 1).map(u => u.x ? '' : u.t) }).catch(() => null);
          if (V !== me || !r || me.revision !== cut) break;             // cut anew meanwhile: those lines came with their words
          Object.assign(me.heads, r.heads);
          const list = r.lines.map((_, k) => from + k);
          r.lines.forEach((l, k) => { me.tok[from + k] = l.map(t => Z.reline(t, from)); });
          if (done.includes(me.shown) || list.includes(me.shown) && !(stage && stage.busy)) { me.shown = -2; tick(); }
          if (panel) panel.lines(list);
          relayPatch(me, { kind: 'lines', indices: list, units: list.map(i => me.units[i]), tok: list.map(i => me.tok[i]), heads: r.heads });
        }
        if (meter) meter.update(true);
      }
    }
  }

  /* ---------- automatic captions without any marks: Apple's language model puts them in, on the device and a few minutes ahead of the viewer ---------- */
  function marks(me, M) {
    const left = new Set(M.parts.keys());
    let fresh = [];                                                     // marks that are not in the lines yet
    async function ask(list, peek) {
      const r = await Z.send('mend', { vid: me.id, peek, parts: list.map(k => ({ h: M.parts[k].h, t: M.parts[k].t })) });
      for (const k of list) {
        const t = r.text[M.parts[k].h];
        if (t && M.take(k, t)) { fresh.push(k); me.marked = true; }
        if (t || !peek && r.why !== 'busy') left.delete(k);
      }
      return r.why;
    }
    async function run() {
      for (let bad = 0; V === me && (left.size || fresh.length);) {
        const t = me.cur < 0 ? 0 : me.units[me.cur].s, k = [...left].find(k => M.parts[k].e > t + 3000 && M.parts[k].s < t + 3e5);
        // a few at once: every time all lines have to be read again
        if ((fresh.length > 5 || fresh.some(k => M.parts[k].s < t + 6e4) || fresh.length && !left.size) && await recut(me, M)) fresh = [];
        if (V !== me) return;
        if (k == null) { await sleep(1000); continue; }
        if (me.dry && me.dry()) { await sleep(150); continue; }         // both work on the same chip, and the Turkish line cannot wait
        const e = await ask([k]);
        if (!e) bad = 0; else if (e !== 'busy' && e !== 'failed' || ++bad > 4) left.clear(); else await sleep(3000);
      }
    }
    return {
      known: () => ask([...left], true).then(() => { fresh = []; }, () => {}),
      run: () => run().catch(() => left.clear()),
      /** will this line still change? */
      rough: u => fresh.concat(...left).some(k => u.s < M.parts[k].e && u.e > M.parts[k].s)
    };
  }
  /** New marks, new lines. The one being read keeps its words, and nothing moves while a word is open or the pointer rests on the line: then false. */
  async function recut(me, M) {
    const busy = () => V !== me || stage && stage.busy || panel && panel.card.isOpen;
    if (busy()) return false;
    const line = me.units[me.cur], units = M.units(line), a = await Z.send('analyse', { lines: units.map(u => u.x ? '' : u.t) });
    if (busy() || me.units[me.cur] !== line) return false;
    const was = line && (line.at || line).s, i = line ? units.findIndex(u => line.a == null ? u.s === was : u.a === line.a) : -1, tr = me.tr[me.cur];
    Object.assign(me, { units, tok: a.lines, heads: a.heads, cur: i, shown: -2, revision: ++relayRevision });
    if (M.took) M.took();
    if (pin >= 0) pin = i;
    if (held >= 0) held = i;
    if (loopIdx >= 0) loopIdx = i;
    if (me.kinoText && !M.tr) kinoTranslations(me);
    else me.tr = M.tr ? M.tr() : me.people ? Z.align(units, me.people) : units.map(u => me.said[key(u)] || '');
    retime(me);
    if (i >= 0 && !me.kinoText) me.tr[i] ||= tr || '';                   // until the line's own is there
    if (panel) panel.recut();
    if (meter) meter.update(true);
    relayFull(); tick();
    return true;
  }
  const key = u => u.h ||= Z.hash(u.t);

  /** Prefer a human target-language track on YouTube; on the web translate first to avoid mismatched cuts. */
  async function turkish(me) {
    const run = ++me.trRun, toLang = me.trLang || targetLang();
    const alive = () => V === me && me.trRun === run;
    if (Z.kino && me.feed) {
      me.kinoText = { near: '', human: !!me.pick.tr };
      me.trKind = 'auto';
      if (me.kinoText.human) kinoHuman(me);
      kinoText(me);
      return;
    }
    const humanTr = async () => {
      if (!me.pick.tr) return false;
      try {
        const j = await getTrack(me, me.pick.tr);
        if (!alive()) return true;
        const tr = Z.align(me.units, j);
        if (tr.some(Boolean)) { me.tr = tr; me.people = j; me.trKind = 'human'; draw(); return true; }
      } catch { /* fall back */ }
      return false;
    };
    if ((!WEB || (!me.extSub && me.pick.tr && !me.pick.tr.ext)) && await humanTr()) return;
    if (!alive()) return;
    me.trKind = 'auto';
    const ask = async (pick, peek) => {
      let r;
      try { r = await Z.send('translate', { vid: me.id, from: 'de', to: toLang, peek, lines: pick.map(u => ({ h: key(u), t: u.t })) }); } catch (e) { r = { tr: {}, native: false, why: e.message }; }
      if (!alive()) return null;
      r ||= { tr: {}, native: false, why: 'app' };
      for (const u of pick) { const t = r.tr?.[key(u)]; if (t || !peek && r.native) me.said[key(u)] = t || ''; }
      const got = me.units.filter((u, i) => me.said[key(u)] && me.tr[i] !== me.said[key(u)]).map(u => u.i);     // the lines may be others by now
      for (const i of got) me.tr[i] = me.said[key(me.units[i])];
      if (stage) stage.apply();
      if (panel) panel.turkish(got);
      if (got.length) relayPatch(me, { kind: 'tr', trKind: me.trKind, changes: got.map(i => [i, me.tr[i]]) });
      return r;
    };
    const open = u => !u.x && !!u.t && !(key(u) in me.said);
    const ahead = n => { const from = Math.max(0, me.cur); return st.settings.tr === 'hide' || !st.settings.on ? [] : me.units.slice(from, from + n).filter(open); };
    me.dry = () => ahead(2).length > 0;
    await ask(me.units.filter(open), true);
    let bad = 0;
    /* A sentence takes the device 0.5 to 1.5 s. One at a time, so that a jump in the video is answered soon, and never far ahead of the viewer. */
    while (alive()) {
      const from = Math.max(0, me.cur), next = ahead(40).find(u => !me.marks || u.i < from + 2 || !me.marks.rough(u));
      if (!next) { await sleep(600); continue; }
      const r = await ask([next]); if (!r) return;
      if (r.native) { bad = 0; late(me, false); continue; }
      if (!never(r) && ++bad < TRIES) {
        if (bad % 3) { late(me, true); await rest(bad); } else me.said[key(next)] = '';    // not this one, then: go on with the next
      } else {
        me.dry = null; late(me, false);
        if (WEB && await humanTr()) return;
        if (!alive()) return;
        if (!me.tr.some(Boolean)) { me.trKind = ''; if (panel) panel.turkish([]); }
        draw(); return;
      }
    }
  }

  /** the whole sentence around line i, for the example on a word card */
  function example(i) {
    const U = V.units, near = (a, b) => U[b].s - U[a].e < 1500 && !U[a].x && !U[b].x && !U[b].sp;
    let a = i, b = i;
    while (a > 0 && i - a < 2 && near(a - 1, a) && !Z.isSentenceEnd(U[a - 1].t)) a--;
    while (b < U.length - 1 && b - i < 2 && near(b, b + 1) && !Z.isSentenceEnd(U[b].t)) b++;
    const text = (x, y) => U.slice(x, y + 1).map(u => u.t).join(' ');
    if (text(a, b).length > 230) a = b = i;
    const me = V, lines = me.tr.slice(a, b + 1), tr = lines.length === b - a + 1 && lines.every(Boolean) ? lines.join(' ') : '';
    const ex = { de: text(a, b), tr, title: me.title, url: me.url, t: Math.floor(U[a].s / 1000) };
    if (me.asr) ex.auto = 1;                                            // heard by a machine: goes into the note of a Wortgarten card, not into its example
    if (tr && lines.some((_, i) => autoTr(me, a + i))) ex.trAuto = 1;
    return form => ({ ...ex, form });
  }

  /** word j of line i as it stands there */
  const says = (i, j) => { const t = V.tok[i] && V.tok[i][j]; return t ? V.units[i].t.slice(t.a, t.b) : '…'; };

  /** open the card for token j of line i; keys: with the keyboard */
  function look(card, i, j, rect, keys) {
    const t = V.tok[i][j];
    return card.open(Z.request(t, V.heads, V.units[i].t, j, V.tok[i], example(i), () => scene(i), says), rect, keys);
  }

  /* ---------- moving in the video ---------- */
  // pin: line we jumped to · held: line we stopped after · byUs: why we paused · help: start of the line that is written out although known words are hidden · begun: start of the line heard from its beginning
  let pin = -1, held = -1, byUs = '', help = -1, begun = -1, jumpAt = 0, scrubAt = 0, lastStepT = -1;
  let slow = false, normalRate = 1, looping = false, loopIdx = -1, loopAt = 0;
  const fmtSlow = r => String(Number(r || 0.75).toFixed(2)).replace(/0$/, '').replace('.', ',') + '×';
  function restoreRate() {
    if (!slow) return;
    slow = false;
    if (video) {
      const r = Number.isFinite(normalRate) && normalRate > 0 ? normalRate : 1;
      try { video.playbackRate = r; } catch {}
    }
    if (stage) stage.apply();
  }
  ends.push(restoreRate);
  function resetLoop() {
    if (!looping) return;
    looping = false; loopIdx = -1;
    if (stage) { stage.hold(); stage.apply(); }
  }
  function toggleSlow() {
    if (!V || V.status !== 'ok' || !video) return;
    if (slow) {
      restoreRate();
      if (stage) stage.flash(`Normal hız (${String(Math.round((video.playbackRate || 1) * 100) / 100).replace('.', ',')}×)`);
      return;
    }
    const target = Number(st.settings.slowRate) || 0.75;
    normalRate = Number.isFinite(video.playbackRate) && video.playbackRate > 0 ? video.playbackRate : 1;
    slow = true;
    try { video.playbackRate = target; } catch {}
    if (stage) { stage.apply(); stage.flash(`Yavaş tekrar: ${fmtSlow(target)}`); }
    move(0);
  }
  function toggleLoop() {
    if (!V || V.status !== 'ok' || !V.units.length || !video) return;
    if (looping) {
      resetLoop();
      if (stage) stage.flash('Satır döngüsü: kapalı');
      return;
    }
    const i = V.cur >= 0 ? V.cur : Math.max(0, Z.at(V.units, now()));
    const u = V.units[i];
    if (!u) return;
    looping = true; loopIdx = i; held = -1;
    if (stage) { stage.hold(); stage.apply(); stage.flash('Satır döngüsü: açık'); }
    if (now() >= u.e - 60 || (video.paused && byUs === 'line')) {
      loopAt = performance.now();
      pin = i; begun = u.s; byUs = '';
      jump(Math.max(0, u.s) / 1000);
    }
  }
  async function saveQuote(idx, btn) {
    if (!V || V.status !== 'ok') return false;
    const i = typeof idx === 'number' ? idx : (V.shown >= 0 ? V.shown : V.cur);
    const u = V.units[i];
    if (!u || !u.t) return false;
    const ex = example(i)('');
    const d = {
      de: ex.de, ...(ex.tr ? { tr: ex.tr } : {}), title: ex.title || V.title || '', url: ex.url || V.url || '',
      t: ex.t, channel: V.channel || '', ...(ex.tr && ex.trAuto ? { trAuto: 1 } : {})
    };
    const t = now(), near = typeof idx !== 'number' || (t > u.s - 1500 && t < u.e + 2500);
    const pic = near ? snap(640, .75) : '';
    try {
      await Z.send('saveQuote', { d, pic });
      (V.quoted ||= new Set()).add(i);
      if (btn) {
        btn.classList.add('saved');
        btn.replaceChildren(Z.icon('bookmarkFill', 16));
        btn.title = 'Yer imi eklendi'; btn.setAttribute('aria-label', btn.title);
      }
      if (stage) { stage.syncQuote(); stage.flash('Replik deftere kaydedildi'); }
      if (panel) panel.refresh();
      relayPatch(V, { kind: 'quoted', i });
      return true;
    } catch {
      if (stage) stage.flash('Replik kaydedilemedi');
      return false;
    }
  }
  const now = () => video ? video.currentTime * 1000 : 0;
  /** The player itself has to make the jump: a paused one goes back to the place it remembers when the video is moved behind its back. */
  function jump(t) { jumpAt = performance.now(); if (!cmd({ op: 'seek', t })) { video.currentTime = t; video.play().catch(() => {}); } }
  function go(i, again, keep) {
    if (!V || !V.units.length || !video) return;
    if (!keep) { restoreRate(); resetLoop(); }
    i = Math.max(0, Math.min(V.units.length - 1, i));
    const u = V.units[i], lead = V.asr ? 130 : 50, floor = i ? V.units[i - 1].s + 150 : 0;
    pin = i; held = -1; byUs = ''; begun = u.s; scrubAt = 0;
    if (looping) loopIdx = i;
    help = again ? u.s : -1;                                            // not understood: the second time it is written out
    jump(Math.max(0, Math.min(u.s, Math.max(floor, u.s - lead))) / 1000);
    if (V.cur !== i) { V.cur = i; panel && panel.current(i); }
    if (stage) { stage.show(i, u.s); stage.hold(); stage.lift(); }
  }
  const move = d => {
    if (!V || V.status !== 'ok') return;
    if (d !== 0) { restoreRate(); resetLoop(); }
    go(V.cur < 0 ? 0 : V.cur + d, d === 0 && V.cur >= 0, d === 0);
  };
  const transport = () => [['prev', 'Önceki satır (A)', -1], ['undo', 'Satırı tekrarla (S)', 0], ['next', 'Sonraki satır (D)', 1]]
    .map(([icon, title, d]) => h('button', { type: 'button', title, 'aria-label': title, on: { click: () => move(d) } }, Z.icon(icon, 20)));
  const pause = why => { if (video && !video.paused) { byUs = why; video.pause(); } };
  const resume = why => { if (byUs === why && video) { byUs = ''; video.play().catch(() => {}); } };

  function step(t) {
    const jumped = lastStepT >= 0 && Math.abs(t - lastStepT) > 1500;
    const scrubbed = (scrubAt > 0 && performance.now() - scrubAt < 500) || (jumped && performance.now() - jumpAt > 400);
    lastStepT = t;
    let i = Z.at(V.units, t);
    if (pin >= 0) { const s = V.units[pin].s; if (scrubbed || t >= s || t < s - 700) pin = -1; else i = pin; }   // we start a touch early: that run-up already belongs to the line
    const u = V.units[i];
    if (held >= 0 && (scrubbed || i !== held)) { held = -1; stage && stage.hold(); }
    if (looping) {
      const lu = V.units[loopIdx >= 0 ? loopIdx : i];
      if (lu && !video.paused && t >= lu.e - 60) {
        if (performance.now() - loopAt > 350) {
          loopAt = performance.now();
          came(lu.i);
          pin = lu.i; begun = lu.s;
          jump(Math.max(0, lu.s) / 1000);
        }
        stage && stage.show(lu.i, lu.s);
        return;
      }
    }
    if (st.settings.autoPause && u && i === V.cur && i !== held && !video.paused && !u.x && !scrubbed && t >= u.e - 50) { held = i; came(i); pause('line'); stage && stage.hold(); return; }
    if (i !== V.cur) { if (!scrubbed && i === V.cur + 1) came(V.cur); begun = help = -1; V.cur = i; panel && panel.current(i); relayPatch(V, { kind: 'cur', cur: i, todaySec: Math.round(todayBase + heard) }); }
    if (u && !video.paused && !scrubbed && t < u.s + 700) begun = u.s;
    const nx = V.units[i + 1], gap = nx && u ? nx.s - u.e : 0, grace = V.shown === i && !scrubbed ? (gap > 0 && gap < 2600 ? gap + 60 : 1200) : 0;   // a short silence is no reason to blink
    stage && stage.show(u && (stage.dock || t < u.e + grace) || i === held ? i : -1, t);             // under the picture it hides nothing and may stay
    if (V.kinoText) kinoText(V);
  }
  let raf = 0;
  function tick() {
    cancelAnimationFrame(raf); raf = 0;
    if (doc.hidden || !V || V.status !== 'ok' || !video) return;
    const ad = adOn();
    if (stage) {
      const hide = ad && !stage.dock || !st.settings.on && !V.force;
      if (stage.host.hidden !== hide) stage.host.hidden = hide;
    }
    if (!ad) step(now()); else if (stage && stage.dock) stage.show(-1, 0);
    if (!video.paused) raf = requestAnimationFrame(tick);
  }

  /* ---------- what stays of a video: the place, its line, a still, and where saved words came up again ---------- */
  /** A small picture of what is on the screen now, or '' when there is none to be had: copy-protected players refuse or hand out black. */
  function snap(max, q) {
    if (!st.settings.scenes || !video || video.readyState < 2 || !video.videoWidth || adOn()) return '';
    try {
      const k = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight)), c = doc.createElement('canvas');
      c.width = Math.round(video.videoWidth * k); c.height = Math.round(video.videoHeight * k);
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(video, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height).data; let lo = 255, hi = 0;
      for (let i = 0; i < d.length; i += 388) { const y = (3 * d[i] + 6 * d[i + 1] + d[i + 2]) / 10; if (y < lo) lo = y; if (y > hi) hi = y; }
      return hi - lo < 14 ? '' : c.toDataURL('image/jpeg', q);
    } catch { return ''; }
  }
  /** the picture for a word of line i, if the video still stands there */
  const scene = i => { const u = V && V.units[i], t = now(); return u && t > u.s - 1500 && t < u.e + 2500 ? snap(320, .6) : ''; };
  let stillAt = 0;
  function remember(still) {
    if (!V || V.status !== 'ok' || !video || page.id !== V.id || Z.kino || adOn()) return;
    const i = Z.at(V.units, now()), u = V.units[i], v = { id: V.id, pos: Math.floor(video.currentTime) };
    if (u && !u.x && u.t) { v.de = u.t.slice(0, 240); v.trl = (V.tr[i] || '').slice(0, 240); }
    const p = still && Date.now() - stillAt > 2e4 && snap(640, .7); if (p) { v.p = p; stillAt = Date.now(); }
    Z.send('video', { v }).catch(() => {});
  }
  /** Line i was heard to its end: a saved word in it has come up again. Every line counts once. */
  const cameUp = new Map();
  function came(i) {
    const u = V.units[i], on = u && begun === u.s; begun = -1;
    if (!on || u.x || video.muted || !video.volume || (V.met ||= new Set()).has(u.s)) return;
    V.met.add(u.s);
    for (const t of V.tok[i] || []) {
      const hd = t.c[0] && V.heads[t.c[0][0]], k = hd && Z.key(hd[0], hd[1]);
      if (k && st.saved[k]) cameUp.set(k + u.s, { k, title: V.title, url: V.url, t: Math.floor(u.s / 1000) });
    }
  }

  /* ---------- the line over the video ---------- */
  let moved = false, mx = -1, my = -1, mcx = -1, mcy = -1, px = -1, py = -1, pcx = -1, pcy = -1, stageMutAt = 0;  // after a tap or layout change WebKit makes up 0px mouse events; they are no hovering
  const isSamePt = (x, y, cx, cy, lx, ly, lcx, lcy, e) => lx >= 0 && x === lx && y === ly && cx === lcx && cy === lcy && !(e.movementX || e.movementY);
  const eatFakeMove = (same, e) => {
    // WebKit dispatches a synthetic 0px mousemove/pointermove after subtitle DOM or scroll changes, waking custom fullscreen controls.
    if (WEB && same && !e.buttons && stage && V && V.status === 'ok' && performance.now() - stageMutAt < 650) {
      e.stopImmediatePropagation();
    }
  };
  listen(window, 'mousemove', e => {
    const same = isSamePt(e.screenX, e.screenY, e.clientX, e.clientY, mx, my, mcx, mcy, e);
    moved = !Z.finger && !same;
    mx = e.screenX; my = e.screenY; mcx = e.clientX; mcy = e.clientY;
    eatFakeMove(same, e);
  }, { capture: true });
  listen(window, 'pointermove', e => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const same = isSamePt(e.screenX, e.screenY, e.clientX, e.clientY, px, py, pcx, pcy, e);
    px = e.screenX; py = e.screenY; pcx = e.clientX; pcy = e.clientY;
    eatFakeMove(same, e);
  }, { capture: true });
  /** a small embedded player has no room beside the word: there the card takes the player. A video smaller than a thumbnail has no room for the line; the panel keeps the text */
  const SMALL = ':host { z-index: 2147483000; } :host(:is(.card-open, .more)) { z-index: 2147483010; } :host(.tight) .card:not(.inline-card, .sheet) { left: max(6px, calc(50% - 190px)) !important; top: 6px !important; width: min(380px, calc(100% - 12px)) !important; max-width: none !important; height: calc(100% - 12px) !important; max-height: none !important; } :host(.tiny) .box { display: none; }';
  function makeStage() {
    const host = h('div', { id: 'zeile-stage' }), root = host.attachShadow({ mode: 'open' });
    Z.useStyle(root, 'player', 'card', ...(WEB ? [SMALL] : []));
    const de = h('div.de', { lang: 'de' }), tr = h('div.tr', { lang: targetLang() }), bar = h('div.bar'), tip = h('div.tip', { hidden: true }), flash = h('div.flash', { hidden: true, role: 'status', style: { visibility: 'visible' } });
    const btn = (label, title, f) => h('button', { type: 'button', title, 'aria-label': title, on: { click: f } }, label);
    const bLoop = btn(Z.icon('loop', 20), 'Satırı döngüye al (L)', () => toggleLoop()), bQuote = btn(Z.icon('bookmark', 20), 'Repliği kaydet (B)', () => saveQuote());
    const bPanel = !Z.phone ? btn(Z.icon('list', 20), 'Metin ve kelimeler paneli (P)', () => toggleDrawer()) : null;
    const bMore = btn(Z.icon('sliders', 20), 'Satır ayarları', () => more(optsEl.hidden)); bMore.setAttribute('aria-expanded', 'false');
    const tools = h('div.tools', null, ...transport(), h('span.sep', { 'aria-hidden': 'true' }), bLoop, bQuote, bPanel, bMore);
    /** a row of the settings behind the last button: what it is, how it stands, its key */
    const opt = (label, key, f) => { const s = h('span', null, label), b = h('b'); return { s, b, el: h('button.o', { type: 'button', on: { click: f } }, s, b, h('kbd', { 'aria-hidden': 'true' }, key)) }; };
    const oSlow = opt('Yavaş tekrar', '⇧S', () => toggleSlow()), oStop = opt('Satır sonunda dur', 'Q', () => toggleStop()), oDe = opt('Almanca satır', 'W', () => cycleDe()), oTr = opt('Çeviri satırı', 'E', () => cycleTr()), oLang = opt('Çeviri dili', '', () => cycleLang());
    const oPanel = !Z.phone ? opt('Metin ve kelimeler', 'P', () => { more(false); toggleDrawer(); }) : null;
    const oTime = h('b', { role: 'status' }), later = btn(Z.icon('plus', 16), 'Altyazıyı 0,5 sn geciktir (])', () => nudge(0.5)), sooner = btn('−', 'Altyazıyı 0,5 sn öne al ([)', () => nudge(-0.5));
    const optsEl = h('div.opts', { hidden: true, role: 'group', 'aria-label': 'Satır ayarları' }, oSlow.el, oStop.el, oDe.el, oTr.el, oLang.el,
      h('div.o', null, h('span', null, 'Altyazı zamanı'), sooner, oTime, later),
      oPanel && oPanel.el,
      h('button.o', { type: 'button', on: { click: () => { more(false); openKeys(); } } }, h('span', null, 'Klavye kısayolları'), h('kbd', { 'aria-hidden': 'true' }, '?')));
    const box = h('div.box.empty', null, tools, optsEl, flash, de, tr), wrap = h('div.stage', null, box);
    const pillText = h('span', null, 'Bu videoda Almanca altyazı var.');
    const pill = h('div.pill', { hidden: true }, pillText, h('button', { type: 'button', on: { click: () => start(true) } }, 'Aç'), h('button.no', { type: 'button', on: { click: () => { V.status = 'no'; draw(); } } }, 'Kapat'));
    const krow = (label, ...ks) => h('div.krow', null, h('span', null, label), h('span', null, ...ks.map(k => h('kbd', null, k)))), kpart = (name, ...rows) => h('div.kpart', null, h('h3', null, name), ...rows);
    const keysEl = h('div.keys', { role: 'dialog', 'aria-label': 'Klavye kısayolları', hidden: true },
      h('div.khead', null, h('span', null, 'Klavye kısayolları'), btn(Z.icon('close', 20), 'Kapat (Esc)', () => closeKeys())),
      h('div.kgrid', null,
        kpart('Satır', krow('Önceki satır', 'A'), krow('Sonraki satır', 'D'), krow('Tekrarla', 'S'), krow('Yavaş tekrarla', '⇧', 'S'), krow('Döngüye al', 'L'), krow('Repliği kaydet', 'B'), krow('Satır sonunda dur', 'Q')),
        h('div.kside', null,
          kpart('Görünüm', krow('Almanca satır', 'W'), krow('Çeviri satırı', 'E'), krow('Altyazıyı öne al', '['), krow('Altyazıyı geciktir', ']')),
          kpart('Diğer', !Z.phone && krow('Metin ve kelimeler paneli', 'P'), krow('Kartı kapat', 'Esc'), krow('Bu liste', '?')))));
    root.append(wrap, tip, pill, keysEl);
    let spots = null, lastY = null, over = false, timer = 0, tipFor = null, flashT = 0, dock = false, deW = 0, deH = 0, melted = '', keyed = false, at = -1, keysOpen = false;

    const card = (Z.phone ? Z.phone.card : Z.makeCard)({
      root, settings: () => st.settings, origin: () => host.getBoundingClientRect(),
      bounds: () => { const r = host.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom - 8 }; },
      onClose: () => {
        if (!keysOpen) host.classList.remove('card-open');
        for (const w of de.querySelectorAll('.open')) w.classList.remove('open');
        Z.light(de); beside(false);
        if (!over || !st.settings.hoverPause) { lift(); resume('card'); }
        else if (byUs === 'card') byUs = 'hover';
      }
    });

    function openKeys() {
      if (keysOpen) return;
      if (panel && panel.card && panel.card.isOpen) panel.card.close();
      if (card.isOpen) { if (byUs === 'card') byUs = 'keys'; card.close(); }
      if (byUs === 'hover') byUs = 'keys';
      pause('keys');
      keysOpen = true;
      hideTip();
      more(false);
      keysEl.hidden = false;
      host.classList.add('card-open', 'help');
      if (V) relayPatch(V, { kind: 'keysState', open: true });
      lift();
    }
    function closeKeys() {
      if (!keysOpen) return;
      keysOpen = false;
      keysEl.hidden = true; host.classList.remove('help');
      if (!card.isOpen) host.classList.remove('card-open');
      if (V) relayPatch(V, { kind: 'keysState', open: false });
      if (!over || !st.settings.hoverPause) { lift(); resume('keys'); }
      else if (byUs === 'keys') byUs = 'hover';
    }
    const toggleKeys = () => { keysOpen ? closeKeys() : openKeys(); };

    /** the settings of the line, open or shut */
    function more(on) {
      if (optsEl.hidden === !on) return;
      if (on && !dock) { const o = host.getBoundingClientRect(), b = box.getBoundingClientRect(); optsEl.style.setProperty('--replik-room', Math.max(120, (st.settings.place === 'top' ? o.bottom - b.bottom : b.top - o.top) - 66) + 'px'); }
      optsEl.hidden = !on; box.classList.toggle('more', on); host.classList.toggle('more', on); bMore.classList.toggle('on', on); bMore.setAttribute('aria-expanded', String(on));
      if (!on && root.activeElement && optsEl.contains(root.activeElement)) bMore.focus();
      if (on) look0();
    }
    for (const t of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend']) for (const el of [box, pill, keysEl]) el.addEventListener(t, e => e.stopPropagation(), { passive: true });
    // the line may appear under a pointer that is not moving: that must not stop the video
    function enter() { if (over) return; over = true; lift(); clearTimeout(timer); if (st.settings.hoverPause) timer = setTimeout(() => pause('hover'), 140); }
    function leave() { if (!over) return; over = false; hideTip(); clearTimeout(timer); timer = setTimeout(() => { if (!dock) more(false); lift(); if (!card.isOpen && !keysOpen) resume('hover'); }, 220); }
    box.addEventListener('mousemove', () => { if (moved) enter(); });
    box.addEventListener('mouseleave', () => { if (!keyed) leave(); });
    de.addEventListener('mousemove', e => { const w = moved && e.target.closest('.w'); if (w) showTip(w); });
    de.addEventListener('mouseout', e => { if (!e.relatedTarget || !de.contains(e.relatedTarget)) hideTip(); });
    de.addEventListener('click', e => {
      const w = e.target.closest('.w');
      if (Z.finger && melted && (!w || melted === 'hide' || w.classList.contains('known'))) { help = V.units[V.shown].s; return melt(); }   // the first tap writes the line out
      w ? pick(w) : card.close();
    });
    function pick(w, keys) {
      more(false);
      if (keysOpen) { if (byUs === 'keys') byUs = 'card'; closeKeys(); }
      pause('card'); if (byUs === 'hover' || byUs === 'keys') byUs = 'card';
      hideTip(); for (const x of de.querySelectorAll('.open')) x.classList.remove('open');
      w.classList.add('open'); host.classList.add('card-open');
      beside(!!Z.phone && !dock);
      look(card, w._z[0], w._z[1], w, keys); Z.light(de, V.tok[w._z[0]][w._z[1]], w); melt();
    }

    /* The line is one stop for the Tab key: it waits as it does under the pointer, the arrows walk along its words, Enter opens the card */
    Object.assign(de, { tabIndex: 0 }); de.setAttribute('role', 'group'); de.setAttribute('aria-label', 'Almanca satır. Oklarla kelimeye git, Enter ile aç.');
    const words = () => [...de.querySelectorAll('.w')];
    function mark(k) {
      const list = words(); for (const w of list) if (w.id) { w.removeAttribute('id'); w.classList.remove('at'); }
      at = k < 0 || !list.length ? -1 : Math.min(k, list.length - 1);
      const w = list[at]; if (!w) return de.removeAttribute('aria-activedescendant');
      w.id = 'zeile-at'; w.classList.add('at'); w.setAttribute('role', 'button'); de.setAttribute('aria-activedescendant', w.id); showTip(w);
    }
    function keys(e) {
      if (!keyed || root.activeElement !== de) return false;
      const k = { ArrowLeft: Math.max(0, at - 1), ArrowRight: at + 1, Home: 0, End: 999 }[e.key];
      if (k !== undefined) mark(k); else if ((e.key === 'Enter' || e.key === ' ') && words()[at]) pick(words()[at], true); else return false;
      return true;
    }
    de.addEventListener('focus', () => { if (!de.matches(':focus-visible')) { if (over && !box.matches(':hover')) leave(); return; } keyed = true; enter(); mark(Math.max(0, at)); });
    de.addEventListener('blur', () => { if (!keyed) return; keyed = false; if (card.isOpen) return mark(at); mark(-1); leave(); });
    // a click on the line leaves the keyboard with the player
    de.addEventListener('pointerdown', () => { de.removeAttribute('tabindex'); setTimeout(() => { de.tabIndex = 0; }, 400); });
    tr.addEventListener('click', () => { if (Z.finger && st.settings.tr === 'blur') tr.classList.toggle('blur'); });   // nothing to hover with
    /** phone held sideways: the line makes room for the card */
    function beside(on) { if (host.classList.contains('beside') === on) return; host.classList.toggle('beside', on); stale(); tick(); }

    function showTip(w) {
      if (tipFor === w || card.isOpen) return;
      hideTip(); tipFor = w;
      const [i, j] = w._z, t = V.tok[i][j], c = t.c[0], hd = c && V.heads[c[0]];
      if (!hd) tip.replaceChildren(h('span', null, 'Sözlükte yok' + (V.asr ? ' (otomatik altyazı yanlış duymuş olabilir)' : '')));
      else {
        const g = Z.gloss(w.textContent, hd);
        tip.replaceChildren(h('b', { lang: 'de' }, Z.title(hd[0], hd[1])), h('span', null, (hd[3] === 't' || !g ? '' : Z.LANG[hd[3]] + ': ') + (g || 'Türkçesi sözlükte yok')));
      }
      for (const l of (t.l || []).slice(0, 3)) tip.append(h('span.tip-ph', null, Z.bondLine(l, t, V.heads, says) + (l.p.some(p => p[0] > i) ? ' · devamı sonraki satırda' : l.p.some(p => p[0] < i) ? ' · başı önceki satırda' : '')));
      Z.light(de, t, w);
      tip.hidden = false;
      const o = host.getBoundingClientRect(), r = w.getBoundingClientRect(), below = st.settings.place === 'top', half = tip.offsetWidth / 2 + 8;
      tip.classList.toggle('below', below);
      tip.style.left = Math.max(half, Math.min(o.width - half, r.left + r.width / 2 - o.left)) + 'px';
      tip.style.top = (below ? r.bottom + 8 : r.top - 8) - o.top + 'px';
    }
    function hideTip() { tipFor = null; tip.hidden = true; if (!card.isOpen) Z.light(de); }

    /** where each spoken word sits, so the yellow bar can follow the voice */
    function measure(u) {
      const o = de.getBoundingClientRect();
      if (!o.width) return null;
      deW = de.offsetWidth; deH = de.offsetHeight;
      const all = [...de.querySelectorAll('span')].filter(s => s._z);
      return (u.w || []).map(([a, b, ms]) => {
        const r = all.filter(s => { const t = V.tok[u.i][s._z[1]]; return t.a < b && t.b > a; }).flatMap(s => [...s.getClientRects()]).filter(x => x.width > 0);
        if (!r.length) return { ms };
        const same = r.filter(x => Math.abs(x.top - r[0].top) < 4), x = same[0].left;
        return { ms, x: x - o.left, y: Math.max(...same.map(q => q.bottom)) - o.top, w: same[same.length - 1].right - x };
      });
    }
    function voice(u, t) {
      if (!u || !u.w) { lastY = null; bar.style.opacity = 0; return; }
      spots ||= measure(u);
      if (!spots) { lastY = null; bar.style.opacity = 0; return; }
      let k = -1; while (k + 1 < spots.length && spots[k + 1].ms <= t + 30) k++;
      if (k === bar._k) return;
      const s = spots[k];
      bar._k = k;
      if (!s) { lastY = null; bar.style.opacity = 0; return; }
      if (!(s.w > 0)) return;
      bar.classList.toggle('go', lastY != null && Math.abs(lastY - s.y) < 4);
      lastY = s.y;
      bar.style.opacity = 1; bar.style.transform = `translate3d(${s.x}px, ${s.y}px, 0) scaleX(${s.w / 100})`;
    }

    const hold = () => box.classList.toggle('holding', held >= 0 || looping);
    function syncQuote() {
      const saved = !!(V && V.shown >= 0 && V.quoted && V.quoted.has(V.shown));
      bQuote.classList.toggle('on', saved);
      bQuote.replaceChildren(Z.icon(saved ? 'bookmarkFill' : 'bookmark', 20));
      const title = saved ? 'Replik kaydedildi (B)' : 'Repliği kaydet (B)';
      bQuote.title = title; bQuote.setAttribute('aria-label', title);
    }

    function show(i, t) {
      if (V.shown !== i) {
        stageMutAt = performance.now();
        V.shown = i; spots = null; lastY = null; bar._k = -2; bar.classList.remove('go'); bar.style.opacity = 0;
        if (tipFor) hideTip();
        box.classList.toggle('empty', i < 0);
        hold(); syncQuote();
        if (i >= 0) {
          if (V.from && !V.units[i].t && !V.units[i].x) de.replaceChildren(h('span.x', null, 'Almancaya çevriliyor…'));
          else Z.fillLine(de, V.units[i], V.tok[i], V.heads, st, i);
          de.append(bar); trLine(); if (keyed) mark(0);
        }
      }
      if (i >= 0) voice(V.units[i], t);
    }
    function trLine() {
      stageMutAt = performance.now();
      const u = V && V.shown >= 0 && V.units[V.shown], tx = u && V.tr[V.shown] || '', mode = st.settings.tr, list = mode === 'new', due = u && !tx && !u.x && V.trKind === 'auto';
      tr.lang = list ? 'tr' : (V && V.trLang || targetLang());
      tr.className = 'tr' + (mode === 'blur' ? ' blur' : list || due ? ' gl' : '');
      if (list && u) tr.replaceChildren(...glosses(V.shown)); else tr.textContent = tx;
      tr.hidden = !u || mode === 'hide' || !list && !tx && !due;
      tr.title = !list && V && autoTr(V, V.shown) ? Z.isChrome ? 'Otomatik çeviri (cihazda)' : 'Otomatik çeviri (Apple, cihazın içinde)' : '';
      const b = dock && optsEl.hidden ? Math.min(230, box.offsetHeight) : 0;
      if (b > high) box.style.setProperty('--replik-keep', (high = b) + 'px');
      fit();
    }
    /** the new words of a line with their meaning: help that does not translate the sentence */
    function glosses(i) {
      const out = [], seen = new Set();
      for (const t of V.tok[i] || []) {
        const hd = !t.f && t.c[0] && V.heads[t.c[0][0]];
        if (!hd || hd[3] !== 't' || !hd[4] || seen.has(hd[0]) || seen.size > 3 || Z.status(st, hd[0], hd[1], hd[2]) !== 'new') continue;
        seen.add(hd[0]);
        const o = hd[4].split(/\s*;\s*/).filter(Boolean), k = Z.fit && V.tr[i] ? Z.fit(o, V.tr[i]) : -1;
        if (out.length) out.push(h('i', null, '·'));
        out.push(h('b', { lang: 'de' }, hd[0]), ' ' + (k >= 0 ? o[k] : o.slice(0, 2).join(', ')));
      }
      return out;
    }
    /** Listening first: while the video runs, known words (or all of them) are only lines. They come back at every stop: the pointer, a pause, S, a tap. */
    function melt(fresh) {
      const s = st.settings, u = V && V.status === 'ok' && V.shown >= 0 && V.units[V.shown];
      const how = u && s.de !== 'full' && !(over || card.isOpen || keysOpen || !video || video.paused || help === u.s) ? s.de : '';
      if (how === melted && !fresh) return;
      if (how !== melted) {
        melted = how; de.classList.toggle('melt', !!how); de.classList.toggle('all', how === 'hide');
        if (panel) panel.reveal(!how); relayTop({ kind: 'peek', id: V && V.id, open: !how });
      }
      const shut = !tr.hidden && !!(how && !(s.tr === 'new' && how === 'new') || !tr.firstChild);
      tr.classList.toggle('shut', shut);
      box.style.setProperty('--replik-fold', shut && !dock ? tr.offsetTop + tr.offsetHeight - de.offsetTop - de.offsetHeight + 'px' : '0px');
    }
    /** the plate is as wide as its widest line and no wider */
    function hug() {
      box.style.width = ''; if (dock || !V || V.shown < 0 || bar.parentNode !== de) return;
      const r = doc.createRange(), all = [];
      r.setStart(de, 0); r.setEndBefore(bar); all.push(...r.getClientRects());
      if (!tr.hidden && tr.firstChild) { r.selectNodeContents(tr); all.push(...r.getClientRects()); }
      const q = all.filter(x => x.width > 0); if (!q.length) return;
      const c = getComputedStyle(box), w = Math.max(...q.map(x => x.right)) - Math.min(...q.map(x => x.left));
      box.style.width = Math.ceil(w + parseFloat(c.paddingLeft) + parseFloat(c.paddingRight)) + 2 + 'px';
    }
    const fit = () => { hug(); melt(true); };
    /** under the picture nothing may jump: the line keeps the height it once needed, until its width or its letters change */
    let high = 0;
    const loose = () => { high = 0; box.style.removeProperty('--replik-keep'); };
    /** The control strip of a player nobody knows: buttons, scrubbers, timestamps, watermarks or shadow-DOM controls across the foot of the video.
     *  Returns { top, shown } or null when there are no DOM controls (e.g. native <video controls>). */
    const SKIP_TAG = /^(?:SCRIPT|STYLE|LINK|META|NOSCRIPT|VIDEO|AUDIO|SOURCE|TRACK|OPTION|TEMPLATE)$/;
    const CAPTION_CLS = /(?:^|[\s_-])(?:caption|captions|subtitle|subtitles|cue|vjs-text-track|jw-captions|plyr__captions|shaka-text)(?:$|[\s_-])/i;
    const CTL_SEL = 'button, input[type="range"], [role="slider"], [role="progressbar"], [role="button"], media-control-bar, media-time-range, media-play-button, media-mute-button, media-fullscreen-button, media-pip-button, [class*="control" i], [class*="progress" i], [class*="seek" i], [class*="scrub" i], [class*="timeline" i], [class*="slider" i]';
    const BAR_HIDE_SEL = 'media-control-bar, [class*="control" i], [class*="progress" i], [class*="seek" i], [class*="scrub" i], [class*="timeline" i], [class*="bar" i]';
    const INTERACTIVE_SEL = 'button, input[type="range"], [role="slider"], [role="progressbar"], [role="button"], media-control-bar, media-time-range, media-play-button, media-mute-button, media-fullscreen-button, media-pip-button';
    const TIME_RE = /\b\d{1,2}:\d{2}(?::\d{2})?\b/;
    function hasSolidBg(cs) {
      const bg = cs.backgroundColor;
      if (!bg || bg === 'transparent') return false;
      const m = /(?:rgba?\([^,]+,[^,]+,[^,]+,\s*(\d*\.?\d+)|\/\s*(\d*\.?\d+%?))\s*\)/.exec(bg);
      if (!m) return true;
      const raw = m[1] ?? m[2];
      const a = raw.endsWith('%') ? parseFloat(raw) / 100 : parseFloat(raw);
      return Number.isFinite(a) ? a > 0.05 : true;
    }
    function hasPaint(cs) {
      if (hasSolidBg(cs)) return true;
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return true;
      if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') return true;
      if (parseFloat(cs.borderBottomWidth) > 0 && cs.borderBottomStyle !== 'none') return true;
      return false;
    }
    const isFadeBackdrop = (cs, q, r) => !hasSolidBg(cs) && parseFloat(cs.borderTopWidth) <= 0 && /gradient/i.test(cs.backgroundImage || '') && q.height > 80 && q.width >= r.width * .7;
    function directText(el) {
      let s = '';
      for (const n of el.childNodes || []) if (n.nodeType === 3) s += n.data;
      return s.replace(/\s+/g, ' ').trim();
    }
    function effectiveOpacity(el) {
      let o = 1;
      for (let e = el; e && e.nodeType === 1; e = e.parentElement || (e.getRootNode && e.getRootNode().host) || null) {
        const v = parseFloat(getComputedStyle(e).opacity);
        if (Number.isFinite(v)) o *= v;
        if (o < .08) return o;
      }
      return o;
    }
    function deepElementsAt(x, y) {
      const out = [], seen = new Set();
      const visit = root => {
        if (!root || typeof root.elementsFromPoint !== 'function') return;
        let list;
        try { list = root.elementsFromPoint(x, y); } catch { return; }
        for (const el of list || []) {
          if (!el || seen.has(el)) continue;
          seen.add(el);
          out.push(el);
          if (el.shadowRoot && el.id !== 'zeile-stage' && el.id !== 'zeile-panel' && el.id !== 'zeile-meter') visit(el.shadowRoot);
        }
      };
      visit(doc);
      return out;
    }
    function footStrip(p, r) {
      const scope = footScope(p, r);
      const maxH = Math.min(180, r.height * .45), footY = r.top + r.height * .45;
      let top = Infinity, hidden = false;
      const isOwn = el => {
        if (!el) return true;
        for (let cur = el; cur; cur = cur.getRootNode && cur.getRootNode().host || null) {
          if (cur === host || cur.id === 'zeile-stage' || cur.id === 'zeile-panel' || cur.id === 'zeile-meter' || host.contains(cur)) return true;
        }
        return false;
      };
      const isCap = el => { const c = typeof el.className === 'string' ? el.className : ''; return !!(c && CAPTION_CLS.test(c)); };
      const climbBar = (el, q, stop) => {
        let boxTop = q.top, at = el.parentElement;
        while (at && at !== stop && at !== doc.body && at !== doc.documentElement) {
          const aq = at.getBoundingClientRect();
          if (!(aq.width > 0 && aq.height >= 2 && aq.height <= Math.min(160, r.height * .4) && aq.top >= footY && aq.top < r.bottom && aq.bottom <= r.bottom + 40)) break;
          const acs = getComputedStyle(at);
          if (!hasSolidBg(acs) && parseFloat(acs.borderTopWidth) <= 0 && aq.height > 100) break;
          boxTop = Math.min(boxTop, aq.top);
          at = at.parentElement;
        }
        top = Math.min(top, boxTop);
      };

      // Layer 1: viewport-coordinate probe (catches fixed portals, deep React trees, sibling overlays, Shadow DOM)
      const extraRoots = new Set();
      const vx0 = Math.max(0, r.left + 2), vx1 = Math.min(innerWidth - 1, r.right - 2);
      const vy0 = Math.max(0, footY), vy1 = Math.min(innerHeight - 1, r.bottom - 2);
      if (vx1 > vx0 + 20 && vy1 > vy0 + 10) {
        const cols = [.05, .16, .30, .50, .70, .84, .95], minY = Math.max(vy0, r.bottom - Math.min(180, r.height * .38));
        const probed = new Set();
        for (let y = vy1 - 6; y >= minY; y -= 12) {
          for (const f of cols) {
            const x = vx0 + (vx1 - vx0) * f;
            for (const el of deepElementsAt(x, y)) {
              if (probed.has(el)) continue;
              probed.add(el);
              if (el === doc.documentElement || el === doc.body || el === p || isOwn(el) || SKIP_TAG.test(el.tagName) || isCap(el)) continue;
              if (el.closest?.('#zeile-stage, #zeile-panel, #zeile-meter')) continue;
              const q = el.getBoundingClientRect();
              if (!(q.width > 0 && q.height >= 1 && q.height <= maxH && q.top >= footY && q.top < r.bottom - 1 && q.bottom <= r.bottom + 40 && q.right > r.left + 2 && q.left < r.right - 2)) continue;
              const cs = getComputedStyle(el);
              if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse' || effectiveOpacity(el) < .08) continue;
              // Collect enclosing bottom container so sibling thin scrubbers or pointer-events:none watermarks inside it are scanned too.
              let anc = el;
              for (let k = 0; k < 3 && anc.parentElement && anc.parentElement !== doc.body && anc.parentElement !== doc.documentElement; k++) {
                const par = anc.parentElement, pq = par.getBoundingClientRect();
                if (pq.height <= Math.min(220, r.height * .48) && pq.top >= footY - 30 || sameBox(pq, r)) anc = par;
                else break;
              }
              if (anc !== scope) extraRoots.add(anc);
              if (isFadeBackdrop(cs, q, r)) continue;
              const isUi = el.matches?.(INTERACTIVE_SEL)
                || el.matches?.(CTL_SEL) && (q.height <= 24 || hasPaint(cs))
                || el.tagName === 'svg' || el.tagName === 'SVG' || el.tagName === 'IMG'
                || cs.cursor === 'pointer' || hasPaint(cs) || !!directText(el);
              if (isUi) climbBar(el, q, null);
            }
          }
        }
      }

      // Layer 2: reverse-order (last/topmost child first) DOM + open ShadowRoot scan across scope and discovered bar containers
      let n = 0;
      const visited = new Set(), stack = [];
      const pushKids = (root, op, clip) => {
        const kids = root && root.children;
        if (!kids) return;
        for (let i = 0; i < kids.length; i++) stack.push([kids[i], op, clip]);
      };
      for (const root of [scope, ...extraRoots]) {
        if (!root || isOwn(root)) continue;
        const baseOp = root === scope ? 1 : effectiveOpacity(root);
        if (root.shadowRoot) pushKids(root.shadowRoot, baseOp, false);
        pushKids(root, baseOp, false);
      }
      while (stack.length && n < 2000) {
        const [el, parentOp, parentClip] = stack.pop();
        if (visited.has(el) || isOwn(el) || SKIP_TAG.test(el.tagName) || isCap(el)) continue;
        visited.add(el);
        n++;
        const cs = getComputedStyle(el);
        if (cs.display === 'none') {
          if (el.matches?.(BAR_HIDE_SEL)) hidden = true;
          continue;
        }
        const oRaw = parseFloat(cs.opacity), op = parentOp * (Number.isFinite(oRaw) ? oRaw : 1);
        const q = el.getBoundingClientRect();
        const collapsed = parentClip || (cs.overflowY === 'hidden' && q.height <= 1) || (cs.overflowX === 'hidden' && q.width <= 1);
        if (el.shadowRoot) pushKids(el.shadowRoot, op, collapsed);
        if (el.tagName !== 'svg' && el.tagName !== 'SVG' && el.children && el.children.length) pushKids(el, op, collapsed);
        const vis = !collapsed && op >= .08 && cs.visibility !== 'hidden' && cs.visibility !== 'collapse';
        const horiz = q.width > 0 && q.right > r.left + 2 && q.left < r.right - 2;
        const offBelow = horiz && q.height >= 1 && q.top >= r.bottom - 1 && q.top <= r.bottom + 240;
        if (offBelow) { if (el.matches?.(CTL_SEL)) hidden = true; continue; }
        if (!horiz || !(q.height >= 1 && q.height <= maxH && q.top >= footY && q.top < r.bottom - 1 && q.bottom <= r.bottom + 40)) continue;
        if (isFadeBackdrop(cs, q, r)) continue;
        let hit = false;
        if (el.matches?.(INTERACTIVE_SEL)) {
          hit = true;
        } else if (el.matches?.(CTL_SEL)) {
          hit = q.height <= 24 || hasPaint(cs);
        } else if (q.top >= r.top + r.height * .58 && ((el.tagName === 'svg' || el.tagName === 'SVG') && q.width >= 8 && q.height >= 8 && q.width <= 72 && q.height <= 72
          || cs.cursor === 'pointer' && q.height <= 64 && q.width <= r.width * .98)) {
          hit = true;
        } else if (q.top >= r.top + r.height * .62 && q.width >= r.width * .35 && q.height <= 24 && hasPaint(cs)) {
          hit = true;
        } else if (q.top >= r.top + r.height * .62 && q.height <= 52 && q.width <= r.width * .65 && TIME_RE.test(directText(el))) {
          hit = true;
        } else if (q.top >= r.top + r.height * .78 && q.height >= 6 && q.height <= 56 && q.width <= r.width * .45) {
          const tx = el.tagName === 'IMG' ? 'img' : directText(el);
          if (tx && tx.length <= 28 && tx.split(' ').length <= 3 && !/[.!?]/.test(tx)) hit = true;
        }
        if (!hit) continue;
        if (!vis) { hidden = true; continue; }
        climbBar(el, q, scope);
      }
      return top < Infinity ? { top, shown: true } : hidden ? { top: r.bottom, shown: false } : null;
    }
    /** YouTube's own controls push the line up, but never while the pointer is on it or a card is open: nobody should have to chase a button */
    function lift() {
      if (doc.hidden) return;
      if (over && !keyed && !box.matches(':hover')) over = false;
      melt();
      host.classList.toggle('paused', !!video && video.paused && !card.isOpen && !keysOpen);
      const p = player(); if (!p || over || card.isOpen || keysOpen || dock) return;
      if (Z.phone) { const f = Z.phone.foot(); if (f) host.style.setProperty('--replik-lift', f + 'px'); host.classList.toggle('ctl', f > 0); return; }
      if (WEB) {
        const r = host.getBoundingClientRect();
        const liftFor = (topPx, fallbackPx) => {
          if (r.height > 0 && Number.isFinite(topPx) && topPx < r.bottom) {
            return Math.round(Math.max(0, Math.min(r.height * .5, r.bottom - topPx + 14 - r.height * .05)));
          }
          return fallbackPx;
        };
        const knownBar = (sel, active, fallbackPx) => {
          const c = p.querySelector(sel), cr = c && c.getBoundingClientRect();
          const barTop = cr && cr.height > 0 ? cr.top : Infinity;
          const extra = r.height > 0 ? footStrip(p, r) : null;
          const shown = active || !!(extra && extra.shown);
          const top = Math.min(active ? barTop : Infinity, extra && extra.shown ? extra.top : Infinity);
          const fb = c && c.offsetHeight ? c.offsetHeight + 12 : fallbackPx;
          host.style.setProperty('--replik-lift', liftFor(top, fb) + 'px');
          host.classList.toggle('ctl', shown);
        };
        if (p.classList.contains('jwplayer')) return knownBar('.jw-controlbar', !p.classList.contains('jw-flag-user-inactive') && !p.classList.contains('jw-state-idle'), 54);
        if (p.classList.contains('video-js')) return knownBar('.vjs-control-bar', !p.classList.contains('vjs-user-inactive'), 48);
        if (p.classList.contains('plyr')) return knownBar('.plyr__controls', !p.classList.contains('plyr--hide-controls'), 52);
        if (p.classList.contains('artplayer-app')) return knownBar('.art-bottom', p.classList.contains('art-control-show'), 54);
        const strip = r.height > 0 ? footStrip(p, r) : null;
        // the plate already stands 5% above the foot: only the rest of the way to 14px over the strip is added
        const fallback = video && video.controls ? Math.round(Math.max(24, 68 - r.height * .05)) : 56;
        host.style.setProperty('--replik-lift', (strip ? liftFor(strip.top, fallback) : fallback) + 'px');
        host.classList.toggle('ctl', strip ? strip.shown : !!video && (video.paused || p.matches(':hover')));
        return;
      }
      const c = p.querySelector('.ytp-chrome-bottom');
      let ch = c ? c.offsetHeight : 0;
      if (c && typeof p.getBoundingClientRect === 'function') {
        const pr = p.getBoundingClientRect(), cr = c.getBoundingClientRect();
        const prog = p.querySelector('.ytp-progress-bar-container'), gr = prog && prog.getBoundingClientRect();
        const top = gr && gr.height > 0 && gr.top < cr.top ? gr.top : cr.top;
        const measured = pr.height > 0 && cr.height > 0 && pr.bottom > top ? Math.round(pr.bottom - top) : 0;
        if (measured > ch && measured < pr.height * 0.4) ch = measured;
      }
      host.style.setProperty('--replik-lift', (ch > 0 ? ch + 6 : 48) + 'px');
      host.classList.toggle('ctl', !p.classList.contains('ytp-autohide'));
    }
    function look0() {
      const s = st.settings, now = s.place + s.size;
      wrap.classList.toggle('top', s.place === 'top'); host.style.setProperty('--replik-size', s.size);
      bLoop.classList.toggle('on', looping); bLoop.setAttribute('aria-pressed', String(looping));
      const row = (o, text, on) => { o.b.textContent = text; o.el.classList.toggle('on', !!on); };
      row(oSlow, slow ? fmtSlow(Number(s.slowRate) || 0.75) : 'kapalı', slow); row(oStop, s.autoPause ? 'açık' : 'kapalı', s.autoPause);
      row(oDe, DE[s.de] || DE.full, s.de !== 'full');
      oTr.s.textContent = targetName() + ' satır';
      row(oTr, TR[s.tr] || TR.show, s.tr !== 'show');
      row(oLang, targetName(), targetLang() !== 'tr');
      if (bPanel) { bPanel.classList.toggle('on', drawerOpen); bPanel.setAttribute('aria-pressed', String(drawerOpen)); }
      if (oPanel) row(oPanel, drawerOpen ? 'açık' : 'kapalı', drawerOpen);
      host.classList.toggle('drawer-open', drawerOpen);
      const o = V && V.userOffset || 0; oTime.textContent = `${o > 0 ? '+' : ''}${String(o).replace('.', ',')} sn`;
      hold(); syncQuote();
      trLine();
      if (now !== looks) { looks = now; loose(); stale(); if (card.isOpen) card.place(); }
    }
    let looks = '';
    /** the words have moved: the yellow bar has to be measured again */
    const stale = () => { spots = null; lastY = null; bar._k = -2; bar.classList.remove('go'); };
    let wide = 0;
    new ResizeObserver(() => {
      if (WEB) { host.classList.toggle('tight', host.offsetHeight > 0 && host.offsetHeight < 400); host.classList.toggle('tiny', host.offsetWidth > 0 && host.offsetWidth < 200); }
      if (host.offsetWidth !== wide) {
        wide = host.offsetWidth; loose();
        if (panel) panel.mount();
      }
      stale(); fit(); if (card.isOpen && !Z.phone) card.close(); lift(); if (V && V.status === 'ok' && V.shown >= 0) tick();
    }).observe(host);
    // a card that opens while the line is still moving goes with it
    let gliding = false;
    const glide = () => { if (!gliding || doc.hidden) return; if (card.isOpen) card.place(); requestAnimationFrame(glide); };
    wrap.addEventListener('transitionrun', e => { if (e.target === wrap && !gliding) { gliding = true; glide(); } });
    for (const t of ['transitionend', 'transitioncancel']) wrap.addEventListener(t, e => { if (e.target === wrap) { gliding = false; if (card.isOpen) card.place(); } });
    new ResizeObserver(() => requestAnimationFrame(() => { if (card.isOpen && !gliding) card.place(); })).observe(box);       // the Turkish line may come in while a card is open
    new ResizeObserver(() => {
      if (de.offsetWidth === deW && de.offsetHeight === deH) return;
      deW = de.offsetWidth; deH = de.offsetHeight; stale();
      if (V && V.status === 'ok' && V.shown >= 0) tick();
    }).observe(de);

    return {
      host, card, show, lift, keys, hold, syncQuote, openKeys, closeKeys, toggleKeys, keysEl, more, apply: look0,
      get keysOpen() { return keysOpen; }, get open() { return !optsEl.hidden; }, get dock() { return dock; }, get busy() { return over || card.isOpen || keysOpen; },
      /** over the picture or, on a phone held upright, under it */
      mount(to, under) {
        if (host.parentNode === to) return;
        over = false; clearTimeout(timer);                              // a line that was taken away never hears that the pointer left it
        dock = under; host.classList.toggle('dock', dock); host.classList.remove('ctl', 'beside'); loose(); stale();
        dock ? to.prepend(host) : to.append(host); fit();
        if (WEB && !dock) scheduleLift(120, 450);
        if (!card.isOpen && !keysOpen) resume('hover');
      },
      ask: (on, msg) => { if (msg) pillText.textContent = msg; pill.hidden = !on; host.classList.toggle('ask', on); },
      flash: s => {
        flash.textContent = s; flash.hidden = false;
        const top = st.settings.place === 'top', toolsOn = over || tools.matches(':focus-within');
        const gap = toolsOn && optsEl.hidden ? '58px' : '14px';
        if (!dock) {
          flash.style.top = top ? `calc(100% + ${gap})` : '';
          flash.style.bottom = top ? '' : `calc(100% + ${gap})`;
        } else { flash.style.top = ''; flash.style.bottom = ''; }
        clearTimeout(flashT); flashT = setTimeout(() => { flash.hidden = true; }, 1100);
      },
      refresh: () => { for (const w of de.querySelectorAll('span')) if (w._z) Z.paint(w, V.tok[w._z[0]][w._z[1]], V.heads, st); look0(); stale(); }
    };
  }

  /* ---------- putting things on the page ---------- */
  let watched = null, shown = false, flexyEl = null, drawerOpen = false, liftTimer = 0, liftFollow = 0;
  const scheduleLift = (delay = 90, again = 0) => {
    if (!liftTimer) liftTimer = setTimeout(() => { liftTimer = 0; if (stage) stage.lift(); }, delay);
    if (again) { clearTimeout(liftFollow); liftFollow = setTimeout(() => { liftFollow = 0; if (stage) stage.lift(); }, again); }
  };
  ends.push(() => { clearTimeout(liftTimer); clearTimeout(liftFollow); });
  const shows = new MutationObserver(ms => {
    if (!stage) return;
    if (WEB) {
      if (ms.every(m => stage.host.contains(m.target))) return;
      scheduleLift(80, 320);
    } else stage.lift();
  });      // the player's own controls come and go
  const watchFlexy = new MutationObserver(() => {
    if (!V) return;
    if (panel) panel.mount();
    if (meter) meter.mount();
    if (stage) { stage.lift(); tick(); }
  });
  let mediaLife = null, pausedAt = 0;
  function releaseVideo() {
    if (mediaLife) mediaLife.abort();
    mediaLife = video = null;
    byUs = '';                                                         // pause ownership belongs to the old video
    clearTimeout(pausedAt);
    cancelAnimationFrame(raf); raf = 0;
  }
  function releasePlayer() {
    releaseVideo();
    shows.disconnect(); watchFlexy.disconnect();
    watched = flexyEl = null;
  }
  function watchPlayer() {
    const p = player(), v = WEB ? findWebVideo() : p && p.querySelector('video.html5-main-video, video');
    if (!WEB && !Z.phone) {
      const f = doc.querySelector('ytd-watch-flexy');
      if (f !== flexyEl) { flexyEl = f; watchFlexy.disconnect(); if (f) watchFlexy.observe(f, { attributes: true, attributeFilter: ['theater', 'fullscreen'] }); }
    }
    if (video && video !== v) releaseVideo();
    if (v && v !== video) {
      slow = false; normalRate = 1;
      video = v;
      mediaLife = new AbortController();
      const onMedia = (type, fn) => v.addEventListener(type, fn, { signal: mediaLife.signal });
      for (const t of ['play', 'playing', 'seeking', 'seeked', 'timeupdate', 'loadeddata']) onMedia(t, () => {
        if (v !== video) return;
        if (t === 'play') { byUs = ''; if (stage) stage.lift(); }
        if ((t === 'seeking' || t === 'seeked') && performance.now() - jumpAt > 400) {
          scrubAt = performance.now();
          pin = -1; help = -1; begun = -1;
          if (held >= 0) { held = -1; if (stage) stage.hold(); }
        }
        if (t === 'seeking' && looping && performance.now() - loopAt > 400 && V && V.units[loopIdx]) {
          const lu = V.units[loopIdx], ms = v.currentTime * 1000;
          if (ms < lu.s - 2500 || ms > lu.e + 2500) resetLoop();
        }
        if (!raf || v.paused) tick();
      });
      onMedia('playing', () => { syncClock(); onceMore('played'); });
      onMedia('pause', () => { syncClock(); flush(); if (stage) stage.lift(); clearTimeout(pausedAt); pausedAt = setTimeout(() => { if (v === video && v.paused) remember(true); }, 400); });
    }
    const c = Z.phone ? Z.phone.controls() : WEB ? (p && footScope(p, p.getBoundingClientRect()) || p) : p;
    if (c !== watched) {
      watched = c; shows.disconnect();
      if (c) shows.observe(c, WEB
        ? { attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'data-state', 'data-visible', 'data-active'], subtree: true, childList: true }
        : { attributes: true, attributeFilter: ['class'], subtree: !!Z.phone, childList: !!Z.phone });
    }
  }

  /* ---------- watched minutes strip directly under the video ---------- */
  function makeMeter() {
    const place = host => {
      if (Z.phone) {
        const to = Z.phone.block();
        if (to && host.parentNode !== to) {
          const stEl = doc.getElementById('zeile-stage');
          stEl && stEl.parentNode === to ? stEl.after(host) : to.prepend(host);
        }
        return;
      }
      if (WEB) {
        Z.placeUnder(host, webAnchor());
        return;
      }
      const below = doc.querySelector('ytd-watch-flexy #below');
      if (below && host.parentNode !== below) below.prepend(host);
    };
    return Z.makeMeter({
      getSt: () => st, getSec: () => todayBase + heard,
      classes: [Z.phone && 'phone', WEB && 'web'].filter(Boolean),
      watchTheme: true, ends, place
    });
  }

  function toggleDrawer(want) {
    if (Z.phone || !V) return;
    const p = player();
    if (!WEB && !fsEl()) {
      if (!st.settings.panel) app.set({ panel: true });
      const el = doc.getElementById('zeile-panel');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    const next = typeof want === 'boolean' ? want : !drawerOpen;
    if (next && !p) return;
    drawerOpen = next;
    if (drawerOpen) {
      if (getComputedStyle(p).position === 'static') p.style.position = 'relative';
      panel ||= Z.makePanel(app);
      panel.setDrawer(true, p, () => toggleDrawer(false));
    } else if (panel) {
      if (inFrame || !st.settings.panel || fsEl()) panel.unmount();
      else panel.setDrawer(false);
    }
    if (stage) stage.apply();
  }

  function draw() {
    if (V) watchPlayer(); else releasePlayer();
    syncClock();
    const p = player(), s = V && V.status, active = ['ok', 'load', 'err'].includes(s) || (s === 'none' && V && V.canExt), line = s === 'ok' || s === 'ask', list = st.settings.panel && active;
    if (!active || !p) drawerOpen = false;
    const under = !!Z.phone && Z.phone.upright(), to = !line || !p ? null : under ? Z.phone.block() : area();
    if (to) {
      stage ||= makeStage(); stage.mount(Z.kino ? doc.querySelector('.kino-box') || to : to, under);
      stage.host.hidden = !under && adOn();
      stage.ask(s === 'ask', V.from ? 'Almanca altyazı yok; cihazda Almancaya çevrilebilir.' : 'Bu videoda Almanca altyazı var.');
      if (s === 'ask') stage.show(-1, 0); stage.apply(); stage.lift();
    } else if (stage) { stage.closeKeys(); stage.card.close(); stage.host.remove(); }
    const is = s === 'ok' && !!p; doc.documentElement.toggleAttribute('data-zeile', is);
    if (WEB && s === 'ok' && video && video.textTracks) {
      for (const tt of video.textTracks) if (tt.mode === 'showing') borrow(tt);
    } else if (s !== 'load') giveBack();
    if (drawerOpen && p) {
      panel ||= Z.makePanel(app);
      panel.setDrawer(true, p, () => toggleDrawer(false));
      if (WEB && inFrame) relayFull();
      return;
    }
    if (WEB && inFrame) { if (panel) panel.unmount(); relayFull(); return; }
    if (active) { meter ||= makeMeter(); meter.mount(); } else if (meter) meter.unmount();
    if (list) {
      panel ||= Z.makePanel(app);
      if (panel.drawer) panel.setDrawer(false);
      else panel.mount();
      if (Z.kino) {
        const root = doc.getElementById('zeile-panel')?.shadowRoot;
        if (root && !root.getElementById('kino-panel-style')) {
          root.append(h('style', { id: 'kino-panel-style' }, ':host(#zeile-panel.web-panel) { margin-top: 0 !important; }'));
        }
      }
      panel.draw();
    } else if (panel) panel.unmount();
    if (!Z.phone) return;
    if (!line && !list && !active) Z.phone.off();
    if (is !== shown) { shown = is; window.dispatchEvent(new Event('resize')); }                     // page.css changes the size of the player: YouTube has to measure it again
  }

  function stop() { flush(true); restoreRate(); resetLoop(); cancelAnimationFrame(raf); raf = 0; pin = held = help = begun = lastStepT = -1; jumpAt = scrubAt = 0; byUs = ''; drawerOpen = false; if (stage) stage.closeKeys(); V = null; relayTop({ kind: 'bye' }); draw(); }

  const app = {
    get V() { return V; }, get st() { return st; }, ends, go, look, transport, saveQuote,
    toggleKeys: () => { if (V && V.status === 'ok' && stage) stage.toggleKeys(); },
    ...(WEB ? { mountAnchor: webAnchor, nudge, setRate, uploadVtt, pickTrack, searchSubs, episode } : {}), repair, trouble,
    set: p => { Object.assign(st.settings, p); apply(); return Z.send('settings', { p }).catch(() => {}); },
    /** save words of this video, each with the sentence it was met in */
    keep: list => Z.send('saveMany', { list: list.map(x => { const t = V.tok[x.i][x.j]; return { id: x.id, ex: example(x.i)(V.units[x.i].t.slice(t.a, t.b)), pic: scene(x.i) }; }) }),
    retry: () => { if (!V || V.status !== 'err') return; if (V.kind === 'gone') return location.reload(); if (V.kind === 'net' && V.search) return findExternal(V, V.search.request, V.search.hint); V.status = 'load'; draw(); if (fail) boot(2); else load(V); }
  };

  const toggleStop = () => { app.set({ autoPause: !st.settings.autoPause }); if (stage) stage.flash('Satır sonunda durma: ' + (st.settings.autoPause ? 'açık' : 'kapalı')); };
  const DE = { full: 'tam', new: 'yalnız yeni kelimeler', hide: 'gizli' }, TR = { show: 'açık', new: 'yalnız yeni kelimeler', blur: 'bulanık', hide: 'kapalı' };
  const cycleDe = () => { const n = { full: 'new', new: 'hide' }[st.settings.de] || 'full'; app.set({ de: n }); if (stage) stage.flash('Almanca satır: ' + DE[n]); };
  /** without a translation only the row of meanings is left to choose */
  const cycleTr = () => { const s = st.settings.tr, n = V && !V.trKind ? s === 'new' ? 'hide' : 'new' : { show: 'new', new: 'blur', blur: 'hide' }[s] || 'show'; app.set({ tr: n }); if (stage) stage.flash(targetName() + ' satır: ' + TR[n]); };
  const cycleLang = () => { const order = ['tr', 'en', 'fr'], next = order[(order.indexOf(targetLang()) + 1) % order.length]; app.set({ trLang: next }); if (stage) stage.flash('Çeviri dili: ' + (Z.TR_LANGS?.[next] || next)); };

  /** after settings or word states changed */
  function apply() {
    if (!V) return;
    const now = wait(), w = now === 'quiet' ? '' : now, s = V.status;                      // what has once been opened stays open
    if (V.quiet && now !== 'quiet') { V = null; start(); return; }
    if (!V.force && s !== 'none' && (s !== 'no' || V.siteOff) && (w ? w !== s : s === 'off' || s === 'ask' || V.siteOff)) { V = null; start(); return; }
    if (V.asr && s === 'ok' && V.mend !== st.settings.mend) { const f = V.force; pin = held = help = begun = -1; V = null; start(f); return; }
    if (s === 'ok' && (V.trLang || 'tr') !== targetLang()) {
      const nextLang = targetLang();
      V.trLang = nextLang;
      V.pick = { ...V.pick, tr: Z.pickTracks([...(page.tracks || []), ...(V.extTracks || [])], nextLang).tr };
      V.tr = []; V.trAuto = []; V.said = {}; V.people = null; V.trWait = false; V.trKind = '';
      if (V.from === nextLang && V.srcUnits) {
        V.tr = V.srcUnits.map(u => u.x ? '' : u.t); V.trKind = 'human';
      } else if (V.kinoText) {
        V.kinoText.noTR = false; V.kinoText.near = ''; V.kinoText.human = !!V.pick.tr;
        if (V.kinoText.human) kinoHuman(V);
        kinoText(V);
      } else turkish(V);
      relayFull();
    }
    if (slow && video) { try { video.playbackRate = Number(st.settings.slowRate) || 0.75; } catch {} }
    draw();
    if (stage) stage.refresh();
    if (panel) panel.refresh();
    if (meter) meter.update(true);
    tick();
  }

  /* ---------- listening time: counts real playback while studying with Replik ---------- */
  let heard = 0, lastV = 0, lastT = performance.now();
  let clock = 0, pace = 0;
  /** A video you only listen to counts as well: out of sight a slow clock is enough, and none at all while it is paused. */
  function syncClock() {
    const next = !V ? 0 : !doc.hidden ? 1000 : video && !video.paused ? 5000 : 0;
    if (next === pace) return;
    if (!pace) { lastT = performance.now(); lastV = video ? video.currentTime : 0; }
    clearInterval(clock);
    clock = (pace = next) ? setInterval(countTime, next) : 0;
  }
  function countTime() {
    const t = performance.now(), real = (t - lastT) / 1000; lastT = t;
    if (WEB && stage && !doc.hidden) stage.lift();                      // other players show and hide their controls without telling
    if (Z.phone && Z.phone.lost()) draw();                              // YouTube has rebuilt its page
    if (V && V.status === 'ok' && !doc.hidden) { V.open = (V.open || 0) + 1; shelve(V); }
    if (!video) return;
    const dv = (video.currentTime - lastV) / (video.playbackRate || 1); lastV = video.currentTime;
    if (video.paused || video.muted || !video.volume || dv <= 0 || !page.id || !(!WEB && german(page) || V && V.status === 'ok') || adOn()) return;   // on other sites only Replik's own line tells that it is German
    const dt = Math.min(dv, real);
    heard += dt;
    if (meter && meter.host.isConnected) meter.update();
    if (WEB && inFrame && V && Math.floor(heard) % 5 === 0) relayPatch(V, { kind: 'cur', cur: V.cur, todaySec: Math.round(todayBase + heard) });
    if (heard >= 20) flush();
  }
  ends.push(() => clearInterval(clock));
  function flush(last) {
    if (last) shelve(V, true);
    if (cameUp.size) { const list = [...cameUp.values()]; cameUp.clear(); Z.send('met', { list }).catch(() => {}); }
    if (heard < 1) return;
    const sec = Math.round(heard); heard = 0;
    Z.send('listened', { sec }).then(l => { if (typeof l === 'number') { todayBase = l; if (meter) meter.update(); } }, () => { heard += sec; });
    remember(Date.now() - stillAt > 9e4);
  }
  listen(window, 'pagehide', () => { flush(true); relayTop({ kind: 'bye' }); });
  // YouTube moves its columns when the window changes size or enters fullscreen/theater; stage & panel must follow
  let sized = 0, fsSettle = 0;
  listen(window, 'resize', () => { clearTimeout(sized); sized = setTimeout(() => { if (V) draw(); }, 250); });
  const onFs = () => {
    clearTimeout(fsSettle);
    if (!V) return;
    draw();
    if (stage) { stage.lift(); tick(); }
    if (!fsEl() && panel && V.cur >= 0) panel.current(V.cur, true);
    fsSettle = setTimeout(() => { if (!V) return; draw(); if (stage) { stage.lift(); tick(); } if (!fsEl() && panel && V.cur >= 0) panel.current(V.cur, true); }, 200);
  };
  listen(doc, 'fullscreenchange', onFs);
  listen(doc, 'webkitfullscreenchange', onFs);
  ends.push(() => { clearTimeout(sized); clearTimeout(fsSettle); });
  // ... and most often when the pointer moves or a fade finishes: check immediately and once transitions settle
  if (WEB) {
    listen(doc, 'pointermove', () => scheduleLift(90, 380), { passive: true });
    listen(doc, 'pointerdown', () => scheduleLift(90, 380), { passive: true });
    listen(doc, 'click', () => scheduleLift(90, 380), { passive: true });
    listen(doc, 'transitionend', () => scheduleLift(60), { passive: true });
  }
  listen(doc, 'visibilitychange', () => {
    syncClock();
    if (doc.hidden) { cancelAnimationFrame(raf); raf = 0; flush(); return remember(true); }
    if (V) draw();
    tick(); if (V) garden(3e5);
    for (const c of [stage && stage.card, panel && panel.card]) if (c) c.refresh();
  });

  /* ---------- keys and clicks ---------- */
  listen(window, 'keydown', e => {
    if (!V || V.status !== 'ok' || !st.settings.on && !V.force) return;
    const el = e.composedPath()[0];
    if (e.code === 'Escape') {
      if (stage && stage.keysOpen) { stage.closeKeys(); e.stopPropagation(); e.preventDefault(); return; }
      if (stage && stage.open) { stage.more(false); e.stopPropagation(); e.preventDefault(); return; }
      const c = [stage && stage.card, panel && panel.card].find(x => x && x.isOpen);
      if (c) { c.close(); e.stopPropagation(); e.preventDefault(); return; }
      if (drawerOpen) { toggleDrawer(false); e.stopPropagation(); e.preventDefault(); }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (stage && !e.shiftKey && stage.keys(e)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (!st.settings.keys) return;
    if (el && el.nodeType === 1 && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
    if (e.key === '?' || (e.shiftKey && e.code === 'Slash' && (e.key === '/' || e.key === '?'))) {
      if (stage) { e.preventDefault(); e.stopImmediatePropagation(); stage.toggleKeys(); }
      return;
    }
    if (e.shiftKey && !(e.code === 'KeyS' || e.code === 'BracketLeft' || e.code === 'BracketRight')) return;
    const step = e.shiftKey ? 2 : 0.5;
    const f = e.shiftKey
      ? { KeyS: toggleSlow, BracketLeft: () => nudge(-step), BracketRight: () => nudge(step) }[e.code]
      : { KeyA: () => move(-1), KeyS: () => move(0), KeyD: () => move(1), KeyL: toggleLoop, KeyB: () => saveQuote(), KeyQ: toggleStop, KeyW: cycleDe, KeyE: cycleTr, KeyP: () => toggleDrawer(), BracketLeft: () => nudge(-step), BracketRight: () => nudge(step) }[e.code];
    if (!f) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (stage) { if (stage.keysOpen) stage.closeKeys(); stage.card.close(); }
    f();
  }, { capture: true });

  // a click outside an open card or shortcuts HUD only closes it: it must not also start or stop the video
  let eat = 0;
  for (const t of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click']) listen(window, t, e => {
    const path = e.composedPath();
    if (t === 'pointerdown') {
      eat = 0;
      if (stage && stage.keysOpen && !path.includes(stage.keysEl)) {
        stage.closeKeys();
        const p = area(); if (p && path.includes(p)) eat = e.timeStamp || 1;
      }
      for (const c of [stage && stage.card, panel && panel.card]) {
        if (!c || !c.isOpen || path.includes(c.el) || path.some(x => x._z)) continue;
        c.close(); const p = area(); if (p && path.includes(p) && !(stage && path.includes(stage.host))) eat = e.timeStamp || 1;
      }
    }
    if (eat) { e.stopPropagation(); if (t !== 'touchstart' && e.cancelable) e.preventDefault(); if (t === 'click' || t === 'touchend') eat = 0; }   // a finger may still go on and scroll
  }, { capture: true, passive: false });

  /* ---------- wiring ---------- */
  if (!WEB) listen(doc, 'zeile:evt', e => {
    let s; try { s = JSON.parse(e.detail); } catch { return; }
    if (!s || typeof s !== 'object') return;
    page = { ...s, tracks: Array.isArray(s.tracks) ? s.tracks : [] };
    if (booted) onPage();
  });
  function onPage() {
    if (page.id !== (V && V.id || '')) { if (V) stop(); if (page.id) { start(); garden(3e5); } return; }
    if (!V) return;
    if (V.quiet && wait() !== 'quiet') return start();                  // a sign of German came late: a track, the outer page's title
    // YouTube multi-audio switch (e.g., original <-> German auto-dub): reload if the chosen caption track changes.
    if (!WEB && !V.manualPick && page.audio && V.audio && page.audio !== V.audio) {
      V.audio = page.audio;
      const np = Z.pickTracks(page.tracks, targetLang()), nt = np.de || np.other || null;
      if ((nt ? nt.id : '') !== V.trackId) return start(V.force);
    }
    if (newcomer(V)) return renew(V);
    if (V.status === 'none' && !V.from && (Z.pickTracks(page.tracks, targetLang()).de || Z.pickTracks(page.tracks, targetLang()).other) || V.status === 'ask' && !wait()) return start();
    draw();
  }

  /* ---------- universal HTML5 video scanner (no bridge.js needed) ---------- */
  function scanWebState() {
    if (Z.kino) return Z.kino.page();                                   // the cinema for own recordings knows what it plays
    const v = findWebVideo(), p = webPlayer();
    if (!v && !p) return { id: '', site: 'web', tracks: [] };
    const tracks = [], seen = new Set(), own = new Set();                   // own: those of the page's <track> elements
    if (v) {
      const ttList = v.textTracks ? [...v.textTracks] : [];
      for (const el of v.querySelectorAll('track')) {
        const k = (el.kind || 'subtitles').toLowerCase(); own.add(el.track);
        if (k !== 'subtitles' && k !== 'captions') continue;
        const rawSrc = (el.getAttribute('src') || '').trim();
        const src = rawSrc && el.src && el.src !== location.href ? el.src : '';
        const ttIdx = el.track ? ttList.indexOf(el.track) : -1;
        const tt = ttIdx >= 0 ? ttList[ttIdx] : null;
        const hasCues = !!(tt && tt.cues && tt.cues.length);
        // Ignore empty placeholder <track src=""> with no loaded cues.
        if (!src && !hasCues) continue;
        if (src && SPRITE_URL.test(src)) continue;
        const lang = (Z.normLang ? (Z.normLang(el.srclang) || Z.normLang(el.label)) : (el.srclang || '').toLowerCase()) || guessSubLang(src) || 'und';
        const id = src || ('tt:' + ttIdx + ':' + lang + ':' + (el.label || ''));
        if (seen.has(id)) continue;
        seen.add(id);
        const item = { lang, kind: '', name: el.label || (lang === 'und' ? 'Site altyazısı' : lang), id, url: src };
        if (ttIdx >= 0) item.textTrackIdx = ttIdx;
        tracks.push(item);
      }
      for (let idx = 0; idx < ttList.length; idx++) {
        const tt = ttList[idx];
        if (tt.kind !== 'subtitles' && tt.kind !== 'captions') continue;
        if (tracks.some(x => x.textTrackIdx === idx)) continue;
        const lang = (Z.normLang ? (Z.normLang(tt.language) || Z.normLang(tt.label)) : (tt.language || '').toLowerCase()) || 'und';
        // a track that is switched off shows no cues at all, even if the player has them; the placeholders of above stay out
        const empty = !(tt.cues && tt.cues.length);
        if (empty && (lang === 'und' || own.has(tt))) continue;
        const id = 'tt:' + idx + ':' + lang;
        if (!seen.has(id)) {
          seen.add(id);
          tracks.push({ lang, kind: '', name: tt.label || (lang === 'und' ? 'Site altyazısı' : lang), id, url: '', textTrackIdx: idx, ...(empty ? { empty } : {}) });
        }
      }
    }
    for (const [href, t] of webNetSubs) {
      if (!seen.has(href)) { seen.add(href); tracks.push(t); }
    }
    const meta = activeMeta();
    const se = meta && meta.season && meta.episode ? `S${meta.season} · E${meta.episode}` : '';
    const title = [meta && meta.title, se, meta && meta.epTitle].filter(Boolean).join(' · ')
      || (inFrame && tabTitle ? tabTitle : doc.title) || '';
    const baseKey = (meta && meta.key) || Z.hash((inFrame && tabUrl ? tabUrl : location.href) + '|' + (v && (v.currentSrc || v.src) || ''));
    let hostLabel = '';
    try { hostLabel = new URL(inFrame && tabUrl ? tabUrl : location.href).hostname.replace(/^www\./, ''); } catch {}
    const dur = v && Number.isFinite(v.duration) && v.duration > 0 ? Math.round(v.duration) : 0;
    return {
      site: 'web',
      film: dur >= 2400 || !!(meta && (meta.imdb || meta.tmdb || meta.type || se)),      // known as one, or as long as one
      id: 'web:' + baseKey,
      keep: 'web:' + ((meta && meta.key) || Z.hash((inFrame && tabUrl ? tabUrl : location.href) + '|' + title.replace(/^(?:\(\d+\)|[▶►•])\s*/, ''))),   // the address of the video itself is another one every time
      url: inFrame && tabUrl ? tabUrl : location.href,
      title,
      about: '',
      channel: hostLabel || 'Video',
      poster: (meta && meta.poster) || (v && v.poster) || '',
      sec: dur,
      live: !!(v && v.duration === Infinity),
      ad: false,
      audio: 'de',
      cc: tracks.length > 0,
      cur: null,
      tracks
    };
  }

  let lastWebSig = '';
  function pollWeb(force) {
    if (!WEB || !booted) return;
    const best = findWebVideo();
    if (!video || !video.isConnected || (best && best !== video)) {
      watchPlayer();
      if (video && V && V.status === 'ok') { draw(); tick(); }
    }
    const s = scanWebState();
    const sig = JSON.stringify({ id: s.id, title: s.title, film: s.film, t: [...names(s.tracks)] });
    if (V) grow(V).catch(() => {});
    if (!force && sig === lastWebSig) return;
    lastWebSig = sig;
    page = s;
    onPage();
  }
  if (WEB) {
    let webTimer;
    const schedule = () => {
      clearInterval(webTimer);
      if (!doc.hidden) webTimer = setInterval(() => pollWeb(false), 900);
    };
    schedule();
    listen(doc, 'visibilitychange', () => { schedule(); if (!doc.hidden) pollWeb(false); });
    ends.push(() => clearInterval(webTimer));
  }

  if (WEB && globalThis.browser && browser.runtime && browser.runtime.onMessage) {
    const onRelay = m => {
      if (!m || !m.zeileRelay || !m.msg || m.from > 0) return false;
      const msg = m.msg;
      if (msg.kind === 'hello') {
        if (msg.meta) { topMeta = msg.meta; pollWeb(!!(V && V.quiet)); }
        relayFull();
      } else if (msg.kind === 'meta' && msg.meta) {
        const prevKey = topMeta && topMeta.key || '';
        topMeta = msg.meta;
        pollWeb(prevKey !== (topMeta.key || '') || !!(V && V.quiet));
      } else if (msg.kind === 'go' && typeof msg.i === 'number') go(msg.i);
      else if (msg.kind === 'move' && typeof msg.d === 'number') move(msg.d);
      else if (msg.kind === 'slow') toggleSlow();
      else if (msg.kind === 'loop') toggleLoop();
      else if (msg.kind === 'autoPause') toggleStop();
      else if (msg.kind === 'cycleDe') cycleDe();
      else if (msg.kind === 'cycleTr') cycleTr();
      else if (msg.kind === 'panel') toggleDrawer(typeof msg.open === 'boolean' ? msg.open : undefined);
      else if (msg.kind === 'nudge' && typeof msg.d === 'number') nudge(msg.d);
      else if (msg.kind === 'rate' && typeof msg.rate === 'number') setRate(msg.rate);
      else if (msg.kind === 'quote') saveQuote(typeof msg.i === 'number' ? msg.i : undefined);
      else if (msg.kind === 'vtt' && typeof msg.text === 'string') uploadVtt(msg.text, msg.name);
      else if (msg.kind === 'pick' && typeof msg.id === 'string') pickTrack(msg.id);
      else if (msg.kind === 'search' && typeof msg.query === 'string') searchSubs(msg.query);
      else if (msg.kind === 'episode') episode(msg.s, msg.e);
      else if (msg.kind === 'repair' && typeof msg.enabled === 'boolean') repair(msg.enabled);
      else if (msg.kind === 'keys') {
        if (V && V.status === 'ok' && stage) {
          if (typeof msg.open === 'boolean') msg.open ? stage.openKeys() : stage.closeKeys();
          else stage.toggleKeys();
        }
      }
      else if (msg.kind === 'retry') app.retry();
      else if (msg.kind === 'open' && page.id) start(true);
      else if (msg.kind === 'close' && V) { V.status = 'no'; V.force = false; V.search = null; draw(); }
      return false;
    };
    browser.runtime.onMessage.addListener(onRelay);
    ends.push(() => browser.runtime.onMessage.removeListener(onRelay));
  }

  const garden = Z.watch(() => booted ? st : null, () => { apply(); if (meter) meter.update(true); });
  ends.push(() => garden.dispose());
  if (globalThis.browser && browser.storage && browser.storage.onChanged) {
    const syncDay = (ch, area) => {
      if (area !== 'local') return;
      const d = Z.day(), k = 'days:' + d.slice(0, 7);
      if (ch[k] && ch[k].newValue) { const l = (ch[k].newValue[d.slice(8)] || {}).l; if (typeof l === 'number') { todayBase = l; if (meter) meter.update(); } }
    };
    browser.storage.onChanged.addListener(syncDay);
    ends.push(() => browser.storage.onChanged.removeListener(syncDay));
  }

  /** the toolbar popup asks what is going on here, and switches the line on or off for this video */
  const state = () => {
    const sum = V && V.status === 'ok' ? Z.summary(V, st) : null;
    return { site: WEB ? 'web' : 'youtube', id: page.id, title: V && V.title || page.title, audio: page.audio, status: V ? V.status : '', asr: !!V && V.asr, from: V ? V.from : '', needLang: V ? V.needLang : '', tr: V ? V.trKind : '', err: V ? V.err : '', cov: sum && sum.all ? sum.ok / sum.all : null, fresh: sum ? sum.fresh.length : 0 };
  };
  Object.assign(Z.ops, {
    state,
    open() { if (page.id) start(true); return state(); },
    close() { if (V) { V.status = 'no'; V.force = false; V.search = null; draw(); } return state(); },
    panel(open) { toggleDrawer(typeof open === 'boolean' ? open : undefined); return state(); }
  });

  /** Asks for settings and words. Without an answer the panel says why, and Replik goes on trying. */
  let again = 0;
  async function boot(n) {
    clearTimeout(again);
    let s = null, why = null;
    try { s = await Z.send('boot', null, 3000); if (!s) throw new Error('Replik’in arka planı cevap vermiyor.'); } catch (e) { why = e; }
    if (life.signal.aborted) return;
    if (why) again = setTimeout(boot, Math.min(6e4, 800 * 2 ** n), n + 1);
    if (why && n < 2 && !why.kind) return;                              // it may only be slow to start
    if (s) {
      st = { ...s, settings: { ...Z.DEFAULTS, ...s.settings } };
      if (typeof s.todaySec === 'number') todayBase = s.todaySec;
      if (s.tabUrl) tabUrl = s.tabUrl;
      if (s.tabTitle) tabTitle = s.tabTitle;
      if (Array.isArray(s.frameUrls)) frameUrls = s.frameUrls;
      inFrame = !!(s.frameId > 0);
    }
    fail = why;
    if (!booted) {
      booted = true;
      if (WEB && inFrame) relayTop({ kind: 'hello' });
      if (WEB) pollWeb(true);
      else { cmd({ op: 'hello' }); onPage(); }
    } else if (V) { const f = V.force; V = null; start(f); }
  }
  ends.push(() => clearTimeout(again), () => Z.phone && Z.phone.off());
  boot(0);
})(globalThis.Zeile ||= {});
