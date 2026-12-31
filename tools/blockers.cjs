/* Which public ad-block rules would hit Zeile? Safari's content blockers also filter an extension's own files and requests:
   a file called analyse.js never loads there (EasyPrivacy, "/analyse.js").

   node tools/blockers.cjs <folder> --get    download the lists into the folder, then check
   node tools/blockers.cjs <folder>          check against the lists (*.txt) in the folder */
'use strict';
const fs = require('fs'), path = require('path');
const EXT = path.join(__dirname, '..', 'extension'), dir = process.argv[2];
if (!dir) { console.error('node tools/blockers.cjs <folder> [--get]'); process.exit(2); }

const UBO = 'https://ublockorigin.github.io/uAssets/filters/', ADG = 'https://filters.adtidy.org/extension/ublock/filters/', EASY = 'https://easylist.to/';
const LISTS = {
  easylist: EASY + 'easylist/easylist.txt', easyprivacy: EASY + 'easylist/easyprivacy.txt', 'easylist-germany': EASY + 'easylistgermany/easylistgermany.txt', 'fanboy-social': EASY + 'easylist/fanboy-social.txt',
  'fanboy-annoyance': 'https://secure.fanboy.co.nz/fanboy-annoyance.txt', 'abp-anticv': 'https://easylist-downloads.adblockplus.org/abp-filters-anti-cv.txt', 'adblock-custom': 'https://cdn.adblockcdn.com/filters/adblock_custom.txt',
  ...Object.fromEntries(['filters', 'privacy', 'badware', 'quick-fixes', 'unbreak', 'annoyances-others', 'annoyances-cookies'].map(n => ['ubo-' + n, UBO + n + '.txt'])),
  ...Object.fromEntries([2, 3, 4, 6, 13, 14, 17, 18, 19, 20, 21, 22].map(n => ['adguard-' + n, ADG + n + '.txt']))
};

/* ---------- what Zeile asks for ---------- */
const files = fs.readdirSync(EXT, { recursive: true, withFileTypes: true }).filter(f => f.isFile() && !f.name.startsWith('.')).map(f => path.relative(EXT, path.join(f.parentPath, f.name)));
const TYPE = { '.js': 'script', '.css': 'stylesheet', '.png': 'image', '.html': 'document', '.json': 'xmlhttprequest', '.bin': 'xmlhttprequest' };
const requests = files.map(f => ({ url: 'safari-web-extension://00000000-0000-4000-8000-000000000000/' + f, type: TYPE[path.extname(f)] || 'other', from: '' }));
const server = JSON.parse(fs.readFileSync(path.join(EXT, 'wortgarten.json'), 'utf8')).url || 'https://example.supabase.co';
for (const [p] of fs.readFileSync(path.join(EXT, 'lib/wortgarten.js'), 'utf8').matchAll(/\/(?:auth|rest)\/v1\/[\w/?=]+/g)) requests.push({ url: server + p, type: 'xmlhttprequest', from: '', third: true });
requests.push({ url: 'https://www.youtube.com/api/timedtext?v=m9rk87XbqhY&caps=asr&exp=xpe&opi=112496729&expire=1&sparams=ip&signature=A.B&key=yt8&kind=asr&lang=de&fmt=json3&potc=1&pot=x&c=WEB', type: 'xmlhttprequest', from: 'youtube.com' });

const names = new Set(), ids = new Set();
for (const f of files.filter(f => /\.(js|css|html)$/.test(f))) {
  const s = fs.readFileSync(path.join(EXT, f), 'utf8');
  if (/\.css$/.test(f) || f === 'ui/style.js') for (const [, c] of s.matchAll(/\.([a-zA-Z][\w-]*)/g)) names.add(c);
  for (const [, t] of s.matchAll(/\bh\('[\w-]*((?:[.#][\w-]+)+)'/g)) for (const [, k, n] of t.matchAll(/([.#])([\w-]+)/g)) (k === '#' ? ids : names).add(n);
  for (const [, k, v] of s.matchAll(/\b(class|id)(?:="|: ')([\w -]+)["']/g)) for (const n of v.split(' ')) (k === 'id' ? ids : names).add(n);
  for (const [, n] of s.matchAll(/classList\.\w+\('([\w-]+)'/g)) names.add(n);
}

/* ---------- rules ---------- */
const all = requests.map(r => r.url).join('\n').toLowerCase();
const esc = s => s.replace(/[.+?${}()|[\]\\/]/g, '\\$&');
const SHORT = { xhr: 'xmlhttprequest', css: 'stylesheet', frame: 'subdocument', doc: 'document', '3p': 'third-party', '1p': '~third-party', 'first-party': '~third-party', strict3p: 'third-party', strict1p: '~third-party', from: 'domain' };
const TYPES = new Set(['script', 'image', 'stylesheet', 'xmlhttprequest', 'document', 'subdocument', 'font', 'media', 'websocket', 'ping', 'object', 'other', 'popup', 'popunder', 'inline-script', 'inline-font', 'webrtc']);
/** rules that do something else than block, or that only fit one server address */
const HARMLESS = /^(ipaddress|csp|removeparam|queryprune|header|permissions|generichide|ghide|specifichide|shide|elemhide|ehide|cookie|stealth|jsinject|urlblock|content|replace|hls|jsonprune|xmlprune|removeheader|badfilter|redirect-rule|uritransform|urltransform|urlskip|extension|genericblock|app|network)\b/;

function hits(line) {
  let body = line, opts = [];
  const o = /^(.*?)\$(~?[\w-]+(?:=[^$]*)?(?:,~?[\w-]+(?:=[^$]*)?)*)$/.exec(line);
  if (o && !(line[0] === '/' && /^\/.*\/$/.test(line))) { body = o[1]; opts = o[2].split(',').map(x => { const no = x[0] === '~', [k, ...v] = (no ? x.slice(1) : x).split('='), n = SHORT[k] || k; return (no ? (n[0] === '~' ? n.slice(1) : '~' + n) : n) + (v.length ? '=' + v.join('=') : ''); }); }
  if (opts.some(x => HARMLESS.test(x))) return [];
  let re;
  if (/^\/.+\/$/.test(body)) { try { re = new RegExp(body.slice(1, -1), opts.includes('match-case') ? '' : 'i'); } catch { return []; } }
  else {
    const part = body.split(/[*^|]+/).reduce((a, b) => b.length > a.length ? b : a, '').toLowerCase();
    if (part && !all.includes(part)) return [];
    let s = body, a = '', z = '';
    if (s.startsWith('||')) { a = '^[^:]+:\\/\\/(?:[^/?#]*\\.)?'; s = s.slice(2); } else if (s[0] === '|') { a = '^'; s = s.slice(1); }
    if (s.endsWith('|')) { z = '$'; s = s.slice(0, -1); }
    if (!s.replace(/\*/g, '') && !opts.length) return [];
    re = new RegExp(a + s.split('*').map(p => p.split('^').map(esc).join('(?:[^\\w.%-]|$)')).join('.*') + z, opts.includes('match-case') ? '' : 'i');
  }
  const types = opts.filter(x => TYPES.has(x)), not = opts.filter(x => x[0] === '~' && TYPES.has(x.slice(1))).map(x => x.slice(1)), sites = (opts.find(x => x.startsWith('domain=')) || '').slice(7).split('|').filter(x => x && x[0] !== '~');
  const to = (opts.find(x => x.startsWith('to=')) || '').slice(3).split('|').filter(x => x && x[0] !== '~');
  return requests.filter(r => re.test(r.url)
    && (!to.length || to.some(d => new URL(r.url).hostname.endsWith('.' + d)))
    && (!types.length || types.includes(r.type)) && !not.includes(r.type)
    && !(opts.includes('third-party') && !r.third) && !(opts.includes('~third-party') && r.third)
    && (!sites.length || r.from && sites.some(d => d === r.from || d === 'www.' + r.from)));
}

/** generic hiding rules made of plain names: ##.name, ###name, ##div[class^="name"] … */
function hides(sel) {
  const m = /^[a-z]*((?:[.#][\w-]+|\[(?:id|class)[\^*$~|]?="?[^"\]]+"?\])+)$/i.exec(sel);
  if (!m) return false;
  return [...m[1].matchAll(/([.#])([\w-]+)|\[(id|class)([\^*$~|]?)="?([^"\]]+)"?\]/g)].every(([, k, n, at, op, v]) => {
    if (k) return (k === '#' ? ids : names).has(n);
    return [...(at === 'id' ? ids : names)].some(x => op === '^' ? x.startsWith(v) : op === '*' ? x.includes(v) : op === '$' ? x.endsWith(v) : x === v);
  });
}

(async () => {
  if (process.argv.includes('--get')) {
    fs.mkdirSync(dir, { recursive: true });
    await Promise.all(Object.entries(LISTS).map(async ([n, u]) => { const r = await fetch(u); if (!r.ok) return console.error(n, r.status); fs.writeFileSync(path.join(dir, n + '.txt'), await r.text()); }));
  }
  const lists = fs.readdirSync(dir).filter(f => f.endsWith('.txt')).sort(); let rules = 0, bad = 0;
  if (!lists.length) { console.error('No lists in ' + dir + ' (use --get)'); process.exit(2); }
  const seen = new Set(), say = s => { if (seen.has(s)) return; seen.add(s); bad++; console.log(s); };
  for (const f of lists) for (let line of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) {
    line = line.trim();
    if (!line || line[0] === '!' || line[0] === '[' || line.startsWith('@@')) continue;
    const cos = /#@?[?$%]*#/.exec(line);
    if (cos) { rules++; if (cos.index === 0 && line.startsWith('##') && hides(line.slice(2))) say(`HIDES   ${line}   (${f})`); continue; }
    if (/^#|\$\$|^(0\.0\.0\.0|127\.0\.0\.1) /.test(line)) continue;
    rules++;
    for (const r of hits(line)) say(`BLOCKS  ${r.url.replace(/^safari-web-extension:\/\/[^/]+\//, '')}   ${line.slice(0, 120)}   (${f})`);
  }
  console.log(`${lists.length} lists, ${rules} rules · ${requests.length} requests, ${names.size} class names, ${ids.size} ids · ${bad ? bad + ' problems' : 'nothing is hit'}`);
  process.exit(bad ? 1 : 0);
})();
