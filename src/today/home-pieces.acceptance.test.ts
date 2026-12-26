import { describe, expect, it } from 'vitest';
import { stepsToday } from '../progress/journey';
import type { Level } from '../schedule/stage';
import type { DayRecord, StoredCard } from '../storage/db';
import { minutesLeft, type TodayRound } from './rounds';

// Acceptance, plan.md Step 1 "Pure pieces" (minutesLeft, stepsToday) as changed by plan review r1
// R1-7 (minutesLeft cases); heroRound's cases are nowRound's in no-start-button.acceptance (M14
// 14.3b-2); todayDate went with the band (M14 14.4b). request.md:68-69 "estimate + '+14 steps
// today'".

/** A round of the day with only the fields these pieces read; no cards needed. */
const round = (done: number, total: number, estimate = 0): TodayRound => ({
  stages: [],
  cards: [],
  done,
  total,
  right: done,
  complete: done === total,
  estimate,
});

describe('minutesLeft: whole minutes, rounded up, of the open rounds (plan R1-7)', () => {
  it.each([
    [0, 0],
    [1, 1],
    [299, 5],
    [300, 5],
    [301, 6],
  ])('%i s left → %i min', (seconds, minutes) => {
    expect(minutesLeft([round(0, 10, seconds)])).toBe(minutes);
  });

  // 17.0 (plan gate Q1, 2026-12-26, replacing M14 14.3a-3's "the count is the sum of the rows"):
  // 30 s and 30 s rows read 1 min each, but the count is 60 s rounded up once: 1.
  it('sums the seconds, then rounds up once', () => {
    expect(minutesLeft([round(9, 10, 30), round(9, 10, 30)])).toBe(1);
  });

  it('no rounds → 0', () => {
    expect(minutesLeft([])).toBe(0);
  });
});

describe('stepsToday (plan Step 1)', () => {
  // Steps by hand: a card with best b gives b − 1.
  const cards = (n: number, best: Level): StoredCard[] =>
    Array.from({ length: n }, (_, i) => ({
      ...{ key: `k${i}`, front: `k${i}`, back: `b${i}`, tags: [] },
      ...{ archived: false, createdAt: 1, best },
    }));
  const day = (stepsAtStart?: number): DayRecord => ({
    ...{ day: '2026-12-22', reviews: [], newCards: [], answered: {} },
    ...(stepsAtStart === undefined ? {} : { stepsAtStart }),
  });

  it('14 cards at best 2 from a start of 0 → 14', () => {
    expect(stepsToday(day(0), cards(14, 2))).toBe(14);
  });

  // 10 cards at best 3 = 20 steps; started at 6.
  it('counts from the stored start: 20 − 6 → 14', () => {
    expect(stepsToday(day(6), cards(10, 3))).toBe(14);
  });

  it('no stepsAtStart (a day stored before 6.3a) → 0', () => {
    expect(stepsToday(day(), cards(14, 2))).toBe(0);
  });

  it('no change today → 0', () => {
    expect(stepsToday(day(14), cards(14, 2))).toBe(0);
  });

  // Words deleted since the day began: 5 steps now, 12 at the start; never negative.
  it('below the start → 0, not negative', () => {
    expect(stepsToday(day(12), cards(5, 2))).toBe(0);
  });
});
