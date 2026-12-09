# The Daily Drift

One omen and one experiment every day, from **Nola Drift**.
Live at **https://daily.noladrift.com/** · linked from [noladrift.com](https://noladrift.com/).
The old address, https://sammibabe666.github.io/the-daily-drift-tool/, forwards there (GitHub does this for every page once the custom domain is set).

**Domain setup** (same as the FX Mic Hub's `fx.noladrift.com`): Squarespace DNS has a custom record `CNAME daily → sammibabe666.github.io`, and this repository's Settings → Pages → Custom domain is `daily.noladrift.com` with Enforce HTTPS ticked. The publishing workflow reads those settings, so canonical links and the sitemap follow the domain with no code change.

- **The Daily Omen** — 999 original passages, each with a reflection and an invitation.
- **The Daily Experiment** — 999 creative experiments for music, sound, writing, drawing and noticing, each with materials, a challenge and a discovery.

It's a plain static website: no accounts, no tracking, no server. Every page is built ahead of time, so it still reads with JavaScript turned off.

## Where things live

| What | Where |
| --- | --- |
| Omens | `content/omens/*.md` (read in file order) |
| Experiments | `content/experiments/*.md` (read in file order) |
| Start dates, collection settings | `src/content.mjs` (`COLLECTIONS`) |
| Themes, categories, difficulty, needs | `site/js/taxonomy.mjs` |
| Date and rotation logic (shared by the build and the browser) | `site/js/core.mjs` |
| Page templates | `site/js/render.mjs` |
| Browser behaviour (keep, notes, search, calendar) | `site/js/app.mjs` |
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

- **One clock for everyone:** the day changes at midnight **Eastern time (America/New_York)**, including through daylight-saving changes. Someone in Tokyo and someone in Los Angeles see the same pair on the same calendar day.
- Each collection has a start date (both `2026-12-05`). Day *n* after the start shows entry *n mod 999*, so each collection shows all 999 entries once before any repeats, then begins again in the same order. The two collections turn independently and could be given different start dates or lengths.
- Past days stay open in the archive. Future days are sealed: their pages say "not yet", and the build only makes pages for entries that have already appeared.
- If a page was built yesterday and opened today, the browser fetches the collection and redraws today's pair, so a late nightly build never shows a stale day.

## Finding past entries

- `/day/YYYY-MM-DD/` — the pair from any day since the start.
- `/omen/<slug>/` and `/experiment/<slug>/` — a single entry, with every date it surfaced.
- `/archive/` — month calendar, search, filters (type, theme, category, materials, kept) and a random rediscovery button. Without JavaScript it's a plain list by month.

## Kept, tried and notes

Stored only in the visitor's own browser (`localStorage`, key `daily-drift-v1`). Nothing is sent anywhere. The Kept page can save notes to a file and bring them back in another browser.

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

`node scripts/browser-test.mjs [url]` runs browser checks (desktop, mobile, keeping and notes, archive, keyboard, no-JavaScript, failure handling) with Playwright, against `npm run preview` or the live site.

## Publishing

Pushing to `main` builds, checks and publishes to GitHub Pages. A nightly run just after midnight Eastern time rebuilds so the pre-made pages match the new day.
