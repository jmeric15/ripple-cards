import { describe, expect, it } from 'vitest';
import { GOAL_LEVELS, goalFromNewPerDay, newWordsFor, NEW_WORDS_BATCH, type Goal } from './goal';

// Acceptance, M15 15.3 plan step 2 (the goal engine in `schedule/goal.ts`). Design
// (.git/ripple-m13-16-design.md:42-52) "How many new words: a daily time goal": ":43 Daily goal: 10,
// 15 or 20 minutes (default 15) … (30 dropped …)", ":46 Reviews always come first", ":48 New words
// fill the time left, 5 at a time (one Matching board), at most 10 a day", ":50 No new words when
// reviews alone fill the goal". Milestone plan (.git/ripple-m13-16-plan.md:128-131): "newWordsFor
// (reviewSeconds, goal): 5 at a time while they fit what reviews leave of the goal, at most 10, else
// 0; Goal is a non-numeric type (10 | 15 | 20 minutes as a record), so stale numeric callers fail to
// compile; the old-setting mapping (Q3)"; :206 "15.3 newWordsFor edges (0 s left, exactly one
// batch, the cap)". Plan gate answer 3 (request.md:49-51): "0–4 → 10 min, 5–10 → 15 min, 11+ → 20
// min (a stored 0 starts getting new words)".
//
// Seconds worked by hand: a goal of 10 / 15 / 20 minutes is 600 / 900 / 1200 s; a new word costs
// today's 20 s (design :46-47 "today's per-game seconds"; rounds.ts SECONDS.new), so one batch of 5
// is 100 s and two batches (the day's 10) 200 s.

describe('new words come 5 at a time, at most 10 a day (plan step 2)', () => {
  // design :48 "5 at a time (one Matching board), at most 10 a day"
  // Intensity ladder IL1: the maximum is per level; these three goals keep 10 (feat__goal-levels
  // request.md:20 "Light, Regular and Keen behave exactly as now, at most 10 new words a day").
  it('a batch is 5 words and a 10, 15 or 20-minute day holds at most 10', () => {
    expect(NEW_WORDS_BATCH).toBe(5);
    expect(
      [10, 15, 20].map((minutes) => GOAL_LEVELS[minutes as Goal['minutes']].newWordsMax),
    ).toEqual([10, 10, 10]);
  });
});

describe('newWordsFor: new words fill what reviews leave of the goal (plan step 2)', () => {
  // design :46 reviews first, :48 whole batches of 5 that fit what's left, at most 10, :50 none
  // when reviews alone fill the goal; milestone plan :206 edges "0 s left, exactly one batch, the cap"
  it.each<[Goal['minutes'], number, number, string]>([
    [10, 0, 10, 'no reviews: 600 s left would fit 30, capped at 10'],
    [10, 300, 10, '300 s left: a batch past the cap, still 10'],
    [10, 400, 10, '200 s left: exactly two batches'],
    [10, 401, 5, '199 s left: one whole batch (5 at a time, not 9)'],
    [10, 500, 5, '100 s left: exactly one batch'],
    [10, 501, 0, '99 s left: a second short of one batch'],
    [10, 600, 0, '0 s left: reviews fill the goal'],
    [10, 601, 0, 'reviews run over the goal'],
    [15, 0, 10, 'no reviews: 900 s left would fit 45, capped at 10'],
    [15, 600, 10, '300 s left: a batch past the cap, still 10'],
    [15, 700, 10, '200 s left: exactly two batches'],
    [15, 701, 5, '199 s left: one whole batch (5 at a time, not 9)'],
    [15, 800, 5, '100 s left: exactly one batch'],
    [15, 801, 0, '99 s left: a second short of one batch'],
    [15, 900, 0, '0 s left: reviews fill the goal'],
    [15, 901, 0, 'reviews run over the goal'],
    [20, 0, 10, 'no reviews: 1200 s left would fit 60, capped at 10'],
    [20, 900, 10, '300 s left: a batch past the cap, still 10'],
    [20, 1000, 10, '200 s left: exactly two batches'],
    [20, 1001, 5, '199 s left: one whole batch (5 at a time, not 9)'],
    [20, 1100, 5, '100 s left: exactly one batch'],
    [20, 1101, 0, '99 s left: a second short of one batch'],
    [20, 1200, 0, '0 s left: reviews fill the goal'],
    [20, 1201, 0, 'reviews run over the goal'],
    [20, Number.MAX_VALUE, 0, 'the longest finite review time'],
  ])('%i-minute goal, %d s of reviews: %i new words (%s)', (minutes, reviewSeconds, words) => {
    expect(newWordsFor(reviewSeconds, { minutes })).toBe(words);
  });

  // Fail loudly at boundaries (the user's code standards; plan step 2 "Throws a RangeError naming
  // the value"; plan Unsettled 2's recommendation, which request.md:73 says to take at each gate)
  it.each([NaN, Infinity, -Infinity, -1])(
    'throws a RangeError naming review seconds of %s',
    (reviewSeconds) => {
      const goal: Goal = { minutes: 15 };
      expect(() => newWordsFor(reviewSeconds, goal)).toThrow(RangeError);
      expect(() => newWordsFor(reviewSeconds, goal)).toThrow(String(reviewSeconds));
    },
  );
});

describe('goalFromNewPerDay: the old New cards per day becomes a goal (plan step 2)', () => {
  // request.md:49-51 "0–4 → 10 min, 5–10 → 15 min, 11+ → 20 min"; 50 is the old setting's largest
  // stored value (queue.ts NEW_PER_DAY_MAX)
  it.each([
    [0, 10],
    [1, 10],
    [4, 10],
    [5, 15],
    [10, 15],
    [11, 20],
    [50, 20],
  ])('%i new cards a day becomes a %i-minute goal', (newPerDay, minutes) => {
    expect(goalFromNewPerDay(newPerDay)).toEqual({ minutes });
  });

  // milestone plan :239-240 "5–10 → 15 min (the old default lands on the new default)"; design :43
  // "(default 15)"
  it('the old default, 10 a day, lands on the new default, 15 minutes', () => {
    // 15.5b: NEW_PER_DAY_DEFAULT went; the old default was 10 (project-plan "default 10 (0–50)")
    expect(goalFromNewPerDay(10)).toEqual({ minutes: 15 });
  });

  // request.md:50 "(a stored 0 starts getting new words)"; milestone plan :240 "A stored 0 gets new
  // words again: the goal has no "none"". 10 minutes with no reviews: 600 s, capped at 10.
  it('a stored 0 gets new words again', () => {
    expect(newWordsFor(0, goalFromNewPerDay(0))).toBe(10);
  });

  // plan step 2 "Throws a RangeError for a value that isn't a whole number from 0 to
  // NEW_PER_DAY_MAX (reuses assertNewPerDay)"; plan Unsettled 2's recommendation (request.md:73)
  it.each([51, -1, 2.5])('throws a RangeError naming a stored value of %s', (newPerDay) => {
    expect(() => goalFromNewPerDay(newPerDay)).toThrow(RangeError);
    expect(() => goalFromNewPerDay(newPerDay)).toThrow(String(newPerDay));
  });
});

describe('a goal is a record, not a number (plan step 2)', () => {
  // milestone plan :130-131 "Goal is a non-numeric type (10 | 15 | 20 minutes as a record), so
  // stale numeric callers fail to compile"; design :43-44 "10, 15 or 20 minutes … (30 dropped …)".
  // vitest doesn't type-check: `npm run build` (tsc covers tests, milestone plan :203) fails if a
  // line marked @ts-expect-error compiles.
  // Intensity ladder IL1: 30 minutes became Intense, so the no-level case moves to 25.
  it('a number, or a 25-minute goal, fails to compile; a goal is never a number', () => {
    // @ts-expect-error a number (minutes, or an old New cards per day) is not a Goal
    const staleCaller = () => newWordsFor(100, 15);
    // @ts-expect-error 25 minutes is no level: a goal is 5, 10, 15, 20, 30 or 45
    const noLevel: Goal = { minutes: 25 };
    const goal = goalFromNewPerDay(10);
    // @ts-expect-error a Goal can't be read as a number of minutes
    const minutes: number = goal;
    expect(minutes).not.toBeTypeOf('number');
    expect([staleCaller, noLevel]).toHaveLength(2); // used, never called: tsc makes the checks
  });
});
