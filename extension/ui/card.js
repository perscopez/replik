/* Replik: word card, shared by video overlays, web reader, popup and dashboard. All text enters as text nodes. */
(function (Z) {
  'use strict';
  const h = Z.h;
  const WIKI = { d: 'https://de.wiktionary.org/wiki/', t: 'https://tr.wiktionary.org/wiki/', e: 'https://en.wiktionary.org/wiki/' };
  function inkFor(cls) {
    if (!cls) return '';
    const g = Z.gender(cls);
    return g === 'm' || g === 'f' || g === 'n' ? '.ink-' + g : '';
  }

  /** Speaks text aloud and pulses .speaking on the triggering button while active. */
  let activeSpeech = null;
  function clearSpeech() {
    if (!activeSpeech) return;
    const { btn, u } = activeSpeech;
    activeSpeech = null;
    if (btn) btn.classList.remove('speaking');
    if (u) { u.onstart = u.onend = u.onerror = null; }
  }
  Z.speakFrom = function (btn, text, s) {
    if (!globalThis.speechSynthesis || !text) return false;
    clearSpeech();
    const u = Z.utterance(text, s);
    const mine = () => activeSpeech && activeSpeech.u === u;
    activeSpeech = { btn, u };
    u.onstart = () => { if (mine() && btn && btn.isConnected) btn.classList.add('speaking'); };
    u.onend = u.onerror = () => { if (mine()) clearSpeech(); };
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
    return true;
  };
  Z.stopSpeak = function (scope) {
    if (!activeSpeech) return;
    const b = activeSpeech.btn;
    if (scope && b && b.isConnected && !scope.contains(b)) return;
    clearSpeech();
    if (globalThis.speechSynthesis) speechSynthesis.cancel();
  };

  /** Toggles .can-up / .can-dn on a card .scroll element so overflow is visibly hinted. */
  Z.watchScroll = function (sc) {
    if (!sc) return { sync() {}, stop() {} };
    let raf = 0;
    const sync = () => {
      raf = 0;
      if (!sc.isConnected) return;
      sc.classList.toggle('can-up', sc.scrollTop > 2);
      sc.classList.toggle('can-dn', sc.scrollTop + sc.clientHeight < sc.scrollHeight - 2);
    };
    const poke = () => { if (!raf) raf = requestAnimationFrame(sync); };
    sc.addEventListener('scroll', poke, { passive: true });
    let ro = null;
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(poke);
      ro.observe(sc);
      for (const ch of sc.children) ro.observe(ch);
    }
    let mo = null;
    if (typeof MutationObserver === 'function') {
      mo = new MutationObserver(() => {
        if (ro) for (const ch of sc.children) ro.observe(ch);
        poke();
      });
      mo.observe(sc, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'open'] });
    }
    sync();
    poke();
    return {
      sync,
      stop() {
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        sc.removeEventListener('scroll', poke);
        if (ro) ro.disconnect();
        if (mo) mo.disconnect();
      }
    };
  };

  /** der / die / das always spelled out so colour is never the only cue */
  Z.title = function (w, cls, sich) {
    const g = Z.genders(cls);
    if (cls === 'n') return ['die ' + w, h('small', null, ' (çoğul)')];
    if (!g.length) return [(sich ? 'sich ' : '') + w];
    return [g.map((x, i) => [i ? '/' : null, h('span.g-' + x, null, Z.ARTICLE[x])]), ' ' + w];
  };

  /** the sentence with its word marked */
  Z.marked = function (x, tag = 'span') {
    const at = Z.spot(x);
    return h(tag, { lang: 'de' }, at ? [x.de.slice(0, at[0]), h('mark', null, x.de.slice(at[0], at[1])), x.de.slice(at[1])] : x.de);
  };

  /** The still a word was saved with, from the device's own storage; '' if there is none */
  Z.still = async function (key) {
    const k = 'sc:' + key, r = (await browser.storage.local.get(k).catch(() => ({})))[k];
    return r && r.p || '';
  };

  Z.formsLine = function (e, cls) {
    const c = cls[0], out = [];
    if (c === 'v' && e.v) {
      const [a, b, p] = e.v;
      if (a) out.push(a); if (b) out.push(b);
      if (p) out.push(e.aux?.length ? e.aux.map(x => x === 'sein' ? 'ist' : 'hat').join('/') + ' ' + p : p);
    } else if (c === 'n') {
      if (e.st && !cls.includes('f')) out.push((cls.includes('n', 1) ? `etwas ${e.w.slice(0, -1)}es` : `ein ${e.w.slice(0, -1)}er`));
      if (Z.genders(cls).length && (!e.st || e.pl)) out.push(e.pl && e.pl.length ? 'çoğulu: die ' + e.pl.slice(0, 2).join(' / die ') : 'çoğulu yok ya da nadir');
      if (e.gen && !Z.genders(cls).includes('f')) out.push('Genitiv: des ' + e.gen);
    } else if (c === 'a' && e.c && e.c[0]) out.push(e.c[0] + ' · am ' + String(e.c[1] || '').replace(/^am /, ''));
    return out.join(' · ');
  };

  function headForms(e, cls) {
    if (cls[0] === 'v') return Z.formsLine(e, cls);
    return e.pl && e.pl.length ? 'Çoğul: die ' + e.pl.slice(0, 2).join(' / die ') : '';
  }

  const fold = (label, ...kids) => Z.part ? Z.part.fold(label, {}, ...kids) : h('details.r-fold', null, h('summary', null, Z.icon('right', 16), label), h('div.r-in', null, kids));

  function explainWhy(why) {
    const w = String(why || '').trim();
    if (/^input$/i.test(w)) return 'Bu cümle analiz için çok kısa.';
    if (/^(?:empty|no_notes)$/i.test(w)) return 'Bu cümle için dilbilgisi notu bulunamadı.';
    if (/[çğıöşüÇĞİÖŞÜ]/.test(w)) return w;
    return 'Cümle yapısı açılamadı.';
  }

  /** On-demand offline German→Turkish grammar breakdown (uses deterministic rules in lib/grammar.js). */
  Z.makeExplain = function ({ getText, getTr, onChange, alive = () => true }) {
    let state = 'idle', open = false;
    const panel = h('div.explain-box', { hidden: true, role: 'region', 'aria-label': 'Cümle yapısı' });
    const btn = h('button.act.bare.explain-btn', {
      type: 'button',
      'aria-expanded': 'false',
      on: {
        click: async e => {
          e.stopPropagation();
          if (state === 'load') return;
          if (state === 'done') {
            open = !open;
            panel.hidden = !open;
            btn.setAttribute('aria-expanded', String(open));
            btn.classList.toggle('on', open);
            onChange && onChange();
            if (open) requestAnimationFrame(() => panel.isConnected && !panel.hidden && panel.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }));
            return;
          }
          if (state === 'err' && open) {
            state = 'idle'; open = false;
            panel.hidden = true;
            btn.setAttribute('aria-expanded', 'false');
            btn.classList.remove('on');
            onChange && onChange();
            return;
          }
          const text = String(getText ? getText() : '').trim();
          if (!text) return;
          state = 'load'; open = true;
          btn.disabled = true;
          btn.setAttribute('aria-expanded', 'true');
          btn.classList.add('on');
          panel.hidden = false;
          panel.replaceChildren(h('p.explain-note', { role: 'status' }, 'Cümle yapısı inceleniyor…'));
          onChange && onChange();
          try {
            const tr = String(getTr ? getTr() : '').trim();
            const r = await Z.send('explain', { text, tr }, 20000);
            if (!alive()) return;
            const notes = r && r.ok && Array.isArray(r.notes) ? r.notes.map(x => String(x || '').trim()).filter(Boolean).slice(0, 5) : [];
            if (notes.length) {
              state = 'done';
              panel.replaceChildren(
                h('div.explain-hd', null, Z.icon('list', 13), h('span', null, 'Cümle yapısı')),
                h('ul.explain-list', null, notes.map(n => {
                  const m = /^([^:]{2,24}):\s+(.+)$/.exec(n);
                  return h('li', { lang: 'tr' }, m ? [h('b', null, m[1] + ': '), m[2]] : n);
                })));
            } else {
              state = 'err';
              panel.replaceChildren(h('p.explain-note', { role: 'status' }, explainWhy(r && r.why)));
            }
          } catch (err) {
            if (!alive()) return;
            state = 'err';
            panel.replaceChildren(h('p.explain-note', { role: 'status' }, err && err.kind === 'gone' ? err.message : explainWhy('')));
          } finally {
            if (alive()) {
              btn.disabled = false;
              onChange && onChange();
              if (open) requestAnimationFrame(() => panel.isConnected && !panel.hidden && panel.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }));
            }
          }
        }
      }
    }, Z.icon('list', 14), h('span', null, 'Cümleyi açıkla'));
    return h('div.explain-wrap', null, btn, panel);
  };

  function wholes(list, d, act) {
    return h('section.bondline', null, h('h3', null, 'Birlikte'), h('ul.wholes', null, list.map(b => {
      const other = b.h && b.id !== d.id, tr = b.g || (other && Z.named(b, b.h) ? b.h[4] || '' : '');
      const kids = [h('span.wh-de', { lang: 'de' }, b.text), tr ? [' · ', h('span', { lang: 'tr' }, tr)] : null];
      return h('li', null, other ? h('button.act.bare.whole', { type: 'button', title: b.name + ' · Kartını aç', on: { click: ev => { ev.stopPropagation(); act.go(b); } } }, kids, Z.icon('right', 14)) : h('div', { title: b.name }, kids));
    })));
  }

  function meaningList(d, req, i = -1) {
    const { e, h: hd } = d, tr = e.tr || [], gloss = Z.gloss(req.form || '', hd);
    const phrase = (req.bonds || []).find(b => b.k === 'phrase' && b.g);
    const main = phrase?.g || tr[i] || (gloss !== hd[4] ? gloss : tr[0]) || '';
    return [main, [...new Set([gloss !== hd[4] && gloss, ...tr].filter(m => m && m !== main))]];
  }

  function meaning(d, req, i = -1, src = '', trLang = 'tr') {
    const [main, rest] = meaningList(d, req, i), en = d.e.en || [], def = (d.e.s || []).find(s => s.d);
    return [
      main ? h('p.tr', { lang: 'tr' }, main) : [
        h('p.caption', null, 'Türkçesi sözlükte yok'),
        en.length ? h('p.tr', { lang: 'en' }, en.join(' · ')) : def ? h('p.tr', { lang: 'de' }, def.d) : null
      ],
      trLang === 'en' && main && en.length ? h('p.more', { lang: 'en' }, 'İngilizce: ' + en.join(' · ')) : null,
      src ? h('p.caption', null, src) : null,
      rest.length ? h('p.more', { lang: 'tr' }, rest.join(' · ')) : null
    ].flat().filter(Boolean);
  }

  /** Surface forms alone cannot tell the case of an adjective (e.g. guten). */
  const formHint = (d, req) => d.h[1][0] === 'a' && /^(ge|da|ac)$/.test(req.code || '') ? '' : d.note;
  Z.cardFormHint = formHint;

  function body(d, req, act, settings, explainEl) {
    const { e, h: hd } = d, c = hd[1][0], el = [], bonds = req.bonds || [], en = e.en || [], [main] = meaningList(d, req);
    const met = [];
    const note = formHint(d, req);
    if (note) met.push(h('p', null, h('b', { lang: 'de' }, req.form || hd[0]), ' · ' + note));
    if (d.cas) met.push(h('p', null, h('b', { lang: 'de' }, d.cas.phrase), ' · ' + d.cas.label + (!d.demand && d.cas.note ? ' · ' + d.cas.note : '')));
    if (d.demand && !bonds.some(b => b.k === 'pattern')) met.push(h('p', null, h('b', { lang: 'de' }, d.demand.pat[0]), d.demand.pat[1] ? ' · ' + d.demand.pat[1] : ''));
    const forms = Z.formsLine(e, hd[1]);
    if (forms && forms !== headForms(e, hd[1])) el.push(h('p.more', { lang: 'de' }, forms));
    if (e.note) el.push(h('p.more', null, e.note));
    if (e.sep) el.push(h('p.more', null, 'Ayrılabilir fiil'));
    if (bonds.some(b => b.n)) el.push(h('ul', null, bonds.filter(b => b.n).map(b => h('li', null, h('b', { lang: 'de' }, b.text), h('i', null, b.n)))));
    if (e.made) el.push(h('p.more', null, 'Anlamı parçalarından okunuyor:'), h('div.chips', null, e.made.map(p => chip(p, act))));
    if (explainEl) el.push(explainEl);

    if (e.pat && e.pat.length) {
      const order = e.pat.map((p, i) => [p, i]).sort((a, b) => (b[1] === d.use) - (a[1] === d.use)).slice(0, 4);
      el.push(h('h3', null, 'Kalıbı ve hâli'), h('ul', null, order.map(([p, i]) => h(i === d.use ? 'li.on' : 'li', null, h('span', { lang: 'de' }, p[0]), p[1] ? h('i', { lang: 'tr' }, p[1]) : null))));
    }
    if (e.ox && e.ox.length) el.push(h('h3', null, 'Örnek cümle'), h('ul', null, e.ox.slice(0, 3).map(([a, b]) => h('li.ex-row', null,
      h('div', null, h('span', { lang: 'de' }, a), b ? h('i', { lang: 'tr' }, b) : null),
      h('button.act.bare.icon.mini-say', { type: 'button', title: 'Cümleyi dinle', 'aria-label': 'Cümleyi dinle', on: { click: ev => Z.speakFrom(ev.currentTarget, a, settings()) } }, Z.icon('speak', 14))))));
    if (req.parts && req.parts.length && !e.made) el.push(h('h3', null, 'Parçaları'), h('div.chips', null, req.parts.map(p => chip(p, act))));

    // Additional saved scenes from user's own history
    const savedEx = d.saved && Array.isArray(d.saved.ex) ? d.saved.ex : [];
    if (savedEx.length > 1) {
      el.push(fold('Kaydettiğin diğer sahneler',
        h('ul', null, savedEx.map(x => {
          const u = Z.exampleLink(x);
          return h('li', null, Z.marked(x), x.tr ? h('i', { lang: 'tr' }, x.tr) : null,
            u ? h('i', null, h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, (x.title || 'Sahneyi aç') + (x.t != null && /[?&]v=/.test(x.url || '') ? ' · ' + Z.clock(x.t) : ''))) : null);
        }))));
    }

    const deep = [];
    for (const s of e.s || []) {
      if (!s.d && !(s.x && s.x.length)) continue;
      deep.push(h('li', null, s.d ? h('span', { lang: 'de' }, s.d) : null, s.t && s.t.length ? h('i', { lang: 'tr' }, s.t.join(', ')) : null, (s.x || []).slice(0, 2).map(x => h('i', { lang: 'de' }, '„' + x.replace(/^[„"]|[“"]$/g, '') + '“'))));
    }
    if (e.xp && e.xp.length) for (const [x, n] of e.xp.slice(0, 5)) deep.push(h('li', null, h('span', { lang: 'de' }, x), n ? h('i', null, n) : null));
    if (deep.length || en.length && main) el.push(fold('Almanca açıklama ve örnekler', en.length && main ? h('p.more', { lang: 'en' }, 'İngilizce: ' + en.join(', ')) : null, h('ul', { style: { 'margin-top': '8px' } }, deep.slice(0, 8))));

    if (req.others && req.others.length) el.push(h('h3', null, 'Başka olasılıklar'), h('div.chips', null, req.others.map(o => chip(o, act))));
    const src = [...(e.q || '')].filter(q => Z.SOURCE[q]);
    if (src.length) el.push(h('p.src', null, 'Kaynak: ', src.map((q, i) => [i ? ', ' : '', WIKI[q] && c !== 'h' ? h('a', { href: WIKI[q] + encodeURIComponent(e.st || hd[0]), target: '_blank', rel: 'noopener noreferrer' }, Z.SOURCE[q]) : Z.SOURCE[q]])));
    return { met, more: el };
  }

  /** A saved word brings its scene back: the still, the sentence on it like a subtitle, and the way to that very second */
  async function scene(d, req, settings) {
    const r = d.saved, x = r && (r.ex.find(e => e.p) || r.ex.find(e => e.title));
    if (!x) return null;
    const now = req.ex && req.ex('');
    if (now && now.url === x.url && (x.url || now.title === x.title) && (now.t == null || x.t == null || Math.abs(now.t - x.t) < 10)) return null;
    const pic = x.p ? await Z.still(r.k) : '', url = Z.exampleLink(x), from = [x.title, x.t && /[?&]v=/.test(x.url || '') ? Z.clock(x.t) : ''].filter(Boolean).join(' · ');
    const sayScene = x.de ? h('button.act.bare.icon.sc-say', {
      type: 'button',
      title: 'Sahne cümlesini dinle',
      'aria-label': 'Sahne cümlesini dinle',
      on: {
        click: e => {
          e.preventDefault();
          e.stopPropagation();
          Z.speakFrom(e.currentTarget, x.de, settings ? settings() : Z.DEFAULTS);
        }
      }
    }, Z.icon('speak', 14)) : null;
    const source = url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, from || 'Sahneyi aç') : from || null;
    return h('div.scene', null, pic ? h('img', { src: pic, alt: '' }) : null,
      h('div.from', null, source, sayScene), Z.marked(x, 'span.cap'));
  }

  function heardAgain(d) {
    const r = d.saved, l = r && r.met && r.last;
    if (!l) return null;
    const url = l.url && Z.exampleLink(l), at = (l.title || 'son yer') + (l.t ? ', ' + Z.clock(l.t) : '');
    return h('p.again', null, h('b', null, `Kaydettiğinden beri ${r.met} kez daha duydun`), ' · son: ', url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, at) : at);
  }

  const chip = (o, act) => h('button.act.bare.chip', { type: 'button', on: { click: ev => { ev.stopPropagation(); act.go(o); } } }, h('span', { lang: 'de' }, Z.title(o.h[0], o.h[1])), o.h[4] ? h('em', null, ' ' + o.h[4].split(/[;,]/)[0]) : null);

  Z.makeCard = function ({ root, origin, bounds, settings, onClose, onChange, sheet = () => false }) {
    let el = null, on = null, at = null, seq = 0, again = null, byKey = false, scWatch = null, focusBack = null;

    function put() {
      if (on?.getBoundingClientRect) { if (on.isConnected) at = on.getBoundingClientRect(); } else at = on || at;
      if (!el || !at || el.classList.contains('inline-card')) return;
      const mode = sheet(), narrow = matchMedia('(max-width: 600px)').matches;
      const free = innerHeight - at.bottom - 10;
      const left = at.left - 16, right = innerWidth - at.right - 16;
      const aside = !!mode && matchMedia('(orientation: landscape) and (max-height: 520px)').matches && Math.max(left, right) >= 260;
      const dock = aside || (mode || narrow) && free >= 180;
      el.classList.toggle('sheet', !!dock);
      el.classList.toggle('aside', aside);
      el.classList.toggle('left', aside && left > right);
      if (dock) {
        el.style.removeProperty('left'); el.style.removeProperty('top'); el.style.removeProperty('max-height'); el.style.removeProperty('max-width');
        el.style.setProperty('--replik-free', Math.max(0, free) + 'px');
        el.style.setProperty('--replik-free-x', Math.max(left, right) + 'px');
      } else Z.place(el, at, origin?.() || { left: 0, top: 0 }, bounds?.() || { left: 0, top: 0, right: innerWidth, bottom: innerHeight });
      if (scWatch) scWatch.sync();
    }

    const closer = () => h('button.act.bare.icon', { type: 'button', title: 'Kapat', 'aria-label': 'Kapat', on: { click: () => api.close() } }, Z.icon('close', 18));
    const crumb = back => {
      if (!back) return null;
      const label = typeof back === 'object' && back.label ? back.label : 'Önceki kelime';
      const go = typeof back === 'function' ? back : back.go;
      return h('button.act.bare.crumb', { type: 'button', 'aria-label': `${label} kartına dön`, on: { click: () => go && go() } }, Z.icon('left', 16), h('span', { lang: 'de' }, label));
    };
    const top = (title, back, actions = [], meta = null) => h('div.top', null, crumb(back),
      h('div.top-head', null, h('h2.grow', { lang: 'de' }, title), ...actions, closer()), meta);
    const out = (label, url, form) => h('a', { href: url + encodeURIComponent(form), target: '_blank', rel: 'noopener noreferrer' }, label);
    const scroll = (...kids) => h('div.scroll', null, kids);
    const trLang = () => (Z.trLang ? Z.trLang(settings?.()) : 'tr');
    const trName = () => (Z.trLangName ? Z.trLangName(settings?.()) : 'Türkçe');
    const sentence = ex => ex?.de ? h('div.ex', null, Z.marked(ex, 'p'), ex.tr ? h('p', { lang: trLang() }, ex.tr) : null) : null;

    function unknown(req, back, my) {
      const act = { go: o => show({ id: o.id, form: o.h[0], ex: req.ex, pic: req.pic, i: -1 }, { label: req.form, go: () => show(req, back) }) };
      const parts = req.parts || [], options = h('div.nearby'), tools = h('div.unknown-tools');
      const form = (req.form || '').trim(), word = form.slice(0, 160);
      const ex = req.ex && req.ex(req.form);
      frame(top(form, back), scroll(
        h('p.tr', null, 'Sözlükte yok'),
        h('p.more', null, 'Özel ad ya da yazım farkı olabilir.'),
        parts.length ? [h('h3', null, 'Parçaları'), h('div.chips', null, parts.map(p => chip(p, act)))] : null,
        options, sentence(ex), tools,
        fold('Sözlük bağlantıları', h('p.src', null, out('DWDS', 'https://www.dwds.de/?q=', form), ' · ', out('Duden', 'https://www.duden.de/suchen/dudenonline/', form), ' · ', out('Vikisözlük', WIKI.d, form)))));
      if (!/\p{L}/u.test(word)) return;
      const base = word.replace(/[^\p{L}\p{M}ß’-]/gu, ''), prefix = base.slice(0, Math.min(8, base.length - 1));
      if (prefix.length >= 3) Z.send('search', { q: prefix, limit: 8 }).then(list => {
        if (my !== seq || !Array.isArray(list)) return;
        const found = list.filter(o => o.h[0].toLocaleLowerCase('de') !== base.toLocaleLowerCase('de') && o.h[0].toLocaleLowerCase('de').startsWith(prefix.toLocaleLowerCase('de'))).slice(0, 3);
        if (found.length) options.append(h('h3', null, 'Benzer kelimeler'), h('div.chips', null, found.map(o => chip(o, act))));
      }).catch(() => {});
      const toLang = trLang(), toName = trName();
      Z.send('canTranslate', { from: 'de', to: toLang }).then(r => {
        if (my !== seq || !r?.ok) return;
        const ans = h('p.more', { role: 'status', lang: toLang });
        const btn = h('button.act', { type: 'button', on: { click: async () => {
          btn.disabled = true;
          ans.textContent = 'Çevriliyor…';
          try {
            const r = await Z.send('translate', { from: 'de', to: toLang, lines: [{ h: 'word', t: word }] });
            ans.textContent = r.tr?.word || `${toName} çevrilemedi. Yeniden dene.`;
            if (r.tr?.word) btn.hidden = true;
          } catch { ans.textContent = `${toName} çevrilemedi. Yeniden dene.`; }
          finally { btn.disabled = false; }
        } } }, toLang === 'tr' ? 'Türkçesini cihazda çevir' : `${toName} çevir (cihazda)`);
        tools.replaceChildren(btn, ans);
      }).catch(() => {});
    }

    async function show(req, back) {
      const my = ++seq, ask = () => Z.send('entry', { id: req.id, code: req.code || '', form: req.form, text: req.text, i: req.i == null ? -1 : req.i, verbs: req.verbs });
      again = null;
      if (req.id == null) return unknown(req, back, my);
      const ex = req.ex && req.ex(req.form);
      frame(top(req.form || '', back), scroll(h('div.loading-lines', { role: 'status', 'aria-label': 'Kelime açılıyor' }, h('i'), h('i'), h('i')), sentence(ex), h('div.foot', null, h('button.act.main', { disabled: true }, 'Kelimelere ekle'))));
      let d;
      try { d = await ask(); }
      catch (e) {
        if (my === seq) {
          frame(top(req.form || '', back), scroll(h('div.err', { role: 'alert' },
            h('p', null, e.kind === 'gone' ? e.message : 'Kelime açılamadı. Yeniden deneyebilirsin.'),
            e.kind === 'gone' ? null : h('button.act', { type: 'button', on: { click: () => show(req, back) } }, 'Yeniden dene'))));
        }
        return;
      }
      if (my !== seq) return;
      const hd = d.h, act = { go: o => show({ id: o.id, code: o.code || '', form: o.code ? req.form : o.h[0], text: o.code ? req.text : null, i: o.code ? req.i : -1, verbs: req.verbs, ex: req.ex, pic: req.pic }, { label: hd[0] || req.form, go: () => show(req, back) }) };
      const fullWord = (d.e.rx === 2 ? 'sich ' : '') + Z.withArticle(hd[0], hd[1]);
      const speakBtn = h('button.act.bare.icon', { type: 'button', title: 'Dinle', 'aria-label': 'Dinle', on: { click: ev => Z.speakFrom(ev.currentTarget, fullWord, settings()) } }, Z.icon('speak', 19));
      const slowBtn = h('button.act.bare', {
        type: 'button',
        title: 'Yavaş dinle (0,7×)',
        'aria-label': 'Yavaş dinle (0,7×)',
        on: {
          click: ev => {
            const s = settings() || {};
            Z.speakFrom(ev.currentTarget, fullWord, { ...s, rate: Math.min(0.68, (s.rate || 0.9) * 0.72) });
          }
        }
      }, '0,7×');
      const copyBtn = h('button.act.bare.icon', { type: 'button', title: 'Kelimeyi kopyala', 'aria-label': 'Kelimeyi kopyala', on: { click: () => {
        navigator.clipboard && navigator.clipboard.writeText(fullWord).then(() => {
          copyBtn.classList.add('copied');
          copyBtn.replaceChildren(Z.icon('check', 16));
          setTimeout(() => { copyBtn.classList.remove('copied'); copyBtn.replaceChildren(Z.icon('copy', 16)); }, 1200);
        }).catch(() => {});
      } } }, Z.icon('copy', 16));

      const explainEl = ex && ex.de && ex.de.trim().split(/\s+/).length >= 3
        ? Z.makeExplain({ getText: () => ex.de, getTr: () => ex.tr || '', onChange: put, alive: () => my === seq })
        : null;
      const toLang = trLang();
      const details = body(d, req, act, settings, explainEl), meanings = d.e.tr || [], bonds = req.bonds || [];
      const sense = toLang === 'tr' && ex?.tr && Z.fit ? Z.fit(meanings, ex.tr) : -1;
      const src = (by = '') => by === 'ki' ? 'Cihazdaki modelin tahmini' : ex?.trAuto ? 'Cihaz çevirisine göre' : 'Türkçe cümleye göre';
      const senses = h('div.senses', null, meaning(d, req, sense, sense >= 0 ? src() : '', toLang));
      const extra = h('div'), forms = headForms(d.e, hd[1]), shown = h('div.foot-space', null, foot(d, req));
      frame(top(Z.title(hd[0], hd[1], d.e.rx === 2), back, [speakBtn],
        h('div.head-meta', null, h('p.caption', null, [Z.POS[hd[1][0]], d.e.ipa ? '[' + d.e.ipa + ']' : '', d.e.rx === 1 ? 'sich ile de' : ''].filter(Boolean).join(' · ')),
          forms ? h('p.head-forms', { lang: hd[1][0] === 'v' ? 'de' : 'tr' }, forms) : null)),
        scroll(senses, details.met.length ? h('div.met', null, details.met) : null, bonds.length ? wholes(bonds, d, act) : null,
          sentence(ex), shown, fold('Daha fazla', h('div.card-tools', null, slowBtn, copyBtn), ...details.more, heardAgain(d), extra)));
      scene(d, req, settings).then(was => { if (was && my === seq) extra.append(was); }).catch(() => {});

      if (toLang === 'fr') {
        Z.send('canTranslate', { from: 'de', to: 'fr' }).then(r => {
          if (my !== seq || !r?.ok) return;
          const out = h('p.more', { role: 'status', lang: 'fr' });
          const frBtn = h('button.act.bare.small', { type: 'button', style: { 'margin-top': '6px' }, on: { click: async () => {
            frBtn.disabled = true; out.textContent = 'Çevriliyor…';
            try {
              const res = await Z.send('translate', { from: 'de', to: 'fr', lines: [{ h: 'w', t: fullWord }] });
              out.textContent = res.tr?.w ? 'Fransızca: ' + res.tr.w : 'Fransızca çevrilemedi.';
              if (res.tr?.w) frBtn.hidden = true;
            } catch { out.textContent = 'Fransızca çevrilemedi.'; }
            finally { frBtn.disabled = false; put(); }
          } } }, 'Fransızca çevir');
          senses.append(frBtn, out); put();
        }).catch(() => {});
      }

      if (sense < 0 && req.i >= 0 && ex?.de && meanings.length > 1 && !d.e.made && !bonds.some(b => b.k === 'phrase' && b.g)) {
        Z.send('sense', { id: req.id, text: ex.de, tr: toLang === 'tr' ? (ex.tr || '') : '' }).then(r => {
          if (my === seq && meanings[r.i]) senses.replaceChildren(...meaning(d, req, r.i, src(r.by), toLang));
        }).catch(() => {});
      }
      again = async () => {
        const f = await ask().catch(() => null);
        if (f && my === seq && !shown.querySelector('input')) { shown.replaceChildren(foot(f, req)); put(); }
      };
    }

    function foot(d, req) {
      const box = h('div.foot');
      let wg = d.wg || {}, busy = '', err = '', was = d.s, typed = false, shot = '', addedEx = false;
      // the buttons are drawn anew with every answer: the keyboard keeps its place among them, and the answer is said once
      const run = (f, doing) => async () => {
        if (busy) return;
        const at = [...box.querySelectorAll('button')].indexOf(box.getRootNode().activeElement);
        busy = doing; err = ''; draw(); voice(doing);
        if (at >= 0) el?.focus({ preventScroll: true });
        try { await f(); } catch (e) { err = 'Olmadı: ' + e.message; }
        busy = ''; draw(); voice(box.querySelector('.say:not([role])')?.textContent || '');
        // a saved word may have redrawn the whole foot meanwhile, so the button is looked for in the card as it is now
        if (at >= 0 && el && root.activeElement === el) { const all = el.querySelectorAll('.foot button:not(:disabled)'); all[Math.min(at, all.length - 1)]?.focus({ preventScroll: true }); }
        if (onChange) onChange({ key: d.key, s: d.s });
      };
      const btn = (cls, label, f, doing, icon, title) => h('button.act' + cls.replace('.fit', ''), { type: 'button', title, on: { click: run(f, doing) } }, icon ? Z.icon(icon, 16) : null, label);
      const say = (...t) => h('span.say', null, t);
      const send = async () => { const r = await Z.send('send', { key: d.key }); wg = r.wg || wg; d.saved = r.rec || d.saved; d.s = 'saved'; };
      const save = async () => {
        const pic = req.pic ? req.pic() : '';
        was = d.s; d.saved = await Z.send('save', { id: d.id, ex: req.ex ? req.ex(req.form) : null, pic }); d.s = 'saved'; shot = pic;
        if (d.saved.tr) await send(); else typed = true;
      };
      const addExample = async () => {
        const pic = req.pic ? req.pic() : '', ex = req.ex ? req.ex(req.form) : null;
        if (!ex || !ex.de) return;
        d.saved = await Z.send('save', { id: d.id, ex, pic });
        shot = pic; addedEx = true;
      };
      const undo = async () => { const r = await Z.send('undo', { key: d.key }); if (r.left) { err = 'Bu kartı Wortgarten’da çalışmışsın; istersen oradan sil.'; return; } d.saved = null; shot = ''; d.s = was === 'saved' ? 'new' : was; };
      const know = v => async () => { await Z.send('known', { key: d.key, v }); d.s = v ? 'known' : d.garden && d.garden.level === 1 ? 'saved' : 'new'; };

      function field(r) {
        const i = h('input.in1', { type: 'text', lang: 'tr', value: r.made || '', placeholder: 'Türkçe anlamını yaz', 'aria-label': 'Türkçe anlamı', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', maxLength: 300 });
        const ok = run(async () => { const v = i.value.trim(); typed = true; if (!v) return; d.saved = await Z.send('patch', { key: d.key, p: { tr: v } }); await send(); }, 'Ekleniyor…');
        i.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ok(); } });
        if (typed) setTimeout(() => i.focus({ preventScroll: true }));
        return h('div.fill', null, r.made ? 'Anlamı parçalarından kuruldu. Düzelt ya da onayla:' : 'Türkçesi sözlükte yok. Yazınca Wortgarten’a eklenir:', h('div', null, i, h('button.act.main', { type: 'button', on: { click: ok } }, 'Ekle')));
      }
      function draw() {
        if (busy) return void box.replaceChildren(say(busy));
        const r = d.saved, t = r && Z.transfer(r, wg), kids = err ? [h('span.say.all', { role: 'alert' }, err)] : [];
        const curEx = req.ex && req.ex(req.form);
        const canAddEx = !!(r && curEx && curEx.de && !addedEx && !(r.ex || []).some(x => x.de === curEx.de));
        if (t) {
          const back = t.s === 'wait' || t.s === 'sent' && Date.now() - r.at < 6e5 ? btn('.fit.bare', 'Geri al', undo, 'Geri alınıyor…') : null;
          if (shot) kids.push(h('img.shot', { src: shot, alt: 'Sahnenin resmi de kaydedildi', title: 'Sahnenin resmi de kaydedildi' }));
          if (t.act === 'meaning') { kids.push(field(r)); if (back) kids.push(back); }
          else {
            kids.push(say(t.s === 'sent' || t.s === 'have' ? Z.icon('check', 16) : null, addedEx ? 'Yeni sahne eklendi' : t.s === 'wait' ? 'Eklendi · sırada' : t.s === 'sent' ? 'Eklendi' : t.text));
            if (canAddEx && (t.s === 'sent' || t.s === 'have')) kids.push(btn('.fit', '+ Bu sahneyi ekle', addExample, 'Ekleniyor…', null, 'Bu cümleyi de kelimenin örneklerine ekle'));
            if (t.act === 'again') kids.push(btn('.fit.main', 'Yeniden ekle', async () => { d.saved = await Z.send('again', { key: d.key }) || d.saved; await send(); }, 'Ekleniyor…'));
            else if (t.act === 'connect') kids.push(btn('.fit.main', t.cta || 'Bağlan', () => Z.send('home', { hash: 'ayarlar' }), 'Açılıyor…'));
            else if (t.act === 'retry') kids.push(btn('.fit', 'Yeniden dene', send, 'Ekleniyor…'));
            if (back) kids.push(back);
          }
        } else {
          if (d.garden) kids.push(say(h('b', null, 'Wortgarten’da var'), ' · ' + ({ 2: 'oturmuş', 1: 'öğreniliyor' }[d.garden.level] || 'henüz çalışılmadı'), h('small', { lang: 'tr' }, d.garden.meaning)));
          else kids.push(btn('.main', 'Kelimelere ekle', save, 'Ekleniyor…', 'plus', 'Wortgarten’a ekle'));
          const fit = d.garden ? '.fit' : '';
          kids.push(d.s === 'known' ? btn(fit + '.bare', 'Bilmiyorum', know(0), 'Bir saniye…', null, 'Yeni kelime olarak işaretle') : btn(fit + '.bare', 'Biliyorum', know(1), 'Bir saniye…', null, 'Bir daha “yeni” diye işaretleme'));
        }
        box.replaceChildren(...kids.filter(Boolean));
        put();
      }
      draw();
      return box;
    }

    // one quiet place that stays while the card is redrawn: VoiceOver only says a change in a place it already knows
    let voiceEl = null;
    function voice(text) {
      voiceEl ||= h('div', { role: 'status', style: { position: 'fixed', top: 0, width: '1px', height: '1px', overflow: 'hidden', 'clip-path': 'inset(50%)', 'white-space': 'nowrap' } });
      if (!voiceEl.isConnected) (root === document ? document.body : root).append(voiceEl);
      voiceEl.textContent = text;
    }

    function frame(...kids) {
      const fresh = !el, active = root.activeElement, refocus = byKey && (fresh || !!active && el.contains(active));
      if (scWatch) { scWatch.stop(); scWatch = null; }
      if (el) Z.stopSpeak(el);
      if (fresh) {
        el = h('div.card', { role: 'dialog', 'aria-label': 'Kelime kartı', tabIndex: -1 });
        for (const t of ['click', 'dblclick', 'mousedown', 'pointerdown', 'mouseup', 'wheel', 'touchstart', 'touchmove', 'touchend']) el.addEventListener(t, e => e.stopPropagation(), { passive: true });

        for (const t of ['keydown', 'keypress', 'keyup']) el.addEventListener(t, e => { if (e.key !== 'Escape' && e.composedPath()[0].tagName === 'INPUT') e.stopPropagation(); });
        // a card that lies over the page keeps Tab inside (Escape or Kapat leaves it); one that is part of the page does not
        el.addEventListener('keydown', e => {
          if (e.key !== 'Tab' || e.altKey && e.ctrlKey || el.matches('.inline-card, .box')) return;
          const all = [...el.querySelectorAll('button, a[href], summary, input, select, textarea, [tabindex="0"]')].filter(n => !n.disabled && n.getClientRects().length && !n.closest('details:not([open]) > :not(summary)'));
          const i = all.indexOf(root.activeElement), to = e.shiftKey ? i <= 0 && all.at(-1) : i === all.length - 1 && all[0];
          if (to) { e.preventDefault(); to.focus(); }
        });
        root.append(el);
        voice('');
        if (getComputedStyle(el).position === 'static') el.classList.add('inline-card');
        else pull(el);
      }
      el.replaceChildren(h('div.grab'), ...kids);
      const word = el.querySelector('h2')?.textContent;
      el.setAttribute('aria-label', word ? 'Kelime kartı: ' + word : 'Kelime kartı');
      scWatch = Z.watchScroll(el.querySelector('.scroll'));
      put();
      if (refocus) el.focus({ preventScroll: true });
    }

    function pull(el) {
      let from = null;
      const side = () => el.classList.contains('aside'), dir = () => el.classList.contains('left') ? -1 : 1, way = e => side() ? (e.clientX - from.x) * dir() : e.clientY - from.y;
      el.addEventListener('pointerdown', e => { if (!el.classList.contains('sheet') || !e.isPrimary || !e.target.closest('.top, .grab') || e.target.closest('button, a')) return; from = { x: e.clientX, y: e.clientY, t: e.timeStamp }; el.setPointerCapture(e.pointerId); });
      el.addEventListener('pointermove', e => { if (!from) return; const d = Math.max(0, way(e)); el.style.transition = 'none'; el.style.transform = side() ? `translateX(${d * dir()}px)` : `translateY(${d}px)`; });
      for (const t of ['pointerup', 'pointercancel']) el.addEventListener(t, e => {
        if (!from) return;
        const d = way(e), fast = Math.abs(d) > .5 * (e.timeStamp - from.t);
        from = null; el.style.transition = el.style.transform = '';
        if (t === 'pointerup' && (d > 90 || d > 24 && fast)) api.close();
      });
    }

    const api = {
      get isOpen() { return !!el; },
      get el() { return el; },
      open(req, where, keys) {
        const active = root.activeElement || document.activeElement;
        if (!el || !el.contains(active)) focusBack = where?.closest?.('button, a, input, [tabindex]') || active;
        on = where; byKey = !!keys || !!focusBack?.matches?.(':focus-visible'); return show(req, null);
      },
      place: put,
      refresh() { if (el && again) again(); },
      close() {
        seq++; again = null;
        if (scWatch) { scWatch.stop(); scWatch = null; }
        if (!el) return;
        Z.stopSpeak(el);
        const back = (byKey || el.contains(root.activeElement)) && focusBack?.isConnected ? focusBack : null;
        focusBack = on = at = null;
        el.remove(); el = null; byKey = false; onClose && onClose();
        if (back) back.focus({ preventScroll: true });
      }
    };
    return api;
  };

  /** word(line, index) → a word of the text the token is from; without it only the words of this line are known */
  Z.request = function (tok, heads, text, i, line, ex, pic, word) {
    const [first = [], ...rest] = tok.c, mk = ([id, code]) => ({ id, code, h: heads[id] });
    const here = l => { const own = (l.p.find(p => p[1] === i) || [])[0]; return (a, b) => a === own && line && line[b] ? text.slice(line[b].a, line[b].b) : '…'; };
    const v = [...new Set((line || []).filter(t => t.c[0] && heads[t.c[0][0]][1] === 'v').map(t => t.c[0][0]))];
    return {
      id: first[0], code: first[1], form: text.slice(tok.a, tok.b), text, i, verbs: v, ex, pic,
      others: rest.map(mk).filter(o => o.h && o.id !== first[0]), parts: (tok.z || []).map(id => ({ id, h: heads[id] })).filter(o => o.h && o.id !== first[0]),
      bonds: (tok.l || []).map(l => ({ k: l.k, t: l.t, name: Z.bondName(l), text: Z.bondText(l, word || here(l)), n: l.n || '', g: l.g || '', id: l.id, h: l.id != null && heads[l.id] || null }))
    };
  };

  Z.place = function (el, at, o, b) {
    const gap = 8, x0 = b.left + gap, x1 = b.right - gap, y0 = b.top + gap, y1 = b.bottom - gap;
    const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
    el.style.maxWidth = Math.max(0, x1 - x0) + 'px';
    const w = el.offsetWidth, cx = (at.left + at.right - w) / 2;
    const up = at.top - gap - y0, down = y1 - at.bottom - gap;
    const left = at.left - gap - x0, right = x1 - at.right - gap;
    const side = Math.max(up, down) < 356 && Math.max(left, right) >= w;
    const cap = Math.min(y1 - y0, side ? Infinity : Math.max(up, down));
    el.style.maxHeight = Math.max(0, cap) + 'px';
    const h = el.offsetHeight;
    const x = side ? right >= left ? at.right + gap : at.left - gap - w : cx;
    const y = side ? (at.top + at.bottom - h) / 2 : up > down ? at.top - gap - h : at.bottom + gap;
    el.style.left = clamp(x, x0, x1 - w) - o.left + 'px';
    el.style.top = clamp(y, y0, y1 - h) - o.top + 'px';
  };

  Z.doing = (label, main, f, icon) => h('button.act.small' + (main ? '.main' : ''), { type: 'button', on: { click: async e => { e.stopPropagation(); const b = e.currentTarget; b.disabled = true; try { await f(b); } catch { b.disabled = false; b.textContent = 'Olmadı, yeniden dene'; } } } }, icon ? Z.icon(icon, 15) : null, label);

  /** the two answers to a new word: quiet signs at the end of its row; the same signs stand with their words on the buttons above the list */
  const sign = (icon, word, label, f) => h('button.wdo', { type: 'button', title: label, 'aria-label': `${word}: ${label}`, on: { click: async e => {
    e.stopPropagation(); const b = e.currentTarget; b.disabled = true; b.classList.remove('bad');
    try { await f(b); } catch { b.disabled = false; b.classList.add('bad'); b.title = label + ': olmadı, yeniden dene'; b.setAttribute('aria-label', `${word}: ${b.title}`); }
  } } }, Z.icon(icon, 17));

  Z.wordRow = (x, { look, keep, where }) => h('div.word' + inkFor(x.h[1]), null,
    h('button.grow', { type: 'button', on: { click: e => look(x, e.currentTarget.getBoundingClientRect()) } }, h('b', { lang: 'de' }, Z.title(x.h[0], x.h[1])), h('span.d', null, Z.gloss('', x.h) || '')),
    x.n > 1 ? h('span.c', { title: `${where} ${x.n} kez` }, x.n + '×') : null,
    x.s === 'new' ? [sign('check', x.h[0], 'Biliyorum', () => Z.send('known', { key: Z.key(x.h[0], x.h[1]), v: 1 })), sign('bookmark', x.h[0], 'Kaydet', async b => {
      const at = b.closest('.word').getBoundingClientRect();
      await keep([x]); if (x.h[3] !== 't') await look(x, at);
    })] : null);

  Z.wordClass = function (tok, heads, state) {
    const id = tok.c[0] && tok.c[0][0], hd = id != null && heads[id];
    if (!hd) return tok.f === 'f' ? 'x known' : '';
    const s = Z.status(state, hd[0], hd[1], hd[2]), out = ['w'], g = tok.f !== 'n' && Z.gender(hd[1]);
    if (state.settings.gender && g) out.push(g);
    if (state.settings.sign && g) out.push({ m: 'r', f: 'e', n: 's' }[g]);
    if (s === 'new' && state.settings.markNew && !tok.f) out.push('new');
    if (s === 'saved') out.push('saved');
    if (tok.f === 'f' || s === 'known' && !tok.f && hd[1][0] !== 'e') out.push('known');
    return out.join(' ');
  };

  Z.hover = matchMedia('(any-hover: hover)').matches;
  const fmtRange = (k, v) => k === 'size' ? Math.round(v * 100) + '%' : String(Number(v).toFixed(2)).replace(/0$/, '').replace('.', ',') + '×';
  const FIELDS = [
    ['theme', 'sel', 'Görünüm', 'Replik sayfalarının renk tonu', { auto: 'Sistem', light: 'Açık', dark: 'Koyu' }],
    ['on', 'sw', 'Videolarda göster', 'YouTube’da, film ve dizi sitelerinde'],
    ['foreign', 'sw', 'Sesi Almanca olmasa da aç', 'Kapalıysa böyle videolarda önce sorar'],
    ['mend', 'sw', 'Altyazıyı yapay zekâyla düzelt', 'Noktasız otomatik altyazıya nokta ve büyük harf; kelimeler değişmez'],
    ['de', 'sel', 'Almanca satır', 'Kapalı kelimeler durunca ya da üzerine gelince açılır', { full: 'Tam', new: 'Yeniler', hide: 'Gizli' }],
    ['tr', 'sel', 'Çeviri satırı', 'Önce videonun kendi altyazısı', { show: 'Tam', new: 'Yeniler', blur: 'Bulanık', hide: 'Gizli' }],
    ['trLang', 'sel', 'Çeviri dili', 'Almanca cümle ve satır çevirisi', { tr: 'Türkçe', en: 'İngilizce', fr: 'Fransızca' }],
    ['size', 'range', 'Yazı boyutu', '', [.7, 1.6, .05]],
    ['place', 'sel', 'Altyazının yeri', '', { bottom: 'Altta', top: 'Üstte' }],
    ['gender', 'sw', 'Artikel çizgisi', 'der mavi, die kırmızı, das yeşil'],
    ['sign', 'sw', 'Artikel harfi', 'İsmin başında r (der), e (die), s (das): renge bakmadan da okunur'],
    ['markNew', 'sw', 'Yeni kelimeleri işaretle', 'Noktalı çizgi'],
    ['hoverPause', 'sw', 'Üzerine gelince dur', 'Ayrılınca kaldığı yerden devam eder'],
    ['autoPause', 'sw', 'Her satırın sonunda dur', Z.hover ? 'Tekrar etmek için (Q)' : 'Tekrar etmek için'],
    ['slowRate', 'sel', 'Yavaş tekrar hızı', 'Shift+S ya da yavaş tekrar düğmesi', { 0.65: '0,65×', 0.75: '0,75×', 0.85: '0,85×' }],
    ['panel', 'sw', 'Metin paneli', 'Videonun metni, kelime listesi ve zaman ayarı'],
    ['follow', 'sw', 'Metin paneli otomatik takip', 'Konuşulan satırı ortada tutar'],
    ['scenes', 'sw', 'Sahne karelerini sakla', 'Kelime ve replik kaydettiğin an; yalnız bu cihazda'],
    ['keys', 'sw', 'Klavye kısayolları', ''],
    ['known', 'sel', 'Bildiğim varsayılan kelimeler', 'En sık geçen bu kadar kelime “yeni” sayılmaz', { 0: 'Hiçbiri', 500: 'İlk 500', 1000: 'İlk 1000', 1500: 'İlk 1500', 2000: 'İlk 2000', 3000: 'İlk 3000', 5000: 'İlk 5000' }],
    ['goal', 'num', 'Günlük dinleme hedefi', '', [5, 10, 15, 20, 25, 30, 40, 45, 60, 90, 120, 180, 240]],
    ['voice', 'voice', 'Okuma sesi', 'Cihazdaki Almanca sesler'],
    ['rate', 'range', 'Okuma hızı', '', [.6, 1.1, .05]]
  ];
  Z.QUICK = ['de', 'tr', 'trLang', 'size', 'place', 'gender', 'sign', 'markNew', 'hoverPause', 'autoPause', 'follow', 'slowRate', 'mend', 'foreign', 'known'];

  let groups = 0;
  Z.choice = function (label, value, opts, pick) {
    const name = 'z' + ++groups;
    return h('span.seg', { role: 'radiogroup', 'aria-label': label }, Object.entries(opts).map(([v, t]) => h('label', null, h('input', { type: 'radio', name, value: v, checked: String(value) === v, on: { change: () => pick(v) } }), h('span', null, t))));
  };

  /** One row per setting. el.show(settings) puts other values into the same controls: nothing is rebuilt, nothing moves. */
  Z.settingsForm = function (s, save, keys) {
    let cur = s;
    const shows = [];
    const rows = (keys || FIELDS.map(f => f[0])).filter(k => Z.hover || k !== 'hoverPause' && k !== 'keys').map(k => FIELDS.find(f => f[0] === k)).filter(Boolean).map(([k, type, label, hint, opt]) => {
      const id = hint ? 'zf' + ++groups : null, say = { 'aria-label': label, 'aria-describedby': id };
      const put = v => save({ [k]: typeof s[k] === 'number' ? +v : v });
      const row = (tag, control) => h(tag + '.r', { data: { key: k } }, h('span', null, label, hint ? h('small', { id }, hint) : null), control);
      if (type === 'sw') {
        const c = h('input.sw', { type: 'checkbox', role: 'switch', checked: !!s[k], ...say, on: { change: e => put(e.target.checked) } });
        shows.push(n => { c.checked = !!n[k]; });
        return row('label', c);
      }
      if (type === 'sel' && Object.keys(opt).length < 5) {
        const seg = Z.choice(label, s[k], opt, put);
        if (id) seg.setAttribute('aria-describedby', id);
        shows.push(n => { for (const i of seg.querySelectorAll('input')) i.checked = i.value === String(n[k]); });
        return row('div', seg);
      }
      if (type === 'range') {
        const val = h('span.range-val', { 'aria-hidden': 'true' }, fmtRange(k, s[k]));
        const set = v => { val.textContent = fmtRange(k, v); inp.setAttribute('aria-valuetext', fmtRange(k, v)); };
        const inp = h('input', { type: 'range', min: opt[0], max: opt[1], step: opt[2], value: s[k], ...say, on: { input: e => { set(+e.target.value); put(e.target.value); } } });
        set(s[k]);
        // a late answer to an earlier step must not pull the thumb back while it is held
        shows.push(n => { if (inp.matches(':active')) return; inp.value = n[k]; set(n[k]); });
        return row('label', h('span.range-wrap', null, inp, val));
      }
      let options, on = put;
      if (type === 'sel') options = () => Object.entries(opt);
      else if (type === 'num') options = v => [...new Set([...opt, +v])].sort((a, b) => a - b).map(n => [n, n + ' dakika']);
      else {
        options = () => [['', 'Otomatik'], ...speechSynthesis.getVoices().filter(v => /^de/i.test(v.lang)).map(v => [v.voiceURI, v.name + (v.lang === 'de-DE' ? '' : ' (' + v.lang + ')')])];
        on = v => { save({ voice: v }); Z.speak('Guten Tag!', { ...cur, voice: v }); };
      }
      const box = Z.part.pick({ options: options(s[k]), value: s[k], label, on: v => on(v) });
      if (id) box.select.setAttribute('aria-describedby', id);
      let had = '';
      const fill = n => {
        const list = options(n[k]), now = JSON.stringify(list);
        if (now !== had) { had = now; box.select.replaceChildren(...list.map(([v, t]) => h('option', { value: v }, t))); }
        box.select.value = String(n[k] ?? '');
      };
      fill(s); shows.push(fill);
      if (type === 'voice' && 'onvoiceschanged' in speechSynthesis) speechSynthesis.addEventListener('voiceschanged', () => fill(cur));
      return row('label', box);
    });
    const el = h('div.set', null, rows);
    el.show = next => { cur = next; for (const f of shows) f(next); };
    return el;
  };
})(globalThis.Zeile ||= {});
