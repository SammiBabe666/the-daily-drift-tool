// Real-browser checks (needs Playwright and a Chrome; not part of the deploy).
//   node scripts/browser-test.mjs [http://localhost:8080] [screenshot-folder]
// Serves nothing itself: run `npm run preview` (or any static server on dist/) first.
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const URL0 = process.argv[2] || 'http://localhost:8080';
const SHOTS = process.argv[3] || '/tmp/drift-shots';
mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let passed = 0;
const t = async (name, fn) => { await fn(); passed++; console.log('  ✓ ' + name); };
const errorsOf = (page) => { const e = []; page.on('pageerror', (x) => e.push(x.message)); page.on('console', (m) => m.type() === 'error' && e.push(m.text())); return e; };

await t('desktop: today shows both pages, the thread, and no script errors', async () => {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  const errs = errorsOf(page);
  await page.goto(URL0 + '/');
  await page.waitForSelector('#drift.is-live');
  assert.equal(await page.locator('.omen').count(), 1);
  assert.equal(await page.locator('.exp').count(), 1);
  assert.equal(await page.locator('.thread').count(), 1);
  assert.match(await page.locator('[data-countdown]').first().textContent(), /\d+(h|m)/);
  await page.waitForTimeout(1300); await page.screenshot({ path: `${SHOTS}/desktop-today.png`, fullPage: true });
  assert.deepEqual(errs.filter((e) => !/favicon/i.test(e)), []);
  await page.close();
});

await t('mobile: no sideways scrolling, cards stack', async () => {
  const page = await browser.newPage({ viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  for (const p of ['/', '/archive/', '/about/', '/kept/']) {
    await page.goto(URL0 + p);
    await page.waitForSelector('#drift.is-live');
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 1, `${p} overflows by ${over}px`);
    await page.waitForTimeout(1300); await page.screenshot({ path: `${SHOTS}/mobile${p.replace(/\//g, '-') || '-home'}.png`, fullPage: true });
  }
  await page.close();
});

await t('reflection expands; keep, tried and notes persist across reloads', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(URL0 + '/');
  await page.waitForSelector('#drift.is-live');
  const det = page.locator('.omen-reflection');
  assert.equal(await det.evaluate((d) => d.open), false);
  await page.locator('.omen-reflection summary').click();
  assert.equal(await det.evaluate((d) => d.open), true);
  await page.locator('.omen [data-fav]').click();
  await page.locator('.exp [data-done]').click();
  await page.locator('.exp [data-note-toggle]').click();
  await page.locator('.exp textarea').fill('the fridge hums in B flat');
  await page.waitForTimeout(700);
  await page.reload();
  await page.waitForSelector('#drift.is-live');
  assert.equal(await page.locator('.omen [data-fav]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.exp [data-done]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.exp textarea').inputValue(), 'the fridge hums in B flat');
  await page.goto(URL0 + '/kept/');
  await page.waitForSelector('.view-saved');
  assert.match(await page.locator('#drift').textContent(), /the fridge hums in B flat/);
  await page.waitForTimeout(1300); await page.screenshot({ path: `${SHOTS}/desktop-kept.png`, fullPage: true });
  await ctx.close();
});

await t('archive: calendar, search, filters and random rediscovery', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(URL0 + '/archive/');
  await page.waitForSelector('.cal-day');
  assert.ok(await page.locator('a.cal-day').count() >= 1);
  const title = await page.locator('.aomen').first().textContent();
  await page.locator('input[name=q]').fill(title.trim().split(' ').slice(-1)[0]);
  await page.waitForSelector('.result');
  assert.ok(await page.locator('.result').count() >= 1);
  await page.locator('select[name=kind]').selectOption('experiment');
  await page.locator('input[name=q]').fill('');
  assert.ok(await page.locator('.result-experiment').count() >= 1);
  assert.equal(await page.locator('.result-omen').count(), 0);
  await page.waitForTimeout(1300); await page.screenshot({ path: `${SHOTS}/desktop-archive.png`, fullPage: true });
  await Promise.all([page.waitForNavigation(), page.locator('[data-random="any"]').click()]);
  assert.match(page.url(), /\/(omen|experiment)\/[a-z0-9-]+\/$/);
  await page.close();
});

await t('keyboard: every control can be reached and used without a mouse', async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page.goto(URL0 + '/');
  await page.waitForSelector('#drift.is-live');
  const seen = new Set();
  for (let i = 0; i < 70; i++) {
    await page.keyboard.press('Tab');
    const tag = await page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName}.${a.className || ''}|${a.textContent.trim().slice(0, 30)}` : ''; });
    seen.add(tag);
  }
  const all = [...seen].join('\n');
  for (const want of ['Skip to the pages', 'SUMMARY', 'Keep', 'Mark as tried', 'Save image', 'Share image', 'Copy entry']) assert.ok(all.includes(want), `reached ${want}`);
  await page.locator('.omen-reflection summary').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.omen-reflection').evaluate((d) => d.open), true);
  await page.close();
});

await t('with JavaScript off, today\'s omen and experiment are still there', async () => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1200, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(URL0 + '/');
  assert.ok((await page.locator('.omen-passage').textContent()).length > 20);
  assert.ok((await page.locator('.exp-main p').textContent()).length > 20);
  assert.equal(await page.locator('.marks').first().isVisible(), false);
  await page.goto(URL0 + '/archive/');
  assert.ok(await page.locator('.arow').count() >= 1);
  await page.waitForTimeout(1300); await page.screenshot({ path: `${SHOTS}/nojs-today.png`, fullPage: true });
  await ctx.close();
});

await t('if the collection cannot load on a stale page, the built page stays and says so', async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.route('**/data/drift.json', (r) => r.abort());
  await page.addInitScript(() => { const D = Date; const shift = 3 * 86400000; globalThis.Date = class extends D { constructor(...a) { super(...(a.length ? a : [D.now() + shift])); } static now() { return D.now() + shift; } }; });
  await page.goto(URL0 + '/');
  await page.waitForSelector('.note.error');
  assert.ok(await page.locator('.omen').count() === 1);
  await ctx.close();
});

await t('a page built yesterday catches up to today in the browser', async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.addInitScript(() => { const D = Date; const shift = 86400000; globalThis.Date = class extends D { constructor(...a) { super(...(a.length ? a : [D.now() + shift])); } static now() { return D.now() + shift; } }; });
  const before = await (await browser.newPage()).goto(URL0 + '/').then((r) => r.text());
  const builtDay = /data-day="([\d-]+)"/.exec(before)[1];
  const builtTitle = /class="omen-title">(?:<a[^>]*>)?([^<]+)/.exec(before)[1];
  await page.goto(URL0 + '/');
  await page.waitForFunction((d) => document.querySelector('#drift.is-live') && document.getElementById('drift').dataset.day !== d, builtDay);
  const nowTitle = (await page.locator('.omen-title').textContent()).trim();
  assert.notEqual(nowTitle, builtTitle.trim());
  await ctx.close();
});

// ── Share cards: Save image, Share image ──
const pngSize = (buf) => ({ w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), png: buf.slice(1, 4).toString() === 'PNG' });
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const phone = (ua) => ({ userAgent: ua, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3, acceptDownloads: true });
// A share sheet stand-in that records what it was given (and can fail like Safari does).
const fakeShare = () => {
  window.__shares = [];
  navigator.canShare = (d) => !!(d && d.files && d.files.length && d.files.every((f) => f.type === 'image/png'));
  navigator.share = async (d) => {
    if (window.__shareFails) { const e = new Error('x'); e.name = window.__shareFails; window.__shareFails = null; throw e; }
    const f = d.files?.[0];
    window.__shares.push({ keys: Object.keys(d).sort(), name: f?.name, type: f?.type, size: f?.size, text: d.text, url: d.url, bytes: f ? Array.from(new Uint8Array(await f.arrayBuffer())) : null });
  };
};
const noShare = () => { delete Navigator.prototype.share; delete Navigator.prototype.canShare; };

await t('desktop: Save image downloads each card as a full-size 1080×1350 PNG named after the entry and day', async () => {
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errs = errorsOf(page);
  await page.goto(URL0 + '/');
  await page.waitForSelector('#drift.is-live');
  const day = await page.locator('#drift').getAttribute('data-day');
  for (const kind of ['omen', 'experiment']) {
    const art = page.locator(`article[data-kind="${kind}"]`);
    const id = await art.getAttribute('data-id');
    assert.equal((await art.locator('[data-card]').allTextContents()).map((s) => s.replace(/^\W+/, '').trim()).join(' | '), 'Save image | Share image | Copy entry');
    const [dl] = await Promise.all([page.waitForEvent('download'), art.locator('[data-card="save"]').click()]);
    assert.equal(dl.suggestedFilename(), `nola-drift-daily-${kind}-${id}-${day}.png`);
    const file = `${SHOTS}/card-${kind}.png`;
    await dl.saveAs(file);
    const size = pngSize(readFileSync(file));
    assert.ok(size.png && size.w === 1080 && size.h === 1350, JSON.stringify(size));
    assert.match(await art.locator('.share-status').textContent(), /Image saved/);
  }
  assert.deepEqual(errs.filter((e) => !/favicon/i.test(e)), []);
  await ctx.close();
});

await t('a past day’s card shows that day’s entry and date, not today’s', async () => {
  const ctx = await browser.newContext({ acceptDownloads: true });
  const page = await ctx.newPage();
  await page.goto(URL0 + '/day/2026-12-06/');
  await page.waitForSelector('#drift.is-live');
  const art = page.locator('article[data-kind="omen"]');
  const id = await art.getAttribute('data-id');
  const [dl] = await Promise.all([page.waitForEvent('download'), art.locator('[data-card="save"]').click()]);
  assert.equal(dl.suggestedFilename(), `nola-drift-daily-omen-${id}-2026-12-06.png`);
  const spec = await page.evaluate(async () => { const c = await import(document.querySelector('script[type=module]').src.replace(/app\.mjs.*/, 'card.mjs')); return c.readEntry(document.querySelector('article[data-kind=omen]'), 'https://daily.noladrift.com'); });
  assert.equal(spec.dateText, 'Sunday, December 6, 2026');
  assert.equal(spec.url, `https://daily.noladrift.com/omen/${id}/`);
  await ctx.close();
});

await t('iPhone: Save image opens the share sheet with only the PNG (so “Save Image” is offered), no download', async () => {
  const ctx = await browser.newContext(phone(IPHONE));
  const page = await ctx.newPage();
  await page.addInitScript(fakeShare);
  let downloads = 0; page.on('download', () => downloads++);
  await page.goto(URL0 + '/');
  await page.waitForSelector('#drift.is-live');
  const art = page.locator('article[data-kind="omen"]');
  const id = await art.getAttribute('data-id');
  await art.locator('[data-card="save"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/iphone-buttons.png` });
  await art.locator('[data-card="save"]').tap();
  await page.waitForFunction(() => window.__shares.length === 1);
  const s = (await page.evaluate(() => window.__shares))[0];
  assert.deepEqual(s.keys, ['files']);
  assert.equal(s.type, 'image/png');
  assert.ok(s.name.startsWith(`nola-drift-daily-omen-${id}-`));
  const buf = Buffer.from(s.bytes);
  const size = pngSize(buf);
  assert.ok(size.png && size.w === 1080 && size.h === 1350, JSON.stringify(size));
  writeFileSync(`${SHOTS}/iphone-saved.png`, buf);
  await page.waitForFunction(() => /Photos/.test(document.querySelector('article[data-kind=omen] .share-status').textContent));
  assert.equal(downloads, 0);
  // Cancelling the sheet says nothing and saves nothing.
  await page.evaluate(() => { window.__shareFails = 'AbortError'; });
  await art.locator('[data-card="save"]').tap();
  await page.waitForFunction(() => document.querySelector('article[data-kind=omen] .share-status').textContent === '');
  assert.equal(downloads, 0);
  await ctx.close();
});

await t('iPhone: if Safari refuses the sheet because the image took a moment, a second tap opens it', async () => {
  const ctx = await browser.newContext(phone(IPHONE));
  const page = await ctx.newPage();
  await page.addInitScript(() => { window.IntersectionObserver = undefined; }); // no early drawing
  await page.addInitScript(fakeShare);
  await page.goto(URL0 + '/');
  await page.waitForSelector('#drift.is-live');
  await page.evaluate(() => { window.__shareFails = 'NotAllowedError'; });
  const btn = page.locator('article[data-kind="experiment"] [data-card="save"]');
  await btn.evaluate((b) => b.click()); // a click with no hover/touch first, so the card is drawn only now
  await page.waitForFunction(() => /Tap “Save image” again/.test(document.querySelector('article[data-kind=experiment] .share-status').textContent));
  await btn.tap();
  await page.waitForFunction(() => window.__shares.length === 1);
  await ctx.close();
});

await t('iPhone without file sharing: the card is shown to press and hold, with a PNG download link', async () => {
  const ctx = await browser.newContext(phone(IPHONE));
  const page = await ctx.newPage();
  await page.addInitScript(noShare);
  await page.goto(URL0 + '/');
  await page.waitForSelector('#drift.is-live');
  const art = page.locator('article[data-kind="omen"]');
  await art.locator('[data-card="save"]').tap();
  const img = art.locator('.share-hold img');
  await img.waitFor();
  assert.match(await art.locator('.share-hold figcaption').textContent(), /Press and hold.*Save to Photos/);
  assert.deepEqual(await img.evaluate((i) => [i.naturalWidth, i.naturalHeight]), [1080, 1350]);
  assert.match(await art.locator('.share-hold a').getAttribute('download'), /^nola-drift-daily-omen-.+\.png$/);
  await page.waitForTimeout(400);
  await art.screenshot({ path: `${SHOTS}/iphone-hold-to-save.png` });
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(over <= 1, `overflows by ${over}px`);
  await ctx.close();
});

await t('Android: Save image downloads the PNG straight away and says where to find it', async () => {
  const ctx = await browser.newContext(phone(ANDROID));
  const page = await ctx.newPage();
  await page.addInitScript(fakeShare);
  await page.goto(URL0 + '/');
  await page.waitForSelector('#drift.is-live');
  const art = page.locator('article[data-kind="experiment"]');
  const id = await art.getAttribute('data-id');
  const [dl] = await Promise.all([page.waitForEvent('download'), art.locator('[data-card="save"]').tap()]);
  assert.ok(dl.suggestedFilename().startsWith(`nola-drift-daily-experiment-${id}-`));
  const file = `${SHOTS}/android-saved.png`;
  await dl.saveAs(file);
  const size = pngSize(readFileSync(file));
  assert.ok(size.png && size.w === 1080 && size.h === 1350);
  assert.match(await art.locator('.share-status').textContent(), /Downloads.*Gallery/);
  assert.equal(await page.evaluate(() => window.__shares.length), 0);
  await ctx.close();
});

await t('repeated taps: five quick taps on Save image make one download', async () => {
  const ctx = await browser.newContext({ acceptDownloads: true });
  const page = await ctx.newPage();
  let downloads = 0; page.on('download', () => downloads++);
  await page.goto(URL0 + '/');
  await page.waitForSelector('#drift.is-live');
  await page.locator('article[data-kind="omen"] [data-card="save"]').evaluate((b) => { for (let i = 0; i < 5; i++) b.click(); });
  await page.waitForTimeout(2500);
  assert.equal(downloads, 1);
  await ctx.close();
});

await t('Share image: the share sheet gets the PNG and the entry’s link', async () => {
  const page = await browser.newPage();
  await page.addInitScript(fakeShare);
  await page.goto(URL0 + '/');
  await page.waitForSelector('#drift.is-live');
  const art = page.locator('article[data-kind="experiment"]');
  const id = await art.getAttribute('data-id');
  await art.locator('[data-card="share"]').click();
  await page.waitForFunction(() => window.__shares.length);
  const s = (await page.evaluate(() => window.__shares))[0];
  assert.equal(s.type, 'image/png');
  assert.ok(s.size > 20000);
  assert.ok(s.name.startsWith(`nola-drift-daily-experiment-${id}-`));
  assert.ok(s.text.includes(`/experiment/${id}/`));
  assert.match(await art.locator('.share-status').textContent(), /Shared/);
  await page.close();
});

await t('Share image without any sharing: copies the link (no surprise download)', async () => {
  const ctx = await browser.newContext({ acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  await page.addInitScript(noShare);
  let downloads = 0; page.on('download', () => downloads++);
  await page.goto(URL0 + '/');
  await page.waitForSelector('#drift.is-live');
  const art = page.locator('article[data-kind="omen"]');
  const id = await art.getAttribute('data-id');
  await art.locator('[data-card="share"]').click();
  await page.waitForFunction(() => /link was copied/.test(document.querySelector('article[data-kind=omen] .share-status').textContent));
  assert.ok((await page.evaluate(() => navigator.clipboard.readText())).endsWith(`/omen/${id}/`));
  assert.equal(downloads, 0);
  await ctx.close();
});

await t('slow fonts: the image still arrives, with a “still preparing” note while it waits', async () => {
  const ctx = await browser.newContext({ acceptDownloads: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => { window.IntersectionObserver = undefined; });
  await page.route(/\.woff$/, async (r) => { await new Promise((res) => setTimeout(res, 3500)); r.continue(); });
  await page.goto(URL0 + '/', { waitUntil: 'commit' });
  await page.waitForSelector('#drift.is-live');
  const art = page.locator('article[data-kind="omen"]');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), art.locator('[data-card="save"]').evaluate((b) => b.click())]);
  assert.ok(dl.suggestedFilename().endsWith('.png'));
  await ctx.close();
});

await t('copy entry: title, kind, every part and the entry’s own link', async () => {
  const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  await page.goto(URL0 + '/');
  await page.waitForSelector('#drift.is-live');
  const art = page.locator('article[data-kind="experiment"]');
  const id = await art.getAttribute('data-id');
  await art.locator('[data-card="copy"]').click();
  await page.waitForFunction(() => /Copied/.test(document.querySelector('article[data-kind=experiment] .share-status').textContent));
  const text = await page.evaluate(() => navigator.clipboard.readText());
  const title = (await art.locator('.exp-title').textContent()).trim();
  for (const want of [title, 'The Daily Experiment', 'Materials:', 'Challenge:', 'Discovery:', `/experiment/${id}/`]) assert.ok(text.includes(want), want);
  await ctx.close();
});

await t('copy entry when the clipboard is refused: the text is offered to select by hand', async () => {
  const page = await browser.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) } });
    document.execCommand = () => false;
  });
  await page.goto(URL0 + '/');
  await page.waitForSelector('#drift.is-live');
  await page.locator('article[data-kind="omen"] [data-card="copy"]').click();
  const ta = page.locator('article[data-kind="omen"] .share-status textarea');
  await ta.waitFor();
  assert.ok((await ta.inputValue()).includes('The Daily Omen'));
  await page.close();
});

await t('cards handle long titles, long text and special characters without leaving the frame', async () => {
  const page = await browser.newPage();
  await page.goto(URL0 + '/');
  await page.waitForSelector('#drift.is-live');
  const out = await page.evaluate(async () => {
    const dir = document.querySelector('script[type=module]').src.replace(/app\.mjs.*/, '');
    const r = await import(dir + 'render.mjs'); const c = await import(dir + 'card.mjs');
    const ctx = { href: () => '#', state: {} };
    const o = { id: 'test-é', title: 'The Café of Half-Remembered Things, Where “Nothing” Is Ever Quite Finished — Or Lost', theme: 'grief', tags: [],
      omen: 'Léa’s candle — “still burning” — at 3 a.m. & after; ' + 'the wax remembers every hand that ever shielded it from the draught. '.repeat(6),
      reflection: 'r', invitation: 'Sit with it. Don’t explain it to anyone; let “enough” be enough.' };
    const host = document.createElement('div'); host.innerHTML = r.omenCard(o, ctx, { date: '2026-12-10' }); document.body.append(host);
    const spec = c.readEntry(host.firstElementChild, 'https://daily.noladrift.com');
    const blob = await c.drawCard(spec);
    const url = await new Promise((res) => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(blob); });
    // measure with the real fonts
    const cv = document.createElement('canvas').getContext('2d');
    const plan = c.fitCard(spec, (t, f) => { cv.font = `${f.style === 'italic' ? 'italic ' : ''}${f.size}px "IM Fell", Georgia, serif`; return cv.measureText(t).width; });
    host.remove();
    return { url, title: spec.title, excerpt: plan.excerpt, titleLines: plan.title.lines.length, bottom: plan.bodyTop + plan.body.lines.length * plan.body.lh + (plan.second ? 102 + plan.second.lines.length * plan.second.lh : 0), limit: c.BOX.bottom };
  });
  writeFileSync(`${SHOTS}/card-long-special.png`, Buffer.from(out.url.split(',')[1], 'base64'));
  assert.ok(out.title.includes('“Nothing”') && out.title.includes('Café'));
  assert.ok(out.titleLines <= 3 && out.bottom <= out.limit, JSON.stringify(out, (k, v) => (k === 'url' ? undefined : v)));
  await page.close();
});

await t('with the real fonts, all 1,998 entries fit their cards whole (no excerpts, nothing past the frame)', async () => {
  const page = await browser.newPage();
  await page.goto(URL0 + '/');
  await page.waitForSelector('#drift.is-live');
  const bad = await page.evaluate(async () => {
    const dir = document.querySelector('script[type=module]').src.replace(/app\.mjs.*/, '');
    const c = await import(dir + 'card.mjs');
    await document.fonts.load('74px "IM Fell"'); await document.fonts.load('italic 40px "IM Fell"');
    const d = await (await fetch(document.getElementById('drift').dataset.base + '/data/drift.json')).json();
    const cv = document.createElement('canvas').getContext('2d');
    const measure = (t, f) => { cv.font = `${f.style === 'italic' ? 'italic ' : ''}${f.size}px "IM Fell", Georgia, serif`; return cv.measureText(t).width; };
    const out = [];
    for (const [key, kind] of [['omens', 'omen'], ['experiments', 'experiment']])
      for (const e of d[key].entries) {
        const p = c.fitCard({ kind, title: e.title, main: kind === 'omen' ? e.omen : e.experiment, second: { label: 'x', text: kind === 'omen' ? e.invitation : e.challenge } }, measure);
        const bottom = p.bodyTop + p.body.lines.length * p.body.lh + (p.second ? 102 + p.second.lines.length * p.second.lh : 0);
        if (p.excerpt || bottom > c.BOX.bottom || p.title.lines.length > 3) out.push(e.id);
      }
    return out;
  });
  assert.deepEqual(bad, []);
  await page.close();
});

await t('if browser storage is refused, marks still work for the visit and the page says so plainly', async () => {
  const page = await browser.newPage();
  await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied'); } }); });
  const errs = errorsOf(page);
  await page.goto(URL0 + '/');
  await page.waitForSelector('#drift.is-live');
  await page.locator('.exp [data-done]').click();
  assert.equal(await page.locator('.exp [data-done]').getAttribute('aria-pressed'), 'true');
  await page.waitForSelector('text=last only until you close the page');
  assert.deepEqual(errs.filter((e) => !/favicon/i.test(e)), []);
  await page.close();
});

await t('a returning visitor (tab left open overnight) sees the new day as soon as the tab is back in view', async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date() });
  await page.goto(URL0 + '/');
  await page.waitForSelector('#drift.is-live');
  const day0 = await page.locator('#drift').getAttribute('data-day');
  const title0 = (await page.locator('.omen-title').textContent()).trim();
  await page.clock.pauseAt(new Date(Date.now() + 86400000)); // the next day, without the 30-second timer firing
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction((d) => document.getElementById('drift').dataset.day !== d, day0);
  const day1 = await page.locator('#drift').getAttribute('data-day');
  assert.equal((new Date(day1) - new Date(day0)) / 86400000, 1);
  assert.notEqual((await page.locator('.omen-title').textContent()).trim(), title0);
  await ctx.close();
});

await t('with JavaScript off: no warning banner, no dead buttons, Kept explains itself, archive links work', async () => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto(URL0 + '/');
  assert.equal(await page.locator('noscript').count(), 0);
  assert.doesNotMatch(await page.locator('body').innerText(), /Turn on JavaScript/i);
  assert.equal(await page.locator('[data-card]:visible').count(), 0);
  await page.goto(URL0 + '/kept/');
  assert.ok(await page.locator('.nojs-only').isVisible());
  assert.equal(await page.locator('[data-export]:visible').count(), 0);
  await page.goto(URL0 + '/archive/');
  const href = await page.locator('.aomen').first().getAttribute('href');
  await page.goto(new URL(href, URL0 + '/').href);
  assert.ok((await page.locator('.omen-passage').textContent()).length > 20);
  await ctx.close();
});

await browser.close();
console.log(`\n✓ ${passed} browser checks passed · screenshots in ${SHOTS}`);
