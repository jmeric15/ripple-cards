import { describe, expect, it } from 'vitest';
import { stepsToday } from '../progress/journey';
import { todayDate } from '../schedule/day';
import type { Level } from '../schedule/stage';
import type { DayRecord, StoredCard } from '../storage/db';
import { heroRound, minutesLeft, type TodayRound } from './rounds';

// Acceptance, plan.md Step 1 "Pure pieces" (heroRound, minutesLeft, todayDate, stepsToday) as
// changed by plan review r1 R1-5 (todayDate pure) and R1-7 (minutesLeft cases). request.md:69
// "primary button Start/Continue Round N (first round with answers left, else first open)";
// request.md:68-69 "estimate + '+14 steps today'"; request.md:79 date "Tuesday 22 December".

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
const OPEN = round(0, 10, 80);
const PART = round(4, 10, 48);
const DONE = round(10, 10);

describe('heroRound: which round the primary button opens (plan Step 1)', () => {
  it('none started: Start the first round', () => {
    expect(heroRound([OPEN, OPEN, OPEN])).toEqual({ index: 0, action: 'Start' });
  });

  it('one part-done after a done round: Continue that one', () => {
    expect(heroRound([DONE, PART, OPEN])).toEqual({ index: 1, action: 'Continue' });
  });

  // Rows open any round, so two can be part-done.
  it('two part-done: Continue the first of them', () => {
    expect(heroRound([PART, PART, OPEN])).toEqual({ index: 0, action: 'Continue' });
  });

  it('a part-done round wins over an untouched earlier one', () => {
    expect(heroRound([OPEN, PART, OPEN])).toEqual({ index: 1, action: 'Continue' });
  });

  it('earlier rounds done, none part-done: Start the first open one', () => {
    expect(heroRound([DONE, DONE, OPEN])).toEqual({ index: 2, action: 'Start' });
  });

  it('all complete: nothing to start', () => {
    expect(heroRound([DONE, DONE])).toBeUndefined();
  });

  it('no rounds: nothing to start', () => {
    expect(heroRound([])).toBeUndefined();
  });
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

  // M14 14.3a-3 (Gate 1: the count is the sum of the rows): 30 s and 30 s rows read 1 min each, so
  // the count reads 2, not 1 (60 s rounded once).
  it('rounds each round up, then sums, so the count matches the rows', () => {
    expect(minutesLeft([round(9, 10, 30), round(9, 10, 30)])).toBe(2);
  });

  it('no rounds → 0', () => {
    expect(minutesLeft([])).toBe(0);
  });
});

describe('todayDate (plan R1-5)', () => {
  it('22 Dec 2026 → "Tuesday 22 December"', () => {
    expect(todayDate(new Date(2026, 11, 22, 12).getTime())).toBe('Tuesday 22 December');
  });

  // Local calendar day: one minute after local midnight is still the 1st.
  it('just after local midnight reads the new day', () => {
    expect(todayDate(new Date(2027, 0, 1, 0, 1).getTime())).toBe('Friday 1 January');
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
