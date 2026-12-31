'use strict';
/* Stand-in video sites on 127.0.0.1: four ports = four origins (A page, B and C frames, D player and CDN). Silent media from $MEDIA, subtitles made here. */
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const cases = require('./cases.cjs');

const DE = [
  'Guten Abend und herzlich willkommen bei uns.', 'Wir müssen früh aufstehen, weil die Züge überfüllt sind.', 'Kannst du bitte die Tür aufmachen? Es ist sehr warm.',
  'Gestern habe ich meine Schwester am Bahnhof abgeholt.', 'Der Film fängt um acht Uhr an und hört erst spät auf.', 'Das geht mir langsam wirklich auf die Nerven.',
  'Entweder kommst du mit, oder du bleibst zu Hause.', 'Sie stellt sich morgen den neuen Nachbarn vor.'
];
const EN = [
  'Good evening and welcome to our house.', 'We have to get up early because the trains are full.', 'Could you open the door, please? It is very warm.',
  'Yesterday I picked up my sister at the station.', 'The film starts at eight and only ends late.', 'This is slowly getting on my nerves.',
  'Either you come with us or you stay at home.', 'Tomorrow she will introduce herself to the new neighbours.'
];
const stamp = (s, c) => [s / 3600, s / 60 % 60, s % 60].map(n => String(Math.floor(n)).padStart(2, '0')).join(':') + c + String(Math.round(s % 1 * 1000)).padStart(3, '0');
const cues = (lines, shift = 0) => Array.from({ length: 160 }, (_, i) => [i * 4 + 0.5, i * 4 + 3.9, lines[(i + shift) % lines.length]]);
const vtt = (lines, shift) => 'WEBVTT\n\n' + cues(lines, shift).map(([a, b, t]) => `${stamp(a, '.')} --> ${stamp(b, '.')}\n${t}\n`).join('\n');
const srt = (lines, shift) => cues(lines, shift).map(([a, b, t], i) => `${i + 1}\n${stamp(a, ',')} --> ${stamp(b, ',')}\n${t}\n`).join('\r\n');
const cp1252 = s => Buffer.from([...s].map(c => ({ '„': 0x84, '“': 0x93, '…': 0x85, '’': 0x92 })[c] ?? c.charCodeAt(0)));
const sprites = () => 'WEBVTT\n\n' + Array.from({ length: 130 }, (_, i) => `${stamp(i * 5, '.')} --> ${stamp(i * 5 + 5, '.')}\nframes/sheet-${i >> 4}.jpg#xywh=${i % 4 * 160},${(i >> 2) % 4 * 90},160,90\n`).join('\n');

const SUBS = {
  'de.vtt': () => vtt(DE), 'en.vtt': () => vtt(EN), 'de2.vtt': () => vtt(DE, 3), 'deutsch.srt': () => srt(DE),
  'alt.srt': () => cp1252(srt(DE.map((t, i) => i === 2 ? '„Kannst du bitte die Tür öffnen?“ Es ist schön warm…' : t))),
  'thumbnails.vtt': sprites, 'vtt_93412.vtt': sprites
};
const TYPES = { '.mp4': 'video/mp4', '.vtt': 'text/vtt; charset=utf-8', '.srt': 'text/plain', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml' };
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self'; connect-src 'self'; frame-src http://127.0.0.1:*";

function start(media, base = 8871) {
  const origins = [0, 1, 2, 3].map(i => `http://127.0.0.1:${base + i}`), [A, B, C, D] = origins;
  const fill = s => s.replace(/\{\{([ABCD])\}\}/g, (_, k) => ({ A, B, C, D })[k]);
  const serve = (req, res) => {
    const u = new URL(req.url, A), name = path.basename(u.pathname), head = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
    const send = (code, type, body, more) => { res.writeHead(code, { ...head, 'Content-Type': type, 'Content-Length': Buffer.byteLength(body), ...more }); res.end(req.method === 'HEAD' ? undefined : body); };
    if (u.pathname.startsWith('/subs/') && SUBS[name]) return send(200, TYPES[path.extname(name)], SUBS[name]());
    if (u.pathname.startsWith('/assets/') && fs.existsSync(path.join(__dirname, name))) return send(200, TYPES[path.extname(name)], fs.readFileSync(path.join(__dirname, name)));
    if (u.pathname.startsWith('/p/')) {
      const c = cases[name];
      if (!c) return send(404, 'text/plain', 'no such page');
      return send(200, TYPES['.html'], fill(cases.html(c)), c.csp ? { 'Content-Security-Policy': CSP } : {});
    }
    if (u.pathname.startsWith('/media/')) {
      const file = path.join(media, name);
      if (!fs.existsSync(file)) return send(404, 'text/plain', 'no media');
      const size = fs.statSync(file).size, m = /^bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
      const a = m ? (m[1] ? +m[1] : size - +m[2]) : 0, b = m && m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
      res.writeHead(m ? 206 : 200, { ...head, 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1, ...(m ? { 'Content-Range': `bytes ${a}-${b}/${size}` } : {}) });
      if (req.method === 'HEAD') return res.end();
      return fs.createReadStream(file, { start: a, end: b }).pipe(res);
    }
    send(404, 'text/plain', 'not here');
  };
  const servers = origins.map((_, i) => http.createServer(serve).listen(base + i, '127.0.0.1'));
  return { origins, close: () => servers.forEach(s => { s.closeAllConnections(); s.close(); }) };
}

module.exports = { start, DE, EN };
if (require.main === module) { const s = start(process.argv[2] || '/tmp/replik-lab/media/sites', +process.argv[3] || 8871); console.log(s.origins.join(' ')); }
