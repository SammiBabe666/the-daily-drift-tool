# The Daily Drift

One omen and one experiment every day, from **Nola Drift**.
Live at **https://daily.noladrift.com/** · linked from [noladrift.com](https://noladrift.com/).
The old address, https://sammibabe666.github.io/the-daily-drift-tool/, forwards there (GitHub does this for every page once the custom domain is set).

**Domain setup** (same as the FX Mic Hub's `fx.noladrift.com`): Squarespace DNS has a custom record `CNAME daily → sammibabe666.github.io`, and this repository's Settings → Pages → Custom domain is `daily.noladrift.com` with Enforce HTTPS ticked. The publishing workflow reads those settings, so canonical links and the sitemap follow the domain with no code change.

- **The Daily Omen** — 999 original passages, each with a reflection and an invitation.
- **The Daily Experiment** — 999 creative experiments for music, sound, writing, drawing and noticing, each with materials, a challenge and a discovery.

It's a plain static website: no accounts, no tracking, no server. Every page is built ahead of time, so it still reads with JavaScript turned off. Every omen and experiment can be saved as an image to a phone's Photos / Gallery (or a computer's Downloads), shared as an image, or copied as text with its own link.

## Where things live

| What | Where |
| --- | --- |
| Omens | `content/omens/*.md` (read in file order) |
| Experiments | `content/experiments/*.md` (read in file order) |
| Start dates, collection settings | `src/content.mjs` (`COLLECTIONS`) |
| Themes, categories, difficulty, needs | `site/js/taxonomy.mjs` |
| Date and rotation logic (shared by the build and the browser) | `site/js/core.mjs` |
| Page templates | `site/js/render.mjs` |
| Share cards (drawing, text fitting, copy text) | `site/js/card.mjs` |
| Browser behaviour (keep, notes, sharing, search, calendar, turning the day) | `site/js/app.mjs` |
| Look | `site/css/drift.css`, `site/fonts/` |
| Build | `src/build.mjs` → `dist/` |
| Checks | `scripts/` |
| Publishing | `.github/workflows/deploy.yml` |

## Writing or editing an entry

Each entry is a block in a markdown file:

```md
## The Lotus in the Swamp
theme: growth | tags: mud, resilience
Omen: The flower opens above water so dark…
Reflection: …
Invitation: …
```

```md
## The Collaborative Map
category: Visual Experiments | difficulty: Curious | needs: everyday | tags: collaboration
Experiment: …
Materials: …
Challenge: …
Discovery: …
```

- The link (slug) comes from the title. To keep an old link after renaming, add a line `slug: the-old-slug`.
- Fields can run over several lines; just keep writing on the next line.
- **Don't reorder or delete entries that have already appeared** — the order is the calendar. Fix wording in place. New entries go at the end of the last file.
- Run `npm run validate` after any change. It checks every field, the counts (exactly 999 each), duplicate titles and links, near-duplicate wording, entry numbers, placeholders, and safety rules for experiments (no mains electricity, soldering, opening devices, audio feedback, loud volume, open flame, magnets near gear, or copying other people's work; Teenage Engineering gear only ever optional).
- `npm run audit` writes `AUDIT.md`: theme and category balance, repeated openings and phrases, the most similar pairs.

## How the days turn

**Time-zone policy (one rule, used everywhere):** the Daily Drift's day is the calendar date in **Eastern time (America/New_York)**, and it turns at midnight Eastern, including through daylight-saving changes. Someone in Tokyo and someone in Los Angeles see the same pair on the same calendar day. The visitor's own time zone and UTC are never used to pick the day.

- `siteToday()` in `site/js/core.mjs` is the only place "today" is worked out. The build, the browser and the tests all call it; nothing else reads the clock to choose a day. (The noladrift.com home page shows no Daily Drift date of its own; it links here.)
- Each collection has a start date (both `2026-12-05`). Day *n* after the start shows entry *n mod 999*, so each collection shows all 999 entries once before any repeats, then begins again in the same order. The two collections turn independently and could be given different start dates or lengths.
- Past days stay open in the archive. Future days are sealed: their pages say "not yet", and the build only makes pages for entries that have already appeared.
- Nothing about the day is ever stored in the browser. Kept pages, tries and notes are stored; the day is always worked out fresh from the clock.

**Keeping the pre-built pages current.** Every page carries the day it was built for (`data-day`). The browser redraws the page for today whenever that differs: when the page opens, when a tab comes back into view or is restored from the back/forward cache, and every 30 seconds while it is open (so it turns at midnight on its own). Without JavaScript the built page is what people see, so the build has to be on time: the publishing workflow runs **every hour** and only publishes when the live site's `data/built.json` is not yet today's date. GitHub regularly starts scheduled runs hours late (in December 2026 the old once-a-night runs began 11–15 hours late), so a single nightly run is not enough.

**The December 2026 date report.** A Daily Drift page showed *Monday, December 7, 2026* on Thursday, December 10. That wording matches the first Daily Drift on noladrift.com, whose pages were last built on the evening of 7 December (Eastern) with the date written in, and whose note for visitors without JavaScript read "You are reading the pages prepared for …". Such a page is only as current as its last build; a reader that doesn't run JavaScript, or a tab restored from memory, never catches up. The current site fixes each link in that chain: hourly publishing, a catch-up whenever a page comes back into view, no stored day, and no build-date note. `npm run test-dates` includes a regression test for 10 December 2026.

## Finding past entries

- `/day/YYYY-MM-DD/` — the pair from any day since the start.
- `/omen/<slug>/` and `/experiment/<slug>/` — a single entry, with every date it surfaced.
- `/archive/` — month calendar, search, filters (type, theme, category, materials, kept) and a random rediscovery button. Without JavaScript it's a plain list by month.

## Kept, tried and notes

Stored only in the visitor's own browser (`localStorage`, key `daily-drift-v1`). Nothing is sent anywhere. The Kept page can save notes to a file and bring them back in another browser. If the browser refuses storage (private modes, strict settings), marks and notes still work for the visit and the page says, once, that they last only until the tab closes. Without JavaScript the Keep/Tried/Note/Share buttons are not shown at all (rather than shown and broken), and the Kept page explains that it needs JavaScript and points to the archive.

## Share cards

Every omen and experiment has three buttons:

- **Save image** — draws the 1080 × 1350 PNG of the entry and saves it the most direct way the device allows:
  - **iPhone / iPad (Safari, Chrome and others):** opens the iOS share sheet with just the image (Web Share API with a file, checked with `navigator.canShare()` first), where **Save Image** puts it in Photos. A website can't write to Photos by itself; the visitor's tap in that sheet does it. If the card took a moment to draw and Safari refuses the sheet (it only allows it during a tap), the page says the image is ready and the next tap opens it. Where the sheet can't take files, the card is shown on the page to press and hold (**Save to Photos**), with a PNG download link too.
  - **Android:** a straight PNG download. It lands in Downloads, which Google Photos / Gallery shows under its Downloads folder. **Share image** offers the share sheet as well.
  - **Computers:** an ordinary download at full size.
- **Share image** — opens the share sheet with the image and the entry's link. Where a browser can share links but not images, it shares the link; where it can't share at all, it copies the link (or shows it to copy by hand) and says so.
- **Copy entry** — copies the title, kind, date, every part of the entry and its permanent link (`/omen/<slug>/` or `/experiment/<slug>/`). If the clipboard is refused, the text is shown ready to select.
- File names: `nola-drift-daily-<omen|experiment>-<slug>-<YYYY-MM-DD>.png`, ASCII letters, digits and hyphens only.
- Cards are drawn ahead of time (when the buttons scroll into view, or a finger or cursor reaches them) so the sheet opens within the tap. While one image action runs, both image buttons on that entry wait, so repeated taps make one download or one sheet.

The card is drawn in the browser from the entry on the page (its `<article>`), so it is always the entry being read, with the day it is shown for (a past day's page gives that day's date; an entry's own page gives the latest day it surfaced). No images are stored and nothing new is downloaded: it uses the site's own fonts, moth and theme sigils. `fitCard()` sizes the type to fit: the title steps down from 74px, the passage from 46px, the invitation/challenge is dropped before the passage gets small, and only something far longer than any current entry would be cut to an excerpt. All 1,998 entries fit whole (checked by `scripts/browser-test.mjs` with the real fonts). Entry numbers are deliberately not shown on the site, so they are not on the cards either.

## Running it

Needs Node 18 or later; no packages to install.

```sh
npm run validate      # check the collections
npm run test-dates    # rotation, time zones, leap years, sealing, rendering
npm run build         # build dist/ for today
npm run check         # check the built site
npm run preview       # build and serve on http://localhost:8080
```

`DAILY_DATE=2027-03-14 npm run build` builds as if it were that day. `BASE_PATH` and `SITE_URL` set the sub-folder and public address (the publishing workflow fills these in).

`node scripts/browser-test.mjs [url]` runs browser checks (desktop, mobile, keeping and notes, archive, keyboard, share cards, copying, storage refused, a tab returning on a new day, no-JavaScript, failure handling) with Playwright, against `npm run preview` or the live site. It saves screenshots and sample cards to `/tmp/drift-shots`.

## Publishing

Pushing to `main` builds, checks and publishes to GitHub Pages. An hourly scheduled run publishes the new day's pages as soon as it can after midnight Eastern, and does nothing when today's pages are already live.

## Google Tag Manager (required)

Every page must include the Nola Drift Google Tag Manager container `GTM-NVW5WT8J`, the same one used on noladrift.com and the FX Mic Hub. No new page is published without it. It is installed once, in `src/build.mjs` (`GTM_HEAD` in `<head>`, `GTM_BODY` right after `<body>`), and every page comes from `html()`, so new pages inherit it. `npm test` fails if any built page is missing it, has it twice, or carries another tag. Never add a second copy, another container or a direct Google Analytics tag.

**Consent.** The page template also adds the Nola Drift consent defaults before GTM (Google Consent Mode v2: denied in the EU/EEA, UK and Switzerland until the visitor chooses, granted elsewhere) and loads the privacy-choices banner, `site/js/consent.js`. That file is a copy of noladrift.com's `public/js/consent.js`, so keep them identical. The choice is shared across every `.noladrift.com` site.
