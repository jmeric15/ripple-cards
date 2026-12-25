import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OwnPace } from '../schedule/pace';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, props, shown, stripVisuallyHidden, voiced } from './fixtures';
import { buttons, byClass, iconOf, text, type ButtonNode } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, M16 16.4 "Review ahead tile and round", plan v2 Step 2 (TodayScreen.tsx: TodayBody,
// KeepGoing). Sources:
// - design ripple-m13-16-design.md:73-76 "Keep going (after the day is done): Tiles, each with what
//   it does and how long: **Review ahead** (tomorrow's cards now; counts, so tomorrow is lighter),
//   **Learn 5 more words** (counts), **Practise weak words** (saves nothing)".
// - milestone plan ripple-m13-16-plan.md:165-167 "Up to 10 such cards, soonest first, picked on the
//   tap (in memory) … Both directions."
// - plan v2 (plan.md) Step 2 :37-46: "ahead = going ? aheadCards(day, open).slice(0, AHEAD_SIZE) :
//   [], offered while catching up too (r1 F3) … minutes roundMinutes(aheadRound(day, open, keys,
//   pace)). Keep going shows when ahead.length > 0 too"; "a first tile (design order), `Review
//   ${plural(n, 'card')} ahead`, line "Tomorrow's cards now; tomorrow has fewer reviews", its
//   minutes; its tap calls onReviewAhead(keys) with the keys the tile was drawn from"; "Icon: the
//   existing list-checks". Tests list :107-109. The wording is the plan's Unsettled 1, tested as
//   recommended ("Recommend as written").
// - 16.3 (merged): ahead = due from the day's start to the end of tomorrow, outside the day's lists
//   and not answered; overdue cards are catch-up's; soonest due first, ties by key.
// Guessed seconds (schedule/pace.ts SECONDS): multiple choice 8 s, Typing 15 s; minutes round up
// (estimateMinutes = ceil(s / 60)). Tiles are found by `.keep-going__tile-name` (16.2's pattern).

// --- fixtures ----------------------------------------------------------------------------------
const DAY_MS = 86_400_000;
const DAY = '2026-03-10';
const NOW = Date.UTC(2026, 2, 10, 12); // 10 Mar 12:00 UTC
const MAR = (d: number, h: number, m = 0) => Date.UTC(2026, 2, d, h, m);
const card = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...extra,
});
/** Due at `due` after a `days`-day interval: 2 is Recognise (multiple choice), 30 Master (Typing). */
const sched = (due: number, days = 2): Schedule => ({
  ...{ due, lastReview: due - days * DAY_MS, stability: days, difficulty: 5, reps: 3 },
  lapses: 0,
});
const reviewed = (key: string, due: number, days = 2, extra: Partial<StoredCard> = {}) =>
  card(key, { schedule: sched(due, days), ...extra });
// Today's one review, r, answered and next due in ten days: the day is complete.
const R = reviewed('r', MAR(20, 9), 9);
const DONE: DayRecord = {
  ...{ day: DAY, reviews: ['r'], newCards: [], answered: { r: 'right' } },
  ...{ games: { r: 'choice' }, complete: true },
};
// Twelve cards ahead, keys in an order unlike their due order, two due at the same time (c05, c07).
const DUE: Record<string, number> = {
  ...{ c01: MAR(11, 20), c02: MAR(11, 3), c03: MAR(10, 18), c04: MAR(11, 15) },
  ...{ c05: MAR(11, 9), c06: MAR(11, 23), c07: MAR(11, 9), c08: MAR(11, 1) },
  ...{ c09: MAR(11, 12), c10: MAR(11, 22), c11: MAR(10, 23, 30), c12: MAR(11, 6) },
};
const TWELVE = Object.entries(DUE).map(([key, due]) => reviewed(key, due));
// Worked by hand: soonest due first (10 Mar 18:00, 23:30, then 11 Mar 01:00 …), c05 before c07 by
// key, the last two (22:00, 23:00) left for later.
const TEN_SOONEST = ['c03', 'c11', 'c08', 'c02', 'c12', 'c05', 'c07', 'c09', 'c04', 'c01'];
/** `n` cards ahead (a00 first), due tomorrow from 01:00, each a `days`-day interval. */
const ahead = (n: number, days = 2) =>
  Array.from({ length: n }, (_, i) =>
    reviewed(`a${String(i).padStart(2, '0')}`, MAR(11, 1 + i), days),
  );
/** `n` words never answered and in no list: Learn's. */
const newWords = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    card(`n${String(i).padStart(2, '0')}`, { createdAt: 10 + i }),
  );
const FAR = reviewed('far', MAR(12, 9)); // due the day after tomorrow: not ahead
type Ready = Extract<TodayState, { status: 'ready' }>;
const done = (cards: StoredCard[], extra: Partial<Ready> = {}): Ready => ({
  ...{ status: 'ready', day: DONE, cards: [R, ...cards], streak: 3 },
  ...extra,
});

type Props = Parameters<typeof TodayView>[0];
const viewProps = (state: TodayState, extra: Partial<Props> = {}): Props => ({
  ...props(state),
  ...{ onLearnMore: () => {}, onPractise: () => {} },
  ...extra,
});
const decode = (s: string) => s.replace(/&#39;|&apos;|&#x27;/g, "'").replace(/&amp;/g, '&');
const html = (state: TodayState) => decode(renderToString(<TodayView {...viewProps(state)} />));
const keepGoing = (state: TodayState) => elements(html(state), 'keep-going')[0] ?? '';
const textOf = (markup: string, cls: string) => elements(markup, cls).map(shown).join(' ');
const tilesOf = (state: TodayState) => elements(keepGoing(state), 'keep-going__tile');
const tileNames = (state: TodayState) =>
  tilesOf(state).map((tile) => textOf(tile, 'keep-going__tile-name'));
const REVIEW = /^Review \d+ cards? ahead$/;
const reviewTile = (state: TodayState) =>
  tilesOf(state).find((tile) => REVIEW.test(textOf(tile, 'keep-going__tile-name'))) ?? '';
const nameOf = (b: ButtonNode) =>
  byClass(b, 'keep-going__tile-name')
    .map((el) => text(el))
    .join('')
    .trim();
/** Taps the Review ahead tile; the keys it hands onReviewAhead. */
const tapReview = (state: TodayState) => {
  const onReviewAhead = vi.fn();
  const tile = buttons(TodayView(viewProps(state, { onReviewAhead } as Partial<Props>))).find((b) =>
    REVIEW.test(nameOf(b)),
  );
  expect(tile, 'the Review ahead tile').toBeDefined();
  tile!.props.onClick?.();
  expect(onReviewAhead).toHaveBeenCalledOnce();
  return onReviewAhead.mock.calls[0][0] as string[];
};
const LINE = "Tomorrow's cards now; tomorrow has fewer reviews";

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('the Review ahead tile (plan Step 2)', () => {
  // design :74 Review ahead first, then Learn, then Practise; plan :41 "a first tile (design order),
  // `Review ${plural(n, 'card')} ahead`". Practise counts every reviewed word: r and the 3 ahead.
  it('is the first of Keep going\'s tiles: "Review 3 cards ahead", then Learn and Practise', () => {
    expect(tileNames(done([...ahead(3), ...newWords(4)]))).toEqual([
      'Review 3 cards ahead',
      'Learn 4 more words',
      'Practise 4 weak words',
    ]);
  });

  // plan :41 `plural(n, 'card')`
  it('names one card in the singular', () => {
    expect(tileNames(done(ahead(1)))[0]).toBe('Review 1 card ahead');
  });

  // plan :41-42 line "Tomorrow's cards now; tomorrow has fewer reviews"; :45 "Icon: the existing
  // list-checks"; design :74 "each with what it does and how long"
  it('says what it does, shows its minutes and the list-checks icon', () => {
    const tile = reviewTile(done(ahead(3)));
    expect(textOf(tile, 'keep-going__tile-what')).toBe(LINE);
    expect(textOf(tile, 'keep-going__tile-time')).toBe('1 min');
    const tiles = byClass(TodayView(viewProps(done(ahead(3)))), 'keep-going__tile');
    expect(iconOf(tiles[0])).toBe('list-checks');
  });

  // As 16.2's tiles: one button VoiceOver reads as one phrase, "name — line, N min".
  it('reads to VoiceOver as one phrase: name — line, minutes', () => {
    const tile = reviewTile(done(ahead(3)));
    expect(tile).toMatch(/^<button\b[^>]*\btype="button"/);
    expect(voiced(tile)).toBe(`Review 3 cards ahead — ${LINE}, 1 min`);
    expect(shown(stripVisuallyHidden(tile))).toBe(`Review 3 cards ahead ${LINE} 1 min`);
  });

  // plan :40 "minutes roundMinutes(aheadRound(day, open, keys, pace))": the tile's cards (at most
  // 10) at the pace of their level's game, rounded up.
  it.each<[string, string, StoredCard[], OwnPace]>([
    ['1 Recognise card: 8 s', '1 min', ahead(1), {}],
    ['10 Recognise cards of 12: 80 s', '2 min', TWELVE, {}],
    // At multiple choice's 8 s the five would take 40 s, 1 min.
    ['5 Master cards, typed: 75 s', '2 min', ahead(5, 30), {}],
    // All 12 would take 144 s, 3 min.
    ['10 of 12 at an own pace of 12 s: 120 s', '2 min', TWELVE, { choice: 12 }],
    // At the guess they take 80 s, 2 min: the tile reads state.pace.
    ['10 of 12 at an own pace of 13 s: 130 s', '3 min', TWELVE, { choice: 13 }],
  ])('%s → "%s"', (_, minutes, cards, pace) => {
    const tile = reviewTile(done(cards, { pace }));
    expect(textOf(tile, 'keep-going__tile-time')).toBe(minutes);
  });
});

describe('which cards the tile offers (plan Step 2)', () => {
  // milestone plan :165 "Up to 10 such cards, soonest first, picked on the tap (in memory)"; plan
  // :37 "aheadCards(day, open).slice(0, AHEAD_SIZE)", :42-43 "its tap calls onReviewAhead(keys) with
  // the keys the tile was drawn from"
  it('offers the 10 due soonest and hands exactly those keys, in that order, to the tap', () => {
    const state = done([...TWELVE, FAR]);
    expect(tileNames(state)[0]).toBe('Review 10 cards ahead');
    expect(tapReview(state)).toEqual(TEN_SOONEST);
  });

  // 16.3 isAhead "not answered": a card answered ahead earlier today isn't offered again (README
  // Step 3 "not asked again today").
  it('leaves out a card already answered ahead today', () => {
    const answered = { ...DONE, answered: { ...DONE.answered, a00: 'recognised' as const } };
    const state = done(ahead(3), { day: answered });
    expect(tileNames(state)[0]).toBe('Review 2 cards ahead');
    expect(tapReview(state)).toEqual(['a01', 'a02']);
  });

  // milestone plan :167 "Both directions"; plan :23-24 "reverses of back-to-front decks included,
  // the same cards the tile counted (r1 F2)": a listed deck's word whose reverse is due tomorrow
  // (its forward card next month) is counted, under its rev: key.
  it('counts a back-to-front card due tomorrow, by its own reverse progress', () => {
    const word = card('id:es-perro', {
      ...{ id: 'es-perro', front: 'perro', back: 'dog', deck: 'Spanish' },
      schedule: sched(Date.UTC(2026, 3, 20, 9), 30),
      reverse: { schedule: sched(MAR(11, 8)) },
    });
    const listed = done([word], { reverseDecks: ['Spanish'] });
    expect(tileNames(listed)[0]).toBe('Review 1 card ahead');
    expect(tapReview(listed)).toEqual(['rev:id:es-perro']);
    expect(reviewTile(done([word]))).toBe('');
  });

  // plan :37 aheadCards over `open` (TodayBody's openCardsOf): a paused deck's cards stay out.
  it("leaves out a paused deck's card", () => {
    const paused = reviewed('p00', MAR(11, 0, 30), 2, { deck: 'Paused' });
    const state = done([paused, ...ahead(2)], { paused: ['Paused'] });
    expect(tileNames(state)[0]).toBe('Review 2 cards ahead');
    expect(tapReview(state)).toEqual(['a00', 'a01']);
  });

  // plan :37-39 "offered while catching up too (r1 F3)"; 16.3 r1 F5 "Overdue cards held back by
  // catch-up are NOT ahead": the note keeps the catch-up line, and the overdue cards aren't offered.
  it('shows while catching up, offering only cards ahead, not the overdue ones', () => {
    const overdue = [reviewed('h00', MAR(1, 9)), reviewed('h01', MAR(2, 9))];
    const state = done([...overdue, ...ahead(3)]);
    expect(elements(keepGoing(state), 'keep-going__note').map(shown)).toEqual([
      "Today stays done. New words wait until you've caught up.",
    ]);
    expect(tileNames(state)[0]).toBe('Review 3 cards ahead');
    expect(tapReview(state)).toEqual(['a00', 'a01', 'a02']);
  });
});

describe('when the tile stays away (plan Step 2)', () => {
  // Today's review r not yet answered, so not ticked.
  const UNFINISHED: DayRecord = { day: DAY, reviews: ['r'], newCards: [], answered: {} };
  // plan :37 `going` (a complete day, no open extra round); design :73 "after the day is done"
  it.each<[string, Ready]>([
    ['the day is unfinished', done(ahead(3), { day: UNFINISHED })],
    [
      'an extra round is still open',
      done([...ahead(3), ...newWords(2)], { day: { ...DONE, extraRounds: [['n00', 'n01']] } }),
    ],
    ['no card is due before tomorrow ends', done([FAR])],
  ])('is absent when %s', (_, state) => {
    expect(reviewTile(state)).toBe('');
    expect(html(state)).not.toMatch(/Review \d+ cards? ahead/);
  });

  // Control (passes on base). README :301-302 "A day with nothing due has no checklist to finish, so
  // it offers no Keep going"; plan Step 3 :55-56 "answering a whole day's cards ahead can leave that
  // day with nothing due, which keeps the streak and offers no Keep going that day (r1 F9)".
  it('is absent on a day with nothing due, though cards are due tomorrow', () => {
    const empty: DayRecord = { day: DAY, reviews: [], newCards: [], answered: {}, complete: true };
    const state = done(ahead(3), { day: empty });
    expect(shown(html(state))).toContain('Nothing due today');
    expect(html(state)).not.toMatch(/Review \d+ cards? ahead/);
  });
});
