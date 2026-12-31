/* TEST COPY ONLY (put in front of lib/core.js): speech without a voice. The same events arrive, nothing is heard. */
(() => {
  const s = globalThis.speechSynthesis; if (!s) return;
  let cur = null, timer = 0, held = false;
  const fire = (u, type, o) => { const e = new Event(type); for (const [k, v] of Object.entries({ charIndex: 0, charLength: 0, elapsedTime: 0, name: '', ...o })) Object.defineProperty(e, k, { value: v }); try { u.dispatchEvent(e); } catch {} };
  // On the prototype, not on the object: WebKit throws the wrapper object away and makes a new one, and what was set on it is gone.
  const home = Object.getPrototypeOf(s), put = (k, d) => Object.defineProperty(home, k, { configurable: true, ...d });
  const cancel = () => { const u = cur; cur = null; held = false; clearTimeout(timer); if (u) setTimeout(fire, 0, u, 'error', { error: 'canceled' }); };
  put('speak', { value: u => {
    cancel(); cur = u; const w = [...String(u.text || '').matchAll(/\S+/g)], gap = 160 / (u.rate || 1); let i = 0;
    const step = () => {
      if (cur !== u) return; if (held) { timer = setTimeout(step, 60); return; }
      if (i < w.length) { fire(u, 'boundary', { name: 'word', charIndex: w[i].index, charLength: w[i][0].length }); i++; timer = setTimeout(step, gap); } else { cur = null; fire(u, 'end'); }
    };
    timer = setTimeout(() => { if (cur === u) { fire(u, 'start'); step(); } }, 20);
  } });
  put('cancel', { value: cancel }); put('pause', { value: () => { held = true; } }); put('resume', { value: () => { held = false; } });
  put('speaking', { get: () => !!cur }); put('paused', { get: () => held }); put('pending', { get: () => false }); home.__hush = true;
})();
