'use strict';
globalThis.browser ||= globalThis.chrome;

async function deviceTranslation({ op, from = 'de', to, texts }) {
  const api = globalThis.Translator;
  async function state(sourceLanguage, targetLanguage) {
    if (!api) return 'unsupported';
    try {
      const s = await api.availability({ sourceLanguage, targetLanguage });
      if (s === 'available') return 'installed';
      if (s === 'downloadable' || s === 'downloading') return 'supported';
    } catch { /* unsupported platform, policy or language */ }
    return 'unsupported';
  }
  if (op === 'status' && !to) {
    const [tr, de_en, de_fr, en] = await Promise.all([state('de', 'tr'), state('de', 'en'), state('de', 'fr'), state('en', 'de')]);
    return { ok: [tr, de_en, de_fr].includes('installed'), provider: 'chrome',
      translate: { tr, de_en, de_fr, en }, hear: {}, mend: 'deviceNotEligible' };
  }
  const s = await state(from, to);
  if (op === 'status') return { ok: s === 'installed', state: s };
  if (s !== 'installed') return { ok: false, error: s };
  let session;
  try {
    session = await api.create({ sourceLanguage: from, targetLanguage: to });
    const out = [];
    for (const text of texts) out.push(text.length <= 5000 && /\p{L}/u.test(text) ? await session.translate(text) : '');
    return { ok: true, texts: out };
  } catch { return { ok: false, error: 'failed' }; }
  finally { session?.destroy?.(); }
}

if (globalThis.document) {
  browser.runtime.onMessage.addListener((m, sender, reply) => {
    if (sender.id !== browser.runtime.id || sender.tab || !m?.replikTranslation) return false;
    deviceTranslation(m.replikTranslation).then(reply, () => reply({ ok: false, error: 'failed' }));
    return true;
  });
}
