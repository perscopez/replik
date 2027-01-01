/* Replik: conducts the helpers that work on the device: Apple's speech recognition, translation and language model, the dictionary and the grammar rules.
   It knows who is there and what takes over when somebody is missing, waits for models that are still on their way, asks again when one stumbles, and never goes to a web service.
   Only the extension's own pages use it. Texts for the viewer are Turkish. */
(function (Z) {
  'use strict';
  const RATE = 16000;
  const SAY = {                                                                     // %: the language of the sound
    app: Z.isChrome ? 'Bu özellik için macOS’ta Replik’in Chrome bağlantısı gerekli.' : 'Replik uygulamasına ulaşılamadı. Uygulamayı bir kez açıp yeniden dene.',
    unsupported: 'Bu cihaz % konuşmayı yazıya dökemiyor. Bunun yerine bir altyazı dosyası (.srt ya da .vtt) ekleyebilirsin.',
    offline: '% ses modeli henüz bu cihazda değil. Bir kez internete bağlanınca iner, sonra hep internetsiz çalışır.',
    model: '% ses modeli hazırlanamadı. Biraz sonra yeniden dene.',
    pack: 'Almanca–% çeviri dilleri bu cihazda yüklü değil. Nasıl indirileceği Ayarlar › Çeviri ve çevrimdışı bölümünde yazıyor.',
    noTr: 'Bu cihaz Almancadan % diline çeviremiyor.',
    failed: 'Cihaz şu an cevap vermiyor. Biraz sonra yeniden dene; yapılan kısım duruyor.'
  };
  /** the Turkish name of a language: 'de' → 'Almanca' */
  const tongue = lang => { try { const n = new Intl.DisplayNames(['tr'], { type: 'language' }).of(lang); return n[0].toLocaleUpperCase('tr') + n.slice(1); } catch { return 'Bu dilin'; } };
  const fail = (why, lang = 'de') => Object.assign(new Error((SAY[why] || SAY.failed).replace('%', tongue(lang))), { why });
  const online = () => !globalThis.navigator || navigator.onLine !== false;
  /** a pause that ends at once when the work is called off */
  const rest = (ms, signal) => new Promise(ok => {
    if (signal && signal.aborted) return ok();
    const end = () => { clearTimeout(t); if (signal) signal.removeEventListener('abort', end); ok(); }, t = setTimeout(end, ms * Z.regie.pace);
    if (signal) signal.addEventListener('abort', end);
  });
  Z.regie = { pace: 1, SAY };                                                       // pace: the tests do not wait

  /* ---------- who is there ---------- */
  const voices = () => globalThis.speechSynthesis ? speechSynthesis.getVoices().filter(v => /^de/i.test(v.lang)) : [];
  /** a voice that needs no internet; Safari sometimes knows its voices only after a moment */
  async function voice() {
    for (let n = 0; n < 4 && !voices().length; n++) await rest(150);
    return voices().some(v => v.localService !== false);
  }
  const PACKS = () => Z.device === 'Mac' ? 'Sistem Ayarları › Genel › Dil ve Bölge › Çeviri Dilleri’nden' : 'Replik uygulamasını açıp “Dilleri indir”e dokunarak';
  /**
   * → [{id, name, does, state, note}] for the settings and the library. state: ready · near (comes by itself when it is needed) · fetch (needs the internet or a switch once) · loading · off.
   * note says what to do, or what takes over.
   */
  Z.cast = async function () {
    const [n, speaks] = await Promise.all([Z.send('native').catch(() => null), voice()]), nat = n || {}, app = !!nat.translate, t = nat.translate || {}, gone = ['off', SAY.app];
    const chrome = nat.provider === 'chrome', hears = nat.hear || {};
    const pairs = { tr: ['de', 'tr'], de_en: ['de', 'en'], de_fr: ['de', 'fr'], en: ['en', 'de'] };
    const row = (id, name, does, [state, note = '']) => {
      const r = { id, name, does, state, note };
      if (chrome && pairs[id] && state === 'fetch') r.download = pairs[id];
      return r;
    };
    const pack = (s, langs, instead) => !app ? gone : s === 'installed' ? ['ready'] : s === 'supported' ? ['fetch', chrome ? 'Chrome’un çeviri paketini bir kez indir.' : `${PACKS()} ${langs} indir. ${instead}`] : ['off', instead];
    return [
      row('dict', 'Sözlük ve dilbilgisi', 'Anlam, artikel, çekim ve cümle yapısını açıklar.', ['ready']),
      row('ear', 'Almanca konuşma tanıma', 'Altyazısız film ve ses kayıtlarını yazıya döker.', !app || chrome ? gone : {
        installed: ['ready'], here: ['near', 'Model cihazda; ilk dinlemede devreye girer.'],
        supported: ['fetch', 'Almanca ses modeli bir kez internetle iner. O zamana kadar altyazı dosyası ekleyebilirsin.'],
        downloading: ['loading', 'Almanca ses modeli iniyor.']
      }[hears.de] || ['off', 'Bu cihaz konuşmayı yazıya dökemiyor; altyazı dosyası ekleyebilirsin.']),
      row('ear2', 'İngilizce konuşma tanıma', 'İngilizce sesli filmi yazıya döker; ardından Almancaya çevrilir.', !app || chrome ? gone : {
        installed: ['ready'], here: ['near', 'Model cihazda; ilk dinlemede devreye girer.'],
        supported: ['fetch', 'İngilizce ses modeli bir kez internetle iner. O zamana kadar Almanca altyazı dosyası ekleyebilirsin.'],
        downloading: ['loading', 'İngilizce ses modeli iniyor.']
      }[hears.en] || ['off', 'Bu cihaz İngilizce konuşmayı yazıya dökemiyor; Almanca altyazı dosyası ekleyebilirsin.']),
      row('tr', 'Almanca → Türkçe çeviri', 'Altyazı ve metin satırlarını Türkçeye çevirir.', pack(t.tr, 'Almanca ve Türkçeyi', 'O zamana kadar kelimelerin Türkçesi sözlükten gelir.')),
      row('de_en', 'Almanca → İngilizce çeviri', 'Çeviri dili İngilizce seçildiğinde satırları İngilizceye çevirir.', pack(t.de_en, 'Almanca ve İngilizceyi', 'Çeviri dili İngilizce seçilmediyse gerekmez.')),
      row('de_fr', 'Almanca → Fransızca çeviri', 'Çeviri dili Fransızca seçildiğinde satırları Fransızcaya çevirir.', pack(t.de_fr, 'Almanca ve Fransızcayı', 'Çeviri dili Fransızca seçilmediyse gerekmez.')),
      row('en', 'İngilizce → Almanca çeviri', 'Yalnız İngilizce altyazısı olan videoya Almanca satır ekler.', pack(t.en, 'İngilizceyi', 'O zamana kadar yalnız Almanca altyazılı videolar açılır.')),
      row('mend', 'Altyazı noktalama (Apple Intelligence)', 'Noktasız otomatik altyazıya noktalama koyar ve bağlamdaki anlamı seçer.', !app || chrome ? gone : {
        available: ['ready'], modelNotReady: ['loading', 'Apple Intelligence modeli hazırlanıyor. O zamana kadar kurallar çalışır.'],
        appleIntelligenceNotEnabled: ['fetch', 'Ayarlar’dan Apple Intelligence’ı aç. O zamana kadar kurallar çalışır.']
      }[nat.mend] || ['off', 'Apple Intelligence bu cihazda yok; onun yerine kurallar ve sözlük çalışır.']),
      row('voice', 'Almanca sesli okuma', 'Kelimeleri ve cümleleri Almanca seslendirir.', speaks ? ['ready'] : ['fetch', Z.device === 'PC' ? 'Sistem ayarlarından Almanca ses ekleyebilirsin.' : 'Cihazda Almanca ses yok. Sistem ayarlarındaki Seslendirilen İçerik bölümünden bir Almanca ses indir.'])
    ];
  };

  /* ---------- listening ---------- */
  /** Waits until the speech model can work. say(text) tells what takes so long; '' when it is over. */
  async function ear(say, signal, lang) {
    const name = tongue(lang);
    for (let n = 0; !(signal && signal.aborted); n++) {
      const r = await Z.send('prepare', { lang }).catch(e => { if (e.kind === 'gone') throw e; return null; }), state = r && r.state || 'app';
      if (state === 'installed') { if (n) say(''); return; }
      if (state === 'unsupported' || state === 'app' && n > 1) throw fail(state, lang);
      if (state === 'supported' && !online()) throw fail('offline', lang);
      if (state === 'supported' && n > 7 || state === 'here' && n > 4) throw fail('model', lang);
      say(state === 'downloading' && !online() ? `${name} ses modeli iniyor; internet gelince sürer.` : state === 'app' ? Z.isChrome ? 'Replik bağlantısı denetleniyor…' : 'Replik uygulaması uyanıyor…' : state === 'here' ? `${name} ses modeli devreye alınıyor…` : `${name} ses modeli iniyor. Bu yalnız bir kez gerekir.`);
      await rest(state === 'app' ? 1500 : 4000, signal);
    }
  }

  /** the quietest place near the middle of a piece */
  function middle(pcm) {
    const w = RATE / 10, from = Math.floor(pcm.length * .35), to = Math.floor(pcm.length * .65) - w;
    let best = Math.floor(pcm.length / 2), low = Infinity;
    for (let i = from; i < to; i += w / 2) { let e = 0; for (let k = i; k < i + w; k += 4) e += pcm[k] * pcm[k]; if (e < low) { low = e; best = i + w / 2; } }
    return best;
  }

  /** one piece → its words, or null when the device cannot do it even after a second try and in halves */
  async function hear(pcm, t, say, signal, lang, half) {
    for (let n = 0; n < 2 && !(signal && signal.aborted); n++) {
      const r = await Z.send('hear', { pcm: Z.pcm64(pcm), lang }).catch(e => { if (e.kind === 'gone') throw e; return null; });
      if (r && r.words) return r.words.map(([a, b, w, c]) => [t + a, t + b, w, c]);
      const why = r && r.why || 'app';
      if (why === 'input') return null;
      if (why === 'unsupported') throw fail(why, lang);
      if (why === 'failed') await rest(1000, signal); else await ear(say, signal, lang);              // the model or the app is not there (any more): wait for it, then once more
    }
    if (half || pcm.length < 4 * RATE || signal && signal.aborted) return null;
    const m = middle(pcm), a = await hear(pcm.subarray(0, m), t, say, signal, lang, true), b = await hear(pcm.subarray(m), t + m / RATE, say, signal, lang, true);
    return a || b ? Object.assign([...a || [], ...b || []], { halved: true }) : null;
  }

  /**
   * Lets the device listen to a sound (Z.openSound), from its beginning or from where it stopped. After every piece: on({words: [[from, to, word, confidence]], done, sec, missed}), in seconds of the film. lang: what is spoken in it.
   * → true when it is through, false when it was called off. Throws {why} when it makes no sense to go on; what was heard until then stays with the caller.
   */
  Z.listen = async function (sound, { lang = 'de', from = 0, on = () => {}, say = () => {}, signal, size = 16 } = {}) {
    await ear(say, signal, lang);
    if (signal?.aborted) return false;
    let done = from, bad = 0, again = true;
    while (again) {
      again = false;
      for await (const p of sound.pieces({ from: done, max: size, min: size / 2 })) {
        if (signal && signal.aborted) return false;
        const words = p.quiet ? [] : await hear(p.pcm, p.t, say, signal, lang);
        if (signal && signal.aborted) return false;
        bad = words ? 0 : bad + 1;
        if (bad > 2) throw fail('failed');
        if (!bad) done = p.t + p.sec;                                                          // a piece that failed is tried again next time, unless the next ones work
        await on({ words: words || [], done, sec: sound.sec, missed: !words });
        if (words && words.halved && size > 7) { size /= 2; again = true; break; }             // whole pieces are too much for this device: smaller ones from here on
      }
    }
    if (signal?.aborted) return false;
    if (bad) throw fail('failed', lang);                                                        // no later piece succeeded: leave the checkpoint before the missing tail
    await on({ words: [], done: sound.sec, sec: sound.sec });
    return true;
  };

  /** Heard words → a caption track with the time of every word, in the shape Z.units reads. */
  Z.wordTrack = function (words) {
    const events = [], ms = s => Math.round(s * 1000);
    for (let i = 0; i < words.length; i += 10) {
      const part = words.slice(i, i + 10), s = ms(part[0][0]);
      events.push({ tStartMs: s, dDurationMs: Math.max(1, ms(part[part.length - 1][1]) - s), segs: part.map(([a, , w], k) => ({ utf8: (k || i ? ' ' : '') + w, tOffsetMs: Math.max(k || i ? 1 : 0, ms(a) - s) })) });
    }
    return { events };
  };

  /* ---------- translating a whole text ---------- */
  /**
   * Translation (tr/en/fr) for the lines [[from, to, German, translation]] of a text that have none: first what was translated before, then the device. It takes half a second per line, alone or in company
   * (measured), so four at a time: that stays far from the time limit. The library gets it as it comes. on({done, all}) → {done, all}. Throws {why}.
   */
  Z.inTurkish = async function (id, lines, { on = () => {}, signal, to = 'tr' } = {}) {
    const lang = Z.trLang ? Z.trLang(to) : (to || 'tr');
    const want = lines.filter(l => l && !l[3] && /\p{L}/u.test(l[2])), had = lines.filter(l => l && l[3]).length, all = had + want.length, off = () => signal && signal.aborted;
    let fresh = {}, saved = Date.now(), done = had;
    const keep = async () => { const tr = fresh; fresh = {}; saved = Date.now(); if (Object.keys(tr).length) await Z.send('shelve', { d: { id, tr, trLang: lang } }); };
    const ask = async (part, peek) => {
      const r = await Z.send('translate', { vid: id, from: 'de', to: lang, peek, lines: part.map(l => ({ h: Z.hash(l[2]), t: l[2] })) }).catch(e => { if (e.kind === 'gone') throw e; return null; });
      for (const l of part) { const h = Z.hash(l[2]), t = r && r.tr && r.tr[h]; if (t && !l[3]) { l[3] = fresh[h] = t; done++; } }
      return r || { native: false, why: 'app' };
    };
    try {
      for (let i = 0; i < want.length && !off(); i += 400) await ask(want.slice(i, i + 400), true);
      on({ done, all });
      const todo = want.filter(l => !l[3]);
      for (let i = 0; i < todo.length && !off(); i += 4) {
        let part = todo.slice(i, i + 4), why = 'failed';
        for (let n = 0; n < 3 && part.length && !off(); n++) {
          const r = await ask(part);
          part = part.filter(l => !l[3]);
          if (!part.length || off()) break;
          if (r.why === 'supported') throw fail('pack', lang);
          if (r.why === 'unsupported') throw fail('noTr', lang);
          why = r.why === 'app' ? 'app' : 'failed';
          if (n < 2) await rest(1000 * (n + 1), signal);
        }
        if (Date.now() - saved > 8000) await keep();
        on({ done, all });
        if (part.length && !off()) throw fail(why, lang);
      }
    } finally { await keep(); }
    return { done, all };
  };

  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
