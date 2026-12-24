import 'fake-indexeddb/auto';
import { IDBFactory, IDBObjectStore, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import { todayRounds } from './rounds';
import { loadToday } from './todayActions';

// Acceptance, plan.md Step 2 (freeze the game for the day). request.md:18 "typing as the gaps
// grow"; plan.md:18–20 DayRecord gets optional `typing` "fixed when the queue is built (a right
// answer grows the interval, so a live stage would move answered cards between rows mid-day)".
// Tokyo (UTC+9, no DST): NOW is 23:58 on 2026-03-10 local.
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 2, 10, 14, 58);
const TODAY = '2026-03-10';
const YESTERDAY = Date.UTC(2026, 2, 9);
const OLD = Date.UTC(2025, 0, 1);
// M13 13.7c-2: every back holds the meaning "shared", so no word has a false meaning (no Swipe)
// nor another word to offer (no Pick the word): these tests pin loading the day, not the Recognise game.
const fresh = (key: string): StoredCard => ({
  ...{ key, front: key, back: `back ${key}; shared`, tags: [], archived: false, createdAt: OLD },
});
/** A card due at `due` whose interval (due − lastReview) is `days` days. */
const review = (key: string, due: number, days: number): StoredCard => ({
  ...fresh(key),
  schedule: { due, lastReview: due - days * DAY, stability: 3, difficulty: 5, reps: 1, lapses: 0 },
});
/** Answered right earlier today: reviewed an hour ago, next due `days` days later. */
const answeredToday = (key: string, days: number) =>
  review(key, NOW - 3_600_000 + days * DAY, days);

const seed = async (cards: StoredCard[], days: DayRecord[] = []) => {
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
/** Counts puts into the `days` store from here on. */
const watchDayPuts = () => {
  const put = vi.spyOn(IDBObjectStore.prototype, 'put');
  return () =>
    put.mock.contexts.filter((store) => (store as IDBObjectStore).name === 'days').length;
};
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
const readyDay = (state: Awaited<ReturnType<typeof loadToday>>) => {
  if (state.status !== 'ready' || !state.day)
    throw new Error(`not ready: ${JSON.stringify(state)}`);
  return { day: state.day, cards: state.cards };
};

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Tokyo');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo');
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', undefined);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('loadToday typing', () => {
  // plan.md:20 typing "fixed when the queue is built": a first open stores it with the queue.
  // "long" has a 30-day interval (learnt → typing), "short" 1 day (multiple choice).
  it("stores today's typing keys with a newly built queue", async () => {
    await seed([review('long', YESTERDAY - DAY, 30), review('short', YESTERDAY, 1), fresh('new1')]);
    const { day } = readyDay(await loadToday(NOW));
    const want = {
      ...{ day: TODAY, reviews: ['long', 'short'], newCards: ['new1'] },
      ...{ answered: {}, games: { long: 'typing', short: 'choice' } }, // M9 7.2: games
      // M6: steps at the day's start, by hand: long Master (4) + short Recognise (1) + new1 Meet (0).
      stepsAtStart: 5,
    };
    expect(day).toEqual(want);
    expect(await storedDays()).toEqual([want]);
  });

  // plan.md:23–25 FREEZE: "a stored record with `typing: []` whose review card has since grown to
  // ≥ 7 d stays multiple choice after loadToday and the record isn't rewritten"; plan.md:23 "the
  // check is `day.typing === undefined`, never emptiness". r1 was answered right today and now has
  // a 10-day interval; r2–r4 are open 2-day reviews. Four distinct backs → multiple choice
  // (plan.md:10).
  it('FREEZE: an empty typing list stays empty and the record is not rewritten', async () => {
    const cards = [
      answeredToday('r1', 10),
      ...['r2', 'r3', 'r4'].map((k) => review(k, YESTERDAY, 2)),
    ];
    const record: DayRecord & { typing: string[] } = {
      ...{ day: TODAY, reviews: ['r1', 'r2', 'r3', 'r4'], newCards: [] },
      ...{ answered: { r1: 'right' }, typing: [] },
      stepsAtStart: 0, // M6: a record that already has it, so nothing needs writing back
    };
    await seed(cards, [record]);
    const dayPuts = watchDayPuts();
    const { day, cards: loaded } = readyDay(await loadToday(NOW));
    expect(day).toEqual(record);
    expect(dayPuts()).toBe(0);
    expect(await storedDays()).toEqual([record]);
    const rounds = todayRounds(day, loaded);
    expect(rounds.map((r) => [r.stages[0].game, r.cards.map((c) => c.key)])).toEqual([
      ['choice', ['r1', 'r2', 'r3', 'r4']],
    ]);
  });

  // plan.md:21–23 BACK-FILL: "a stored record without `typing` (built before this version) gets it
  // filled from current schedules and written back (answered cards may move rows once, that day
  // only)"; named test "a record without `typing` is filled and written once". a: 10-day interval
  // (typing); b: 2-day (not); c: answered today, now 9 days (typing, from its current schedule).
  it('BACK-FILL: a record without typing is filled from current schedules and written once', async () => {
    const cards = [review('a', YESTERDAY, 10), review('b', YESTERDAY, 2), answeredToday('c', 9)];
    const old: DayRecord = {
      ...{ day: TODAY, reviews: ['a', 'b', 'c'], newCards: [] },
      answered: { c: 'right' },
    };
    await seed(cards, [old]);
    const dayPuts = watchDayPuts();
    // M6: the same single write also fills stepsAtStart (its value is tested in stepsAtStart.acceptance).
    // M9 7.2: the fill writes games, not a typing list.
    const want = {
      ...old,
      games: { a: 'hint', b: 'choice', c: 'hint' }, // M9 7.3: 7–21 days plays hint
      stepsAtStart: expect.any(Number),
    };
    expect(readyDay(await loadToday(NOW)).day).toEqual(want);
    expect(await storedDays()).toEqual([want]);
    expect(readyDay(await loadToday(NOW)).day).toEqual(want);
    expect(dayPuts()).toBe(1);
  });
});
