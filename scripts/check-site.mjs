// Checks the built site in dist/.   node scripts/check-site.mjs
// Every page: language, title, description, one h1, no visible entry numbers,
// every internal link and asset resolves. Today's pages carry the right content
// with no script. The offline file holds both complete collections and needs
// nothing from the network.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadCollections } from '../src/content.mjs';
import { entryFor, parseISO, isRevealed } from '../site/js/core.mjs';

const OUT = new URL('../dist/', import.meta.url).pathname;
const BASE = (process.env.BASE_PATH || '').replace(/\/$/, '');
const data = loadCollections();
let errors = 0;
const err = (m) => { errors++; console.error('  ✗ ' + m); };

const files = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } })(OUT);
const pages = files.filter((f) => f.endsWith('.html') && !f.includes('/download/'));
const rel = (f) => f.slice(OUT.length - 1);

const resolves = (url) => {
  let p = url.split('#')[0].split('?')[0];
  if (!p) return true;
  if (BASE && !p.startsWith(BASE + '/') && p !== BASE) return false;
  p = p.slice(BASE.length) || '/';
  const f = join(OUT, decodeURI(p));
  return (existsSync(f) && statSync(f).isFile()) || existsSync(join(f, 'index.html'));
};
const text = (h) => h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

const titles = new Map();
for (const f of pages) {
  const h = readFileSync(f, 'utf8'), at = rel(f);
  if (!/<html lang="en">/.test(h)) err(`${at}: no lang`);
  const title = /<title>([^<]+)<\/title>/.exec(h)?.[1];
  if (!title) err(`${at}: no title`);
  else if (titles.has(title) && !at.endsWith('404.html')) err(`${at}: same title as ${titles.get(title)}`); else titles.set(title, at);
  if (!/<meta name="description" content="[^"]{20,}"/.test(h)) err(`${at}: no description`);
  const h1 = (h.match(/<h1[\s>]/g) || []).length;
  if (h1 !== 1) err(`${at}: ${h1} h1 elements`);
  if (/<img(?![^>]*\balt=)/.test(h)) err(`${at}: image without alt`);
  const visible = text(h);
  if (/\bNo\.\s*\d|\b(?:Omen|Experiment|Entry)\s*#?\d{1,4}\b|#\d{1,4}\b/.test(visible)) err(`${at}: shows an entry number`);
  for (const m of h.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const u = m[1].replace(/&amp;/g, '&');
    if (/^(https?:|mailto:|data:|#)/.test(u)) continue;
    if (!resolves(u)) err(`${at}: broken link ${u}`);
  }
}

// Today, with no script: the right entries are in the HTML.
const home = readFileSync(join(OUT, 'index.html'), 'utf8');
const built = parseISO(/data-day="([\d-]+)"/.exec(home)?.[1]);
if (!built) err('index.html: no build day');
else {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/'/g, '&#39;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  for (const key of ['omens', 'experiments']) {
    const e = entryFor(data[key], built);
    if (!home.includes(esc(e.title))) err(`index.html: today's ${key} "${e.title}" is not in the page`);
    if (!home.includes(esc(key === 'omens' ? e.omen : e.experiment))) err(`index.html: today's ${key} text is not in the page`);
  }
  // Every revealed entry has its own page; no unrevealed one does.
  for (const [key, dir] of [['omens', 'omen'], ['experiments', 'experiment']])
    data[key].entries.forEach((e, i) => {
      const has = existsSync(join(OUT, dir, e.id, 'index.html'));
      if (isRevealed(data[key], i, built) !== has) err(`${dir}/${e.id}: ${has ? 'published before its day' : 'missing its page'}`);
    });
}

// The collection data and the offline file.
const json = JSON.parse(readFileSync(join(OUT, 'data/drift.json'), 'utf8'));
for (const key of ['omens', 'experiments']) if (json[key].entries.length !== data[key].entries.length) err(`data/drift.json: ${key} incomplete`);
const off = readFileSync(join(OUT, 'download/the-daily-drift.html'), 'utf8');
const payload = /window\.DRIFT_DATA = (\{.*?\});<\/script>/s.exec(off)?.[1];
if (!payload) err('offline file: no collection inside');
else {
  const d = JSON.parse(payload);
  for (const key of ['omens', 'experiments']) if (d[key].entries.length !== data[key].entries.length) err(`offline file: ${key} has ${d[key].entries.length} entries`);
}
if (/<script[^>]+src=|<link[^>]+rel="stylesheet"|url\("(?!data:)/.test(off)) err('offline file: loads something from outside itself');
if (/^\s*(import|export)\s/m.test(off)) err('offline file: still contains module syntax');
const sw = readFileSync(join(OUT, 'sw.js'), 'utf8');
for (const p of JSON.parse(/const SHELL = (\[.*?\])/.exec(sw)?.[1] || '[]')) if (!resolves(p)) err(`sw.js: shell file missing ${p}`);

console.log(`${pages.length} pages, ${files.length} files checked`);
console.log(errors ? `✗ ${errors} problem(s)` : '✓ the built site is sound');
process.exit(errors ? 1 : 0);
