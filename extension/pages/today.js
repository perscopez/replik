/* Replik: Bugün — tonight's programme, resume card, unified day rhythm, recent scenes & videos. */
(function (Z) {
  'use strict';
  const h = Z.h;
  const DAY = new Intl.DateTimeFormat('tr', { weekday: 'long', day: 'numeric', month: 'long' });
  const SHORT = new Intl.DateTimeFormat('tr', { day: 'numeric', month: 'short' });
  const WD = new Intl.DateTimeFormat('tr', { weekday: 'short' });
  const half = v => v.pos > 30 && v.pos < v.sec - 20;
  const tube = v => /^[\w-]{11}$/.test(String(v.id || ''));
  const remoteLink = v => tube(v) ? `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}` + (half(v) ? `&t=${Math.floor(v.pos)}s` : '') : v.url;
  const link = (v, shelf) => {
    if (!shelf) return { href: remoteLink(v), target: '_blank', rel: 'noopener noreferrer' };
    const r = Z.shelfMatch(shelf, { ...v, url: v.url || remoteLink(v) });
    return { href: r ? Z.okuLink(r.id) : '#kitaplik', title: r ? 'Kayıtlı metni oku' : 'Video için internet gerekir', offline: !r };
  };
  const usableShot = x => x && (navigator.onLine !== false || !/^https?:/i.test(x));
  const shots = (v, pic, real) => [pic, v.poster, ...(tube(v) ? (real ? Z.frames(v.id, v.pos, v.sec) : [Z.frame(v.id, 'hq720'), Z.frame(v.id, 'mqdefault')]) : [])];
  const known = v => [v.cov ? `%${v.cov} tanıdık` : '', v.fresh ? `${v.fresh} yeni` : ''].filter(Boolean);
  const fmtMin = sec => { const m = Z.minutes(sec); return m >= 1 ? `${m} dk` : sec > 0 ? '<1 dk' : '0 dk'; };

  /** Last n days normalized to [{day, l, n}], oldest → newest. Pure, tested in tests/. */
  Z.dayWindow = function (days, n) {
    const arr = Array.isArray(days) ? days : [];
    const slice = n > 0 ? arr.slice(-n) : arr.slice();
    return slice.map(d => ({
      day: String(d && d.day || ''),
      l: Math.max(0, Number(d && d.l) || 0),
      n: Math.max(0, Number(d && d.n) || 0)
    }));
  };

  /** Bar geometry on one baseline with goal hairline. Pure, tested in tests/. */
  Z.dayScale = function (days, goal) {
    const list = Z.dayWindow(days, days ? days.length : 0);
    const g = Math.max(1, Number(goal) || 20);
    const maxSec = list.reduce((m, d) => Math.max(m, d.l), 0);
    const maxMin = Math.max(g, maxSec / 60, 1) * 1.12;
    const goalPct = Math.max(0, Math.min(100, g / maxMin * 100));
    const totalSec = list.reduce((s, d) => s + d.l, 0);
    const bars = list.map((d, i) => {
      const min = d.l / 60;
      const heightPct = d.l > 0 ? Math.max(5, Math.min(100, min / maxMin * 100)) : 0;
      return {
        day: d.day,
        sec: d.l,
        min,
        words: d.n,
        heightPct,
        isToday: i === list.length - 1,
        hitGoal: min >= g
      };
    });
    return { goal: g, maxMin, goalPct, totalSec, bars };
  };

  /** Clean split resume card: pure 16:9 picture (time + progress only) + solid-ground programme info. */
  function resumeCard(v, pic, shelf) {
    const to = link(v, shelf);
    const linkAttrs = to.target ? { href: to.href, target: to.target, rel: to.rel } : { href: to.href };
    const list = shots(v, pic, true);
    const img = Z.picture(list);
    const pct = v.sec > 0 ? Math.max(0, Math.min(1, (v.pos || 0) / v.sec)) : 0;
    const timeText = v.pos > 0 ? Z.clock(v.pos) : (v.sec > 0 ? Z.clock(v.sec) : '');
    const btnLabel = shelf
      ? (to.offline ? 'Kitaplığa git' : 'Kayıtlı metni oku')
      : half(v) ? `Devam et · ${Z.clock(v.pos)}`
      : v.pos > 0 ? 'Yeniden izle' : 'İzlemeye başla';
    const meta = [v.channel, ...known(v)].filter(Boolean).join(' · ');

    const picBox = h('a.res-pic' + (img ? '' : '.plain'), { ...linkAttrs, tabIndex: -1, 'aria-hidden': 'true' },
      Z.icon('film', 30),
      img,
      timeText ? h('small.res-time', null, timeText) : null,
      pct > 0 ? h('i.res-prog', { style: { width: pct * 100 + '%' } }) : null);

    const body = h('div.res-body', null,
      h('div.res-top', null,
        v.de && v.title ? h('p.res-title', { lang: 'de' }, v.title) : null,
        meta ? h('p.res-meta', null, meta) : null),
      v.de
        ? h('div.res-quote', null,
            h('p.res-de', { lang: 'de' }, '„' + v.de + '“'),
            v.trl ? h('p.res-tr', { lang: 'tr' }, v.trl) : null)
        : h('p.res-de.res-only', { lang: 'de' }, v.title || 'Son izlediğin video'),
      h('div.res-foot', null,
        h('a.act.main', linkAttrs, Z.icon(shelf && !to.offline ? 'book' : 'play', 15), btnLabel),
        shelf && to.offline ? h('span.res-note', null, 'Video için internet gerekir') : null));

    return h('article.resume', { 'aria-label': 'Kaldığın yerden devam et' }, picBox, body);
  }

  /** Unified day block: today's minutes & goal once, 7/30-day bars on one baseline with goal hairline. */
  function dayBlock(days7, month30, goal) {
    let range = '7';
    const wrap = h('section.panelcard.daybox', { 'aria-label': 'Dinleme ritmi' });
    const today = days7[days7.length - 1] || { day: '', l: 0, n: 0 };
    const todayMin = Z.minutes(today.l);
    const todayText = todayMin >= 1 ? `${todayMin} dk` : today.l > 0 ? '<1 dk' : '0 dk';

    const tabs = Z.part.tabs({
      items: [['7', '7 gün'], ['30', '30 gün']],
      value: range,
      label: 'Gün aralığı',
      small: true,
      on: v => { range = v; draw(); }
    });

    const sumEl = h('p.day-sub');
    const chartSlot = h('div.day-chart-slot');
    const readEl = h('span.day-read', { 'aria-live': 'polite' });
    const footEl = h('div.day-foot');

    const top = h('div.day-top', null,
      h('div.day-now', null,
        h('div.day-val', null,
          h('strong', null, todayText),
          h('span', null, `/ ${goal} dk hedef`)),
        sumEl),
      tabs);

    function formatBarLabel(b) {
      const date = b.day ? new Date(b.day + 'T12:00') : null;
      const dayName = b.isToday ? 'Bugün' : (date && !isNaN(date) ? DAY.format(date) : b.day);
      const minStr = fmtMin(b.sec);
      return `${dayName}: ${minStr}${b.words ? ` · ${b.words} kelime` : ''}`;
    }

    function draw() {
      const raw = range === '7' ? Z.dayWindow(days7, 7) : Z.dayWindow(month30, 30);
      const sc = Z.dayScale(raw, goal);
      const totalMin = Z.minutes(sc.totalSec);
      sumEl.textContent = totalMin > 0
        ? `Son ${raw.length} günde ${totalMin} dk`
        : sc.totalSec > 0 ? `Son ${raw.length} günde <1 dk` : `Son ${raw.length} günde dinleme kaydı yok`;

      const defaultRead = `Hedef çizgisi: ${sc.goal} dk`;
      readEl.textContent = defaultRead;

      const showBar = b => { readEl.textContent = formatBarLabel(b); };
      const resetRead = () => { readEl.textContent = defaultRead; };

      const plot = h('div.day-plot', null,
        h('div.day-canvas', { style: { '--goal': (sc.goalPct / 100).toFixed(4) } },
          h('span.day-goal', { 'aria-hidden': 'true' }),
          h('div.day-bars' + (range === '30' ? '.is-30' : '.is-7'), { role: 'list', 'aria-label': `Son ${raw.length} gün dinleme süreleri` },
            sc.bars.map(b => {
              const label = formatBarLabel(b);
              const date = b.day ? new Date(b.day + 'T12:00') : null;
              const wd = b.isToday ? 'Bugün' : (date && !isNaN(date) ? WD.format(date) : '');
              const cls = (b.isToday ? '.is-now' : b.hitGoal ? '.is-hit' : b.sec > 0 ? '.is-some' : '.is-zero');
              return h('div.dbar-cell', { role: 'listitem' },
                h('button.dbar' + cls, {
                  type: 'button',
                  'aria-label': label,
                  title: label,
                  on: {
                    pointerenter: () => showBar(b),
                    pointerleave: resetRead,
                    focus: () => showBar(b),
                    blur: resetRead
                  }
                },
                h('span.dbar-track', { 'aria-hidden': 'true' },
                  h('i.dbar-col', { style: { height: b.sec > 0 ? b.heightPct.toFixed(1) + '%' : '2px' } })),
                range === '7' ? h('span.dbar-lbl', { 'aria-hidden': 'true' }, wd) : null));
            }))));

      chartSlot.replaceChildren(plot);

      const firstDate = raw[0] && raw[0].day ? new Date(raw[0].day + 'T12:00') : null;
      const startLabel = firstDate && !isNaN(firstDate) ? SHORT.format(firstDate) : '';
      footEl.replaceChildren(...[
        range === '30' && startLabel ? h('span.day-edge', null, startLabel) : null,
        readEl,
        range === '30' ? h('span.day-edge', null, 'Bugün') : null
      ].filter(Boolean));
    }

    draw();
    wrap.replaceChildren(top, chartSlot, footEl);
    return wrap;
  }

  /** First start: what Replik does, three ways to begin at once (one without the internet) and which step is still missing. */
  function welcomeStage(app, words) {
    const touch = matchMedia('(hover: none)').matches;
    const way = (title, text, act) => h('li.way', null, h('div', null, h('h3', null, title), h('p', null, text)), act);

    const step = (done, title, how) => {
      const li = h('li', null, h('span.step-mark', { role: 'img' }), h('div', null, h('b', null, title), h('p', null, how)));
      li.set = v => {
        li.classList.toggle('is-done', v);
        li.firstChild.setAttribute('aria-label', v ? 'Tamam' : 'Eksik');
        li.firstChild.replaceChildren(...v ? [Z.icon('check', 16)] : []);
      };
      li.set(done);
      return li;
    };
    const permit = step(true, 'YouTube izni', touch
      ? 'YouTube’u aç, adres çubuğundaki sayfa menüsünden Replik’i seç ve “Her Zaman İzin Ver”e dokun.'
      : 'YouTube’u aç, araç çubuğundaki Replik düğmesine bas ve “Her Zaman İzin Ver”i seç.');
    const steps = h('ol', null,
      step(true, 'Uzantı açık', ''),
      permit,
      step(words > 0, 'İlk kelimen', `Bir kelimeye ${touch ? 'dokun' : 'tıkla'}, sonra “Kelimelere ekle”.`));
    const side = h('div.welcome-steps', null, h('h3', null, 'Kurulum'), steps);

    const box = h('div.welcome', null,
      h('h2', null, `Almanca videoda, filmde ve metinde her kelimeye ${touch ? 'dokun' : 'tıkla'}: anlamını gör, cümlesiyle sakla.`),
      h('div.welcome-cols', null,
        h('ul.welcome-ways', { 'aria-label': 'Başlamak için üç yol' },
          way('Bir metin oku', ['İnternet gerekmez. ', h('a', { href: '#kitaplik' }, 'Kendi metnini de ekleyebilirsin.')],
            h('button.act.main', { type: 'button', on: { click: () => Z.openSample(app) } }, 'Örnek metni oku')),
          way('Bir video aç', 'YouTube’da Almanca kanallar ve belgeseller.', h('a.act', { href: '#kesfet' }, 'Videolara bak')),
          way('Kendi filmini aç', 'Film de altyazısı da cihazında kalır.', h('a.act', { href: 'kino.html' }, 'Sinema’yı aç'))),
        side));

    // the permission is asked about anew whenever the page is looked at again: it is given in another tab
    const check = async () => {
      let ok;
      try { ok = await browser.permissions.contains({ origins: ['https://www.youtube.com/*'] }); } catch (e) { permit.remove(); }
      if (ok !== undefined) permit.set(ok);
      side.hidden = ![...steps.children].some(li => !li.classList.contains('is-done'));
    };
    const back = () => {
      if (!box.isConnected) document.removeEventListener('visibilitychange', back);
      else if (!document.hidden) check();
    };
    document.addEventListener('visibilitychange', back);
    check();
    return box;
  }

  /** Watched video card built with shared Z.part.cover (16:9 picture, time, progress) + quiet remove button. */
  function videoCard(app, v, pic, onRemove, shelf) {
    const to = link(v, shelf);
    const linkAttrs = to.target ? { href: to.href, target: to.target, rel: to.rel, title: to.title || v.title } : { href: to.href, title: to.title || v.title };
    const list = shots(v, pic, false).filter(usableShot);
    const timeText = half(v) ? Z.clock(v.pos) : (v.sec > 0 ? Z.clock(v.sec) : '');
    const p = v.sec > 0 ? (v.pos || 0) / v.sec : 0;
    const cover = Z.part.cover({ src: list[0] || '', icon: 'film', time: timeText, p });

    if (list.length > 1) {
      const img = cover.querySelector('img');
      if (img) {
        const rest = list.slice(1);
        const swap = () => {
          if (rest.length) img.src = rest.shift();
          else img.remove();
        };
        img.onerror = swap;
        img.onload = () => { if (img.naturalWidth <= 120) swap(); };
      }
    }

    const meta = [v.channel, ...known(v)].filter(Boolean).join(' · ');
    return h('div.vid-card', null,
      h('a.vid-link', linkAttrs,
        cover,
        h('span.vid-title', { lang: 'de' }, v.title),
        meta ? h('span.vid-meta', null, meta) : null),
      h('button.vid-del', {
        type: 'button',
        title: 'Geçmişten kaldır',
        'aria-label': 'Geçmişten kaldır: ' + v.title,
        on: {
          click: async e => {
            e.preventDefault();
            e.stopPropagation();
            try {
              await app.send('removeVideo', { id: v.id });
              onRemove(v.id);
              app.toast('Video geçmişten kaldırıldı.');
            } catch (x) { app.fail(x); }
          }
        }
      }, Z.icon('close', 14)));
  }

  /** Horizontal row with Z.part.rail fading edges and desktop scroll buttons. */
  function sceneRail(title, moreHref, moreLabel, tiles) {
    const strip = Z.part.rail(h('div.strip', { role: 'group', 'aria-label': title }, tiles));
    const nudge = dir => () => strip.scrollBy({ left: dir * 560, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    return h('section', null,
      h('div.row1.cap2', null,
        h('h2.cap', null, title),
        h('span.sp'),
        h('div.strip-nav', null,
          h('button.act.bare.icon.small', { type: 'button', title: 'Sola kaydır', 'aria-label': 'Sola kaydır', on: { click: nudge(-1) } }, Z.icon('left', 16)),
          h('button.act.bare.icon.small', { type: 'button', title: 'Sağa kaydır', 'aria-label': 'Sağa kaydır', on: { click: nudge(1) } }, Z.icon('right', 16))),
        h('a.act.bare', { href: moreHref }, moreLabel)),
      strip);
  }

  Z.viewToday = async function (app, show) {
    const [t, words, quotes, shelf, news] = await Promise.all([app.count(), Z.send('words'), Z.send('quotes'), navigator.onLine === false ? Z.send('shelf').catch(() => []) : null, Z.send('news').catch(() => '')]);
    const last = words.filter(r => r.ex && r.ex.length).sort((a, b) => (b.at || 0) - (a.at || 0) || String(a.k).localeCompare(String(b.k))).slice(0, 12);
    const orderedQuotes = (quotes || []).slice().sort((a, b) => (b.at || 0) - (a.at || 0) || String(a.id || '').localeCompare(String(b.id || '')));
    const topQuotes = orderedQuotes.slice(0, 3);
    const pics = await Z.pictures([
      ...t.vids.map(v => 'pv:' + v.id),
      ...last.map(r => 'sc:' + r.k),
      ...topQuotes.map(q => 'qs:' + q.id)
    ]);

    const month = t.month || t.days;
    const total30 = month.reduce((s, d) => s + (d.l || 0), 0);
    let [first, ...rest] = t.vids;
    let all = false;

    const restSection = h('section');
    const grid = h('div.vid-grid');
    let moreBtn = null;
    const drawGrid = () => {
      if (!rest.length) { restSection.remove(); return; }
      grid.replaceChildren(...rest.slice(0, all ? rest.length : 4).map(v => videoCard(app, v, pics['pv:' + v.id], id => {
        rest = rest.filter(x => x.id !== id);
        drawGrid();
      }, shelf)));
      if (moreBtn) {
        if (all || rest.length <= 4) { moreBtn.remove(); moreBtn = null; }
        else moreBtn.textContent = `Hepsi (${rest.length})`;
      }
    };
    if (rest.length) {
      moreBtn = rest.length > 4 ? h('button.act.bare', { type: 'button', on: { click: () => { all = true; drawGrid(); } } }, `Hepsi (${rest.length})`) : null;
      drawGrid();
      restSection.replaceChildren(...[
        h('div.row1.cap2', null, h('h2.cap', null, 'Son izlediklerin'), h('span.sp'), moreBtn),
        grid
      ].filter(Boolean));
    }

    const dateStamp = DAY.format(new Date());
    const hasActivity = !!first || total30 > 0 || t.words > 0 || orderedQuotes.length > 0;
    const wgShow = !!(t.wg && (t.wg.ended || t.wg.problem || t.wg.missing > 0 || t.wg.waiting > 0));

    return {
      stale: show,
      nodes: [
        h('header.dayhead', null,
          h('h1', null, 'Bugün'),
          h('p.daydate', null, dateStamp)),
        news === 'due' ? Z.newsStrip() : null,
        first ? resumeCard(first, pics['pv:' + first.id], shelf) : welcomeStage(app, t.words),
        hasActivity ? dayBlock(t.days, month, t.goal) : null,
        last.length ? sceneRail('Son sahnelerin', '#kelimeler', 'Bütün kelimeler', last.map(r => Z.sceneTile(app, r, pics['sc:' + r.k], t.vids))) : null,
        topQuotes.length ? h('section', null,
          h('div.row1.cap2', null, h('h2.cap', null, 'Sahnelerden'), h('span.sp'), h('a.act.bare', { href: '#sahneler' }, `Hepsi (${orderedQuotes.length})`)),
          h('div.qgrid', null, topQuotes.map(q => Z.quoteCard(app, q, pics['qs:' + q.id], t.vids, { onChange: () => show(), shelf })))) : null,
        rest.length ? restSection : null,
        wgShow ? h('section.wg-slot', null, Z.gardenBox(app, t.wg, { added: t.added })) : null
      ].filter(Boolean)
    };
  };

  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
