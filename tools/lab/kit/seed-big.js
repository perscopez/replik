// Run in an isolated lab only. Uses dictionary entries and the real write operations.
const send = (op, data = {}) => browser.runtime.sendMessage({ op, ...data }).then(r => { if (r && r.error) throw new Error(op + ': ' + r.error); return r; });
await browser.storage.local.clear();
const b = await (await fetch(browser.runtime.getURL('dict/heads.bin'))).arrayBuffer(), dv = new DataView(b), bytes = new Uint8Array(b), n = dv.getUint32(0, true), base = 8 + 4 * n, dec = new TextDecoder(), rows = [];
for (let block = 0; block < n; block++) {
  const text = dec.decode(bytes.subarray(base + dv.getUint32(4 + 4 * block, true), base + dv.getUint32(8 + 4 * block, true)));
  text.split('\n').forEach((line, i) => { const h = line.split('\t'); if (h[0] && h[1] && h[3] === 't') rows.push({ id: block * 64 + i, w: h[0], cls: h[1] }); });
}
const long = rows.filter(x => x.w.length >= 40), phrases = rows.filter(x => x.w.trim().split(/\s+/).length >= 8);
const chosen = [], keys = new Set();
for (const x of [...long.slice(0, 12), ...phrases.slice(0, 12), ...rows]) { const k = x.w + '|' + x.cls; if (!keys.has(k)) { keys.add(k); chosen.push(x); } if (chosen.length === 600) break; }
if (chosen.length !== 600) throw new Error('Not enough dictionary entries');
for (const x of chosen) await send('save', { id: x.id });
const now = Date.now(), sentence = 'Wir müssen uns auf das Wesentliche konzentrieren.';
for (let i = 0; i < 300; i++) await send('saveQuote', { d: { de: sentence + ' ' + (i + 1), title: 'Ein langer Titel für eine gespeicherte Szene', t: i * 3 } });
for (let i = 0; i < 60; i++) await send('shelve', { d: { id: 'metin:lab-' + i, kind: 'text', title: 'Ein langer Titel für einen gespeicherten deutschen Text ' + (i + 1), text: sentence } });
// The product retains only 30 recent videos, even after writing 40.
for (let i = 0; i < 40; i++) await send('video', { v: { id: 'lab' + String(i).padStart(8, '0'), title: 'Ein deutscher Film ' + (i + 1), sec: 600, at: now - i } });
// one very long film and one very long text, for the reading page
const T = ['Guten Morgen, hast du gut geschlafen?', 'Ich habe mich gestern mit meiner Schwester getroffen.', 'Danach schauen wir uns die Wohnung an.', 'Das kommt überhaupt nicht in Frage!'];
await send('shelve', { d: { id: 'film:lang', kind: 'file', title: 'Ein sehr langer Film mit vielen Untertiteln', by: '', sec: 6000, lines: Array.from({ length: 1500 }, (_, i) => [i * 4, i * 4 + 3.6, T[i % T.length], 'Günaydın, iyi uyudun mu?']), done: 6000, lang: 'de' } });
await send('shelve', { d: { id: 'metin:lang', kind: 'text', title: 'Ein sehr langer Text', text: Array.from({ length: 300 }, (_, i) => T.join(' ') + ' ' + i).join('\n\n') } });
return { words: (await send('words')).length, retainedVideos: (await browser.storage.local.get('vids')).vids.length, long: chosen.filter(x => x.w.length >= 40).length, phrases: chosen.filter(x => x.w.trim().split(/\s+/).length >= 8).length, quotes: (await send('quotes')).length, shelf: (await send('shelf')).length, videoWrites: 40 };
