// ─────────────────────────────────────────────────────────────
// THE DAILY DRIFT — share cards.
//
// One reusable card maker for every omen and experiment. A card is drawn on a
// <canvas> from the entry that is actually on the page (never "whatever today
// is"), so nothing is stored as an image and nothing extra is downloaded.
//
//   readEntry(article, siteUrl)  → spec      (what goes on the card, from the page)
//   drawCard(spec)               → PNG Blob  (1080 × 1350, a 4:5 portrait)
//   entryText(spec)              → plain text for "Copy entry"
//
// The text-fitting parts (wrapLines, fitCard) are pure functions with a
// `measure` callback, so the tests can run them without a browser.
// ─────────────────────────────────────────────────────────────
import { parseISO, formatDate } from './core.mjs';
import { routePath } from './render.mjs';

export const CARD_W = 1080;
export const CARD_H = 1350;

const COLOR = {
  void: '#09080c', char: '#16141b', violet: '#241a36', violet2: '#3a2b56',
  silver: '#cfccd8', dim: '#a29eae', ink: '#eeebf4', lavender: '#b3a6c9', lab: '#9fb6c8',
};
const FONT = {
  black: '"Grenze Gotisch", "UnifrakturCook", Georgia, serif',
  serif: '"IM Fell", "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
};

// ── Layout (pure) ──

// Break text into lines no wider than maxW. Keeps the writer's own line breaks,
// and splits a single word that is wider than the line (rare, but never overflow).
export function wrapLines(text, maxW, measure) {
  const out = [];
  for (const para of String(text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    let line = '';
    for (let w of words) {
      while (measure(w) > maxW) { // hard-break an over-long word
        let i = w.length - 1;
        while (i > 1 && measure(w.slice(0, i) + '-') > maxW) i--;
        if (line) { out.push(line); line = ''; }
        out.push(w.slice(0, i) + '-');
        w = w.slice(i);
      }
      const next = line ? line + ' ' + w : w;
      if (!line || measure(next) <= maxW) line = next;
      else { out.push(line); line = w; }
    }
    if (line) out.push(line);
  }
  return out;
}

// Shorten text to at most `maxLines` lines, ending on a whole word with an ellipsis.
export function clampLines(text, maxW, maxLines, measure) {
  let lines = wrapLines(text, maxW, measure);
  if (lines.length <= maxLines) return { lines, cut: false };
  const words = String(text).split(/\s+/).filter(Boolean);
  let n = words.length;
  while (n > 1) {
    n--;
    const t = words.slice(0, n).join(' ').replace(/[\s,;:—–-]+$/, '') + '…';
    lines = wrapLines(t, maxW, measure);
    if (lines.length <= maxLines) return { lines, cut: true };
  }
  return { lines: wrapLines(words[0] + '…', maxW, measure).slice(0, maxLines), cut: true };
}

// The geometry every card shares.
export const BOX = {
  x: 150, w: CARD_W - 300,      // text column
  titleTop: 340,                // first title line (top)
  bottom: 1112,                 // nothing below this except the footer
};

// Decide sizes and lines for title, passage and the optional second part.
// measure(text, font) → width in px; font is { family, size, style }.
// Tries the full card first, then without the second part, then smaller
// type, and only then an excerpt. Returns a plan the drawer follows exactly.
export function fitCard(spec, measure) {
  const m = (font) => (t) => measure(t, font);
  // Title: 74px down to 50px, at most 3 lines.
  let title;
  for (let size = 74; size >= 50; size -= 4) {
    const font = { family: 'serif', size, style: 'normal' };
    const lines = wrapLines(spec.title, BOX.w, m(font));
    title = { font, lines, lh: Math.round(size * 1.12) };
    if (lines.length <= 3) break;
  }
  if (title.lines.length > 3) title.lines = clampLines(spec.title, BOX.w, 3, m(title.font)).lines;
  const titleBottom = BOX.titleTop + title.lines.length * title.lh;
  const top = titleBottom + 92; // room for the ornament between title and passage
  const room = BOX.bottom - top;

  const bodyStyle = spec.kind === 'omen' ? 'italic' : 'normal';
  const attempt = (size, withSecond) => {
    const font = { family: 'serif', size, style: bodyStyle };
    const lh = Math.round(size * 1.42);
    const lines = wrapLines(spec.main, BOX.w, m(font));
    let h = lines.length * lh;
    let second = null;
    if (withSecond && spec.second?.text) {
      const sSize = Math.max(26, Math.round(size * 0.74));
      const sFont = { family: 'serif', size: sSize, style: 'normal' };
      const sLh = Math.round(sSize * 1.42);
      const sLines = wrapLines(spec.second.text, BOX.w, m(sFont));
      second = { label: spec.second.label, font: sFont, lh: sLh, lines: sLines };
      h += 56 + 46 + sLines.length * sLh; // gap, label, lines
    }
    return { fits: h <= room, body: { font, lh, lines }, second, height: h };
  };
  let plan = null;
  outer: for (const withSecond of [true, false]) {
    for (let size = 46; size >= 30; size -= 2) {
      const a = attempt(size, withSecond);
      if (a.fits) { plan = a; break outer; }
    }
  }
  let excerpt = false;
  if (!plan) { // very long: an excerpt at the smallest size
    const font = { family: 'serif', size: 30, style: bodyStyle };
    const lh = Math.round(30 * 1.42);
    const c = clampLines(spec.main, BOX.w, Math.floor(room / lh), m(font));
    plan = { body: { font, lh, lines: c.lines }, second: null, height: c.lines.length * lh };
    excerpt = c.cut;
  }
  // Centre the text block in the space it has.
  const bodyTop = top + Math.max(0, Math.floor((room - plan.height) / 2.4));
  return { title, titleBottom, bodyTop, body: plan.body, second: plan.second, excerpt };
}

// ── Reading the entry from the page ──

const txt = (root, sel) => (root.querySelector(sel)?.textContent || '').replace(/\s+/g, ' ').trim();

export function readEntry(article, siteUrl = location.origin) {
  const kind = article.dataset.kind;
  const id = article.dataset.id;
  const isOmen = kind === 'omen';
  const iso = article.dataset.date || '';
  const date = parseISO(iso);
  const url = siteUrl.replace(/\/$/, '') + routePath({ name: kind, id });
  const accent = (getComputedStyle(article).getPropertyValue('--accent') || '').trim() || (isOmen ? COLOR.lavender : COLOR.lab);
  const parts = isOmen
    ? [['omen', txt(article, '.omen-passage')], ['reflection', txt(article, '.omen-reflection p')], ['invitation', txt(article, '.omen-invitation p')]]
    : [['experiment', txt(article, '.exp-main p')], ['materials', txt(article, '.exp-grid .exp-sec:not(.exp-challenge) p')], ['challenge', txt(article, '.exp-challenge p')], ['discovery', txt(article, '.exp-discovery p')]];
  return {
    kind, id, url, accent,
    title: txt(article, isOmen ? '.omen-title' : '.exp-title'),
    label: isOmen ? 'The Daily Omen' : 'The Daily Experiment',
    facet: txt(article, isOmen ? '.omen-theme' : '.exp-cat'),
    main: parts[0][1],
    second: isOmen ? { label: 'the invitation', text: parts[2][1] } : { label: 'the challenge', text: parts[2][1] },
    parts,
    date: iso,
    dateText: date ? formatDate(date) : '',
    sigil: isOmen ? standaloneSvg(article.querySelector('.omen-sigil svg'), accent) : null,
    moth: standaloneSvg(document.querySelector('.brand svg'), COLOR.lavender),
  };
}

// A page <svg> as a self-contained image (its <use> references filled in).
export function standaloneSvg(svg, color) {
  if (!svg) return null;
  const c = svg.cloneNode(true);
  c.querySelectorAll('use').forEach((u) => {
    const ref = (u.getAttribute('href') || u.getAttribute('xlink:href') || '').replace(/^#/, '');
    const sym = ref && document.getElementById(ref);
    if (!sym) { u.remove(); return; }
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.innerHTML = sym.innerHTML;
    u.replaceWith(g);
    if (!c.getAttribute('viewBox') && sym.getAttribute('viewBox')) c.setAttribute('viewBox', sym.getAttribute('viewBox'));
  });
  c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  c.setAttribute('color', color);
  c.removeAttribute('class');
  return new XMLSerializer().serializeToString(c);
}

// The entry as plain text, with its link.
export function entryText(spec) {
  const body = spec.parts.filter(([, v]) => v).map(([k, v], i) => (i === 0 ? v : `${k[0].toUpperCase()}${k.slice(1)}: ${v}`));
  return [
    `${spec.title}`,
    `${spec.label}${spec.facet ? ` · ${spec.facet}` : ''}${spec.dateText ? ` · ${spec.dateText}` : ''}`,
    '',
    ...body.flatMap((p) => [p, '']),
    `From Nola Drift’s Daily Drift: ${spec.url}`,
  ].join('\n');
}

// A descriptive, safe file name: nola-drift-daily-omen-the-night-garden-2026-12-10.png
// (plain ASCII letters, digits and hyphens only, so every phone and computer keeps it as is).
const fileSlug = (s) => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
export const cardFileName = (spec) => ['nola-drift-daily', fileSlug(spec.kind), fileSlug(spec.id), /^\d{4}-\d{2}-\d{2}$/.test(spec.date || '') ? spec.date : '']
  .filter(Boolean).join('-') + '.png';

// ── Drawing ──

const cssFont = ({ family, size, style }) => `${style === 'italic' ? 'italic ' : ''}${size}px ${FONT[family]}`;

export async function fontsReady() {
  if (!document.fonts?.load) return;
  const want = ['74px "IM Fell"', 'italic 40px "IM Fell"', '48px "Grenze Gotisch"'];
  await Promise.race([Promise.all(want.map((f) => document.fonts.load(f).catch(() => null))), new Promise((r) => setTimeout(r, 3000))]);
}

export function loadSvg(svg) {
  if (!svg) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null); // a card without its sigil is still a card
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

export function spaced(ctx, text, x, y, spacing) {
  // Letter-spaced small caps line, centred on x.
  if ('letterSpacing' in ctx) { ctx.letterSpacing = `${spacing}px`; ctx.fillText(text, x + spacing / 2, y); ctx.letterSpacing = '0px'; return; }
  const chars = [...text], widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
  let cx = x - total / 2;
  const align = ctx.textAlign; ctx.textAlign = 'left';
  chars.forEach((c, i) => { ctx.fillText(c, cx, y); cx += widths[i] + spacing; });
  ctx.textAlign = align;
}

function ornament(ctx, y, color) {
  const cx = CARD_W / 2;
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.globalAlpha = 0.7; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(cx - 150, y); ctx.lineTo(cx - 22, y); ctx.moveTo(cx + 22, y); ctx.lineTo(cx + 150, y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx, y - 9); ctx.lineTo(cx + 9, y); ctx.lineTo(cx, y + 9); ctx.lineTo(cx - 9, y); ctx.closePath(); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx - 160, y, 2.5, 0, Math.PI * 2); ctx.arc(cx + 160, y, 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function frame(ctx, accent) {
  ctx.save();
  ctx.strokeStyle = 'rgba(207, 204, 216, .26)'; ctx.lineWidth = 2;
  ctx.strokeRect(44, 44, CARD_W - 88, CARD_H - 88);
  ctx.strokeStyle = 'rgba(207, 204, 216, .10)'; ctx.lineWidth = 1;
  ctx.strokeRect(58, 58, CARD_W - 116, CARD_H - 116);
  // corner marks: a small crescent in each corner
  ctx.strokeStyle = accent; ctx.globalAlpha = 0.65; ctx.lineWidth = 1.5;
  for (const [x, y, a] of [[58, 58, 0], [CARD_W - 58, 58, 0.5], [CARD_W - 58, CARD_H - 58, 1], [58, CARD_H - 58, 1.5]]) {
    ctx.beginPath(); ctx.arc(x, y, 22, a * Math.PI, (a + 0.5) * Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 30, a * Math.PI, (a + 0.5) * Math.PI); ctx.globalAlpha = 0.3; ctx.stroke(); ctx.globalAlpha = 0.65;
  }
  ctx.restore();
}

function stars(ctx, seed) {
  // A faint, fixed scatter of stars (same for the same entry).
  let s = 0; for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  ctx.save(); ctx.fillStyle = '#cfccd8';
  for (let i = 0; i < 46; i++) {
    const x = 70 + rnd() * (CARD_W - 140), y = 70 + rnd() * 230;
    ctx.globalAlpha = 0.08 + rnd() * 0.22;
    ctx.beginPath(); ctx.arc(x, y, 0.6 + rnd() * 1.3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

export async function drawCard(spec, { scale = 1 } = {}) {
  await fontsReady();
  const [moth, sigil] = await Promise.all([loadSvg(spec.moth), loadSvg(spec.sigil)]);
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W * scale; canvas.height = CARD_H * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  ctx.scale(scale, scale);
  ctx.textBaseline = 'top';
  const measure = (t, f) => { ctx.font = cssFont(f); return ctx.measureText(t).width; };
  const plan = fitCard(spec, measure);
  const cx = CARD_W / 2;

  // Ground: black, a violet glow from above, a midnight pool below.
  ctx.fillStyle = COLOR.void; ctx.fillRect(0, 0, CARD_W, CARD_H);
  let g = ctx.createRadialGradient(cx, -120, 40, cx, -120, 900);
  g.addColorStop(0, 'rgba(58, 43, 86, .55)'); g.addColorStop(1, 'rgba(58, 43, 86, 0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, CARD_W, CARD_H);
  g = ctx.createRadialGradient(CARD_W, CARD_H, 20, CARD_W, CARD_H, 760);
  g.addColorStop(0, 'rgba(18, 24, 51, .6)'); g.addColorStop(1, 'rgba(18, 24, 51, 0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, CARD_W, CARD_H);
  stars(ctx, spec.kind + spec.id);
  frame(ctx, spec.accent);

  // Head: moth, "the daily drift", the kind and its theme or category.
  if (moth) ctx.drawImage(moth, cx - 48, 104, 96, 64);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLOR.dim; ctx.font = `600 21px ${FONT.mono}`;
  spaced(ctx, 'THE DAILY DRIFT', cx, 186, 7);
  ctx.fillStyle = spec.accent; ctx.font = `24px ${FONT.mono}`;
  ctx.fillText(`${spec.label.toLowerCase()}${spec.facet ? ' · ' + spec.facet.toLowerCase() : ''}`, cx, 226);
  if (sigil) { ctx.globalAlpha = 0.9; ctx.drawImage(sigil, cx - 26, 270, 52, 52); ctx.globalAlpha = 1; }
  else ornament(ctx, 296, spec.accent);

  // Title.
  ctx.fillStyle = COLOR.ink; ctx.font = cssFont(plan.title.font);
  plan.title.lines.forEach((l, i) => ctx.fillText(l, cx, BOX.titleTop + 8 + i * plan.title.lh));
  ornament(ctx, plan.titleBottom + 46, spec.accent);

  // The passage (and the invitation or challenge when it fits).
  let y = plan.bodyTop;
  ctx.fillStyle = COLOR.silver; ctx.font = cssFont(plan.body.font);
  for (const l of plan.body.lines) { ctx.fillText(l, cx, y); y += plan.body.lh; }
  if (plan.second) {
    y += 56;
    ctx.fillStyle = spec.accent; ctx.font = `20px ${FONT.mono}`;
    spaced(ctx, plan.second.label.toUpperCase(), cx, y, 5);
    y += 46;
    ctx.fillStyle = COLOR.dim; ctx.font = cssFont(plan.second.font);
    for (const l of plan.second.lines) { ctx.fillText(l, cx, y); y += plan.second.lh; }
  }

  // Foot: the day, the name, the address.
  ctx.strokeStyle = 'rgba(207, 204, 216, .16)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(120, 1150); ctx.lineTo(CARD_W - 120, 1150); ctx.stroke();
  ctx.fillStyle = COLOR.ink; ctx.font = `46px ${FONT.black}`;
  ctx.fillText('Nola Drift', cx, 1172);
  ctx.fillStyle = COLOR.dim; ctx.font = `20px ${FONT.mono}`;
  if (spec.dateText) ctx.fillText(spec.dateText.toLowerCase(), cx, 1232);
  ctx.fillStyle = COLOR.lavender; ctx.font = `22px ${FONT.mono}`;
  spaced(ctx, 'DAILY.NOLADRIFT.COM', cx, 1264, 3);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no image'))), 'image/png'));
}
