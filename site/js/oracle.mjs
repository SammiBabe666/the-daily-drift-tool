// ─────────────────────────────────────────────────────────────
// THE DAILY DRIFT — the Threefold Oracle card.
//
// One collectible portrait card (2:3) holding a whole day: the omen, the
// experiment and the visitor's own three-card tarot reading, drawn on a canvas
// by its own renderer (never a screenshot of the page).
//
//   oracleSpec({...})           → spec        (what goes on the card, from the data)
//   planOracle(spec, measure)   → plan        (sizes, lines and positions; pure)
//   drawOracle(spec, opts)      → PNG Blob    (1800 × 2700 by default)
//
// planOracle never lets text run off the card or into the next block: it tries
// the full text at full size, then steps the type down, then shortens the
// longest passages at a sentence (or a whole word, with an ellipsis), and only
// then shrinks the tarot cards. The website keeps every word.
// ─────────────────────────────────────────────────────────────
import { wrapLines, fontsReady, loadSvg, spaced } from './card.mjs';
import { formatDate, parseISO } from './core.mjs';
import { SPREAD } from './tarot.mjs';

export const OW = 1200;   // logical size (2:3); drawn at `scale` for the PNG
export const OH = 1800;
export const OSCALE = 1.5; // → 1800 × 2700

const FONT = {
  black: '"Grenze Gotisch", "UnifrakturCook", Georgia, serif',
  serif: '"IM Fell", "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
};
const cssFont = ({ family, size, style }) => `${style === 'italic' ? 'italic ' : ''}${size}px ${FONT[family]}`;

export const EDITIONS = {
  midnight: {
    bg: '#0a0810', bg2: '#141020', ink: '#f1ecf6', body: '#d9d5e2', dim: '#a39fb0', gold: '#c9a96b', goldSoft: 'rgba(201,169,107,.42)',
    lavender: '#bfb2d6', lab: '#a9c1d2', warm: '#efd9bf', neon: 'rgba(183,124,255,', moonLit: '#ece6d6', moonDark: '#1a1524', card: '#1b1626', star: '#d8d3e6',
  },
  parchment: {
    bg: '#ece1c6', bg2: '#e2d3b0', ink: '#251b2b', body: '#33283a', dim: '#6a5a55', gold: '#86652a', goldSoft: 'rgba(134,101,42,.45)',
    lavender: '#4f3d6c', lab: '#34536a', warm: '#6a3f1f', neon: null, moonLit: '#f7f0de', moonDark: '#3a2f3f', card: '#d9c9a6', star: '#6a5a55',
  },
};

// ── Text helpers (pure) ──
const sentences = (t) => String(t || '').match(/[^.!?…]+(?:[.!?…]+["”’)]*|$)/g)?.map((s) => s.trim()).filter(Boolean) || [];

// Fit text into maxLines: whole text, else as many whole sentences as fit,
// else whole words with an ellipsis. Never a broken word, never past maxLines.
export function shorten(text, maxW, maxLines, measure) {
  const full = wrapLines(text, maxW, measure);
  if (full.length <= maxLines) return { lines: full, cut: false };
  const ss = sentences(text);
  for (let n = ss.length - 1; n >= 1; n--) {
    const t = ss.slice(0, n).join(' ');
    const l = wrapLines(t, maxW, measure);
    if (l.length <= maxLines) return { lines: l, cut: true };
  }
  const words = String(text).split(/\s+/).filter(Boolean);
  for (let n = words.length - 1; n >= 1; n--) {
    const t = words.slice(0, n).join(' ').replace(/[\s,;:—–-]+$/, '') + '…';
    const l = wrapLines(t, maxW, measure);
    if (l.length <= maxLines) return { lines: l, cut: true };
  }
  return { lines: wrapLines(words[0] || '', maxW, measure).slice(0, maxLines), cut: true };
}

// Even out the lines of a paragraph (no lone word on the last line): the
// narrowest width that still gives the same number of lines.
export function balance(lines, maxW, measure) {
  if (lines.length < 2) return lines;
  const text = lines.join(' ');
  let lo = Math.floor(maxW * 0.55), hi = maxW, best = lines;
  while (hi - lo > 4) {
    const mid = (lo + hi) >> 1;
    const l = wrapLines(text, mid, measure);
    if (l.length <= lines.length) { best = l; hi = mid; } else lo = mid;
  }
  return best;
}

// ── The spec: everything the card shows, from the collections and the reading ──
export function oracleSpec({ date, omen, experiment, cards, whole, final, themeLabel, accent, siteUrl = '', imgBase = '/tarot/cards/', moth = null, sigil = null }) {
  const d = parseISO(date);
  return {
    date, dateText: d ? formatDate(d) : '', url: siteUrl.replace(/\/$/, '') + `/day/${date}/`,
    omen: { title: omen.title, theme: themeLabel || omen.theme, accent: accent || '#bfb2d6', passage: omen.omen, invitation: omen.invitation },
    exp: { title: experiment.title, category: experiment.category, difficulty: experiment.difficulty, text: experiment.experiment, challenge: experiment.challenge },
    cards: cards.map((c) => ({ name: c.name, rev: c.rev, slug: c.slug, word: c.word, pos: c.pos.label, numeral: c.pos.numeral })),
    whole, final, imgBase, moth, sigil, moon: moonPhase(date),
  };
}

// ── The moon on the day (a real phase: the card's daily symbol) ──
export function moonPhase(iso) {
  const d = parseISO(iso) || { y: 2026, m: 12, d: 12 };
  const SYN = 29.530588853;
  const t = Date.UTC(d.y, d.m - 1, d.d, 17) / 86400000; // about noon in Eastern time
  const ref = Date.UTC(2000, 0, 6, 18, 14) / 86400000;  // a new moon
  const age = (((t - ref) % SYN) + SYN) % SYN;
  const lit = (1 - Math.cos((2 * Math.PI * age) / SYN)) / 2;
  const names = ['new moon', 'waxing crescent', 'first quarter', 'waxing gibbous', 'full moon', 'waning gibbous', 'last quarter', 'waning crescent'];
  const name = names[Math.floor(((age / SYN) * 8) + 0.5) % 8];
  return { age, lit, waxing: age < SYN / 2, name };
}

// ── Layout (pure) ──
const X0 = 110, X1 = OW - 110, TW = 880, CX = OW / 2;
const TOP_END = 352;          // moon, name, title, date
const BOTTOM_PAD = 74;        // below "noladrift.com"
const HEADER_H = 58;

export function planOracle(spec, measure, { scaleFrom = 1, scaleTo = 0.84 } = {}) {
  const m = (font) => (t) => measure(t, font);
  const F = (family, size, style = 'normal') => ({ family, size: Math.round(size), style });

  const build = (s, caps, cardW) => {
    const items = [];
    let y = TOP_END;
    let cut = false;
    const text = (role, raw, font, lhF, maxLines, width = TW) => {
      const r = shorten(raw, width, maxLines, m(font));
      if (!r.lines.some((l) => /-$/.test(l))) r.lines = balance(r.lines, width, m(font));
      cut = cut || r.cut;
      const lh = Math.round(font.size * lhF);
      items.push({ role, font, lh, lines: r.lines, y });
      y += r.lines.length * lh;
    };
    const label = (role, str, size, gapAfter) => { items.push({ role, str, size, y }); y += Math.round(size * 1.35) + gapAfter; };
    const header = (n, str) => { items.push({ role: 'header', n, str, y }); y += HEADER_H; };
    const gap = (g, flex = 0) => { items.push({ role: 'gap', g, flex, y }); y += g; };

    // I · the omen
    header('I', 'THE OMEN');
    label('omen-theme', spec.omen.theme.toUpperCase(), 17, 6);
    text('omen-title', spec.omen.title, F('black', 52 * s), 1.06, 2);
    gap(12);
    text('omen-passage', spec.omen.passage, F('serif', 29 * s, 'italic'), 1.36, caps.passage);
    gap(14);
    label('omen-label', 'THE INVITATION', 15, 4);
    text('omen-invitation', spec.omen.invitation, F('serif', 25 * s), 1.36, caps.invitation);
    gap(20, 1);
    // II · the experiment
    header('II', 'THE EXPERIMENT');
    label('exp-cat', `${spec.exp.category}${spec.exp.difficulty ? ' · ' + spec.exp.difficulty : ''}`.toUpperCase(), 17, 6);
    text('exp-title', spec.exp.title, F('serif', 44 * s), 1.1, 2);
    gap(12);
    text('exp-text', spec.exp.text, F('serif', 27 * s), 1.36, caps.experiment);
    gap(14);
    label('exp-label', 'THE CHALLENGE', 15, 4);
    text('exp-challenge', spec.exp.challenge, F('serif', 25 * s), 1.36, caps.challenge);
    gap(20, 1);
    // III · the tarot
    header('III', 'THE TAROT');
    const cardH = Math.round(cardW * 513 / 300);
    const colW = 300;
    const nameFont = F('serif', 24 * Math.max(s, 0.9));
    const names = spec.cards.map((c) => wrapLines(c.name, colW - 16, m(nameFont)).slice(0, 2));
    const nameLines = Math.max(...names.map((n) => n.length));
    const nameLh = Math.round(nameFont.size * 1.18);
    items.push({ role: 'tarot', y, cardW, cardH, colW, nameFont, nameLh, names });
    y += 4 + cardH + 14 + 20 + 22 + 6 + nameLines * nameLh + 4 + 22;
    gap(14);
    text('whole', spec.whole, F('serif', 26 * s, 'italic'), 1.36, caps.whole);
    gap(22, 1);
    // the final line and the name
    items.push({ role: 'rule', y }); y += 26;
    text('final', spec.final, F('serif', 29 * s, 'italic'), 1.3, 2);
    gap(16);
    items.push({ role: 'sign', y }); y += 56;
    items.push({ role: 'site', y }); y += 26;
    return { items, bottom: y, cut, s, caps, cardW };
  };

  const limit = OH - BOTTOM_PAD;
  const loose = { passage: 6, invitation: 4, experiment: 6, challenge: 4, whole: 5 };
  let plan = null;
  // 1. Every word, stepping the type down.
  for (let s = scaleFrom; s >= scaleTo - 1e-9 && !plan; s -= 0.02) {
    const p = build(s, loose, 132);
    if (!p.cut && p.bottom <= limit) plan = p;
  }
  // 2. Shorten the longest passages at the smallest type, then smaller tarot cards.
  if (!plan) {
    const steps = [
      { passage: 4, invitation: 3, experiment: 4, challenge: 3, whole: 4 },
      { passage: 4, invitation: 2, experiment: 4, challenge: 2, whole: 4 },
      { passage: 3, invitation: 2, experiment: 3, challenge: 2, whole: 3 },
      { passage: 3, invitation: 2, experiment: 3, challenge: 1, whole: 3 },
    ];
    outer: for (const cardW of [132, 120, 108])
      for (const caps of steps) {
        const p = build(scaleTo, caps, cardW);
        if (p.bottom <= limit) { plan = p; break outer; }
      }
  }
  if (!plan) plan = build(scaleTo, { passage: 2, invitation: 1, experiment: 2, challenge: 1, whole: 2 }, 100);
  // 3. Share any spare room between the section breaks, so the card breathes evenly.
  const spare = Math.max(0, limit - plan.bottom);
  const flex = plan.items.filter((it) => it.flex).length;
  const each = flex ? Math.min(46, Math.floor(spare / (flex + 1.5))) : 0;
  let shift = Math.min(40, Math.floor((spare - each * flex) / 2));
  for (const it of plan.items) { it.y += shift; if (it.flex) shift += each; }
  plan.bottom += shift;
  plan.fits = plan.bottom <= limit;
  return plan;
}

// ── Drawing ──
function loadImage(src, timeout = 8000) {
  return new Promise((resolve) => {
    const img = new Image();
    const done = (v) => { clearTimeout(t); resolve(v); };
    const t = setTimeout(() => done(null), timeout);
    img.onload = () => done(img.naturalWidth ? img : null);
    img.onerror = () => done(null); // a missing card is drawn as a plain card face
    img.decoding = 'async';
    img.src = src;
  });
}

function seeded(seed) {
  let s = 0; for (const c of String(seed)) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function ground(ctx, E, seed) {
  ctx.fillStyle = E.bg; ctx.fillRect(0, 0, OW, OH);
  let g = ctx.createLinearGradient(0, 0, 0, OH);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, E.neon ? 'rgba(10,12,30,.55)' : 'rgba(120,90,50,.10)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, OW, OH);
  if (E.neon) {
    g = ctx.createRadialGradient(CX, 120, 10, CX, 120, 760);
    g.addColorStop(0, 'rgba(58,43,86,.62)'); g.addColorStop(1, 'rgba(58,43,86,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, OW, OH);
    g = ctx.createRadialGradient(OW * 0.15, OH * 0.92, 10, OW * 0.15, OH * 0.92, 700);
    g.addColorStop(0, 'rgba(36,26,54,.55)'); g.addColorStop(1, 'rgba(36,26,54,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, OW, OH);
  } else {
    // aged paper: soft stains and a darker edge
    const rnd = seeded('paper' + seed);
    for (let i = 0; i < 9; i++) {
      const x = rnd() * OW, y = rnd() * OH, r = 120 + rnd() * 320;
      g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(150,110,60,${0.05 + rnd() * 0.06})`); g.addColorStop(1, 'rgba(150,110,60,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, OW, OH);
    }
    g = ctx.createRadialGradient(CX, OH / 2, OH * 0.35, CX, OH / 2, OH * 0.78);
    g.addColorStop(0, 'rgba(90,60,30,0)'); g.addColorStop(1, 'rgba(90,60,30,.32)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, OW, OH);
  }
  // fine specks, like dust on an old page (few enough to keep the PNG light)
  const rnd = seeded('dust' + seed);
  ctx.save(); ctx.fillStyle = E.star;
  for (let i = 0; i < 260; i++) {
    ctx.globalAlpha = 0.03 + rnd() * 0.07;
    ctx.fillRect(rnd() * OW, rnd() * OH, 1 + rnd() * 1.4, 1 + rnd() * 1.4);
  }
  ctx.restore();
}

function frame(ctx, E) {
  ctx.save();
  ctx.strokeStyle = E.goldSoft; ctx.lineWidth = 2.2;
  ctx.strokeRect(36, 36, OW - 72, OH - 72);
  ctx.lineWidth = 1; ctx.globalAlpha = 0.7;
  ctx.strokeRect(48, 48, OW - 96, OH - 96);
  ctx.globalAlpha = 1;
  // corners: a quarter ring, a diamond and a small star
  ctx.strokeStyle = E.gold; ctx.fillStyle = E.gold;
  for (const [x, y, a] of [[48, 48, 0], [OW - 48, 48, 0.5], [OW - 48, OH - 48, 1], [48, OH - 48, 1.5]]) {
    ctx.globalAlpha = 0.8; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(x, y, 34, a * Math.PI, (a + 0.5) * Math.PI); ctx.stroke();
    ctx.globalAlpha = 0.4;
    ctx.beginPath(); ctx.arc(x, y, 44, a * Math.PI, (a + 0.5) * Math.PI); ctx.stroke();
    ctx.globalAlpha = 0.85;
    diamond(ctx, x + (x < CX ? 14 : -14), y + (y < OH / 2 ? 14 : -14), 5, true);
  }
  // edge midpoints
  ctx.globalAlpha = 0.7;
  for (const [x, y] of [[CX, 42], [CX, OH - 42], [42, OH / 2], [OW - 42, OH / 2]]) diamond(ctx, x, y, 6, false, E.bg);
  ctx.restore();
}

function diamond(ctx, x, y, r, fill = false, bg = null) {
  ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath();
  if (bg) { const f = ctx.fillStyle; ctx.fillStyle = bg; ctx.fill(); ctx.fillStyle = f; ctx.stroke(); }
  else if (fill) ctx.fill(); else ctx.stroke();
}

// A small vine: a line that ends in a curl and a leaf.
function vine(ctx, x0, x1, y, E) {
  const dir = Math.sign(x1 - x0);
  ctx.save(); ctx.strokeStyle = E.gold; ctx.fillStyle = E.gold; ctx.lineWidth = 1.3; ctx.globalAlpha = 0.75;
  ctx.beginPath(); ctx.moveTo(x0, y);
  ctx.bezierCurveTo(x0 + dir * 60, y - 6, x1 - dir * 70, y + 6, x1 - dir * 18, y);
  ctx.stroke();
  // curl at the far end
  ctx.beginPath(); ctx.arc(x1 - dir * 10, y - 1, 8, dir > 0 ? Math.PI : 0, dir > 0 ? Math.PI * 2.6 : -Math.PI * 1.6, dir < 0); ctx.stroke();
  // two leaves along the stem
  for (const f of [0.38, 0.66]) {
    const lx = x0 + (x1 - x0) * f, up = f < 0.5 ? -1 : 1;
    ctx.beginPath(); ctx.moveTo(lx, y);
    ctx.quadraticCurveTo(lx + dir * 10, y + up * 11, lx + dir * 20, y + up * 3);
    ctx.quadraticCurveTo(lx + dir * 9, y + up * 3, lx, y);
    ctx.globalAlpha = 0.55; ctx.fill();
  }
  ctx.restore();
}

function moon(ctx, E, phase, x, y, r) {
  ctx.save();
  if (E.neon) {
    const g = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 3.2);
    g.addColorStop(0, E.neon + '.30)'); g.addColorStop(0.45, E.neon + '.09)'); g.addColorStop(1, E.neon + '0)');
    ctx.fillStyle = g; ctx.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
  }
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = E.moonDark; ctx.fill();
  ctx.clip();
  const k = phase.lit, rx = r * Math.abs(1 - 2 * k);
  ctx.fillStyle = E.moonLit;
  // the lit half (right while waxing, left while waning)
  ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, Math.PI / 2, !phase.waxing); ctx.closePath(); ctx.fill();
  // the terminator: dark ellipse for a crescent, lit ellipse for a gibbous moon
  ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.01, rx), r, 0, 0, Math.PI * 2);
  ctx.fillStyle = k < 0.5 ? E.moonDark : E.moonLit; ctx.fill();
  ctx.restore();
  ctx.save(); ctx.strokeStyle = E.gold; ctx.globalAlpha = 0.6; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(x, y, r + 9, 0, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = 0.3; ctx.beginPath(); ctx.arc(x, y, r + 16, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

// A constellation for the day: the same stars for the same date.
function constellation(ctx, E, seed) {
  const rnd = seeded('stars' + seed);
  ctx.save(); ctx.fillStyle = E.star;
  for (let i = 0; i < 60; i++) {
    const x = 80 + rnd() * (OW - 160), y = 70 + rnd() * 250;
    if (Math.abs(x - CX) < 90 && y < 230) continue;
    ctx.globalAlpha = 0.12 + rnd() * 0.32;
    ctx.beginPath(); ctx.arc(x, y, 0.7 + rnd() * 1.5, 0, Math.PI * 2); ctx.fill();
  }
  // two small figures of linked stars, one on each side
  for (const side of [-1, 1]) {
    const pts = [];
    let x = CX + side * (190 + rnd() * 120), y = 92 + rnd() * 60;
    for (let i = 0; i < 4 + Math.floor(rnd() * 3); i++) { pts.push([x, y]); x += side * (30 + rnd() * 55); y += -28 + rnd() * 62; y = Math.min(300, Math.max(78, y)); }
    ctx.globalAlpha = 0.28; ctx.strokeStyle = E.gold; ctx.lineWidth = 1;
    ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.stroke();
    ctx.globalAlpha = 0.85; ctx.fillStyle = E.star;
    for (const [px, py] of pts) { ctx.beginPath(); ctx.arc(px, py, 2.2, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.restore();
}

function cardFace(ctx, E, img, x, y, w, h, rev, name) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
  ctx.fillStyle = E.card; ctx.fillRect(x, y, w, h);
  ctx.restore();
  ctx.save();
  if (img) {
    if (rev) { ctx.translate(x + w / 2, y + h / 2); ctx.rotate(Math.PI); ctx.drawImage(img, -w / 2, -h / 2, w, h); }
    else ctx.drawImage(img, x, y, w, h);
  } else {
    // the artwork could not load: a plain card with a star and the name
    ctx.strokeStyle = E.goldSoft; ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);
    ctx.fillStyle = E.gold; ctx.globalAlpha = 0.8;
    star(ctx, x + w / 2, y + h * 0.36, 16);
    ctx.globalAlpha = 1; ctx.fillStyle = E.body; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.font = `17px ${FONT.serif}`;
    wrapLines(name, w - 24, (t) => ctx.measureText(t).width).slice(0, 4).forEach((l, i) => ctx.fillText(l, x + w / 2, y + h * 0.52 + i * 21));
  }
  ctx.restore();
  ctx.save(); ctx.strokeStyle = E.gold; ctx.lineWidth = 1.6; ctx.globalAlpha = 0.9;
  ctx.strokeRect(x - 5, y - 5, w + 10, h + 10);
  ctx.restore();
}

function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.42 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill();
}

export async function drawOracle(spec, { edition = 'midnight', scale = OSCALE, images = null } = {}) {
  await fontsReady();
  const E = EDITIONS[edition] || EDITIONS.midnight;
  const [moth, ...arts] = await Promise.all([
    loadSvg(spec.moth && spec.moth.replace(/\bcolor="[^"]*"/, `color="${E.lavender}"`)),
    ...spec.cards.map((c) => (images ? Promise.resolve(images[c.slug] || null) : loadImage(spec.imgBase + c.slug + '.webp'))),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(OW * scale); canvas.height = Math.round(OH * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  ctx.scale(scale, scale);
  ctx.textBaseline = 'top';
  const measure = (t, f) => { ctx.font = cssFont(f); return ctx.measureText(t).width; };
  const plan = planOracle(spec, measure);
  const accent = edition === 'parchment' ? E.lavender : spec.omen.accent;

  ground(ctx, E, spec.date);
  constellation(ctx, E, spec.date);
  frame(ctx, E);

  // ── Top: the day's moon (with a moth crossing it), the name, the title, the date ──
  moon(ctx, E, spec.moon, CX, 128, 44);
  if (moth) { ctx.save(); ctx.globalAlpha = 0.95; ctx.drawImage(moth, CX + 18, 136, 66, 44); ctx.restore(); }
  ctx.textAlign = 'center';
  ctx.fillStyle = E.ink; ctx.font = `72px ${FONT.black}`;
  if (E.neon) { ctx.save(); ctx.shadowColor = E.neon + '.55)'; ctx.shadowBlur = 24; ctx.fillText('Nola Drift', CX, 192); ctx.restore(); }
  ctx.fillText('Nola Drift', CX, 192);
  ctx.fillStyle = E.gold; ctx.font = `600 22px ${FONT.mono}`;
  spaced(ctx, 'THE THREEFOLD ORACLE', CX, 280, 9);
  ctx.fillStyle = E.dim; ctx.font = `19px ${FONT.mono}`;
  ctx.fillText(`${spec.dateText.toLowerCase()} · ${spec.moon.name}`, CX, 316);

  // ── The blocks, exactly as planned ──
  const roleColor = {
    'omen-title': E.ink, 'omen-passage': E.body, 'omen-invitation': E.lavender,
    'exp-title': E.ink, 'exp-text': E.body, 'exp-challenge': E.warm,
    whole: E.body, final: E.ink,
  };
  for (const it of plan.items) {
    if (it.role === 'gap') continue;
    if (it.role === 'header') {
      const y = it.y + 22;
      ctx.fillStyle = E.gold; ctx.font = `600 19px ${FONT.mono}`;
      const label = `${it.n} · ${it.str}`;
      const w = ('letterSpacing' in ctx ? (ctx.letterSpacing = '7px', ctx.measureText(label).width) : ctx.measureText(label).width + label.length * 7);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      spaced(ctx, label, CX, it.y + 12, 7);
      vine(ctx, CX - w / 2 - 22, X0 + 60, y, E);
      vine(ctx, CX + w / 2 + 22, X1 - 60, y, E);
      continue;
    }
    if (it.str) {
      const color = { 'omen-theme': accent, 'omen-label': E.gold, 'exp-cat': E.lab, 'exp-label': E.gold }[it.role] || E.dim;
      ctx.fillStyle = color; ctx.font = `${it.size}px ${FONT.mono}`;
      spaced(ctx, it.str, CX, it.y, Math.round(it.size * 0.28));
      continue;
    }
    if (it.lines) {
      ctx.fillStyle = roleColor[it.role] || E.body; ctx.font = cssFont(it.font);
      if (it.role === 'omen-title' && E.neon) { ctx.save(); ctx.shadowColor = accent; ctx.shadowBlur = 18; ctx.globalAlpha = 0.5; it.lines.forEach((l, i) => ctx.fillText(l, CX, it.y + i * it.lh)); ctx.restore(); }
      it.lines.forEach((l, i) => ctx.fillText(l, CX, it.y + i * it.lh));
      continue;
    }
    if (it.role === 'tarot') {
      const gapX = 64, total = it.cardW * 3 + gapX * 2;
      spec.cards.forEach((c, k) => {
        const colX = CX - total / 2 + k * (it.cardW + gapX) + it.cardW / 2;
        const top = it.y + 4;
        cardFace(ctx, E, arts[k], colX - it.cardW / 2, top, it.cardW, it.cardH, c.rev, c.name);
        let y = top + it.cardH + 14;
        ctx.fillStyle = E.gold; ctx.font = `600 15px ${FONT.mono}`;
        spaced(ctx, c.numeral, colX, y, 3);
        y += 20;
        ctx.font = `14px ${FONT.mono}`;
        spaced(ctx, c.pos.replace(/^The /, '').toUpperCase(), colX, y, 2);
        y += 28;
        ctx.fillStyle = E.ink; ctx.font = cssFont(it.nameFont);
        it.names[k].forEach((l, i) => ctx.fillText(l, colX, y + i * it.nameLh));
        y += it.names[k].length * it.nameLh + 4;
        ctx.fillStyle = c.rev ? E.lavender : E.dim; ctx.font = `16px ${FONT.mono}`;
        ctx.fillText(c.rev ? 'reversed' : 'upright', colX, y);
      });
      continue;
    }
    if (it.role === 'rule') {
      ctx.save(); ctx.strokeStyle = E.goldSoft; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(X0 + 80, it.y + 6); ctx.lineTo(CX - 20, it.y + 6); ctx.moveTo(CX + 20, it.y + 6); ctx.lineTo(X1 - 80, it.y + 6); ctx.stroke();
      ctx.fillStyle = E.gold; ctx.globalAlpha = 0.9; star(ctx, CX, it.y + 6, 8);
      ctx.restore();
      continue;
    }
    if (it.role === 'sign') {
      ctx.fillStyle = E.ink; ctx.font = `46px ${FONT.black}`;
      ctx.fillText('Nola Drift', CX, it.y);
      continue;
    }
    if (it.role === 'site') {
      ctx.fillStyle = E.lavender; ctx.font = `20px ${FONT.mono}`;
      spaced(ctx, 'NOLADRIFT.COM', CX, it.y, 5);
    }
  }
  const blob = await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no image'))), 'image/png'));
  return { blob, plan, missing: arts.filter((a) => !a).length };
}

// nola-drift-threefold-oracle-2026-12-12.png (print edition: …-print.png)
export const oracleFileName = (spec, edition = 'midnight') =>
  `nola-drift-threefold-oracle-${/^\d{4}-\d{2}-\d{2}$/.test(spec.date) ? spec.date : 'day'}${edition === 'parchment' ? '-print' : ''}.png`;

// The whole oracle as plain text (for sharing alongside the image, and for screen readers).
export function oracleText(spec) {
  return [
    `The Threefold Oracle · ${spec.dateText}`,
    '',
    `I · The Omen: ${spec.omen.title}`, spec.omen.passage, `Invitation: ${spec.omen.invitation}`, '',
    `II · The Experiment: ${spec.exp.title} (${spec.exp.category})`, spec.exp.text, `Challenge: ${spec.exp.challenge}`, '',
    `III · The Tarot: ${spec.cards.map((c, k) => `${SPREAD[k].label}: ${c.name}${c.rev ? ' (reversed)' : ''}`).join('; ')}`, spec.whole, '',
    spec.final, '',
    `Nola Drift · ${spec.url}`,
  ].join('\n');
}
