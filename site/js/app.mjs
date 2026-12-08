// ─────────────────────────────────────────────────────────────
// THE DAILY DRIFT — browser side.
//
// Runs in three places with the same code:
//   · the website: every page already holds its content (built ahead of time),
//     so this script only adds marks, notes, sharing, the calendar, search,
//     the countdown, and catches up if the page was built on an earlier day;
//   · the installed app: the same, served from the offline cache;
//   · the single offline file: all entries are inside it (window.DRIFT_DATA)
//     and pages are drawn here, with #/routes.
// If any of it fails, the page that was built stays readable.
// ─────────────────────────────────────────────────────────────
import { parseISO, toISO, sameDay, siteToday, msUntilZonedMidnight, dayNumber, addDays, formatMonth, firstStart, entryFor, statusOf, isRevealed, appearances, formatShort } from './core.mjs';
import { esc, page, pageTitle, parseRoute, routePath, indexEntries } from './render.mjs';
import { THEMES } from './taxonomy.mjs';

const main = document.getElementById('drift');
const FILE = !!window.DRIFT_DATA;
const base = (main && main.dataset.base) || '';

// ── Saved marks: only in this browser ──
const KEY = 'daily-drift-v1';
const blank = () => ({ fav: {}, done: {}, notes: {} });
function readState() {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); return s && typeof s === 'object' ? { ...blank(), ...s } : blank(); } catch { return blank(); }
}
let state = readState();
let memoryOnly = false;
function saveState() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); memoryOnly = false; return true; } catch { memoryOnly = true; return false; }
}

// ── Links ──
const href = (r) => (FILE ? '#' + routePath(r) : base + routePath(r));
const publicUrl = (r) => {
  const site = (data && data.siteUrl) || (main && main.dataset.siteUrl) || '';
  if (!FILE) return new URL(href(r), location.href).href;
  return site ? site.replace(/\/$/, '') + routePath(r) : '';
};

// ── Data (loaded only when needed on the website) ──
let data = FILE ? window.DRIFT_DATA : null;
let dataPromise = null;
function loadData() {
  if (data) return Promise.resolve(data);
  if (!dataPromise) {
    const ctl = 'AbortController' in window ? new AbortController() : null;
    const timer = ctl && setTimeout(() => ctl.abort(), 10000);
    dataPromise = fetch(base + '/data/drift.json', ctl ? { signal: ctl.signal } : undefined)
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((j) => { if (!j?.omens?.entries?.length || !j?.experiments?.entries?.length) throw new Error('bad data'); data = j; return j; })
      .finally(() => timer && clearTimeout(timer));
    dataPromise.catch(() => { dataPromise = null; });
  }
  return dataPromise;
}
const ctxFor = (today = siteToday()) => ({ data, today, href, state, index: data && (ctxFor.idx ||= indexEntries(data)) });

// ── Which page are we on? ──
function currentRoute() {
  if (FILE || (location.hash && location.hash.startsWith('#/'))) return parseRoute(location.hash);
  // The "not found" page doubles as the offline shell: it reads the route from the address.
  if (main.dataset.route === 'path') return parseRoute(location.pathname.slice(base.length));
  try { return JSON.parse(main.dataset.route); } catch { return { name: 'today' }; }
}

// ── Drawing ──
function draw(route, today = siteToday()) {
  const ctx = ctxFor(today);
  main.innerHTML = page(route, ctx, { offlineFile: FILE ? '' : base + '/download/the-daily-drift.html', webUrl: data.siteUrl });
  main.dataset.day = toISO(today);
  document.title = pageTitle(route, ctx);
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const on = a.dataset.nav === route.name || (a.dataset.nav === 'today' && route.name === 'day');
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  enhance(route);
}

function note(msg, kind = 'note') {
  main.insertAdjacentHTML('afterbegin', `<p class="note ${kind === 'error' ? 'error' : ''}" role="${kind === 'error' ? 'alert' : 'status'}">${esc(msg)}</p>`);
}

// Bring a page built ahead of time in line with this visitor's marks.
function applyState() {
  main.querySelectorAll('[data-fav]').forEach((b) => setPressed(b, !!state.fav[b.dataset.fav], '★ Kept', '☆ Keep'));
  main.querySelectorAll('[data-done]').forEach((b) => {
    const on = !!state.done[b.dataset.done];
    setPressed(b, on, '✓ Tried it', '○ Mark as tried');
    const card = b.closest('.exp');
    if (card) { card.classList.toggle('is-done', on); const f = card.querySelector('.done-flag'); if (f) f.hidden = !on; }
  });
  main.querySelectorAll('[data-note]').forEach((t) => { if (document.activeElement !== t) t.value = state.notes[t.dataset.note] || ''; });
  main.querySelectorAll('[data-note-toggle]').forEach((b) => { b.lastChild.textContent = state.notes[b.dataset.noteToggle] ? ' Your note' : ' Add a note'; });
}
function setPressed(btn, on, yes, no) {
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  const [icon, ...rest] = (on ? yes : no).split(' ');
  btn.innerHTML = `<span aria-hidden="true">${icon}</span> ${esc(rest.join(' '))}`;
}

function tick() {
  const ms = msUntilZonedMidnight();
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
  document.querySelectorAll('[data-countdown]').forEach((el) => { el.textContent = h > 0 ? `${h}h ${m}m` : `${Math.max(1, m)}m`; });
}

function enhance(route) {
  document.documentElement.classList.add('js');
  main.classList.add('is-live');
  applyState();
  tick();
  if (route.name === 'archive') archive();
}

// ── Clicks (one listener for everything) ──
document.addEventListener('click', async (ev) => {
  const t = ev.target.closest('button, a');
  if (!t || !main.contains(t)) return;
  if (t.dataset.fav) {
    const k = t.dataset.fav;
    if (state.fav[k]) delete state.fav[k]; else state.fav[k] = toISO(siteToday());
    saveState(); applyState(); warnIfMemoryOnly(t);
  } else if (t.dataset.done) {
    const id = t.dataset.done;
    if (state.done[id]) delete state.done[id]; else state.done[id] = toISO(siteToday());
    saveState(); applyState(); warnIfMemoryOnly(t);
  } else if (t.dataset.noteToggle) {
    const box = main.querySelector(`[data-note-box="${CSS.escape(t.dataset.noteToggle)}"]`);
    if (!box) return;
    box.hidden = !box.hidden;
    t.setAttribute('aria-expanded', String(!box.hidden));
    if (!box.hidden) box.querySelector('textarea').focus();
  } else if (t.dataset.share) {
    const [kind, id] = t.dataset.share.split(/:(.*)/s);
    const card = t.closest('[data-kind]');
    const title = card?.querySelector('.omen-title, .exp-title')?.textContent.trim() || 'The Daily Drift';
    const url = publicUrl({ name: kind, id });
    await share({ title: `${title} · The Daily Drift`, text: `${title}, from Nola Drift’s Daily Drift`, url }, t);
  } else if (t.dataset.random) {
    try { await loadData(); } catch { return flash(t, 'Could not reach the collection just now.'); }
    const pick = randomEntry(t.dataset.random);
    if (pick) go(pick);
  } else if (t.dataset.export) {
    const blob = new Blob([JSON.stringify({ app: 'the-daily-drift', saved: toISO(siteToday()), ...state }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `daily-drift-kept-${toISO(siteToday())}.json`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } else if (t.dataset.import !== undefined && t.hasAttribute('data-import')) {
    main.querySelector('[data-import-file]')?.click();
  }
});

main && main.addEventListener('change', async (ev) => {
  const f = ev.target.closest('[data-import-file]');
  if (!f || !f.files[0]) return;
  try {
    const j = JSON.parse(await f.files[0].text());
    for (const k of ['fav', 'done', 'notes']) Object.assign(state[k], j[k] || {});
    saveState();
    await loadData(); draw(currentRoute());
    note('Your notes and marks were brought in.');
  } catch { note('That file could not be read. Choose a file saved from “Save a copy of my notes”.', 'error'); }
});

let noteTimer;
main && main.addEventListener('input', (ev) => {
  const t = ev.target.closest('[data-note]');
  if (!t) return;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => {
    const v = t.value;
    if (v.trim()) state.notes[t.dataset.note] = v; else delete state.notes[t.dataset.note];
    const ok = saveState();
    const s = t.parentElement.querySelector('.note-status');
    if (s) s.textContent = ok ? 'kept' : 'this browser is not allowing saved notes; it will be lost when you close the page';
    const b = main.querySelector(`[data-note-toggle="${CSS.escape(t.dataset.note)}"]`);
    if (b) b.lastChild.textContent = v.trim() ? ' Your note' : ' Add a note';
  }, 400);
});

function warnIfMemoryOnly(el) { if (memoryOnly) flash(el, 'This browser is not allowing saved marks, so they last only until you close the page.'); }
function flash(el, msg) {
  const p = document.createElement('p');
  p.className = 'note'; p.setAttribute('role', 'status'); p.textContent = msg;
  el.closest('.marks, p, div')?.after(p);
  setTimeout(() => p.remove(), 6000);
}

async function share({ title, text, url }, btn) {
  try { if (navigator.share && url) { await navigator.share({ title, text, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  if (!url) return flash(btn, 'Sharing needs the online address; this copy is offline.');
  try { await navigator.clipboard.writeText(url); flash(btn, 'Link copied.'); }
  catch { const p = document.createElement('p'); p.className = 'note'; p.innerHTML = `Copy this link: <input class="share-field" readonly value="${esc(url)}" aria-label="Share link">`; btn.closest('.marks')?.after(p); p.querySelector('input').select(); }
}

function go(route) {
  if (FILE) { location.hash = routePath(route); return; }
  location.href = href(route);
}

// ── Random rediscovery: only pages that have already surfaced ──
function randomEntry(kind) {
  const today = siteToday();
  const pool = [];
  for (const [key, k] of [['omens', 'omen'], ['experiments', 'experiment']]) {
    if (kind !== 'any' && kind !== k) continue;
    const col = data[key];
    col.entries.forEach((e, i) => { if (isRevealed(col, i, today)) pool.push({ name: k, id: e.id }); });
  }
  const here = currentRoute();
  const choices = pool.filter((r) => !(r.name === here.name && r.id === here.id));
  const from = choices.length ? choices : pool;
  return from.length ? from[Math.floor(Math.random() * from.length)] : null;
}

// ── The archive: calendar, search, filters ──
async function archive() {
  const cal = main.querySelector('[data-calendar]');
  const form = main.querySelector('[data-finder]');
  const list = main.querySelector('[data-results]');
  if (!cal || !form) return;
  try { await loadData(); } catch { cal.innerHTML = '<p class="note">The calendar and search need the collection, which could not be reached. The list below still works.</p>'; return; }
  const today = siteToday();
  const start = firstStart([data.omens, data.experiments]);
  let view = { y: today.y, m: today.m };

  const drawCal = () => {
    const first = { y: view.y, m: view.m, d: 1 };
    const lead = new Date(Date.UTC(view.y, view.m - 1, 1)).getUTCDay();
    const days = new Date(Date.UTC(view.y, view.m, 0)).getUTCDate();
    const canPrev = dayNumber(first) > dayNumber(start);
    const canNext = dayNumber(addDays(first, days)) <= dayNumber(today);
    let cells = '';
    for (let i = 0; i < lead; i++) cells += '<span class="cal-empty" aria-hidden="true"></span>';
    for (let d = 1; d <= days; d++) {
      const date = { y: view.y, m: view.m, d };
      const open = dayNumber(date) >= dayNumber(start) && dayNumber(date) <= dayNumber(today);
      const isT = sameDay(date, today);
      cells += open
        ? `<a class="cal-day${isT ? ' is-today' : ''}" href="${esc(href(isT ? { name: 'today' } : { name: 'day', date: toISO(date) }))}" aria-label="${esc(formatShort(date))}${isT ? ', today' : ''}">${d}</a>`
        : `<span class="cal-day is-closed" aria-hidden="true">${d}</span>`;
    }
    cal.innerHTML = `<div class="cal-head"><button type="button" class="cal-nav" data-cal="-1" ${canPrev ? '' : 'disabled'} aria-label="Earlier month">‹</button>
<h2 class="mono" aria-live="polite">${esc(formatMonth(first))}</h2>
<button type="button" class="cal-nav" data-cal="1" ${canNext ? '' : 'disabled'} aria-label="Later month">›</button></div>
<div class="cal-grid" role="group" aria-label="${esc(formatMonth(first))}">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((x) => `<span class="cal-dow" aria-hidden="true">${x}</span>`).join('')}${cells}</div>`;
  };
  cal.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cal]');
    if (!b) return;
    const n = +b.dataset.cal;
    const d = new Date(Date.UTC(view.y, view.m - 1 + n, 1));
    view = { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 };
    drawCal();
    cal.querySelector(`[data-cal="${n}"]`)?.focus();
  });
  drawCal();

  // Search index over what has surfaced so far.
  const items = [];
  for (const [key, kind] of [['omens', 'omen'], ['experiments', 'experiment']]) {
    const col = data[key];
    col.entries.forEach((e, i) => {
      if (!isRevealed(col, i, today)) return;
      const text = (kind === 'omen' ? [e.title, e.omen, e.reflection, e.invitation, e.theme] : [e.title, e.experiment, e.materials, e.challenge, e.discovery, e.category]).concat(e.tags || []).join(' ').toLowerCase();
      items.push({ kind, e, col, i, text, title: e.title.toLowerCase() });
    });
  }
  const run = () => {
    const f = new FormData(form);
    const q = String(f.get('q') || '').toLowerCase().trim();
    const kind = f.get('kind'), theme = f.get('theme'), cat = f.get('cat'), needs = f.get('needs'), kept = f.get('kept');
    const active = q || kind !== 'both' || theme || cat || needs || kept;
    const words = q.split(/\s+/).filter(Boolean);
    let hits = items.filter((it) =>
      (kind === 'both' || it.kind === kind) &&
      (!theme || (it.kind === 'omen' && it.e.theme === theme)) &&
      (!cat || (it.kind === 'experiment' && it.e.category === cat)) &&
      (!needs || (it.kind === 'experiment' && it.e.needs === needs)) &&
      (!kept || state.fav[`${it.kind}:${it.e.id}`]) &&
      words.every((w) => it.text.includes(w)));
    hits = hits.sort((a, b) => (words.length ? (b.title.includes(q) - a.title.includes(q)) : 0) || b.i - a.i);
    main.querySelector('[data-count]').textContent = active ? `${hits.length} found` : `${items.length} pages have surfaced so far`;
    list.innerHTML = !active ? '' : hits.slice(0, 200).map((it) => {
      const when = appearances(it.col, it.i, today).at(-1);
      const meta = it.kind === 'omen' ? (THEMES[it.e.theme]?.label || it.e.theme) : it.e.category;
      return `<li class="result result-${it.kind}"><a href="${esc(href({ name: it.kind, id: it.e.id }))}"><span class="mono">${it.kind} · ${esc(meta)}</span><strong>${esc(it.e.title)}</strong><span class="mono">${esc(formatShort(when))}</span></a></li>`;
    }).join('') + (hits.length > 200 ? '<li class="note">Showing the first 200. Add a word to narrow it.</li>' : '') + (active && !hits.length ? '<li class="note">Nothing matches yet. The collection keeps surfacing, one day at a time.</li>' : '');
  };
  form.addEventListener('input', run);
  form.addEventListener('change', run);
  run();
}

// ── Start ──
async function boot() {
  if (!main) return;
  const today = siteToday();
  const route = currentRoute();
  const built = parseISO(main.dataset.day);
  // The page needs drawing here when: this is the offline file, the route came
  // from a #hash, the page was built for an earlier day, or it shows Kept.
  const stale = built && !sameDay(built, today) && (route.name === 'today' || route.name === 'archive' || route.name === 'omen' || route.name === 'experiment');
  const needs = FILE || (location.hash && location.hash.startsWith('#/')) || stale || route.name === 'saved' || main.dataset.route === 'path';
  if (!needs) { enhance(route); return; }
  try {
    await loadData();
    draw(route, today);
  } catch (err) {
    console.warn('daily drift:', err);
    enhance(route);
    if (stale) note(`Today’s pages could not be opened just now, so these are from ${built.m}/${built.d}/${built.y} (Eastern time). Please try again in a moment.`, 'error');
    else if (route.name === 'saved') note('Your kept pages could not be gathered just now. Please try again in a moment.', 'error');
  }
}
boot();

if (FILE) window.addEventListener('hashchange', () => { draw(currentRoute()); window.scrollTo(0, 0); main.focus({ preventScroll: true }); });

// Turn the page at midnight (site time) if it is showing today.
if (main) {
  let shown = siteToday();
  setInterval(() => {
    tick();
    const now = siteToday();
    if (!sameDay(now, shown)) {
      shown = now;
      const r = currentRoute();
      if (r.name === 'today' || r.name === 'archive') {
        if (FILE) draw(r, now);
        else location.reload();
      }
    }
  }, 30000);
}

// Offline for the website: a small service worker keeps every page and the collection.
if (!FILE && 'serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register(base + '/sw.js', { scope: base + '/' }).catch(() => {}));
}

// Keep the marks in step if another tab changes them.
window.addEventListener('storage', (e) => { if (e.key === KEY) { state = readState(); applyState(); } });
