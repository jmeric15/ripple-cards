import 'fake-indexeddb/auto';
import { IDBFactory, IDBObjectStore, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import { loadToday, recordAnswer } from './todayActions';

// Acceptance, plan.md step 3 ("stepsAtStart in loadToday (build + fill-once)"). request.md:76
// "DayRecord stores `stepsAtStart?` when loadToday builds the day"; request.md:67 "steps = Σ (best
// − 1). Archived cards still count"; request.md:75 lazy read for a card with no best. plan.md
// Definitions: "also filled once on today's stored record when absent … Idle-gap records get none".
// Step 3 tests: "a new day's value from cards with best 3, archived ones, and one lazy level-2
// card; reload doesn't rewrite it; a record without it is filled once and kept after answers".
// Tokyo (UTC+9, no DST): NOW is 23:58 on 2026-03-10 local.
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 2, 10, 14, 58);
const TODAY = '2026-03-10';
const YESTERDAY = Date.UTC(2026, 2, 9);
const card = (key: string, extra: Partial<StoredCard> & { best?: number } = {}): StoredCard =>
  ({
    ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
    ...extra,
  }) as StoredCard;
/** A schedule due at `due` whose interval (due − lastReview) is `days` days. */
const gap = (due: number, days: number) => ({
  ...{ due, lastReview: due - days * DAY, stability: 3, difficulty: 5, reps: 1, lapses: 0 },
});
// Steps by hand (best − 1, lazy level when no best): b3 2, arch3 2, lazy2 1 (1-day gap: Recognise),
// new1 0, archMaster 4 (30-day gap: Master, no best) → 9.
const DECK = [
  card('b3', { best: 3, schedule: gap(YESTERDAY, 2) }),
  card('arch3', { best: 3, archived: true, schedule: gap(YESTERDAY, 2) }),
  card('lazy2', { schedule: gap(NOW + 3 * DAY, 1) }),
  card('new1'),
  card('archMaster', { archived: true, schedule: gap(NOW + 3 * DAY, 30) }),
];
const STEPS = 9;

const seed = async (cards: StoredCard[], days: DayRecord[] = []) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  for (const d of days) await db.put('days', d);
};
const storedDays = async () => {
  const db = await openRippleDb();
  const days = await db.getAll('days');
  db.close();
  return days as (DayRecord & { stepsAtStart?: number })[];
};
const storedToday = async () => (await storedDays()).find((d) => d.day === TODAY);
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
  return state.day as DayRecord & { stepsAtStart?: number };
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

describe('a new day stores stepsAtStart (plan step 3)', () => {
  it('counts stored best, archived cards and lazy levels: 9', async () => {
    await seed(DECK);
    expect(readyDay(await loadToday(NOW)).stepsAtStart).toBe(STEPS);
    expect((await storedToday())?.stepsAtStart).toBe(STEPS);
  });

  it('a reload does not rewrite it', async () => {
    await seed(DECK);
    await loadToday(NOW);
    const before = await storedDays();
    const dayPuts = watchDayPuts();
    expect(readyDay(await loadToday(NOW)).stepsAtStart).toBe(STEPS);
    expect(dayPuts()).toBe(0);
    expect(await storedDays()).toEqual(before);
  });

  // "+N today = steps now − steps before today": an answer raising best leaves it alone
  it('stays the same after an answer raises a best', async () => {
    await seed(DECK);
    await loadToday(NOW);
    expect(await recordAnswer(TODAY, 'new1', 'right', NOW)).toMatchObject({ ok: true });
    expect(readyDay(await loadToday(NOW)).stepsAtStart).toBe(STEPS);
    expect((await storedToday())?.stepsAtStart).toBe(STEPS);
  });
});

describe("today's stored record without stepsAtStart is filled once (plan step 3)", () => {
  // `typing` present so the only fill is stepsAtStart
  const OLD_RECORD: DayRecord = {
    ...{ day: TODAY, reviews: ['b3'], newCards: ['new1'] },
    ...{ answered: {}, typing: [] },
  };

  it('is filled from the cards and written once', async () => {
    await seed(DECK, [OLD_RECORD]);
    const dayPuts = watchDayPuts();
    const want = { ...OLD_RECORD, stepsAtStart: STEPS };
    expect(readyDay(await loadToday(NOW))).toEqual(want);
    expect(await storedDays()).toEqual([want]);
    expect(readyDay(await loadToday(NOW))).toEqual(want);
    expect(dayPuts()).toBe(1);
  });

  it('is then never rewritten, even after answers raise steps', async () => {
    await seed(DECK, [OLD_RECORD]);
    await loadToday(NOW);
    // b3 stays unanswered, so the day isn't completed (which would write the record for that)
    expect(await recordAnswer(TODAY, 'new1', 'right', NOW)).toMatchObject({ ok: true });
    const dayPuts = watchDayPuts();
    expect(readyDay(await loadToday(NOW)).stepsAtStart).toBe(STEPS);
    expect(dayPuts()).toBe(0);
    expect((await storedToday())?.stepsAtStart).toBe(STEPS);
  });

  // a stored value, even one that no longer matches the cards, is kept and not rewritten
  it.each([7, 0])('a stored stepsAtStart of %i is kept and the record not rewritten', async (n) => {
    const record = { ...OLD_RECORD, stepsAtStart: n };
    await seed(DECK, [record]);
    const dayPuts = watchDayPuts();
    expect(readyDay(await loadToday(NOW))).toEqual(record);
    expect(dayPuts()).toBe(0);
    expect(await storedDays()).toEqual([record]);
  });
});

describe('idle-gap records get no stepsAtStart (plan.md Definitions)', () => {
  // The last record is 2026-03-07; nothing was due or new on 03-08 and 03-09 (the only card falls
  // due an hour before NOW, today), so loadToday back-fills those two days as empty and complete.
  it('only today gets it', async () => {
    const last: DayRecord = { day: '2026-03-07', reviews: [], newCards: [], answered: {} };
    await seed([card('b3', { best: 3, schedule: gap(NOW - 3_600_000, 2) })], [last]);
    expect(readyDay(await loadToday(NOW)).stepsAtStart).toBe(2);
    const empty = { reviews: [], newCards: [], answered: {}, complete: true };
    const days = await storedDays();
    expect(days.slice(0, 3)).toEqual([
      last,
      { day: '2026-03-08', ...empty },
      { day: '2026-03-09', ...empty },
    ]);
    expect(days[3]).toMatchObject({ day: TODAY, stepsAtStart: 2 });
  });
});
