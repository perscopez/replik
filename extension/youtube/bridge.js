/* Replik bridge: runs in YouTube's page to read player state, request captions or go to a line.
   Talks to app.js with CustomEvents whose detail is a JSON string. Nothing here is trusted by the other side. */
(function () {
  'use strict';
  if (window.__zeileBridge) return;
  window.__zeileBridge = true;
  const life = new AbortController();
  const listen = (target, type, fn) => target.addEventListener(type, fn, { signal: life.signal });
  const poll = tell => {
    let timer;
    const sync = () => {
      clearInterval(timer);
      if (!document.hidden) timer = setInterval(tell, 700);
    };
    sync();
    listen(document, 'visibilitychange', sync);
    listen(document, 'zeile:cut', () => { clearInterval(timer); life.abort(); window.__zeileBridge = false; });
  };

  let last = '', before = null;                                       // before = the user's own caption state, to put back

  const player = () => document.getElementById('movie_player');
  const call = (p, f, ...a) => { try { return p && typeof p[f] === 'function' ? p[f](...a) : undefined; } catch { return undefined; } };
  const label = n => (n && (n.simpleText || (n.runs || []).map(r => r.text).join(''))) || '';

  /** language & auto-dub metadata of the spoken audio track */
  function audioMeta(p, r) {
    const langRe = /^(?!und|mul|zxx)([a-z]{2,3}(?:-[a-z0-9]+)?)(?:\.(\d+))?$/i;
    const parse = s => {
      const m = typeof s === 'string' && langRe.exec(s.trim());
      return m ? { lang: m[1], code: m[2] || '' } : null;
    };
    const autoDubLangs = new Set();
    const markDub = (pId, isDub) => {
      if (!pId || !(isDub || pId.code === '10')) return;
      autoDubLangs.add(pId.lang.toLowerCase());
      autoDubLangs.add(pId.lang.split('-')[0].toLowerCase());
    };

    const avail = call(p, 'getAvailableAudioTracks');
    if (Array.isArray(avail)) {
      for (const a of avail) {
        const info = a && a.getLanguageInfo && call(a, 'getLanguageInfo');
        markDub(parse(info && info.id) || parse(a && a.id), !!(info && info.isAutoDubbed));
      }
    }
    const fmts = r && r.streamingData && r.streamingData.adaptiveFormats;
    if (Array.isArray(fmts)) {
      for (const f of fmts) {
        const at = f && f.audioTrack;
        if (at) markDub(parse(at.id), !!at.isAutoDubbed);
      }
    }
    const cap = r && r.captions && r.captions.playerCaptionsTracklistRenderer;
    if (cap && Array.isArray(cap.audioTracks)) {
      for (const at of cap.audioTracks) markDub(parse(at && at.audioTrackId), false);
    }

    let lang = '', autoDub = false;
    const cur = call(p, 'getAudioTrack');
    const curInfo = cur && cur.getLanguageInfo && call(cur, 'getLanguageInfo');
    const curParsed = parse(curInfo && curInfo.id) || parse(cur && cur.id);
    if (curParsed) {
      lang = curParsed.lang;
      autoDub = !!(curInfo && curInfo.isAutoDubbed) || curParsed.code === '10';
    } else {
      const defFmt = Array.isArray(fmts) && fmts.find(f => f && f.audioTrack && f.audioTrack.audioIsDefault);
      const defParsed = defFmt && parse(defFmt.audioTrack.id);
      if (defParsed) {
        lang = defParsed.lang;
        autoDub = !!defFmt.audioTrack.isAutoDubbed || defParsed.code === '10';
      } else if (cap && Array.isArray(cap.audioTracks)) {
        const defAt = cap.audioTracks[cap.defaultAudioTrackIndex] || cap.audioTracks.find(a => a && a.audioTrackId && !/\.10$/.test(a.audioTrackId));
        const atParsed = defAt && parse(defAt.audioTrackId);
        if (atParsed) { lang = atParsed.lang; autoDub = atParsed.code === '10'; }
      }
      if (!lang && cap && Array.isArray(cap.captionTracks)) {
        const asrs = cap.captionTracks.filter(t => t.kind === 'asr');
        if (asrs.length === 1 && !/[?&]variant=timing-optimized\b/i.test(asrs[0].baseUrl || '')) lang = asrs[0].languageCode || '';
      }
    }
    return { lang, autoDub, autoDubLangs };
  }

  function state() {
    const path = location.pathname, clip = /^\/(shorts|live)\/([^/]+)/.exec(path);
    const shorts = !!clip && clip[1] === 'shorts';
    if (path !== '/watch' && !clip) return { id: '' };
    const active = shorts && document.querySelector('ytd-reel-video-renderer[is-active], ytm-reel-video-renderer[is-active]');
    const p = active && active.querySelector('.html5-video-player') || player(), r = call(p, 'getPlayerResponse');
    if (!r || !r.videoDetails) return { id: '' };
    const d = r.videoDetails, urlId = clip ? clip[2] : new URLSearchParams(location.search).get('v');
    if (urlId && d.videoId && d.videoId !== urlId) return { id: '' };
    const list = r.captions && r.captions.playerCaptionsTracklistRenderer;
    const rawTracks = (list && list.captionTracks) || [];
    const asrCount = rawTracks.filter(t => t.kind === 'asr').length;
    const am = audioMeta(p, r);
    const activeLc = am.lang.toLowerCase(), activeBase = activeLc.split('-')[0];
    const mf = r.microformat && r.microformat.playerMicroformatRenderer;
    const metadata = {
      id: d.videoId, title: d.title || '', description: (d.shortDescription || '').slice(0, 5000),
      textLang: d.defaultLanguage || mf?.defaultLanguage || '', audio: am.lang, autoDub: am.autoDub, live: !!d.isLive
    };
    if (shorts) return { ...metadata, shorts };
    const now = call(p, 'getOption', 'captions', 'track');
    return {
      ...metadata, about: metadata.description.slice(0, 400), channel: d.author || '', sec: +d.lengthSeconds || 0,
      ad: p.classList.contains('ad-showing'),
      cc: !!call(p, 'isSubtitlesOn'), cur: now && now.languageCode ? { lang: now.languageCode, kind: now.kind || '', name: now.languageName || '' } : null,
      tracks: rawTracks.map(t => {
        const lc = String(t.languageCode || '').toLowerCase(), base = lc.split('-')[0];
        const isDubAsr = t.kind === 'asr' && (am.autoDubLangs.has(lc) || am.autoDubLangs.has(base) || (asrCount > 1 && /[?&]variant=timing-optimized\b/i.test(t.baseUrl || '')));
        const matchesAudio = !!(activeLc && (activeLc === lc || activeBase === base));
        const dub = isDubAsr ? (matchesAudio ? 2 : 1) : 0;
        return { lang: t.languageCode, kind: t.kind || '', name: label(t.name), id: t.vssId || '', url: t.baseUrl || '', ...(dub ? { dub } : {}) };
      })
    };
  }

  function tell(force) {
    if (document.hidden && !force) return;
    const page = state(), s = JSON.stringify(page);
    if (!force && s === last) return;
    const leftShort = !page.shorts && last.includes('"shorts":true');
    last = s;
    // Shorts metadata must not start the watch-page caption player.
    if (page.shorts) {
      document.dispatchEvent(new CustomEvent('zeile:evt', { detail: '{"id":""}' }));
      document.dispatchEvent(new CustomEvent('zeile:reel', { detail: s }));
    } else {
      if (leftShort) document.dispatchEvent(new CustomEvent('zeile:reel', { detail: '{"id":""}' }));
      document.dispatchEvent(new CustomEvent('zeile:evt', { detail: s }));
    }
  }

  listen(document, 'zeile:cmd', e => {
    let m; try { m = JSON.parse(e.detail); } catch { return; }
    const p = player();
    if (m.op === 'hello') tell(true);
    if (!p) return;
    if (m.op === 'seek' && m.t >= 0 && typeof p.seekTo === 'function') { call(p, 'seekTo', m.t, true); call(p, 'playVideo'); e.preventDefault(); }
    if (m.op === 'load') {                                            // makes the player fetch this track itself
      if (!before) before = { id: m.vid, on: !!call(p, 'isSubtitlesOn'), track: call(p, 'getOption', 'captions', 'track') };
      call(p, 'loadModule', 'captions');
      const list = call(p, 'getOption', 'captions', 'tracklist');
      const pick = Array.isArray(list) && list.length
        ? (m.vssId && list.find(x => x.vss_id === m.vssId))
          || list.find(x => x.languageCode === m.lang && (x.kind || '') === (m.kind || ''))
          || list.find(x => x.languageCode === m.lang)
          || (m.any ? list[0] : null)
        : null;
      const track = pick || Object.assign({ languageCode: m.lang }, m.kind ? { kind: m.kind } : {}, m.vssId ? { vss_id: m.vssId } : {});
      call(p, 'setOption', 'captions', 'track', {});
      call(p, 'setOption', 'captions', 'track', track);
    }
    if (m.op === 'restore' && before) {
      const b = before; before = null;
      if (b.id !== m.vid) return;
      if (b.on && b.track && b.track.languageCode) call(p, 'setOption', 'captions', 'track', b.track);
      else call(p, 'unloadModule', 'captions');
      tell();
    }
  });

  // The player can be ready between page-data-updated and the next heartbeat.
  document.addEventListener('loadedmetadata', e => {
    if (e.target.tagName === 'VIDEO' && (!last || last === '{"id":""}')) tell();
  }, { capture: true, signal: life.signal });
  listen(document, 'yt-navigate-finish', () => { before = null; tell(); });
  listen(document, 'yt-page-data-updated', () => tell());
  listen(document, 'visibilitychange', () => { if (!document.hidden) tell(); });
  poll(tell);
})();
