'use strict';
/* Safari's content blockers also look at the files of an extension. A script called analyse.js was stopped by EasyPrivacy and Zeile stood still,
   so no file may have a name that sounds like advertising or counting visitors. The full check against the real lists: tools/blockers.cjs */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const EXT = path.join(__dirname, '..', 'extension'), read = f => fs.readFileSync(path.join(EXT, f), 'utf8');
const files = fs.readdirSync(EXT, { recursive: true, withFileTypes: true }).filter(f => f.isFile() && !f.name.startsWith('.')).map(f => path.relative(EXT, path.join(f.parentPath, f.name)));
const BAD = /analy[sz]|statisti|metric|telemetr|track|count(er)?\b|beacon|pixel|banner|advert|sponsor|promo|affiliate|cookie|consent|newsletter|social|(^|[^a-z])(ads?|stats?|log|logger|event|events|collect|ping)([^a-z]|$)/i;

test('no file sounds like something a content blocker stops', () => {
  assert.ok(files.length > 20);
  assert.deepEqual(files.filter(f => BAD.test(f)), []);
  const chrome = fs.readdirSync(path.join(EXT, '../chrome')).filter(f => /\.(js|html|json)$/.test(f));
  assert.deepEqual(chrome.filter(f => BAD.test(f)), []);
  assert.ok(BAD.test('lib/analyse.js') && BAD.test('ui/ad.js') && !BAD.test('pages/words.js'));
});

test('only YouTube has dedicated scripts; the generic video probe covers other pages and frames', () => {
  const scripts = JSON.parse(read('manifest.json')).content_scripts;
  const youtube = ['*://www.youtube.com/*', '*://m.youtube.com/*'];
  const probe = scripts.find(s => s.js.includes('youtube/probe.js'));
  assert.ok(probe && probe.all_frames);
  assert.deepEqual(probe.matches.slice().sort(), ['http://*/*', 'https://*/*']);
  assert.deepEqual(probe.exclude_matches, youtube);
  for (const s of scripts) if (s !== probe) assert.deepEqual(s.matches, youtube);
  assert.ok(scripts.some(s => s.world === 'MAIN' && s.js.includes('youtube/bridge.js')));
  assert.ok(scripts.some(s => s.js.includes('youtube/app.js')));
});

test('every file that is asked for is there', () => {
  const m = JSON.parse(read('manifest.json')), want = new Set(m.content_scripts.flatMap(c => [...c.js || [], ...c.css || []]));
  for (const f of files.filter(f => f.endsWith('.html'))) for (const [, u] of read(f).matchAll(/(?:src|href)="([^"#:]+)"/g)) want.add(path.join(path.dirname(f), u));
  for (const [, u] of read('background.js').matchAll(/'((?:lib|ui|reader)\/[\w.-]+\.js)'/g)) want.add(u);
  assert.ok(want.size > 15, [...want].join(' '));
  assert.deepEqual([...want].filter(f => !files.includes(f)), []);
});

test('the background notices when one of its scripts was stopped', () => {
  const own = [...read('background.html').matchAll(/src="lib\/(\w+)\.js"/g)].map(m => m[1]).sort();
  const table = read('background.js').match(/Object\.entries\(\{([^}]+)\}\)/)[1], known = [...table.matchAll(/(\w+):\s*'/g)].map(m => m[1]).sort();
  assert.deepEqual(known, own);
});
