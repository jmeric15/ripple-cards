import { describe, expect, it } from 'vitest';
import { mondayOf } from '../schedule/day';
import type { DayRecord } from '../storage/db';
import { answeredCount, bestWeek, sinceMonday, weekBars } from './history';

// Acceptance, plan Step 1 "Week numbers". request.md:134 roadmap T2.2 "Bars for the last 7 days;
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

// request.md:142 "answers per day for the last 7 days (the mock's rolling Thu…Today)"
it('weekBars gives the last 7 days oldest first, a missing day 0, today last', () => {
  const days = [
    rec('2026-03-03', 9),
    rec('2026-03-04', 2),
    rec('2026-03-06', 5),
    rec('2026-03-10', 1),
  ];
  expect(weekBars(days, '2026-03-10')).toEqual([
    { key: '2026-03-04', count: 2 },
    { key: '2026-03-05', count: 0 },
    { key: '2026-03-06', count: 5 },
    { key: '2026-03-07', count: 0 },
    { key: '2026-03-08', count: 0 },
    { key: '2026-03-09', count: 0 },
    { key: '2026-03-10', count: 1 },
  ]);
});

// request.md:156-157 Q4 cards per calendar week; Q-E only complete weeks make a record.
describe('bestWeek', () => {
  it('is undefined before one calendar week is complete', () =>
    expect(bestWeek([rec('2026-03-09', 4), rec('2026-03-10', 2)], '2026-03-10')).toBeUndefined());

  // Weeks from Monday 16 Feb: 3 + 4 = 7; 10; 1 (+ 50 on its Sunday); this week 30.
  const days = [
    rec('2026-02-16', 3),
    rec('2026-02-20', 4),
    rec('2026-02-24', 10),
    rec('2026-03-02', 1),
    rec('2026-03-08', 50),
    rec('2026-03-09', 30),
  ];
  it('is the most cards in one complete week; a week ending today is not complete yet', () =>
    expect(bestWeek(days.slice(0, 5), '2026-03-08')).toBe(10));
  it('counts that week once its Sunday has passed; the current week is left out', () =>
    expect(bestWeek(days, '2026-03-10')).toBe(51));
});

// request.md:147 "Best week yet": this calendar week's cards so far, Monday to today.
describe('sinceMonday', () => {
  const days = [
    rec('2026-03-08', 5),
    rec('2026-03-09', 2),
    rec('2026-03-10', 3),
    rec('2026-03-15', 4),
  ];
  it('on a Monday is that day alone', () => expect(sinceMonday(days, '2026-03-09')).toBe(2));
  it('on a Sunday is the whole week', () => expect(sinceMonday(days, '2026-03-15')).toBe(9));
});
