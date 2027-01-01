'use strict';
globalThis.browser ||= globalThis.chrome;
importScripts('lib/core.js', 'lib/captions.js', 'lib/media.js', 'lib/dict.js', 'lib/bund.js',
  'lib/satz.js', 'lib/grammar.js', 'lib/sinn.js', 'lib/heil.js', 'lib/store.js',
  'lib/export.js', 'lib/wortgarten.js', 'translate.js');

// Chrome exposes Translator in a Window, not a service worker. The extension
// frame shares its origin (and downloaded packs) with the visible settings page.
let creating;
async function ensureDocument() {
  const url = browser.runtime.getURL('offscreen.html');
  const contexts = await browser.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [url] });
  if (!contexts.length) {
    await browser.offscreen.createDocument({
      url, reasons: ['IFRAME_SCRIPTING'],
      justification: 'Run the on-device Translator API in a same-origin extension frame for subtitles and reading.'
    });
  }
}
async function inDocument(message) {
  if (globalThis.Translator) return deviceTranslation(message);
  creating ||= ensureDocument().finally(() => { creating = null; });
  await creating;
  return browser.runtime.sendMessage({ replikTranslation: message });
}

async function host(message) {
  const answer = await browser.runtime.sendNativeMessage('local.replik', message);
  // Native messaging caps replies at 1 MiB. Retry an oversized batch in halves.
  if (answer?.error !== 'size' || !(message.texts?.length > 1)) return answer;
  const mid = Math.floor(message.texts.length / 2);
  const a = await host({ ...message, texts: message.texts.slice(0, mid) });
  if (!a.ok) return a;
  const b = await host({ ...message, texts: message.texts.slice(mid) });
  return b.ok ? { ok: true, texts: a.texts.concat(b.texts) } : b;
}

Zeile.sendDevice = async message => {
  try {
    const answer = await host(message);
    if (answer) return answer;
  } catch { /* No installed macOS host. Never send text to a network translator. */ }
  if (message.op === 'translate' || message.op === 'status') {
    try { return await inDocument(message); } catch {
      // Preserve the status shape even when a policy disables offscreen documents.
      return deviceTranslation(message);
    }
  }
  return { ok: false, error: 'app' };
};

importScripts('background.js');
