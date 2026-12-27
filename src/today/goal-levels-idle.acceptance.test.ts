import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GOAL_MINUTES, isGoal, NEW_WORDS_BATCH, newWordsFor, type Goal } from '../schedule/goal';
import type { DaysCursor, StoredCard } from '../storage/db';
import { idleGapDays } from './streak';

// Acceptance, intensity ladder IL1 plan v2 Step 2 (src/today/streak.ts: the idle-day check reads one
// board, not the 10-a-day maximum). plan.md = .git/pr-cycle/feat__goal-levels/plan.md. Sources:
// - request.md:27-28 "Check everything that reads the goal or the 10-a-day maximum: the streak's
//   idle-day check (today/streak.ts)".
// - plan.md:172-178 "streak.ts:39 passes NEW_WORDS_BATCH (any positive cap gives the same answer,
//   A3) … A test: the shortest goal (5 min) with no reviews has room for one board
//   (newWordsFor(0, { minutes: 5 }) >= NEW_WORDS_BATCH), so the check stays right for every level;
//   existing idle-gap tests stay green unchanged."
// - plan.md:89-91 (A3) "every level fits at least one board on a day with no reviews (5 min = 300 s
//   ≥ 100 s)".
// By hand: a board is 5 words × 20 s = 100 s; the shortest level, 5 minutes, is 300 s.

const SIX: Goal['minutes'][] = [5, 10, 15, 20, 30, 45]; // request.md:13-14

describe('every level has room for one board on a day with no reviews (plan Step 2)', () => {
  // request.md:22 "New words still come 5 at a time (one Matching board)"
  it('a board is 5 new words', () => {
    expect(NEW_WORDS_BATCH).toBe(5);
  });

  // plan.md:176-177; the six levels are goals, so the idle-day check (no goal of its own) holds
  // for each of them
  it.each(SIX)('%i minutes, no reviews: at least one board of new words', (minutes) => {
    expect(GOAL_MINUTES).toContain(minutes);
    expect(isGoal({ minutes })).toBe(true);
    expect(newWordsFor(0, { minutes })).toBeGreaterThanOrEqual(5);
  });
});

// Regression guards (pass before and after): the idle-day rule is the same for every level, since a
// gap day with a word waiting has room for it under any goal (plan.md:178 "existing idle-gap tests
// stay green unchanged"). Days in UTC; the last record is 2027-01-01, today 2027-01-04.
const LAST = '2027-01-01';
const TODAY = '2027-01-04';
const lastRecord = { openCursor: async () => ({ key: LAST }) } as unknown as DaysCursor;
const word = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{
    key,
    front: key,
    back: `back ${key}`,
    tags: [],
    archived: false,
    createdAt: 1,
    deck: 'Russian',
  },
  ...extra,
});
const DUE_3RD = Date.UTC(2027, 0, 3, 8); // due on 2027-01-03

describe('idleGapDays: a gap day is idle only with nothing due and no new word waiting (plan Step 2)', () => {
  beforeEach(() => {
    vi.stubEnv('TZ', 'UTC');
  });
  afterEach(() => vi.unstubAllEnvs());

  it('a gap day with one new word waiting is not idle', async () => {
    expect(await idleGapDays(lastRecord, TODAY, [word('n00')])).toEqual([]);
  });

  it('with no new word waiting, the gap days before the first review are idle', async () => {
    const schedule = { due: DUE_3RD, lastReview: DUE_3RD - 86_400_000 };
    const review = word('r00', {
      schedule: { ...schedule, stability: 1, difficulty: 5, reps: 1, lapses: 0 },
    });
    expect(await idleGapDays(lastRecord, TODAY, [review])).toEqual([
      { day: '2027-01-02', reviews: [], newCards: [], answered: {}, complete: true },
    ]);
  });
});
