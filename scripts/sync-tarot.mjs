// ─────────────────────────────────────────────────────────────
// Mirrors the Tarot Room's deck into the Daily Drift.
//
// The deck has ONE home: the Tarot Oracle by Nola Drift
// (github.com/SammiBabe666/op1-tarot-reader-for-HK), imported into noladrift.com
// as public/data/tarot.json with the card art in public/images/tarot/.
// The Daily Drift never edits or adds cards; it keeps a read-only copy in
// site/tarot/ so the Daily Tarot and the Threefold Oracle card can draw the
// artwork on a canvas from the same address (no cross-site images).
//
//   node scripts/sync-tarot.mjs                     from the live https://noladrift.com
//   node scripts/sync-tarot.mjs /path/to/NolaDrift.com   from a checkout of that repo
//   node scripts/sync-tarot.mjs --soft              (publishing) keep the copy if the source can't be reached
// ─────────────────────────────────────────────────────────────
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const OUT = join(ROOT, 'site', 'tarot');
const args = process.argv.slice(2);
const soft = args.includes('--soft');
const src = args.find((a) => !a.startsWith('--')) || 'https://noladrift.com';
const remote = /^https?:\/\//.test(src);

async function get(rel, binary) {
  if (remote) {
    const r = await fetch(src.replace(/\/$/, '') + '/' + rel, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`${rel}: HTTP ${r.status}`);
    return binary ? Buffer.from(await r.arrayBuffer()) : await r.text();
  }
  const f = join(src, 'public', rel);
  return binary ? readFileSync(f) : readFileSync(f, 'utf8');
}

export function checkDeck(deck) {
  const problems = [];
  if (!deck || !Array.isArray(deck.cards)) return ['no cards'];
  if (deck.cards.length !== 78) problems.push(`${deck.cards.length} cards, expected 78`);
  const slugs = new Set();
  for (const c of deck.cards) {
    if (slugs.has(c.slug)) problems.push(`duplicate ${c.slug}`);
    slugs.add(c.slug);
    for (const side of ['upright', 'reversed'])
      for (const k of ['word', 'theme', 'tone', 'keywords', 'glance', 'reflect', 'ask', 'present', 'future'])
        if (!c[side]?.[k]) problems.push(`${c.slug} ${side}: no ${k}`);
    for (const k of ['name', 'light', 'shadow', 'explain', 'symbol']) if (!c[k]) problems.push(`${c.slug}: no ${k}`);
  }
  return problems;
}

async function main() {
  let deckText;
  try {
    deckText = await get('data/tarot.json');
  } catch (e) {
    if (soft && existsSync(join(OUT, 'tarot.json'))) { console.log(`tarot: source unreachable (${e.message}); keeping the copy in site/tarot/`); return; }
    throw e;
  }
  const deck = JSON.parse(deckText);
  const problems = checkDeck(deck);
  if (problems.length) {
    const msg = `tarot: the source deck is not complete:\n  ${problems.slice(0, 12).join('\n  ')}`;
    if (soft && existsSync(join(OUT, 'tarot.json'))) { console.log(msg + '\n  keeping the copy in site/tarot/'); return; }
    throw new Error(msg);
  }
  mkdirSync(join(OUT, 'cards'), { recursive: true });
  let fetched = 0;
  for (const c of deck.cards) {
    const file = join(OUT, 'cards', c.slug + '.webp');
    try {
      const buf = await get(`images/tarot/${c.slug}.webp`, true);
      if (!existsSync(file) || !readFileSync(file).equals(buf)) { writeFileSync(file, buf); fetched++; }
    } catch (e) {
      if (!(soft && existsSync(file))) throw e;
    }
  }
  const before = existsSync(join(OUT, 'tarot.json')) ? readFileSync(join(OUT, 'tarot.json'), 'utf8') : '';
  const out = JSON.stringify(deck);
  if (before !== out) writeFileSync(join(OUT, 'tarot.json'), out);
  console.log(`tarot: ${deck.cards.length} cards from ${remote ? src : 'a local checkout'} · text ${before === out ? 'unchanged' : 'updated'} · ${fetched} image(s) updated`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message || e); process.exit(1); });
