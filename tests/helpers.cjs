const fs = require('fs'), path = require('path');
const EXT = path.join(__dirname, '../extension');
for (const f of ['core', 'captions', 'dict', 'bund', 'satz', 'grammar', 'store', 'export', 'wortgarten']) require(path.join(EXT, 'lib', f + '.js'));
const Z = globalThis.Zeile;
const load = p => fs.promises.readFile(path.join(EXT, 'dict', p)).then(b => b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
let dict;
/** storage.local stand-in that copies like the real one */
function area(data = {}) {
  const copy = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
  return {
    data,
    async get(k) { if (k == null) return copy(data); const o = {}; for (const x of [].concat(k)) if (x in data) o[x] = copy(data[x]); return o; },
    async set(o) { for (const k in o) data[k] = copy(o[k]); },
    async remove(k) { for (const x of [].concat(k)) delete data[x]; }
  };
}
module.exports = { Z, area, dict: () => dict ||= Z.openDict(load), EXT };
