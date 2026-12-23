import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import { completeRuns, currentStreak } from './streak';
import { loadToday } from './todayActions';

// Acceptance, plan Step 1. request.md "Approved milestone plan, step 2.1": "a pure
// `completeRuns(days, cards, today)` over day records; readStreak changes to read every day record
// up to today ... and take the run ending today or yesterday from it" and "Tests: zero days, one
// day, today unfinished, future-dated records (clock set back), a missed day (missing key) vs an
// idle back-filled day". Every run below is counted by hand.
const T = '2026-03-10';
const CARDS: StoredCard[] = [
  { key: 'a', front: 'a', back: 'a', tags: [], archived: false, createdAt: 1 },
];
const rec = (day: string, answered: string[]): DayRecord => ({
  ...{ day, reviews: ['a'], newCards: [] },
  answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
});
const done = (day: string) => rec(day, ['a']);
const open = (day: string) => rec(day, []);
const idle = (day: string): DayRecord => ({ ...rec(day, []), reviews: [], complete: true });

describe('completeRuns and currentStreak (plan Step 1)', () => {
  // "zero days"
  it('no records: no runs, streak 0', () => {
    expect(completeRuns([], CARDS, T)).toEqual([]);
    expect(currentStreak([], CARDS, T)).toBe(0);
  });

  // "one day"
  it('one complete day today: one run of 1', () => {
    expect(completeRuns([done(T)], CARDS, T)).toEqual([{ end: T, length: 1 }]);
    expect(currentStreak([done(T)], CARDS, T)).toBe(1);
  });

  // "today unfinished": skipped, so the run ending yesterday counts
  it('an unfinished today neither counts nor breaks', () => {
    const days = [done('2026-03-07'), done('2026-03-08'), done('2026-03-09'), open(T)];
    expect(completeRuns(days, CARDS, T)).toEqual([{ end: '2026-03-09', length: 3 }]);
    expect(currentStreak(days, CARDS, T)).toBe(3);
  });

  // "future-dated records (clock set back)": "records after today ignored as readStreak does"
  it('ignores a record dated after today', () => {
    const days = [done('2026-03-09'), done(T), done('2026-03-11')];
    expect(completeRuns(days, CARDS, T)).toEqual([{ end: T, length: 2 }]);
    expect(currentStreak(days, CARDS, T)).toBe(2);
  });

  // "a missed day (missing key) vs an idle back-filled day"; M8 6.4b: one missed day in any 7 is forgiven and adds nothing.
  it('a missing day is forgiven and adds nothing; an idle back-filled day counts', () => {
    const around = (gap: DayRecord[]) => [
      done('2026-03-05'),
      done('2026-03-06'),
      ...gap,
      done('2026-03-08'),
      done('2026-03-09'),
    ];
    expect(completeRuns(around([]), CARDS, T)).toEqual([{ end: '2026-03-09', length: 4 }]);
    const joined = completeRuns(around([idle('2026-03-07')]), CARDS, T);
    expect(joined).toEqual([{ end: '2026-03-09', length: 5 }]);
  });

  // "take the run ending today or yesterday"; M8 6.4b: one missed day in any 7 is forgiven and adds nothing. A run ending the day
  // before yesterday still stands while today is unfinished: finishing today forgives yesterday
  it('a run ending the day before yesterday stands while today is unfinished', () => {
    const days = [done('2026-03-07'), done('2026-03-08'), open(T)];
    expect(completeRuns(days, CARDS, T)).toEqual([{ end: '2026-03-08', length: 2 }]);
    expect(currentStreak(days, CARDS, T)).toBe(2);
  });
});

// "readStreak changes to read every day record up to today"; plan Step 1 "TodayState ready gains
// `days?: DayRecord[]` — every record up to today, oldest first".
describe('loadToday hands Today every day record up to today (plan Step 1)', () => {
  afterEach(() => (vi.unstubAllGlobals(), vi.unstubAllEnvs()));
  it('returns past records and today, oldest first, without the future one', async () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('localStorage', undefined);
    const db = await getDb();
    // Due 14:00 JST today, so today's record is built unfinished.
    const schedule = { due: Date.UTC(2026, 2, 10, 5), stability: 3, difficulty: 5, reps: 1 };
    await db.put('cards', { ...CARDS[0], schedule: { ...schedule, lapses: 0, lastReview: 0 } });
    for (const d of ['2026-03-08', '2026-03-09', '2026-03-12']) await db.put('days', done(d));
    const state = await loadToday(Date.UTC(2026, 2, 10, 3)); // 12:00 JST on 2026-03-10
    expect(state).toMatchObject({ status: 'ready', streak: 2 });
    const days = state.status === 'ready' ? (state.days ?? []) : [];
    expect(days.map((d) => d.day)).toEqual(['2026-03-08', '2026-03-09', T]);
  });
});
