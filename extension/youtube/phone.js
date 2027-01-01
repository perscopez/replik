/* Replik on m.youtube.com, plus shared site detection & page theme helper.
   Held upright, the line stands in a block right under the picture, large and clear of player buttons.
   Held sideways it lies over the picture, which fills the window (see page.css). */
(function (Z) {
  'use strict';
  const h = Z.h, doc = document;
  Z.yt = /(^|\.)youtube\.com$/i.test(location.hostname);
  Z.web = !Z.yt;
  /** Parses rgb/rgba, lab/lch, oklab/oklch and color(srgb ...) computed backgrounds into 'dark' | 'light' | ''. */
  function colorTone(bg) {
    const s = String(bg || '').trim().toLowerCase();
    if (!s || s === 'transparent') return '';
    const slash = s.split('/');
    if (slash.length > 1) {
      const a = parseFloat(slash[1]);
      if (Number.isFinite(a) && a <= 0.05) return '';
    }
    let m;
    if ((m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?/.exec(s))) {
      const a = m[4] != null ? parseFloat(m[4]) / (m[4].endsWith('%') ? 100 : 1) : 1;
      if (a <= 0.05) return '';
      return (+m[1] + +m[2] + +m[3]) < 384 ? 'dark' : 'light';
    }
    if ((m = /^ok(?:lab|lch)\(\s*([\d.]+)(%?)/.exec(s))) {
      const l = +m[1] / (m[2] ? 100 : 1);
      return l < 0.5 ? 'dark' : 'light';
    }
    if ((m = /^(?:lab|lch)\(\s*([\d.]+)(%?)/.exec(s))) {
      return +m[1] < 50 ? 'dark' : 'light';
    }
    if ((m = /^color\(\s*(?:srgb|display-p3)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(s))) {
      return (+m[1] + +m[2] + +m[3]) < 1.5 ? 'dark' : 'light';
    }
    return '';
  }

  Z.pageTheme = function () {
    if (Z.yt && location.hostname !== 'm.youtube.com') return doc.documentElement.hasAttribute('dark') ? 'dark' : 'light';
    for (const el of [doc.body, doc.documentElement]) {
      if (!el) continue;
      const t = colorTone(getComputedStyle(el).backgroundColor);
      if (t) return t;
    }
    const html = doc.documentElement;
    if (html && (html.classList.contains('dark') || html.dataset.theme === 'dark')) return 'dark';
    return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  };
  Z.phone = null;
  if (location.hostname !== 'm.youtube.com') return;

  const block = h('div', { id: 'zeile-phone' }), layer = h('div', { id: 'zeile-sheet' }), closed = [], SHEET = ':host { all: initial; position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; }';
  const overlay = () => doc.getElementById('player-control-overlay');
  let card = null, theme = 'dark', want = false;

  Z.phone = {
    upright: () => innerHeight > innerWidth,
    /** the picture together with the player's own controls */
    player: () => doc.getElementById('player-container-id'),
    /** the part of the controls whose class says whether they show */
    controls: () => doc.getElementById('player-control-container'),
    /** height of the visible controls at the lower edge, 0 without any */
    foot() {
      const o = overlay(); if (!o || !o.classList.contains('fadein')) return 0;
      const end = o.getBoundingClientRect().bottom, tops = ['.player-controls-bottom', '.ytPlayerProgressBarHost'].map(s => o.querySelector(s)).filter(e => e && e.offsetHeight).map(e => end - e.getBoundingClientRect().top);
      return tops.length ? Math.max(...tops) : 0;
    },
    /** place under the picture for the line and the list; null while the page is still building */
    block() {
      want = true;
      const to = doc.querySelector('ytm-watch .watch-below-the-player'); if (!to) return null;
      if (block.parentNode !== to) to.prepend(block);
      block.style.setProperty('--replik-top', Math.round(block.getBoundingClientRect().top + scrollY) + 'px');
      return block;
    },
    lost: () => want && !block.isConnected,
    /** detects dark/light from the rendered background */
    look() {
      theme = Z.pageTheme();
      layer.style.colorScheme = theme;
      return theme;
    },
    /** one card for the line and the list: a sheet at the lower edge of the screen */
    card({ settings, onClose }) {
      closed.push(onClose);
      if (!card) {
        const root = layer.attachShadow({ mode: 'open' });
        Z.useStyle(root, SHEET, 'card', 'sheet');
        card = Z.makeCard({ root, settings, sheet: () => true, onClose: () => { for (const f of closed) f(); } });
      }
      doc.body.append(layer);
      return card;
    },
    off() { want = false; block.remove(); layer.remove(); }
  };
})(globalThis.Zeile ||= {});
