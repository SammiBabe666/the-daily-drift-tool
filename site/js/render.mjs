// ─────────────────────────────────────────────────────────────
// THE DAILY DRIFT — markup. Pure functions, no DOM, no storage.
// The build uses them to write every page with its content already in the
// HTML; the browser uses the same functions, so the two always match.
//
// ctx = {
//   data:  { omens, experiments }      the collections (entries in rotation order)
//   today: { y, m, d }                 today on the site clock
//   href:  (route) => string           a link to a route
//   state: { fav, done, notes }        this visitor's own marks (empty at build)
// }
// Routes: {name:'today'} {name:'day',date} {name:'omen',id} {name:'experiment',id}
//         {name:'archive'} {name:'saved'} {name:'about'}
// ─────────────────────────────────────────────────────────────
import {
  toISO, addDays, sameDay, dayNumber, entryFor, statusOf, formatDate, formatShort, formatMonth,
  parseISO, appearances, isRevealed, firstStart, datesBetween, SITE_TZ_LABEL,
} from './core.mjs';
import { THEMES, NEEDS } from './taxonomy.mjs';
import { SPREAD, DISCLAIMER } from './tarot.mjs';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ── Sigils: a small line drawing for every omen theme ──
const SIGIL = {
  moon: '<path d="M40 10a22 22 0 1 0 14 38A18 18 0 0 1 40 10z"/>',
  rose: '<circle cx="32" cy="24" r="12"/><path d="M32 24c-3-4 3-7 5-3s-3 8-8 5-3-10 4-11"/><path d="M32 36v22M32 50c-6-5-11-3-13 1 5 2 10 2 13-1zM32 45c6-5 11-3 13 1-5 2-10 2-13-1z"/>',
  mirror: '<ellipse cx="32" cy="25" rx="14" ry="18"/><ellipse cx="32" cy="25" rx="9" ry="13"/><path d="M32 43v14M25 57h14"/>',
  key: '<circle cx="19" cy="32" r="9"/><circle cx="19" cy="32" r="3"/><path d="M28 32h28M48 32v8M54 32v6"/>',
  candle: '<rect x="25" y="28" width="14" height="26" rx="2"/><path d="M32 28v-4M32 24c-5-5 0-11 0-15 0 4 5 10 0 15z"/><path d="M19 57h26"/>',
  eye: '<path d="M6 32s10-16 26-16 26 16 26 16-10 16-26 16S6 32 6 32z"/><circle cx="32" cy="32" r="8"/><circle cx="32" cy="32" r="3"/>',
  bell: '<path d="M19 46c0-15 2-27 13-27s13 12 13 27l4 6H15z"/><path d="M32 12v7M28 55a4 4 0 0 0 8 0"/>',
  chalice: '<path d="M18 10h28c0 15-6 23-14 23S18 25 18 10z"/><path d="M32 33v17M22 56h20M26 50h12"/>',
  spiral: '<path d="M33 31c0-3 4-3 4 1 0 6-9 7-10 0-1-9 12-12 16-3 5 11-6 21-17 17-13-5-12-24 2-28 14-4 25 7 24 20"/>',
  feather: '<path d="M48 8C26 14 16 30 18 54l2 4 4-6c18-6 26-24 24-44z"/><path d="M20 56L44 15M27 44l-6-2M32 36l-6-2M37 28l-6-2"/>',
  thorn: '<path d="M10 55C24 41 36 28 54 9"/><path d="M22 43l-7-3M30 35l7 2M38 27l-7-3M46 18l7 2"/><circle cx="54" cy="9" r="3"/>',
  hourglass: '<path d="M18 8h28M18 56h28M22 8c0 14 19 16 19 24S22 42 22 56M42 8c0 14-19 16-19 24s19 10 19 24"/><path d="M27 50h10"/>',
  wave: '<path d="M6 28c6-8 12-8 18 0s12 8 18 0 12-8 16-2M6 40c6-8 12-8 18 0s12 8 18 0 12-8 16-2M14 52c6-5 12-5 18 0s12 5 18 0"/>',
  flame: '<path d="M32 58c-11 0-16-8-16-16 0-12 12-16 12-30 8 6 20 16 20 30 0 8-5 16-16 16z"/><path d="M32 58c-5 0-7-4-7-8 0-6 7-8 7-14 4 4 7 8 7 14 0 4-2 8-7 8z"/>',
  sun: '<circle cx="32" cy="32" r="10"/><path d="M32 6v9M32 49v9M6 32h9M49 32h9M13 13l6 6M45 45l6 6M13 51l6-6M45 19l6-6"/>',
  bowl: '<path d="M8 28h48c0 14-11 24-24 24S8 42 8 28z"/><path d="M27 28l4 8-3 6 4 10M40 28l-2 7 5 5"/><path d="M22 58h20"/>',
  sprout: '<path d="M32 58V30"/><path d="M32 36c-2-10-10-15-20-14 1 10 9 15 20 14zM32 30c1-11 9-18 21-17-1 12-9 18-21 17z"/><path d="M18 58h28"/>',
};
export const sigil = (name) => name === 'moth'
  ? '<svg class="sigil" viewBox="0 0 120 80" aria-hidden="true" focusable="false"><use href="#moth"/></svg>'
  : `<svg class="sigil" viewBox="0 0 64 64" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${SIGIL[name] || SIGIL.spiral}</svg>`;

const themeOf = (o) => THEMES[o.theme] || { label: o.theme, symbol: 'spiral', accent: '#cfccd8' };

// ── Lookups ──
export function indexEntries(data) {
  const idx = new Map();
  for (const key of ['omens', 'experiments']) data[key].entries.forEach((e, position) => idx.set(`${key}:${e.id}`, { col: data[key], e, position }));
  return idx;
}
const lookup = (ctx, key, id) => (ctx.index ||= indexEntries(ctx.data)).get(`${key}:${id}`);

// ── Small pieces ──
const favBtn = (kind, id, on) => `<button class="mark js-only" type="button" data-fav="${kind}:${esc(id)}" aria-pressed="${on ? 'true' : 'false'}"><span aria-hidden="true">${on ? '★' : '☆'}</span> ${on ? 'Kept' : 'Keep'}</button>`;
const noteBtn = (kind, id, has) => `<button class="mark js-only" type="button" data-note-toggle="${kind}:${esc(id)}" aria-expanded="false"><span aria-hidden="true">✎</span> ${has ? 'Your note' : 'Add a note'}</button>`;
// Sharing: the card image (save it, or share it) and the entry as text. Browser only.
// "Save image" comes first and stands out a little, so it is easy to find on a phone.
const shareBtns = (kind, id, title) => ['save', 'share', 'copy'].map((act) => {
  const [icon, label, aria, cls] = {
    save: ['⤓', 'Save image', `Save “${title}” as an image to your photos or downloads`, ' mark-save'],
    share: ['↗', 'Share image', `Share “${title}” as an image`, ''],
    copy: ['❐', 'Copy entry', `Copy “${title}” as text`, ''],
  }[act];
  return `<button class="mark mark-share${cls} js-only" type="button" data-card="${act}" data-entry="${kind}:${esc(id)}" aria-label="${esc(aria)}"><span aria-hidden="true">${icon}</span> ${label}</button>`;
}).join('');
const shareStatus = '<p class="share-status mono js-only" role="status"></p>';
const doneBtn = (id, on) => `<button class="mark mark-done js-only" type="button" data-done="${esc(id)}" aria-pressed="${on ? 'true' : 'false'}"><span aria-hidden="true">${on ? '✓' : '○'}</span> ${on ? 'Tried it' : 'Mark as tried'}</button>`;
const noteBox = (kind, id, text) => `<div class="note-box js-only" data-note-box="${kind}:${esc(id)}" hidden>
  <label class="mono" for="note-${kind}-${esc(id)}">your note · kept only on this device</label>
  <textarea id="note-${kind}-${esc(id)}" rows="4" data-note="${kind}:${esc(id)}" placeholder="What surfaced?">${esc(text || '')}</textarea>
  <p class="note-status mono" aria-live="polite"></p>
</div>`;

// ── The Omen: a page from a grimoire ──
export function omenCard(o, ctx, { level = 2, compact = false, link = false, date = '' } = {}) {
  const t = themeOf(o), st = ctx.state || {};
  const h = `h${level}`, h2 = `h${level + 1}`;
  const fav = st.fav?.[`omen:${o.id}`], note = st.notes?.[`omen:${o.id}`];
  const title = link ? `<a href="${esc(ctx.href({ name: 'omen', id: o.id }))}">${esc(o.title)}</a>` : esc(o.title);
  return `<article class="omen${compact ? ' omen-compact' : ''}" style="--accent:${t.accent}" data-kind="omen" data-id="${esc(o.id)}"${date ? ` data-date="${esc(date)}"` : ''} data-theme="${esc(o.theme)}">
  <div class="omen-face">
    <span class="corner tl" aria-hidden="true"></span><span class="corner tr" aria-hidden="true"></span><span class="corner bl" aria-hidden="true"></span><span class="corner br" aria-hidden="true"></span>
    <p class="omen-theme mono">${esc(t.label)}</p>
    <div class="omen-sigil">${sigil(t.symbol)}</div>
    <${h} class="omen-title">${title}</${h}>
    <p class="omen-passage">${esc(o.omen)}</p>
  </div>
  ${compact ? '' : `<div class="omen-body">
    <details class="omen-reflection">
      <summary><span class="mono">the reflection</span><span class="sum-hint" aria-hidden="true"></span></summary>
      <p>${esc(o.reflection)}</p>
    </details>
    <section class="omen-invitation" aria-label="The invitation">
      <${h2} class="mono">the invitation</${h2}>
      <p>${esc(o.invitation)}</p>
    </section>
    ${o.tags?.length ? `<p class="tags mono">${o.tags.map((x) => `<span>${esc(x)}</span>`).join('')}</p>` : ''}
    <div class="marks">${favBtn('omen', o.id, fav)}${noteBtn('omen', o.id, note)}${shareBtns('omen', o.id, o.title)}</div>
    ${shareStatus}
    ${noteBox('omen', o.id, note)}
  </div>`}
</article>`;
}

// ── The Experiment: a page from a laboratory notebook ──
export function expCard(e, ctx, { level = 2, compact = false, link = false, date = '' } = {}) {
  const st = ctx.state || {};
  const h = `h${level}`, h2 = `h${level + 1}`;
  const dots = { Gentle: 1, Curious: 2, Deep: 3 }[e.difficulty] || 1;
  const fav = st.fav?.[`experiment:${e.id}`], done = st.done?.[e.id], note = st.notes?.[`experiment:${e.id}`];
  const title = link ? `<a href="${esc(ctx.href({ name: 'experiment', id: e.id }))}">${esc(e.title)}</a>` : esc(e.title);
  return `<article class="exp${compact ? ' exp-compact' : ''}${done ? ' is-done' : ''}" data-kind="experiment" data-id="${esc(e.id)}"${date ? ` data-date="${esc(date)}"` : ''} data-category="${esc(e.category)}" data-difficulty="${esc(e.difficulty)}">
  <header class="exp-head">
    <p class="exp-cat mono">${esc(e.category)}</p>
    <${h} class="exp-title">${title}</${h}>
    <ul class="exp-meta mono" aria-label="About this experiment">
      <li><span class="dots" aria-hidden="true">${'●'.repeat(dots)}${'○'.repeat(3 - dots)}</span> ${esc(e.difficulty.toLowerCase())}</li>
      <li>needs ${esc(NEEDS[e.needs] || e.needs)}</li>
      <li class="done-flag"${done ? '' : ' hidden'}>✓ tried</li>
    </ul>
  </header>
  <section class="exp-sec exp-main" aria-label="The experiment"><${h2} class="mono">the experiment</${h2}><p>${esc(e.experiment)}</p></section>
  ${compact ? '' : `<div class="exp-grid">
    <section class="exp-sec" aria-label="Materials"><${h2} class="mono">materials</${h2}><p>${esc(e.materials)}</p></section>
    <section class="exp-sec exp-challenge" aria-label="The challenge"><${h2} class="mono">the challenge</${h2}><p>${esc(e.challenge)}</p></section>
  </div>
  <section class="exp-sec exp-discovery" aria-label="The discovery"><${h2} class="mono">the discovery</${h2}><p>${esc(e.discovery)}</p></section>
  ${e.tags?.length ? `<p class="tags mono">${e.tags.map((x) => `<span>${esc(x)}</span>`).join('')}</p>` : ''}
  <div class="marks">${doneBtn(e.id, done)}${favBtn('experiment', e.id, fav)}${noteBtn('experiment', e.id, note)}${shareBtns('experiment', e.id, e.title)}</div>
  ${shareStatus}
  ${noteBox('experiment', e.id, note)}`}
</article>`;
}

// The thread between the two: the omen gives a direction, the experiment gives it hands.
export function thread(o, e) {
  const t = themeOf(o);
  return `<div class="thread" aria-label="Today’s pairing">
  <span class="thread-line" aria-hidden="true"></span>
  <p class="thread-text"><span class="mono">the thread</span> <em>${esc(t.label)}</em> <span aria-hidden="true">→</span><span class="sr"> carried into </span> <em>${esc(e.category.toLowerCase())}</em><br><span class="thread-sub">the omen sets a direction; the experiment tries it with your hands. they need not agree.</span></p>
  <span class="thread-line" aria-hidden="true"></span>
</div>`;
}

const sealed = (heading, text, ctx) => `<div class="sealed"><p class="badge">${esc(heading)}</p><p>${esc(text)}</p>
<p><a class="btn" href="${esc(ctx.href({ name: 'today' }))}">Return to today</a></p></div>`;

// ── A day: both pages and the thread between them ──
export function dayView(date, ctx) {
  const { omens, experiments } = ctx.data;
  const today = ctx.today, isToday = sameDay(date, today);
  const so = statusOf(omens, date, today), se = statusOf(experiments, date, today);
  if (so === 'future' || se === 'future')
    return `${dateline(date, ctx)}${sealed('Not yet', 'This day has not arrived. Each page surfaces on its own day; come back then.', ctx)}`;
  if (so === 'before' && se === 'before')
    return `${dateline(date, ctx)}${sealed('Before the Drift', `The Daily Drift began on ${formatDate(firstStart([omens, experiments]))}.`, ctx)}`;
  const o = so === 'before' ? null : entryFor(omens, date);
  const e = se === 'before' ? null : entryFor(experiments, date);
  return `${dateline(date, ctx)}
${o && e ? ritual(isToday) : ''}
<div class="pair">
  <section class="pane pane-omen" id="step-omen" aria-labelledby="k-omen"><h2 class="kicker mono" id="k-omen">${isToday ? 'Today’s omen' : 'The omen'}</h2>
    ${o ? omenCard(o, ctx, { level: 3, link: true, date: toISO(date) }) : '<p class="note">No omen yet on this day.</p>'}</section>
  ${o && e ? thread(o, e) : ''}
  <section class="pane pane-exp" id="step-experiment" aria-labelledby="k-exp"><h2 class="kicker mono" id="k-exp">${isToday ? 'Today’s experiment' : 'The experiment'}</h2>
    ${e ? expCard(e, ctx, { level: 3, link: true, date: toISO(date) }) : '<p class="note">No experiment yet on this day.</p>'}</section>
</div>
${o && e ? tarotPane(date, isToday, ctx) + oraclePane(date, isToday) : ''}
${dayNav(date, ctx)}`;
}

// ── The ritual: four steps through a day ──
function ritual(isToday) {
  const steps = [
    ['omen', '#step-omen', 'first', 'receive the omen', ''],
    ['experiment', '#step-experiment', 'second', 'try the experiment', ''],
    ['tarot', '#tarot', 'third', 'consult the tarot', ' js-only'],
    ['oracle', '#oracle', 'fourth', 'gather the threefold oracle', ' js-only'],
  ];
  return `<ol class="ritual" aria-label="${isToday ? 'Today’s ritual' : 'The ritual of this day'}">${steps.map(([k, h, n, l, c]) => `<li class="ritual-step${c}" data-step="${k}"><a href="${h}"><span class="rs-n mono">${n}</span><span class="rs-l">${l}</span></a></li>`).join('')}</ol>`;
}

// ── The Daily Tarot (drawn in the browser; the built page holds the frame) ──
export function tarotPane(date, isToday, ctx) {
  return `<section class="pane pane-tarot" id="tarot" aria-labelledby="k-tarot" data-tarot data-date="${toISO(date)}" data-today="${isToday ? '1' : '0'}">
  <h2 class="kicker mono" id="k-tarot">${isToday ? 'Today’s tarot' : 'The tarot'}</h2>
  <p class="tarot-sub">Three cards. Three reflections. One moment in the Drift.</p>
  <div class="tarot-body js-only" data-tarot-body><p class="note">Shuffling the deck…</p></div>
  <p class="note nojs-only">The tarot is shuffled in your own browser, so it needs JavaScript. The omen and the experiment above are complete without it.</p>
  <p class="tarot-disclaimer">${esc(DISCLAIMER)}</p>
  <p class="tarot-credit mono">cards and meanings from <a href="https://noladrift.com/tarot/">the tarot room</a> · the tarot oracle by nola drift, after a. e. waite (1910) · art by pamela colman smith (1909), public domain</p>
</section>`;
}

export function oraclePane(date, isToday) {
  return `<section class="pane pane-oracle js-only" id="oracle" aria-labelledby="k-oracle" data-oracle-pane data-date="${toISO(date)}">
  <h2 class="kicker mono" id="k-oracle">The Threefold Oracle</h2>
  <p class="oracle-lede">The omen gives you something to consider. The experiment gives you something to do. The tarot gives you something to contemplate. <em>The Threefold Oracle brings them together.</em></p>
  <p class="oracle-act"><button class="btn btn-oracle" type="button" data-oracle-make disabled>Create my Threefold Oracle Card</button></p>
  <p class="oracle-status mono" role="status" data-oracle-status>${isToday ? 'Turn the three cards first; the oracle gathers once all three are read.' : 'Looking for the reading you drew on this day…'}</p>
</section>`;
}

// The three cards of a reading, face down until turned. cards come from tarot.mjs readCards().
export function tarotSpread(cards, { turned = false, whole = '', key = '', kept = false, imgBase = '/tarot/cards/', canTurn = true } = {}) {
  return `<div class="tarot-inner${turned ? ' is-turned' : ''}">
<ol class="tspread">${cards.map((c, k) => `<li class="tcard" style="--i:${k}">
  <p class="tpos mono"><span class="tnum">card ${c.pos.numeral.toLowerCase()}</span> ${esc(c.pos.label.toLowerCase())}</p>
  <p class="tq">${esc(c.pos.question)}</p>
  <div class="tflip${c.rev ? ' is-rev' : ''}"><div class="tinner"><span class="tface tback" aria-hidden="true"><svg viewBox="0 0 120 80" aria-hidden="true" focusable="false"><use href="#moth"/></svg></span><span class="tface tfront"><img src="${esc(imgBase + c.slug)}.webp" alt="${esc(c.name)}${c.rev ? ', reversed' : ''}" width="300" height="513" decoding="async" data-tarot-img data-name="${esc(c.name)}"></span></div></div>
  <div class="tread">
    <h3 class="tname">${esc(c.name)} <span class="mono">${c.rev ? 'reversed' : 'upright'}</span></h3>
    <p class="tword mono">${esc(c.word)} · ${esc(c.keywords)}</p>
    <p class="tglance">${esc(c.glance)}</p>
    <p class="tbody"><span class="mono">${esc(c.lead.toLowerCase())}</span> ${esc(c.body)}</p>
    <details class="tmore"><summary><span class="mono">the card’s meaning</span><span class="sum-hint" aria-hidden="true"></span></summary>
      <p>${esc(c.meaning)}</p><p class="small">${esc(c.explain)} ${esc(c.symbol)}</p><p class="small"><strong>${esc(c.face.label)}:</strong> ${esc(c.face.text)}</p></details>
    <p class="task">${esc(c.ask)}</p>
  </div>
</li>`).join('')}</ol>
${!turned && canTurn ? '<p class="tturn"><button class="btn" type="button" data-tarot-turn>Turn the three cards</button></p>' : ''}
<div class="twhole"><h3 class="mono">the whole reading</h3><p>${esc(whole)}</p></div>
${key ? `<div class="marks tkeep">${favBtn('reading', key, kept)}</div>` : ''}
</div>`;
}

// A visitor's past readings (archive and Kept). rows: [{ key, drift, cards, gathered, kept }]
export function readingRows(rows, ctx, empty) {
  if (!rows.length) return `<li class="note">${esc(empty)}</li>`;
  return rows.map((r) => {
    const d = parseISO(r.drift);
    const route = d && sameDay(d, ctx.today) ? { name: 'today' } : { name: 'day', date: r.drift };
    return `<li class="reading-row"><a class="adate mono" href="${esc(ctx.href(route))}#tarot">${esc(d ? formatShort(d) : r.drift)}</a>
<span class="rcards">${r.cards.map((c) => `${esc(c.name)}${c.rev ? ' <span class="mono">reversed</span>' : ''}`).join('<span class="rsep" aria-hidden="true"> · </span>')}</span>
<span class="ractions">${r.kept ? '<span class="mono">★ kept</span>' : ''}${r.gathered ? '<span class="mono">✦ gathered</span>' : ''}<button class="text-link" type="button" data-oracle-recreate="${esc(r.key)}">${r.gathered ? 'make the card again' : 'make the oracle card'}</button></span></li>`;
  }).join('');
}

function dateline(date, ctx) {
  const isToday = sameDay(date, ctx.today);
  return `<div class="dateline"><p><span class="mono">${esc(formatDate(date))}</span> ${isToday ? '<span class="badge">today</span>' : '<span class="badge badge-past">from the archive</span>'}</p>
${isToday ? `<p class="next mono">new pages surface at midnight, ${esc(SITE_TZ_LABEL)}<span class="js-only"> · in <span data-countdown></span></span></p><p class="yourday mono" data-yourday hidden></p>` : ''}</div>`;
}

export function dayNav(date, ctx) {
  const start = firstStart([ctx.data.omens, ctx.data.experiments]);
  const prev = addDays(date, -1), next = addDays(date, 1);
  const canPrev = dayNumber(prev) >= dayNumber(start), canNext = dayNumber(next) <= dayNumber(ctx.today);
  const route = (d) => (sameDay(d, ctx.today) ? { name: 'today' } : { name: 'day', date: toISO(d) });
  return `<nav class="daynav" aria-label="Other days">
  ${canPrev ? `<a class="text-link" rel="prev" href="${esc(ctx.href(route(prev)))}">← ${esc(formatShort(prev))}</a>` : '<span></span>'}
  ${sameDay(date, ctx.today) ? `<a class="text-link" href="${esc(ctx.href({ name: 'archive' }))}">the archive</a>` : `<a class="btn btn-ghost" href="${esc(ctx.href({ name: 'today' }))}">Return to today</a>`}
  ${canNext ? `<a class="text-link" rel="next" href="${esc(ctx.href(route(next)))}">${esc(formatShort(next))} →</a>` : '<span></span>'}
</nav>`;
}

// ── One entry on its own page ──
export function entryView(key, id, ctx) {
  const hit = lookup(ctx, key, id);
  const kind = key === 'omens' ? 'omen' : 'experiment';
  if (!hit || !isRevealed(hit.col, hit.position, ctx.today))
    return sealed('Not yet', `This ${kind} has not surfaced yet, or the link is not quite right. Every entry arrives on its own day.`, ctx);
  const days = appearances(hit.col, hit.position, ctx.today).reverse();
  // The card's date is the latest day this entry surfaced.
  const opts = { level: 1, date: toISO(days[0]) };
  const card = kind === 'omen' ? omenCard(hit.e, ctx, opts) : expCard(hit.e, ctx, opts);
  return `${card}
<aside class="seen"><h2 class="mono">surfaced on</h2><ul>${days.map((d) => `<li><a href="${esc(ctx.href(sameDay(d, ctx.today) ? { name: 'today' } : { name: 'day', date: toISO(d) }))}">${esc(formatDate(d))}</a></li>`).join('')}</ul>
<p class="js-only"><button class="btn btn-ghost" type="button" data-random="${kind}">Rediscover another ${kind}</button></p></aside>`;
}

// ── The archive: a calendar, search and filters (browser) over a plain list (no script) ──
export function archiveView(ctx) {
  const { omens, experiments } = ctx.data;
  const start = firstStart([omens, experiments]);
  const dates = datesBetween(start, ctx.today);
  const months = new Map();
  for (const d of dates) {
    const k = formatMonth(d);
    if (!months.has(k)) months.set(k, []);
    months.get(k).push(d);
  }
  const themeOpts = Object.entries(THEMES).map(([k, t]) => `<option value="${esc(k)}">${esc(t.label)}</option>`).join('');
  const catOpts = [...new Set(experiments.entries.map((e) => e.category))].sort().map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  const row = (d) => {
    const o = statusOf(omens, d, ctx.today) === 'before' ? null : entryFor(omens, d);
    const e = statusOf(experiments, d, ctx.today) === 'before' ? null : entryFor(experiments, d);
    const today = sameDay(d, ctx.today);
    return `<li class="arow${today ? ' is-today' : ''}"><a class="adate mono" href="${esc(ctx.href(today ? { name: 'today' } : { name: 'day', date: toISO(d) }))}">${esc(formatShort(d))}${today ? ' · today' : ''}</a>
  ${o ? `<a class="atitle aomen" href="${esc(ctx.href({ name: 'omen', id: o.id }))}"><span class="asig" style="color:${themeOf(o).accent}">${sigil(themeOf(o).symbol)}</span>${esc(o.title)}</a>` : '<span></span>'}
  ${e ? `<a class="atitle aexp" href="${esc(ctx.href({ name: 'experiment', id: e.id }))}">${esc(e.title)}</a>` : '<span></span>'}</li>`;
  };
  return `<div class="archive-tools js-only">
  <div class="calendar" data-calendar aria-label="Calendar of past days"></div>
  <form class="finder" role="search" data-finder onsubmit="return false">
    <label class="field"><span class="mono">search titles and words</span><input type="search" name="q" autocomplete="off" placeholder="moth, silence, grief, tape…"></label>
    <div class="field-row">
      <label class="field"><span class="mono">show</span><select name="kind"><option value="both">omens &amp; experiments</option><option value="omen">omens</option><option value="experiment">experiments</option></select></label>
      <label class="field"><span class="mono">omen theme</span><select name="theme"><option value="">any</option>${themeOpts}</select></label>
      <label class="field"><span class="mono">experiment kind</span><select name="cat"><option value="">any</option>${catOpts}</select></label>
      <label class="field"><span class="mono">needs</span><select name="needs"><option value="">anything</option>${Object.entries(NEEDS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" name="kept"> <span class="mono">only what I kept</span></label>
    </div>
    <p class="finder-actions"><button class="btn" type="button" data-random="any">Random rediscovery</button> <span class="mono" data-count aria-live="polite"></span></p>
  </form>
  <ol class="results" data-results></ol>
</div>
<section class="readings js-only" aria-labelledby="h-readings"><h2 class="mono archive-h" id="h-readings">your threefold readings · on this device</h2>
<ol class="reading-list" data-readings="all"><li class="note">Gathering your readings…</li></ol></section>
<div class="archive-list" data-archive-list>
<h2 class="mono archive-h">every day so far</h2>
${[...months].map(([m, ds]) => `<section class="amonth" aria-label="${esc(m)}"><h3 class="mono">${esc(m)}</h3><ol class="alist">${ds.map(row).join('')}</ol></section>`).join('')}
<p class="note">Only days that have already arrived are kept here. The rest surface one at a time.</p>
</div>`;
}

// ── What this visitor has kept (browser only) ──
export function savedView(ctx) {
  const st = ctx.state || {};
  const pick = (map, key) => Object.keys(map || {}).filter((k) => k.startsWith(key + ':')).map((k) => k.slice(key.length + 1));
  const item = (key, id, extra = '') => {
    const hit = lookup(ctx, key === 'omen' ? 'omens' : 'experiments', id);
    return hit ? `<li><a href="${esc(ctx.href({ name: key, id }))}">${esc(hit.e.title)}</a>${extra}</li>` : '';
  };
  const favO = pick(st.fav, 'omen').map((id) => item('omen', id)).join('');
  const favE = pick(st.fav, 'experiment').map((id) => item('experiment', id)).join('');
  const done = Object.entries(st.done || {}).sort((a, b) => String(b[1]).localeCompare(String(a[1]))).map(([id, when]) => item('experiment', id, ` <span class="mono">${esc(when)}</span>`)).join('');
  const notes = Object.entries(st.notes || {}).filter(([, v]) => v && v.trim()).map(([k, v]) => {
    const [kind, id] = k.split(/:(.*)/s);
    const hit = lookup(ctx, kind === 'omen' ? 'omens' : 'experiments', id);
    return hit ? `<li><a href="${esc(ctx.href({ name: kind, id }))}">${esc(hit.e.title)}</a><blockquote>${esc(v)}</blockquote></li>` : '';
  }).join('');
  const block = (h, list, empty) => `<section class="saved-sec"><h2 class="mono">${h}</h2>${list ? `<ul>${list}</ul>` : `<p class="note">${empty}</p>`}</section>`;
  return `<p class="lede">Everything here lives only in this browser, on this device. No account, no streaks, nothing owed.</p>
<p class="note nojs-only">Your kept pages are stored by your browser, so this page needs JavaScript to show them. Every omen and experiment is still open in the <a href="${esc(ctx.href({ name: 'archive' }))}">archive</a>.</p>
<div class="js-only">
${block('omens you kept', favO, 'Press ☆ Keep on an omen to set it aside here.')}
${block('experiments you kept', favE, 'Press ☆ Keep on an experiment to set it aside here.')}
${block('experiments you tried', done, 'Nothing marked as tried yet. There is no hurry.')}
${block('your notes', notes, 'Notes you write beside an omen or experiment will gather here.')}
<section class="saved-sec"><h2 class="mono">tarot readings you kept</h2><ol class="reading-list" data-readings="kept"><li class="note">Gathering your readings…</li></ol></section>
<section class="saved-sec"><h2 class="mono">threefold oracles you gathered</h2><ol class="reading-list" data-readings="gathered"><li class="note">Gathering your readings…</li></ol></section>
<p class="saved-tools"><button class="btn btn-ghost" type="button" data-export>Save a copy of my notes</button> <button class="text-link" type="button" data-import>bring notes back in</button><input type="file" accept="application/json" data-import-file hidden></p>
</div>`;
}

export function aboutView(ctx) {
  const total = ctx.data.omens.entries.length + ctx.data.experiments.entries.length;
  return `<div class="prose">
<p class="lede">Two collections. One daily ritual. A thousand different ways to drift.</p>
<p>Every day the Drift opens to one omen and one experiment. The omen is a passage to sit with: a reflection, and an invitation. The experiment is something to try with your hands, your ears, a pencil, or nothing at all. Some days they rhyme; some days they argue.</p>
<p>All ${total.toLocaleString('en-US')} pages were written in advance and are kept in order. A new pair surfaces at midnight, ${esc(SITE_TZ_LABEL)}, the same for everyone, wherever they are. Each collection turns through every one of its pages before any page returns, and the two turn independently. Past days stay open in the <a href="${esc(ctx.href({ name: 'archive' }))}">archive</a>; days that have not arrived stay sealed.</p>
<p>Beside them lies the Daily Tarot: three cards drawn just for you from the full deck of the <a href="https://noladrift.com/tarot/">Tarot Room</a>, read as <em>the atmosphere</em>, <em>the hidden tension</em> and <em>the way through</em>. Your three are drawn once on your own calendar day and stay the same until your next midnight. A tarot reading is a mirror for reflection, not a prediction. When all three are read, you can gather the omen, the experiment and the cards into one keepsake, the Threefold Oracle card, and save it to your phone’s photos or your computer.</p>
<p>Your kept pages, tarot readings, tried experiments and notes stay in your own browser: there are no accounts and nothing is sent anywhere. Use <a href="${esc(ctx.href({ name: 'saved' }))}">Kept</a> to save a copy of your notes to a file and bring them into another browser.</p>
<p class="mono">nola drift · the low way · haunted comfort</p>
</div>`;
}

// ── Routes → paths, titles and views ──
export const routePath = (r) => ({
  today: '/', day: `/day/${r.date}/`, omen: `/omen/${r.id}/`, experiment: `/experiment/${r.id}/`,
  archive: '/archive/', saved: '/kept/', about: '/about/',
}[r.name] || '/');

export function parseRoute(s) {
  const p = String(s || '').replace(/^#/, '').replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  if (!p.length) return { name: 'today' };
  if (p[0] === 'day' && parseISO(p[1])) return { name: 'day', date: p[1] };
  if ((p[0] === 'omen' || p[0] === 'experiment') && p[1]) return { name: p[0], id: decodeURIComponent(p[1]) };
  if (p[0] === 'archive') return { name: 'archive' };
  if (p[0] === 'kept' || p[0] === 'saved') return { name: 'saved' };
  if (p[0] === 'about') return { name: 'about' };
  if (p[0] === 'index.html') return { name: 'today' };
  return { name: 'missing' };
}

const SITE = 'The Daily Drift';
export function pageTitle(r, ctx) {
  if (r.name === 'today') return `${SITE} · Nola Drift`;
  if (r.name === 'day') return `${formatDate(parseISO(r.date))} · ${SITE}`;
  if (r.name === 'omen' || r.name === 'experiment') {
    const hit = lookup(ctx, r.name === 'omen' ? 'omens' : 'experiments', r.id);
    const ok = hit && isRevealed(hit.col, hit.position, ctx.today);
    return `${ok ? hit.e.title : 'Not yet'} · ${r.name === 'omen' ? 'The Daily Omen' : 'The Daily Experiment'}`;
  }
  return `${{ archive: 'The Archive', saved: 'Kept', about: 'About', missing: 'Not found' }[r.name]} · ${SITE}`;
}

export function heading(r, ctx) {
  const map = {
    today: ['the daily drift', 'One omen. One experiment. Three cards.'],
    day: ['the daily drift · a past day', formatShort(parseISO(r.date || '2026-12-05') || ctx.today)],
    omen: ['the daily omen', ''],
    experiment: ['the daily experiment', ''],
    archive: ['the archive', 'Every page that has surfaced'],
    saved: ['kept', 'What you set aside'],
    about: ['about the drift', 'A ritual you can return to'],
    missing: ['lost in the drift', 'Nothing surfaced here'],
  }[r.name] || ['the daily drift', ''];
  return map;
}

export function view(r, ctx, extra = {}) {
  if (r.name === 'day') return dayView(parseISO(r.date), ctx);
  if (r.name === 'omen') return entryView('omens', r.id, ctx);
  if (r.name === 'experiment') return entryView('experiments', r.id, ctx);
  if (r.name === 'archive') return archiveView(ctx);
  if (r.name === 'saved') return savedView(ctx);
  if (r.name === 'about') return aboutView(ctx);
  if (r.name === 'missing') return sealed('Not found', 'This address does not lead anywhere in the Drift. Today’s pages are waiting.', ctx);
  return dayView(ctx.today, ctx);
}

// The page frame: heading + view. Used for every route.
export function page(r, ctx, extra = {}) {
  const [eyebrow, title] = heading(r, ctx);
  return `<header class="page-head"><p class="eyebrow mono">${esc(eyebrow)}</p>${title ? `<h1>${esc(title)}</h1>` : ''}</header>
<div class="view view-${r.name}">${view(r, ctx, extra)}</div>`;
}
