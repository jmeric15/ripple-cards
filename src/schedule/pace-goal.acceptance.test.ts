import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayRecord, ReviewEntry, StoredCard } from '../storage/db';
import { goalCap, newWordsWhy } from '../today/rounds';
import { newCapFor, queueFor, reviewSeconds, tomorrowCount, type Goal } from './goal';
import { ownPace, type OwnPace } from './pace';
import type { Schedule } from './scheduler';
import type { ReviewGame } from './stage';

// Acceptance, 15.8 "Your own pace", plan v2 Step 2 (the goal reads the pace: goal.ts, rounds.ts).
// Sources:
// - milestone plan ripple-m13-16-plan.md:148-151 (15.8): "Per stored game, the median gap … else
//   defaults; new words keep the default (intros aren't logged). Rows and the queue read it".
// - design ripple-m13-16-design.md:46-48: "Reviews always come first … Their time is estimated per
//   level (today's per-game seconds; later from the user's own answer times). New words fill the
//   time left, 5 at a time …, at most 10 a day."
// - plan v2 Step 2 (plan.md:43-49): "reviewSeconds(game, pace) = pace[game] ?? REVIEW_SECONDS[game]";
//   "`pace: OwnPace` is a required last parameter on newCapFor, queueFor, tomorrowCount and goalCap
//   … newWordsWhy(day, cards, goal, pace) passes it on"; "New words stay at SECONDS.new".
// - plan v2 Step 1 (plan.md:36-37): "Whole seconds keep every sum of review seconds whole, so
//   newWordsFor's floor never meets a 500.00000000000006 (15.3 F1 handoff); a test pins it."
// - plan "Tests the acceptance agent should cover" (plan.md:115-116): a slow pace, "choice 15 s: 50
//   choice reviews = 750 s → one batch, 5 new words on 15 min; the defaults would give 10".
// Seconds worked by hand as literals: today's REVIEW_SECONDS are choice 8, unscramble 12, hint 15,
// typing 15; a new word 20 s, so a batch of 5 is 100 s; at most 10 new words a day; a 10 / 15 /
// 20-min goal is 600 / 900 / 1,200 s. Cases passing `{}` are the defaults (controls: they pass
// before the change too).
const DAY_MS = 86_400_000;
const NOW = Date.UTC(2026, 2, 10, 12); // 12:00 on 2026-03-10 (TZ pinned to UTC below)
const TODAY = '2026-03-10';
const YESTERDAY = '2026-03-09';
const DUE_TODAY = Date.UTC(2026, 2, 10, 8);
const DUE_TOMORROW = Date.UTC(2026, 2, 11, 8);
const LATER = Date.UTC(2026, 2, 25, 8); // not due today or tomorrow
const STANDARD: Goal = { minutes: 15 };
/** The plan's slow pace: a measured 15 s a multiple-choice review (the default is 8 s). */
const SLOW: OwnPace = { choice: 15 };

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('UTC');
});
afterEach(() => vi.unstubAllEnvs());

const pad = (i: number, width = 3) => String(i).padStart(width, '0');
const word = (key: string, createdAt: number, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt },
  ...extra,
});
// A one-day interval: a Recognise review, whose game is multiple choice.
const choiceSchedule = (due: number): Schedule => ({
  ...{ due, lastReview: due - DAY_MS },
  ...{ stability: 1, difficulty: 5, reps: 1, lapses: 0 },
});
const choiceReviews = (n: number, due: number): StoredCard[] =>
  Array.from({ length: n }, (_, i) => word(`r${pad(i)}`, 1, { schedule: choiceSchedule(due) }));
// Never answered, imported after the reviews, in order n00, n01, …
const unseen = (n: number): StoredCard[] =>
  Array.from({ length: n }, (_, i) => word(`n${pad(i, 2)}`, 10 + i));
const firstNew = (n: number) => unseen(n).map((card) => card.key);
/** Review keys with their stored games: [game, how many] in order (choice000, …). */
const load = (counts: [ReviewGame, number][]) => {
  const games: Record<string, ReviewGame> = {};
  for (const [game, n] of counts) for (let i = 0; i < n; i++) games[`${game}${pad(i)}`] = game;
  return { reviews: Object.keys(games), games };
};
/** Today's record over `counts` of stored reviews, with `newCards`. */
const dayOf = (counts: [ReviewGame, number][], newCards: string[] = []): DayRecord => {
  const { reviews, games } = load(counts);
  return { day: TODAY, reviews, newCards, games, answered: {} };
};
/** The day's review cards (met, due later, so no catch-up waits) and 12 unseen words n00…n11. */
const cardsOf = (day: DayRecord): StoredCard[] => [
  ...day.reviews.map((key) => word(key, 1, { schedule: choiceSchedule(LATER) })),
  ...unseen(12),
];

describe('reviewSeconds: the measured pace, else the default (plan Step 2)', () => {
  // plan Step 2 "reviewSeconds(game, pace) = pace[game] ?? REVIEW_SECONDS[game]"; milestone plan
  // :149 "else defaults" (choice 8, unscramble 12, hint 15, typing 15)
  it.each<[ReviewGame, OwnPace, number]>([
    ['choice', {}, 8],
    ['unscramble', {}, 12],
    ['hint', {}, 15],
    ['typing', {}, 15],
    ['choice', SLOW, 15],
    ['typing', SLOW, 15],
    ['hint', { hint: 9 }, 9],
    ['unscramble', { typing: 30 }, 12],
  ])('%s under %j → %i s', (game, pace, seconds) => {
    expect(reviewSeconds(game, pace)).toBe(seconds);
  });
});

describe('newCapFor reads the pace (plan Step 2)', () => {
  // plan Step 2: newCapFor times each review by reviewSeconds(stored game, pace). Each row's sum is
  // worked by hand; rows with a pace give another answer than the defaults would.
  it.each<[string, [ReviewGame, number][], OwnPace, number]>([
    ['50 choice at the default 8 s: 400 s of 900, room for 10', [['choice', 50]], {}, 10],
    [
      '50 choice at a measured 15 s: 750 s of 900, 150 s left, one batch',
      [['choice', 50]],
      SLOW,
      5,
    ],
    ['120 choice at the default 8 s: 960 s, the goal is full', [['choice', 120]], {}, 0],
    [
      '120 choice at a measured 4 s: 480 s, 420 s left, at most 10',
      [['choice', 120]],
      { choice: 4 },
      10,
    ],
    [
      '50 choice when only typing is measured: still 8 s each, room for 10',
      [['choice', 50]],
      { typing: 60 },
      10,
    ],
    [
      '40 choice + 20 typing at the defaults: 320 + 300 = 620 s, 280 s left, at most 10',
      [
        ['choice', 40],
        ['typing', 20],
      ],
      {},
      10,
    ],
    [
      '40 choice + 20 typing at a measured 25 s typing: 320 + 500 = 820 s, 80 s left, none',
      [
        ['choice', 40],
        ['typing', 20],
      ],
      { typing: 25 },
      0,
    ],
  ])('%s', (_, counts, pace, words) => {
    const { reviews, games } = load(counts);
    expect(newCapFor(reviews, games, STANDARD, pace)).toBe(words);
  });

  // plan Step 1 (15.3 F1): a measured 10.1 s is stored as 10 s, so 50 choice reviews are 500 s of a
  // 10-min goal's 600: exactly one batch's 100 s left → 5. (Unrounded, 505 s would leave 95 s → 0.)
  it("ownPace's whole seconds keep a goal filled exactly: 50 reviews at a measured 10.1 s → 5 on 10 min", () => {
    const measured = Array.from({ length: 21 }, (_, i) => `h${i}`);
    const start = Date.UTC(2026, 2, 9, 9);
    const log: ReviewEntry[] = measured.map((cardKey, i) => ({
      ...{ cardKey, day: YESTERDAY, at: start + i * 10_100, outcome: 'right' as const },
    }));
    const record: DayRecord = {
      ...{ day: YESTERDAY, reviews: measured, newCards: [], answered: {} },
      games: Object.fromEntries(measured.map((key) => [key, 'choice' as const])),
    };
    const pace = ownPace(log, [record], TODAY);
    expect(pace).toEqual({ choice: 10 });
    const { reviews, games } = load([['choice', 50]]);
    expect(newCapFor(reviews, games, { minutes: 10 }, pace)).toBe(5);
  });
});

describe('queueFor and tomorrowCount read the pace (plan Step 2)', () => {
  // plan "Tests …" (plan.md:115-116): 50 choice reviews at 15 s = 750 s → one batch (5) on 15 min;
  // the defaults (400 s) give 10. Reviews always come first (design :46): all 50 stay.
  it.each<[string, OwnPace, number]>([
    ['the defaults', {}, 10],
    ['a measured 15 s a choice review', SLOW, 5],
  ])("today's queue under %s (%j): 50 reviews and %i new words", (_, pace, n) => {
    const queue = queueFor([...choiceReviews(50, DUE_TODAY), ...unseen(12)], NOW, STANDARD, pace);
    expect(queue.reviews).toHaveLength(50);
    expect(queue.newCards).toEqual(firstNew(n));
  });

  // The same 50 reviews due tomorrow: 50 + 10 = 60 at the defaults, 50 + 5 = 55 at 15 s.
  it.each<[string, OwnPace, number]>([
    ['the defaults', {}, 60],
    ['a measured 15 s a choice review', SLOW, 55],
  ])('tomorrow under %s (%j): %i cards', (_, pace, count) => {
    const cards = [...choiceReviews(50, DUE_TOMORROW), ...unseen(12)];
    expect(tomorrowCount(cards, NOW, STANDARD, pace)).toBe(count);
  });
});

describe('goalCap and newWordsWhy read the pace (plan Step 2)', () => {
  // plan Step 2: goalCap(day, goal, pace) is newCapFor over the day's stored games.
  it.each<[string, [ReviewGame, number][], OwnPace, number]>([
    ['50 choice at the defaults (400 s)', [['choice', 50]], {}, 10],
    ['50 choice at 15 s (750 s)', [['choice', 50]], SLOW, 5],
    [
      '40 choice + 20 typing at a measured 25 s typing (820 s)',
      [
        ['choice', 40],
        ['typing', 20],
      ],
      { typing: 25 },
      0,
    ],
  ])('a day of %s, %j, under %j: room for %i new words on 15 min', (_, counts, pace, cap) => {
    expect(goalCap(dayOf(counts), STANDARD, pace)).toBe(cap);
  });

  // plan Step 2 "newWordsWhy(day, cards, goal, pace) passes it on"; design :51 "5 new words · Fits
  // your 15-min goal". A day built at the defaults (50 choice reviews, 10 new words): at 15 s a
  // review the goal leaves room for 5, so the 10 no longer fit and the row makes no claim.
  it.each<[string, OwnPace, ReturnType<typeof newWordsWhy>]>([
    ['the defaults', {}, 'fits'],
    ['a measured 15 s', SLOW, undefined],
  ])('50 choice reviews and 10 new words under %s (%j) → %j', (_, pace, why) => {
    const day = dayOf([['choice', 50]], firstNew(10));
    expect(newWordsWhy(day, cardsOf(day), STANDARD, pace)).toBe(why);
  });

  // The day the slow pace builds (5 new words over the same reviews) fits it.
  it("50 choice reviews and 5 new words at a measured 15 s → 'fits'", () => {
    const day = dayOf([['choice', 50]], firstNew(5));
    expect(newWordsWhy(day, cardsOf(day), STANDARD, SLOW)).toBe('fits');
  });

  // design :51 "No new words today · Reviews fill your 15-min goal". 60 choice reviews, no new
  // words, 12 waiting: at 15 s they're 900 s, the whole goal ('reviewsFill'); at 8 s, 480 s leave
  // room (a day built before the words came: no claim, 15.7 branch 6).
  it.each<[string, OwnPace, ReturnType<typeof newWordsWhy>]>([
    ['the defaults', {}, undefined],
    ['a measured 15 s', SLOW, 'reviewsFill'],
  ])('60 choice reviews, no new words, words waiting, under %s (%j) → %j', (_, pace, why) => {
    const day = dayOf([['choice', 60]]);
    expect(newWordsWhy(day, cardsOf(day), STANDARD, pace)).toBe(why);
  });
});
