// Real-browser checks (needs Playwright and a Chrome; not part of the deploy).
//   node scripts/browser-test.mjs [http://localhost:8080] [screenshot-folder]
// Serves nothing itself: run `npm run preview` (or any static server on dist/) first.
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { mkdirSync } from 'node:fs';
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
  assert.deepEqual(errs.filter((e) => !/favicon|service worker|serviceWorker/i.test(e)), []);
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
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const tag = await page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName}.${a.className || ''}|${a.textContent.trim().slice(0, 30)}` : ''; });
    seen.add(tag);
  }
  const all = [...seen].join('\n');
  for (const want of ['Skip to the pages', 'SUMMARY', 'Keep', 'Mark as tried', 'Share']) assert.ok(all.includes(want), `reached ${want}`);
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

await t('the single offline file opens from disk with no network and turns its pages', async () => {
  const ctx = await browser.newContext({ offline: true, viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errs = errorsOf(page);
  const file = pathToFileURL(new URL('../dist/download/the-daily-drift.html', import.meta.url).pathname).href;
  await page.goto(file);
  await page.waitForSelector('#drift.is-live');
  assert.equal(await page.locator('.omen').count(), 1);
  await page.locator('nav a[data-nav=archive]').click();
  await page.waitForSelector('.cal-day');
  await page.locator('.aomen').first().click();
  await page.waitForSelector('.view-omen .omen');
  await page.locator('.omen [data-fav]').click();
  await page.locator('nav a[data-nav=saved]').click();
  await page.waitForSelector('.view-saved li');
  await page.locator('nav a[data-nav=about]').click();
  await page.waitForSelector('.view-about');
  await page.goto(file + '#/day/2026-12-05/');
  await page.waitForSelector('.view-day .omen');
  await page.goto(file + '#/omen/not-a-real-one/');
  await page.waitForSelector('.sealed');
  await page.goto(file);
  await page.waitForTimeout(1300); await page.screenshot({ path: `${SHOTS}/offline-file.png`, fullPage: true });
  assert.deepEqual(errs, []);
  await ctx.close();
});

await t('the website works offline once visited (service worker)', async () => {
  if (!URL0.startsWith('https:')) { console.log('    (skipped: the service worker only registers over https)'); return; }
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(URL0 + '/');
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 20000 }).catch(() => page.reload());
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 });
  await ctx.setOffline(true);
  await page.goto(URL0 + '/archive/');
  await page.waitForSelector('.cal-day');
  await page.goto(URL0 + '/about/');
  await page.waitForSelector('#drift.is-live');
  await ctx.close();
});

await browser.close();
console.log(`\n✓ ${passed} browser checks passed · screenshots in ${SHOTS}`);
