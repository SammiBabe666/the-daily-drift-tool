// Checks the built site in dist/.   node scripts/check-site.mjs
// Every page: language, title, description, one h1, no visible entry numbers,
// every internal link and asset resolves. Today's pages carry the right content
// with no script. The collection data is complete, and nothing
// offline (app manifest, service worker, download) is published.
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
const pages = files.filter((f) => f.endsWith('.html'));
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
  // Google Tag Manager: the Nola Drift container exactly once, script in <head>, noscript right after <body>
  if ((h.match(/googletagmanager\.com\/gtm\.js\?id=/g) || []).length !== 1 || !h.slice(0, h.indexOf('</head>')).includes("'dataLayer','GTM-NVW5WT8J'")) err(`${at}: needs the GTM-NVW5WT8J script exactly once, in <head>`);
  if (!/<body[^>]*>\s*<!-- Google Tag Manager \(noscript\) -->\s*<noscript><iframe src="https:\/\/www\.googletagmanager\.com\/ns\.html\?id=GTM-NVW5WT8J"/.test(h) || (h.match(/ns\.html\?id=/g) || []).length !== 1) err(`${at}: needs the GTM-NVW5WT8J noscript exactly once, right after <body>`);
  if (/\b(?!GTM-NVW5WT8J\b)(GTM-[A-Z0-9]+|G-[A-Z0-9]{6,}|UA-\d{4,}-\d+)\b|gtag\/js|gtag\('config'/.test(h)) err(`${at}: another tag or Analytics id (only GTM-NVW5WT8J belongs here)`);
  if (!(h.indexOf("gtag('consent','default'") > -1 && h.indexOf("gtag('consent','default'") < h.indexOf("'dataLayer','GTM-NVW5WT8J'"))) err(`${at}: consent defaults must come before the GTM script`);
  if (!/\/js\/consent\.js\?v=/.test(h)) err(`${at}: missing the privacy-choices banner (/js/consent.js)`);
  const visible = text(h);
  if (/\bNo\.\s*\d|\b(?:Omen|Experiment|Entry)\s*#?\d{1,4}\b|#\d{1,4}\b/.test(visible)) err(`${at}: shows an entry number`);
  // Absolute addresses (canonical, sharing) must point inside this site, once.
  for (const m of h.matchAll(/(?:rel="canonical" href|property="og:(?:url|image)" content)="([^"]+)"/g)) {
    const path = new URL(m[1]).pathname;
    if (BASE && (!path.startsWith(BASE + '/') || path.startsWith(BASE + BASE + '/'))) err(`${at}: absolute address outside the site or with a doubled folder: ${m[1]}`);
    else if (!resolves(path)) err(`${at}: absolute address does not resolve: ${m[1]}`);
  }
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

// Sitemap entries resolve to built pages.
for (const m of readFileSync(join(OUT, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)) {
  const path = new URL(m[1]).pathname;
  if (!resolves(path)) err(`sitemap.xml: ${m[1]} does not resolve to a built page`);
}

// The collection data; and no offline features.
const json = JSON.parse(readFileSync(join(OUT, 'data/drift.json'), 'utf8'));
for (const key of ['omens', 'experiments']) if (json[key].entries.length !== data[key].entries.length) err(`data/drift.json: ${key} incomplete`);
for (const f of ['sw.js', 'manifest.webmanifest', 'download']) if (existsSync(join(OUT, f))) err(`${f}: the site is web-only, this should not be published`);
for (const f of pages) if (/serviceWorker|rel="manifest"/.test(readFileSync(f, 'utf8'))) err(`${rel(f)}: still refers to offline features`);

// The Daily Tarot's deck (mirrored from the Tarot Room): all 78 cards and their art.
try {
  const deck = JSON.parse(readFileSync(join(OUT, 'tarot/tarot.json'), 'utf8'));
  if (deck.cards?.length !== 78) err(`tarot/tarot.json: ${deck.cards?.length} cards, expected 78`);
  for (const c of deck.cards || []) if (!existsSync(join(OUT, 'tarot/cards', c.slug + '.webp'))) err(`tarot/cards/${c.slug}.webp is missing`);
} catch { err('tarot/tarot.json is missing or unreadable'); }
if (!/data-tarot /.test(home) || !/id="oracle"/.test(home)) err('index.html: the tarot and oracle sections are missing');

console.log(`${pages.length} pages, ${files.length} files checked`);
console.log(errors ? `✗ ${errors} problem(s)` : '✓ the built site is sound');
process.exit(errors ? 1 : 0);
