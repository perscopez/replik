/* Replik: shared design tokens and shadow-DOM stylesheets.
   Semantic highlights: yellow = spoken cue / saved word · blue/red/green underline = der/die/das · dots = unseen word. */
(function (Z) {
  'use strict';

  const PALETTE = [
    ['bg', '#f6f7f9', '#111214'],
    ['paper', '#ffffff', '#181a1d'],
    ['back', '#f0f2f5', '#141619'],
    ['sunk', '#e6e9ee', '#22252a'],
    ['elev', '#dce0e7', '#2c3037'],
    ['rule', 'rgb(15 23 42 / .09)', 'rgb(255 255 255 / .10)'],
    ['rule-strong', 'rgb(15 23 42 / .18)', 'rgb(255 255 255 / .18)'],
    ['line', 'rgb(15 23 42 / .10)', 'rgb(255 255 255 / .10)'],
    ['ink', '#14161a', '#f1f3f5'],
    ['dim', '#525866', '#9ca3af'],
    ['soft', '#5f6675', '#8d95a3'],
    ['mark', '#181a1f', '#eef0f4'],
    ['mark-hi', '#2d313b', '#ffffff'],
    ['mark-ink', '#181a1f', '#eef0f4'],
    ['onmark', '#ffffff', '#111317'],
    ['hl', '#d99b00', '#f5c542'],
    ['hl-ink', '#7a5200', '#f5c542'],
    ['onhl', '#14161a', '#14161a'],
    ['marker', 'rgb(234 179 8 / .26)', 'rgb(245 197 66 / .22)'],
    ['cue', '#c92a2a', '#f87171'],
    ['m', '#1d5bbf', '#74a9ff'],
    ['f', '#c4283b', '#f47b89'],
    ['n', '#157347', '#5fd09d'],
    ['link', '#1d5bbf', '#74a9ff'],
    ['sw-off', '#9aa2b1', '#4b5260'],
    ['shadow-card', '0 18px 48px rgb(15 23 42 / .14), 0 4px 14px rgb(15 23 42 / .06)', '0 24px 60px rgb(0 0 0 / .62), 0 4px 16px rgb(0 0 0 / .32)'],
    ['shadow-soft', '0 6px 20px rgb(15 23 42 / .07), 0 1px 4px rgb(15 23 42 / .04)', '0 8px 26px rgb(0 0 0 / .36), 0 1px 4px rgb(0 0 0 / .24)']
  ];
  const vars = pick => PALETTE.map(([k, l, d]) => `  --${k}: ${pick(l, d)};`).join('\n');

  const TOKENS = `
:host, :root {
${vars((l, d) => `light-dark(${l}, ${d})`)}
  --head: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", system-ui, "Helvetica Neue", sans-serif;
  --body: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, "Helvetica Neue", sans-serif;
  --mono: ui-monospace, "SF Mono", Menlo, monospace;
}
:host([data-theme="light"]), :root[data-theme="light"] {
  color-scheme: light;
${vars(l => l)}
}
:host([data-theme="dark"]), :root[data-theme="dark"] {
  color-scheme: dark;
${vars((_, d) => d)}
}
@media (prefers-contrast: more) {
  :host, :root, :host([data-theme]), :root[data-theme] { --rule: light-dark(rgb(15 23 42 / .48), rgb(255 255 255 / .40)); --line: var(--rule); --rule-strong: light-dark(rgb(15 23 42 / .66), rgb(255 255 255 / .58)); --dim: light-dark(#373c47, #cbd1db); --soft: var(--dim); --hl-ink: light-dark(#5c3d00, #ffd466); }
}
*, *::before, *::after { box-sizing: border-box; }
button, input, select { font: inherit; color: inherit; }
button { background: none; border: 0; padding: 0; cursor: pointer; }
:focus-visible { outline: 2px solid var(--mark); outline-offset: 2px; }
[hidden] { display: none !important; }
.g-m { color: var(--m); } .g-f { color: var(--f); } .g-n { color: var(--n); }
.rmark { display: block; flex: none; }
button.act:active:not(:disabled), a.act:active { transform: scale(.98); }
@media (prefers-reduced-motion: reduce) { button.act:active:not(:disabled), a.act:active { transform: none; } }
`;

  const CARD = `
.card { position: absolute; width: 358px; max-width: calc(100vw - 16px); display: flex; flex-direction: column; overflow: hidden; pointer-events: auto; z-index: 5; background: var(--paper); color: var(--ink); border: 1px solid var(--rule-strong); border-radius: 14px; box-shadow: var(--shadow-card); font: 400 14px/1.48 var(--body); text-align: start; letter-spacing: normal; cursor: auto; user-select: text; -webkit-user-select: text; overflow-wrap: anywhere; }
.card:not(.inline-card, .box) { height: 380px; }
.card:focus-visible { outline-offset: -3px; }
.card .grow { flex: 1; min-width: 0; }
.card .top { flex: none; padding: 14px 12px 12px 18px; display: flex; flex-direction: column; gap: 4px; }
.card.box .top { flex-direction: row; }
.card .top-head { display: flex; align-items: flex-start; gap: 2px; }
.card .crumb { align-self: flex-start; max-width: 100%; }
.card .crumb > span { overflow: hidden; text-overflow: ellipsis; }
.card h2 { margin: 0; padding-top: 2px; font: 700 24px/1.16 var(--head); letter-spacing: -.02em; word-break: normal; hyphens: auto; }
.card h2 small { font: 500 13px/1 var(--body); color: var(--dim); }
.card p { margin: 0; }
.card .head-forms { margin-top: 3px; color: var(--dim); font-size: 14px; }
.card .caption, .card .src { font-size: 12.5px; color: var(--dim); }
.card .src { margin-top: 12px; }
.card a { color: var(--link); text-underline-offset: 2px; }
.card .ib { flex: none; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 9px; color: var(--dim); }
.card .ib:hover, .card .speaking { color: var(--ink); background: var(--sunk); }
.card .scroll { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 0 18px 8px; scrollbar-width: thin; scrollbar-color: var(--rule-strong) transparent; scroll-padding-bottom: 8px; }
.card .scroll.can-up { box-shadow: inset 0 1px var(--rule); }
.card .scroll.can-dn { border-bottom: 2px solid var(--rule-strong); }
.card .senses { padding-top: 10px; border-top: 1px solid var(--rule); }
.card .tr { font: 600 19px/1.28 var(--body); color: var(--ink); }
.card .senses .caption { margin-top: 4px; }
.card .more, .card .met { font-size: 14px; color: var(--dim); }
.card .more { margin-top: 5px; }
.card .met { margin-top: 10px; }
.card .met b { color: var(--ink); font-weight: 600; }
.card h3 { margin: 12px 0 4px; color: var(--dim); font: 600 13px/1.3 var(--body); }
.card ul { margin: 0; padding: 0; list-style: none; }
.card li { margin-bottom: 6px; }
.card .wholes li { margin: 0; color: var(--dim); }
.card .whole { width: 100%; padding: 3px 6px; margin-inline-start: -6px; display: block; min-height: 28px; text-align: start; white-space: normal; font-weight: 400; line-height: 1.48; }
.card .whole > svg { vertical-align: middle; margin-inline-start: 3px; }
.card .wh-de { color: var(--ink); font-weight: 600; }
.card .ex { margin: 12px 0 0; padding: 6px 10px; border-inline-start: 2px solid var(--rule-strong); }
.card .ex p[lang=de] { font: 500 15.5px/1.45 var(--body); }
.card .ex p[lang=tr] { color: var(--dim); margin-top: 3px; }
.card mark { background: var(--marker); color: inherit; border-radius: 2px; }
.card .foot { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-height: 52px; padding-block: 7px; border-bottom: 1px solid var(--rule); }
.card .foot-space { margin-top: 8px; }
.card .foot .main { flex: 1; }
.card .say { flex: 1; min-width: 0; font-size: 13.5px; }
.card .say.all { flex-basis: 100%; }
.card .say svg { vertical-align: -3px; margin-right: 5px; color: var(--n); }
.card .say small { display: block; font-size: 12.5px; color: var(--dim); }
.card .fill { flex-basis: 100%; display: grid; gap: 7px; color: var(--dim); }
.card .fill > div, .card .ex-row { display: flex; align-items: flex-start; gap: 8px; }
.card .fill .in1, .card .ex-row > div { flex: 1; min-width: 0; }
.card .card-tools, .card .chips { display: flex; flex-wrap: wrap; gap: 6px; }
.card .chip { min-height: 32px; max-width: 100%; background: var(--back); border-color: var(--rule); text-align: start; white-space: normal; flex-wrap: wrap; }
.card .chip em, .card li i { font-style: normal; color: var(--dim); }
.card li i { display: block; font-size: 13.5px; }
.card li.on { border-inline-start: 2px solid var(--mark); padding-inline-start: 8px; }
.card .explain-wrap { margin-top: 8px; }
.card .explain-box { margin-top: 8px; padding: 9px 12px; background: var(--back); border-inline-start: 2px solid var(--rule-strong); border-radius: 4px; }
.card .explain-hd { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; color: var(--dim); font-weight: 600; }
.card .shot { flex: none; width: 48px; height: 27px; border-radius: 4px; object-fit: cover; }
.card .scene { margin-top: 10px; padding: 8px 10px; border-radius: 8px; background: var(--back); }
.card .scene img { width: 100%; max-height: 160px; object-fit: cover; border-radius: 4px; }
.card .scene .from { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 13px; }
.card .cap { display: block; font: 500 15.5px/1.42 var(--body); }
.card .again { margin-top: 10px; color: var(--dim); }
.card .loading-lines { display: grid; gap: 7px; margin-top: 11px; border-top: 1px solid var(--rule); padding-top: 12px; }
.card .loading-lines i { display: block; width: 72%; height: 13px; border-radius: 4px; background: var(--sunk); }
.card .loading-lines i:first-child { width: 55%; height: 22px; }
.card .loading-lines i:last-child { width: 38%; }
.card .err, .card .unknown-tools:not(:empty) { padding-block: 10px; }
.card .err p { margin-bottom: 8px; }
.card .grab { display: none; }
.card.sheet { position: fixed; inset: auto 0 0; width: auto; max-width: none; height: 390px; height: min(390px, 72dvh, var(--replik-free, 72dvh)); max-height: 72dvh; border-width: 1px 0 0; border-radius: 14px 14px 0 0; padding-bottom: env(safe-area-inset-bottom); }
.card.sheet .grab { flex: none; height: 14px; display: grid; place-items: center; touch-action: none; }
.card.sheet .grab::before { content: ""; width: 34px; height: 4px; border-radius: 4px; background: var(--rule-strong); }
.card.sheet .top { padding-top: 3px; }
@media (max-width: 600px) {
  .card .act { min-height: 44px; }
  .card .act.icon { width: 44px; }
  .card .foot .main { flex: 1 1 170px; }
}
`;

  /* A word on the picture and in the transcript. Its line (--u) and its tint (--t) are painted, never spaced: whatever a word is or becomes, no letter moves.
     A bond ("steht … auf") is one colour in both parts, as high as the letters. */
  const WORD = `
.w, .num { border-radius: .16em; background-image: linear-gradient(var(--u, transparent), var(--u, transparent)), linear-gradient(var(--t, transparent), var(--t, transparent)); background-repeat: no-repeat; background-position: 0 100%, 0 60%; background-size: 100% .07em, 100% 1.14em; }
.w { cursor: pointer; }
.w.m { --u: color-mix(in srgb, var(--m) 90%, transparent); } .w.f { --u: color-mix(in srgb, var(--f) 90%, transparent); } .w.n { --u: color-mix(in srgb, var(--n) 90%, transparent); }
.w.new:not(.m, .f, .n) { --u: color-mix(in srgb, currentColor 55%, transparent); }
.w.new { background-image: radial-gradient(circle, var(--u) 38%, transparent 52%), linear-gradient(var(--t, transparent), var(--t, transparent)); background-repeat: repeat-x, no-repeat; background-size: .24em .1em, 100% 1.14em; }
.w.saved { --t: color-mix(in srgb, var(--hl) 22%, transparent); }
.w:hover { --t: color-mix(in srgb, currentColor 13%, transparent); }
.w.saved:hover { --t: color-mix(in srgb, var(--hl) 34%, transparent); }
.w.open { --t: color-mix(in srgb, var(--hl) 36%, transparent); }
.w.at { --t: var(--hl); color: var(--onhl); }
.w.twin, :is(.de, .l):has(.twin) .w.open { --t: color-mix(in srgb, var(--hl) 28%, transparent); --u: var(--hl); background-image: linear-gradient(var(--u), var(--u)), linear-gradient(var(--t), var(--t)); background-repeat: no-repeat; background-size: 100% .09em, 100% 1.14em; }
:is(.de, .l):has(.twin) .w:hover { --t: color-mix(in srgb, var(--hl) 28%, transparent); --u: var(--hl); background-image: linear-gradient(var(--u), var(--u)), linear-gradient(var(--t), var(--t)); background-repeat: no-repeat; background-size: 100% .09em, 100% 1.14em; }
.x { opacity: .6; }
.w:is(.r, .e, .s)::before { font-size: .58em; font-weight: 700; vertical-align: .5em; margin-right: .14em; }
.w.r::before { content: "r"; content: "r" / ""; color: var(--m); } .w.e::before { content: "e"; content: "e" / ""; color: var(--f); } .w.s::before { content: "s"; content: "s" / ""; color: var(--n); }
`;

  const PLAYER = WORD + `
:host { all: initial; position: absolute; inset: 0; z-index: 60; pointer-events: none; container-type: size; color-scheme: dark; font-family: var(--body); --plate: rgb(14 16 20 / .95); --hair: rgb(255 255 255 / .14); --type: #f5f6f8; --quiet: rgb(241 243 245 / .80); }
:host(:is(.card-open, .more)) { z-index: 70; }
.stage { position: absolute; left: 0; right: 0; bottom: 5%; display: flex; flex-direction: column; align-items: center; transition: transform .2s cubic-bezier(.22, 1, .36, 1); padding: 0 4%; }
.stage.top { bottom: auto; top: 6%; }
:host(.ctl) .stage:not(.top) { transform: translateY(calc(-1 * var(--replik-lift, 48px))); }
/* solid plate behind captions so burned-in subtitles stay covered */
.box { pointer-events: auto; position: relative; isolation: isolate; max-width: 100%; padding: .34em .8em .42em; color: var(--type); text-align: center; font-size: max(12.5px, calc(clamp(min(20px, 4.4cqw), 2.7cqw, 40px) * var(--replik-size, 1))); line-height: 1.38; cursor: default; user-select: text; -webkit-user-select: text; }
.box::before { content: ""; position: absolute; z-index: -1; inset: 0 0 var(--replik-fold, 0px); border-radius: min(10px, .45em); background: var(--plate); }
.box.holding::before { box-shadow: inset 0 0 0 1px rgb(245 197 66 / .5); }
.box.empty { visibility: hidden; }
.de { position: relative; font-family: var(--head); font-weight: 500; text-wrap: balance; max-width: 24em; margin-inline: auto; }
.de:focus-visible { outline: 2px solid var(--hl); outline-offset: .16em; border-radius: .16em; }
/* listening first: known words melt to their line; a pause or pointer brings them back */
.de.melt { color: rgb(245 246 248 / .4); } .de.melt > span:not(.known) { color: var(--type); }
.de.melt .known, .de.melt .known::before, .de.melt.all :is(.w, .num), .de.melt.all .w::before { color: transparent; }
.de.melt .known:not(.m, .f, .n), .de.melt.all :is(.w, .num):not(.m, .f, .n) { --u: rgb(245 246 248 / .34); }
/* active spoken-word cue bar */
.bar { position: absolute; left: 0; top: -.07em; height: .08em; width: 100px; border-radius: 1px; background: var(--hl); transform-origin: 0 0; pointer-events: none; opacity: 0; will-change: transform; }
.bar.go { transition: transform .13s cubic-bezier(.25, .8, .25, 1), opacity .16s ease; }
.tr { font-size: max(12.5px, .7em); line-height: 1.36; color: var(--quiet); margin: .16em auto 0; max-width: 34em; text-wrap: balance; transition: opacity .2s; }
.tr.shut { opacity: 0; } .tr.gl { min-height: 1.36em; } .tr.gl b { font-weight: 600; color: var(--type); } .tr.gl i { font-style: normal; opacity: .5; padding: 0 .4em; }
.tr.blur { filter: blur(.34em); transition: filter .16s; }
.box:hover .tr.blur { filter: none; }
/* line actions above the caption plate */
.tools { position: absolute; left: 50%; bottom: 100%; transform: translate(-50%, -2px); display: flex; align-items: center; gap: 2px; padding: 4px; border-radius: 10px; background: var(--plate); opacity: 0; transition: opacity .16s ease, transform .16s cubic-bezier(.22, 1, .36, 1); font: 500 14px/1 var(--body); color: var(--type); pointer-events: none; white-space: nowrap; }
.stage.top .tools { bottom: auto; top: 100%; transform: translate(-50%, 2px); }
.box:hover .tools { opacity: 1; pointer-events: auto; transform: translate(-50%, -8px); }
.tools:focus-within, .box.more .tools { opacity: 1; pointer-events: auto; transform: translate(-50%, -8px); }
.stage.top .box:hover .tools { transform: translate(-50%, 8px); }
.stage.top .tools:focus-within, .stage.top .box.more .tools { transform: translate(-50%, 8px); }
:host(.card-open) .tools { opacity: 0 !important; pointer-events: none !important; }
.tools::after { content: ""; position: absolute; inset: -12px -28px; z-index: -1; }
.tools .sep { width: 1px; height: 18px; background: var(--hair); margin: 0 4px; flex: none; }
.tools button { width: 38px; height: 36px; border-radius: 8px; display: grid; place-items: center; color: var(--quiet); transition: background-color .16s ease, color .16s ease; }
.tools button:hover { background: rgb(255 255 255 / .12); color: #fff; }
.tools button:active { background: rgb(255 255 255 / .2); }
.tools button:focus-visible, .opts button:focus-visible, .pill button:focus-visible { outline: 2px solid var(--hl); outline-offset: -2px; }
.tools button.on { color: var(--hl); background: rgb(245 197 66 / .16); }
.opts { position: absolute; left: 50%; bottom: calc(100% + 58px); transform: translateX(-50%); z-index: 3; box-sizing: border-box; width: min(330px, 92cqw); max-height: var(--replik-room, 360px); overflow-y: auto; overscroll-behavior: contain; padding: 6px; border-radius: 10px; background: rgb(14 16 20 / .96); color: var(--type); font: 400 14px/1.3 var(--body); text-align: left; scrollbar-width: thin; scrollbar-color: var(--hair) transparent; }
.opts[hidden] { display: none; }
.opts::after { content: ""; position: absolute; inset: 100% 0 auto; height: 14px; }
.stage.top .opts { bottom: auto; top: calc(100% + 58px); }
.opts .o { box-sizing: border-box; display: flex; align-items: center; gap: 12px; width: 100%; min-height: 38px; padding: 4px 10px; border-radius: 8px; font: inherit; color: inherit; text-align: left; }
.opts .o > span { flex: 1; } .opts .o b { font-weight: 500; color: var(--quiet); font-variant-numeric: tabular-nums; } .opts .o.on b { color: var(--hl); }
.opts button:hover { background: rgb(255 255 255 / .1); }
.opts button:active { background: rgb(255 255 255 / .18); }
.opts .o button { width: 34px; height: 30px; border-radius: 8px; display: grid; place-items: center; background: rgb(255 255 255 / .08); }
.opts .o:has(button) { gap: 8px; padding-right: 6px; } .opts .o:has(button) b { min-width: 4.2em; text-align: center; }
.opts kbd { min-width: 1.4em; text-align: right; font: 500 12.5px/1 var(--body); color: rgb(241 243 245 / .6); }
/* hover tooltip for a word */
.tip { position: absolute; max-width: 340px; padding: 8px 14px 9px; border-radius: 10px; background: rgb(14 16 20 / .96); color: var(--type); font: 400 14px/1.4 var(--body); pointer-events: none; transform: translate(-50%, -100%); z-index: 4; text-align: center; }
.tip b { font: 600 16px/1.25 var(--head); }
.tip > span { display: block; color: var(--quiet); margin-top: 2px; }
.tip .tip-ph { margin-top: 5px; padding-top: 5px; border-top: 1px solid var(--hair); color: var(--hl); }
.tip.below { transform: translate(-50%, 0); }
.pill { pointer-events: auto; position: absolute; right: 16px; top: 16px; display: flex; gap: 8px; align-items: center; padding: 6px 6px 6px 16px; border-radius: 10px; background: var(--plate); color: var(--type); font: 400 14px/1.3 var(--body); }
.pill button { min-height: 34px; padding: 0 14px; border-radius: 8px; background: var(--type); color: #111317; font-weight: 600; } .pill button.no { background: none; color: var(--quiet); font-weight: 500; }
.flash { position: absolute; left: 50%; bottom: calc(100% + 14px); transform: translateX(-50%); padding: 8px 14px; border-radius: 8px; background: rgb(14 16 20 / .96); color: var(--type); font: 500 14px/1.2 var(--body); white-space: nowrap; pointer-events: none; }
.stage.top .flash { bottom: auto; top: calc(100% + 14px); }
/* ? shortcuts overlay */
@keyframes keysIn { from { opacity: 0; transform: translate(-50%, calc(-50% + 6px)); } to { opacity: 1; transform: translate(-50%, -50%); } }
.keys { position: absolute; left: 50%; top: 46%; transform: translate(-50%, -50%); box-sizing: border-box; width: min(600px, calc(100% - 32px)); max-height: calc(100% - 32px); overflow-y: auto; padding: 20px 24px 22px; border-radius: 14px; background: rgb(14 16 20 / .96); color: var(--type); pointer-events: auto; z-index: 6; font: 400 14px/1.4 var(--body); text-align: left; animation: keysIn .18s cubic-bezier(.22, 1, .36, 1) both; scrollbar-width: thin; scrollbar-color: var(--hair) transparent; }
.keys[hidden] { display: none; }
:host(.help) .box { opacity: .24; pointer-events: none; }
.khead { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 14px; font: 600 19px/1.2 var(--head); }
.khead button { flex: none; width: 36px; height: 36px; margin: -6px -10px -6px 0; border-radius: 8px; display: grid; place-items: center; color: var(--quiet); }
.khead button:hover { background: rgb(255 255 255 / .12); color: #fff; }
.kgrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 36px; align-items: start; }
.kpart h3 { margin: 0 0 4px; font: 600 14px/1.4 var(--body); color: var(--quiet); } .kpart + .kpart .kpart, .kside .kpart + .kpart { margin-top: 18px; }
.krow { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 32px; }
.krow > span:last-child { flex: none; display: flex; gap: 4px; }
.keys kbd { min-width: 24px; box-sizing: border-box; padding: 5px 7px; border-radius: 6px; background: rgb(255 255 255 / .11); font: 500 12.5px/1.1 var(--body); text-align: center; }
@container (max-width: 520px) { .kgrid { grid-template-columns: 1fr; gap: 18px; } .keys { padding: 16px 18px; } }
@media not all and (any-hover: hover) {
  .tools { visibility: hidden; }
  :host(.dock) .tools, :host(:is(.ctl, .paused):not(.ask)) .tools { visibility: visible; opacity: 1; pointer-events: auto; transform: translate(-50%, -8px); }
  :host(:is(.ctl, .paused):not(.ask)) .stage.top .tools { transform: translate(-50%, 8px); }
  :host(:not(.dock)) .box.empty :is(.de, .tr) { display: none; }
  .tools button { width: 46px; height: 44px; } .opts .o { min-height: 46px; } .opts .o button { width: 46px; height: 40px; } .opts kbd { display: none; }
  .opts { bottom: calc(100% + 66px); } .stage.top .opts { top: calc(100% + 66px); }
}
/* portrait phone layout: caption block sits below the video */
:host(.dock) { position: relative; inset: auto; z-index: auto; display: block; flex: none; pointer-events: auto; container-type: inline-size; }
:host(.dock) .stage { position: static; display: block; padding: 0; transform: none; transition: none; }
:host(.dock) .box { display: flex; flex-direction: column; min-height: var(--replik-keep, 0); padding: 12px 16px 4px; background: #111214; text-align: left; font-size: calc(20px * var(--replik-size, 1)); }
:host(.dock) .box::before { content: none; }
:host(.dock) .box.empty { visibility: visible; } :host(.dock) .box.empty :is(.de, .tr) { visibility: hidden; }
:host(.dock) .de { min-height: 2.76em; max-width: none; margin: 0; text-wrap: pretty; }
:host(.dock) .tr { font-size: max(15px, .72em); max-width: none; margin: .22em 0 0; text-wrap: pretty; }
:host(.dock) .tools { position: static; order: 3; margin: auto -8px 0; padding: 4px 0 0; justify-content: space-between; transform: none !important; opacity: 1; pointer-events: auto; background: none; }
:host(.dock) .tools::after, :host(.dock) .opts::after { content: none; }
:host(.dock) .tools .sep { display: none; }
:host(.dock) .tools button { flex: 1; height: 44px; }
:host(.dock) .opts { position: static; order: 4; transform: none; width: auto; max-height: none; margin: 4px -10px 8px; padding: 4px 0 0; border-radius: 0; border-top: 1px solid var(--hair); background: none; font-size: 15px; }
:host(.dock) .pill { position: static; justify-content: space-between; padding: 12px 10px 12px 16px; border-radius: 0; background: #111214; font-size: 15px; } :host(.dock) .pill:not([hidden]) { display: flex; }
:host(.dock.ask) .stage { display: none; }
:host(.dock) .pill button { min-height: 44px; }
:host(.dock) .flash { position: fixed; top: 14px; bottom: auto; z-index: 9; }
:host(.beside) .stage { right: calc(356px + env(safe-area-inset-right)); }
:host(.drawer-open) .stage { right: min(406px, 44%); }
@container (max-width: 820px) { :host(.drawer-open) .stage { right: 0; } }
@media (prefers-reduced-motion: reduce) { .stage, .bar.go, .tr, .tr.blur, .tools, .tools button { transition: none; } .keys { animation: none; } }
`;

  const SHEET = `
@media (orientation: landscape) and (max-height: 520px) {
  .card.sheet.aside { left: auto; right: 8px; bottom: 8px; width: min(340px, var(--replik-free-x)); height: min(380px, calc(100dvh - 16px)); max-height: none; border-width: 1px; border-radius: 14px; padding-bottom: 0; }
  .card.sheet.aside.left { right: auto; left: 8px; }
  .card.sheet.aside .grab { display: none; }
  .card.sheet.aside .top { padding-top: 12px; touch-action: none; }
}
`;

  const PANEL = WORD + `
:host { all: initial; display: block; position: relative; z-index: 60; margin: 0 0 16px !important; font-family: var(--body); }
:host(.web-panel) { margin-top: 8px !important; }
:host(.drawer) { position: absolute !important; top: 12px; right: 12px; bottom: 12px; left: auto; width: min(390px, calc(100% - 24px)); margin: 0 !important; z-index: 2147483020; pointer-events: auto; }
:host(.drawer) .panel { height: 100% !important; max-height: none !important; box-shadow: var(--shadow-card); }
.panel { position: relative; display: flex; flex-direction: column; height: var(--replik-tall, min(580px, 70vh)); overflow: hidden; color: var(--ink); background: var(--paper); border: 1px solid var(--rule); border-radius: 12px; font: 400 14px/1.5 var(--body); }
.panel.shut { height: auto; }
[hidden] { display: none !important; }
.bar { flex: none; display: flex; align-items: center; gap: 2px; padding: 6px 8px; } .bar .r-tabs { flex: 1; min-width: 0; }
.bar .r-tabs > button[aria-pressed=true] { background: var(--sunk); border-color: transparent; font-weight: 600; }
.panel:not(.shut) .bar { border-bottom: 1px solid var(--rule); }
.rail { display: flex; align-items: center; gap: 2px; } .rail button { display: grid; place-items: center; width: 44px; height: 40px; border-radius: 8px; } .rail button:active { background: var(--sunk); }
.stack .bar { flex-wrap: wrap; } .stack .rail { order: 1; flex: 1 0 100%; } .stack .rail button { flex: 1; }
.top { flex: none; display: flex; flex-direction: column; max-height: 72%; } .top:has(> :not([hidden])) { border-bottom: 1px solid var(--rule); }
.find { display: flex; align-items: center; gap: 4px; padding: 6px 8px; } .find .r-search { flex: 1; min-width: 0; height: 36px; border-color: transparent; border-radius: 8px; background: var(--back); }
.find .act.on { color: var(--ink); background: var(--sunk); }
.hits { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 8px 6px 16px; color: var(--dim); font-size: 13px; font-variant-numeric: tabular-nums; }
.subs { overflow-y: auto; padding: 4px 16px 16px; border-top: 1px solid var(--rule); } .subs header { display: flex; align-items: center; justify-content: space-between; min-height: 40px; margin-right: -8px; font-size: 14px; }
.opt { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; } .opt > span { flex: none; color: var(--dim); } .opt > div { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 4px; min-width: 0; }
.now { min-width: 72px; font-variant-numeric: tabular-nums; } .now:disabled { opacity: 1; color: var(--dim); }
.ask { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; } .ask .field { flex: 1; width: auto; min-width: 120px; min-height: 36px; padding-block: 6px; font-size: 14px; } .ask small { flex: 1 0 100%; color: var(--dim); font-size: 12.5px; line-height: 1.45; }
.ask.ep .field { flex: 0 1 88px; min-width: 72px; text-align: center; font-variant-numeric: tabular-nums; appearance: textfield; } .subs .note { padding: 8px 0 0; }
.upload-error { flex: 1 0 100%; font-size: 13px; color: var(--cue); }
.view { position: relative; flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--rule-strong) transparent; }
.view > .r-note { margin: 12px; } .woe { flex: none; display: grid; gap: 8px; padding: 12px; border-bottom: 1px solid var(--rule); }
.row { position: relative; display: grid; grid-template-columns: 44px minmax(0, 1fr) 32px; gap: 8px; padding: 8px 8px 9px; align-items: start; content-visibility: auto; contain-intrinsic-size: auto 60px; cursor: pointer; }
.row:hover { background: light-dark(rgb(15 23 42 / .035), rgb(255 255 255 / .035)); }
.row .t { height: 25px; padding: 0 2px; border-radius: 6px; color: var(--dim); font: 400 12.5px/25px var(--body); font-variant-numeric: tabular-nums; text-align: right; opacity: 0; } .row .t:focus-visible, .row:is(.min, .on) .t { opacity: 1; } .row:hover .t { opacity: 1; } .row .t:hover { color: var(--ink); text-decoration: underline; text-underline-offset: 3px; }
.row .l { font: 500 15.5px/1.48 var(--body); color: var(--ink); overflow-wrap: anywhere; } .row .l2 { margin-top: 2px; color: var(--dim); font-size: 13.5px; line-height: 1.45; overflow-wrap: anywhere; }
.row .qbtn { width: 32px; height: 28px; border-radius: 8px; display: grid; place-items: center; color: var(--dim); opacity: 0; } .row:hover .qbtn { opacity: 1; } .row .qbtn:is(.saved, :focus-visible), .row.on .qbtn { opacity: 1; } .row .qbtn:hover { background: var(--sunk); color: var(--ink); } .row .qbtn.saved { color: var(--hl-ink); }
.row.on { background: var(--marker); } .row.on::before { content: ""; position: absolute; inset: 0 auto 0 0; width: 3px; background: var(--hl); } .row.on .t { color: var(--ink); font-weight: 500; }
.row.on :is(.l2, .qbtn) { color: color-mix(in srgb, var(--ink) 78%, transparent); }
.row .l2.blur { filter: blur(4px); } .row:hover .l2.blur { filter: none; }
/* listening first: upcoming lines hide known words until spoken or hovered */
:where(.melt.start .row, .melt .row.on ~ .row, .melt:not(.peek) .row.on) .l { color: var(--dim); } :where(.melt.start .row, .melt .row.on ~ .row, .melt:not(.peek) .row.on) .l > :not(.known) { color: var(--ink); }
:where(.melt.start .row, .melt .row.on ~ .row, .melt:not(.peek) .row.on) .l :is(.known, .known::before), :where(.melt.all.start .row, .melt.all .row.on ~ .row, .melt.all:not(.peek) .row.on) .l :is(.w, .num) { color: transparent; }
:where(.melt.start .row, .melt .row.on ~ .row, .melt:not(.peek) .row.on) .l .known:not(.m, .f, .n), :where(.melt.all.start .row, .melt.all .row.on ~ .row, .melt.all:not(.peek) .row.on) .l :is(.w, .num):not(.m, .f, .n) { --u: color-mix(in srgb, var(--dim) 60%, transparent); }
:where(.melt.start .row, .melt .row.on ~ .row, .melt:not(.peek) .row.on) .l2 { visibility: hidden; }
.melt .row:hover .l, .melt .row:hover .l :is(.w, .num, .known) { color: var(--ink); } .melt .row:hover .l2 { visibility: visible; } .melt .row:hover .l > span:not(.m, .f, .n, .new) { --u: transparent; }
.follow { position: absolute; z-index: 3; bottom: 12px; left: 50%; transform: translateX(-50%); display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 16px 0 12px; border-radius: 99px; background: var(--ink); color: var(--paper); font: 600 13px/1 var(--body); white-space: nowrap; box-shadow: var(--shadow-soft); }
.foot { margin: 0; padding: 16px 16px 24px 60px; color: var(--dim); font-size: 12.5px; }
.sum { padding: 14px 16px 16px; border-bottom: 1px solid var(--rule); } .sum p { margin: 0; } .acts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }
h4 { margin: 0; font: 600 14px/1.4 var(--body); } h4.part { padding: 20px 16px 6px; }
.learn { padding: 14px 0 14px 16px; border-bottom: 1px solid var(--rule); } .chips { display: flex; gap: 6px; padding-right: 16px; margin-top: 8px; } .chips .act { font: 500 14px/1.2 var(--body); }
.wtools { display: flex; align-items: center; gap: 8px; padding: 8px; border-bottom: 1px solid var(--rule); } .wtools .r-search { flex: 1; min-width: 0; height: 36px; }
.note { padding: 16px; color: var(--dim); } .note p { margin: 0 0 12px; max-width: 60ch; } .note b { color: var(--ink); }
:host(.phone) { margin: 0 !important; flex: 1 1 auto; min-height: 0; }
:host(.phone) .panel { height: 100%; border-width: 0 0 1px; border-radius: 0; }
:host(.phone) .bar { padding-block: 2px; } :host(.phone) .row .l { font-size: 17px; } :host(.phone) .row .l2 { font-size: 14.5px; } :host(.phone) .find .r-search { height: 44px; }
@media (any-hover: none) { .row .qbtn { opacity: .7; } }
`;

  const LIST = `
.word { position: relative; display: flex; align-items: center; padding: 7px 8px 7px 16px; border-bottom: 1px solid var(--rule); transition: background-color .14s; }
.word::before { content: ""; position: absolute; left: 5px; top: 10px; bottom: 10px; width: 2.5px; border-radius: 99px; } .word.ink-m::before { background: var(--m); } .word.ink-f::before { background: var(--f); } .word.ink-n::before { background: var(--n); }
.word:hover { background: var(--sunk); }
.word .grow { flex: 1; min-width: 0; cursor: pointer; text-align: left; display: block; padding-block: 2px; }
.word b { font-weight: 600; font-size: 15px; } .word .d { display: block; color: var(--dim); font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.word .c { margin-inline: 8px 4px; color: var(--soft); font: 500 12.5px/1 var(--body); font-variant-numeric: tabular-nums; }
.wdo { flex: none; width: 36px; height: 36px; display: grid; place-items: center; border-radius: 9px; color: var(--soft); transition: background-color .14s, color .14s; }
.word:hover .wdo { color: var(--dim); } .word .wdo:hover { color: var(--ink); background: var(--elev); } .wdo:disabled { opacity: .4; } .wdo.bad { color: var(--cue); }
@media (prefers-reduced-motion: reduce) { .word, .wdo { transition: none; } }
`;

  /** Shared controls across all extension pages and overlays. Built by ui/parts.js. */
  const CTL = `
.act { min-height: 36px; padding: 0 14px; border-radius: 9px; border: 1px solid var(--rule-strong); background: var(--paper); color: var(--ink); font: 600 13.5px/1.25 var(--body); display: inline-flex; align-items: center; justify-content: center; gap: 7px; flex: none; white-space: nowrap; text-decoration: none; cursor: pointer; transition: background-color .14s, border-color .14s, color .14s, transform .1s; }
.act:hover { background: var(--back); }
.act > svg { flex: none; }
.act.main { background: var(--mark); border-color: transparent; color: var(--onmark); } .act.main:hover { background: var(--mark-hi); }
.act.bare { background: transparent; border-color: transparent; color: var(--dim); } .act.bare:hover { background: var(--sunk); color: var(--ink); }
.act.danger { color: var(--cue); } .act.danger:hover { background: color-mix(in srgb, var(--cue) 10%, transparent); color: var(--cue); }
.act.icon { width: 36px; padding: 0; } .act.small { min-height: 30px; padding: 0 10px; border-radius: 8px; font-size: 12.5px; } .act.small.icon { width: 30px; padding: 0; }
.act.big { min-height: 44px; padding: 0 20px; border-radius: 10px; font-size: 15px; }
.act:disabled, .act[aria-disabled=true] { opacity: .45; cursor: default; }
[aria-busy=true].act { position: relative; pointer-events: none; } [aria-busy=true].act > * { opacity: 0; } [aria-busy=true].act { font-size: 0; min-width: 44px; }
[aria-busy=true].act::after { content: ""; position: absolute; left: 50%; top: 50%; width: 15px; height: 15px; margin: -7.5px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: r-turn .8s linear infinite; }
@keyframes r-turn { to { transform: rotate(1turn); } }
.in1, .in2, .field { width: 100%; min-height: 40px; border-radius: 9px; border: 1px solid var(--rule-strong); background: var(--paper); color: var(--ink); padding: 8px 12px; font: 400 15px/1.4 var(--body); }
.in2 { min-height: 76px; resize: vertical; display: block; }
:is(.in1, .in2, .field)::placeholder, .r-search input::placeholder { color: var(--soft); opacity: 1; }
:is(.in1, .in2, .field):focus, .r-search:focus-within, .r-pick:focus-within { border-color: var(--mark); box-shadow: 0 0 0 3px color-mix(in srgb, var(--mark) 14%, transparent); outline: none; }
:is(.in1, .in2, .field)[aria-invalid=true] { border-color: var(--cue); }
.r-search { position: relative; display: flex; align-items: center; gap: 9px; height: 40px; padding: 0 6px 0 12px; border-radius: 10px; border: 1px solid var(--rule-strong); background: var(--paper); transition: border-color .14s, box-shadow .14s; }
.r-search > svg { flex: none; color: var(--soft); } .r-search input { flex: 1; min-width: 0; height: 100%; border: 0; padding: 0; background: none; color: var(--ink); font: 400 15px/1.3 var(--body); outline: none; appearance: none; -webkit-appearance: none; }
.r-search input::-webkit-search-cancel-button, .r-search input::-webkit-search-decoration { -webkit-appearance: none; display: none; }
.r-search kbd { margin-right: 5px; } .r-search[data-full] kbd { display: none; } @media (any-pointer: coarse), (max-width: 760px) { .r-search kbd { display: none; } } .r-wipe { flex: none; width: 28px; height: 28px; border-radius: 7px; display: grid; place-items: center; color: var(--dim); visibility: hidden; } .r-search[data-full] .r-wipe { visibility: visible; } .r-search:not([data-full]):has(kbd) .r-wipe { display: none; } .r-wipe:hover { background: var(--sunk); color: var(--ink); }
.r-pick { position: relative; display: inline-flex; min-width: 0; max-width: 100%; border-radius: 9px; border: 1px solid var(--rule-strong); background: var(--paper); transition: background-color .14s, border-color .14s; } .r-pick:hover { background: var(--back); }
.r-pick select, .sel { appearance: none; -webkit-appearance: none; height: 34px; min-width: 0; max-width: 100%; padding: 0 30px 0 12px; border: 0; border-radius: 8px; background: none; color: var(--ink); font: 500 13.5px/1.2 var(--body); text-overflow: ellipsis; cursor: pointer; outline-offset: 3px; } .r-pick > svg { position: absolute; right: 8px; top: 50%; margin-top: -8px; color: var(--dim); pointer-events: none; }
.sel { height: 36px; border: 1px solid var(--rule-strong); border-radius: 9px; background: linear-gradient(45deg, transparent 50%, var(--dim) 50%) right 15px center / 5px 5px no-repeat, linear-gradient(135deg, var(--dim) 50%, transparent 50%) right 10px center / 5px 5px no-repeat, var(--paper); }
.r-tabs { display: flex; align-items: center; gap: 4px; } .r-tabs.wrap { flex-wrap: wrap; }
.r-rail { flex-wrap: nowrap; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; --l: 0px; --r: 0px; -webkit-mask-image: linear-gradient(90deg, transparent, #000 var(--l), #000 calc(100% - var(--r)), transparent); mask-image: linear-gradient(90deg, transparent, #000 var(--l), #000 calc(100% - var(--r)), transparent); } .r-rail::-webkit-scrollbar { display: none; } .r-rail[data-l] { --l: 28px; } .r-rail[data-r] { --r: 28px; }
.r-tabs > button { flex: none; min-height: 34px; padding: 0 12px; border-radius: 99px; border: 1px solid transparent; color: var(--dim); font: 500 13.5px/1.2 var(--body); display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; transition: background-color .14s, color .14s, border-color .14s; }
.r-tabs > button:hover { color: var(--ink); background: var(--sunk); } .r-tabs > button[aria-pressed=true] { background: var(--paper); border-color: var(--rule-strong); color: var(--ink); }
.r-tabs > button small { font: 500 12.5px/1 var(--body); font-variant-numeric: tabular-nums; color: var(--soft); } .r-tabs.small > button { min-height: 28px; padding: 0 10px; font-size: 12.5px; }
.r-fold > summary { list-style: none; display: flex; align-items: center; gap: 6px; min-height: 40px; cursor: pointer; font: 600 14px/1.3 var(--body); color: var(--ink); border-radius: 8px; } .r-fold > summary::-webkit-details-marker { display: none; } .r-fold > summary > svg { flex: none; color: var(--soft); transition: transform .18s ease; } .r-fold[open] > summary > svg { transform: rotate(90deg); } .r-fold > summary small { margin-left: auto; padding-left: 12px; font: 400 13px/1.3 var(--body); color: var(--dim); } .r-fold > .r-in { padding: 6px 0 14px; }
.r-menu { position: fixed; z-index: 40; min-width: 190px; max-width: min(300px, calc(100vw - 16px)); max-height: calc(100vh - 16px); overflow-y: auto; padding: 5px; border-radius: 10px; border: 1px solid var(--rule); background: var(--paper); color: var(--ink); box-shadow: var(--shadow-card); animation: r-in .14s ease-out; transform-origin: 100% 0; } .r-menu[data-from=below] { transform-origin: 100% 100%; }
.r-menu button { width: 100%; min-height: 36px; padding: 6px 10px; border-radius: 7px; display: flex; align-items: center; gap: 10px; text-align: start; font: 500 14px/1.3 var(--body); } .r-menu button > svg { flex: none; color: var(--dim); } .r-menu button > span { flex: 1; min-width: 0; } .r-menu button small { color: var(--dim); font-size: 12.5px; } .r-menu button:hover, .r-menu button:focus { background: var(--sunk); outline: none; } .r-menu button:disabled { opacity: .45; background: none; cursor: default; } .r-menu button[data-danger], .r-menu button[data-danger] > svg { color: var(--cue); }
@keyframes r-in { from { opacity: 0; transform: scale(.97); } }
.r-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 14px 28px; margin-bottom: 24px; } .r-head h1 { margin: 0; font: 700 clamp(26px, 3vw, 32px)/1.16 var(--head); letter-spacing: -.022em; text-wrap: balance; } .r-head p { margin: 6px 0 0; max-width: 62ch; color: var(--dim); font-size: 15px; line-height: 1.5; }
.r-acts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.r-empty { display: grid; justify-items: center; gap: 6px; padding: 52px 20px; text-align: center; color: var(--dim); } .r-empty > svg { color: var(--soft); margin-bottom: 8px; } .r-empty h3 { margin: 0; font: 600 19px/1.3 var(--head); color: var(--ink); text-wrap: balance; } .r-empty p { margin: 0; max-width: 46ch; font-size: 14.5px; line-height: 1.5; text-wrap: pretty; } .r-empty .r-acts { justify-content: center; margin-top: 14px; }
.r-prog { height: 3px; border-radius: 99px; background: var(--sunk); overflow: hidden; } .r-prog > i { display: block; height: 100%; border-radius: inherit; background: var(--mark); transition: width .3s ease; }
.r-cover { position: relative; display: grid; place-items: center; aspect-ratio: 16 / 9; border-radius: 10px; overflow: hidden; background: var(--sunk); color: var(--soft); } .r-cover > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; } .r-cover::after { content: ""; position: absolute; inset: 0; border-radius: inherit; border: 1px solid light-dark(rgb(0 0 0 / .08), rgb(255 255 255 / .08)); pointer-events: none; } .r-cover > small { position: absolute; right: 6px; bottom: 7px; padding: 2px 5px; border-radius: 5px; background: rgb(14 16 20 / .84); color: #f5f6f8; font: 600 11px/1.3 var(--body); font-variant-numeric: tabular-nums; } .r-cover > i { position: absolute; left: 0; bottom: 0; height: 3px; background: var(--hl); }
.r-note { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--rule); background: var(--back); font-size: 14px; line-height: 1.45; } .r-note > svg { flex: none; color: var(--dim); } .r-note > span { flex: 1; min-width: 0; } .r-note[data-kind=warn] > svg { color: var(--hl-ink); } .r-note[data-kind=error] { border-color: color-mix(in srgb, var(--cue) 40%, transparent); } .r-note[data-kind=error] > svg { color: var(--cue); } .r-note[data-kind=ok] > svg { color: var(--n); }
.r-wait { display: grid; gap: 12px; } .r-wait > i { display: block; height: 14px; border-radius: 6px; background: linear-gradient(100deg, var(--sunk) 38%, var(--back) 50%, var(--sunk) 62%) 0 0 / 240% 100%; animation: r-wait 1.5s linear infinite; } @keyframes r-wait { from { background-position: 120% 0; } to { background-position: -120% 0; } }
@media (any-pointer: coarse) { .act { min-height: 44px; } .act.icon { width: 44px; } .act.small { min-height: 44px; padding: 0 13px; } .act.small.icon { width: 44px; } .r-search { height: 46px; } .r-search input { min-height: 44px; margin-block: -6px; } .r-search input, .in1, .in2, .field, .r-pick select, .sel { font-size: 16px; } .in1, .field { min-height: 44px; } .r-wipe { width: 44px; height: 44px; } .r-pick select, .sel { height: 44px; } .r-tabs > button, .r-tabs.small > button { min-height: 44px; padding: 0 14px; } .r-fold > summary { min-height: 44px; } .r-menu button { min-height: 44px; } }
@media (prefers-reduced-motion: reduce) { .r-menu, .r-wait > i { animation: none; } .act, .r-prog > i, .r-fold > summary > svg { transition: none; } [aria-busy=true].act::after { animation-duration: 2.4s; } }
`;

  const FORM = `
.set { padding: 4px 14px 14px; }
.set .r { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 11px 0; border-bottom: 1px solid var(--rule); } .set .r:last-child { border-bottom: 0; }
.set .r > span:first-child { flex: 1 1 180px; min-width: 0; font-weight: 500; } .set .r small { display: block; color: var(--dim); font-weight: 400; font-size: 12.5px; line-height: 1.4; margin-top: 2px; }
.set .r > :last-child { margin-left: auto; } .set .r-pick { flex: none; max-width: 230px; }
.set .range-wrap { display: inline-flex; align-items: center; gap: 8px; flex: none; }
.set .range-val { min-width: 42px; text-align: right; font: 600 12.5px/1 var(--mono); color: var(--dim); font-variant-numeric: tabular-nums; }
.set input[type=range] { width: 120px; accent-color: var(--mark); }
.seg { display: inline-flex; flex: none; padding: 3px; gap: 2px; border-radius: 10px; background: var(--sunk); border: 1px solid var(--rule); }
.seg label { position: relative; display: block; } .seg input { appearance: none; -webkit-appearance: none; position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; border-radius: 7px; cursor: pointer; }
.seg label > span { display: block; padding: 4px 11px; border-radius: 7px; color: var(--dim); font-weight: 500; font-size: 12.5px; line-height: 1.5; white-space: nowrap; text-align: center; transition: color .14s, background-color .14s; }
.seg :checked + span { background: var(--paper); color: var(--ink); font-weight: 600; box-shadow: 0 1px 2px rgb(0 0 0 / .14); }
.sw { appearance: none; -webkit-appearance: none; flex: none; width: 44px; height: 26px; margin: 0; border-radius: 99px; background: var(--sw-off); position: relative; cursor: pointer; transition: background-color .14s; }
.sw::after { content: ""; position: absolute; left: 3px; top: 3px; width: 20px; height: 20px; border-radius: 50%; background: #fff; transition: transform .16s cubic-bezier(.22, 1, .36, 1); box-shadow: 0 1px 3px rgb(0 0 0 / .28); }
.sw:checked { background-color: var(--mark); } .sw:checked::after { transform: translateX(18px); background: var(--onmark); }
@media (prefers-reduced-motion: reduce) { .sw, .sw::after { transition: none; } }
@media (any-pointer: coarse) { .set .seg label > span { padding-block: 9px; } .seg input { top: -4px; height: calc(100% + 8px); } .sw { width: 62px; height: 44px; border: 9px solid transparent; margin: -9px; background-clip: padding-box; } }
`;

  const TOUCH = `
@media (any-pointer: coarse) {
  button, select, summary, .w, .row, .word { touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
  input, select, .card .fill input, .find input, .set select, .set input[type=number] { font-size: 16px; }
  .ib, .card .ib, .wdo { width: 44px; height: 44px; } .card .top { padding-right: 8px; } .card .ib + .ib { margin-left: -6px; }
  .card .crumb { padding: 6px 12px 6px 10px; font-size: 13.5px; } .card .explain-btn { padding: 8px 13px; font-size: 14px; }
  .card .scene .sc-say { width: 44px; height: 44px; margin: -5px; }
  .card .fill input { min-height: 44px; } .find input { height: 40px; }
  .card .chip { padding: 8px 13px; font-size: 15px; } .card summary { padding: 8px 0; font-size: 15px; } .card .more, .card li { font-size: 15px; }
  .row .t { height: auto; min-height: 42px; align-self: stretch; line-height: 1.7; display: flex; justify-content: flex-end; padding-top: 1px; } .row { padding-block: 9px; }
  .row .qbtn { opacity: 1; width: 44px; height: 44px; }
  .set .r { padding: 12px 0; } .set select, .set input[type=number] { height: 40px; }
}
`;

  const RSET = `
.rset { pointer-events: auto; position: fixed; left: 50%; transform: translateX(-50%); bottom: calc(65px + env(safe-area-inset-bottom)); width: min(366px, calc(100vw - 16px)); max-height: min(560px, calc(100dvh - 82px - env(safe-area-inset-bottom))); z-index: 4; color: var(--ink); background: var(--paper); border: 1px solid var(--rule-strong); border-radius: 14px; box-shadow: var(--shadow-card); font: 400 14px/1.4 var(--body); letter-spacing: 0; text-align: left; overflow: auto; overscroll-behavior: contain; }
.rset-hd { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; gap: 8px; padding: 5px 8px 5px 14px; border-bottom: 1px solid var(--rule); background: var(--paper); }
.rset-hd b { flex: 1; font: 600 16px/1.2 var(--head); letter-spacing: -.01em; }
.rset-body { padding: 4px 15px 12px; }
.rset-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 0; border-bottom: 1px solid var(--rule); }
.rset-row:last-child { border-bottom: 0; }
.rset-row > span:first-child { flex: 1; min-width: 0; font-weight: 500; }
.rset-row small { display: block; color: var(--dim); font-weight: 400; font-size: 12.5px; margin-top: 1px; }
.rset-row .range-wrap { display: inline-flex; align-items: center; gap: 8px; flex: none; }
.rset-row .range-val { min-width: 38px; text-align: right; font: 600 12.5px/1 var(--body); color: var(--dim); font-variant-numeric: tabular-nums; }
.rset-row input[type=range] { width: 108px; accent-color: var(--mark); }
.rset-row .seg label > span { padding: 3px 9px; font-size: 12.5px; }
@media (any-pointer: coarse) { .rset-hd .act { min-height: 44px; min-width: 44px; } .rset-row { padding: 11px 0; } }
`;

  const METER = `
:host { all: initial; display: block; margin: 8px 0 !important; font-family: var(--body); }
button { width: 100%; min-height: 28px; display: flex; align-items: center; gap: 12px; color: var(--dim); font: 500 13px/1.3 var(--body); font-variant-numeric: tabular-nums; white-space: nowrap; border-radius: 8px; } button:hover { color: var(--ink); }
.line { flex: 1; height: 3px; border-radius: 99px; overflow: hidden; background: var(--rule-strong); } .line i { display: block; height: 100%; background: var(--mark); transform: scaleX(0); transform-origin: 0 50%; transition: transform .3s cubic-bezier(.22, 1, .36, 1); }
:host(.phone) { margin: 0 !important; flex: none; } :host(.phone) button { padding: 0 16px; border-radius: 0; }
@media (prefers-reduced-motion: reduce) { .line i { transition: none; } }
`;

  Z.CSS = { tokens: TOKENS, ctl: CTL, card: CARD, sheet: SHEET, player: PLAYER, panel: PANEL, meter: METER, list: LIST, form: FORM, rset: RSET, word: WORD };

  const hovers = [];
  Z.finger = !matchMedia('(any-hover: hover)').matches;
  const gather = rules => { for (const r of rules) { const m = r.media ? r.media.mediaText : ''; if (m.includes('any-hover: hover')) hovers.push([r.media, m.startsWith('not')]); else if (r.cssRules) gather(r.cssRules); } };
  const turn = () => { for (const [m, not] of hovers) m.mediaText = not === Z.finger ? 'all' : 'not all'; };
  for (const t of ['pointerdown', 'pointermove']) addEventListener(t, e => { const f = e.pointerType !== 'mouse'; if (f !== Z.finger && e.isTrusted) { Z.finger = f; turn(); } }, { capture: true, passive: true });

  /** Put the named styles on a shadow root, or on the document of one of Replik's own pages */
  Z.useStyle = function (root, ...names) {
    const css = (TOKENS + ['ctl', ...names].map(n => Z.CSS[n] || n).join('\n') + TOUCH).replace(/[^{}]*:hover[^{}]*\{[^{}]*\}/g, '\n@media (any-hover: hover) {$&}');
    let s;
    try { s = new CSSStyleSheet(); s.replaceSync(css); root.adoptedStyleSheets = [...root.adoptedStyleSheets, s]; if (!root.adoptedStyleSheets.length) s = null; } catch { s = null; }
    if (!s) { const el = document.createElement('style'); el.textContent = css; (root.head || root).append(el); s = el.sheet; }
    for (const x of root === document ? [s, ...document.styleSheets] : [s]) if (x) gather(x.cssRules);
    turn();
  };
})(globalThis.Zeile ||= {});
