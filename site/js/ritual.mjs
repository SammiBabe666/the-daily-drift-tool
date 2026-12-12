// ─────────────────────────────────────────────────────────────
// THE DAILY DRIFT — the Daily Tarot and the Threefold Oracle (browser side).
//
// The visitor's reading is personal: it turns on THEIR calendar day (their own
// time zone), is drawn once, and is kept in this browser with the rest of
// their marks (localStorage "daily-drift-v1", key `readings`). The omen and the
// experiment still turn at midnight Eastern for everyone, as always.
//
//   state.readings["YYYY-MM-DD" (the visitor's day)] = {
//     cards:   [{ slug, rev }, …3]     the draw, exactly as it fell
//     drifts:  ["YYYY-MM-DD", …]       the Daily Drift days it was read beside
//     turned:  true                    the cards have been turned over
//     gathered:"YYYY-MM-DD"            the Threefold Oracle card was saved or shared
//   }
//   state.fav["reading:YYYY-MM-DD"]    the reading was kept (the existing Kept system)
// ─────────────────────────────────────────────────────────────
import { toISO, localToday, parseISO, entryFor, statusOf } from './core.mjs';
import { THEMES } from './taxonomy.mjs';
import { readCards, wholeReading, finalMessage, drawReading, seededRand, validPicks, cardLine } from './tarot.mjs';
import { tarotSpread, readingRows, esc } from './render.mjs';
import { oracleSpec, drawOracle, oracleFileName, oracleText } from './oracle.mjs';
import { standaloneSvg } from './card.mjs';

export function setupRitual(api) {
  const { main, base } = api;
  const reduce = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const imgBase = base + '/tarot/cards/';
  const localKey = () => toISO(localToday());

  // ── The deck (the Tarot Room's, mirrored at /tarot/tarot.json) ──
  let deck = null, deckPromise = null;
  function loadDeck() {
    if (deck) return Promise.resolve(deck);
    if (!deckPromise) {
      const ctl = 'AbortController' in window ? new AbortController() : null;
      const timer = ctl && setTimeout(() => ctl.abort(), 10000);
      deckPromise = fetch(base + '/tarot/tarot.json', ctl ? { signal: ctl.signal } : undefined)
        .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then((d) => { if (!Array.isArray(d?.cards) || d.cards.length !== 78) throw new Error('incomplete deck'); deck = d; return d; })
        .finally(() => timer && clearTimeout(timer));
      deckPromise.catch(() => { deckPromise = null; });
    }
    return deckPromise;
  }

  const readings = () => (api.state().readings ||= {});
  const themeLabel = (k) => THEMES[k]?.label || k;

  // Today's reading for this visitor: drawn once, then the same all day.
  function todaysRecord(drift) {
    const key = localKey(), all = readings();
    let r = all[key];
    if (!r || !validPicks(r.cards, deck)) {
      r = all[key] = { cards: drawReading(deck), drifts: [], turned: false };
      if (!api.save()) {
        // This browser won't keep it: draw from the date instead, so a reload shows the same cards.
        r.cards = drawReading(deck, seededRand('daily-drift-tarot:' + key));
      }
    }
    if (drift && !r.drifts.includes(drift)) { r.drifts.push(drift); api.save(); }
    return { key, r };
  }
  // The reading drawn beside a past Daily Drift day (the latest, if there were two).
  function pastRecord(drift) {
    const hits = Object.entries(readings()).filter(([, r]) => r?.drifts?.includes(drift) && validPicks(r.cards, deck)).sort((a, b) => b[0].localeCompare(a[0]));
    return hits[0] ? { key: hits[0][0], r: hits[0][1] } : null;
  }

  // ── The tarot pane on a day page ──
  let current = null; // { key, r, cards, drift, isToday }
  async function enhance(route) {
    const pane = main.querySelector('[data-tarot]');
    if (pane) await tarotPane(pane);
    if (route.name === 'archive' || route.name === 'saved') await lists();
    observeSteps();
  }

  async function tarotPane(pane) {
    const body = pane.querySelector('[data-tarot-body]');
    const drift = pane.dataset.date, isToday = pane.dataset.today === '1';
    try { await loadDeck(); } catch {
      body.innerHTML = '<p class="note error">The deck could not be reached just now. <button class="text-link" type="button" data-tarot-retry>Try again</button></p>';
      oracleState('The oracle needs the tarot; it will gather once the deck is reached.', false);
      return;
    }
    const rec = isToday ? todaysRecord(drift) : pastRecord(drift);
    if (!rec) {
      current = null;
      body.innerHTML = `<p class="note tarot-none">No reading was drawn beside this day’s pages on this device. The cards are consulted on the day itself: <a href="${esc(api.href({ name: 'today' }))}#tarot">today’s three are waiting</a>.</p>`;
      oracleState('This day has no reading on this device, so there is no Threefold Oracle to gather for it.', false);
      return;
    }
    const cards = readCards(rec.r.cards, deck);
    current = { ...rec, cards, drift, isToday };
    pane.dataset.local = rec.key;
    const turned = !!rec.r.turned || !isToday;
    body.innerHTML = tarotSpread(cards, { turned, whole: wholeReading(cards), key: rec.key, kept: !!api.state().fav[`reading:${rec.key}`], imgBase });
    api.applyState();
    if (turned) ready(false);
    else oracleState('Turn the three cards first; the oracle gathers once all three are read.', false);
    markStep('tarot', turned);
    markStep('oracle', !!rec.r.gathered);
  }

  function ready(announce) {
    const pane = main.querySelector('[data-oracle-pane]');
    if (!pane || !current) return;
    pane.classList.add('is-ready');
    const g = current.r.gathered;
    oracleState(g ? 'You gathered this oracle already. You can make the card again at any time.' : 'All three are read. The oracle is ready to gather.', true);
    if (announce) pane.classList.add('is-glowing');
  }
  function oracleState(msg, enabled) {
    const pane = main.querySelector('[data-oracle-pane]');
    if (!pane) return;
    const b = pane.querySelector('[data-oracle-make]'), s = pane.querySelector('[data-oracle-status]');
    if (b) b.disabled = !enabled;
    if (s) s.textContent = msg;
  }

  function turn(btn) {
    if (!current || current.r.turned) return;
    const inner = main.querySelector('.tarot-inner');
    if (!inner) return;
    current.r.turned = true;
    api.save();
    btn.closest('.tturn')?.remove();
    inner.classList.add('is-turning');
    requestAnimationFrame(() => inner.classList.add('is-turned'));
    const wait = reduce() ? 0 : 450 * 2 + 1100;
    setTimeout(() => {
      inner.classList.remove('is-turning');
      markStep('tarot', true);
      ready(true);
      inner.querySelector('.tname')?.setAttribute('tabindex', '-1');
      inner.querySelector('.tname')?.focus({ preventScroll: true });
      const st = main.querySelector('[data-oracle-status]');
      if (st) st.textContent = `Your cards: ${cardLine(current.cards)}. All three are read. The oracle is ready to gather.`;
    }, wait);
  }

  // ── Ritual steps: lit as each part of the day is reached ──
  let stepObs = null;
  function markStep(step, on) {
    const li = main.querySelector(`.ritual-step[data-step="${step}"]`);
    if (li) li.classList.toggle('is-done', !!on);
  }
  function observeSteps() {
    stepObs?.disconnect();
    if (typeof IntersectionObserver !== 'function') { markStep('omen', true); markStep('experiment', true); return; }
    stepObs = new IntersectionObserver((list) => {
      for (const e of list) if (e.isIntersecting) { markStep(e.target.id === 'step-omen' ? 'omen' : 'experiment', true); stepObs.unobserve(e.target); }
    }, { threshold: 0.35 });
    main.querySelectorAll('#step-omen, #step-experiment').forEach((el) => stepObs.observe(el));
  }

  // ── The omen and experiment for a card ──
  const t = (root, sel) => (root?.querySelector(sel)?.textContent || '').replace(/\s+/g, ' ').trim();
  function entriesFromPage() {
    const o = main.querySelector('article[data-kind="omen"]'), e = main.querySelector('article[data-kind="experiment"]');
    if (!o || !e) return null;
    return {
      omen: { title: t(o, '.omen-title'), theme: o.dataset.theme, omen: t(o, '.omen-passage'), invitation: t(o, '.omen-invitation p') },
      experiment: { title: t(e, '.exp-title'), category: e.dataset.category, difficulty: e.dataset.difficulty, experiment: t(e, '.exp-main p'), challenge: t(e, '.exp-challenge p') },
    };
  }
  async function entriesFromData(drift) {
    const data = await api.loadData();
    const d = parseISO(drift), today = api.today();
    if (!d || statusOf(data.omens, d, today) === 'future' || statusOf(data.omens, d, today) === 'before') return null;
    return { omen: entryFor(data.omens, d), experiment: entryFor(data.experiments, d) };
  }
  function specFor(drift, cards, { omen, experiment }) {
    const th = THEMES[omen.theme] || {};
    const brand = document.querySelector('.brand svg');
    return oracleSpec({
      date: drift, omen, experiment, cards, whole: wholeReading(cards), final: finalMessage(omen, experiment, cards, themeLabel),
      themeLabel: th.label || omen.theme, accent: th.accent, siteUrl: api.siteUrl(), imgBase,
      moth: brand ? standaloneSvg(brand, '#bfb2d6') : null,
    });
  }

  // ── Making the card ──
  let making = false;
  async function make(btn, key) {
    if (making) return;
    making = true;
    const status = btn.closest('[data-oracle-pane]')?.querySelector('[data-oracle-status]');
    const say = (m) => { if (status) status.textContent = m; else api.flash(btn, m); };
    btn.classList.add('is-gathering'); btn.disabled = true;
    say('Gathering the three threads…');
    try {
      await loadDeck();
      let rec, entries, drift;
      if (key) { // from the archive or Kept
        rec = { key, r: readings()[key] };
        if (!rec.r || !validPicks(rec.r.cards, deck)) throw new Error('no reading');
        drift = rec.r.drifts?.at(-1) || key;
        entries = await entriesFromData(drift);
      } else {
        rec = current; drift = current?.drift;
        entries = entriesFromPage();
      }
      if (!rec || !entries) throw new Error('nothing to gather');
      const cards = readCards(rec.r.cards, deck);
      const spec = specFor(drift, cards, entries);
      const out = await drawOracle(spec);
      say(out.missing ? 'The card is ready. Some card artwork could not load, so those cards are drawn as plain faces.' : 'The card is ready.');
      openDialog({ spec, blob: out.blob, rec, opener: btn });
    } catch (err) {
      console.warn('threefold oracle:', err);
      say('The card could not be made in this browser just now. Your reading is still kept here.');
    } finally {
      making = false;
      btn.classList.remove('is-gathering'); btn.disabled = false;
    }
  }

  // ── Preview, save, share, print ──
  const fileOf = (blob, name) => { try { return new File([blob], name, { type: 'image/png', lastModified: Date.now() }); } catch { return null; } };
  const canShareFile = (f) => { try { return !!(f && navigator.share && navigator.canShare?.({ files: [f] })); } catch { return false; } };
  const mobile = () => api.device === 'ios' || api.device === 'android';

  let dlg = null;
  function openDialog({ spec, blob, rec, opener }) {
    dlg?.close?.(); dlg?.remove();
    const name = oracleFileName(spec);
    const url = URL.createObjectURL(blob);
    const file = fileOf(blob, name);
    const useDialog = typeof HTMLDialogElement === 'function';
    dlg = document.createElement(useDialog ? 'dialog' : 'div');
    dlg.className = 'oracle-dialog' + (useDialog ? '' : ' is-inline');
    dlg.setAttribute('aria-labelledby', 'od-h');
    const alt = `Your Threefold Oracle card for ${spec.dateText}: the omen “${spec.omen.title}”, the experiment “${spec.exp.title}”, and the cards ${cardLine(spec.cards)}.`;
    dlg.innerHTML = `<div class="od-inner">
  <p class="eyebrow mono" id="od-h">the threefold oracle · ${esc(spec.dateText.toLowerCase())}</p>
  <figure class="od-figure"><img src="${url}" alt="${esc(alt)}" width="1800" height="2700"></figure>
  <div class="od-actions">
    ${mobile() ? `<button class="btn btn-oracle" type="button" data-od="phone">Save to my phone</button>
    <a class="text-link" href="${url}" download="${esc(name)}" data-od="download">or download the PNG</a>`
    : `<button class="btn btn-oracle" type="button" data-od="download">Download PNG</button>
    <button class="btn btn-ghost" type="button" data-od="print">Print-friendly version</button>`}
    <button class="btn btn-ghost" type="button" data-od="close">Close</button>
  </div>
  <p class="od-status mono" role="status" aria-live="polite"></p>
  <p class="od-hint mono" hidden></p>
</div>`;
    document.body.append(dlg);
    const status = dlg.querySelector('.od-status');
    const gathered = () => {
      status.textContent = 'Your oracle has been gathered. Keep it close.';
      status.classList.add('is-gathered');
      if (rec?.r) { rec.r.gathered = localKey(); api.save(); }
      if (current && rec?.key === current.key) { markStep('oracle', true); ready(false); }
      main.querySelectorAll('[data-readings]').length && lists();
    };
    const close = () => {
      if (useDialog && dlg.open) dlg.close(); else dlg.remove();
    };
    dlg.addEventListener('close', () => { setTimeout(() => URL.revokeObjectURL(url), 60000); dlg.remove(); opener?.focus?.({ preventScroll: true }); });
    dlg.addEventListener('click', async (ev) => {
      if (useDialog && ev.target === dlg) return close(); // a tap on the backdrop
      const b = ev.target.closest('[data-od]');
      if (!b) return;
      const act = b.dataset.od;
      if (act === 'close') return close();
      if (act === 'download') {
        if (b.tagName !== 'A') { ev.preventDefault(); api.saveBlob(blob, name); }
        return gathered();
      }
      if (act === 'phone') {
        if (canShareFile(file)) {
          try {
            await navigator.share({ files: [file] }); // the image alone, so iOS offers “Save Image”
            return gathered();
          } catch (e) {
            if (e?.name === 'AbortError') { status.textContent = 'Nothing was saved. The card is here whenever you’re ready.'; return; }
            if (e?.name === 'NotAllowedError') { status.textContent = 'Tap “Save to my phone” once more to open the save sheet.'; return; }
          }
        }
        // No file sharing here: hold to save (iPhone), or a plain download (Android).
        if (api.device === 'ios') {
          const hint = dlg.querySelector('.od-hint');
          hint.hidden = false;
          hint.textContent = 'Press and hold the card above, then tap “Save to Photos”.';
          dlg.querySelector('.od-figure img').scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
          return;
        }
        api.saveBlob(blob, name);
        return gathered();
      }
      if (act === 'print') {
        b.disabled = true;
        status.textContent = 'Preparing the print edition…';
        try {
          const p = await drawOracle(spec, { edition: 'parchment' });
          printImage(p.blob, oracleFileName(spec, 'parchment'), status);
        } catch { status.textContent = 'The print edition could not be made in this browser.'; }
        finally { b.disabled = false; }
      }
    });
    if (useDialog) dlg.showModal(); else opener?.closest('section, li')?.after(dlg);
    dlg.querySelector('[data-od="phone"], [data-od="download"]')?.focus();
  }

  // Print the parchment edition on its own page (and offer it as a file too).
  function printImage(blob, name, status) {
    const url = URL.createObjectURL(blob);
    document.querySelector('.print-sheet')?.remove();
    const sheet = document.createElement('div');
    sheet.className = 'print-sheet';
    sheet.innerHTML = `<img src="${url}" alt="">`;
    document.body.append(sheet);
    status.innerHTML = `The print edition is ready. <a href="${url}" download="${esc(name)}">Download it as a PNG</a> to print later.`;
    const img = sheet.querySelector('img');
    const go = () => {
      document.documentElement.classList.add('printing-oracle');
      const done = () => { document.documentElement.classList.remove('printing-oracle'); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      try { window.print(); } catch { done(); }
      setTimeout(done, 1500);
    };
    if (img.complete) go(); else img.onload = go;
  }

  // ── The visitor's readings in the archive and on Kept ──
  async function lists() {
    const boxes = main.querySelectorAll('[data-readings]');
    if (!boxes.length) return;
    try { await loadDeck(); } catch {
      boxes.forEach((b) => { b.innerHTML = '<li class="note">Your readings are kept here, but the deck could not be reached to show them just now.</li>'; });
      return;
    }
    const st = api.state();
    const rows = Object.entries(readings())
      .filter(([, r]) => r && validPicks(r.cards, deck))
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, r]) => ({ key, drift: r.drifts?.at(-1) || key, cards: readCards(r.cards, deck), gathered: !!r.gathered, kept: !!st.fav[`reading:${key}`] }));
    const ctx = api.ctx();
    boxes.forEach((b) => {
      const which = b.dataset.readings;
      const pick = which === 'kept' ? rows.filter((r) => r.kept) : which === 'gathered' ? rows.filter((r) => r.gathered) : rows;
      const empty = { all: 'No readings yet. Today’s three cards are waiting on today’s page.', kept: 'Press ☆ Keep beneath a reading to set it aside here.', gathered: 'When you save a Threefold Oracle card, its day will gather here.' }[which];
      b.innerHTML = readingRows(pick, ctx, empty);
    });
  }

  // ── Clicks ──
  main.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-tarot-turn')) turn(b);
    else if (b.hasAttribute('data-oracle-make')) make(b);
    else if (b.dataset.oracleRecreate) make(b, b.dataset.oracleRecreate);
    else if (b.hasAttribute('data-tarot-retry')) { const p = main.querySelector('[data-tarot]'); if (p) tarotPane(p); }
  });
  // Card art that won't load: a plain face with the card's name instead of a broken image.
  main.addEventListener('error', (ev) => {
    const img = ev.target;
    if (!(img instanceof HTMLImageElement) || !img.hasAttribute('data-tarot-img')) return;
    const face = img.parentElement;
    face.classList.add('is-missing');
    face.innerHTML = `<span class="tmissing">${esc(img.dataset.name || '')}</span>`;
  }, true);

  // ── A new day for this visitor (their own midnight) without a new Daily Drift day ──
  function tick() {
    const pane = main.querySelector('[data-tarot]');
    if (pane && pane.dataset.today === '1' && pane.dataset.local && pane.dataset.local !== localKey()) tarotPane(pane);
  }

  // Kept/import changes from another tab.
  function refresh() { const pane = main.querySelector('[data-tarot]'); if (pane && deck) tarotPane(pane); lists(); }

  return { enhance, tick, refresh, loadDeck, text: oracleText };
}
