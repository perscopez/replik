// seeds words, days and videos through the real message operations
const send = (op, data) => browser.runtime.sendMessage({ op, ...data }).then(r => { if (r && r.error) throw new Error(op + ': ' + r.error); return r; });
await browser.storage.local.clear();
const EX = [
  ['Klausurenphase', 'nf', 'Ich bin gerade in der Klausurenphase.', 'Şu an sınav dönemindeyim.', 'Klausurenphase', 184],
  ['Glück', 'nn', 'Wir hatten wirklich großes Glück mit dem Wetter.', 'Havada gerçekten çok şanslıydık.', 'Glück', 12],
  ['anschauen', 'v', 'Danach schauen wir uns die Wohnung an.', 'Sonra daireye bakıyoruz.', 'schauen', 340],
  ['Hausverwaltung', 'nf', 'Die Hausverwaltung hat sich noch nicht gemeldet.', '', 'Hausverwaltung', 95],
  ['Schlüssel', 'nm', 'Hast du den Schlüssel gesehen?', 'Anahtarı gördün mü?', 'Schlüssel', 44],
  ['pünktlich', 'a', 'Der Zug war ausnahmsweise pünktlich.', 'Tren bu sefer dakikti.', 'pünktlich', 61],
  ['Umzug', 'nm', 'Beim Umzug ist ein Glas kaputtgegangen.', 'Taşınırken bir bardak kırıldı.', 'Umzug', 205],
  ['verlieren', 'v', 'Wir haben das Spiel leider verloren.', 'Maalesef maçı kaybettik.', 'verloren', 77],
  ['Meldegebühr', 'nf', 'Dazu kommt noch die Meldegebühr.', '', 'Meldegebühr', 402],
  ['trotzdem', 'd', 'Es regnet, trotzdem gehen wir raus.', 'Yağmur yağıyor, yine de dışarı çıkıyoruz.', 'trotzdem', 18],
  ['Eltern', 'n', 'Meine Eltern wohnen in Köln.', 'Annemle babam Köln’de oturuyor.', 'Eltern', 9],
  ['sich beeilen', 'v', 'Wir müssen uns beeilen!', 'Acele etmeliyiz!', 'beeilen', 121]
];
const VID = ['m9rk87XbqhY','6tAMFeWl55o','EhOONXEZRTA','yY6Ej8ovVU8','G-WTBhyoK7o'];
const out = []; let vi = 0;
for (const [w, cls, de, tr, form, t] of EX) {
  const id = await send('find', { key: w.replace(/^sich /, '') + '|' + cls });
  if (id == null) { out.push('YOK ' + w + '|' + cls); continue; }
  const r = await send('save', { id, ex: { de, tr, form, title: 'Eine Wohnung finden in Berlin | Easy German 605', url: 'https://www.youtube.com/watch?v=' + VID[vi++ % 5], t } });
  out.push([r.k, r.tr, r.pl && r.pl[0]].join(' · '));
}
const day = 864e5, now = Date.now(), put = {};
[540, 0, 1500, 1325, 48, 2100, 840].forEach((l, i) => { const d = new Date(now - (6 - i) * day).toLocaleDateString('sv'); (put['days:' + d.slice(0, 7)] ||= {})[d.slice(8)] = { l, r: i * 2, ok: i, n: 2, s: i === 6 ? 2 : 1 }; });
await browser.storage.local.set(put);
for (const v of [
  { id: 'G-WTBhyoK7o', title: 'Ein Tag in Hamburg', channel: 'Easy German', sec: 1200, cov: 84, fresh: 17, pos: 1100, at: now - 5 * day },
  { id: 'yY6Ej8ovVU8', title: 'Deutsch lernen im Alltag', channel: 'DW', sec: 900, cov: 0, fresh: 0, pos: 300, at: now - 3 * day },
  { id: 'EhOONXEZRTA', title: 'Nachrichten in Einfacher Sprache', channel: 'NDR', sec: 600, cov: 78, fresh: 41, pos: 0, at: now - 2 * day },
  { id: '6tAMFeWl55o', title: 'Was machst du am Wochenende? Eine lange Überschrift, die über zwei Zeilen läuft und dann abgeschnitten wird', channel: 'Easy German', sec: 700, cov: 91, fresh: 9, pos: 700, at: now - day },
  { id: 'm9rk87XbqhY', title: 'Eine Wohnung finden in Berlin | Easy German 605', channel: 'Easy German', sec: 1390, cov: 87, fresh: 24, pos: 760, at: now - 3600e3, de: 'Danach schauen wir uns die Wohnung an.', trl: 'Sonra daireye bakıyoruz.' }
]) await send('video', { v });
const mk = (n, base) => Array.from({ length: n }, (_, i) => [i * 4, i * 4 + 3.6, base[i % base.length][0], base[i % base.length][1]]);
const T = [
  ['Guten Morgen, hast du gut geschlafen?', 'Günaydın, iyi uyudun mu?'],
  ['Ich habe mich gestern mit meiner Schwester getroffen.', 'Dün kız kardeşimle buluştum.'],
  ['Danach schauen wir uns die Wohnung an.', 'Sonra daireye bakıyoruz.'],
  ['Das kommt überhaupt nicht in Frage!', 'Bu kesinlikle söz konusu olamaz!'],
  ['Er freut sich schon seit Wochen auf den Urlaub.', 'Haftalardır tatile seviniyor.'],
  ['Kannst du bitte das Fenster zumachen?', 'Pencereyi kapatır mısın lütfen?'],
  ['Sie hat vor, im Sommer nach Hamburg zu ziehen.', 'Yazın Hamburg’a taşınmayı düşünüyor.'],
  ['Wir müssen uns auf das Wesentliche konzentrieren.', 'Asıl önemli olana odaklanmalıyız.']
];
await send('settings', { p: { texts: true } });
await send('shelve', { d: { id: 'yt:m9rk87XbqhY', kind: 'video', title: 'Eine Wohnung finden in Berlin | Easy German 605', by: 'Easy German', url: 'https://www.youtube.com/watch?v=m9rk87XbqhY', sec: 1390, lines: mk(210, T) } });
await send('shelve', { d: { id: 'yt:EhOONXEZRTA', kind: 'video', title: 'Nachrichten in Einfacher Sprache', by: 'NDR', url: 'https://www.youtube.com/watch?v=EhOONXEZRTA', sec: 600, lines: mk(90, T).map((l, i) => i % 3 ? l : [l[0], l[1], l[2], '']) } });
await send('shelve', { d: { id: 'film:abend', kind: 'file', title: 'Ein langer Abend', by: '', sec: 5400, lines: mk(640, T), done: 5400, lang: 'de' } });
await send('shelve', { d: { id: 'web:tages', kind: 'page', title: 'Warum die Bahn im Winter so oft zu spät kommt', by: 'example.org', url: 'https://example.org/bahn', text: T.map(x => x[0]).join(' ') + '\n\n' + T.slice().reverse().map(x => x[0]).join(' ') + '\n\n' + T.map(x => x[0]).join(' ') } });
await send('shelve', { d: { id: 'metin:brief', kind: 'text', title: 'Brief an die Hausverwaltung', text: 'Sehr geehrte Damen und Herren,\n\nseit letzter Woche ist die Heizung in unserer Wohnung ausgefallen. Bitte kümmern Sie sich so schnell wie möglich darum.\n\nMit freundlichen Grüßen' } });
const q = [];
for (const [i, x] of T.entries()) q.push(await send('saveQuote', { d: { de: x[0], tr: x[1], title: i % 2 ? 'Nachrichten in Einfacher Sprache' : 'Eine Wohnung finden in Berlin | Easy German 605', url: 'https://www.youtube.com/watch?v=m9rk87XbqhY', vid: 'm9rk87XbqhY', t: 30 + i * 47, channel: 'Easy German' } }));
return { shelf: (await send('shelf')).length, quotes: (await send('quotes')).length, q: q[0] };
