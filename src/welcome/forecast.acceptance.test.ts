import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import { isTypedReview } from '../schedule/stage';
import { forecastLine, reviewRatios, simulateReviews } from './forecast';

// Acceptance, plan step 1 ("Forecast"). request.md:58-59 'A forecast line: "15 new a day ≈ 150
// reviews a day within a month", worked out from FSRS defaults and described as a rough guide.'
// The 150 example is flagged wrong in plan.md "Flagged before planning"; the expected ranges come
// from that hand simulation (an independent source): month ratio 4.6-4.9, month ratio 3.0 with no
// wrong answers; request.md:68 (Gate 1, answer 1): three months ≈10, so 15 a day → [130, 170].
// M13 13.1 grades right answers at Build and above Good: the milestone plan's simulation gives three
// months 9.7 → 7.8 and 15 a day 145 → 115, so those two bounds move to [7, 9] and [100, 130].
const DAY = 86_400_000;
const numbers = (line: string) => [...line.matchAll(/\d+/g)].map(([n]) => Number(n));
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

describe('reviewRatios (plan step 1)', () => {
  // plan.md Tests: month in [4, 6] (hand simulation 4.6-4.9)
  it('after a month: about 4 to 6 reviews a day per new word a day', () => {
    const { month } = reviewRatios();
    expect(month).toBeGreaterThanOrEqual(4);
    expect(month).toBeLessThanOrEqual(6);
  });

  // plan.md Tests: threeMonths above month; request.md:68 the three-month ratio is ≈10
  it('after three months the figure is higher than after one', () => {
    const { month, threeMonths } = reviewRatios();
    expect(Number.isFinite(threeMonths)).toBe(true);
    expect(threeMonths).toBeGreaterThan(month);
  });

  // 13.1 (milestone plan: 9.7 → 7.8 once Build and above grade Good); was ≈10, request.md:68
  it('after three months: about 7 to 9 reviews a day per new word a day', () => {
    const { threeMonths } = reviewRatios();
    expect(threeMonths).toBeGreaterThanOrEqual(7);
    expect(threeMonths).toBeLessThanOrEqual(9);
  });
});

describe('forecastLine (plan step 1)', () => {
  // request.md:58-59 the 15-a-day example, "described as a rough guide"; month range plan.md
  // Tests; three-month range request.md:68 (Gate 1, answer 1)
  // 13.1: the three-month figure moves to [100, 130] (milestone plan: 145 → 115)
  it('15 a day: about 60-90 reviews after a month and 100-130 after three, a rough guide', () => {
    const line = forecastLine(15);
    const [month, threeMonths, ...rest] = numbers(line);
    expect(rest).toEqual([]);
    expect(month).toBeGreaterThanOrEqual(60);
    expect(month).toBeLessThanOrEqual(90);
    expect(threeMonths).toBeGreaterThanOrEqual(100);
    expect(threeMonths).toBeLessThanOrEqual(130);
    expect(line).toMatch(/rough guide/i);
    expect(line).toMatch(
      /^About \d+ reviews a day after a month, and about \d+ after three months/,
    );
  });

  // plan step 1: "rounded to the nearest 5 (minimum 5)"
  it.each([1, 7, 15, 23, 50])('%i a day gives multiples of 5, at least 5', (goal) => {
    const found = numbers(forecastLine(goal));
    expect(found).toHaveLength(2);
    for (const n of found) {
      expect(n % 5).toBe(0);
      expect(n).toBeGreaterThanOrEqual(5);
    }
  });

  // plan step 1: 0 → the no-new-words line
  it('0 a day says only words you already have are reviewed', () => {
    expect(forecastLine(0).replace(/’/g, "'")).toBe(
      "No new words: you'll only review words you already have.",
    );
  });

  // plan.md Tests: 1 → "About 5"
  it('1 a day: about 5 reviews a day after a month', () => {
    expect(forecastLine(1)).toMatch(/^About 5 reviews a day after a month/);
  });

  // plan.md Tests: 50 → numbers, no NaN; the month range is 50 × the [4, 6] bound
  it('50 a day (the Settings maximum) gives real numbers', () => {
    const line = forecastLine(50);
    expect(line).not.toMatch(/NaN|Infinity|undefined/);
    const [month, threeMonths] = numbers(line);
    expect(month).toBeGreaterThanOrEqual(200);
    expect(month).toBeLessThanOrEqual(300);
    expect(threeMonths).toBeGreaterThan(month);
  });

  // plan.md Tests: "the same in Europe/London and America/New_York" (a fresh module each: no memo)
  it('is the same in Europe/London and America/New_York', async () => {
    const lineIn = async (tz: string) => {
      vi.stubEnv('TZ', tz);
      vi.resetModules();
      const fresh = await import('./forecast');
      return fresh.forecastLine(15);
    };
    const london = await lineIn('Europe/London');
    expect(await lineIn('America/New_York')).toBe(london);
  });
});
