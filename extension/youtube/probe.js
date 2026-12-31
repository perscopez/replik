/* Zeile universal video probe: stays completely inert on ordinary web pages; asks background to attach Zeile only when a real video player is present. */
(function () {
  'use strict';
  if (window.__zeileProbe || window.__zeileAttached) return;
  if (/(^|\.)youtube\.com$/i.test(location.hostname)) return;
  window.__zeileProbe = true;

  const Z = globalThis.Zeile;
  if (!Z?.send) return;
  const life = new AbortController();

  const KNOWN = '.jwplayer, .video-js, .plyr, .artplayer-app, .shaka-video-container, [data-player], #vplayer, .fp-player, media-controller, media-player, mux-player, .rp, .fluid_video_wrapper, .dplayer, .clappr-player';
  const BACKDROP = /hero|backdrop|banner|trailer|teaser|preview|bg-video/i;
  const RETRY = [750, 1500, 3000];
  let sent = false, checks = 0, retry = 0, retried = 0;

  function isBackdrop(v) {
    if (!v.muted || v.controls || v.closest(KNOWN)) return false;
    if (v.querySelector('track[kind="subtitles"], track[kind="captions"]')) return false;
    if (v.loop) return true;
    const hint = (v.currentSrc || v.src || '') + ' ' + (v.className || '') + ' ' + (v.parentElement && v.parentElement.className || '');
    return BACKDROP.test(hint);
  }

  function qualifies(v) {
    if (!v || v.tagName !== 'VIDEO') return false;
    if (isBackdrop(v)) return false;
    const r = v.getBoundingClientRect();
    const big = r.width >= 240 && r.height >= 135;
    if (v.closest(KNOWN) && (big || r.width === 0)) return true;
    if (big && v.querySelector('track[kind="subtitles"], track[kind="captions"]')) return true;
    const inFrame = window !== window.top;
    if (inFrame && big && r.width >= innerWidth * 0.55 && r.height >= innerHeight * 0.45) return true;
    const dur = Number.isFinite(v.duration) ? v.duration : 0;
    if (big && (dur >= 180 || v.duration === Infinity)) return true;
    if (big && dur >= 45 && (!v.muted || v.controls)) return true;
    if (big && !v.paused && (!v.muted || v.controls)) return true;
    return false;
  }

  function scan() {
    if (sent || window.__zeileAttached) return true;
    const vids = document.querySelectorAll('video');
    for (const v of vids) {
      if (qualifies(v)) { trigger(); return true; }
    }
    if (document.querySelector(KNOWN)) { trigger(); return true; }
    return false;
  }

  function trigger() {
    if (sent || retry || !visible()) return;
    sent = true;
    Z.send('attach').then(ok => ok ? stop() : failed(), failed);
  }
  const visible = () => !life.signal.aborted && !document.hidden && !window.__zeileAttached;
  function failed() {
    sent = false;
    if (!visible() || retried >= RETRY.length) return;
    retry = setTimeout(() => { retry = 0; retried++; check(); }, RETRY[retried]);
  }

  // Catch user-initiated playback immediately on any real video.
  for (const ev of ['play', 'playing', 'loadedmetadata']) {
    document.addEventListener(ev, e => {
      if (document.hidden || sent || !e.target || e.target.tagName !== 'VIDEO') return;
      if (qualifies(e.target)) trigger();
    }, { capture: true, passive: true, signal: life.signal });
  }

  // Empty pages need no timer. Look only at new subtrees and changed player markers.
  let due = 0, timer = 0;
  const candidate = 'video, ' + KNOWN;
  const obs = new MutationObserver(list => {
    if (sent || retry || due || document.hidden) return;
    for (const m of list) {
      const hit = m.type === 'attributes' ? m.target.matches(candidate)
        : m.target.tagName === 'VIDEO' || Array.from(m.addedNodes).some(el =>
          el.nodeType === 1 && (el.matches(candidate) || el.querySelector(candidate)));
      if (hit) { due = setTimeout(() => { due = 0; check(); }, 400); break; }
    }
  });

  // A video can still acquire its size or duration while the player loads.
  function check() {
    if (!visible() || retry || scan() || checks >= 20 || !document.querySelector('video')) {
      clearInterval(timer); timer = 0;
    } else if (!timer) timer = setInterval(() => { checks++; check(); }, 1250);
  }
  function suspend() {
    obs.disconnect();
    clearTimeout(due); clearInterval(timer); clearTimeout(retry); due = timer = retry = 0;
  }
  function resume() {
    suspend();
    if (document.hidden) return;
    if (document.documentElement) obs.observe(document.documentElement,
      { childList: true, subtree: true, attributeFilter: ['class', 'id', 'data-player'] });
    check();
  }
  const dispose = () => { life.abort(); suspend(); };
  const off = Z.stale(dispose);
  const stop = () => { dispose(); off(); };
  document.addEventListener('visibilitychange', resume, { signal: life.signal });
  resume();
})();
