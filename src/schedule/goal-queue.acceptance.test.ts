import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withReverses } from '../cards/reverse';
import type { Schedule } from './scheduler';
import type { StoredCard } from '../storage/db';
import { newCapFor, queueFor, REVIEW_SECONDS, tomorrowCount, type Goal } from './goal';
import type { OwnPace } from './pace';
import { buildDailyQueue } from './queue';
import type { ReviewGame } from './stage';

// Acceptance, 15.5a plan.md Step 1 (:41-58): the goal queue as pure functions in schedule/goal.ts.
// Design (.git/ripple-m13-16-design.md): ":46 Reviews always come first, all of them. Their time is
// estimated per level (today's per-game seconds …)", ":48 New words fill the time left, 5 at a time
// (one Matching board), at most 10 a day", ":50 No new words when reviews alone fill the goal, or
// while catching up after a break (as now)". Milestone plan (.git/ripple-m13-16-plan.md:133-141)
// "callers work the cap out from the goal (… Tomorrow …); BACKLOG_FACTOR … go; … reverse reviews
// count in the time".
//
// Seconds worked by hand: a 10 / 15 / 20-minute goal is 600 / 900 / 1,200 s. A batch is 5 new words
// × 20 s = 100 s. Reviews by stored game (plan.md:42-44): choice 8 s, unscramble (Spell the word)
// 12 s, typing 15 s, hint counted as the slowest Recall game, 15 s.
const DAY_MS = 86_400_000;
const NOW = Date.UTC(2026, 2, 10, 12); // 12:00 on 2026-03-10 (TZ pinned to UTC below)
const DUE_TODAY = Date.UTC(2026, 2, 10, 8);
const DUE_TOMORROW = Date.UTC(2026, 2, 11, 8);
const OVERDUE = Date.UTC(2026, 2, 1, 8); // before today's start: a catch-up card
const RU = 'Russian';

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('UTC');
});
afterEach(() => vi.unstubAllEnvs());
// 15.8 plan v2 Step 2 (plan.md:45-48): `pace` is a required last parameter on newCapFor, queueFor and
// tomorrowCount; test callers pass `{}`, no measured pace, so every game keeps its default.
const NO_PACE: OwnPace = {};

const pad = (i: number, width = 3) => String(i).padStart(width, '0');
const word = (key: string, createdAt: number, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt, deck: RU },
  ...extra,
});
// A one-day interval: a Recognise review, whose game is multiple choice (plan.md:34-36).
const choiceSchedule = (due: number): Schedule => ({
  ...{ due, lastReview: due - DAY_MS },
  ...{ stability: 1, difficulty: 5, reps: 1, lapses: 0 },
});
const choiceReviews = (n: number, due: number): StoredCard[] =>
  Array.from({ length: n }, (_, i) => word(`r${pad(i)}`, 1, { schedule: choiceSchedule(due + i) }));
// Never answered, imported after the reviews, in order n00, n01, …
const unseen = (n: number): StoredCard[] =>
  Array.from({ length: n }, (_, i) => word(`n${pad(i, 2)}`, 10 + i));
const firstNew = (n: number) => unseen(n).map((card) => card.key);

/** Review keys with their stored games: [game, how many] in order. */
const load = (counts: [ReviewGame, number][]) => {
  const games: Record<string, ReviewGame> = {};
  for (const [game, n] of counts) for (let i = 0; i < n; i++) games[`${game}${pad(i)}`] = game;
  return { reviews: Object.keys(games), games };
};

describe('REVIEW_SECONDS: a review is timed by its stored game (plan Step 1)', () => {
  // plan.md:42-44 choice → SECONDS.review (8), unscramble → SECONDS.unscramble (12), typing →
  // SECONDS.typing (15), hint → the slowest Recall game, max(gap, sentence, hint) = 15
  it('choice 8 s, Spell the word 12 s, typing 15 s, and a hint review 15 s', () => {
    expect(REVIEW_SECONDS).toEqual({ choice: 8, unscramble: 12, hint: 15, typing: 15 });
  });
});

describe('newCapFor: new words fill what the reviews leave of the goal (plan Step 1)', () => {
  // plan.md:53-55 "0 s of reviews → 10; exactly 2 batches / one second short → 10 / 5; … 99 s left
  // → 0; reviews over the goal → 0, no throw"; design :48, :50
  // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
  it.each<[string, Goal['minutes'], number, [ReviewGame, number][]]>([
    ['no reviews: 600 s left would fit 30, at most 10', 10, 10, []],
    [
      '4 typing + 80 choice = 60 + 640 = 700 s: exactly 2 batches left',
      15,
      10,
      [
        ['typing', 4],
        ['choice', 80],
      ],
    ],
    [
      '3 typing + 82 choice = 45 + 656 = 701 s: 199 s left, one batch',
      15,
      5,
      [
        ['typing', 3],
        ['choice', 82],
      ],
    ],
    [
      '7 typing + 87 choice = 105 + 696 = 801 s: 99 s left, no batch',
      15,
      0,
      [
        ['typing', 7],
        ['choice', 87],
      ],
    ],
    ['150 choice = 1,200 s: reviews run over the goal', 15, 0, [['choice', 150]]],
  ])('%s (%i-minute goal → %i new words)', (_, minutes, words, counts) => {
    const { reviews, games } = load(counts);
    expect(newCapFor(reviews, games, { minutes }, NO_PACE)).toBe(words);
  });

  // plan.md:42-44: each stored game's own seconds, hint at 15 (plan Unsettled 2's recommendation,
  // adopted in decisions.md). Each count is chosen so another timing gives another answer.
  // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
  it('times Spell the word at 12 s and a hint review at 15 s', () => {
    // 34 × 12 = 408 s of 600: 192 s left, one batch (at 8 s: 328 left → 10; at 15 s: 90 left → 0)
    const spell = load([['unscramble', 34]]);
    expect(newCapFor(spell.reviews, spell.games, { minutes: 10 }, NO_PACE)).toBe(5);
    // 27 × 15 = 405 s of 600: 195 s left, one batch (at hint's own 12 s: 276 left → 10)
    const hint = load([['hint', 27]]);
    expect(newCapFor(hint.reviews, hint.games, { minutes: 10 }, NO_PACE)).toBe(5);
  });

  // plan.md:45-47 (r1 F5) "a review with no stored game counts as choice, as rounds.ts storedGame
  // does, so a restored day missing an entry can't make newWordsFor throw"
  // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
  it('counts a review with no stored game as choice', () => {
    // 100 reviews, only the first 50 with a stored game: 100 × 8 = 800 s of 900 → one batch
    // (skipping the other 50 would leave 500 s → 10)
    const { reviews, games } = load([['choice', 100]]);
    const half = Object.fromEntries(reviews.slice(0, 50).map((key) => [key, games[key]]));
    expect(newCapFor(reviews, half, { minutes: 15 }, NO_PACE)).toBe(5);
  });
});

describe('queueFor: every review first, then the new words the goal leaves room for (plan Step 1)', () => {
  // plan.md:56-57 (r1 F6) "one load, 100 choice reviews (800 s), gives 0 / 5 / 10 new words at
  // 10 / 15 / 20 minutes"; design :46 "Reviews always come first, all of them"
  // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
  it('one load of 100 choice reviews (800 s) gives 0 / 5 / 10 new words at 10 / 15 / 20 minutes', () => {
    const cards = [...choiceReviews(100, DUE_TODAY), ...unseen(12)];
    const queues = ([10, 15, 20] as const).map((minutes) =>
      queueFor(cards, NOW, { minutes }, NO_PACE),
    );
    expect(queues.map((queue) => queue.reviews.length)).toEqual([100, 100, 100]);
    expect(queues.map((queue) => queue.newCards)).toEqual([[], firstNew(5), firstNew(10)]);
  });

  // plan.md:22 and milestone plan :140 "reverse reviews count in the time"
  // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
  it('counts reverse reviews: 50 words and their 50 reverse reviews (800 s) leave room for 5 at 15 minutes', () => {
    const met = Array.from({ length: 50 }, (_, i) =>
      word(`w${pad(i)}`, 1, {
        schedule: choiceSchedule(DUE_TODAY + i),
        reverse: { schedule: choiceSchedule(DUE_TODAY + i) },
      }),
    );
    const queue = queueFor(
      withReverses([...met, ...unseen(12)], [RU]),
      NOW,
      { minutes: 15 },
      NO_PACE,
    );
    expect(queue.reviews).toHaveLength(100);
    expect(queue.reviews.filter((key) => key.startsWith('rev:'))).toHaveLength(50);
    // Counting only the 50 forward reviews (400 s) would leave room for 10.
    expect(queue.newCards).toEqual(firstNew(5));
  });

  // design :50 "No new words … while catching up after a break (as now)"; plan.md:55 "catching up
  // → 0 with time left". 51 overdue: 50 join (the catch-up limit), 50 × 8 = 400 s of 1,200.
  // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
  it('adds no new words while catching up, even with time left', () => {
    const overdue = choiceReviews(51, OVERDUE);
    const queue = queueFor([...overdue, ...unseen(12)], NOW, { minutes: 20 }, NO_PACE);
    expect(queue.reviews).toHaveLength(50);
    expect(queue.newCards).toEqual([]);
  });

  // plan.md:55 "no cards"
  // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
  it('gives an empty queue for no cards', () => {
    expect(queueFor([], NOW, { minutes: 15 }, NO_PACE)).toEqual({
      reviews: [],
      newCards: [],
      games: {},
    });
  });
});

describe('the backlog rule goes (plan Step 1)', () => {
  // plan.md:12-13 "The backlog rule (no new words past 10 × the cap) goes"; :50 queue.ts loses
  // BACKLOG_FACTOR and backlogged; buildDailyQueue keeps its numeric cap. Before: 21 > 10 × 2 → none.
  it('buildDailyQueue: 21 reviews no longer hold back a cap of 2', () => {
    const cards = [...choiceReviews(21, DUE_TODAY), ...unseen(3)];
    expect(buildDailyQueue(cards, NOW, 2).newCards).toEqual(firstNew(2));
  });
});

describe('tomorrowCount follows the goal (plan Step 1)', () => {
  // plan.md:48 tomorrowCount(cards, now, goal); plan.md:17-18 "Tomorrow's count" follows the goal.
  // 100 choice reviews due tomorrow (800 s) + 0 / 5 / 10 new words.
  // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
  it('100 choice reviews due tomorrow and 12 unseen words: 100 / 105 / 110 at 10 / 15 / 20 minutes', () => {
    const cards = [...choiceReviews(100, DUE_TOMORROW), ...unseen(12)];
    const counts = ([10, 15, 20] as const).map((minutes) =>
      tomorrowCount(cards, NOW, { minutes }, NO_PACE),
    );
    expect(counts).toEqual([100, 105, 110]);
  });
});
