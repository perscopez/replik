/* Zeile: media identity extraction (any streaming/video page -> title, type, season, episode, TMDB/IMDb) and OpenSubtitles candidate ranking. */
(function (Z) {
  'use strict';

  const LANG3 = {
    deu: 'de', ger: 'de', de: 'de', deutsch: 'de', german: 'de',
    tur: 'tr', tr: 'tr', türkçe: 'tr', turkce: 'tr', turkish: 'tr',
    eng: 'en', en: 'en', english: 'en', englisch: 'en',
    fra: 'fr', fre: 'fr', fr: 'fr', french: 'fr', französisch: 'fr',
    spa: 'es', es: 'es', spanish: 'es', spanisch: 'es',
    ita: 'it', it: 'it', italian: 'it', italienisch: 'it',
    nld: 'nl', dut: 'nl', nl: 'nl', pol: 'pl', pl: 'pl',
    por: 'pt', pt: 'pt', pob: 'pt', rus: 'ru', ru: 'ru',
    ara: 'ar', ar: 'ar', jpn: 'ja', ja: 'ja', kor: 'ko', ko: 'ko',
    zho: 'zh', chi: 'zh', zh: 'zh', ces: 'cs', cze: 'cs', cs: 'cs',
    swe: 'sv', sv: 'sv', dan: 'da', da: 'da', nor: 'no', no: 'no',
    fin: 'fi', fi: 'fi', ell: 'el', gre: 'el', el: 'el', hun: 'hu', hu: 'hu', ron: 'ro', rum: 'ro', ro: 'ro'
  };
  const LANG_LABEL = { de: 'Deutsch', tr: 'Türkçe', en: 'English', fr: 'Français', es: 'Español', it: 'Italiano' };

  /** Climb past horizontal groups, keeping the last sibling position when the body itself is horizontal. */
  Z.under = function (box) {
    const body = box.ownerDocument.body;
    const row = el => { const c = getComputedStyle(el); return c.display.includes('flex') ? c.flexDirection.startsWith('row') : c.display.includes('grid') && c.gridTemplateColumns.trim().split(/\s+/).length > 1; };
    while (box !== body && box.parentElement && box.parentElement !== body && row(box.parentElement)) box = box.parentElement;
    const parent = box.parentElement;
    return box !== body && parent ? { parent, after: box, span: parent === body && getComputedStyle(body).display.includes('grid') } : null;
  };
  Z.placeUnder = function (host, loc) {
    if (!loc?.parent) return;
    host.style.gridColumn = loc.span ? '1 / -1' : '';
    if (host.parentNode !== loc.parent || (loc.after && loc.after.nextElementSibling !== host)) loc.after ? loc.after.after(host) : loc.parent.prepend(host);
  };

  /** Normalizes ISO-639-1/2 or language names to 2-letter codes. */
  Z.normLang = function (s) {
    const raw = String(s || '').trim().toLowerCase();
    if (!raw) return '';
    const base = raw.split(/[-_\s(]/)[0];
    return LANG3[raw] || LANG3[base] || (/^[a-z]{2}$/.test(base) ? base : '');
  };

  const SITE_SLOGAN = /\b(?:free\s+movies|movies?\s*(?:&|and)\s*tv|tv\s*shows?\s+online|watch\s+movies\s+(?:and|&)|watch\s+free\s+movies|no\s+login|streaming\s+api|stream\s+kostenlos\s+online|kostenlos\s+filme\s+und\s+serien)\b/i;

  /** True when a heading or og:title is just the streaming website's generic tagline/brand/404 instead of a movie or series name. */
  function isGenericTitle(raw, host) {
    const s = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!s || s.length < 2) return true;
    if (/^(?:404\b|page not found|not found|home|index|watch|player|embed|video|stream|loading\b|just a moment)/i.test(s)) return true;
    if (SITE_SLOGAN.test(s)) return true;
    if (/\b(?:player|embed|watch\s+online)\s*$/i.test(s) && s.split(/\s+/).length <= 3) return true;
    if (host) {
      const brand = host.replace(/^www\./i, '').split('.')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
      const compact = s.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (brand.length >= 3 && (compact === brand || compact === brand + 'player' || compact === brand + 'tv' || compact === brand + 'stream')) return true;
    }
    return false;
  }

  /** Strips streaming-site branding, quality tags and episode suffixes from a page title. */
  function cleanTitle(raw, host) {
    let s = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!s || SITE_SLOGAN.test(s)) return '';
    // Cut trailing site branding after pipe / em-dash / spaced hyphen when the right side looks like a site or watch suffix.
    s = s.replace(/\s+[|•·]\s+[^|•·]{2,60}$/g, '');
    s = s.replace(/\s+[-–—]\s+(?:ARD Mediathek|ZDFmediathek|ARTE|Vimeo|Watch\b.*|Online\b.*|Stream\b.*|Kostenlos\b.*|Ganzer Film.*|HD\b.*|Free\b.*)$/i, '');
    if (host) {
      const brand = host.replace(/^www\./i, '').split('.')[0].replace(/[^a-z0-9]/gi, '');
      if (brand.length >= 3) {
        const re = new RegExp(`\\s+[-–—|•·]\\s+(?:www\\.)?${brand}(?:\\.[a-z]{2,6})?(?:\\s+.*)?$`, 'i');
        s = s.replace(re, '');
      }
    }
    if (isGenericTitle(s, host)) return '';
    // Strip season/episode markers and anything after them.
    s = s.replace(/\s*(?:[-–—·:|,]\s*)?(?:Staffel|Season|S)\s*\d{1,2}\s*(?:[-–—·:|,/ ]\s*)?(?:Folge|Episode|Ep\.?|E|F)\s*\d{1,3}\b.*$/i, '');
    s = s.replace(/\s*(?:[-–—·:|,]\s*)?\bS\d{1,2}[EF]\d{1,3}\b.*$/i, '');
    s = s.replace(/\s*(?:[-–—·:|,]\s*)?\b\d{1,2}x\d{1,2}\b.*$/i, '');
    s = s.replace(/\s*(?:[-–—·:|,]\s*)?(?:Staffel|Season)\s*\d{1,2}\b.*$/i, '');
    // Strip common streaming noise words at the end, then trailing release year.
    s = s.replace(/\s+(?:kostenlos\s+)?(?:online\s+)?(?:streamen|schauen|ansehen|stream|ganzer\s+film|deutsch|german|sub|dub|hd|4k|1080p|720p|watch\s+free|free)(?:\s+(?:online|stream|deutsch|german|hd|kostenlos|schauen|streamen|free))*\s*$/gi, '');
    s = s.replace(/\s*(?:\(\s*(?:19|20)\d{2}\s*\)|\[\s*(?:19|20)\d{2}\s*\])\s*$/g, '');
    s = s.replace(/\s+(?:19[3-9]\d|20[0-3]\d)\s*$/, '');
    s = s.replace(/\s*[-–—:|·]+\s*$/, '').trim();
    return isGenericTitle(s, host) ? '' : s;
  }

  function extractYear(s) {
    const m = /\b(19[3-9]\d|20[0-3]\d)\b/.exec(String(s || ''));
    return m ? +m[1] : 0;
  }

  function extractSE(text) {
    const s = String(text || '');
    let m;
    if ((m = /\bS(\d{1,2})\s*[.\-_· ]?\s*[EF](\d{1,3})\b/i.exec(s))) return { s: +m[1], e: +m[2] };
    if ((m = /\b(?:staffel|season)\s*[-_/ ]?(\d{1,2})\s*(?:[-–—·:|,/ ]+\s*)?(?:folge|episode|ep\.?)\s*[-_/ ]?(\d{1,3})\b/i.exec(s))) return { s: +m[1], e: +m[2] };
    if ((m = /staffel(\d{1,2})folge(\d{1,3})\b/i.exec(s))) return { s: +m[1], e: +m[2] };
    if ((m = /\b(\d{1,2})x(\d{2,3})\b/i.exec(s))) return { s: +m[1], e: +m[2] };
    return null;
  }

  function parseUrl(href) {
    const out = { tmdb: '', imdb: '', type: '', season: 0, episode: 0, slug: '', host: '' };
    if (!href) return out;
    let u;
    try { u = new URL(href); } catch { return out; }
    out.host = u.hostname || '';
    const path = u.pathname + (u.hash && u.hash.startsWith('#/') ? u.hash.slice(1) : '');
    const full = path + u.search + u.hash;
    const im = /\b(tt\d{6,9})\b/i.exec(full);
    if (im) out.imdb = im[1].toLowerCase();

    // e.g. /watch/serie/game-of-thrones/1399 or /watch/film/inception/27205
    let m = /\/watch\/(serie|series|tv|show|film|movie)\/([^/?#]+)\/(\d{2,9})(?:\/|$)/i.exec(path);
    if (m) {
      out.type = /^(?:serie|series|tv|show)$/i.test(m[1]) ? 'series' : 'movie';
      try { out.slug = decodeURIComponent(m[2]); } catch { out.slug = m[2].replace(/%[0-9a-f]{2}/gi, ' '); }     // "%FC" from an old site
      out.slug = out.slug.replace(/[-_+]+/g, ' ').trim();
      out.tmdb = m[3];
    } else if ((m = /\/(tv|series|serie|show|movie|film)\/(?:tmdb\/)?(\d{2,9})(?:[-/](\d{1,2})[-/](\d{1,3}))?(?:\/|$)/i.exec(path))) {
      out.type = /^(?:tv|series|serie|show)$/i.test(m[1]) ? 'series' : 'movie';
      out.tmdb = m[2];
      if (m[3] && m[4]) { out.season = +m[3]; out.episode = +m[4]; }
    } else if (u.searchParams.get('tmdb') && /^\d{2,9}$/.test(u.searchParams.get('tmdb'))) {
      out.tmdb = u.searchParams.get('tmdb');
    } else if (u.searchParams.get('video_id') && /^\d{2,9}$/.test(u.searchParams.get('video_id')) && u.searchParams.get('tmdb')) {
      out.tmdb = u.searchParams.get('video_id');
    }

    if (!out.type) {
      if (/\/(?:serie|serien|series|serial|tv|staffel|episode|anime)\b/i.test(path)) out.type = 'series';
      else if (/\/(?:film|filme|movie|movies)\b/i.test(path)) out.type = 'movie';
    }

    const se = extractSE(path + u.search);
    if (se) { out.season = se.s; out.episode = se.e; out.type = 'series'; }
    else {
      const qs = +(u.searchParams.get('s') || u.searchParams.get('season') || u.searchParams.get('staffel') || 0);
      const qe = +(u.searchParams.get('e') || u.searchParams.get('episode') || u.searchParams.get('folge') || 0);
      if (qs > 0 && qe > 0) { out.season = qs; out.episode = qe; out.type = 'series'; }
    }
    return out;
  }

  /** Normalizes raw page clues into a structured media identity object. */
  Z.parseMedia = function (info = {}) {
    const u = parseUrl(info.url || '');
    const emb = info.embedUrl ? parseUrl(info.embedUrl) : null;
    const ld = info.jsonLd && typeof info.jsonLd === 'object' ? info.jsonLd : null;
    const ldType = String(ld && ld['@type'] || '');

    let imdb = u.imdb || (emb && emb.imdb) || '';
    if (!imdb && info.imdb && /^tt\d{6,9}$/i.test(String(info.imdb).trim())) imdb = String(info.imdb).trim().toLowerCase();
    if (!imdb && ld) {
      const m = /\b(tt\d{6,9})\b/i.exec(JSON.stringify(ld));
      if (m) imdb = m[1].toLowerCase();
    }

    let tmdb = (emb && emb.tmdb) || u.tmdb || '';
    if (!tmdb && info.tmdb && /^\d{2,9}$/.test(String(info.tmdb).trim())) tmdb = String(info.tmdb).trim();

    const bounded = (n, max) => Number.isInteger(+n) && +n > 0 && +n <= max ? +n : 0;
    let season = bounded(info.season, 99) || u.season || (emb && emb.season) || 0;
    let episode = bounded(info.episode, 999) || u.episode || (emb && emb.episode) || 0;
    if (!season || !episode) {
      for (const src of [info.playerTitle, info.title, info.ogTitle, info.h1]) {
        const se = extractSE(src);
        if (se) { season = se.s; episode = se.e; break; }
      }
    }
    season ||= bounded(info.activeSeason, 99) || bounded(ld && ld.seasonNumber, 99);
    episode ||= bounded(info.activeEpisode, 999) || bounded(ld && ld.episodeNumber, 999);
    if (!season) season = +(/(?:Staffel|Season)\s*(\d{1,2})\b/i.exec(info.playerTitle || '') || [])[1] || 0;

    let type = season && episode ? 'series' : ['series', 'movie'].includes(info.type) ? info.type : (emb && emb.type) || u.type || '';
    if (!type) {
      if (season > 0 && episode > 0) type = 'series';
      else if (/TVSeries|TVEpisode|TVSeason/i.test(ldType)) type = 'series';
      else if (/Movie/i.test(ldType)) type = 'movie';
      else if (info.typeHint === 'series' || info.typeHint === 'movie') type = info.typeHint;
      else if (/Staffel\s*\d+|Season\s*\d+/i.test((info.playerTitle || '') + ' ' + (info.title || ''))) type = 'series';
    }
    const host = u.host || (emb && emb.host) || '';
    const origTitle = cleanTitle(info.origTitle || (ld && (ld.partOfSeries && ld.partOfSeries.name || ld.alternateName || ld.name)) || '', host);
    const title = cleanTitle(info.h1, host) || cleanTitle(info.title, host) || cleanTitle(info.ogTitle, host) || cleanTitle(u.slug, host) || origTitle;
    const epTitle = String(info.epTitle || '').trim()
      || ((/^(?:Staffel|Season)\s*\d+\s*[·–—:-]\s*(.+)$/i.exec(String(info.playerTitle || '').trim()) || [])[1] || '').trim();
    const year = (+info.year > 1920 && +info.year < 2040 ? +info.year : 0)
      || extractYear(info.dateText) || extractYear(ld && ld.datePublished)
      || extractYear(info.title) || extractYear(info.h1) || 0;

    const seTag = type === 'series' && season > 0 && episode > 0 ? `s${season}e${episode}` : '';
    const slugKey = (origTitle || title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
    const key = imdb ? `imdb:${imdb}${seTag ? ':' + seTag : ''}`
      : tmdb ? `tmdb:${type || 'x'}:${tmdb}${seTag ? ':' + seTag : ''}`
      : slugKey ? `title:${slugKey}${year ? '-' + year : ''}${seTag ? ':' + seTag : ''}` : '';

    return {
      title,
      origTitle: origTitle && origTitle.toLowerCase() !== title.toLowerCase() ? origTitle : '',
      type,
      season,
      episode,
      epTitle,
      year,
      tmdb,
      imdb,
      poster: String(info.poster || '').trim(),
      url: String(info.url || '').trim(),
      key
    };
  };

  /** Merges metadata from top page, intermediate embed iframes and the player frame itself, keeping the richest IDs and title. */
  Z.mergeMeta = function (...list) {
    const items = list.filter(x => x && typeof x === 'object');
    if (!items.length) return Z.parseMedia({});
    const pick = f => { for (const x of items) if (x[f]) return x[f]; return ''; };
    const imdb = pick('imdb');
    const tmdb = pick('tmdb');
    const type = pick('type');
    let season = 0, episode = 0;
    for (const x of items) if (x.season > 0 && x.episode > 0) { season = x.season; episode = x.episode; break; }
    if (!season && !episode) {
      const partial = items.find(x => x.season > 0 || x.episode > 0);
      if (partial) ({ season, episode } = partial);
    }
    const title = pick('title');
    const origTitleRaw = pick('origTitle');
    const origTitle = origTitleRaw && origTitleRaw.toLowerCase() !== title.toLowerCase() ? origTitleRaw : '';
    const epTitle = pick('epTitle');
    const year = items.find(x => x.year > 1920)?.year || 0;
    const poster = pick('poster');
    const url = pick('url');
    const finalType = (season > 0 && episode > 0) ? 'series' : type;
    const seTag = finalType === 'series' && season > 0 && episode > 0 ? `s${season}e${episode}` : '';
    const slugKey = (origTitle || title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
    const key = imdb ? `imdb:${imdb}${seTag ? ':' + seTag : ''}`
      : tmdb ? `tmdb:${finalType || 'x'}:${tmdb}${seTag ? ':' + seTag : ''}`
      : slugKey ? `title:${slugKey}${year ? '-' + year : ''}${seTag ? ':' + seTag : ''}` : '';
    return { title, origTitle, type: finalType, season, episode, epTitle, year, tmdb, imdb, poster, url, key };
  };

  /** Parses a user's manual subtitle search query such as "Game of Thrones S1E3", "Dark Staffel 2 Folge 4" or "tt0944947 1 1". */
  Z.parseQuery = function (raw) {
    const s = String(raw || '').trim();
    if (!s) return Z.parseMedia({});
    const im = /\b(tt\d{6,9})\b/i.exec(s);
    let se = extractSE(s);
    if (!se && im) {
      const tail = s.slice(im.index + im[0].length).trim();
      const nums = /^[:/\s-]+(\d{1,2})[:/\s-]+(\d{1,3})\b/.exec(' ' + tail);
      if (nums) se = { s: +nums[1], e: +nums[2] };
    }
    const year = extractYear(s);
    const stripped = im ? '' : cleanTitle(s.replace(/\b(19[3-9]\d|20[0-3]\d)\b/g, ''));
    return Z.parseMedia({
      imdb: im ? im[1] : '',
      title: stripped,
      typeHint: se ? 'series' : '',
      activeSeason: se ? se.s : 0,
      activeEpisode: se ? se.e : 0,
      year
    });
  };

  /** Collects media clues from the live DOM of any streaming/video web page. */
  Z.collectMeta = function (doc, win) {
    if (!doc) return Z.parseMedia({});
    const href = (win && win.location && win.location.href) || (doc.location && doc.location.href) || '';
    const q = sel => { try { return doc.querySelector(sel); } catch { return null; } };
    const text = sel => { const el = q(sel); return el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : ''; };
    const metaContent = sel => { const el = q(sel); return el ? String(el.getAttribute('content') || '').trim() : ''; };

    // JSON-LD schema.org VideoObject / Movie / TVSeries / TVEpisode
    let jsonLd = null;
    for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
      let parsed = null;
      try { parsed = JSON.parse(s.textContent || 'null'); } catch { continue; }                       // one broken block says nothing about the next
      const list = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed['@graph']) ? parsed['@graph'] : [parsed]);
      const hit = list.find(x => x && typeof x === 'object' && /Movie|TVSeries|TVEpisode|TVSeason|VideoObject/i.test(String(x['@type'] || '')));
      if (hit) { jsonLd = hit; break; }
    }

    // Explicit IMDb / TMDB links or data attributes
    let imdb = '', tmdb = '';
    try {
      const imdbLink = q('a[href*="imdb.com/title/tt"]');
      if (imdbLink) { const m = /(tt\d{6,9})/i.exec(imdbLink.getAttribute('href') || ''); if (m) imdb = m[1].toLowerCase(); }
      const dImdb = q('[data-imdb], [data-imdb-id]');
      if (!imdb && dImdb) { const m = /(tt\d{6,9})/i.exec(dImdb.getAttribute('data-imdb') || dImdb.getAttribute('data-imdb-id') || ''); if (m) imdb = m[1].toLowerCase(); }
      const dTmdb = q('[data-tmdb], [data-tmdb-id]');
      if (dTmdb) { const v = (dTmdb.getAttribute('data-tmdb') || dTmdb.getAttribute('data-tmdb-id') || '').trim(); if (/^\d{2,9}$/.test(v)) tmdb = v; }
    } catch {}

    // Detail rows and active season/episode controls.
    let origTitle = '', dateText = '', activeSeason = 0, activeEpisode = 0, epTitle = '';
    try {
      for (const row of doc.querySelectorAll('.info-row, tr, li, .meta-row')) {
        const t = String(row.textContent || '').replace(/\s+/g, ' ').trim();
        if (!t || t.length > 160) continue;
        if (!origTitle && /^(?:Originaltitel|Original\s*Title)\s*:?\s*(.+)$/i.test(t)) {
          const val = row.querySelector('.info-value, td:last-child, span:last-child');
          origTitle = (val ? val.textContent : RegExp.$1).trim();
        } else if (!dateText && /^(?:Erstausstrahlung|Erscheinungsjahr|Release|Jahr|Veröffentlicht)\s*:?\s*(.+)$/i.test(t)) {
          dateText = t;
        }
      }
      const sBtn = q('[data-season].active, .season-btn.active, .seasons .active');
      if (sBtn) {
        const m = /(\d{1,2})/.exec(sBtn.getAttribute('data-season') || sBtn.textContent || '');
        if (m) activeSeason = +m[1];
      }
      const eCard = q('.episode-card.active, .episode.active, [data-episode].active');
      if (eCard) {
        const m = /(\d{1,3})/.exec(eCard.getAttribute('data-episode') || (eCard.querySelector('.episode-num') || {}).textContent || '');
        if (m) activeEpisode = +m[1];
        const et = eCard.querySelector('.episode-title');
        if (et) epTitle = String(et.textContent || '').trim();
      }
    } catch {}

    const playerTitle = text('.player-title, .episode-title-active');
    const h1 = text('main h1, .movie-title, .series-title, h1');
    const ogTitle = metaContent('meta[property="og:title"]') || metaContent('meta[name="twitter:title"]');
    const ogType = metaContent('meta[property="og:type"]');
    let poster = metaContent('meta[property="og:image"]') || '';
    if (!poster) {
      const bg = q('.movie-backdrop-img');
      if (bg) {
        const m = /url\(['"]?(https?:\/\/[^'")]+)['"]?\)/i.exec(bg.getAttribute('style') || '');
        if (m) poster = m[1];
      }
    }

    // A player iframe can carry a more precise movie or episode identifier than the page.
    let embedUrl = '';
    try {
      let bestArea = 0;
      for (const f of doc.querySelectorAll('iframe[src]')) {
        const src = f.getAttribute('src') || '';
        if (!/^https?:\/\//i.test(src)) continue;
        const r = f.getBoundingClientRect ? f.getBoundingClientRect() : { width: 0, height: 0 };
        const a = r.width * r.height;
        if (a > bestArea || (!embedUrl && /embed|movie|tv|serie|serial|watch|player/i.test(src))) {
          if (a > bestArea) bestArea = a;
          embedUrl = src;
        }
      }
    } catch {}

    return Z.parseMedia({
      url: href,
      embedUrl,
      title: doc.title || '',
      h1,
      ogTitle,
      playerTitle,
      origTitle,
      dateText,
      activeSeason,
      activeEpisode,
      epTitle,
      imdb,
      tmdb,
      poster,
      typeHint: /^video\.(tv_show|episode)$/i.test(ogType) ? 'series' : /^video\.movie$/i.test(ogType) ? 'movie' : '',
      jsonLd
    });
  };

  /** Formats a compact readable label for an external subtitle candidate. */
  function releaseLabel(s, lang) {
    const base = LANG_LABEL[lang] || lang.toUpperCase();
    const rel = String(s.movieReleaseName || s.subtitleFileName || '');
    const fmt = String(s.releaseFormat || '').trim()
      || (/\b(?:WEB-?DL|WEBRip|NF|Netflix|AMZN|DSNP)\b/i.test(rel) ? 'WEB'
        : /\b(?:BluRay|BDRip|BRRip)\b/i.test(rel) ? 'BluRay'
        : /\b(?:DVDRip|DVD)\b/i.test(rel) ? 'DVD'
        : /\b(?:HDTV|PDTV)\b/i.test(rel) ? 'HDTV' : '');
    const fps = s.fpsMilli ? (Math.round(s.fpsMilli / 10) / 100).toFixed(s.fpsMilli % 1000 === 0 ? 0 : 2) + ' fps' : '';
    const extra = [fmt, s.releaseOther && !/^\d+$/.test(s.releaseOther) ? s.releaseOther : '', fps].filter(Boolean);
    if (extra.length) return `${base} · ${extra.join(' · ')}`;
    const short = rel.replace(/\.(srt|vtt)$/i, '').slice(0, 28).trim();
    return short ? `${base} · ${short}` : base;
  }

  /** Ranks and normalizes OpenSubtitles (Stremio v3) subtitle entries into Zeile track objects. */
  Z.rankSubs = function (list, opts = {}) {
    if (!Array.isArray(list) || !list.length) return [];
    const seen = new Set();
    const byLang = new Map();
    const wantDur = Number.isFinite(opts.duration) && opts.duration > 60 ? opts.duration : 0;

    for (const s of list) {
      if (!s || typeof s.url !== 'string' || !/^https:\/\//i.test(s.url)) continue;
      const lang = Z.normLang(s.lang);
      if (!lang || seen.has(s.url)) continue;

      const rel = String(s.movieReleaseName || '');
      const fname = String(s.subtitleFileName || '');
      const both = `${rel} ${fname}`;
      // API lists occasionally include mislabeled files. Reject only an unambiguous
      // single-episode mismatch, not a multi-episode filename or one with no tag.
      let episodeMatch = false;
      if (opts.season && opts.episode) {
        const tags = [...both.matchAll(/\bS(\d{1,2})E(\d{1,3})(?!\d)/gi)];
        if (tags.length && new Set(tags.map(m => `${+m[1]}:${+m[2]}`)).size === 1
            && !/\bS\d{1,2}E\d{1,3}(?:[. -]*E|-)\d/i.test(both)
            && (+tags[0][1] !== opts.season || +tags[0][2] !== opts.episode)) continue;
        episodeMatch = tags.some(m => +m[1] === opts.season && +m[2] === opts.episode);
      }
      seen.add(s.url);
      let score = episodeMatch ? 18 : 0;
      if (/\b(?:WEB-?DL|WEBRip|Netflix\w*|NF|AMZN|DSNP|ATVP)\b/i.test(both)) score += 32;
      else if (/\b(?:BluRay|BDRip|BRRip)\b/i.test(both) || s.releaseFormat === 'BluRay') score += 28;
      else if (/\bRetail\b/i.test(both) || s.releaseOther === 'Retail') score += 22;
      else if (/\bHDTV\b/i.test(both) || s.releaseFormat === 'HDTV') score += 16;
      else if (/\bDVDRip\b/i.test(both) || s.releaseFormat === 'DVD') score += 12;
      if (/\b(?:CAM|HDTS|TS|TELESYNC|TC)\b/i.test(both)) score -= 40;
      if (/\b(?:HI|SDH|CC|Hörgesch)\b/i.test(both)) score -= 4;
      if (/\b(?:forced|subforced)\b/i.test(both)) score -= 50; // Forced subs only cover foreign signs/lines!
      if (lang === 'de') {
        const hasDe = /\b(?:german|deutsch|ger|deu)\b/i.test(both);
        const hasForeign = /(?:^|[._\-\s])(?:pt-?br|portuguese|spanish|esp|french|ita|italian|polish|russian|turkish)(?:[._\-\s]|$)/i.test(fname);
        if (hasDe) score += 12;
        if (hasForeign && !hasDe) score -= 80;
      }

      // Most web streams (Byse, Filemoon, Streamtape, Netflix/BluRay rips) run at 23.976/24 fps; PAL DVD is 25 fps (~4.2% shorter).
      const fps = Number(s.fpsMilli) || 0;
      if (fps >= 23900 && fps <= 24050) score += 14;
      else if (fps >= 24900 && fps <= 25100) score += (wantDur && wantDur < 3570 && /DVD|PAL/i.test(both)) ? 10 : 2;
      if (s.g && +s.g >= 5) score += Math.min(10, Math.log2(+s.g + 1) * 2);

      const item = {
        lang,
        kind: '',
        name: releaseLabel(s, lang),
        id: 'ext:' + (s.id || s.url),
        url: s.url,
        ext: true,
        fps: fps || 0,
        release: (rel || fname).slice(0, 80),
        score
      };
      if (!byLang.has(lang)) byLang.set(lang, []);
      byLang.get(lang).push(item);
    }

    const out = [];
    const pushLang = (lang, limit) => {
      const arr = byLang.get(lang);
      if (!arr) return;
      arr.sort((a, b) => b.score - a.score);
      // Avoid duplicate identical labels by numbering duplicates cleanly.
      const counts = {};
      for (const x of arr.slice(0, limit)) {
        counts[x.name] = (counts[x.name] || 0) + 1;
        const name = counts[x.name] > 1 ? `${x.name} #${counts[x.name]}` : x.name;
        out.push({ lang: x.lang, kind: '', name, id: x.id, url: x.url, ext: true, fps: x.fps, release: x.release });
      }
    };
    pushLang('de', 12);
    pushLang('tr', 4);
    pushLang('en', 4);
    for (const lang of byLang.keys()) {
      if (lang === 'de' || lang === 'tr' || lang === 'en') continue;
      pushLang(lang, 1);
    }
    return out;
  };

  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
