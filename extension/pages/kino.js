/* Replik: offline local player for video, audio, and subtitle files. */
(function (Z) {
  'use strict';
  const CHUNK = 65536, VIDEO = /\.(?:mp4|m4v|mov|mkv|webm)$/i, AUDIO = /\.(?:mp3|m4a|wav|aac)$/i;
  const SUB = /\.(?:srt|vtt)$/i, BAD = /\.(?:avi|wmv|flv)$/i, PART = /\.(?:crdownload|download|part)$/i;
  const FORMATS = 'Bu dosya oynatılamıyor. MP4, M4V, MOV, MKV, WebM ya da MP3, M4A, WAV, AAC deneyebilirsin.';
  const NO_TEXT = 'Altyazı bulunamadı. Bir .srt ya da .vtt dosyası ekleyebilirsin.';
  const stem = name => String(name || '').replace(/\.[^.]+$/, '');
  const langOf = raw => Z.normLang?.(raw) || 'und';
  const language = code => {
    if (!code || code === 'und') return 'Dili bilinmiyor';
    try { const s = new Intl.DisplayNames(['tr'], { type: 'language' }).of(code); return s[0].toLocaleUpperCase('tr') + s.slice(1); }
    catch { return code; }
  };
  function cleanName(name) {
    const s = stem(name), title = s.replace(/(?:^|[\s._[(\-])(?:[48]k|(?:360|480|540|576|720|1080|1440|2160|4320)[pi]|uhd|hdr10\+?|dv|blu[. -]?ray|b[dr]rip|web[. -]?(?:dl|rip)|hdtv|dvd[. -]?rip|remux|[xh][. ]?26[45]|hevc|av1)(?=$|[^\p{L}\p{N}]).*$/iu, '')
      .replace(/^(?:\[[^\]]+\][\s._-]*)+/u, '').replace(/[._]+/g, ' ')
      // Behind the year in brackets, or behind words like "altyazılı", only the site or the release speaks; an episode stays.
      .replace(/(\((?:19|20)\d{2}\))(?!\s*-?\s*(?:s\d|\d+x\d|folge|teil|episode|ep\b|b[öo]l[üu]m|part|cd\d)).+$/iu, '$1')
      .replace(/^watch\s+(?=.*\((?:19|20)\d{2}\)$)/iu, '')
      .replace(/[\s(-]+(?:(?:tr|t[üu]rk[çc]e|turkish|almanca|german|ingilizce|english)\s+)?(?:alt\s?yaz[ıi]l[ıi]|dublaj(?:l[ıi])?|subbed|dubbed)(?=$|[\s)-]).*$/iu, '')
      .replace(/[\s[(-]+$/, '').trim();
    return title || s.replace(/[._]+/g, ' ').trim() || 'Adsız film';
  }
  async function identity(file, crypto = globalThis.crypto) {
    const size = file.size, head = new Uint8Array(8);
    new DataView(head.buffer).setBigUint64(0, BigInt(size));
    const from = [0, Math.max(0, Math.floor((size - CHUNK) / 2)), Math.max(0, size - CHUNK)];
    const chunks = await Promise.all(from.map(n => file.slice(n, n + CHUNK).arrayBuffer()));
    const bytes = new Uint8Array(8 + chunks.reduce((n, b) => n + b.byteLength, 0));
    bytes.set(head); let off = 8;
    for (const b of chunks) { bytes.set(new Uint8Array(b), off); off += b.byteLength; }
    return 'film:' + Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
  }
  const fileRef = x => x.file ? x : { file: x, path: x.webkitRelativePath || x.name };
  const key = s => s.normalize('NFC').toLowerCase();
  const dir = x => key((x.path || '').replace(/[^/]*$/, ''));
  const extLang = s => langOf(s.replace(/\b(?:sdh|cc|forced)\b/ig, '').replace(/[._ -]+$/, ''));
  const fileLang = s => extLang(stem(s).split('.').pop());
  function matchSubs(media, files, single = false) {
    const m = fileRef(media), base = key(stem(m.file.name)), subs = files.map(fileRef).filter(s => SUB.test(s.file.name));
    const found = subs.flatMap(s => {
      if (!single && dir(m) !== dir(s)) return [];
      const name = key(stem(s.file.name)), rest = name.startsWith(base + '.') ? name.slice(base.length + 1) : '';
      if (name === base && (!single || dir(m) === dir(s))) return [{ ...s, lang: 'und' }];
      return rest && extLang(rest) !== 'und' ? [{ ...s, lang: extLang(rest), forced: /\bforced\b/.test(rest) }] : [];
    });
    if (!found.length && single && subs.length === 1) return [{ ...subs[0], lang: fileLang(subs[0].file.name) }];
    return found;
  }
  function listFolder(input, single = false) {
    const files = Array.from(input, fileRef).filter(x => !PART.test(x.file.name));
    const films = files.filter(x => VIDEO.test(x.file.name) || AUDIO.test(x.file.name));
    return films.map(x => ({ ...x, title: cleanName(x.file.name), subs: matchSubs(x, files, single && films.length === 1) }))
      .sort((a, b) => (b.file.lastModified || 0) - (a.file.lastModified || 0) || a.title.localeCompare(b.title, 'tr'));
  }
  const bestAudio = tracks => {
    const usable = tracks.filter(t => t.can !== false);
    return usable.find(t => t.lang === 'de' && !t.commentary) || usable.find(t => !t.commentary && t.default) ||
      usable.find(t => !t.commentary) || usable[0] || null;
  };
  // A few lines an hour are signs and foreign words, not what is said: such a track must not keep the device from listening.
  const sparse = (lines, sec) => sec >= 1200 && lines < sec / 20;
  function rankText(tracks) {
    const score = t => ((t.forced || t.commentary) ? 20 : 0) + (t.id === 'raf' ? (t.partial ? 8 : 0) :
      t.lang === 'de' && t.source === 'inside' ? 1 : t.source === 'file' ? 2 : t.source === 'inside' ? 3 : t.kind === 'asr' ? 7 : 9);
    return tracks.slice().sort((a, b) => score(a) - score(b));
  }
  function decodeSub(buf, lang) {
    const bytes = new Uint8Array(buf), n = Math.min(512, bytes.length);
    if (n >= 8 && bytes.length % 2 === 0) {
      let even = 0, odd = 0;
      for (let i = 0; i + 1 < n; i += 2) { even += !bytes[i]; odd += !bytes[i + 1]; }
      if (even > n / 5 && odd < n / 30 || odd > n / 5 && even < n / 30)
        return new TextDecoder(even > odd ? 'utf-16be' : 'utf-16le').decode(bytes);
    }
    if (lang !== 'tr') return Z.decodeSub(buf);
    if (bytes[0] === 255 && bytes[1] === 254 || bytes[0] === 254 && bytes[1] === 255) return Z.decodeSub(buf);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { return new TextDecoder('windows-1254').decode(bytes); }
  }
  const position = (t, sec) => Number.isFinite(t) && t >= 0 && t < sec * .97 ? t : 0;
  const resumeAt = (t, sec) => t >= 30 ? position(t, sec) : 0;
  function lineIndex(lines, t) {
    let a = 0, b = lines.length;
    while (a < b) { const mid = (a + b) >>> 1; if (lines[mid].s <= t) a = mid + 1; else b = mid; }
    return a - 1;
  }
  function cueIndex(lines, t) {
    const i = lineIndex(lines, t);
    return i < 0 || lines[i].e <= t && i < lines.length - 1 ? i + 1 : i;
  }
  const why = (code, message) => Object.assign(new Error(message || code), { why: code });
  /** What a foreign subtitle only describes (sighs, a door, music) and the names in front of its lines are neither translated nor learned from. */
  const spoken = text => text.replace(/\[[^\]]*\]/g, ' ').replace(/^(\s*[-–—]?\s*)\([^)]*\)/gm, '$1').split('\n')
    .map(l => l.replace(/^(\s*[-–—]?\s*)\p{Lu}[\p{Lu}\d .'’-]{1,24}:(?=\s)/u, '$1').replace(/\s+/g, ' ').trim()).filter(l => /[\p{L}\d]/u.test(l)).join('\n');
  const onlySpoken = json => ({ ...json, events: json.events.flatMap(e => {
    if (!e.segs) return [e];
    const was = (e.l || [e.segs.map(x => x.utf8).join('')]).join('\n'), t = spoken(was);
    if (!t || t === was) return t ? [e] : [];
    const { l, ...rest } = e, lines = t.split('\n');
    return [{ ...rest, segs: [{ utf8: lines.join(' ') }], ...(lines.length > 1 ? { l: lines } : {}) }];
  }) });
  /** `calm`: waits as long as the lines at the playhead still need the device for their translation */
  function makeEar({ sec, lang, from = 0, words = [], open, listen, save = () => {}, update = () => {}, now = Date.now, calm = null }) {
    let done = Math.min(sec, Math.max(0, from)), job = null, saved = now(), error = null, target = null, active = null, speed = 0;
    let state = done >= sec && sec > 0 ? 'done' : 'idle', version = 0;
    words = words.slice();
    const spans = done ? [[0, done]] : [], redirect = Symbol('seek');
    const has = t => spans.some(([a, b]) => a <= t && t < b);
    const inside = (t, part) => part && part.a <= t && t < part.b;
    const snapshot = (copy = true) => {
      const pending = target != null && !has(target), left = active ? Math.max(0, active.wall + (active.b - active.a) * speed - now()) : 0;
      const eta = !pending || !speed ? null : Math.max(1, Math.ceil((left + (inside(target, active) ? 0 : speed * Math.min(16, sec - target + 2))) / 1000));
      return { state, done, words: copy ? words.slice() : words, covered: spans.reduce((sum, [a, b]) => sum + b - a, 0), pending, eta, version, error };
    };
    const change = () => update(snapshot(false));
    const checkpoint = () => { saved = now(); Promise.resolve(save(snapshot())).catch(() => {}); };
    function cover(a, b) {
      if (!(b > a)) return;
      let i = 0;
      while (i < spans.length && spans[i][1] < a - .0001) i++;
      let j = i;
      while (j < spans.length && spans[j][0] <= b + .0001) {
        a = Math.min(a, spans[j][0]); b = Math.max(b, spans[j++][1]);
      }
      spans.splice(i, j - i, [a, b]);
      done = spans[0]?.[0] === 0 ? spans[0][1] : 0;
    }
    function add(heard) {
      let lo = 0;
      for (const w of heard || []) {
        let hi = words.length;
        while (lo < hi) { const i = (lo + hi) >>> 1; if (words[i][0] < w[0] - .045) lo = i + 1; else hi = i; }
        let i = lo;
        while (i < words.length && words[i][0] <= w[0] + .045 && words[i][2] !== w[2]) i++;
        if (i < words.length && words[i][0] <= w[0] + .045) continue;
        while (lo < words.length && words[lo][0] <= w[0]) lo++;
        words.splice(lo++, 0, w); version++;
      }
    }
    function focus(t) {
      const next = Number.isFinite(t) && t >= 0 && t < sec && !has(t) ? t : null;
      if (target !== next) { target = next; if (job) change(); }
    }
    function pause() {
      if (!job) return;
      job.abort(); job = null; active = null; state = 'paused'; checkpoint(); change();
    }
    async function start() {
      if (job || state === 'done') return;
      const ctrl = job = new AbortController(), { signal } = ctrl, live = () => job === ctrl;
      state = 'running'; error = null; saved = now(); change();
      try {
        const sound = await open(lang, signal);
        if (!live()) return;
        while (live() && done < sec) {
          const wanted = target != null && !has(target) ? target : done;
          let start = wanted === done ? done : Math.max(done, wanted - 2), edge = sec;
          for (const [a, b] of spans) {
            if (b <= wanted) start = Math.max(start, b);
            else if (a > wanted) { edge = a; break; }
          }
          const following = t => t == null || has(t) || inside(t, active) || t >= start && t < start + .1;
          let reached = start;
          const range = sound.pieces ? { ...sound, sec: edge, async *pieces(options) {
            const parts = sound.pieces({ ...options, to: edge, signal });
            try {
              while (live()) {
                if (calm && (target == null || has(target))) { await calm(signal); if (!live()) return; }
                if (!following(target) && target !== wanted) throw redirect;
                const wall = now(), next = await parts.next();
                if (!live() || next.done) return;
                const p = next.value;
                if (!following(target) && target !== wanted && !inside(target, { a: p.t, b: p.t + p.sec })) throw redirect;
                active = { a: p.t, b: p.t + p.sec, wall }; change();
                yield p;
              }
            } finally { await parts.return?.(); }
          } } : sound;
          try {
            const completed = await listen(range, { lang, from: start, signal, on({ words: heard, done: next, missed }) {
              if (!live()) return;
              add(heard);
              if (active && !missed) {
                const rate = Math.max(1, now() - active.wall) / (active.b - active.a);
                speed = speed ? .65 * speed + .35 * rate : rate;
              }
              if (Number.isFinite(next)) { cover(reached, Math.min(sec, next)); reached = Math.max(reached, next); }
              active = null;
              if (now() - saved >= 10000) checkpoint();
              change();
            } });
            if (!live()) return;
            if (!completed) break;
            cover(start, edge);
          } catch (e) {
            if (e !== redirect) throw e;
          }
        }
        if (!live()) return;
        state = done >= sec ? 'done' : 'paused';
      } catch (e) {
        if (!live()) return;
        state = 'error'; error = e;
      }
      job = null; active = null; checkpoint(); change();
    }
    return { start, pause, focus, snapshot };
  }
  Z.film = { cleanName, identity, matchSubs, listFolder, bestAudio, rankText, sparse, decodeSub, position, resumeAt, lineIndex, cueIndex, makeEar, onlySpoken };
  if (typeof module !== 'undefined') module.exports = Z;
  if (typeof document === 'undefined') return;
  const root = document.getElementById('kino');
  if (!root) return;
  const h = Z.h;
  const send = (op, data) => Z.send(op, data).catch(() => null);
  const stamp = n => { const s = Math.floor(Math.max(0, n || 0)), m = Math.floor(s / 60); return (m >= 60 ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
  const size = n => n >= 1024 ** 3 ? (n / 1024 ** 3).toLocaleString('tr', { maximumFractionDigits: 1 }) + ' GB' : n >= 1024 ** 2 ? Math.round(n / 1024 ** 2) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  const btn = (yes, fn, cls = 'act', label = yes) => h('button.' + cls, { type: 'button', 'aria-label': label, on: { click: fn } }, yes);
  const iconBtn = (label, icon, fn, title = label) => h('button.act.bare.icon.kino-btn', { type: 'button', title, 'aria-label': label, on: { click: fn } }, Z.icon(icon));
  const show = (el, yes) => { el.hidden = !yes; };
  Z.useStyle(document, 'form');

  let m = null, picking = 0, hideTimer, dropDepth = 0, wanted = '', recentRows = [], shelf = [], queuedSubs = [], recentLimit = 12, refreshRun = 0;
  const spots = new Map();
  const given = new Map();                              // id of a film seen before → its file, when the viewer has already given it in this visit
  const options = ['de', 'en'];
  const fileInput = h('input', { type: 'file', multiple: true, hidden: true, accept: 'video/*,audio/*,.mp4,.m4v,.mov,.mkv,.webm,.mp3,.m4a,.wav,.aac,.srt,.vtt' });
  const folderInput = h('input', { type: 'file', multiple: true, hidden: true });
  const textInput = h('input', { type: 'file', multiple: true, hidden: true, accept: '.srt,.vtt' });
  const folderOK = 'webkitdirectory' in folderInput;
  if (folderOK) folderInput.webkitdirectory = true;
  const pick = () => fileInput.click();
  function pickNew() {
    wanted = ''; if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    message(''); refreshPickHint(); pick();
  }
  const back = h('a.kino-back', { href: 'home.html' }, '← Replik');
  const meta = h('div.kino-meta', { hidden: true }, h('h1'), btn('Filmlere dön', showStart));
  const head = h('header.kino-head', {}, back, meta);
  const notice = h('div.kino-notice', { hidden: true });
  const startHint = h('p.kino-hint', { role: 'status', hidden: true });
  const start = h('section.kino-start', {},
    h('div', {}, h('h1', {}, 'Sinema'), h('p', {}, 'Filmini veya ses kaydını buraya bırak.'),
      h('div.kino-actions', {}, btn('Film seç', pick, 'act.main'), folderOK && btn('Klasör seç', () => folderInput.click(), 'act.bare'),
        btn('Altyazı ekle', () => textInput.click(), 'act.bare'))));
  const formats = h('p.kino-formats', {}, 'MP4, MOV, MKV, WebM, ses dosyaları, SRT ve VTT. Her şey bu cihazda kalır.');
  const folderList = h('section.kino-list', { hidden: true });
  const recent = h('section.kino-list', { hidden: true });
  const video = h('video.kino-media', { playsinline: true, preload: 'metadata', 'aria-label': 'Film' });
  const cover = h('div.kino-cover', { hidden: true }, h('span.eyebrow', {}, 'Ses kaydı'), h('strong'));
  const play = iconBtn('Oynat', 'play', () => toggle());
  const mute = iconBtn('Sesi kapat', 'speak', flipMute);
  const full = iconBtn('Tam ekran', 'film', fullscreen);
  const pip = iconBtn('Resim içinde resim', 'external', picture);
  const backTen = btn('−10', () => jump(video.currentTime - 10), 'act.bare.kino-btn', '10 saniye geri');
  const aheadTen = btn('+10', () => jump(video.currentTime + 10), 'act.bare.kino-btn', '10 saniye ileri');
  backTen.title = '10 saniye geri'; aheadTen.title = '10 saniye ileri';
  const lineBtns = [['Önceki replik', 'prev', -1], ['Repliği tekrarla', 'repeat', 0], ['Sonraki replik', 'next', 1]]
    .map(([label, icon, d]) => iconBtn(label, icon, () => moveLine(d)));
  const time = h('output.kino-clock', { 'aria-label': 'Oynatma süresi' }, '0:00 / 0:00');
  const fill = h('div.kino-buffer', { 'aria-hidden': 'true' });
  const preview = h('div.kino-peek', { hidden: true, 'aria-hidden': 'true' });
  const seek = h('input.kino-seek', { type: 'range', min: 0, max: 1, step: .1, value: 0, 'aria-label': 'Oynatma konumu' });
  const volume = h('input.kino-volume', { type: 'range', min: 0, max: 1, step: .05, value: 1, 'aria-label': 'Ses düzeyi' });
  const rates = Z.part.pick({ label: 'Oynatma hızı', options: [.5, .75, 1, 1.25, 1.5, 2].map(n => [n, n.toLocaleString('tr') + '×']), value: 1,
    on: n => { video.playbackRate = +n; } });
  const voicePick = Z.part.pick({ label: 'Ses parçası', on: id => changeVoice(+id) });
  const voices = voicePick.select;
  const textPick = Z.part.pick({ label: 'Altyazı', options: [['auto', 'Altyazı']], on: chooseText });
  const controls = h('div.kino__controls', {}, h('div.kino-timeline', {}, h('div.kino-progress', {}, fill, seek, preview), time),
    h('div.kino-keys', {}, h('div.kino-group', {}, play, backTen, aheadTen), h('div.kino-group.kino-lines', {}, lineBtns),
      h('div.kino-group.kino-tools', {}, mute, volume, rates, voicePick, textPick, pip, full)));
  const box = h('div.kino-box', { data: { player: '' }, tabIndex: 0, 'aria-label': 'Sinema oynatıcı' }, video, cover);
  const screen = h('div.kino-screen', {}, box, controls);
  const resume = h('div.kino-resume', { hidden: true });
  const say = h('p.kino-say', { role: 'status' });
  const earControls = h('div.kino-actions');
  const storageNote = h('div.kino-storage', { hidden: true, role: 'status' });
  const earBar = h('div.kino-ear', {}, say, earControls, btn('Altyazı dosyası ekle', () => textInput.click()));
  const nextBar = h('div.kino-next', { hidden: true });
  const deck = h('section.kino-deck', { hidden: true }, screen, resume, earBar, storageNote, nextBar);
  root.append(head, fileInput, folderInput, textInput, notice, start, formats, startHint, recent, deck, folderList);
  // The shared subtitle tools live in a shadow root and can be wider than the film.
  const fitStage = new MutationObserver(rows => {
    for (const row of rows) for (const el of row.addedNodes) if (el.id === 'zeile-stage' && el.shadowRoot && !el.shadowRoot.querySelector('.kino-fit')) {
      el.shadowRoot.append(h('style.kino-fit', {}, ':host(:not(.dock)) .stage:not(.top) { transform: translateY(calc(-1 * var(--kino-lift, 0px))) !important; } .tools { max-width: calc(var(--replik-room, 100vw) - 44px); width: max-content; flex-wrap: wrap; justify-content: center; } .tools::after { inset-inline: -8px; }'));
    }
  });
  fitStage.observe(box, { childList: true });
  new ResizeObserver(() => screen.style.setProperty('--kino-bars', controls.offsetHeight + 'px')).observe(controls);
  function sizePicture() {
    if (!video.videoWidth || !video.videoHeight) return;
    screen.style.setProperty('--kino-ratio', video.videoWidth / video.videoHeight);
    show(cover, false);
  }
  video.addEventListener('resize', sizePicture);

  const alive = s => m === s && !s.abort.signal.aborted;
  const empty = () => ({ id: '', site: 'web', tracks: [] });
  Z.kino = {
    page() {
      const s = m;
      if (!s?.id || !s.sec) return empty();
      const tracks = rankText([...s.texts.values()]), selected = s.textId && s.texts.get(s.textId);
      const de = selected || tracks.find(t => t.lang === 'de' && whole(t)) || tracks.find(t => t.lang === 'de');
      for (const t of tracks) t.active = t === de;
      return { site: 'web', id: s.id, keep: s.id, url: '', title: s.title, about: '', channel: '', poster: '', sec: s.sec,
        live: false, ad: false, audio: 'de', cc: tracks.length > 0, cur: null,
        tracks: (selected ? tracks.filter(t => t === selected || selected.lang !== t.lang && /^(tr|en|fr)$/.test(t.lang) && whole(t)) : tracks.some(whole) ? tracks.filter(whole) : tracks)
          .map(t => s.textRevision ? { ...t, id: t.id + ':kino:' + s.textRevision } : t) };
    },
    hint: () => '',
    note: () => earBar,
    save: d => m?.id === d.id ? queueShelve(m, d) : Z.send('shelve', { d }),
    units: (j, asr) => j?.kinoUnits || Z.units(j, asr)
  };

  function chooseText(id) {
    const s = m;
    if (!s) return;
    const changed = id !== 'off' && id !== s.textId;
    if (id !== 'off') s.textId = id;
    box.classList.toggle('kino-no-text', id === 'off');
    if (!changed) return;
    // The shared scanner will read the live feeds on its next tick, not through JSON.
    s.textRevision = (s.textRevision || 0) + 1;
    document.dispatchEvent(new CustomEvent('zeile:evt', { detail: JSON.stringify(empty()) }));
    syncLineBtns();
  }
  function updateTextPick(s) {
    const pick = textPick.select, id = box.classList.contains('kino-no-text') ? 'off' : s.textId;
    pick.replaceChildren(...[['auto', 'Altyazı'], ['off', 'Altyazıyı gizle'], ...rankText([...s.texts.values()]).map(t => [t.id, t.name || language(t.lang)])]
      .map(([value, label]) => h('option', { value }, label)));
    pick.value = id; pick.disabled = !s.texts.size;
    syncLineBtns();
  }
  function filmLines() {
    const s = m, tracks = s && rankText([...s.texts.values()]);
    if (!tracks?.length) return [];
    const t = s.texts.get(s.textId) || tracks.find(t => t.lang === 'de') || tracks[0];
    return t.lines ||= Z.kino.units(t.value, t.kind === 'asr');
  }
  function syncLineBtns() { for (const b of lineBtns) b.disabled = !m?.texts.size; }
  function moveLine(d) {
    const lines = filmLines(), idx = lineIndex(lines, video.currentTime * 1000 + 10);
    if (!lines.length) return;
    const n = Math.max(0, Math.min(lines.length - 1, idx + (idx < 0 ? 1 : d)));
    jump(lines[n].s / 1000);
  }

  function message(t, act, kind = 'error') { notice.replaceChildren(...(t ? [Z.part.note({ kind, text: t, act })] : [])); show(notice, !!t); }
  function missing(s, to, from) {
    if (!alive(s) || s.missingFrom === (from ?? -1) || from == null && s.missingFrom != null) return;
    s.missingFrom = from ?? -1;
    message(from == null ? 'Dosya yarım inmiş; eksik yerler atlanacak.' :
      to == null ? 'Dosyanın son bölümü eksik.' : `Dosyanın bu bölümü eksik; ${stamp(to)} konumundan devam ediyor.`, null, 'info');
  }
  function queueShelve(s, d = {}) {
    s.pendingSave = { ...s.pendingSave, ...d };
    if (s.saving) return s.saving;
    return s.saving = (async () => {
      while (s.pendingSave) {
        const write = s.pendingSave;
        try {
          await Z.send('shelve', { d: write });
          if (s.pendingSave === write) s.pendingSave = null;
          if (alive(s)) show(storageNote, false);
        } catch (e) {
          if (alive(s) && e.kind !== 'gone') {
            const text = e.kind === 'quota' || /quota|no space|depolama|boyutu/i.test(e.message || '')
              ? 'Kitaplıkta yer yok. Yer açıp yeniden dene.' : 'Film kitaplığa kaydedilemedi.';
            const retry = btn('Yeniden dene', () => Z.part.busy(retry, () => queueShelve(s).catch(() => {})));
            storageNote.replaceChildren(Z.part.note({ kind: 'error', text, act: retry }));
            show(storageNote, true);
          }
          throw e;
        }
      }
    })().finally(() => { s.saving = null; });
  }
  function setNote(s, note, actions = [], tag = '') {
    if (!alive(s)) return;
    s.note = note; say.textContent = note || s.warning || '';
    if (s.actionTag !== tag) {
      s.actionTag = tag;
      earControls.replaceChildren(...actions.map(([title, fn]) => btn(title, fn)));
    }
  }
  const subtitle = (start, end, text) => ({ start, end, text });
  const rowsToJson = (rows, idx = 2) => Z.fromCues(rows.filter(r => r?.[idx]).map(r => subtitle(r[0], r[1], r[idx])));
  function publish(s, spec, json, version) {
    if (!alive(s) || !json?.events?.length) return false;
    if (spec.kind !== 'asr' && !['de', 'tr'].includes(spec.lang) && !(json = onlySpoken(json)).events.length) return false;
    const old = s.texts.get(spec.id);
    if (old) {
      if (old.version === version) return true;
      old.version = version; old.value = json; old.lines = null; old.feed.n++;
    } else {
      const t = { lang: 'und', kind: '', url: '', ...spec, value: json, version };
      t.feed = { n: 1, json: () => t.value }; s.texts.set(t.id, t); updateTextPick(s);
    }
    return true;
  }
  const LOOKING = 'Altyazılar aranıyor…', whole = t => !t.forced && !t.commentary;
  const gotGerman = s => [...s.texts.values()].some(t => t.lang === 'de' && t.kind !== 'asr' && whole(t));
  async function addSubs(s, subs) {
    for (const part of subs) {
      if (!alive(s) || !SUB.test(part.file.name)) continue;
      if (part.file.size > 16 * 1024 * 1024) { message('Altyazı dosyası çok büyük.'); continue; }
      try {
        const lang = part.lang || fileLang(part.file.name), text = decodeSub(await part.file.arrayBuffer(), lang);
        if (/[\u0000-\u0008\u000e-\u001f\ufffd]/u.test(text))
          throw why('encoding');
        const json = Z.parseVtt(text);
        const id = 'dosya:' + (part.path || part.file.name);
        if (!publish(s, { id, lang, source: 'file', forced: part.forced, name: lang === 'und' ? 'Eklenen altyazı' : language(lang) + ' · dosya' }, json, {}))
          { if (alive(s)) message('Bu dosyada okunabilir altyazı bulunamadı.'); }
      } catch (e) { if (alive(s)) message(e.why === 'encoding' ? 'Altyazının yazı kodlaması okunamadı. Dosyayı UTF-8 olarak kaydedip yeniden seç.' : 'Altyazı okunamadı.'); }
    }
  }
  function restore(s, rec) {
    const complete = (rec?.done || 0) >= s.sec - .1, real = !rec?.from;
    if (rec?.lines?.length && real) {
      const trLang = Z.trLang ? Z.trLang(rec.trLang || 'tr') : (rec.trLang || 'tr');
      publish(s, { id: 'raf', lang: 'de', kind: rec.asr ? 'asr' : '', name: 'Kitaplıktan', partial: !!rec.asr && !complete }, rowsToJson(rec.lines), 1);
      if (rec.lines.every(r => !r[2] || r[3])) publish(s, { id: 'raf:' + trLang, lang: trLang, name: 'Kitaplıktan · ' + language(trLang) }, rowsToJson(rec.lines, 3), 1);
    }
    if (rec?.heard?.length && (!s.texts.has('raf') || !complete)) publish(s, { id: 'kulak:' + (rec.lang || 'de'), lang: rec.lang || 'de', kind: 'asr', name: 'Cihazın duydukları' }, Z.kinoWordTrack(rec.heard), 0);
  }
  const saveSpot = (s, force = false) => {
    if (!s?.id || !s.ready || s.seekingVoice) return;
    const now = Date.now();
    if (!force && now - s.spotAt < 10000) return;
    s.spotAt = now;
    const t = position(video.currentTime, s.sec);
    spots.set(s.id, t); send('spot', { id: s.id, t });
    if (force && shelf.includes(s.item)) paintFolder();
  };
  function release() {
    if (!m) return;
    const old = m; saveSpot(old, true);
    old.ear?.pause(); old.abort.abort(); m = null;
    old.stopMeta?.(); old.run?.stop();
    video.pause(); video.removeAttribute('src'); video.load();
    if (old.url) URL.revokeObjectURL(old.url);
    clearTimeout(hideTimer); clearTimeout(clickTimer);
  }
  function showStart() {
    picking++; release(); document.title = 'Sinema · Replik';
    show(meta, false); show(deck, false); show(start, true); show(formats, true); refreshPickHint();
    message(''); paintFolder(); paintRecent(); refreshRecent();
  }
  const ready = r => r.tr ? ` · ${Z.trLangName ? Z.trLangName(r.trLang || 'tr') : 'Türkçe'} %` + Math.round(100 * r.tr) : '';
  const byEpisode = new Intl.Collator('tr', { numeric: true, sensitivity: 'base' });
  function paintFolder() {
    const labels = new Map(recentRows.map(r => [r.id, r]));
    const known = new Map([...given].map(([id, item]) => [item, { label: labels.get(id), t: spots.get(id) || 0 }]));
    folderList.replaceChildren(h('h2', {}, 'Klasördeki filmler'), h('ul.list.kino-items', {}, ...shelf.map(item => {
      const r = known.get(item), label = r?.label, current = m?.item === item, sec = current ? m.sec : label?.sec;
      const status = current ? 'Açık' : r?.t ? stamp(r.t) + ' konumunda' : label ? 'Daha önce açıldı' : size(item.file.size);
      return h('li', {}, h('button.item.kino-item', { type: 'button', disabled: current, data: { chosen: current ? 'yes' : 'no' }, on: { click: () => openFilm(item) } },
        h('strong', {}, item.title), h('span.dim', {}, status + (label ? ready(label) : item.subs.length ? ' · Altyazısı var' : '')),
        sec && r?.t ? Z.part.prog(r.t / sec, status) : null));
    })));
    show(folderList, shelf.length > 0);
  }
  function paintRecent() {
    const rows = recentRows.filter(r => !shelf.includes(given.get(r.id)));
    const title = h('h2', {}, 'Son izlediklerin');
    const list = h('ul.kino-recent');
    const more = btn('Daha fazla göster', async () => {
      const previous = recentLimit;
      recentLimit += 12; await loadSpots(rows.slice(previous, recentLimit)); paintRecent();
      if (!m) recent.querySelectorAll('.kino-tile')[previous]?.focus();
    }, 'act.bare');
    for (const r of rows.slice(0, recentLimit)) {
      const t = spots.get(r.id) || 0, name = r.title || 'Adsız film';
      const pic = Z.part.cover({ icon: '', time: t ? stamp(t) + ' / ' + stamp(r.sec) : stamp(r.sec), p: r.sec ? t / r.sec : 0 });
      pic.setAttribute('aria-hidden', 'true'); pic.querySelector('svg')?.remove(); pic.prepend(h('b.kino-letter', {}, Array.from(name)[0].toLocaleUpperCase('tr')));
      list.append(h('li', {}, h('button.kino-tile', { type: 'button', on: { click() {
        wanted = r.id; refreshPickHint();
        if (given.has(r.id)) openFilm(given.get(r.id)); else pick();
      } } }, pic, h('strong', {}, name), t ? h('small', {}, stamp(t) + ' konumunda') : null)));
    }
    recent.replaceChildren(title, list, ...(rows.length > recentLimit ? [more] : []));
    show(recent, !m && rows.length > 0);
  }
  // Only familiar names are sampled; identical titles alone do not identify a film.
  async function recognise() {
    const films = shelf, seen = new Set(given.values());
    for (const item of films) {
      if (seen.has(item) || !recentRows.some(r => r.title === item.title && !given.has(r.id))) continue;
      const id = await identity(item.file).catch(() => '');
      if (films !== shelf) return;
      if (recentRows.some(r => r.id === id)) given.set(id, item);
    }
    if (m) { paintFolder(); return; }
    if (wanted && given.has(wanted)) openFilm(given.get(wanted)); else { paintFolder(); paintRecent(); }
  }
  function refreshPickHint() {
    const row = recentRows.find(r => r.id === wanted);
    const label = wanted ? Z.browserName + ' dosyayı saklayamaz. ' + (row ? '“' + row.title + '” dosyasını' : 'Film dosyasını') + ' yeniden seç.' :
      queuedSubs.length ? 'Altyazı hazır. Kullanmak için filmi seç.' : '';
    startHint.replaceChildren(label, ...(wanted ? [' ', btn('Başka film seç', pickNew, 'act.bare')] : []));
    show(startHint, !m && !!label);
  }
  async function loadSpots(rows) {
    await Promise.all(rows.map(async r => { spots.set(r.id, Number(await send('spot', { id: r.id })) || 0); }));
  }
  async function refreshRecent() {
    const run = ++refreshRun, response = await send('shelf'), rows = Array.isArray(response) ? response : response?.txs;
    if (run !== refreshRun) return;
    recentRows = (rows || []).filter(r => r.kind === 'file' && r.id);
    await loadSpots(recentRows.slice(0, recentLimit));
    if (run !== refreshRun) return;
    refreshPickHint(); paintRecent(); if (shelf.length) recognise();
  }
  function readHash() {
    try { wanted = decodeURIComponent(location.hash.slice(1)); } catch { wanted = ''; }
    if (!/^film:[0-9a-f]{64}$/i.test(wanted)) wanted = '';
    refreshRecent();
  }
  function chosen(input, folder = false) {
    const files = Array.from(input, fileRef);
    if (!files.length) return;
    const films = listFolder(files, !folder);
    if (!films.length) {
      if (files.every(x => SUB.test(x.file.name))) { chooseSubs(files); return; }
      message(files.some(x => BAD.test(x.file.name)) ? FORMATS : folder ? 'Bu klasörde oynatılabilir bir film ya da ses kaydı yok.' : FORMATS);
      return;
    }
    if (!folder && films.length === 1) { openFilm(films[0]); return; }
    shelf = films.sort((a, b) => byEpisode.compare(a.path, b.path)); showStart();
  }
  for (const [input, folder] of [[fileInput, false], [folderInput, true]]) input.addEventListener('change', () => {
    const files = Array.from(input.files || []); input.value = ''; chosen(files, folder);
  });
  function chooseSubs(files) {
    files = files.filter(x => SUB.test(x.file.name));
    if (!files.length) return;
    const s = m;
    if (s?.ready) addSubs(s, files).then(() => sourceStatus(s));
    else if (s) s.subs.push(...files);
    else { queuedSubs = files; message(''); refreshPickHint(); }
  }
  textInput.addEventListener('change', () => {
    const files = Array.from(textInput.files || [], fileRef); textInput.value = ''; chooseSubs(files);
  });
  async function dropped(entries) {
    const out = [];
    async function visit(e) {
      if (e.isFile) await new Promise(ok => e.file(file => { out.push({ file, path: e.fullPath || file.name }); ok(); }, ok));
      if (!e.isDirectory) return;
      const reader = e.createReader();
      for (;;) {
        const batch = await new Promise(ok => reader.readEntries(ok, () => ok([])));
        if (!batch.length) break;
        for (const child of batch) await visit(child);
      }
    }
    for (const e of entries) await visit(e);
    return out;
  }
  const hasFiles = e => Array.from(e.dataTransfer?.types || []).includes('Files');
  document.addEventListener('dragenter', e => { if (hasFiles(e)) { e.preventDefault(); dropDepth++; root.classList.add('kino-drop'); } });
  document.addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  document.addEventListener('dragleave', () => { if (--dropDepth <= 0) { dropDepth = 0; root.classList.remove('kino-drop'); } });
  document.addEventListener('drop', async e => {
    if (!hasFiles(e)) return;
    e.preventDefault(); dropDepth = 0; root.classList.remove('kino-drop');
    const id = ++picking, data = e.dataTransfer, files = Array.from(data.files || []);
    const entries = Array.from(data.items || [], i => i.webkitGetAsEntry?.()).filter(Boolean);
    if (!entries.some(x => x.isDirectory)) { chosen(files); return; }
    const gathered = await dropped(entries);
    if (picking === id) chosen(gathered, true);
  });

  const audioLang = s => {
    const ts = s.mkv ? s.mkv.tracks.filter(t => t.kind === 'audio') : nativeAudio();
    const t = s.mkv ? ts.find(t => t.id === s.run?.audio) || bestAudio(ts) : ts.find(t => t.native.enabled) || bestAudio(ts);
    return t?.lang || 'und';
  };
  function nativeAudio() {
    return Array.from(video.audioTracks || [], (t, i) => ({ native: t, id: i, lang: langOf(t.language), name: t.label, default: t.enabled, commentary: /commentary|kommentar/i.test(t.label || '') }));
  }
  function refreshVoices(s, first = false) {
    const ts = s.mkv ? s.mkv.tracks.filter(t => t.kind === 'audio') : nativeAudio();
    let selected = s.mkv ? s.run?.audio : ts.find(t => t.native.enabled)?.id;
    if (!s.mkv && (first || !s.initialVoice) && ts.length) {
      const best = bestAudio(ts);
      if (best && best.id !== selected) best.native.enabled = true;
      selected = best?.id; s.initialVoice = true;
    }
    voices.replaceChildren(...ts.map((t, i) => h('option', { value: String(t.id), disabled: t.can === false },
      (t.lang && t.lang !== 'und' ? language(t.lang) : 'Ses ' + (i + 1)) + (t.commentary ? ' · Yorum' : '') + (t.can === false ? ' · Desteklenmiyor' : ''))));
    voices.value = selected == null ? '' : String(selected);
    show(voicePick, ts.length > 1);
  }
  async function changeVoice(id) {
    const s = m;
    if (!s || voices.value === '' || s.seekingVoice) return;
    if (!s.mkv) {
      const list = nativeAudio();
      for (const t of list) if (t.id !== id && t.native.enabled) t.native.enabled = false;
      if (list[id]) list[id].native.enabled = true;
      return;
    }
    s.seekingVoice = true; voices.disabled = true;
    try { await s.run.voice(id); } catch { if (alive(s)) message('Bu ses parçası oynatılamadı.'); }
    finally { if (alive(s)) { s.seekingVoice = false; voices.disabled = false; refreshVoices(s); } }
  }
  for (const type of ['addtrack', 'removetrack']) video.audioTracks?.addEventListener(type, () => {
    if (m?.ready && !m.mkv) refreshVoices(m);
  });

  function renderEar(s, info, lang) {
    if (!alive(s)) return;
    const few = [...s.texts.values()].find(t => t.forced && t.lang === lang), version = info.version + (few ? ':' + few.id : '');
    if ((info.words.length || few) && s.heardVersion !== version) {
      s.heardVersion = version;
      publish(s, { id: 'kulak:' + lang, lang, kind: 'asr', name: few ? 'Cihazın duydukları ve filmdeki satırlar' : 'Cihazın duydukları' },
        Z.kinoBlend(Z.kinoWordTrack(info.words), few && (few.lines ||= Z.kino.units(few.value, false))), version);
    }
    const again = () => s.ear.start();
    const install = () => { s.installModel = true; again(); };
    const pct = Math.min(100, Math.floor(info.covered / s.sec * 100));
    const running = info.pending ? (info.eta ? `Bu bölüm henüz dinlenmedi · yaklaşık ${info.eta} sn.` :
      'Bu bölüm henüz dinlenmedi · sıradaki parçada.') : pct ? 'Cihaz dinliyor · %' + pct : 'Cihaz dinliyor…';
    if (info.state === 'running') setNote(s, running, [['Durdur', () => s.ear.pause()]], 'running');
    else if (info.state === 'paused' && !gotGerman(s)) setNote(s, 'Dinleme durdu · %' + pct, [['Sürdür', again]], 'paused');
    else if (info.state === 'error' && !gotGerman(s)) {
      const e = info.error, note = soundError(e) || (Z.regie.SAY[e.why] || Z.regie.SAY.failed).replace('%', language(lang));
      const acts = e.why === 'offline' ? [['Ses modelini indir', install]] :
        ['failed', 'app', 'model'].includes(e.why) ? [['Yeniden dene', again]] : [];
      setNote(s, note, acts, 'error:' + (e.why || 'failed'));
    } else if (info.state === 'done') setNote(s, info.words.length ? '' : NO_TEXT, [], 'done');
  }
  function startEar(s, lang) {
    if (!alive(s) || !s.ready || s.ear) return;
    const saved = s.rec?.lang === lang ? s.rec : null;
    let heard = -1, version = -1;
    s.ear = makeEar({ sec: s.sec, lang, from: saved?.done, words: saved?.heard,
      calm: async signal => { for (let n = 0; n < 20 && Z.kino.behind && !signal.aborted; n++) await new Promise(ok => setTimeout(ok, 200)); },
      open: async (_, signal) => {
        const status = await send('native', { lang });
        if (signal.aborted) return null;
        if (!status?.hear) throw why('app');
        const model = status.hear[lang];
        if (model !== 'installed' && model !== 'here' && !s.installModel) throw why(model === 'supported' || model === 'downloading' ? 'offline' : 'unsupported');
        if (!s.mkv) return Z.openSound(s.file, { lang });
        const choices = s.mkv.tracks.filter(t => t.kind === 'audio'), t = bestAudio(choices.filter(t => t.lang === lang)) ||
          (choices.find(t => t.id === s.run?.audio) || bestAudio(choices));
        if (!t) throw why('none');
        return s.mkv.sound(t.id);
      },
      listen: (sound, args) => Z.listen(sound, { ...args, say: detail => { if (detail && !s.ear.snapshot(false).pending) setNote(s, detail, [['Durdur', () => s.ear.pause()]], 'running'); } }),
      save: info => {
        if (!info.done && !info.words.length || info.done === heard && info.version === version) return;
        heard = info.done; version = info.version;
        return queueShelve(s, { id: s.id, kind: 'file', title: s.title, sec: s.sec, asr: 1, lang, heard: info.words, done: info.done });
      },
      update: info => renderEar(s, info, lang)
    });
    if (s.ear.snapshot().state === 'done') renderEar(s, s.ear.snapshot(), lang);
    else { if (video.currentTime > 0) s.ear.focus(video.currentTime); s.ear.start(); }
  }
  const knownVoice = s => s.rec?.lang && s.rec.lang !== 'und' ? s.rec.lang : audioLang(s) !== 'und' ? audioLang(s) : s.soundLang || 'und';
  function askLanguage(s) {
    const lang = knownVoice(s);
    if (lang !== 'und') startEar(s, lang);
    else setNote(s, 'Filmde ne konuşuluyor?', options.map(code => [language(code), () => startEar(s, code)]), 'language');
  }
  const soundError = e => ({
    big: 'Bu uzun ses dosyası parça parça okunamıyor. Daha kısa bir ses dosyası veya altyazı ekle.',
    codec: 'Cihaz bu sesi' + (e.codec ? ' (' + e.codec + ')' : '') + ' yazıya dökemiyor. Altyazı ekle ya da AAC sesli MP4 kullan.',
    broken: 'Ses okunamadı. Dosyanın tamamını yeniden kopyalamayı dene.',
    none: 'Bu dosyada okunabilir ses yok. Bir altyazı dosyası ekleyebilirsin.',
    format: 'Bu ses biçimi desteklenmiyor. Altyazı ekle ya da AAC sesli MP4 kullan.'
  })[e.why];
  function sourceStatus(s) {
    if (!s || !alive(s) || !s.ready) return;
    if (gotGerman(s)) { s.ear?.pause(); setNote(s, '', [], 'text'); return; }
    if (s.ear) return;
    const hasText = [...s.texts.values()].some(t => t.kind !== 'asr' && whole(t));
    const voices = s.mkv?.tracks.filter(t => t.kind === 'audio' && t.can !== false) || nativeAudio();
    const noGerman = voices.length && voices.every(t => t.lang !== 'de' && t.lang !== 'und');
    if (hasText) { setNote(s, noGerman ? 'Filmde Almanca ses parçası yok.' : '', [['Cihaz dinlesin', () => askLanguage(s)]], 'with-text'); return; }
    if (!s.loadedSources) return;
    if (noGerman) {
      setNote(s, 'Filmde Almanca ses parçası yok.', [['Cihaz bu dili dinlesin', () => askLanguage(s)]], 'other-audio');
      return;
    }
    if (s.mkv || audioLang(s) !== 'und' || s.rec?.lang && s.rec.lang !== 'und') { askLanguage(s); return; }
    if (s.sniff) return;
    setNote(s, 'Ses dili aranıyor…');
    s.sniff = Z.openSound(s.file, { probe: true }).then(sound => {
      if (!alive(s)) return;
      s.soundLang = langOf(sound.tracks.find(t => t.picked)?.lang);
      if (!gotGerman(s) && ![...s.texts.values()].some(t => t.kind !== 'asr' && whole(t))) askLanguage(s);
    }).catch(e => { if (alive(s) && !gotGerman(s)) setNote(s, soundError(e) || NO_TEXT, [], 'no-sound'); });
  }
  async function loadSources(s, subs) {
    const audio = s.mkv?.tracks.some(t => t.kind === 'audio'), inner = s.mkv || await Z.openText(s.file).catch(() => null);
    if (!alive(s)) return;
    const embedded = inner?.tracks.filter(t => t.kind === 'text' && t.can !== false) || [];
    const german = embedded.filter(t => t.lang === 'de' && !t.forced && !t.commentary);
    const take = async t => {
      const spec = { id: (s.mkv ? 'mkv:' : 'mp4:') + t.id, lang: t.lang || 'und', name: (t.lang === 'und' ? 'Filmdeki altyazı' : language(t.lang) + ' · filmde') +
        (t.forced ? ' · Eksik' : t.commentary ? ' · Yorum' : ''), source: 'inside', forced: t.forced, commentary: t.commentary };
      const put = rows => {
        if (!alive(s)) return;
        publish(s, spec, rowsToJson(rows), rows.length);
        if (s.note === LOOKING && rows.length > 9 && !german.length) setNote(s, 'Filmdeki altyazı okunuyor…');
      };
      try {
        const rows = await inner.lines(t.id, { signal: s.abort.signal, on: put }), sec = Math.max(s.sec || 0, rows.at(-1)?.[1] || 0);
        put(rows);
        const got = s.texts.get(spec.id);
        if (got && !got.forced && sparse(rows.length, sec)) { got.forced = true; got.name += ' · Eksik'; updateTextPick(s); }
      } catch {}
    };
    await Promise.all([addSubs(s, subs), ...german.map(take)]);
    if (!alive(s)) return;
    if (gotGerman(s)) sourceStatus(s);
    for (const t of embedded.filter(t => !german.includes(t)).sort((a, b) => Number(!!(a.forced || a.commentary)) - Number(!!(b.forced || b.commentary)))) {
      if (!alive(s)) return;
      await take(t);
    }
    if (!alive(s)) return;
    s.loadedSources = true;
    if (s.mkv && !audio && !s.texts.size) setNote(s, NO_TEXT, [], 'no-sound');
    else sourceStatus(s);
  }
  function metadata(s) {
    return new Promise((resolve, reject) => {
      const end = e => {
        s.stopMeta = null; clearTimeout(timer); video.removeEventListener('loadedmetadata', load); video.removeEventListener('error', bad);
        if (e) reject(e); else resolve(video.duration);
      };
      const load = () => Number.isFinite(video.duration) && video.duration > 0 ? end() : end(why('format'));
      const bad = () => end(why(video.error?.code === 4 ? 'codec' : 'broken'));
      const timer = setTimeout(() => end(why('slow')), 15000);
      s.stopMeta = () => end(why('aborted'));
      video.addEventListener('loadedmetadata', load); video.addEventListener('error', bad);
      video.src = s.url;
    });
  }
  function failed(s, e) {
    if (!alive(s)) return;
    const note = e?.why === 'codec' ? (e.codec ? e.codec + ' kodlayıcısını' : 'Bu görüntü veya ses kodlayıcısını') +
      ' ' + Z.browserName + ' oynatamıyor. H.264 görüntü ve AAC ses içeren bir MP4 dene.' :
      e?.why === 'broken' ? 'Dosya eksik veya bozuk. Tam kopyasını yeniden seç.' :
      e?.name === 'QuotaExceededError' || e?.why === 'quota' ? 'Video arabelleğinde yer kalmadı. Filmi yeniden açmayı dene.' :
      e?.why === 'slow' ? Z.browserName + ' dosyayı zamanında açamadı. Dosyanın tamamının bu cihazda olduğunu kontrol et.' : FORMATS;
    showStart(); message(note);
  }
  async function openFilm(item) {
    const run = ++picking, expected = wanted, id = identity(item.file);
    id.catch(() => {});
    if (expected) {
      const found = await id.catch(() => '');
      if (run !== picking) return;
      if (found !== expected) {
        const row = recentRows.find(r => r.id === expected);
        message('“' + item.title + '” aynı film değil. ' + (row ? '“' + row.title + '”' : 'Önceki film') + ' dosyasını yeniden seç.',
          btn('Yeniden seç', pick));
        return;
      }
    }
    release(); message(''); show(start, false); show(formats, false); show(startHint, false); show(folderList, false); show(recent, false);
    show(meta, true); show(deck, true); show(resume, false); show(nextBar, false); show(storageNote, false); show(voicePick, false); show(pip, false);
    voices.disabled = false; box.classList.remove('kino-no-text');
    box.focus({ preventScroll: true });
    const s = m = { item, textId: 'auto', file: item.file, subs: [...item.subs, ...queuedSubs], title: item.title, abort: new AbortController(), texts: new Map(), id: '', sec: 0, ready: false, spotAt: Date.now(), note: '', warning: '', heardVersion: -1 };
    meta.querySelector('h1').textContent = meta.querySelector('h1').title = s.title; cover.querySelector('strong').textContent = s.title;
    screen.style.removeProperty('--kino-ratio');
    show(cover, AUDIO.test(s.file.name)); document.title = s.title; video.playbackRate = 1;
    updateTextPick(s); setNote(s, 'Dosya açılıyor…'); reveal(); sync();
    try {
      if (/\.mkv$/i.test(s.file.name)) {
        s.mkv = await Z.openMkv(s.file);
        if (!alive(s)) return;
        const list = s.mkv.tracks.filter(t => t.kind === 'audio');
        const audio = bestAudio(list);
        if (list.length && !audio) s.warning = 'Bu filmin ses biçimi desteklenmiyor. Görüntü sessiz oynatılacak.';
        s.run = s.mkv.play(video, { audio: audio?.id ?? null, onerror: e => failed(s, e), onskip: (to, from) => missing(s, to, from) });
        s.mkv.incomplete(s.abort.signal).then(partial => { if (partial) missing(s); }).catch(() => {});
        await s.run.ready; s.sec = s.mkv.sec;
      } else {
        s.url = URL.createObjectURL(s.file);
        s.sec = await metadata(s);
      }
      if (!alive(s)) return;
      show(cover, !video.videoWidth); sizePicture(); refreshVoices(s, true);
      if (!(s.sec > 0 && Number.isFinite(s.sec))) throw why('format');
      s.id = await id; given.set(s.id, item);
      if (!alive(s)) return;
      const [rec, saved] = await Promise.all([send('shelved', { id: s.id }), send('spot', { id: s.id })]);
      if (!alive(s)) return;
      s.rec = rec; s.ready = true;
      spots.set(s.id, Number(saved?.t ?? saved) || 0); paintFolder();
      const t = resumeAt(Number(saved?.t ?? saved), s.sec);
      if (t) {
        jump(t);
        const label = stamp(t) + ' konumundan devam edildi';
        resume.replaceChildren(h('span', {}, label), btn('Baştan', () => { if (alive(s)) { jump(0); show(resume, false); saveSpot(s, true); } }));
        show(resume, true);
      }
      wanted = ''; queuedSubs = [];
      if (!rec) queueShelve(s, { id: s.id, kind: 'file', title: s.title, sec: s.sec, heard: [] }).catch(() => {});
      restore(s, rec);
      setNote(s, LOOKING);
      loadSources(s, s.subs).catch(() => { if (alive(s)) setNote(s, NO_TEXT); });
      sync();
      video.play().catch(() => {});
    } catch (e) { failed(s, e); }
  }
  video.addEventListener('error', async () => {
    const s = m, code = video.error?.code;
    if (!s?.ready || s.mkv || s.stopMeta) return;
    if (code !== 3 || s.recovering) return failed(s, why(code === 4 ? 'codec' : 'broken'));
    const from = Math.max(video.currentTime, s.nativeSkip || 0), step = [5, 15, 45][s.nativeTries || 0], to = from + step;
    if (!step || to >= s.sec) return failed(s, why('broken'));
    s.nativeTries = (s.nativeTries || 0) + 1; s.recovering = true; s.nativeSkip = to;
    const rate = video.playbackRate, paused = video.paused;
    try {
      video.removeAttribute('src'); video.load();
      await metadata(s);
      if (!alive(s)) return;
      video.playbackRate = rate; video.currentTime = to; missing(s, to, from);
      if (!paused) video.play().catch(() => {});
    } catch (e) { failed(s, e); }
    finally { s.recovering = false; }
  });
  function jump(t) {
    if (!m?.sec || !Number.isFinite(t)) return;
    if (m.mkv && video.duration > 0 && video.duration < m.sec - .5 && t >= video.duration) missing(m, null, video.duration);
    try { video.currentTime = Math.min(m.sec, Math.max(0, t)); } catch {}
    sync();
  }
  function toggle() {
    if (!m?.ready) return;
    if (video.paused) video.play().catch(() => {}); else video.pause();
    reveal();
  }
  function sync() {
    const secs = m?.sec || 0, t = video.currentTime || 0, percent = n => Math.max(0, Math.min(100, n / (secs || 1) * 100)) + '%';
    const status = video.paused ? 'Oynat' : 'Duraklat', quiet = video.muted || !video.volume, volumeLabel = quiet ? 'Sesi aç' : 'Sesi kapat';
    if (play.getAttribute('aria-label') !== status || !play.firstElementChild) {
      play.setAttribute('aria-label', status); play.title = status; play.replaceChildren(Z.icon(video.paused ? 'play' : 'pause'));
    }
    if (mute.getAttribute('aria-label') !== volumeLabel || !mute.firstElementChild) {
      mute.setAttribute('aria-label', volumeLabel); mute.title = volumeLabel; mute.setAttribute('aria-pressed', String(quiet));
      mute.replaceChildren(Z.icon('speak'), quiet ? '×' : '');
    }
    seek.disabled = !secs; seek.max = secs || 1; seek.value = t;
    seek.setAttribute('aria-valuetext', stamp(t) + ' / ' + stamp(secs));
    fill.style.setProperty('--at', percent(t)); fill.style.setProperty('--buf', percent(video.buffered.length ? video.buffered.end(video.buffered.length - 1) : 0));
    volume.value = quiet ? 0 : video.volume;
    const rate = String(video.playbackRate);
    if (Array.from(rates.select.options).some(o => o.value === rate)) rates.select.value = rate;
    time.textContent = stamp(t) + ' / ' + stamp(secs);
  }
  function reveal() {
    clearTimeout(hideTimer); screen.classList.remove('kino-quiet');
    if (!video.paused && (document.fullscreenElement || document.webkitFullscreenElement) === screen) hideTimer = setTimeout(() => {
      if (!video.paused && !controls.contains(document.activeElement)) screen.classList.add('kino-quiet');
    }, 2500);
  }
  function changeVolume(v) { try { video.volume = Math.min(1, Math.max(0, v)); video.muted = video.volume === 0; } catch {} }
  function flipMute() {
    if (!video.volume) changeVolume(.5); else video.muted = !video.muted;
  }
  function peek(t) {
    const lines = filmLines(), line = lines[lineIndex(lines, t * 1000)];
    preview.replaceChildren(h('b', {}, stamp(t)), ...(line && t * 1000 < line.e ? [h('span', {}, line.t)] : []));
    show(preview, true);
  }
  seek.addEventListener('pointermove', e => {
    if (!m?.sec || e.pointerType === 'touch') return;
    const r = seek.getBoundingClientRect();
    peek(m.sec * Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)));
  });
  for (const ev of ['pointerleave', 'blur', 'pointercancel']) seek.addEventListener(ev, () => show(preview, false));
  seek.addEventListener('input', () => { const t = +seek.value; jump(t); peek(t); });
  volume.addEventListener('input', () => changeVolume(+volume.value));
  video.addEventListener('seeking', () => m?.ear?.focus(video.currentTime));
  for (const event of ['timeupdate', 'durationchange', 'progress', 'volumechange', 'ratechange', 'loadeddata', 'play', 'pause', 'seeked', 'ended']) video.addEventListener(event, () => {
    sync();
    if (event === 'pause' || event === 'ended') saveSpot(m, true);
    if (event === 'timeupdate' && !video.paused) saveSpot(m);
    if (event === 'loadeddata' || event === 'play') show(pip, pictureOK());
    if (event === 'ended') nextEpisode();
    if (event === 'play') show(nextBar, false);
    if (event === 'play' || event === 'pause') reveal();
  });
  for (const event of ['pointermove', 'pointerdown', 'focusin', 'focusout']) screen.addEventListener(event, reveal);
  let clickTimer;
  for (const el of [video, cover]) {
    el.addEventListener('click', e => {
      clearTimeout(clickTimer);
      if (e.detail <= 1) clickTimer = setTimeout(toggle, 230);
    });
    el.addEventListener('dblclick', () => { clearTimeout(clickTimer); fullscreen(); });
  }
  const pictureOK = () => !!video.videoWidth && (video.webkitSupportsPresentationMode?.('picture-in-picture') ||
    document.pictureInPictureEnabled && typeof video.requestPictureInPicture === 'function');
  function picture() {
    if (!pictureOK()) return;
    try {
      if (video.webkitSupportsPresentationMode?.('picture-in-picture'))
        video.webkitSetPresentationMode(video.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture');
      else (document.pictureInPictureElement ? document.exitPictureInPicture() : video.requestPictureInPicture()).catch(() => {});
    } catch {}
  }
  function nextEpisode() {
    const i = shelf.indexOf(m?.item), item = i < 0 ? null : shelf[i + 1];
    if (!item) return;
    nextBar.replaceChildren(h('span', {}, 'Sıradaki bölüm: ' + item.title), btn('Sonraki bölümü aç', () => openFilm(item), 'act.main'));
    show(nextBar, true);
  }
  function fullscreen() {
    if (!m?.ready) return;
    const fallback = () => {
      try { video.webkitEnterFullscreen(); } catch { message('Bu cihazda tam ekran açılamadı.'); }
    };
    try {
      const fs = document.fullscreenElement || document.webkitFullscreenElement;
      if (fs) (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => {});
      else if (screen.requestFullscreen || screen.webkitRequestFullscreen) (screen.requestFullscreen || screen.webkitRequestFullscreen).call(screen)?.catch?.(fallback);
      else fallback();
    } catch { fallback(); }
  }
  document.addEventListener('fullscreenchange', reveal);
  document.addEventListener('webkitfullscreenchange', reveal);
  window.addEventListener('keydown', e => {
    if (!m?.ready || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.isComposing) return;
    if (e.composedPath().some(el => el.matches?.('input, textarea, select, [contenteditable], button, a[href], [role="button"], #zeile-stage, #zeile-panel'))) return;
    switch (e.key.toLowerCase()) {
      case ' ': case 'k': toggle(); break;
      case 'arrowleft': jump(video.currentTime - 10); break;
      case 'arrowright': jump(video.currentTime + 10); break;
      case 'arrowup': changeVolume((video.muted ? 0 : video.volume) + .05); break;
      case 'arrowdown': changeVolume((video.muted ? 0 : video.volume) - .05); break;
      case 'f': fullscreen(); break;
      case 'm': flipMute(); break;
      default: return;
    }
    e.preventDefault(); reveal();
  });
  window.addEventListener('pagehide', e => {
    if (!e.persisted) release();
    else { saveSpot(m, true); m?.ear?.pause(); }
  });
  window.addEventListener('hashchange', readHash);
  readHash();
})(globalThis.Zeile ||= {});
