/* Replik: the Wortgarten bridge component, shared in two sizes (compact on Bugün, full in Ayarlar).
   One heading, one status line, one action. No technical words; passwords are never stored. */
(function (Z) {
  'use strict';
  const h = Z.h;

  /** Maps any raw error message to short, plain Turkish without technical words. */
  function plainError(raw) {
    const s = String(raw || '').trim();
    if (!s) return 'İşlem tamamlanamadı. Yeniden dene.';
    if (/şifre hatalı|credentials/i.test(s)) return 'E-posta veya şifre hatalı.';
    if (/süresi dol|kod hatalı|otp|expired/i.test(s)) return 'Kod hatalı ya da süresi dolmuş. Yeni kod isteyebilirsin.';
    if (/çok sık|rate/i.test(s)) return 'Çok sık denendi. Birkaç dakika sonra yeniden dene.';
    if (/doğrulanmamış|confirmed/i.test(s)) return 'E-posta adresin henüz doğrulanmamış. Wortgarten’da doğrulayıp yeniden dene.';
    if (/bulunamadı|not_found|disabled/i.test(s)) return 'Bu e-postayla bir Wortgarten hesabı bulunamadı.';
    if (/geçersiz|validation/i.test(s)) return 'E-posta adresi geçersiz görünüyor.';
    if (/yanıt vermiyor|beklememizi/i.test(s)) return 'Wortgarten şu an yanıt vermiyor. Biraz sonra yeniden dene.';
    if (/ulaşılamadı|bağlantı gelince|çevrimdışı|offline/i.test(s)) return 'Wortgarten’a ulaşılamadı. İnternetini kontrol edip yeniden dene.';
    if (/\b(http|status|api|token|json|fetch|rpc|otp|401|403|404|429|500|42501)\b/i.test(s)) {
      return 'Wortgarten’a şu an ulaşılamıyor. Biraz sonra yeniden dene.';
    }
    return s;
  }

  /** Derives display state for the Wortgarten box (pure function for tests and UI). */
  function gardenState(wg, { online = true, busy = '', err = '', full = false } = {}) {
    const w = wg || {};
    const wait = Number(w.waiting) || 0;
    const miss = Number(w.missing) || 0;
    const queued = Math.max(0, wait - miss);

    if (busy) return { kind: 'working', status: busy, action: '' };
    if (!w.ready) {
      return {
        kind: 'no-config',
        status: 'Kelimelerini dosya olarak indirip Wortgarten’a aktarabilirsin.',
        action: 'Dosya indir'
      };
    }
    const words = queued > 0 ? `${queued} kelime` : '';
    if (!w.on && w.ended) {
      return {
        kind: 'ended',
        status: 'Wortgarten oturumu kapanmış.' + (words ? ` ${words} sırada, giriş yapınca gider.` : ' Giriş yapınca yeni kelimeler yine gider.'),
        action: 'Giriş yap'
      };
    }
    if (!w.on) {
      return {
        kind: 'disconnected',
        status: 'Kaydettiğin kelimeler Wortgarten’a kart olarak gider.' + (words ? ` ${words} bağlanınca gidecek.` : ''),
        action: 'Bağlan'
      };
    }
    const trouble = w.problem && w.problem.kind === 'offline' ? String(w.problem.text || '') : '';
    if (online === false) {
      return { kind: 'offline', status: words ? `${words} sırada, internet gelince gider.` : 'İnternet yok. Kaydettiklerin internet gelince gider.', action: '' };
    }
    if (trouble) {
      const what = /yanıt vermiyor|beklememizi/i.test(trouble) ? 'Wortgarten şu an yanıt vermiyor.' : 'Wortgarten’a şu an ulaşılamıyor.';
      return { kind: 'offline', status: what + (words ? ` ${words} sırada, kendiliğinden yeniden denenir.` : ''), action: 'Yeniden dene' };
    }
    if (err || w.problem) {
      return {
        kind: 'error',
        status: plainError(err || w.problem.text),
        action: 'Yeniden dene'
      };
    }

    const lacking = miss > 0 ? `${miss} kelimenin Türkçesi eksik` : '';
    return {
      kind: 'connected',
      status: words ? `${words} sırada.` + (lacking ? ` ${lacking}.` : '') : lacking ? `${lacking}; yazınca gider.` : 'Sırada bekleyen kelime yok.',
      note: full && w.email ? `${w.email} hesabına bağlı` : '',
      action: queued > 0 ? 'Şimdi gönder' : miss > 0 ? 'Türkçelerini yaz' : 'Yenile'
    };
  }

  Z.gardenState = gardenState;
  Z.plainGardenError = plainError;

  Z.gardenBox = function (app, wg, { full = false } = {}) {
    const box = h('div.wg' + (full ? '.wg-full' : '.panelcard.wg-compact'));
    let step = 'idle'; // 'idle' | 'email' | 'code' | 'pass'
    let busy = '', err = '', info = '', mail = wg.email || '', siteUrl = '';
    Z.send('wortgartenSite').then(r => { if (r && r.url) { siteUrl = r.url; draw(); } }).catch(() => {});

    const onNet = () => { if (box.isConnected) draw(); else cleanup(); };
    const cleanup = () => { removeEventListener('online', onNet); removeEventListener('offline', onNet); };
    addEventListener('online', onNet);
    addEventListener('offline', onNet);

    const run = (doing, fn) => async e => {
      if (e && e.preventDefault) e.preventDefault();
      if (busy) return;
      busy = doing; err = ''; info = ''; draw();
      try {
        const r = await fn();
        if (r && 'ready' in r) wg = r;
      } catch (x) {
        err = plainError(x && x.message || x);
      }
      busy = ''; draw();
      app.count(wg).catch(() => {});
    };

    const cleanCode = s => String(s || '').replace(/[\s-]+/g, '').trim();

    function emailForm() {
      const m = h('input.in1', {
        type: 'email', name: 'email', autocomplete: 'username',
        placeholder: 'ornek@eposta.com', value: mail, required: true,
        on: { input: () => { mail = m.value; } }
      });
      const submit = run('Kod gönderiliyor…', async () => {
        const addr = mail.trim();
        if (!addr || !m.checkValidity()) throw new Error('E-posta adresi geçersiz görünüyor.');
        mail = addr;
        await app.send('sendCode', { email: addr });
        step = 'code';
      });
      const f = h('form.wg-form', { on: { submit } },
        h('label', null, 'E-posta', m),
        err ? h('p.wg-err', { role: 'alert' }, err) : null,
        h('div.wg-acts', null,
          h('button.act.main', { type: 'submit', disabled: !!busy, 'aria-busy': busy ? 'true' : null }, 'Kod gönder'),
          h('button.act.bare', { type: 'button', disabled: !!busy, on: { click: () => { step = 'pass'; err = ''; info = ''; draw(); } } }, 'Şifreyle gir'),
          h('button.act.bare', { type: 'button', disabled: !!busy, on: { click: () => { step = 'idle'; err = ''; info = ''; draw(); } } }, 'Vazgeç')));
      if (!busy) setTimeout(() => { if (m.isConnected) m.focus(); });
      return f;
    }

    function codeForm() {
      const c = h('input.in1.wg-code', {
        type: 'text', name: 'code', inputMode: 'numeric', autocomplete: 'one-time-code',
        placeholder: 'E-postana gelen kod', required: true,
        on: {
          paste: e => {
            const text = e.clipboardData && e.clipboardData.getData('text');
            if (text) {
              e.preventDefault();
              c.value = cleanCode(text);
            }
          }
        }
      });
      const verify = run('Bağlanıyor…', async () => {
        const val = cleanCode(c.value);
        if (!val) throw new Error('Kod hatalı ya da süresi dolmuş.');
        const r = await app.send('verifyCode', { email: mail, code: val });
        step = 'idle';
        return r;
      });
      const resend = run('Kod gönderiliyor…', async () => {
        await app.send('sendCode', { email: mail });
        info = 'Yeni kod gönderildi.';
      });
      const f = h('form.wg-form', { on: { submit: verify } },
        h('label', null, `${mail} adresine gelen kod`, c),
        info ? h('p.wg-info', { role: 'status' }, info) : null,
        err ? h('p.wg-err', { role: 'alert' }, err) : null,
        h('div.wg-acts', null,
          h('button.act.main', { type: 'submit', disabled: !!busy, 'aria-busy': busy ? 'true' : null }, 'Doğrula'),
          h('button.act.bare', { type: 'button', disabled: !!busy, on: { click: resend } }, 'Tekrar gönder'),
          h('button.act.bare', { type: 'button', disabled: !!busy, on: { click: () => { step = 'email'; err = ''; info = ''; draw(); } } }, 'E-postayı değiştir')));
      if (!busy) setTimeout(() => { if (c.isConnected) { c.focus(); if (err) c.select(); } });
      return f;
    }

    function passForm() {
      const m = h('input.in1', {
        type: 'email', name: 'email', autocomplete: 'username',
        placeholder: 'ornek@eposta.com', value: mail, required: true,
        on: { input: () => { mail = m.value; } }
      });
      const p = h('input.in1', {
        type: 'password', name: 'password', autocomplete: 'current-password', required: true
      });
      const submit = run('Bağlanıyor…', async () => {
        const addr = mail.trim();
        if (!addr || !m.checkValidity()) throw new Error('E-posta adresi geçersiz görünüyor.');
        const r = await app.send('signIn', { email: addr, password: p.value });
        step = 'idle';
        return r;
      });
      const f = h('form.wg-form', { on: { submit } },
        h('label', null, 'E-posta', m),
        h('label', null, 'Şifre', p),
        err ? h('p.wg-err', { role: 'alert' }, err) : null,
        h('div.wg-acts', null,
          h('button.act.main', { type: 'submit', disabled: !!busy, 'aria-busy': busy ? 'true' : null }, 'Bağlan'),
          h('button.act.bare', { type: 'button', disabled: !!busy, on: { click: () => { step = 'email'; err = ''; info = ''; draw(); } } }, 'Kodla gir'),
          h('button.act.bare', { type: 'button', disabled: !!busy, on: { click: () => { step = 'idle'; err = ''; info = ''; draw(); } } }, 'Vazgeç')));
      if (!busy) setTimeout(() => { if (m.isConnected) (mail ? p : m).focus(); });
      return f;
    }

    function draw() {
      const online = navigator.onLine !== false;
      const st = gardenState(wg, { online, busy, err, full });
      const titleEl = full ? null : h('h2.wg-title', null, 'Wortgarten');
      const statusEl = h('p.wg-status' + (st.kind === 'error' ? '.is-err' : st.kind === 'offline' || st.kind === 'ended' ? '.is-warn' : ''), {
        role: st.kind === 'error' ? 'alert' : 'status'
      }, st.status);

      const kids = [titleEl];

      if (!wg.ready) {
        kids.push(statusEl, h('div.wg-acts', null,
          h('button.act', { type: 'button', on: { click: () => app.download('wortgarten').catch(app.fail) } }, st.action)));
      } else if (!wg.on) {
        if (step === 'email') {
          kids.push(h('p.wg-status', null, 'E-posta adresini yaz; giriş kodu göndereceğiz.'), emailForm());
        } else if (step === 'code') {
          kids.push(codeForm());
        } else if (step === 'pass') {
          kids.push(h('p.wg-status', null, 'Şifren saklanmaz.'), passForm());
        } else {
          kids.push(statusEl, h('div.wg-acts', null,
            h('button.act.main', { type: 'button', disabled: !!busy, on: { click: () => { step = 'email'; err = ''; info = ''; mail = mail || wg.email || ''; draw(); } } }, st.action)));
        }
      } else {
        kids.push(statusEl, st.note ? h('p.wg-note', null, st.note) : null);
        const acts = [];
        const queued = Math.max(0, (wg.waiting || 0) - (wg.missing || 0));
        if (st.kind === 'working') {
          acts.push(h('button.act', { type: 'button', disabled: true, 'aria-busy': 'true' }, busy));
        } else if (st.kind === 'offline') {
          if (st.action) acts.push(h('button.act', { type: 'button', on: { click: run('Gönderiliyor…', () => app.send('sync')) } }, st.action));
        } else if (st.kind === 'error') {
          acts.push(h('button.act.main', { type: 'button', on: { click: run('Gönderiliyor…', () => app.send('sync')) } }, 'Yeniden dene'));
        } else if (queued > 0) {
          acts.push(h('button.act' + (full ? '' : '.main'), { type: 'button', on: { click: run('Gönderiliyor…', () => app.send('sync')) } }, 'Şimdi gönder'));
        } else if (wg.missing > 0) {
          acts.push(h('a.act' + (full ? '' : '.main'), { href: '#kelimeler' }, 'Türkçelerini yaz'));
        } else {
          acts.push(h('button.act', { type: 'button', on: { click: run('Yenileniyor…', () => app.send('sync')) } }, 'Yenile'));
        }
        if (full && siteUrl) {
          acts.push(h('a.act.bare', { href: siteUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Wortgarten’ı aç', Z.icon('external', 14)));
        }
        if (full) {
          acts.push(h('button.act.bare', { type: 'button', disabled: !!busy, on: { click: run('Bir saniye…', () => app.send('signOut')) } }, 'Bağlantıyı kes'));
        }
        if (acts.length) kids.push(h('div.wg-acts', null, acts));
      }

      box.dataset.state = !wg.on && step !== 'idle' ? step : st.kind;
      box.replaceChildren(...kids.filter(Boolean));
    }

    draw();
    box.hold = () => !!(busy || err || step !== 'idle' || (box.contains(document.activeElement) && document.activeElement.matches('input')));
    box.setState = (nextWg, opts = {}) => {
      if (nextWg) wg = nextWg;
      if ('step' in opts) step = opts.step;
      if ('busy' in opts) busy = opts.busy;
      if ('err' in opts) err = opts.err;
      if ('info' in opts) info = opts.info;
      if ('mail' in opts) mail = opts.mail;
      draw();
    };
    return box;
  };

  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
