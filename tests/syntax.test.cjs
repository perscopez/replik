'use strict';
/* Every script of the extension must at least parse: a page that is only loaded in Safari is seen by no other test. */
const { test } = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const EXT = path.join(__dirname, '../extension');
const scripts = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(f => f.isDirectory() ? scripts(path.join(dir, f.name)) : f.name.endsWith('.js') ? [path.join(dir, f.name)] : []);

test('every script of the extension parses, and every page finds the files it loads', () => {
  const files = scripts(EXT);
  assert.ok(files.length > 40, 'the scripts were not found');
  for (const f of files) assert.doesNotThrow(() => new vm.Script(fs.readFileSync(f, 'utf8'), { filename: f }), path.relative(EXT, f));
  for (const page of fs.readdirSync(path.join(EXT, 'pages')).filter(f => f.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(EXT, 'pages', page), 'utf8');
    for (const [, url] of html.matchAll(/(?:src|href)="([^"#?:]+\.(?:js|css|png|svg))"/g)) assert.ok(fs.existsSync(path.join(EXT, 'pages', url)), page + ' → ' + url);
  }
});
