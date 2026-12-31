/* TEST COPY ONLY: no sound, whatever is tapped. The page still believes what it set. */
(() => {
  const p = HTMLMediaElement.prototype, m = Object.getOwnPropertyDescriptor(p, 'muted'), want = new WeakMap(), hush = v => { if (!m.get.call(v)) m.set.call(v, true); };
  Object.defineProperty(p, 'muted', { configurable: true, get() { return want.has(this) ? want.get(this) : m.get.call(this); }, set(v) { want.set(this, !!v); m.set.call(this, true); } });
  const play = p.play; p.play = function () { hush(this); return play.apply(this, arguments); };
  for (const t of ['play', 'playing', 'volumechange', 'loadstart', 'timeupdate']) addEventListener(t, e => { if (e.target instanceof HTMLMediaElement) hush(e.target); }, true);
  globalThis.__quiet = v => m.get.call(v);
  if (globalThis.speechSynthesis) Object.getPrototypeOf(speechSynthesis).speak = () => {};
  document.documentElement && (document.documentElement.dataset.hush = '1');
})();
