import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localDayKey, localKeyStart } from '../schedule/day';
import { getDb } from '../storage/connection';
import { completeRuns } from './streak';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import { loadToday } from './todayActions';

// Acceptance, plan step 1: each day the app wasn't opened is judged by its own queue.
// request.md:83 "Any past day not finished is a miss, opened or not; an unopened day with nothing
// due or new counts as done, judged day by day (adds 6.4a)". The freeze itself (request.md:83 "One
// miss in any 7 days is forgiven") is a later part, so a missed yesterday still gives streak 0 here
// (plan.md:47 "Streak stays 0"). Harness as in streak.test.ts; Tokyo (UTC+9, no DST) unless pinned.
const NOW = Date.UTC(2026, 2, 10, 3); // 12:00 JST on 2026-03-10
const TODAY = '2026-03-10';
const OLD = Date.UTC(2025, 0, 1);
const noonJst = (day: number) => Date.UTC(2026, 2, day, 3); // 12:00 JST on 2026-03-<day>

const due = (key: string, at: number): StoredCard => ({
  ...{ key, front: key, back: key, tags: [], archived: false, createdAt: OLD },
  schedule: { due: at, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: OLD },
});
const finished = (day: string): DayRecord => ({
  day,
  reviews: ['a'],
  newCards: [],
  answered: { a: 'right' },
});
// plan.md:23-24: the record written for an idle gap day
const idle = (day: string): DayRecord => ({
  day,
  reviews: [],
  newCards: [],
  answered: {},
  complete: true,
});
const seed = async (cards: StoredCard[], days: DayRecord[]) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  for (const d of days) await db.put('days', d);
};
const storedDays = async () => {
  const db = await openRippleDb();
  const days = await db.getAll('days');
  db.close();
  return days;
};
const pinZone = (zone: string) => {
  vi.stubEnv('TZ', zone);
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);
};

beforeEach(() => {
  pinZone('Asia/Tokyo');
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', undefined);
});
afterEach(async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('loadToday: gap days judged one by one (plan step 1)', () => {
  // Gap 03-07, 03-08, 03-09 after a finished 03-06; one card falls due on one gap day. The days
  // before it had nothing due or new, so each is done (request.md:83 "judged day by day"); the
  // busy day and the ones after it were missed (request.md:83 "not finished is a miss").
  // M8 6.4b: a miss on the last gap day alone (yesterday) is forgivable while today is unfinished
  it.each([
    { name: 'the last gap day', on: 9, filled: ['2026-03-07', '2026-03-08'], streak: 3 },
    { name: 'the middle gap day', on: 8, filled: ['2026-03-07'], streak: 0 },
    { name: 'the first gap day', on: 7, filled: [], streak: 0 },
  ])('fills only the idle days before a card due on $name', async ({ on, filled, streak }) => {
    await seed([due('a', noonJst(on))], [finished('2026-03-06')]);
    expect(await loadToday(NOW)).toMatchObject({ status: 'ready', streak });
    const stored = await storedDays();
    expect(stored.map((d) => d.day)).toEqual(['2026-03-06', ...filled, TODAY]);
    expect(stored.slice(1, -1)).toEqual(filled.map(idle));
  });

  // plan.md:39 "long idle gap (e.g. 30 days) → all filled": finished 02-08, idle 02-09..03-09 (29
  // days), today unfinished → 1 + 29 = 30
  it('fills a 29-day idle gap and counts every day of it', async () => {
    await seed([due('a', Date.UTC(2026, 2, 10, 5))], [finished('2026-02-08')]);
    expect(await loadToday(NOW)).toMatchObject({ streak: 30 });
    const keys = (await storedDays()).map((d) => d.day);
    expect(keys).toHaveLength(31);
    expect(keys.slice(0, 3)).toEqual(['2026-02-08', '2026-02-09', '2026-02-10']);
    expect(keys.slice(-2)).toEqual(['2026-03-09', TODAY]);
  });

  // plan.md:40-41 best streak includes the idle prefix: finished 03-05, 03-06 + idle 03-07, 03-08,
  // then 03-09 missed (card due) → best 4; current 4 since M8 6.4b (yesterday's miss forgivable)
  it('counts the idle days before a missed one in the best streak', async () => {
    await seed([due('a', noonJst(9))], [finished('2026-03-05'), finished('2026-03-06')]);
    const state = await loadToday(NOW);
    expect(state).toMatchObject({ status: 'ready', streak: 4 });
    if (state.status !== 'ready' || !state.days) throw new Error('not ready');
    // LT1: bestStreak went with Since you started; the longest completeRuns run is what it read.
    expect(Math.max(...completeRuns(state.days, state.cards, TODAY).map((r) => r.length))).toBe(4);
  });

  // plan.md:45-46: London's 23 h day 03-29. Today 03-29 12:00 BST, gap 03-27, 03-28 after a
  // finished 03-26; a card due 23:30 GMT on 03-28 makes only 03-28 busy, so 03-27 is filled.
  it('judges each gap day by its own local day across a DST change', async () => {
    pinZone('Europe/London');
    await seed([due('a', Date.UTC(2026, 2, 28, 23, 30))], [finished('2026-03-26')]);
    // M8 6.4b: 03-28's miss is forgivable while today is unfinished: 03-26 + 03-27
    expect(await loadToday(Date.UTC(2026, 2, 29, 11))).toMatchObject({ streak: 2 });
    const keys = (await storedDays()).map((d) => d.day);
    expect(keys).toEqual(['2026-03-26', '2026-03-27', '2026-03-29']);
  });
});

describe('localKeyStart (plan step 1)', () => {
  // plan.md:17-18 "epoch ms of the local midnight starting day `key`", "the inverse of
  // localDayKey at a day's start"; plan.md:42 DST days (23/25 h). UTC literals worked out by hand.
  it.each([
    { zone: 'America/New_York', key: '2026-03-07', start: Date.UTC(2026, 2, 7, 5) }, // EST
    { zone: 'America/New_York', key: '2026-03-08', start: Date.UTC(2026, 2, 8, 5) }, // 23 h day
    { zone: 'America/New_York', key: '2026-03-09', start: Date.UTC(2026, 2, 9, 4) }, // EDT
    { zone: 'America/New_York', key: '2026-11-01', start: Date.UTC(2026, 10, 1, 4) }, // 25 h day
    { zone: 'America/New_York', key: '2026-11-02', start: Date.UTC(2026, 10, 2, 5) },
    { zone: 'Europe/London', key: '2026-03-29', start: Date.UTC(2026, 2, 29) }, // 23 h day
    { zone: 'Europe/London', key: '2026-03-30', start: Date.UTC(2026, 2, 29, 23) },
    { zone: 'Asia/Tokyo', key: '2026-03-10', start: Date.UTC(2026, 2, 9, 15) },
  ])('$key in $zone starts at its local midnight', ({ zone, key, start }) => {
    pinZone(zone);
    expect(localKeyStart(key)).toBe(start);
    expect(localDayKey(localKeyStart(key))).toBe(key);
    expect(localDayKey(localKeyStart(key) - 1)).not.toBe(key);
  });

  // plan.md:18-19 "Throws a RangeError on a malformed key"
  // Gate 1 (request.md): a well-formed key that is not a real date throws too
  it.each(['', 'not-a-day', '2026/03/10', '2026-02-30', '2026-13-01'])(
    'throws a RangeError for %j',
    (key) => {
      expect(() => localKeyStart(key)).toThrow(RangeError);
    },
  );
});
