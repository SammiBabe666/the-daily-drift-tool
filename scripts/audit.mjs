// Content diversity audit.   node scripts/audit.mjs [--write]
// Reports how evenly the collections spread across themes and categories, which
// openings and phrases recur too often, and the most similar pairs of entries.
// With --write, saves the report to AUDIT.md. It informs; validate.mjs enforces.
import { writeFileSync } from 'node:fs';
import { loadCollections } from '../src/content.mjs';

const cols = loadCollections(undefined, { raw: true });
const out = [];
const say = (s = '') => { out.push(s); console.log(s); };
const tally = (xs) => [...xs.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1]);
const STOP = new Set('the a an of to and is in it its you your be can that not are for or as with this what on but by at from do have has into one so if no i me my we our they them their there here then than when who which will would could should may might just only also more most all any some out up about after before again once was were am being even still how like'.split(' '));
const toks = (s) => String(s).toLowerCase().match(/[a-z']+/g) || [];
const grams = (s, n) => { const w = toks(s); const g = new Set(); for (let i = 0; i + n <= w.length; i++) { const x = w.slice(i, i + n); if (x.filter((y) => !STOP.has(y)).length >= 2) g.add(x.join(' ')); } return g; };
const bag = (s) => new Set(toks(s).filter((w) => w.length > 3 && !STOP.has(w)));
const jac = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n / (a.size + b.size - n || 1); };

say('# Daily Drift · content diversity audit');
say(`\n_Generated ${new Date().toISOString().slice(0, 10)}._`);
for (const col of Object.values(cols)) {
  const E = col.entries, omen = col.kind === 'omen';
  const fields = omen ? ['omen', 'reflection', 'invitation'] : ['experiment', 'materials', 'challenge', 'discovery'];
  say(`\n## ${col.key} · ${E.length} entries`);
  if (omen) say(`\n**Themes:** ${tally(E.map((e) => e.theme)).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
  else {
    say(`\n**Categories:** ${tally(E.map((e) => e.category)).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
    say(`\n**Difficulty:** ${tally(E.map((e) => e.difficulty)).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
    say(`\n**Needs:** ${tally(E.map((e) => e.needs)).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
  }
  say('\n**Most repeated openings** (first two words of each field):');
  for (const f of fields) say(`- ${f}: ${tally(E.map((e) => toks(e[f]).slice(0, 2).join(' '))).slice(0, 6).map(([k, v]) => `“${k}” ${v}`).join(', ')}`);
  say('\n**Phrases found in the most entries** (four words):');
  const g = tally(E.flatMap((e) => [...grams(fields.map((f) => e[f]).join(' '), 4)]));
  say(g.slice(0, 15).map(([k, v]) => `“${k}” ${v}`).join(' · '));
  const B = E.map((e) => bag([e.title, ...fields.map((f) => e[f])].join(' ')));
  const pairs = [];
  for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) { const s = jac(B[i], B[j]); if (s > 0.18) pairs.push([s, E[i].title, E[j].title]); }
  pairs.sort((a, b) => b[0] - a[0]);
  say('\n**Most similar pairs** (shared vocabulary; review anything above 30%):');
  for (const [s, a, b] of pairs.slice(0, 10)) say(`- ${Math.round(s * 100)}% · ${a} / ${b}`);
  const titleWords = tally(E.flatMap((e) => toks(e.title).filter((w) => !STOP.has(w))));
  say(`\n**Most used title words:** ${titleWords.slice(0, 12).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
}
if (process.argv.includes('--write')) writeFileSync(new URL('../AUDIT.md', import.meta.url), out.join('\n') + '\n');
