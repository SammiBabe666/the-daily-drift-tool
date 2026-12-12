// Checks for the Daily Tarot and the Threefold Oracle layout (no browser needed).
//   node scripts/test-tarot.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { checkDeck } from './sync-tarot.mjs';
import { SPREAD, drawReading, readCards, wholeReading, finalMessage, validPicks, seededRand, DISCLAIMER } from '../site/js/tarot.mjs';
import { planOracle, shorten, moonPhase, oracleFileName, OH } from '../site/js/oracle.mjs';
import { loadCollections } from '../src/content.mjs';
import { entryFor, addDays, parseISO } from '../site/js/core.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const deck = JSON.parse(readFileSync(ROOT + 'site/tarot/tarot.json', 'utf8'));
let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('  ✓ ' + name); };

t('the mirrored deck is the full Tarot Room deck: 78 cards, every meaning present, every image there', () => {
  assert.deepEqual(checkDeck(deck), []);
  for (const c of deck.cards) readFileSync(ROOT + `site/tarot/cards/${c.slug}.webp`);
  assert.equal(deck.cards.filter((c) => c.arcana === 'major').length, 22);
});

t('the Tarot Room’s disclaimer is kept word for word', () => {
  const room = 'A tarot reading is a mirror for reflection, not a prediction. Nothing here is guaranteed to happen; take what is useful and leave the rest.';
  assert.equal(DISCLAIMER, room);
});

t('a draw is three different cards from the deck, upright or reversed (100,000 draws)', () => {
  const seen = new Set(); let rev = 0;
  for (let i = 0; i < 100000; i++) {
    const p = drawReading(deck);
    assert.equal(new Set(p.map((x) => x.slug)).size, 3);
    assert.ok(validPicks(p, deck));
    p.forEach((x) => { seen.add(x.slug); rev += x.rev; });
  }
  assert.equal(seen.size, 78, 'every card can appear');
  assert.ok(Math.abs(rev / 300000 - 0.5) < 0.01, 'about half reversed');
});

t('a seeded draw (used only when the browser can’t keep a reading) repeats for the same day', () => {
  assert.deepEqual(drawReading(deck, seededRand('d:2026-12-12')), drawReading(deck, seededRand('d:2026-12-12')));
  assert.notDeepEqual(drawReading(deck, seededRand('d:2026-12-12')), drawReading(deck, seededRand('d:2026-12-13')));
});

t('stored readings that are broken or name unknown cards are refused', () => {
  assert.equal(validPicks([{ slug: 'the-fool', rev: false }, { slug: 'the-fool', rev: true }, { slug: 'death', rev: false }], deck), false);
  assert.equal(validPicks([{ slug: 'the-joker', rev: false }, { slug: 'the-fool', rev: true }, { slug: 'death', rev: false }], deck), false);
  assert.equal(validPicks(null, deck), false);
  assert.equal(readCards([{ slug: 'x' }], deck), null);
});

t('each place reads the right part of the card, upright and reversed, for all 78 cards', () => {
  for (let i = 0; i < 78; i++) for (const rev of [false, true]) {
    const c = deck.cards[i], o = rev ? c.reversed : c.upright;
    const others = deck.cards.filter((_, j) => j !== i).slice(0, 2).map((x) => ({ slug: x.slug, rev: false }));
    for (let pos = 0; pos < 3; pos++) {
      const picks = [...others]; picks.splice(pos, 0, { slug: c.slug, rev });
      const r = readCards(picks, deck)[pos];
      assert.equal(r.pos.key, SPREAD[pos].key);
      assert.equal(r.name, c.name); assert.equal(r.rev, rev); assert.equal(r.glance, o.glance); assert.equal(r.ask, o.ask); assert.equal(r.meaning, o.reflect);
      const want = { atmosphere: o.present, tension: rev ? c.light : c.shadow, way: o.future }[SPREAD[pos].key];
      assert.equal(r.body.toLowerCase(), want.toLowerCase());
    }
  }
});

t('the whole reading is one passage naming all three themes, for every tone combination', () => {
  for (let n = 0; n < 3000; n++) {
    const cards = readCards(drawReading(deck), deck);
    const w = wholeReading(cards);
    for (const c of cards) assert.ok(w.includes(c.theme), w);
    assert.ok(!/\{x\}|undefined/.test(w));
    assert.equal(w.split(/(?<=[.!?])\s/).length, 3, w);
    assert.match(w, /^[A-Z]/);
    const f = finalMessage({ theme: 'growth' }, { category: 'Sound Design' }, cards);
    assert.match(f, /^Carry growth into today’s sound design, and .+ (light the way|gently|where it bends)\.$/);
  }
});

t('the moon on the card is the real phase (checked against known full and new moons)', () => {
  assert.equal(moonPhase('2026-12-24').name, 'full moon');   // full moon, 24 Dec 2026
  assert.equal(moonPhase('2026-12-09').name, 'new moon');    // new moon, 9 Dec 2026
  assert.ok(moonPhase('2026-12-16').waxing);
});

t('shorten() keeps whole sentences or whole words, and never goes past its lines', () => {
  const m = (s) => s.length * 10;
  const text = 'One two three four. Five six seven eight nine. Ten eleven twelve thirteen fourteen fifteen.';
  const r = shorten(text, 200, 2, m);
  assert.ok(r.lines.length <= 2 && r.cut);
  assert.ok(/[.!?…]$/.test(r.lines.at(-1)));
  const r2 = shorten('word '.repeat(80), 200, 2, m);
  assert.ok(r2.lines.length <= 2 && r2.lines.at(-1).endsWith('…'));
  assert.deepEqual(shorten('short', 200, 1, m), { lines: ['short'], cut: false });
});

t('every day’s Threefold Oracle plan stays inside the card (a cycle of 999 days, rough measure)', () => {
  // Real fonts are checked in the browser test; this guards the layout arithmetic with a
  // pessimistic measure (wider letters than IM Fell), so long entries must shorten safely.
  const data = loadCollections(ROOT);
  const measure = (text, f) => text.length * f.size * (f.family === 'black' ? 0.5 : f.family === 'mono' ? 0.62 : 0.5);
  const start = parseISO('2026-12-05');
  for (let n = 0; n < 999; n++) {
    const d = addDays(start, n);
    const omen = entryFor(data.omens, d), exp = entryFor(data.experiments, d);
    const cards = readCards(drawReading(deck, seededRand('p' + n)), deck);
    const spec = { omen: { title: omen.title, theme: omen.theme, passage: omen.omen, invitation: omen.invitation }, exp: { title: exp.title, category: exp.category, difficulty: exp.difficulty, text: exp.experiment, challenge: exp.challenge },
      cards: cards.map((c) => ({ name: c.name, rev: c.rev })), whole: wholeReading(cards), final: finalMessage(omen, exp, cards) };
    const p = planOracle(spec, measure);
    assert.ok(p.fits, `day ${n}: bottom ${p.bottom} > ${OH}`);
    let prev = 0;
    for (const it of p.items) { assert.ok(it.y >= prev - 0.5, `day ${n}: ${it.role} overlaps`); prev = it.y + (it.lines ? it.lines.length * it.lh : 0); }
  }
});

t('file names are plain and dated', () => {
  assert.equal(oracleFileName({ date: '2026-12-12' }), 'nola-drift-threefold-oracle-2026-12-12.png');
  assert.equal(oracleFileName({ date: '2026-12-12' }, 'parchment'), 'nola-drift-threefold-oracle-2026-12-12-print.png');
});

console.log(`✓ ${passed} tarot checks passed`);
