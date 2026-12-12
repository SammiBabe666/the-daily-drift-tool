// ─────────────────────────────────────────────────────────────
// THE DAILY DRIFT — the Daily Tarot. Pure functions, no DOM, no storage.
//
// The deck and every card meaning come from the Tarot Room (noladrift.com/tarot/),
// mirrored read-only into /tarot/tarot.json by scripts/sync-tarot.mjs. Nothing here
// adds a card or rewrites a meaning. The Daily Tarot only gives the same cards a
// spread of their own and reads them in place:
//
//   I   THE ATMOSPHERE      the card's "present" reading
//   II  THE HIDDEN TENSION  the card's other face (an upright card's shadow,
//                           a reversed card's light) beside its Waite meaning
//   III THE WAY THROUGH     the card's "future" reading, as a way forward
//
// A reading is stored as three { slug, rev } picks, so a past reading is
// re-read exactly as it was drawn.
// ─────────────────────────────────────────────────────────────

export const SPREAD = [
  { key: 'atmosphere', numeral: 'I', label: 'The Atmosphere', question: 'What energy, feeling, or circumstance is surrounding today?' },
  { key: 'tension', numeral: 'II', label: 'The Hidden Tension', question: 'What deserves attention, acceptance, or a different perspective?' },
  { key: 'way', numeral: 'III', label: 'The Way Through', question: 'What wisdom, action, or invitation might help you move through the day?' },
];

// The Tarot Room's own words, kept with every reading.
export const DISCLAIMER = 'A tarot reading is a mirror for reflection, not a prediction. Nothing here is guaranteed to happen; take what is useful and leave the rest.';
export const CREDIT = 'Cards and meanings from the Tarot Room: the Tarot Oracle by Nola Drift, original writing grounded in A. E. Waite’s The Pictorial Key to the Tarot (1910). Card art by Pamela Colman Smith (1909), public domain.';

// ── Randomness ──
// A fair integer below n from the browser's crypto source (Math.random as a last resort).
export function cryptoRand(n) {
  try { const a = new Uint32Array(1); globalThis.crypto.getRandomValues(a); return a[0] % n; } catch { return Math.floor(Math.random() * n); }
}
// A repeatable generator from a string (used only when the browser can't keep a reading).
export function seededRand(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  let s = h >>> 0;
  return (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 4294967296) * n); };
}

// Three different cards, each upright or reversed. Without replacement: a
// partial Fisher–Yates shuffle over the whole deck.
export function drawReading(deck, rand = cryptoRand) {
  const idx = deck.cards.map((_, i) => i);
  const picks = [];
  for (let k = 0; k < 3; k++) {
    const j = k + rand(idx.length - k);
    [idx[k], idx[j]] = [idx[j], idx[k]];
    picks.push({ slug: deck.cards[idx[k]].slug, rev: rand(2) === 1 });
  }
  return picks;
}

// A stored reading is sound when it names three different cards that are in the deck.
export function validPicks(picks, deck) {
  if (!Array.isArray(picks) || picks.length !== 3) return false;
  const slugs = new Set(deck.cards.map((c) => c.slug));
  const seen = new Set();
  return picks.every((p) => p && typeof p.slug === 'string' && slugs.has(p.slug) && !seen.has(p.slug) && seen.add(p.slug) && typeof p.rev === 'boolean');
}

// ── Reading the cards ──
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

// Picks → the full cards, in their places, with everything each place says.
export function readCards(picks, deck) {
  if (!validPicks(picks, deck)) return null;
  const bySlug = new Map(deck.cards.map((c, i) => [c.slug, { c, i }]));
  return picks.map((p, k) => {
    const { c, i } = bySlug.get(p.slug);
    const o = p.rev ? c.reversed : c.upright;
    const pos = SPREAD[k];
    let lead, body;
    if (pos.key === 'atmosphere') { lead = 'Around you'; body = o.present; }
    else if (pos.key === 'tension') { lead = p.rev ? 'What is being missed' : 'Beneath the surface'; body = p.rev ? c.light : c.shadow; }
    else { lead = 'A way forward'; body = o.future; }
    return {
      pos, index: i, slug: c.slug, name: c.name, rev: p.rev, arcana: c.arcana,
      word: o.word, keywords: o.keywords, theme: o.theme, tone: o.tone || 'T',
      glance: o.glance, lead, body: cap(body), meaning: o.reflect, ask: o.ask,
      explain: c.explain, symbol: c.symbol, face: p.rev ? { label: 'Shadow', text: c.shadow } : { label: 'Light', text: c.light },
    };
  });
}

// ── The whole reading: one message from the three ──
// Each place has a sentence for each tone of card (L light, S shadow, T turning,
// as the Tarot Oracle marks them), so the three sentences read as one passage.
const CLAUSE = {
  atmosphere: {
    L: ['Today opens on {x}, and there is light enough to work by.', 'The day is lit by {x}; let it warm what it touches.'],
    S: ['Today arrives under {x}; let it be weather, not a verdict.', 'The day carries {x}, and it does not have to carry you.'],
    T: ['Today hangs on {x}, still deciding what it will become.', 'The air today holds {x}, unsettled and full of possibility.'],
  },
  tension: {
    L: ['Beneath it, {x} asks to be trusted rather than doubted.', 'Underneath, {x} waits for you to accept it as your own.'],
    S: ['Beneath it runs {x}; it does not need fixing today, only noticing.', 'Underneath sits {x}, asking to be seen without blame.'],
    T: ['Beneath it, {x} is shifting; try looking at it from another side.', 'Underneath, {x} stirs, and it may look different by evening.'],
  },
  way: {
    L: ['The way through is {x}: follow it gently.', 'Let {x} carry you through the hours.'],
    S: ['The way through is to meet {x} with open eyes, and gently.', 'To move through, name {x} honestly; naming it loosens its hold.'],
    T: ['The way through may be {x}, taken one step at a time.', 'Let {x} show you where the path bends, and walk it slowly.'],
  },
};
const pickVariant = (list, seed) => list[seed % list.length];

export function wholeReading(cards) {
  if (!cards) return '';
  const seed = cards.reduce((a, c) => a + c.index, 0);
  return cards.map((c, k) => cap(pickVariant(CLAUSE[c.pos.key][c.tone] || CLAUSE[c.pos.key].T, seed + k).replace('{x}', c.theme))).join(' ');
}

// ── The final line of the Threefold Oracle: all three in one breath ──
const THEME_WORD = { growth: 'growth', 'letting-go': 'letting go', 'self-acceptance': 'self-acceptance' };
export function finalMessage(omen, exp, cards, themeLabel = (t) => t) {
  const way = cards?.[2];
  const theme = THEME_WORD[omen.theme] || themeLabel(omen.theme);
  const first = `Carry ${theme} into today’s ${String(exp.category || 'experiment').toLowerCase()}`;
  if (!way) return first + '.';
  const tail = { L: `and let ${way.word} light the way`, S: `and meet ${way.word} gently`, T: `and follow ${way.word} where it bends` }[way.tone] || `and follow ${way.word} where it bends`;
  return `${first}, ${tail}.`;
}

// Card names for plain text ("The Fool (reversed) · Five of Cups · The Star").
export const cardLine = (cards) => cards.map((c) => `${c.name}${c.rev ? ' (reversed)' : ''}`).join(' · ');
