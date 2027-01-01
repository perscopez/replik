'use strict';
/* The stand-in pages. {{A}}…{{D}} become the four origins. want: line = German line over the video · offer = panel/meter, no line · quiet = nothing of Replik anywhere */
const film = (o = 'A', q = '') => `{{${o}}}/media/film.mp4${q}`;
const track = (file, lang = 'de', label = 'Deutsch') => `<track kind="subtitles" srclang="${lang}" label="${label}" src="/subs/${file}">`;
// every one is muted for the ear; data-sound tells the extension (mute-iso.js) that this one counts as a film with sound
const video = ({ src = film(), tracks = '', attrs = 'autoplay', cls = '', sound = true } = {}) => `<video class="${cls}" src="${src}" muted ${sound ? 'data-sound ' : ''}playsinline preload="auto" ${attrs}>${tracks}</video>`;
const bar = (cls = 'controls') => `<div class="${cls}" data-bar><button type="button" data-play>▶</button><span class="seek"></span><button type="button" data-full>⛶</button></div>`;
const player = (v = video({ tracks: track('de.vtt') }), o = {}) => `<div class="${o.cls || 'player'}" data-still>${v}${o.bar === undefined ? bar() : o.bar}</div>`;
const framed = url => `<div class="frame" data-still><iframe data-down src="${url}" allow="autoplay; fullscreen" allowfullscreen></iframe></div>`;

const DE_TITLE = 'Der lange Weg nach Hause', EN_TITLE = 'The long way back';
const page = (c, o = {}) => ({ lang: 'de', title: `${DE_TITLE} – Beispielkino`, h1: DE_TITLE, ...o, body: c });
const english = { lang: 'en', title: `${EN_TITLE} – Sample Films`, h1: EN_TITLE };
const inner = { lang: '', title: 'Player', h1: '', bare: true };

const PAGES = {
  'track-de': page(player(), { want: 'line' }),
  'track-en': page(player(video({ tracks: track('en.vtt', 'en', 'English') })), { want: 'line', translated: true }),
  'track-none': page(player(video()), { want: 'offer' }),
  'no-german': page(player(video()), { ...english, want: 'quiet' }),
  'english-subs': page(player(video({ tracks: track('en.vtt', 'en', 'English') })), { ...english, want: 'line', translated: true }),
  'english-page-german-subs': page(player(), { ...english, want: 'line' }),
  'blob': page(player(video({ attrs: 'autoplay data-blob="/subs/de.vtt"' })), { want: 'line' }),
  'fetch-vtt': page(player(video({ attrs: 'autoplay data-own="/subs/de.vtt"' })), { want: 'line' }),
  'fetch-srt': page(player(video({ attrs: 'autoplay data-own="/subs/deutsch.srt"' })), { want: 'line' }),
  'fetch-1252': page(player(video({ attrs: 'autoplay data-own="/subs/alt.srt?lang=de"' })), { want: 'line', says: 'öffnen|schön|warm' }),
  'fetch-cdn': page(player(video({ attrs: 'autoplay data-own="{{D}}/subs/de.vtt"' })), { want: 'line' }),
  'storyboard': page(player(video({ attrs: 'autoplay data-own="/subs/vtt_93412.vtt /subs/thumbnails.vtt"' })), { want: 'offer' }),
  'storyboard-track': page(player(video({ tracks: '<track kind="metadata" src="/subs/thumbnails.vtt">' + track('vtt_93412.vtt') + track('de.vtt') })), { want: 'line' }),
  'label-de-is-en': page(player(video({ tracks: track('en.vtt') })), { want: 'offer' }),
  'label-en-is-de': page(player(video({ tracks: track('de.vtt', 'en', 'English') })), { want: 'line', native: true }),
  'frame-english': page(framed('{{B}}/p/inner-none'), { ...english, want: 'quiet' }),
  'frame1': page(framed('{{B}}/p/inner'), { want: 'line' }),
  'frame2': page(framed('{{B}}/p/mid2'), { want: 'line' }),
  'frame3': page(framed('{{B}}/p/mid3'), { want: 'line' }),
  'frame-bare': page(framed('{{B}}/p/inner-fetch'), { want: 'line' }),
  'inner': page(player(), { ...inner }),
  'inner-none': page(player(video()), { ...inner }),
  'inner-fetch': page(player(video({ attrs: 'autoplay data-own="/subs/de.vtt"' })), { ...inner }),
  'mid2': page(framed('{{C}}/p/inner'), { ...inner }),
  'mid3': page(framed('{{C}}/p/mid3b'), { ...inner }),
  'mid3b': page(framed('{{D}}/p/inner'), { ...inner }),
  'swap-el': page(player(), { want: 'line', act: 'swapEl', after: 'de2' }),
  'next-episode': page(player(), { want: 'line', act: 'swapSrc', after: 'de2' }),
  'ad-first': page(player(video({ src: '{{A}}/media/trailer.mp4', cls: 'main' })), { act: 'film', want: 'line' }),
  'bar-tall': page(player(undefined, { bar: bar('x-ui-bottom tall') }), { want: 'line' }),
  'bar-thin': page(player(undefined, { bar: bar('vp-controls thin') }), { want: 'line' }),
  'bar-known': page(`<div class="video-js vjs-user-active" data-still>${video({ tracks: track('de.vtt') })}${bar('vjs-control-bar')}</div>`, { want: 'line' }),
  'bar-buttons': page(player(undefined, { bar: '<div class="k9"><div class="seekline" data-bar><input type="range" aria-label="seek"></div><div class="k9b" data-bar><button type="button" data-play>▶</button><button type="button" data-full>⛶</button></div></div>' }), { want: 'line' }),
  'bar-vidarium': page(`<div class="vid-shell" data-still><div class="vid-wrap">${video({ tracks: track('de.vtt') })}</div><div class="vid-ui"><div class="vid-grad"><div class="vid-line" data-bar><div class="vid-fill"></div></div><div class="vid-row" data-bar><span data-play style="pointer-events:auto">2:33 / 2:23:17</span><span class="vid-mark">Vidarium</span><div class="vid-pip"><svg viewBox="0 0 24 24" width="22" height="22"><rect x="2" y="4" width="20" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="12" y="12" width="8" height="6" fill="currentColor"/></svg></div></div></div></div></div>`, { want: 'line' }),
  'bar-crowded': page(`<div class="vid-shell" data-still><div class="vid-hidden-menu" style="display:none">${'<button type="button">item</button>'.repeat(10)}</div><div class="vid-big-drawer" style="position:absolute;inset:0;overflow:hidden;opacity:0;pointer-events:none">${'<div><span><span>x</span></span></div>'.repeat(250)}</div><div class="vid-wrap">${video({ tracks: track('de.vtt') })}</div><div class="vid-ui"><div class="vid-grad"><div class="vid-line" data-bar><div class="vid-fill"></div></div><div class="vid-row" data-bar><span data-play style="pointer-events:auto">20:44 / 2:23:17</span><span class="vid-mark">Vidarium</span><div class="vid-pip"><svg viewBox="0 0 24 24" width="22" height="22"><rect x="2" y="4" width="20" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="12" y="12" width="8" height="6" fill="currentColor"/></svg></div></div></div></div></div>`, { want: 'line' }),
  'bar-portal': page(`<div class="portal-player" data-still>${video({ tracks: track('de.vtt') })}</div><div class="portal-bar"><div class="vid-line" data-bar><div class="vid-fill"></div></div><div class="vid-row" data-bar><span data-play style="pointer-events:auto">20:44 / 2:23:17</span><span class="vid-mark">Vidarium</span><div class="vid-pip"><svg viewBox="0 0 24 24" width="22" height="22"><rect x="2" y="4" width="20" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="12" y="12" width="8" height="6" fill="currentColor"/></svg></div></div></div>`, { want: 'line' }),
  'fullscreen': page(player(), { want: 'line', full: true }),
  'rebuild': page(`<div id="app">${player()}</div>`, { want: 'line', act: 'rebuild' }),
  'two-side': page(`<div class="cols">${player(video({ tracks: track('de.vtt'), attrs: '' }))}<aside class="side">${video({ src: film('A', '?side'), sound: false })}</aside></div>`, { want: 'line', press: true }),
  'two-equal': page(`<div class="pair">${player(video({ attrs: '' }))}${player(video({ src: film('A', '?b'), tracks: track('de.vtt'), attrs: '' }))}</div>`, { want: 'line', press: 1 }),
  'csp': page(player(), { want: 'line', csp: true }),
  'phone': page(player(), { want: 'line', size: '390x844' }),
  'phone-frame': page(framed('{{B}}/p/inner'), { want: 'line', size: '390x844' }),
  'gone': page(player(), { want: 'line', act: 'remove', left: true }),
  'gone-frame': page(framed('{{B}}/p/inner'), { want: 'line', act: 'rmframe', left: true })
};

const html = c => `<!doctype html><html${c.lang ? ` lang="${c.lang}"` : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${c.title}</title><link rel="stylesheet" href="/assets/common.css"></head>
<body class="${c.bare ? 'bare' : ''}">${c.h1 ? `<header data-still><h1>${c.h1}</h1></header>` : ''}<main>${c.body}${c.bare ? '' : '<section class="rest"><button type="button" id="more">Mehr</button><p>Ein Beispiel für eine Seite mit einem Video.</p></section>'}</main>
<script src="/assets/agent.js"></script><script src="/assets/player.js"></script></body></html>`;

module.exports = PAGES;
Object.defineProperty(module.exports, 'html', { value: html });
