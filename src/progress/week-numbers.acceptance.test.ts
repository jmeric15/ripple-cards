import { describe, expect, it } from 'vitest';
import { mondayOf } from '../schedule/day';
import type { DayRecord } from '../storage/db';
import { answeredCount } from './history';

// Acceptance, plan Step 1 "Week numbers" (LT1: weekBars, bestWeek and sinceMonday went with This
// week). request.md:134 roadmap T2.2 "Bars for the last 7 days;
// best-week record (calendar weeks)"; request.md:156-157 Gate 1 Q4 "record in cards answered; bars
// over the last 7 days; record over calendar weeks (Mon–Sun)", Q-E "shows once one calendar week is
// complete". 2026-02-16, 03-02 and 03-09 are Mondays; 2026-03-08 and 03-15 are Sundays.
/** A day with `n` cards answered, the first wrong: Q4 counts cards answered, not right answers. */
const rec = (day: string, n: number): DayRecord => ({
  ...{ day, reviews: [], newCards: [] },
  answered: Object.fromEntries(
    Array.from({ length: n }, (_, i) => [
      `c${i}`,
      i === 0 ? ('wrong' as const) : ('right' as const),
    ]),
  ),
});

describe('mondayOf (calendar weeks Mon–Sun, request.md:157)', () => {
  it('takes a Sunday back to its Monday', () => expect(mondayOf('2026-03-08')).toBe('2026-03-02'));
  it('keeps a Monday', () => expect(mondayOf('2026-03-09')).toBe('2026-03-09'));
});

// request.md:156 Q4 "record in cards answered": a wrong answer is still a card answered.
it('answeredCount counts every card answered, wrong included', () =>
  expect(answeredCount(rec('2026-03-09', 3))).toBe(3));
