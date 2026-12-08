// Validates both libraries.   node scripts/validate.mjs   (add --partial while writing)
//
// Fails on: wrong counts, missing or empty fields, stray lines, duplicate slugs
// or titles, unknown themes/categories/difficulty/needs, placeholder text,
// visible numbering in titles, unsafe practices in experiments, and exact or
// near-identical passages anywhere in a collection.
import { loadCollections } from '../src/content.mjs';
import { THEMES, CATEGORIES, DIFFICULTY, NEEDS, slugify } from '../site/js/taxonomy.mjs';
import { parseISO } from '../site/js/core.mjs';

const partial = process.argv.includes('--partial');
const cols = loadCollections(undefined, { raw: true });
let errors = 0, warnings = 0;
const err = (m) => { errors++; console.error('  ✗ ' + m); };
const warn = (m) => { warnings++; console.warn('  ! ' + m); };

const PLACEHOLDER = /\b(lorem|ipsum|todo|tbd|tbc|fixme|xxx|placeholder|insert (?:text|here)|coming soon)\b|\[\s*\]|\{\{|\}\}/i;
const NUMBERED = /(?:^|\s)(?:#\s*\d+|no\.\s*\d+|entry\s+\d+|omen\s+\d+|experiment\s+\d+)\b/i;
// Experiments must never ask for these.
const UNSAFE = [
  [/\bsolder/i, 'soldering'], [/\bmains\b|\bwall socket|\b(?:110|120|220|230|240)\s?v\b/i, 'mains electricity'],
  [/\bcircuit[- ]bend/i, 'circuit bending'], [/\bopen (?:up )?the (?:case|casing|back panel)/i, 'opening a device'],
  [/\bfeedback\b/i, 'audio feedback'], [/\bfull volume\b|\bmax(?:imum)? volume\b|\bas loud as possible\b/i, 'loud volume'],
  [/\bopen flame|\b(?:light|strike|burn|set)\w*\s+(?:a\s+|the\s+|on\s+)?(?:candle|match|fire|paper|it)\b|\bcandles?\b|\ba lighter\b/i, 'open flame'], [/\bcopyrighted\b|\bfavou?rite (?:song|track|record) (?:as|for) (?:a )?sample/i, 'copyrighted material'],
  [/\bsample (?:a|any) (?:commercial|famous|pop|hit)/i, 'copyrighted material'], [/\bmagnet\w* (?:on|near) (?:the )?(?:screen|hard drive)/i, 'damaging equipment'],
];
const FIELDS = { omen: ['title', 'theme', 'omen', 'reflection', 'invitation'], experiment: ['title', 'category', 'difficulty', 'needs', 'experiment', 'materials', 'challenge', 'discovery'] };
const LONG = { omen: ['omen', 'reflection'], experiment: ['experiment', 'challenge', 'discovery'] };
const MIN = { omen: 60, reflection: 150, invitation: 40, experiment: 60, materials: 10, challenge: 25, discovery: 45 };

const STOP = new Set('the a an of to and is in it its you your yours be been can that not are for or as with this these those what on but by at from do does have has into each one so if no i me my we our they them their there here then than when who which will would could should may might just only also very more most all any some out up over under about after before again once is was were am being'.split(' '));
const words = (s) => String(s).toLowerCase().match(/[a-z']+/g)?.filter((w) => w.length > 2 && !STOP.has(w)) || [];
const shingles = (s, n = 4) => { const w = String(s).toLowerCase().match(/[a-z']+/g) || []; const out = new Set(); for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(' ')); return out; };
const jaccard = (a, b) => { if (!a.size || !b.size) return 0; let n = 0; for (const x of a) if (b.has(x)) n++; return n / (a.size + b.size - n); };
const containment = (a, b) => { if (!a.size || !b.size) return 0; let n = 0; for (const x of a) if (b.has(x)) n++; return n / Math.min(a.size, b.size); };
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

for (const col of Object.values(cols)) {
  const E = col.entries, kind = col.kind;
  console.log(`\n${col.key} (${E.length} entries, starts ${col.startDate})`);
  if (!parseISO(col.startDate)) err(`startDate "${col.startDate}" is not a valid date`);
  if (E.length !== col.size) (partial ? warn : err)(`${E.length} entries: expected exactly ${col.size}`);
  const ids = new Map(), titles = new Map();
  E.forEach((e, i) => {
    const at = `${e._file} · ${e.title || '(no title)'}`;
    for (const f of FIELDS[kind]) if (!e[f] || !String(e[f]).trim()) err(`${at}: missing "${f}"`);
    if (e._stray) err(`${at}: lines outside any field: ${e._stray.join(' / ').slice(0, 80)}`);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(e.id)) err(`${at}: slug "${e.id}" is not a clean slug`);
    if (/^\d+$|^(omen|experiment)-\d+$/.test(e.id)) err(`${at}: slug is a sequential number`);
    if (ids.has(e.id)) err(`${at}: duplicate slug "${e.id}" (also in ${ids.get(e.id)})`); ids.set(e.id, e._file);
    const t = norm(e.title);
    if (titles.has(t)) err(`${at}: duplicate title (also in ${titles.get(t)})`); titles.set(t, e._file);
    if (NUMBERED.test(e.title)) err(`${at}: title looks numbered`);
    for (const f of FIELDS[kind]) if (PLACEHOLDER.test(e[f] || '')) err(`${at}: placeholder-like text in ${f}`);
    for (const [f, n] of Object.entries(MIN)) if (e[f] != null && String(e[f]).length < n) err(`${at}: ${f} is very short (${String(e[f]).length} chars, minimum ${n})`);
    if (kind === 'omen') {
      if (!THEMES[e.theme]) err(`${at}: unknown theme "${e.theme}"`);
    } else {
      if (!CATEGORIES.includes(e.category)) err(`${at}: unknown category "${e.category}"`);
      if (!DIFFICULTY.includes(e.difficulty)) err(`${at}: unknown difficulty "${e.difficulty}"`);
      if (!NEEDS[e.needs]) err(`${at}: unknown needs "${e.needs}"`);
      const all = [e.title, e.experiment, e.materials, e.challenge, e.discovery].join(' ');
      for (const [re, what] of UNSAFE) if (re.test(all)) err(`${at}: mentions ${what}`);
      if (/teenage engineering|op-1|op-z|op-xy|ep-133|ep-2350|pocket operator/i.test(all) && !/optional|any |or /i.test(e.materials)) err(`${at}: brand hardware must be optional`);
    }
    if (slugify(e.title) !== e.id) warn(`${at}: slug "${e.id}" differs from its title`);
  });

  // Exact and near-identical passages.
  const textFields = kind === 'omen' ? ['omen', 'reflection', 'invitation'] : ['experiment', 'challenge', 'discovery'];
  for (const f of textFields) {
    const seen = new Map();
    E.forEach((e) => { const k = norm(e[f]); if (seen.has(k)) err(`"${e.title}" ${f} is identical to "${seen.get(k)}"`); seen.set(k, e.title); });
  }
  const sh = E.map((e) => Object.fromEntries(textFields.map((f) => [f, shingles(e[f])])));
  const bag = E.map((e) => new Set(words(textFields.map((f) => e[f]).join(' '))));
  for (let i = 0; i < E.length; i++)
    for (let j = i + 1; j < E.length; j++) {
      for (const f of textFields) {
        const c = containment(sh[i][f], sh[j][f]);
        if (c >= 0.5 && sh[i][f].size >= 6 && sh[j][f].size >= 6) err(`"${E[i].title}" and "${E[j].title}": ${f} share ${Math.round(c * 100)}% of their phrasing`);
      }
      const jw = jaccard(bag[i], bag[j]);
      if (jw >= 0.42) err(`"${E[i].title}" and "${E[j].title}": near-identical wording overall (${Math.round(jw * 100)}% shared vocabulary)`);
    }
  console.log(`  ${ids.size} unique slugs, ${titles.size} unique titles`);
}

console.log(`\n${errors ? `✗ ${errors} problem(s)` : '✓ both libraries are valid'}${warnings ? `, ${warnings} warning(s)` : ''}`);
process.exit(errors ? 1 : 0);
