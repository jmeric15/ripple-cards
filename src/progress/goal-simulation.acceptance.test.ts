import { describe, expect, it } from 'vitest';
import { GOAL_LEVELS, type Goal } from '../schedule/goal';
import { simulateGoal } from './forecast';

// Acceptance, intensity ladder IL1 plan v2 Step 0 (src/progress/forecast.ts); lands with Step 1 (it
// reads GOAL_LEVELS). plan.md = .git/pr-cycle/feat__goal-levels/plan.md. Sources:
// - request.md:15-17 "Work out the new levels' estimates the way the current ones were made, or with
//   src/progress/forecast.ts's simulation, and write the method in the plan".
// - plan.md:137-141 "New `simulateGoal(goal, days, wrongEvery)`: each day's reviews and new words when
//   new words are `newWordsFor(reviewSeconds, goal)` … A test pins the method for the three new levels
//   at wrongEvery 10 over 180 days: the mean new words a day over days 31–180 rounds to `newWordsADay`
//   (2, 12, 19) and the total to the nearest 50 is `wordsIn6Months` (400, 2,300, 3,600)".
// - plan.md:38-46 the method (whole boards of 5, at most the level's maximum; d31–180 mean to the
//   nearest word; total to the nearest 50; reviews d84–90 to the nearest 10); plan.md:52-57 results.
// Seam read simply (index.md): simulateGoal returns one entry per day, `{ reviews, newWords }`.
// Expected values are the plan's literals, never recomputed from GOAL_LEVELS.

const DAYS = 180; // plan.md:33 "180 days"
const WRONG_EVERY = 10; // plan.md:35-36 "every 10th answer wrong (wrongEvery 10)"

type Day = { reviews: number; newWords: number };
const runs = new Map<number, Day[]>();
/** One 180-day run per level, shared by the tests below. */
const run = (minutes: Goal['minutes']): Day[] => {
  if (!runs.has(minutes)) runs.set(minutes, simulateGoal({ minutes }, DAYS, WRONG_EVERY));
  return runs.get(minutes)!;
};
const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
const total = (values: number[]) => values.reduce((sum, v) => sum + v, 0);
/** Days 31–180 (1-based) are indexes 30–179. */
const afterFirstMonth = (days: Day[]) => days.slice(30).map((day) => day.newWords);
/** Days 84–90 (1-based) are indexes 83–89. */
const thirdMonthEnd = (days: Day[]) => days.slice(83, 90).map((day) => day.reviews);
const SLOW = 120_000;

describe('simulateGoal: a model learner on one daily goal (plan Step 0)', () => {
  // plan.md:137-138 "each day's reviews and new words"; :33 one session a day for `days` days
  it(
    'gives one entry per day asked, each a whole number of reviews and new words',
    () => {
      const days = run(5);
      expect(days).toHaveLength(DAYS);
      for (const day of days) {
        expect(Number.isInteger(day.reviews)).toBe(true);
        expect(Number.isInteger(day.newWords)).toBe(true);
      }
    },
    SLOW,
  );

  // plan.md:39-40 "new words = whole boards of 5 … at most the level's maximum"; request.md:20-22
  // "daily maximum comes from the estimates … New words still come 5 at a time (one Matching board)";
  // maximums plan.md:15, 19-20: 5 / 15 / 25
  it.each<[Goal['minutes'], number]>([
    [5, 5],
    [30, 15],
    [45, 25],
  ])(
    '%i minutes: every day brings whole boards of 5, never more than %i',
    (minutes, max) => {
      for (const { newWords } of run(minutes)) {
        expect(newWords % 5).toBe(0);
        expect(newWords).toBeGreaterThanOrEqual(0);
        expect(newWords).toBeLessThanOrEqual(max);
      }
    },
    SLOW,
  );

  // plan.md:41-42 "the first month, whose light reviews let every goal reach its maximum": day 1 has
  // no reviews, so 300 / 1,800 / 2,700 s fit 15 / 90 / 135 words, capped at 5 / 15 / 25
  it.each<[Goal['minutes'], number]>([
    [5, 5],
    [30, 15],
    [45, 25],
  ])(
    '%i minutes: day 1 has no reviews and brings the maximum, %i new words',
    (minutes, max) => {
      const [first] = run(minutes);
      expect(first).toEqual({ reviews: 0, newWords: max });
    },
    SLOW,
  );
});

describe("simulateGoal pins the new levels' estimates (plan Step 0)", () => {
  // plan.md:139-141, the What it builds table plan.md:15, 19-20; results plan.md:52, 56-57:
  // 1.83 → 2, 12.43 → 12, 19.00 → 19 a day; 400 → 400, 2,315 → 2,300, 3,600 → 3,600 in 180 days
  it.each<[Goal['minutes'], number, number]>([
    [5, 2, 400],
    [30, 12, 2300],
    [45, 19, 3600],
  ])(
    '%i minutes: about %i new words a day (days 31–180), %i words in 6 months (to the nearest 50)',
    (minutes, aDay, inSixMonths) => {
      const days = run(minutes);
      expect(Math.round(mean(afterFirstMonth(days)))).toBe(aDay);
      expect(Math.round(total(days.map((day) => day.newWords)) / 50) * 50).toBe(inSixMonths);
    },
    SLOW,
  );

  // request.md:23-24 "Reviews grow to about N a day within 3 months … with N from the same
  // simulation"; plan.md:45-46 the mean reviews a day over days 84–90, to the nearest 10; results
  // plan.md:56-57: 120 → 120, 191 → 190 (the line itself is shown in IL2, plan.md:201-203)
  it.each<[Goal['minutes'], number]>([
    [30, 120],
    [45, 190],
  ])(
    '%i minutes: reviews grow to about %i a day within 3 months (days 84–90, to the nearest 10)',
    (minutes, reviews) => {
      expect(Math.round(mean(thirdMonthEnd(run(minutes))) / 10) * 10).toBe(reviews);
    },
    SLOW,
  );
});

// IL1 code round 1 C1-N1, folded into IL2 plan Step 1: the table the screens show is the
// simulation's, so an editor who moves the literals above to a new simulation can't leave
// GOAL_LEVELS behind.
describe('GOAL_LEVELS shows the simulation for 5, 30 and 45 minutes (IL2 plan Step 1)', () => {
  it.each<Goal['minutes']>([5, 30, 45])(
    "%i minutes: the table's new words a day and in 6 months",
    (minutes) => {
      const days = run(minutes);
      expect(Math.round(mean(afterFirstMonth(days)))).toBe(GOAL_LEVELS[minutes].newWordsADay);
      expect(Math.round(total(days.map((day) => day.newWords)) / 50) * 50).toBe(
        GOAL_LEVELS[minutes].wordsIn6Months,
      );
    },
    SLOW,
  );

  it.each<Goal['minutes']>([30, 45])(
    "%i minutes: the table's reviews a day within 3 months",
    (minutes) => {
      expect(Math.round(mean(thirdMonthEnd(run(minutes))) / 10) * 10).toBe(
        GOAL_LEVELS[minutes].reviewsIn3Months,
      );
    },
    SLOW,
  );
});
