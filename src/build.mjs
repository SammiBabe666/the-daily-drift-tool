// ─────────────────────────────────────────────────────────────
// Builds the Daily Drift into dist/:
//   · a static website (every page already holds its content, so it reads
//     with JavaScript off), with an offline service worker and app manifest;
//   · dist/download/the-daily-drift.html, the whole Drift in one file that
//     opens by double-click on Windows or Mac with no internet connection.
//
//   node src/build.mjs                       build for today (Eastern time)
//   DAILY_DATE=2027-03-14 node src/build.mjs build as if it were that day
//   BASE_PATH=/the-daily-drift-tool          serve from a sub-folder (GitHub Pages)
//   SITE_URL=https://example.com             the public address (canonical links, sharing)
// ─────────────────────────────────────────────────────────────
import { mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, cpSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { loadCollections } from './content.mjs';
import { parseISO, toISO, siteToday, addDays, firstStart, datesBetween, isRevealed, SITE_TZ_LABEL } from '../site/js/core.mjs';
import { esc, page, pageTitle, routePath } from '../site/js/render.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const OUT = join(ROOT, 'dist');
const BASE = (process.env.BASE_PATH || '').replace(/\/$/, '');
const SITE_URL = (process.env.SITE_URL || 'https://sammibabe666.github.io').replace(/\/$/, '') + BASE;
const PUBLIC_URL = process.env.PUBLIC_URL || 'https://sammibabe666.github.io/the-daily-drift-tool';
export const today = (process.env.DAILY_DATE && parseISO(process.env.DAILY_DATE)) || siteToday();

const data = loadCollections(ROOT);
const cols = [data.omens, data.experiments];
const href = (r) => BASE + routePath(r);
const ctx = { data, today, href, state: {} };

const write = (rel, content) => {
  const f = join(OUT, rel);
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, content);
};

// ── Shared pieces of every page ──
const MOTH = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs><symbol id="moth" viewBox="0 0 120 80">
<g fill="currentColor"><path d="M60 18c-3-6-7-9-10-8 2 1 5 4 7 9z" opacity=".7"/><path d="M60 18c3-6 7-9 10-8-2 1-5 4-7 9z" opacity=".7"/>
<path d="M57 26C44 8 18 2 6 8c-5 3-3 12 4 20 8 9 22 14 36 13 7-1 11-6 11-15z" opacity=".92"/><path d="M63 26C76 8 102 2 114 8c5 3 3 12-4 20-8 9-22 14-36 13-7-1-11-6-11-15z" opacity=".92"/>
<path d="M57 40c-12 1-26 8-31 18-3 7 1 13 8 12 10-1 20-12 24-24z" opacity=".75"/><path d="M63 40c12 1 26 8 31 18 3 7-1 13-8 12-10-1-20-12-24-24z" opacity=".75"/><ellipse cx="60" cy="38" rx="3.2" ry="17"/></g>
<g fill="none" stroke="#09080c" stroke-width="1" opacity=".55"><circle cx="32" cy="22" r="6"/><circle cx="88" cy="22" r="6"/><circle cx="32" cy="22" r="2"/><circle cx="88" cy="22" r="2"/>
<path d="M14 14c12 2 26 8 38 16M106 14c-12 2-26 8-38 16M30 60c6-6 14-10 24-14M90 60c-6-6-14-10-24-14"/></g></symbol></defs></svg>`;

const NAV = [['today', 'Today'], ['archive', 'Archive'], ['saved', 'Kept'], ['about', 'About']];
const header = (link, current) => `<a class="skip" href="#drift">Skip to the pages</a>
<header class="top"><a class="brand" href="${esc(link({ name: 'today' }))}"><svg class="moth" viewBox="0 0 120 80" aria-hidden="true" focusable="false"><use href="#moth"/></svg><span>The Daily Drift</span></a>
<nav class="nav" aria-label="The Daily Drift">${NAV.map(([n, l]) => `<a href="${esc(link({ name: n }))}" data-nav="${n}"${n === current ? ' aria-current="page"' : ''}>${l}</a>`).join('')}<a class="nav-home" href="https://noladrift.com/">noladrift.com ↗</a></nav></header>`;
const footer = `<footer class="foot"><svg class="moth" viewBox="0 0 120 80" aria-hidden="true" focusable="false"><use href="#moth"/></svg>
<p>The Daily Drift · by <a href="https://noladrift.com/">Nola Drift</a> · haunted comfort for the hours between</p>
<p class="mono">pages turn at midnight, ${esc(SITE_TZ_LABEL)}, for everyone</p></footer>`;

function describe(r) {
  const find = (key, id) => data[key].entries.find((e) => e.id === id);
  const cut = (s) => (s.length > 155 ? s.slice(0, s.lastIndexOf(' ', 152)) + '…' : s);
  if (r.name === 'omen') return cut(find('omens', r.id)?.omen || '');
  if (r.name === 'experiment') return cut(find('experiments', r.id)?.experiment || '');
  return {
    today: 'One omen and one creative experiment every day from Nola Drift: a passage to sit with, and something to try with your hands, ears or imagination.',
    day: `The omen and the experiment from ${r.date} in Nola Drift’s Daily Drift.`,
    archive: 'Every omen and experiment that has surfaced in the Daily Drift so far: a calendar, search and random rediscovery.',
    saved: 'The omens and experiments you kept, tried and wrote beside, saved only in your own browser.',
    about: 'How the Daily Drift works, and how to keep it on Windows or Mac and use it offline.',
  }[r.name] || 'The Daily Drift by Nola Drift.';
}

const cssHash = () => createHash('sha1').update(readFileSync(join(ROOT, 'site/css/drift.css'))).digest('hex').slice(0, 8);

function html(route, { routeAttr = JSON.stringify(route), noindex = false, canonical = true } = {}) {
  const title = pageTitle(route, ctx);
  const desc = describe(route);
  const url = SITE_URL + routePath(route);
  const v = cssHash();
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${canonical ? `<link rel="canonical" href="${esc(url)}">` : ''}${noindex ? '<meta name="robots" content="noindex">' : ''}
<meta property="og:type" content="website"><meta property="og:site_name" content="The Daily Drift">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(SITE_URL)}/og.jpg"><meta property="og:image:alt" content="Nola Drift, The Daily Drift">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#09080c">
<link rel="manifest" href="${BASE}/manifest.webmanifest">
<link rel="icon" href="${BASE}/favicon.png"><link rel="apple-touch-icon" href="${BASE}/apple-touch-icon.png">
<link rel="preload" href="${BASE}/fonts/grenze-gotisch.woff" as="font" type="font/woff" crossorigin>
<link rel="stylesheet" href="${BASE}/css/drift.css?v=${v}">
<script type="module" src="${BASE}/js/app.mjs?v=${v}"></script>
</head>
<body class="route-${route.name}">
${MOTH}
${header(href, route.name === 'day' ? 'today' : route.name)}
<main id="drift" tabindex="-1" data-base="${esc(BASE)}" data-day="${toISO(today)}" data-site-url="${esc(PUBLIC_URL)}" data-route="${esc(routeAttr)}">
${route.name === 'missing' ? page(route, ctx) : page(route, ctx, { offlineFile: BASE + '/download/the-daily-drift.html', webUrl: PUBLIC_URL })}
</main>
<noscript><p class="note">You are reading the pages prepared for ${esc(toISO(today))} (${esc(SITE_TZ_LABEL)}). Turn on JavaScript to keep pages, write notes, search, and use the calendar.</p></noscript>
${footer}
</body>
</html>
`;
}

// ── The single offline file: everything inlined, routes in #/hash ──
function bundle() {
  const files = ['core.mjs', 'taxonomy.mjs', 'render.mjs', 'app.mjs'];
  const code = files.map((f) => {
    let s = readFileSync(join(ROOT, 'site/js', f), 'utf8');
    s = s.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];[ \t]*$/gm, '');
    s = s.replace(/^export (?=(async )?(const|function|let|class))/gm, '');
    if (/^\s*(import|export)\b/m.test(s)) throw new Error(`bundle: ${f} still has import/export`);
    return `// ── ${f} ──\n${s}`;
  }).join('\n');
  return `(function(){\n'use strict';\n${code}\n})();`;
}

function offlineFile() {
  const fontData = (f) => `data:font/woff;base64,${readFileSync(join(ROOT, 'site/fonts', f)).toString('base64')}`;
  const css = readFileSync(join(ROOT, 'site/css/drift.css'), 'utf8').replace(/url\("\.\.\/fonts\/([^"]+)"\)/g, (_, f) => `url("${fontData(f)}")`);
  const fileHref = (r) => '#' + routePath(r);
  const fctx = { ...ctx, href: fileHref };
  const payload = JSON.stringify({ siteUrl: PUBLIC_URL, built: toISO(today), omens: data.omens, experiments: data.experiments }).replace(/</g, '\\u003c');
  const icon = `data:image/png;base64,${readFileSync(join(ROOT, 'site/favicon.png')).toString('base64')}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The Daily Drift · Nola Drift</title>
<meta name="description" content="The Daily Drift by Nola Drift: one omen and one experiment every day. This copy works offline.">
<link rel="icon" href="${icon}">
<style>${css}</style>
</head>
<body class="offline-file">
${MOTH}
${header(fileHref, 'today')}
<main id="drift" tabindex="-1" data-day="${toISO(today)}">
${page({ name: 'today' }, fctx)}
</main>
<noscript><p class="note">This offline Drift needs JavaScript to turn its pages. You are seeing the pages for ${esc(toISO(today))}.</p></noscript>
${footer}
<script>window.DRIFT_DATA = ${payload};</script>
<script>${bundle()}</script>
</body>
</html>
`;
}

// ── Build ──
export function build() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  for (const d of ['css', 'fonts', 'js']) cpSync(join(ROOT, 'site', d), join(OUT, d), { recursive: true });
  for (const f of ['favicon.png', 'apple-touch-icon.png', 'icon-512.png', 'og.jpg']) if (existsSync(join(ROOT, 'site', f))) cpSync(join(ROOT, 'site', f), join(OUT, f));

  write('data/drift.json', JSON.stringify({ siteUrl: PUBLIC_URL, built: toISO(today), omens: data.omens, experiments: data.experiments }));

  const pages = [];
  const add = (route, opts) => { write(routePath(route).replace(/^\//, '') + 'index.html', html(route, opts)); pages.push(route); };
  add({ name: 'today' });
  for (const d of datesBetween(firstStart(cols), today)) add({ name: 'day', date: toISO(d) });
  for (const [key, name] of [['omens', 'omen'], ['experiments', 'experiment']])
    data[key].entries.forEach((e, i) => { if (isRevealed(data[key], i, today)) add({ name, id: e.id }); });
  add({ name: 'archive' });
  add({ name: 'saved' }, { noindex: true });
  add({ name: 'about' });
  write('404.html', html({ name: 'missing' }, { routeAttr: 'path', noindex: true, canonical: false }));

  const off = offlineFile();
  write('download/the-daily-drift.html', off);

  // App manifest + service worker (offline for the website and the installed app).
  write('manifest.webmanifest', JSON.stringify({
    name: 'The Daily Drift', short_name: 'Daily Drift', description: 'One omen and one experiment every day, from Nola Drift.',
    start_url: BASE + '/', scope: BASE + '/', display: 'standalone', background_color: '#09080c', theme_color: '#09080c',
    icons: [{ src: BASE + '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }, { src: BASE + '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
  }, null, 2));
  const version = createHash('sha1').update(readFileSync(join(OUT, 'data/drift.json'))).update(cssHash()).update(readFileSync(join(ROOT, 'site/js/app.mjs'))).update(readFileSync(join(ROOT, 'site/js/render.mjs'))).digest('hex').slice(0, 10);
  const shell = ['/', '/archive/', '/kept/', '/about/', '/404.html', '/data/drift.json', '/css/drift.css', '/js/core.mjs', '/js/taxonomy.mjs', '/js/render.mjs', '/js/app.mjs', '/manifest.webmanifest', '/favicon.png', ...readdirSync(join(ROOT, 'site/fonts')).filter((f) => f.endsWith('.woff')).map((f) => '/fonts/' + f)];
  write('sw.js', readFileSync(join(ROOT, 'site/sw.template.js'), 'utf8').replace('__VERSION__', version).replace('__BASE__', BASE).replace('__SHELL__', JSON.stringify(shell)));

  write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.filter((r) => r.name !== 'saved').map((r) => `<url><loc>${esc(SITE_URL + routePath(r))}</loc>${r.name === 'today' ? `<lastmod>${toISO(today)}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
  write('.nojekyll', '');
  return { pages: pages.length, today: toISO(today), offlineBytes: Buffer.byteLength(off) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = build();
  console.log(`built ${r.pages} pages for ${r.today} → dist/  (offline file ${(r.offlineBytes / 1024).toFixed(0)} KB)`);
}
