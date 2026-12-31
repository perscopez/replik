// Writes extension/wortgarten.json: the public address of the Wortgarten server that saved words go to.
// Usage: node tools/wortgarten-config.mjs https://your-wortgarten-site
// The site itself hands this address and its publishable key to every visitor; neither opens an account.
import { writeFile } from 'node:fs/promises';

const arg = process.argv[2];
if (!arg) {
  console.error('Usage: node tools/wortgarten-config.mjs https://your-wortgarten-site');
  process.exit(2);
}
const site = new URL(arg);
const res = await fetch(new URL('/api/sync/config', site), { headers: { accept: 'application/json' } });
if (!res.ok) throw new Error(`${site.host} answered ${res.status}`);
const c = await res.json();
if (!c.ready) throw new Error('This Wortgarten has no cloud sync.');

const url = new URL(c.url), key = String(c.publishableKey || '');
if (url.protocol !== 'https:' || !url.hostname.endsWith('.supabase.co') || url.pathname !== '/' || url.port || url.username || url.password || url.search || url.hash) throw new Error('Unexpected server address');
const anon = () => { try { const p = JSON.parse(Buffer.from(key.split('.')[1], 'base64url')); return p.role === 'anon' && p.iss === 'supabase'; } catch { return false; } };
if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key) && !anon()) throw new Error('This is not a publishable key; it must not go into an extension.');

await writeFile(new URL('../extension/wortgarten.json', import.meta.url), JSON.stringify({ url: url.origin, key }, null, 1) + '\n');
console.log('extension/wortgarten.json written');
