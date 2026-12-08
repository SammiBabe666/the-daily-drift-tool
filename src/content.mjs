// ─────────────────────────────────────────────────────────────
// Reads the two libraries from content/omens/*.md and content/experiments/*.md.
//
// Each entry is written like this (one line per field):
//
//   ## The Chrysalis Hanging Still
//   theme: transformation | tags: patience, stillness
//   Omen: …
//   Reflection: …
//   Invitation: …
//
//   ## The Story From a Sound
//   category: Creative Writing | difficulty: Gentle | needs: nothing | tags: listening
//   Experiment: …
//   Materials: …
//   Challenge: …
//   Discovery: …
//
// Files are read in name order, entries in the order written: that order is the
// rotation order. An entry's id (slug) comes from its title unless a line
// `slug: …` is given, so renaming a title without a slug line changes its link.
// ─────────────────────────────────────────────────────────────
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { slugify } from '../site/js/taxonomy.mjs';

const FIELDS = {
  omen: { omen: 'omen', reflection: 'reflection', invitation: 'invitation' },
  experiment: { experiment: 'experiment', materials: 'materials', challenge: 'challenge', discovery: 'discovery' },
};

export function parseFile(text, kind, file) {
  const out = [];
  const blocks = text.replace(/\r\n?/g, '\n').split(/^## /m).slice(1);
  for (const block of blocks) {
    const lines = block.split('\n');
    const e = { title: lines[0].trim(), tags: [], _file: file };
    let last = null;
    for (const raw of lines.slice(1)) {
      const line = raw.trim();
      if (!line || line.startsWith('<!--')) { last = null; continue; }
      if (line.includes('|') && /^[a-z]+:/.test(line) && !/^(omen|reflection|invitation|experiment|materials|challenge|discovery):/i.test(line)) {
        for (const part of line.split('|')) {
          const m = /^\s*([a-z]+)\s*:\s*(.*?)\s*$/.exec(part);
          if (!m) continue;
          if (m[1] === 'tags') e.tags = m[2].split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
          else e[m[1]] = m[2];
        }
        last = null; continue;
      }
      const m = /^([A-Za-z]+)\s*:\s*(.*)$/.exec(line);
      const key = m && FIELDS[kind][m[1].toLowerCase()];
      if (key) { e[key] = m[2].trim(); last = key; continue; }
      if (m && m[1].toLowerCase() === 'slug') { e.slug = m[2].trim(); continue; }
      if (last) e[last] += ' ' + line; // a field may wrap onto following lines
      else e._stray = (e._stray || []).concat(line);
    }
    e.id = e.slug || slugify(e.title);
    delete e.slug;
    out.push(e);
  }
  return out;
}

export function readLibrary(dir, kind) {
  const files = readdirSync(dir).filter((f) => f.endsWith('.md')).sort();
  return files.flatMap((f) => parseFile(readFileSync(join(dir, f), 'utf8'), kind, f));
}

// The two collections as the site uses them. Both started on 5 December 2026,
// the day the Daily Drift first opened on noladrift.com; the first three
// entries of each are the ones published on 5, 6 and 7 December.
export const COLLECTIONS = [
  { key: 'omens', kind: 'omen', dir: 'content/omens', startDate: '2026-12-05', size: 999 },
  { key: 'experiments', kind: 'experiment', dir: 'content/experiments', startDate: '2026-12-05', size: 999 },
];

const strip = (e) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith('_')));

export function loadCollections(root = new URL('..', import.meta.url).pathname, { raw = false } = {}) {
  return Object.fromEntries(COLLECTIONS.map((c) => {
    const entries = readLibrary(join(root, c.dir), c.kind);
    return [c.key, { key: c.key, kind: c.kind, startDate: c.startDate, size: c.size, entries: raw ? entries : entries.map(strip) }];
  }));
}
