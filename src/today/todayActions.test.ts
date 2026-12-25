import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextSchedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import { loadToday, recordAnswer } from './todayActions';

// Sources: plan.md Step 3 (loadToday / recordAnswer rules and test list); request.md "The queue is
// built once at the first open of the day, and later changes don't alter it".
// Tokyo (UTC+9, no DST): NOW is 23:58 on 2026-03-10 local, NEXT_DAY 00:02 on 2026-03-11.
const NOW = Date.UTC(2026, 2, 10, 14, 58);
const NEXT_DAY = NOW + 4 * 60_000;
const TODAY = '2026-03-10';
const OLD = Date.UTC(2025, 0, 1);
const BASE = { tags: [], archived: false, createdAt: OLD };
const card = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ ...BASE, key, front: key, back: key },
  ...extra,
});
const due = (key: string, at: number) =>
  card(key, {
    schedule: { due: at, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: OLD },
  });
// "due1" is due yesterday, "later" at noon on 2026-03-11 (Tokyo), "new1" is new, "x" archived.
const DECK = [
  due('due1', Date.UTC(2026, 2, 9)),
  due('later', Date.UTC(2026, 2, 11, 3)),
  card('new1'),
  card('x', { archived: true }),
];

const seed = async (cards: StoredCard[], days: DayRecord[] = []) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  for (const d of days) await db.put('days', d);
};
// Read through a second connection, so a mocked transaction on the shared one can't interfere.
const stored = async () => {
  const db = await openRippleDb();
  const [cards, days, log] = await Promise.all(
    (['cards', 'days', 'reviewLog'] as const).map((store) => db.getAll(store)),
  );
  db.close();
  return { cards: cards as StoredCard[], days, log };
};
// Force-close the shared handle (as iOS can); its `close` event drops getDb's cache.
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};

// plan Step 3: pin the zone and assert it first, with a `now` near local midnight
beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Tokyo');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo');
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', undefined); // the default settings, whatever the host stores
});
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('loadToday', () => {
  // plan Step 3: absent record + at least one active card → build with buildDailyQueue, put it.
  // Test: "two concurrent `loadToday` calls on a fresh day → exactly one record, same queue"
  it("builds and stores today's queue once, even for two concurrent first opens", async () => {
    await seed(DECK);
    const states = await Promise.all([loadToday(NOW), loadToday(NOW)]);
    const want = {
      ...{ day: TODAY, reviews: ['due1'], newCards: ['new1'] },
      ...{ answered: {}, games: { due1: 'typing' } }, // M9 7.2: games, not a typing list
      stepsAtStart: expect.any(Number), // M6: its value is tested in stepsAtStart.acceptance
    };
    expect(states.map((state) => state.status === 'ready' && state.day)).toEqual([want, want]);
    expect((await stored()).days).toEqual([want]);
  });

  // 15.5b: no settings stored, so the default 15-minute goal applies: no reviews leave room for 10
  it('takes at most 10 new cards', async () => {
    await seed(Array.from({ length: 12 }, (_, i) => card(`n${i}`, { createdAt: OLD + i })));
    const state = await loadToday(NOW);
    const want = ['n0', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8', 'n9'];
    expect(state.status === 'ready' && state.day?.newCards).toEqual(want);
  });

  // plan Step 3: "An empty deck builds no record, so a first-time user who imports after opening
  // still gets today's new cards"; an all-archived deck has no active card either
  it.each([
    { name: 'an empty deck', cards: [] },
    { name: 'only archived cards', cards: [card('x', { archived: true })] },
  ])('builds no record for $name, then builds one after an import', async ({ cards }) => {
    await seed(cards);
    expect(await loadToday(NOW)).toMatchObject({ status: 'ready', day: undefined });
    expect((await stored()).days).toEqual([]);
    await seed([card('new1')]);
    expect(await loadToday(NOW)).toMatchObject({ day: { day: TODAY, newCards: ['new1'] } });
  });

  // request.md: "later changes don't alter it"; plan: "never rebuilt that day", keyed by
  // localDayKey(now), so past local midnight is a new day with its own queue
  it('keeps the record for the rest of the day, and builds a new one after midnight', async () => {
    await seed(DECK);
    await loadToday(NOW);
    await seed([card('n2', { createdAt: OLD + 1 })]);
    const later = await loadToday(NOW + 60_000);
    expect(later).toMatchObject({ day: { day: TODAY, reviews: ['due1'], newCards: ['new1'] } });
    const tomorrow = await loadToday(NEXT_DAY);
    const want = { day: '2026-03-11', reviews: ['due1', 'later'], newCards: ['new1', 'n2'] };
    expect(tomorrow).toMatchObject({ day: want });
  });

  // Review fix: a failed save of the new day reports the error state and leaves no unhandled
  // rejection behind (vitest fails the run on one).
  it('returns the error state when saving the new day fails', async () => {
    await seed(DECK);
    const db = await getDb();
    const open = db.transaction.bind(db);
    vi.spyOn(db, 'transaction').mockImplementation(((...args: Parameters<typeof open>) => {
      const tx = unwrap(open(...args));
      const objectStore = tx.objectStore.bind(tx);
      tx.objectStore = (name: string) => {
        const store = objectStore(name);
        // As a quota failure does: the write rejects and the transaction aborts.
        store.put = () => {
          tx.abort();
          return Promise.reject(new DOMException('forced', 'QuotaExceededError')) as never;
        };
        return store;
      };
      return tx;
    }) as unknown as typeof db.transaction);
    const state = await loadToday(NOW);
    await new Promise((resolve) => setTimeout(resolve, 0)); // let stray rejections surface here
    expect(state).toMatchObject({ status: 'error' });
    expect((await stored()).days).toEqual([]);
  });

  // plan Step 3: "never throw, errors → state"
  it('returns the error state when the database cannot be opened', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new Error('open failed');
    });
    const state = await loadToday(NOW);
    expect(state).toMatchObject({ status: 'error', message: expect.any(String) });
  });
});

describe('recordAnswer', () => {
  const RECORD: DayRecord = { day: TODAY, reviews: ['due1'], newCards: ['new1'], answered: {} };
  beforeEach(() => seed(DECK, [RECORD]));
  const cardIn = async (key: string) => (await stored()).cards.find((c) => c.key === key);

  // plan Step 3: schedule = nextSchedule(card.schedule, outcome, now), a ReviewEntry, answered[key]
  it.each([
    { key: 'new1', outcome: 'right' as const },
    { key: 'due1', outcome: 'wrong' as const },
  ])('records $key answered $outcome', async ({ key, outcome }) => {
    const before = await cardIn(key);
    const result = await recordAnswer(TODAY, key, outcome, NOW);
    // The rise it may return is covered by round-rises.acceptance.
    expect(result).toMatchObject({ ok: true, day: { ...RECORD, answered: { [key]: outcome } } });
    const { days, log } = await stored();
    const schedule = nextSchedule(before?.schedule, outcome, NOW);
    expect((await cardIn(key))?.schedule).toEqual(schedule);
    // M3 PR 2: the log entry keeps when the card fell due after this answer
    expect(log).toEqual([{ cardKey: key, day: TODAY, at: NOW, outcome, due: schedule.due }]);
    expect(days).toEqual([{ ...RECORD, answered: { [key]: outcome } }]);
  });

  // plan Step 3: "already in `answered` → ok, nothing written (first result wins; a retried call is safe)"
  it('keeps the first result of the day and writes nothing for a second answer', async () => {
    await recordAnswer(TODAY, 'new1', 'right', NOW);
    const after = await stored();
    expect(await recordAnswer(TODAY, 'new1', 'wrong', NOW + 1000)).toMatchObject({ ok: true });
    expect(await stored()).toEqual(after);
  });

  // plan Step 3: "card missing (re-keyed since) → ok, nothing written"; Gate 1: `day` is the
  // stored record, unchanged
  it('writes nothing when the card is gone', async () => {
    const withGone = { ...RECORD, newCards: ['new1', 'gone'] };
    await seed([], [withGone]);
    const before = await stored();
    expect(await recordAnswer(TODAY, 'gone', 'right', NOW)).toEqual({ ok: true, day: withGone });
    expect(await stored()).toEqual(before);
  });

  // plan Step 3: "no day record, or `key` not in its reviews/newCards → error naming the key and day"
  it.each([
    { name: 'no record for the day', day: '2026-03-09', key: 'due1' },
    { name: 'a key not in the queue', day: TODAY, key: 'later' },
  ])('returns an error naming key and day for $name', async ({ day, key }) => {
    const before = await stored();
    const result = await recordAnswer(day, key, 'right', NOW);
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining(key) });
    expect(!result.ok && result.message).toContain(day);
    expect(await stored()).toEqual(before);
  });

  // plan Step 3 test: the reviewLog add fails (unwrap() mock of db.transaction) → { ok: false }
  // without throwing; the schedule, the log and `answered` are unchanged ("All three writes or none")
  it('writes nothing when the review log write fails', async () => {
    const before = await stored();
    const db = await getDb();
    const open = db.transaction.bind(db);
    vi.spyOn(db, 'transaction').mockImplementation(((...args: Parameters<typeof open>) => {
      const tx = unwrap(open(...args)); // idb wraps what this returns
      const objectStore = tx.objectStore.bind(tx);
      tx.objectStore = (name: string) => {
        const store = objectStore(name);
        if (name === 'reviewLog') {
          store.add = store.put = () => {
            throw new DOMException('forced', 'DataCloneError');
          };
        }
        return store;
      };
      return tx;
    }) as unknown as typeof db.transaction);
    const result = await recordAnswer(TODAY, 'new1', 'right', NOW);
    await new Promise((resolve) => setTimeout(resolve, 0)); // let stray rejections surface here
    expect(result).toMatchObject({ ok: false });
    expect(await stored()).toEqual(before);
  });

  // Gate 1: recordAnswer returns { ok: false } (never throws) when the database can't be opened
  it('returns ok: false when the database cannot be opened', async () => {
    await closeShared();
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new Error('open failed');
    });
    const result = await recordAnswer(TODAY, 'new1', 'right', NOW);
    expect(result).toMatchObject({ ok: false, message: expect.any(String) });
  });
});
