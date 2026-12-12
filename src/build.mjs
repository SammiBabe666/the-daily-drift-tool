// ─────────────────────────────────────────────────────────────
// Builds the Daily Drift into dist/:
//   · a static website (every page already holds its content, so it reads
//     with JavaScript off).
//
//   node src/build.mjs                       build for today (Eastern time)
//   DAILY_DATE=2027-03-14 node src/build.mjs build as if it were that day
//   BASE_PATH=/sub-folder                    serve from a sub-folder (empty on daily.noladrift.com)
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
// SITE_URL may arrive with or without the sub-folder (GitHub's configure-pages gives
// the full base_url, e.g. https://x.github.io/the-daily-drift-tool). Only its origin is
// used; the path always comes from BASE_PATH, so the sub-folder can never be doubled.
// Always https: GitHub reports a new custom domain as http:// until its certificate is issued.
const ORIGIN = new URL(process.env.SITE_URL || 'https://daily.noladrift.com').origin.replace(/^http:/, 'https:');
const SITE_URL = ORIGIN + BASE;
const PUBLIC_URL = (process.env.PUBLIC_URL ? ORIGIN + new URL(process.env.PUBLIC_URL).pathname.replace(/\/$/, '') : SITE_URL);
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
// ── Google Tag Manager ──
// The one container for every Nola Drift page (the same one noladrift.com and the FX Mic Hub
// use). Every page here comes from html() below, so new pages get it automatically. Official
// snippet: script high in <head>, noscript immediately after <body>. Never add a second copy.
const GTM_ID = 'GTM-NVW5WT8J';
// Consent defaults (Google Consent Mode v2), identical on every Nola Drift site: they must run
// before GTM. Denied in the EU/EEA, UK and Switzerland until the visitor chooses in the banner
// (site/js/consent.js, a copy of noladrift.com's), granted elsewhere.
const CONSENT_DEFAULTS = `<!-- Consent defaults: must run before Google Tag Manager (see /js/consent.js) -->
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}
gtag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',wait_for_update:500,region:['AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IE','IT','LV','LT','LU','MT','NL','PL','PT','RO','SK','SI','ES','SE','IS','LI','NO','GB','CH']});
gtag('consent','default',{analytics_storage:'granted',ad_storage:'granted',ad_user_data:'granted',ad_personalization:'granted'});
(function(m){if(m){var v=m[1];gtag('consent','update',{analytics_storage:v,ad_storage:v,ad_user_data:v,ad_personalization:v});}})(document.cookie.match(/(?:^|;\\s*)nd_consent=(granted|denied)/));</script>`;
const GTM_HEAD = `${CONSENT_DEFAULTS}
<!-- Google Tag Manager -->
<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${GTM_ID}');</script>
<!-- End Google Tag Manager -->`;
const GTM_BODY = `<!-- Google Tag Manager (noscript) -->
<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${GTM_ID}"
height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
<!-- End Google Tag Manager (noscript) -->`;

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
<p class="mono">pages turn at midnight, ${esc(SITE_TZ_LABEL)}, for everyone · <a href="#" data-consent-open>privacy choices</a></p></footer>`;

function describe(r) {
  const find = (key, id) => data[key].entries.find((e) => e.id === id);
  const cut = (s) => (s.length > 155 ? s.slice(0, s.lastIndexOf(' ', 152)) + '…' : s);
  if (r.name === 'omen') return cut(find('omens', r.id)?.omen || '');
  if (r.name === 'experiment') return cut(find('experiments', r.id)?.experiment || '');
  return {
    today: 'One omen, one creative experiment and your own three-card tarot reading every day from Nola Drift, gathered into a Threefold Oracle card to keep.',
    day: `The omen and the experiment from ${r.date} in Nola Drift’s Daily Drift.`,
    archive: 'Every omen and experiment that has surfaced in the Daily Drift so far: a calendar, search and random rediscovery.',
    saved: 'The omens and experiments you kept, tried and wrote beside, saved only in your own browser.',
    about: 'How the Daily Drift works: when the day turns, where your kept pages live, and how to find past entries.',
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
${GTM_HEAD}
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${canonical ? `<link rel="canonical" href="${esc(url)}">` : ''}${noindex ? '<meta name="robots" content="noindex">' : ''}
<meta property="og:type" content="website"><meta property="og:site_name" content="The Daily Drift">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(SITE_URL)}/og.jpg"><meta property="og:image:alt" content="Nola Drift, The Daily Drift">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#09080c">
<link rel="icon" href="${BASE}/favicon.png"><link rel="apple-touch-icon" href="${BASE}/apple-touch-icon.png">
<link rel="preload" href="${BASE}/fonts/grenze-gotisch.woff" as="font" type="font/woff" crossorigin>
<link rel="stylesheet" href="${BASE}/css/drift.css?v=${v}">
<script type="module" src="${BASE}/js/app.mjs?v=${v}"></script>
</head>
<body class="route-${route.name}">
${GTM_BODY}
${MOTH}
${header(href, route.name === 'day' ? 'today' : route.name)}
<main id="drift" tabindex="-1" data-base="${esc(BASE)}" data-day="${toISO(today)}" data-site-url="${esc(PUBLIC_URL)}" data-route="${esc(routeAttr)}">
${route.name === 'missing' ? page(route, ctx) : page(route, ctx)}
</main>
${footer}
<script src="${BASE}/js/consent.js?v=${v}" data-theme="dark" defer></script>
</body>
</html>
`;
}

// ── Build ──
export function build() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  for (const d of ['css', 'fonts', 'js', 'tarot']) cpSync(join(ROOT, 'site', d), join(OUT, d), { recursive: true });
  write('CNAME', 'daily.noladrift.com\n'); // the custom domain (also set in Settings → Pages)
  for (const f of ['favicon.png', 'apple-touch-icon.png', 'og.jpg']) if (existsSync(join(ROOT, 'site', f))) cpSync(join(ROOT, 'site', f), join(OUT, f));

  write('data/drift.json', JSON.stringify({ siteUrl: PUBLIC_URL, built: toISO(today), omens: data.omens, experiments: data.experiments }));
  // A tiny stamp the hourly publishing check reads to see whether today's pages are live yet.
  write('data/built.json', JSON.stringify({ built: toISO(today), tz: 'America/New_York' }) + '\n');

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

  write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.filter((r) => r.name !== 'saved').map((r) => `<url><loc>${esc(SITE_URL + routePath(r))}</loc>${r.name === 'today' ? `<lastmod>${toISO(today)}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
  write('.nojekyll', '');
  return { pages: pages.length, today: toISO(today) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = build();
  console.log(`built ${r.pages} pages for ${r.today} → dist/`);
}
