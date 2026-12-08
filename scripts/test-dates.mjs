// Rotation and date tests.   node scripts/test-dates.mjs
// Run under other time zones too: TZ=Pacific/Kiritimati node scripts/test-dates.mjs
import assert from 'node:assert/strict';
import { loadCollections } from '../src/content.mjs';
import {
  parseISO, toISO, addDays, entryFor, statusOf, dayIndex, cyclePosition, cycleNumber, dateForPosition,
  appearances, revealedCount, isRevealed, siteToday, zonedToday, msUntilZonedMidnight, dayNumber, datesBetween, firstStart,
} from '../site/js/core.mjs';
import { page, dayView, entryView, archiveView, savedView, aboutView, parseRoute, routePath, indexEntries } from '../site/js/render.mjs';

const data = loadCollections();
let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('  ✓ ' + name); };

for (const col of Object.values(data)) {
  const start = parseISO(col.startDate), N = col.entries.length;
  console.log(`${col.key} (${N})`);

  t('every entry appears exactly once in the first cycle, in order', () => {
    const seen = new Set();
    for (let i = 0; i < N; i++) {
      const e = entryFor(col, addDays(start, i));
      assert.equal(e.id, col.entries[i].id);
      assert.ok(!seen.has(e.id), `repeat on day ${i + 1}`);
      seen.add(e.id);
    }
    assert.equal(seen.size, N);
  });

  t('no premature repeats in any window of N consecutive days (simulated over five cycles)', () => {
    for (const offset of [0, 1, 17, N - 1, N, 2 * N + 333, 4 * N + 998]) {
      const seen = new Set();
      for (let i = 0; i < N; i++) seen.add(entryFor(col, addDays(start, offset + i)).id);
      assert.equal(seen.size, N, `window starting day ${offset}`);
    }
  });

  t('the rotation restarts after the last entry and keeps going', () => {
    assert.equal(entryFor(col, addDays(start, N - 1)).id, col.entries[N - 1].id);
    assert.equal(entryFor(col, addDays(start, N)).id, col.entries[0].id);
    assert.equal(cycleNumber(col, addDays(start, N)), 1);
    assert.equal(entryFor(col, addDays(start, 3 * N + 41)).id, col.entries[41].id);
    assert.equal(cyclePosition(col, addDays(start, 10 * N)), 0);
  });

  t('dates before the start still map safely (no negative indexes) and are marked "before"', () => {
    for (const k of [1, 2, N - 1, N, N + 1, 5 * N + 3]) {
      const d = addDays(start, -k);
      const p = cyclePosition(col, d);
      assert.ok(p >= 0 && p < N && Number.isInteger(p));
      assert.equal(statusOf(col, d, start), 'before');
    }
    assert.equal(revealedCount(col, addDays(start, -1)), 0);
  });

  t('every entry is reachable: each has a first date, and that date shows it', () => {
    col.entries.forEach((e, i) => {
      const d = dateForPosition(col, i);
      assert.equal(entryFor(col, d).id, e.id);
      assert.deepEqual(appearances(col, i, addDays(start, 4 * N - 1)).map(toISO), [0, 1, 2, 3].map((c) => toISO(dateForPosition(col, i, c))));
    });
    assert.equal(revealedCount(col, addDays(start, N + 50)), N);
  });

  t('leap years, month ends and year ends are ordinary days in the count', () => {
    assert.ok(parseISO('2028-02-29')); assert.equal(parseISO('2027-02-29'), null); assert.ok(parseISO('2400-02-29')); assert.equal(parseISO('2100-02-29'), null);
    for (const [a, b] of [['2028-02-28', '2028-02-29'], ['2028-02-29', '2028-03-01'], ['2027-02-28', '2027-03-01'], ['2026-12-31', '2027-01-01'], ['2027-04-30', '2027-05-01']])
      assert.equal(dayIndex(col, parseISO(b)) - dayIndex(col, parseISO(a)), 1, `${a} → ${b}`);
    assert.equal(dayIndex(col, parseISO('2028-12-31')) - dayIndex(col, parseISO('2028-01-01')), 365); // a leap year has 366 days
  });

  t('daylight-saving change days are ordinary days in the count', () => {
    for (const [a, b] of [['2027-03-13', '2027-03-14'], ['2027-03-14', '2027-03-15'], ['2027-11-06', '2027-11-07'], ['2027-11-07', '2027-11-08']])
      assert.equal(dayIndex(col, parseISO(b)) - dayIndex(col, parseISO(a)), 1);
  });

  t('the same date always gives the same entry', () => {
    const d = parseISO('2027-06-14'), id = entryFor(col, d).id;
    for (let k = 0; k < 100; k++) assert.equal(entryFor(col, { ...d }).id, id);
  });

  t('future days are sealed; the archive holds only arrived days', () => {
    const today = addDays(start, 40);
    assert.equal(statusOf(col, addDays(today, 1), today), 'future');
    assert.equal(statusOf(col, today, today), 'today');
    assert.equal(statusOf(col, addDays(today, -1), today), 'past');
    assert.ok(!isRevealed(col, 41, today)); assert.ok(isRevealed(col, 40, today));
    const arch = datesBetween(start, today);
    assert.equal(arch.length, 41); assert.equal(toISO(arch.at(-1)), col.startDate);
  });
}

t('the two collections rotate independently (different start dates give independent positions)', () => {
  const o = data.omens, x = { ...data.experiments, startDate: '2027-01-01' };
  const d = parseISO('2027-02-01');
  assert.notEqual(cyclePosition(o, d), cyclePosition(x, d));
  assert.equal(cyclePosition(x, d), 31);
  assert.equal(entryFor(data.experiments, d).id, data.experiments.entries[cyclePosition(data.experiments, d)].id);
});

t(`every visitor gets the same day: the site clock ignores this machine's time zone (${Intl.DateTimeFormat().resolvedOptions().timeZone})`, () => {
  const instant = new Date(Date.UTC(2026, 11, 8, 3, 30)); // 22:30 on 7 Dec in Cincinnati; 8 Dec in London/Tokyo
  assert.deepEqual(siteToday(instant), { y: 2026, m: 12, d: 7 });
  assert.deepEqual(zonedToday(instant, 'Asia/Tokyo'), { y: 2026, m: 12, d: 8 });
  assert.deepEqual(siteToday(new Date(Date.UTC(2026, 11, 8, 4, 59, 59))), { y: 2026, m: 12, d: 7 });
  assert.deepEqual(siteToday(new Date(Date.UTC(2026, 11, 8, 5, 0, 0))), { y: 2026, m: 12, d: 8 });
  assert.deepEqual(siteToday(new Date(Date.UTC(2027, 6, 1, 3, 59, 59))), { y: 2027, m: 6, d: 30 }); // summer: EDT
  assert.deepEqual(siteToday(new Date(Date.UTC(2027, 6, 1, 4, 0, 0))), { y: 2027, m: 7, d: 1 });
  // the night clocks spring forward and fall back
  assert.deepEqual(siteToday(new Date(Date.UTC(2027, 2, 14, 7, 30))), { y: 2027, m: 3, d: 14 });
  assert.deepEqual(siteToday(new Date(Date.UTC(2027, 10, 7, 5, 30))), { y: 2027, m: 11, d: 7 });
});

t('the countdown lands exactly on the next site midnight, across daylight-saving changes', () => {
  for (const s of [Date.UTC(2027, 2, 14, 4, 30), Date.UTC(2027, 2, 13, 12, 0), Date.UTC(2027, 10, 7, 3, 15), Date.UTC(2027, 10, 6, 12, 0), Date.UTC(2026, 11, 7, 12, 0)]) {
    const now = new Date(s), ms = msUntilZonedMidnight(now);
    assert.deepEqual(siteToday(new Date(s + ms - 1000)), siteToday(now));
    assert.notDeepEqual(siteToday(new Date(s + ms)), siteToday(now));
    assert.ok(ms > 0 && ms <= 25 * 3600000);
  }
});

t('every entry renders, with its title and none of its parts missing, and no visible numbering', () => {
  const today = addDays(parseISO(data.omens.startDate), 5000);
  const ctx = { data, today, href: (r) => routePath(r), state: {} };
  for (const [key, name] of [['omens', 'omen'], ['experiments', 'experiment']])
    for (const e of data[key].entries) {
      const html = entryView(key, e.id, ctx);
      assert.ok(html.includes(`data-kind="${name}"`), `${e.id} renders`);
      assert.ok(!html.includes('Not yet'), `${e.id} is reachable`);
      const fields = name === 'omen' ? ['omen', 'reflection', 'invitation'] : ['experiment', 'materials', 'challenge', 'discovery'];
      for (const f of fields) assert.ok(html.includes(esc(e[f])), `${e.id} shows ${f}`);
      assert.ok(!/No\.\s*\d|(?<!&)#\d{1,4}\b|Experiment \d|Omen \d|Entry \d/.test(html), `${e.id} shows a number`);
    }
});

t('build and browser draw the same page for the same route (no flash, no mismatch)', () => {
  const today = parseISO('2027-01-10');
  const ctx = () => ({ data: structuredClone(data), today: { ...today }, href: (r) => routePath(r), state: {} });
  for (const r of [{ name: 'today' }, { name: 'day', date: '2026-12-25' }, { name: 'archive' }, { name: 'about' }, { name: 'omen', id: data.omens.entries[3].id }])
    assert.equal(page(r, ctx()), page(r, ctx()));
  assert.ok(dayView(addDays(today, 1), ctx()).includes('Not yet'));
  assert.ok(entryView('omens', data.omens.entries[data.omens.entries.length - 1].id, ctx()).includes('Not yet'));
  assert.ok(archiveView(ctx()).includes(data.omens.entries[0].title.replace(/'/g, '&#39;')));
  assert.ok(savedView({ ...ctx(), state: { fav: { [`omen:${data.omens.entries[0].id}`]: '2026-12-05' }, done: {}, notes: {} } }).includes(data.omens.entries[0].title.replace(/'/g, '&#39;')));
  assert.ok(aboutView(ctx(), { offlineFile: 'x.html' }).includes('x.html'));
});

t('links round-trip: every route path parses back to the same route', () => {
  const routes = [{ name: 'today' }, { name: 'day', date: '2027-02-28' }, { name: 'omen', id: data.omens.entries[0].id }, { name: 'experiment', id: data.experiments.entries[0].id }, { name: 'archive' }, { name: 'saved' }, { name: 'about' }];
  for (const r of routes) assert.deepEqual(parseRoute(routePath(r)), r);
  assert.deepEqual(parseRoute('#/day/2027-02-30/'), { name: 'missing' });
  assert.deepEqual(parseRoute('/nowhere/'), { name: 'missing' });
});

t('every entry in both collections has its own address', () => {
  const idx = indexEntries(data);
  assert.equal(idx.size, data.omens.entries.length + data.experiments.entries.length);
});

function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
console.log(`\n✓ ${passed} checks passed`);
