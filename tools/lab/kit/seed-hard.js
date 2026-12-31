// Run in an isolated lab only, after `seed`: the awkward cases a design has to survive (test data, not product data).
const send = (op, data = {}) => browser.runtime.sendMessage({ op, ...data }).then(r => { if (r && r.error) throw new Error(op + ': ' + r.error); return r; });
const now = Date.now(), url = 'https://www.youtube.com/watch?v=m9rk87XbqhY';
const LONG = 'Donaudampfschifffahrtsgesellschaftskapitänswitwe';
const TITLE = 'Rindfleischetikettierungsüberwachungsaufgabenübertragungsgesetz: Was bedeutet dieses unglaublich lange Wort eigentlich und warum sprechen alle darüber? | Folge 1234 | Nachrichten in Einfacher Sprache';
const EMOJI = '🇩🇪🎬✨ Berlin mit Freunden 🚇🥨 — مغامرة في برلين — Der beste Tag überhaupt!!! 😂😂';
const PHRASE = 'jemandem den Boden unter den Füßen wegziehen wollen';
const SENT = 'Obwohl wir uns bereits seit mehreren Jahren kennen, habe ich erst gestern erfahren, dass sie in ihrer Freizeit leidenschaftlich gern Kriminalromane aus dem neunzehnten Jahrhundert liest und darüber Vorträge hält.';
const SENT_TR = 'Birbirimizi birkaç yıldır tanımamıza rağmen, boş zamanlarında on dokuzuncu yüzyıldan polisiye romanlar okumayı tutkuyla sevdiğini ve bunlar üzerine konuşmalar yaptığını daha dün öğrendim.';
const ex = (de, tr, form, title = TITLE, t = 3725) => ({ de, tr, form, title, url, t, at: now });
const word = (w, cls, tr, e, more = {}) => ({ k: w + '|' + cls, w, cls, tr, en: '', rank: 0, at: now + Object.keys(more).length, ex: e ? [e] : [], wg: { s: 'wait', id: crypto.randomUUID(), at: now }, ...more });
const words = [
  word(LONG, 'nf', 'Tuna buharlı gemi şirketi kaptanının dul eşi (sözlükteki en uzun karşılıklardan biri, birkaç satır sürer)', ex(SENT, SENT_TR, LONG, EMOJI), { pl: ['Donaudampfschifffahrtsgesellschaftskapitänswitwen'] }),
  word(PHRASE, 'v', 'birinin ayağının altındaki zemini çekip almak istemek', ex('Du willst mir ' + PHRASE + '.', 'Ayağımın altındaki zemini çekmek istiyorsun.', 'wegziehen'), {}),
  word('Fernweh', 'nn', '', ex('Manchmal packt mich das Fernweh.', '', 'Fernweh'), { en: 'a longing for far-off places' }),
  word('doch', 'd', '', null),
  word('Ich', 'n', 'ben', ex(SENT, '', 'Ich', 'x'))
];
for (const rec of words) await send('restore', { rec }).catch(e => { if (!/zaten|var/i.test(e.message)) throw e; });
await send('saveQuote', { d: { de: SENT + ' ' + SENT, tr: SENT_TR, title: TITLE, url, t: 7325 } });
await send('saveQuote', { d: { de: 'Ja.', title: EMOJI, t: 2 } });
await send('saveQuote', { d: { de: LONG + ' ' + LONG + '!', title: LONG + LONG, t: 3 } });
await send('video', { v: { id: 'hard0000001', title: TITLE, channel: 'Ein Kanal mit einem außergewöhnlich langen Namen – offiziell', sec: 36000, cov: 100, fresh: 9999, pos: 35999, at: now + 5000, de: SENT, trl: SENT_TR } });
await send('video', { v: { id: 'hard0000002', title: EMOJI, channel: LONG, sec: 61, cov: 1, fresh: 1, pos: 30, at: now + 4000 } });
await send('shelve', { d: { id: 'metin:hard1', kind: 'text', title: TITLE.slice(0, 180), text: SENT + '\n\n' + LONG + ' ' + LONG } });
await send('shelve', { d: { id: 'metin:hard2', kind: 'text', title: EMOJI, text: SENT } });
await send('shelve', { d: { id: 'film:hard', kind: 'file', title: LONG + LONG + LONG, by: '', sec: 36000, lines: [[0, 4, SENT, SENT_TR], [4, 8, LONG, '']], done: 4, lang: 'de' } });
return { words: (await send('words')).length, shelf: (await send('shelf')).length, quotes: (await send('quotes')).length };
