// ─────────────────────────────────────────────────────────────
// THE DAILY DRIFT — date logic. Shared by the build, the browser and the tests.
//
// A "date" is a plain calendar day { y, m, d }. "Today" is the calendar date
// in ONE site time zone (SITE_TZ), so every visitor in the world sees the same
// omen and experiment on the same day and the pages turn at the same instant.
// Days are counted with Date.UTC, so daylight-saving shifts never move an
// entry and a leap day is simply one more day in the count.
//
// The entry for a date is entries[(days since startDate) mod length]. With
// 999 entries, day 1 (startDate) shows entries[0], day 999 shows
// entries[998], and day 1000 begins the next cycle with entries[0] again.
// Every collection has its own startDate, so collections rotate independently.
// ─────────────────────────────────────────────────────────────

export const DAY_MS = 86400000;

// The Daily Drift's clock: Nola Drift's home time zone (Cincinnati, Ohio).
export const SITE_TZ = 'America/New_York';
export const SITE_TZ_LABEL = 'Eastern time';

export const pad = (n) => String(n).padStart(2, '0');
export const toISO = ({ y, m, d }) => `${y}-${pad(m)}-${pad(d)}`;

// Strict YYYY-MM-DD parser: rejects impossible dates like 2027-02-29.
export function parseISO(s) {
  const r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!r) return null;
  const y = +r[1], m = +r[2], d = +r[3];
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return { y, m, d };
}

export const localToday = (now = new Date()) => ({ y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() });

// The calendar date in an IANA time zone. Falls back to the device's own date
// only if the browser cannot convert time zones at all.
const fmtCache = {};
export function zonedToday(now = new Date(), tz = SITE_TZ) {
  try {
    const f = (fmtCache[tz] ||= new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric' }));
    const p = Object.fromEntries(f.formatToParts(now).filter((x) => x.type !== 'literal').map((x) => [x.type, +x.value]));
    if (p.year && p.month && p.day) return { y: p.year, m: p.month, d: p.day };
  } catch { /* very old browser */ }
  return localToday(now);
}

// Today on the Daily Drift's clock: the same answer for every visitor.
export const siteToday = (now = new Date()) => zonedToday(now, SITE_TZ);

// Whole days since 1970-01-01 (time-zone independent).
export const dayNumber = ({ y, m, d }) => Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
export const daysBetween = (a, b) => dayNumber(b) - dayNumber(a);
export function addDays(date, n) {
  const t = new Date((dayNumber(date) + n) * DAY_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}
export const sameDay = (a, b) => dayNumber(a) === dayNumber(b);
export const mod = (a, n) => ((a % n) + n) % n;

// Position of a date in a collection's schedule: 0 on startDate, negative before it.
export const dayIndex = (col, date) => daysBetween(parseISO(col.startDate), date);
// Which entry (0 … length-1) a date shows. Safe for dates before startDate too.
export const cyclePosition = (col, date) => mod(dayIndex(col, date), col.entries.length);
// Which cycle a date falls in: 0 for the first 999 days, 1 for the next, and so on.
export const cycleNumber = (col, date) => Math.floor(dayIndex(col, date) / col.entries.length);
export const entryFor = (col, date) => col.entries[cyclePosition(col, date)];

// The date an entry (by position) appears in a given cycle.
export const dateForPosition = (col, position, cycle = 0) =>
  addDays(parseISO(col.startDate), cycle * col.entries.length + position);

// Every date an entry has appeared on, up to and including `today`, oldest first.
export function appearances(col, position, today) {
  const out = [];
  for (let c = 0; ; c++) {
    const d = dateForPosition(col, position, c);
    if (dayNumber(d) > dayNumber(today)) break;
    out.push(d);
  }
  return out;
}

// How many entries have been revealed by `today` (0 before the start, at most all).
export function revealedCount(col, today) {
  const i = dayIndex(col, today);
  return i < 0 ? 0 : Math.min(col.entries.length, i + 1);
}
export const isRevealed = (col, position, today) => position < revealedCount(col, today);

// 'before' (earlier than startDate), 'past', 'today' or 'future'.
export function statusOf(col, date, today) {
  if (dayNumber(date) > dayNumber(today)) return 'future';
  if (dayIndex(col, date) < 0) return 'before';
  return sameDay(date, today) ? 'today' : 'past';
}

// The earliest startDate among collections (where the archive begins).
export const firstStart = (cols) => cols.map((c) => parseISO(c.startDate)).sort((a, b) => dayNumber(a) - dayNumber(b))[0];

// Every date from `from` to `today`, newest first.
export function datesBetween(from, today) {
  const out = [];
  for (let n = daysBetween(from, today); n >= 0; n--) out.push(addDays(from, n));
  return out;
}

// Milliseconds until the next midnight in a time zone, found by bisection so
// it is exact across daylight-saving changes.
export function msUntilZonedMidnight(now = new Date(), tz = SITE_TZ) {
  const t0 = now.getTime(), today = dayNumber(zonedToday(now, tz));
  let lo = 0, hi = 26 * 3600000;
  while (hi - lo > 500) {
    const mid = Math.floor((lo + hi) / 2);
    if (dayNumber(zonedToday(new Date(t0 + mid), tz)) === today) lo = mid; else hi = mid;
  }
  return hi;
}

const LOCALE = 'en-US';
export const formatDate = ({ y, m, d }) =>
  new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString(LOCALE, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
export const formatShort = ({ y, m, d }) =>
  new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString(LOCALE, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
export const formatMonth = ({ y, m }) =>
  new Date(Date.UTC(y, m - 1, 1, 12)).toLocaleDateString(LOCALE, { month: 'long', year: 'numeric', timeZone: 'UTC' });
