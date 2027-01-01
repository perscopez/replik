'use strict';
/* The stand-in's own player: play/seek by buttons, keys and clicks; fetches subtitles itself or hands the video a blob track, as real players do. */
(() => {
  const toggle = v => { if (v.paused) v.play().catch(() => {}); else v.pause(); };
  const wrap = el => el.closest('.player, .video-js, .vid-shell, .portal-player') || document;
  // Never the real fullscreen: it would take over the screen of whoever runs this. The test copy of Replik reads data-lab-fs instead.
  function full(p) {
    const on = !p.hasAttribute('data-lab-fs');
    p.toggleAttribute('data-lab-fs', on); p.classList.toggle('fs', on);
    document.dispatchEvent(new Event('fullscreenchange', { bubbles: true }));
  }
  function own(v) {
    if (v.dataset.done) return;
    v.dataset.done = '1';
    for (const url of (v.dataset.own || '').split(' ').filter(Boolean)) fetch(url).then(r => r.arrayBuffer()).catch(() => window.__errs.push('own fetch ' + url));
    if (v.dataset.blob) fetch(v.dataset.blob).then(r => r.blob()).then(b => {
      const url = URL.createObjectURL(b), t = document.createElement('track');
      t.kind = 'subtitles'; t.srclang = 'de'; t.label = 'Deutsch'; t.src = url;
      t.addEventListener('load', () => URL.revokeObjectURL(url));
      v.append(t); t.track.mode = 'showing';
    });
    const start = () => { if (v.currentTime < 1) v.currentTime = 5; };
    if (v.readyState) start(); else v.addEventListener('loadedmetadata', start, { once: true });
  }
  window.__own = () => document.querySelectorAll('video').forEach(own);
  window.__own();
  document.addEventListener('click', e => {
    const t = e.target;
    if (t.id === 'more') window.__clicks.more++;
    else if (t.closest('[data-play]')) { window.__clicks.play++; toggle(wrap(t).querySelector('video')); }
    else if (t.closest('[data-full]')) { window.__clicks.full++; full(wrap(t)); }
    else if (t.tagName === 'VIDEO') { window.__clicks.video++; toggle(t); }
  });
  document.addEventListener('keydown', e => {
    window.__keys.push(e.key);
    const v = document.querySelector('video');
    if (!v) return;
    if (e.key === 'k') toggle(v);
    if (e.key === 'ArrowRight') v.currentTime += 5;
    if (e.key === 'ArrowLeft') v.currentTime -= 5;
  });
})();
