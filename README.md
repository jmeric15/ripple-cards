# Ripple

A personal flashcard app for iPhone: an installable, offline web app with spaced repetition and
short daily games. Card files are imported on the phone and stored only there, never in this repo.

Live: https://jmeric15.github.io/ripple-cards/

## Card data stays out of git

`.gitignore` blocks `*.csv`, `*.tsv`, `*.txt` and `*.ripple.json` backups. Don't force-add them:
the repo is public.

## Development

Needs Node 24 (`nvm use` reads `.nvmrc`).

```sh
npm ci            # install
npm run dev       # local server at http://localhost:5173/ripple-cards/
npm test          # unit tests (Vitest)
npm run lint      # ESLint + Prettier check
npm run format    # apply Prettier
npm run build     # type-check and build to dist/
npm run preview   # serve dist/ at http://localhost:4173/ripple-cards/
```

TypeScript is pinned to 6.0 because typescript-eslint 8 doesn't support TypeScript 7 yet.

## Design system

Every colour, type size, spacing, radius and motion timing lives in `src/design/tokens.ts`, for
light and dark mode. A Vite plugin (`src/design/themePlugin.ts`) writes them into `index.html` as
CSS variables and as the theme-color tags, and the web manifest reads the same palette, so a
colour change is a one-file edit (`public/icon.svg` is the one exception: an SVG file can't read
the tokens). `src/design/tokens.test.ts` checks every text and graphic colour pair against the
WCAG contrast minimums in both modes.

Type uses `ui-rounded`, which is SF Pro Rounded on iPhone, so there is no web font to download.
Animations stop when the phone's Reduce Motion setting is on.

## Today

The first time Ripple opens each day (local midnight to midnight), it fixes that day's queue:
every card due today, then up to the day's number of new cards (10 unless changed in Settings)
in import order (none on a day with a big review backlog). Cards imported later that day wait
until tomorrow, so a finished checklist stays finished; the one exception is a first import into
an empty app, which gets today's new cards.

The checklist splits the queue into rounds of up to 8 cards (sizes within one of each other: 9
cards make 5 + 4), started in any order. Rounds take turns between three games, and the first round's
game changes from one day to the next; each row names its game.

- **Multiple choice** (when the deck has at least 4 different backs): pick the back from 4 options,
  the other 3 taken from other cards. A wrong pick counts as "didn't know", and a right pick after
  more than 10 seconds (time with the app in the background counts) as known but hard. With fewer
  backs, these rounds are flip cards: "Knew it" and "Didn't know".
- **Typing**: type the back. Case, accents, punctuation and spaces are ignored ("x ray" matches
  "x-ray"), unless Settings says accents must match. й always counts as its own letter (as in
  Russian); ё matches е unless accents must match. In an answer of 5 or more letters, one slip (a missing, extra, wrong or swapped letter)
  counts as known but hard; anything else that doesn't match counts as "didn't know".
- **Matching pairs**: tap a word, then its match, on boards of 4–5 pairs (topped up with cards
  already done, which don't count). A card's first try counts and is saved at once; a missed card
  comes back at the end as a flip card. The last card on a board that still counts could be found
  by elimination, so it is asked as a flip card instead. A round of fewer than 4 cards plays the first game instead.

Answers set each card's next review date; only the first answer of the day counts. A missed card is asked once
more at the end of its round, without changing its schedule. A round whose cards are all archived
drops off the list, and the rounds after it are renumbered. Left open, the app moves to the new day at midnight, or when
it comes back to the foreground.

A streak under the progress ring counts the days in a row with the checklist finished. Today
counts once it's finished. A day you didn't open counts only if nothing was due or new that day.

Finishing the round that completes the day sets off confetti and a hop from Pip, plus a short buzz
where the browser can vibrate (Chrome on Android; iPhone Safari can't). With Reduce Motion on there
is no confetti, hop or buzz.

**Stats** (from Today) shows the streak and how many answers were right over the last 30 days.
Slow and one-slip answers count as right. It also counts cards by state: new, learning (an
interval under 21 days) or mature (21 days or more). Below that are the reviews due on each of
the next 7 days, and a heatmap of answers per day over the last 12 weeks.

## Settings

**Settings** on Today sets how many new cards join each day's queue (0–50, default 10) and
whether accents must match in typed answers (default off). A new count applies when the next
day's queue is set; today's stays as it is. Settings are kept on this phone only: a backup doesn't
include them, and a restore keeps the phone's own.

## Backup

iOS can clear a web app's data, so save a backup now and then: **Backup** on Today, then
**Save a backup**. On iPhone this opens the share sheet (choose Save to Files); browsers that
can't share the file download it instead. The file (`ripple-backup-<date>.ripple.json`) holds
every card, day and answer. After 14 days without a backup, Today shows a reminder.

To restore, open **Backup** (or **Restore a backup** on an empty Today) in the installed app and
choose **Restore from a backup**. Ripple checks the file, shows what it holds next to what the
phone holds now, and replaces everything only after you tap **Replace everything**.

## Offline and updates

Ripple is an installable web app. On the first visit a service worker caches every file of the
app, so it opens with no connection; `npm run build` fails if any built file is missing from that
cache (`scripts/check-dist.mjs`). The icons are generated at build time from `public/icon.svg`.

When a new version is deployed, the app shows "Update available" with a Reload button. It checks
for a new version each time it comes back to the foreground.

The installed app keeps its own storage, separate from the browser's: cards imported or restored
in a browser tab stay in that tab's browser, which says so above the file picker, and are not
visible in the installed app.

### Install on iPhone and test offline

1. In Safari, open https://jmeric15.github.io/ripple-cards/ (this exact address).
2. Tap Share → Add to Home Screen → Add.
3. Open Ripple from the Home Screen while online and wait for "Ready to work offline".
4. Force-quit it, turn on airplane mode, and open it again: it should load.

### Check offline locally

`npm run build && npm run preview`, open http://localhost:4173/ripple-cards/ in Chrome, then stop
the preview server and reload: the page still loads from the service worker.

## Deployment

Every push to `main` runs `.github/workflows/deploy.yml`: lint, test, build, then publish `dist/`
to GitHub Pages. Pull requests run the same checks in `ci.yml` without deploying.
