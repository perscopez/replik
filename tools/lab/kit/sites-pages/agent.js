'use strict';
/* In every stand-in frame: reports what Replik shows there (its shadow roots are open) and does the page's own tricks. The top page asks down through the frames. */
(() => {
  window.__keys = []; window.__clicks = { more: 0, play: 0, full: 0, video: 0 }; window.__errs = [];
  addEventListener('error', e => window.__errs.push(String(e.message || e.type)));
  const styles = new WeakMap(), born = [...document.querySelectorAll('*')];
  for (const el of born) styles.set(el, el.getAttribute('style') || '');
  const R = el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
  const seen = el => !!el && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().width > 0;
  const shownHost = id => { const h = document.getElementById(id); if (!h) return null; const kid = h.shadowRoot && [...h.shadowRoot.children].find(c => c.tagName !== 'STYLE' && c.tagName !== 'LINK' && seen(c)); return seen(h) ? R(h) : kid ? R(kid) : null; };

  function own() {
    const host = document.getElementById('zeile-stage'), root = host && host.shadowRoot, q = s => root && root.querySelector(s);
    let stage = null;
    if (host && seen(host)) {
      const de = q('.de'), box = q('.box'), pill = q('.pill'), card = root.querySelector('.card');
      stage = {
        host: R(host), text: seen(de) ? de.textContent.trim() : '', box: seen(box) && box.textContent.trim() ? R(box) : null,
        words: [...root.querySelectorAll('.de .w')].filter(seen).map(w => ({ t: w.textContent, r: R(w) })),
        ask: seen(pill) ? pill.textContent : '',
        card: seen(card) ? { r: R(card), text: card.textContent.slice(0, 80), more: card.scrollHeight - card.clientHeight } : null
      };
    }
    return {
      url: location.pathname, inner: { w: innerWidth, h: innerHeight },
      videos: [...document.querySelectorAll('video')].map(v => ({ r: R(v), t: v.currentTime, paused: v.paused, src: v.currentSrc.split('/').pop(), modes: [...v.textTracks].map(t => t.kind[0] + ':' + t.mode) })),
      bars: [...document.querySelectorAll('[data-bar]')].filter(seen).map(R),
      still: [...document.querySelectorAll('[data-still]')].map(R),
      stage, stages: document.querySelectorAll('#zeile-stage').length, meter: shownHost('zeile-meter'), panel: shownHost('zeile-panel'),
      data: document.documentElement.hasAttribute('data-zeile'), overflow: document.documentElement.scrollWidth - innerWidth,
      styled: born.filter(el => el.isConnected && (el.getAttribute('style') || '') !== styles.get(el)).map(el => el.tagName.toLowerCase() + '.' + el.className + ' {' + el.getAttribute('style') + '}'),
      keys: window.__keys.slice(), clicks: { ...window.__clicks }, errors: window.__errs.slice()
    };
  }

  const retrack = (v, file) => {
    v.querySelectorAll('track').forEach(t => t.remove());
    const t = document.createElement('track');
    t.kind = 'subtitles'; t.srclang = 'de'; t.label = 'Deutsch'; t.src = '/subs/' + file;
    v.append(t);
  };
  const title = text => { const h = document.querySelector('h1'); if (h) h.textContent = text; document.title = text + ' – Beispielkino'; };
  const ACTS = {
    remove: () => document.querySelector('.player, .video-js')?.remove(),
    rmframe: () => document.querySelector('.frame')?.remove(),
    swapEl: () => {
      const old = document.querySelector('video'), v = old.cloneNode(false);
      v.src = old.currentSrc.split('?')[0] + '?ep=2'; delete v.dataset.done; retrack(v, 'de2.vtt');
      old.replaceWith(v); title('Der lange Weg nach Hause, Folge 2'); window.__own(); v.play().catch(() => {});
    },
    swapSrc: () => {
      const v = document.querySelector('video');
      retrack(v, 'de2.vtt'); v.src = v.currentSrc.split('?')[0] + '?ep=2'; delete v.dataset.done; title('Der lange Weg nach Hause, Folge 2'); window.__own(); v.play().catch(() => {});
    },
    film: () => {
      const v = document.querySelector('video');
      v.src = v.currentSrc.replace('trailer.mp4', 'film.mp4'); retrack(v, 'de.vtt'); delete v.dataset.done; window.__own(); v.play().catch(() => {});
    },
    rebuild: () => {
      const app = document.getElementById('app'), t = app.querySelector('video').currentTime, fresh = [...app.children].map(c => {
        const copy = c.cloneNode(true);
        copy.querySelectorAll('[id^="zeile-"]').forEach(n => n.remove());
        return copy;
      });
      app.replaceChildren(...fresh);
      const v = app.querySelector('video'); delete v.dataset.done; window.__own(); v.currentTime = t; v.play().catch(() => {});
    }
  };

  let seq = 0;
  const waiting = new Map();
  const below = (win, cmd, name) => new Promise(done => {
    const id = location.port + ':' + ++seq;
    const end = setTimeout(() => { waiting.delete(id); done([]); }, 1500);
    waiting.set(id, v => { clearTimeout(end); done(v); });
    win.postMessage({ zq: cmd, name, id }, '*');
  });
  async function ask(cmd, name) {
    if (cmd === 'act') ACTS[name]?.();
    const all = [{ ...own(), at: { x: 0, y: 0 } }];
    for (const f of document.querySelectorAll('iframe[data-down]')) {
      const r = f.getBoundingClientRect(), x = r.x + f.clientLeft, y = r.y + f.clientTop;
      for (const s of await below(f.contentWindow, cmd, name)) all.push({ ...s, at: { x: Math.round(s.at.x + x), y: Math.round(s.at.y + y) } });
    }
    return all;
  }
  addEventListener('message', async e => {
    const m = e.data;
    if (m?.za && waiting.has(m.za)) { waiting.get(m.za)(m.value); waiting.delete(m.za); }
    else if (m?.zq && e.source === parent) parent.postMessage({ za: m.id, value: await ask(m.zq, m.name) }, '*');
  });
  window.sites = ask;
})();
