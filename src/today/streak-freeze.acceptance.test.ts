import { describe, expect, it } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { completeRuns, currentStreak, streakFreeze } from './streak';

// Acceptance, plan Step 1 (the walk). request.md:48 "One missed day in any 7 doesn't break the
// streak"; request.md:49 "Worked out from the stored days"; request.md:83 "Any past day not
// finished is a miss, opened or not ... One miss in any 7 days is forgiven and adds 0. Best streak
// follows." Every run below is counted by hand. Today is 2026-03-10.
const T = '2026-03-10';
const CARDS: StoredCard[] = [
  { key: 'a', front: 'a', back: 'a', tags: [], archived: false, createdAt: 1 },
];
const rec = (day: string, answered: boolean): DayRecord => ({
  ...{ day, reviews: ['a'], newCards: [] },
  answered: answered ? { a: 'right' } : {},
});
const done = (day: string) => rec(day, true);
const open = (day: string) => rec(day, false); // a started but unfinished day
const m = (d: number) => `2026-03-${String(d).padStart(2, '0')}`;
const doneDays = (...ds: number[]) => ds.map((d) => done(m(d)));

describe('a single missed day is forgiven and adds 0 (request.md:83)', () => {
  // request.md:83 "Any past day not finished is a miss, opened or not": both kinds forgiven alike
  it.each([
    { kind: 'no record (not opened)', gap: [] },
    { kind: 'an unfinished record', gap: [open(m(7))] },
  ])('bridges one miss with $kind; the streak counts complete days only', ({ gap }) => {
    const days = [...doneDays(5, 6), ...gap, ...doneDays(8, 9), done(T)];
    expect(completeRuns(days, CARDS, T)).toEqual([{ end: T, length: 5 }]); // "adds 0": 6 days, 5
    expect(currentStreak(days, CARDS, T)).toBe(5);
    expect(streakFreeze(days, CARDS, T)).toEqual({ forgiven: 1, pending: false });
  });

  // request.md:83 "Best streak follows": 03-01..03-06 with 03-04 missed is a run of 5
  it('best streak counts a bridged run', () => {
    const days = [...doneDays(1, 2, 3, 5, 6), done(m(9)), open(T)]; // 03-07, 03-08 missed
    // LT1: bestStreak went with Since you started; the longest completeRuns run is what it read.
    expect(Math.max(...completeRuns(days, CARDS, T).map((r) => r.length))).toBe(5);
    expect(currentStreak(days, CARDS, T)).toBe(1);
  });
});

describe('at most one forgiven miss in any 7 days (request.md:48, :83)', () => {
  // Misses on 03-01 and on 03-<second>; every other day from 02-27 to today done.
  const history = (second: number) => [
    done('2026-02-27'),
    done('2026-02-28'),
    ...[2, 3, 4, 5, 6, 7, 8, 9].filter((d) => d !== second).map((d) => done(m(d))),
    done(T),
  ];

  // 03-01 and 03-04 lie in one 7-day window: the second miss breaks; a fresh run 03-05..03-10
  it('two misses 3 days apart: the second breaks the streak', () => {
    const days = history(4);
    expect(completeRuns(days, CARDS, T)).toEqual([
      { end: m(3), length: 4 }, // 02-27, 02-28, 03-02, 03-03
      { end: T, length: 6 },
    ]);
    expect(currentStreak(days, CARDS, T)).toBe(6);
    expect(streakFreeze(days, CARDS, T)).toEqual({ forgiven: 0, pending: false });
  });

  // 03-01..03-07 is 7 days holding both misses
  it('two misses 6 days apart: the second breaks the streak', () => {
    const days = history(7);
    expect(completeRuns(days, CARDS, T)).toEqual([
      { end: m(6), length: 7 },
      { end: T, length: 3 },
    ]);
    expect(currentStreak(days, CARDS, T)).toBe(3);
  });

  // No 7 days in a row hold both 03-01 and 03-08: both forgiven; 12 days, 10 complete
  it('two misses 7 days apart: both forgiven', () => {
    const days = history(8);
    expect(completeRuns(days, CARDS, T)).toEqual([{ end: T, length: 10 }]);
    expect(currentStreak(days, CARDS, T)).toBe(10);
    expect(streakFreeze(days, CARDS, T)).toEqual({ forgiven: 2, pending: false });
  });

  // Two misses in a row are two in 7 days
  it('two misses in a row break the streak', () => {
    const days = [...doneDays(5, 6, 9), done(T)];
    expect(completeRuns(days, CARDS, T)).toEqual([
      { end: m(6), length: 2 },
      { end: T, length: 2 },
    ]);
    expect(currentStreak(days, CARDS, T)).toBe(2);
  });
});

describe("today's streak while today is unfinished (request.md:83)", () => {
  // Yesterday is one miss, so it doesn't break the streak; an unfinished today neither counts nor
  // breaks it
  it('yesterday missed, today unfinished: the streak stands, pending', () => {
    const days = [...doneDays(6, 7, 8), open(T)];
    expect(currentStreak(days, CARDS, T)).toBe(3);
    expect(streakFreeze(days, CARDS, T)).toMatchObject({ pending: true });
  });

  it('yesterday missed, today done: bridged', () => {
    const days = [...doneDays(6, 7, 8), done(T)];
    expect(completeRuns(days, CARDS, T)).toEqual([{ end: T, length: 4 }]);
    expect(currentStreak(days, CARDS, T)).toBe(4);
    expect(streakFreeze(days, CARDS, T)).toEqual({ forgiven: 1, pending: false });
  });

  it('the day before yesterday and yesterday missed: 0, or 1 once today is done', () => {
    expect(currentStreak([...doneDays(6, 7), open(T)], CARDS, T)).toBe(0);
    expect(currentStreak([...doneDays(6, 7), done(T)], CARDS, T)).toBe(1);
  });

  // 03-06 was forgiven; yesterday 03-09 is a second miss within 7 days
  it('yesterday missed after a miss forgiven 3 days earlier: 0, or 1 once today is done', () => {
    const before = doneDays(3, 4, 5, 7, 8);
    expect(currentStreak([...before, open(T)], CARDS, T)).toBe(0);
    const finished = [...before, done(T)];
    expect(currentStreak(finished, CARDS, T)).toBe(1);
    expect(completeRuns(finished, CARDS, T).at(-1)).toEqual({ end: T, length: 1 });
  });
});

describe('records after today (clock set back) are ignored', () => {
  // request.md:49 "Worked out from the stored days" up to today: a later record can't bridge
  it('a miss after today with a later record changes nothing', () => {
    const days = [...doneDays(8, 9), done(T), done(m(12))]; // 03-11 missing, 03-12 future
    expect(completeRuns(days, CARDS, T)).toEqual([{ end: T, length: 3 }]);
    expect(currentStreak(days, CARDS, T)).toBe(3);
    expect(streakFreeze(days, CARDS, T)).toEqual({ forgiven: 0, pending: false });
  });
});
