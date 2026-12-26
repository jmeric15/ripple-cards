import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import { isTypedReview } from '../schedule/stage';
import { simulateReviews } from './forecast';

// Acceptance, plan step 1 ("Forecast"): the simulated learner the journey's stops are tuned against.
// The expected ranges come from a hand simulation (an independent source): month ratio 3.0 with no
// wrong answers. M15 15.5b-1 removed the first run's forecast line and its ratios.
const DAY = 86_400_000;
const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
/** Days 24-30 of a run (1-based), the plan's month window. */
const monthWindow = (perDay: number[]) => perDay.slice(23, 30);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('isTypedReview (plan step 1: the stage rule in one place)', () => {
  const schedule = (intervalDays: number): Schedule => ({
    ...{ lastReview: Date.UTC(2026, 0, 1), due: Date.UTC(2026, 0, 1) + intervalDays * DAY },
    ...{ stability: 3, difficulty: 5, reps: 1, lapses: 0 },
  });

  // TYPING_DAYS = 7 (src/schedule/stage.acceptance.test.ts): under 7 days is multiple choice
  it.each([
    [0, false],
    [6.99, false],
    [7, true],
    [30, true],
  ])('an interval of %s days is typed: %s', (days, typed) => {
    expect(isTypedReview(schedule(days))).toBe(typed);
  });
});

describe('simulateReviews (plan step 1)', () => {
  it('gives one count per day, each a whole number of reviews', () => {
    const perDay = simulateReviews(10, 30, 10);
    expect(perDay).toHaveLength(30);
    for (const n of perDay) {
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(0);
    }
  });

  // An empty deck that gets no new words never has anything to review.
  it('with 0 new a day there is nothing to review', () => {
    expect(simulateReviews(0, 30, 10)).toEqual(Array(30).fill(0));
  });

  // plan.md Tests: "with no wrong answers the month ratio is 3.0"
  it('with no wrong answers, 10 new a day gives about 3 reviews per new word on days 24-30', () => {
    const ratio = mean(monthWindow(simulateReviews(10, 30, 0))) / 10;
    expect(Math.abs(ratio - 3.0)).toBeLessThan(0.3);
  });

  // A wrong answer brings a card back sooner, so wrong answers must add reviews (a simulation
  // that ignored wrongEvery would give the 3.0 above).
  it('wrong answers raise the month figure above the no-wrong-answers one', () => {
    const withWrong = mean(monthWindow(simulateReviews(10, 30, 10)));
    const without = mean(monthWindow(simulateReviews(10, 30, 0)));
    expect(withWrong).toBeGreaterThan(without);
  });

  // plan step 1: "fixed epoch days and plain DAY_MS arithmetic … the same in every time zone"
  it('is the same in Europe/London and America/New_York', () => {
    vi.stubEnv('TZ', 'Europe/London');
    const london = simulateReviews(15, 40, 10);
    vi.stubEnv('TZ', 'America/New_York');
    expect(simulateReviews(15, 40, 10)).toEqual(london);
  });
});
