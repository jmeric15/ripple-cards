import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { decls, parse, splitReducedMotion, values, type Rule } from '../design/testReading';
import type { OwnPace } from '../schedule/pace';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, props, shown, stripVisuallyHidden, voiced } from './fixtures';
import { estimateMinutes, stageSeconds } from './rounds';
import { practiceStages } from './session';
import { byClass, iconOf } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, M16 16.2 "Keep going tiles", plan v3 Steps 1–2 (rounds.ts, TodayScreen.tsx, app.css,
// base.css). Sources:
// - design ripple-m13-16-design.md:73-76 "Keep going (after the day is done): Tiles, each with
//   what it does and how long: … **Learn 5 more words** (counts), **Practise weak words** (saves
//   nothing)"; :49 "Keep going offers 5 more".
// - milestone plan ripple-m13-16-plan.md:159-160 "Tiles with what each does and how long: Learn 5
//   more words (counts; new-word block 10 → 5), Practise weak words (saves nothing)"; :150 "new
//   words keep the default".
// - plan v3 (plan.md) :19-30 the card after the change; Step 1 :35-49 (LEARN_MORE_SIZE 5,
//   PRACTICE_SIZE 10, the Learn tile's seconds = words × SECONDS.new, practiceSeconds over
//   practiceStages at the pace of the game each stage plays, estimateMinutes = ceil(s / 60));
//   Step 2 :54-81 (markup, classes, hidden separators, CSS); "Tests the acceptance agent should
//   cover" :134-145, whose worked numbers are the expected values here.
// Today's guesses (SECONDS, schedule/pace.ts:9-17): multiple choice 8 s, Typing 15 s, new word 20 s.
// Tiles are found by `.keep-going__tile-name` and minutes read from `.keep-going__tile-time` (plan
// :108-110), so a change to the what-lines' copy (A7, unverified) touches no test here.

// --- fixtures ----------------------------------------------------------------------------------
const DAY = '2026-03-10';
const OLD = Date.UTC(2025, 0, 1); // long before DAY: overdue
const LATER = Date.UTC(2026, 2, 20); // after DAY: not overdue, so nothing waits to catch up
const pad = (i: number) => String(i).padStart(2, '0');
const card = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const sched = (due: number, stability: number): Schedule => ({
  ...{ due, lastReview: OLD, stability },
  ...{ difficulty: 5, reps: 3, lapses: 0 },
});
/** `n` reviewed words (w00 weakest), due after today: Practise's candidates. */
const weakWords = (n: number) =>
  Array.from({ length: n }, (_, i) => card(`w${pad(i)}`, { schedule: sched(LATER, i + 1) }));
/** `n` words never answered and in no list (n00 first in import order): Learn's candidates. */
const newWords = (n: number) =>
  Array.from({ length: n }, (_, i) => card(`n${pad(i)}`, { createdAt: 10 + i }));
/** `n` reviewed words due long ago, outside the day's lists: they wait to be caught up. */
const overdue = (n: number) =>
  Array.from({ length: n }, (_, i) => card(`h${pad(i)}`, { schedule: sched(OLD + i, 3) }));
// The day's one review, r, answered: the day is complete. r has no schedule (as in
// keep-going-today), so it is neither a new word nor a weak one.
const DONE: DayRecord = { day: DAY, reviews: ['r'], newCards: [], answered: { r: 'right' } };
type Ready = Extract<TodayState, { status: 'ready' }>;
/** A complete day with `fresh` new words left and `weak` reviewed words. */
const done = (fresh: number, weak: number, extra: Partial<Ready> = {}): Ready => ({
  ...{ status: 'ready', day: DONE, streak: 3 },
  cards: [card('r'), ...newWords(fresh), ...weakWords(weak)],
  ...extra,
});
/** A complete day while 3 overdue words wait (catching up); 4 new words are left. */
const catchingUp: Ready = {
  ...{ status: 'ready', day: DONE, streak: 3 },
  cards: [card('r'), ...newWords(4), ...overdue(3)],
};

type Props = Parameters<typeof TodayView>[0];
const viewProps = (state: TodayState, extra: Partial<Props> = {}): Props => ({
  ...props(state),
  ...{ onLearnMore: () => {}, onPractise: () => {} },
  ...extra,
});
const decode = (s: string) => s.replace(/&#39;|&apos;|&#x27;/g, "'").replace(/&amp;/g, '&');
const html = (state: TodayState, extra: Partial<Props> = {}) =>
  decode(renderToString(<TodayView {...viewProps(state, extra)} />));
const keepGoing = (state: TodayState, extra: Partial<Props> = {}) =>
  elements(html(state, extra), 'keep-going')[0] ?? '';
/** The text of `cls` inside `markup` (each element's, joined). */
const textOf = (markup: string, cls: string) => elements(markup, cls).map(shown).join(' ');
const tilesOf = (state: TodayState) => elements(keepGoing(state), 'keep-going__tile');
const tileNames = (state: TodayState) =>
  tilesOf(state).map((tile) => textOf(tile, 'keep-going__tile-name'));
/** The tile whose name matches `name`. */
const tileOf = (state: TodayState, name: RegExp) =>
  tilesOf(state).find((tile) => name.test(textOf(tile, 'keep-going__tile-name'))) ?? '';
const LEARN = /^Learn \d+ more words?$/;
const PRACTISE = /^Practise \d+ weak words?$/;

describe('stageSeconds over practiceStages, and estimateMinutes (plan Step 1)', () => {
  // Plan :48 "estimateMinutes(seconds) = Math.ceil(seconds / 60)"; :137-139 "5 new words → 2 min
  // (100 s); 3 → 1 min (60 s, catches floor + 1) … 4 min (230 s) … 3 min (180 s) … 4 min (210 s; …
  // 140 s, 3 min)". 0 and 1 s are the edges of the same rule (0 → nothing to do; 1 s → a minute).
  it.each([
    [0, 0],
    [1, 1],
    [60, 1],
    [61, 2],
    [100, 2],
    [140, 3],
    [180, 3],
    [210, 4],
    [230, 4],
  ])('estimateMinutes(%i) is %i', (seconds, minutes) => {
    expect(estimateMinutes(seconds)).toBe(minutes);
  });

  // Plan :43-47 "practiceSeconds(cards, pace) totals practiceStages(cards) …, each card at its
  // stage's played game's own pace when that game is a review game OwnPace measures (choice,
  // typing), else the stage's guess … 10 words at the guesses: 10 × (8 + 15) = 230 s"; :138-140
  // "pace { choice: 6, typing: 12 } → 3 min (180 s); only one game measured, { choice: 6 } → 4 min
  // (210 s; swapped fallbacks give 140 s, 3 min); 1 word → 1 min" (one word: 8 + 15 = 23 s).
  // M16 16.6 plan v2 F2: practiceSeconds(words, pace) became stageSeconds(practiceStages(words), pace).
  it.each<[string, OwnPace, number, number]>([
    ['10 words at the guesses', {}, 230, 10],
    ['10 words at { choice: 6, typing: 12 }', { choice: 6, typing: 12 }, 180, 10],
    ['10 words with only choice measured', { choice: 6 }, 210, 10],
    // Practice plays choice then typing only, so another game's pace leaves the guesses.
    ['10 words with only games practice never plays measured', { unscramble: 1, hint: 1 }, 230, 10],
    ['1 word at the guesses', {}, 23, 1],
    ['no words', {}, 0, 0],
  ])('%s (pace %j): %i s', (_, pace, seconds, n) => {
    expect(stageSeconds(practiceStages(weakWords(n)), pace)).toBe(seconds);
  });
});

describe('the Keep going tiles (plan Step 2)', () => {
  // Plan :19-20 "the title, 'Today stays done.' and a list of tiles, each a whole-width button";
  // :56 "<h3 id="keep-going-title">Keep going</h3>, <p class="keep-going__note">Today stays
  // done.</p>"; :58-59 "a KeepGoingTile per offer (Learn when words > 0, then Practise when weak >
  // 0): <button type="button" class="keep-going__tile">"; :74-75 "no button in the card any more"
  // (no .btn). Names: plan :27-28 "Learn takes up to 5 new words … Practise stays up to 10".
  it('shows a button per offer, Learn then Practise, under the title and the note', () => {
    const state = done(12, 12);
    const card = keepGoing(state);
    expect(card).toMatch(/<h3\b[^>]*\bid="keep-going-title"[^>]*>\s*Keep going\s*<\/h3>/);
    expect(elements(card, 'keep-going__note').map(shown)).toEqual(['Today stays done.']);
    const tiles = tilesOf(state);
    expect(tiles).toHaveLength(2);
    for (const tile of tiles) expect(tile).toMatch(/^<button\b[^>]*\btype="button"/);
    expect(tileNames(state)).toEqual(['Learn 5 more words', 'Practise 10 weak words']);
    expect(elements(card, 'btn')).toEqual([]);
  });

  // Plan :27-28 "'Learn 1 more word' for one"; "'Practise 1 weak word'".
  it('names one word in the singular', () => {
    expect(tileNames(done(1, 1))).toEqual(['Learn 1 more word', 'Practise 1 weak word']);
  });

  // Plan :59-61 "<Icon name="plus"/> (Practise: cards), a text column (keep-going__tile-name …,
  // keep-going__tile-what …), and keep-going__tile-time"; design :74 "each with what it does and
  // how long".
  it('gives each tile its icon, one name, one line on what it does and its minutes', () => {
    const tiles = byClass(TodayView(viewProps(done(12, 12))), 'keep-going__tile');
    expect(tiles.map((tile) => iconOf(tile))).toEqual(['plus', 'cards']);
    for (const tile of tilesOf(done(12, 12))) {
      expect(elements(tile, 'keep-going__tile-name')).toHaveLength(1);
      expect(elements(tile, 'keep-going__tile-what')).toHaveLength(1);
      expect(elements(tile, 'keep-going__tile-time')).toHaveLength(1);
      expect(textOf(tile, 'keep-going__tile-what')).not.toBe('');
    }
  });

  // Design :75 "Learn 5 more words (counts), Practise weak words (saves nothing)"; plan :65 "the
  // what-lines carry" the old note's "scheduled like any others" / "nothing is saved". The exact
  // copy is A7 (unverified, index.md Unsettled), so only the difference the design names is checked.
  it("says Learn's words are kept and Practise saves nothing", () => {
    const learn = textOf(tileOf(done(12, 12), LEARN), 'keep-going__tile-what');
    const practise = textOf(tileOf(done(12, 12), PRACTISE), 'keep-going__tile-what');
    expect(learn).toMatch(/sav|schedul|count/i);
    expect(learn).not.toMatch(/nothing/i);
    expect(practise).toMatch(/nothing/i);
    expect(practise).toMatch(/sav/i);
  });

  // Learn: plan :39-40 "words × SECONDS.new (20 s a new word) … 5 words: 100 s, 2 min"; :137
  // "5 new words → 2 min (100 s); 3 → 1 min (60 s)"; one word, 20 s, is still a minute. Practise:
  // :138-140 "10 words, no pace → 4 min (230 s) … 1 word → 1 min".
  it.each<[string, string, Ready, RegExp]>([
    ['Learn, 12 new words left (5 taken)', '2 min', done(12, 0), LEARN],
    ['Learn, 5 left', '2 min', done(5, 0), LEARN],
    ['Learn, 3 left', '1 min', done(3, 0), LEARN],
    ['Learn, 1 left', '1 min', done(1, 0), LEARN],
    ['Practise, 12 reviewed (10 taken)', '4 min', done(0, 12), PRACTISE],
    ['Practise, 1 reviewed', '1 min', done(0, 1), PRACTISE],
  ])('%s: the tile says %s', (_, minutes, state, name) => {
    expect(textOf(tileOf(state, name), 'keep-going__tile-time')).toBe(minutes);
  });

  // Plan :54-55 "TodayBody passes them, reading `pace`"; :140-141 "One pace case runs through
  // TodayView with state.pace set (as pace-rows.acceptance does), so TodayBody passing the wrong
  // pace (or {}) fails (r2 F2)": { choice: 6, typing: 12 } → 3 min (180 s), not 4. Learn keeps the
  // new-word guess whatever the pace (plan :39 "words × SECONDS.new"; milestone plan :150 "new
  // words keep the default"): 2 min.
  it('reads state.pace: Practise 10 words at { choice: 6, typing: 12 } says 3 min, Learn 2', () => {
    const paced = done(12, 12, { pace: { choice: 6, typing: 12 } });
    expect(textOf(tileOf(paced, PRACTISE), 'keep-going__tile-time')).toBe('3 min');
    expect(textOf(tileOf(paced, LEARN), 'keep-going__tile-time')).toBe('2 min');
  });

  // Plan :61-64 "VoiceOver reads it as one button, one phrase: hidden separators as the round rows
  // have (visually-hidden ' — ' after the name and ',' after the line …), so 'Learn 5 more words —
  // Saved and scheduled like any new words, 2 min'". The line is read from the tile (A7).
  it.each([
    ['Learn 5 more words', '2 min'],
    ['Practise 10 weak words', '4 min'],
  ])('VoiceOver reads "%s" as one phrase: name — line, %s', (said, minutes) => {
    const tile = tileOf(done(12, 12), new RegExp(`^${said}$`));
    const line = textOf(tile, 'keep-going__tile-what');
    expect(voiced(tile)).toBe(`${said} — ${line}, ${minutes}`);
    // The dash and comma are for VoiceOver only: the eye reads the name, the line and the minutes.
    expect(elements(tile, 'visually-hidden').map(shown)).toEqual(['—', ',']);
    expect(shown(stripVisuallyHidden(tile))).toBe(`${said} ${line} ${minutes}`);
  });

  // Plan :29-30 "While catching up, the note keeps today's 'New words wait until you've caught up.'
  // line and only Practise shows (as now)"; :57 "(catching up: 'Today stays done. New words wait
  // until you've caught up.')"; :143 "catching up: no Learn tile, the wait line".
  it('while catching up: the wait line, and Practise only', () => {
    const card = keepGoing(catchingUp);
    expect(elements(card, 'keep-going__note').map(shown)).toEqual([
      "Today stays done. New words wait until you've caught up.",
    ]);
    expect(tileNames(catchingUp)).toEqual(['Practise 3 weak words']);
  });

  // Plan :30 "An add error shows under the note (as now)"; :56-58 the order: title, note, the error
  // alert, then the tiles; both tiles stay.
  it('shows an add error as an alert under the note, above the tiles, which stay', () => {
    const message = "Couldn't add more new words: disk full";
    const card = keepGoing(done(4, 2), { learnError: message });
    const alert = card.search(/role="alert"/);
    expect(card.slice(alert)).toMatch(
      /^role="alert"[^>]*>\s*Couldn't add more new words: disk full/,
    );
    expect(card.indexOf('keep-going__note')).toBeLessThan(alert);
    expect(alert).toBeLessThan(card.indexOf('keep-going__tile'));
    expect(tileNames(done(4, 2))).toEqual(['Learn 4 more words', 'Practise 2 weak words']);
    expect(elements(card, 'keep-going__tile')).toHaveLength(2);
  });
});

// Vitest stubs .css imports to '', so the stylesheets are read from disk (as job-rows.acceptance),
// comments stripped; main.tsx loads base.css, then app.css.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const BASE = read('../design/base.css');
const LOADED = BASE + read('../app.css');
const sheets = splitReducedMotion(LOADED);
const outside = parse(sheets.outside);
const still = parse(sheets.reduced);
/** The last value of `property` on rules whose selector list holds exactly `selector`. */
const last = (rules: Rule[], selector: string, property: string) =>
  decls(rules, (s) => s === selector)
    .filter(([p]) => p === property)
    .at(-1)?.[1];
/** Where each rule listing `selector` with a body matching `body` starts, in load order. */
const ruleStarts = (selector: string, body: RegExp) =>
  [...LOADED.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(
      ([, list, rule]) => list.split(',').some((s) => s.trim() === selector) && body.test(rule),
    )
    .map((match) => match.index);
const TILE = '.keep-going__tile';

describe('the tile CSS (plan Step 2)', () => {
  // Plan :67-68 "--color-surface fill, a 2px --color-border edge, --radius-md"; :78-79 "it keeps
  // the outlined look with its 2px border".
  it('fills a tile with the surface, edges it with a 2px border, rounds it (--radius-md)', () => {
    const fill = last(outside, TILE, 'background') ?? last(outside, TILE, 'background-color');
    expect(fill).toBe('var(--color-surface)');
    expect(last(outside, TILE, 'border')).toBe('2px solid var(--color-border)');
    expect(last(outside, TILE, 'border-radius')).toBe('var(--radius-md)');
  });

  // Plan :66-68 "a grid `auto 1fr auto` … min-height 3.5rem (44 pt+) … inheriting font and colour".
  it('lays out icon, text and minutes in a grid, at least 44 px tall, in the page font', () => {
    expect(last(outside, TILE, 'display')).toBe('grid');
    expect(last(outside, TILE, 'grid-template-columns')).toBe('auto 1fr auto');
    const height = last(outside, TILE, 'min-height') ?? '';
    const px = /^([\d.]+)(rem|px)$/.exec(height);
    expect(px, `min-height ${height}`).not.toBeNull();
    expect(Number(px![1]) * (px![2] === 'rem' ? 16 : 1)).toBeGreaterThanOrEqual(44);
    // A <button> takes the system font unless told otherwise (as .round-row__button's reset).
    expect(last(outside, TILE, 'font') ?? last(outside, TILE, 'font-family')).toBe('inherit');
    expect(last(outside, TILE, 'color')).toBe('inherit');
  });

  // Plan :60 "keep-going__tile-name bold, keep-going__tile-what muted"; :69 "minutes muted, no
  // wrap"; :75-76 "At 320 pt … the minutes keep to one line".
  it('sets the name bold, the line and the minutes muted, and the minutes on one line', () => {
    expect(['bold', '700', '800', '900']).toContain(last(outside, `${TILE}-name`, 'font-weight'));
    expect(last(outside, `${TILE}-what`, 'color')).toBe('var(--color-text-muted)');
    expect(last(outside, `${TILE}-time`, 'color')).toBe('var(--color-text-muted)');
    expect(last(outside, `${TILE}-time`, 'white-space')).toBe('nowrap');
  });

  // Plan :73-74 "base.css's focus-ring list (:126-133) gains .keep-going__tile:focus-visible": the
  // same ring as every button's.
  it("draws a focused tile's ring from base.css's focus-ring list", () => {
    const base = parse(splitReducedMotion(BASE).outside);
    const ring = values(base, '.btn:focus-visible', 'outline').at(-1);
    expect(ring).toBeDefined();
    expect(last(base, `${TILE}:focus-visible`, 'outline')).toBe(ring);
  });

  // Plan :69-73 "Pressed, the tile dips 2px like a round row (.keep-going__tile:active { transform:
  // translateY(2px) } …), and the Reduce Motion block … lists it too, so it doesn't move there".
  // The cancel must come after the dip in load order, or the dip wins (as job-rows checks the row).
  it('dips a pressed tile 2px, and Reduce Motion cancels the dip after it is set', () => {
    expect(last(outside, `${TILE}:active`, 'transform')).toBe('translateY(2px)');
    expect(last(still, `${TILE}:active`, 'transform')).toBe('none');
    const dip = ruleStarts(`${TILE}:active`, /transform:\s*translateY\(2px\)/).at(-1);
    const cancel = ruleStarts(`${TILE}:active`, /transform:\s*none/).at(-1);
    expect(dip).toBeDefined();
    expect(cancel).toBeGreaterThan(dip!);
  });

  // Plan :74-75 "`.keep-going .btn` (app.css:1289-1291) goes (no button in the card any more)".
  it('drops the `.keep-going .btn` rule', () => {
    expect([...outside, ...still].filter((r) => r.selectors.includes('.keep-going .btn'))).toEqual(
      [],
    );
  });
});
