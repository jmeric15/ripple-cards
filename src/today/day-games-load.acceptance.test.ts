import 'fake-indexeddb/auto';
import { IDBFactory, IDBObjectStore, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import { loadToday } from './todayActions';

// Acceptance, plan step 2 (todayActions.ts fill). Plan: "a record with neither `games` nor
// `typing` gets `games` from today's schedules (`reviewGames`) … New queues store `games`";
// "legacy records are never rewritten" (F1); roadmap 7.2 "The rule 'a card's game never changes
// during the day' still holds". Tokyo: NOW is 12:00 on 2026-03-10 local.
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 2, 10, 3);
const TODAY = '2026-03-10';
const card = (key: string, due?: number, gapDays = 0): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...(due === undefined
    ? {}
    : {
        schedule: {
          due,
          lastReview: due - gapDays * DAY,
          stability: 3,
          difficulty: 5,
          reps: 1,
          lapses: 0,
        },
      }),
});
const LONG = card('long', NOW - 2 * DAY, 30);
const SHORT = card('short', NOW - DAY, 1);
const seed = async (cards: StoredCard[], days: DayRecord[] = []) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  for (const d of days) await db.put('days', d);
};
const dayPuts = () => {
  const put = vi.spyOn(IDBObjectStore.prototype, 'put');
  return () => put.mock.contexts.filter((s) => (s as IDBObjectStore).name === 'days').length;
};
const loaded = async () => {
  const state = await loadToday(NOW, { minutes: 15 });
  if (state.status !== 'ready' || !state.day) throw new Error(JSON.stringify(state));
  return state.day;
};
const stored = async () => (await getDb()).get('days', TODAY);
const base = {
  day: TODAY,
  reviews: ['long', 'short'],
  newCards: [],
  answered: {},
  stepsAtStart: 0,
};

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Tokyo');
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', undefined);
});
afterEach(async () => {
  vi.restoreAllMocks();
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('loadToday games (plan step 2)', () => {
  it("a new day stores each review's game, and no typing list", async () => {
    await seed([LONG, SHORT, card('new1')]);
    const day = await loaded();
    expect(day.games).toEqual({ long: 'typing', short: 'choice' });
    expect(await stored()).toEqual(day);
    expect(day).not.toHaveProperty('typing');
  });

  it('a stored record with neither games nor typing gets games from the schedules', async () => {
    await seed([LONG, SHORT], [base]);
    const day = await loaded();
    expect(day.games).toEqual({ long: 'typing', short: 'choice' });
    expect((await stored())?.games).toEqual({ long: 'typing', short: 'choice' });
  });

  it.each([
    ['a legacy typing list', { typing: ['short'] }],
    ['an empty legacy typing list', { typing: [] }],
    ['stored games', { games: { long: 'choice', short: 'typing' } as const }],
  ])('a record with %s is read unchanged and not rewritten', async (_, fields) => {
    const record: DayRecord = { ...base, ...fields };
    await seed([LONG, SHORT], [record]);
    const puts = dayPuts();
    expect(await loaded()).toEqual(record);
    expect(puts()).toBe(0);
  });

  // "a day's game doesn't move when a card's gap changes mid-day (answer then reload)"
  it("a card answered today keeps the day's game after its gap grows", async () => {
    await seed([SHORT]);
    expect((await loaded()).games).toEqual({ short: 'choice' });
    await seed([card('short', NOW + 30 * DAY, 30)]); // answered right: now a Master gap
    expect((await loaded()).games).toEqual({ short: 'choice' });
  });
});
