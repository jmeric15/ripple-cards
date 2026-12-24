import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import { loadToday } from './todayActions';

// Sources: request.md:22 "A streak"; request.md:66 "The streak (days with the checklist
// complete)"; request.md:69 "A day with nothing due or new counts as complete for the streak";
// request.md:79 "consecutive days with the checklist complete". Where the request is silent the
// approved plan settles it: plan.md "Rules" (lines 13–28) and step 2 (lines 35–80, test list at
// 67–80). Each test names its line. Every streak below is counted by hand from the seeded days.
//
// Tokyo (UTC+9, no DST) unless a test pins London. NOW is 12:00 on 2026-03-10 local, so today
// starts at 2026-03-10 00:00 JST = 2026-03-09 15:00 UTC.
const NOW = Date.UTC(2026, 2, 10, 3);
const TODAY = '2026-03-10';
const START_OF_TODAY = Date.UTC(2026, 2, 9, 15);
const LATER_TODAY = Date.UTC(2026, 2, 10, 5); // 14:00 JST today: due today, after its start
const OLD = Date.UTC(2025, 0, 1);

const card = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: key, tags: [], archived: false, createdAt: OLD },
  ...extra,
});
const due = (key: string, at: number) =>
  card(key, {
    schedule: { due: at, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: OLD },
  });
// A day whose queue is `keys`, with `answered` of them right.
const rec = (day: string, keys: string[], answered: string[] = []): DayRecord => ({
  day,
  reviews: keys,
  newCards: [],
  answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
});
// A finished past day with no stored `complete`, so the derived rule decides (plan.md:27–28 "Old
// records without it fall back to the derived rule").
const finished = (day: string) => rec(day, ['a'], ['a']);
// plan.md:50: the record written for an idle gap day (and for a day built with an empty queue).
const idle = (day: string): DayRecord => ({
  day,
  reviews: [],
  newCards: [],
  answered: {},
  complete: true,
});

const seed = async (cards: StoredCard[], days: DayRecord[] = []) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  for (const d of days) await db.put('days', d);
};
// Read through a second connection, so a mocked transaction on the shared one can't interfere.
const storedDays = async () => {
  const db = await openRippleDb();
  const days = await db.getAll('days');
  db.close();
  return days;
};
const dayKeys = async () => (await storedDays()).map((d) => d.day);
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
// Assert the pinned zone first, so a pool that ignores TZ fails loudly (as in day.test.ts).
const pinZone = (zone: string) => {
  vi.stubEnv('TZ', zone);
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);
};

beforeEach(() => {
  pinZone('Asia/Tokyo');
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', undefined); // the default settings, whatever the host stores
});
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

// "a" is due later today, so a day built now has "a" unanswered: an unfinished today.
const A_TODAY = due('a', LATER_TODAY);
const GAP = ['2026-03-07', '2026-03-08', '2026-03-09'];
// M6: today's record also stores stepsAtStart; its value is tested in stepsAtStart.acceptance.
const STEPS = expect.any(Number);

describe('loadToday streak: counting stored days', () => {
  // plan.md:67 "no records → 0"; a fresh deck builds today's unfinished record and nothing else
  it('is 0 with no earlier records and an unfinished today', async () => {
    await seed([A_TODAY]);
    expect(await loadToday(NOW)).toMatchObject({ status: 'ready', streak: 0 });
    expect(await dayKeys()).toEqual([TODAY]);
  });

  // plan.md:67 "no records → 0", for an empty database (no active card, so no record is built)
  it('is 0 for an empty database', async () => {
    expect(await loadToday(NOW)).toMatchObject({ status: 'ready', day: undefined, streak: 0 });
  });

  // plan.md:67–68 "3 consecutive complete days ending yesterday + unfinished today → 3";
  // plan.md:19–20 an unfinished today "neither counts nor breaks it". Stored path (plan.md:77).
  it('counts 3 finished days ending yesterday when today is unfinished', async () => {
    await seed([A_TODAY], [...GAP.map(finished), rec(TODAY, ['a'])]);
    expect(await loadToday(NOW)).toMatchObject({ status: 'ready', streak: 3 });
  });

  // plan.md:68 "same + today complete → 4"; request.md:79 "consecutive days with the checklist
  // complete"
  it('counts today too once it is complete', async () => {
    await seed([A_TODAY], [...GAP.map(finished), rec(TODAY, ['a'], ['a'])]);
    expect(await loadToday(NOW)).toMatchObject({ status: 'ready', streak: 4 });
  });

  // plan.md:68 "a gap day → counts only after the gap"; M8 6.4b: one missed day in any 7 is forgiven and adds nothing.
  // 03-07 missing is forgiven, so 03-05/06 count too: 4
  it('forgives a single missing day', async () => {
    const past = ['2026-03-05', '2026-03-06', '2026-03-08', '2026-03-09'].map(finished);
    await seed([A_TODAY], [...past, rec(TODAY, ['a'])]);
    expect(await loadToday(NOW)).toMatchObject({ streak: 4 });
  });

  // plan.md:69 "an incomplete past day breaks"; M8 6.4b: one missed day in any 7 is forgiven and adds nothing.
  // 03-08 left "b" unanswered and is forgiven: 2
  it('forgives a single unfinished past day', async () => {
    const days = [finished('2026-03-07'), rec('2026-03-08', ['b']), finished('2026-03-09')];
    await seed([A_TODAY, due('b', LATER_TODAY)], [...days, rec(TODAY, ['a'])]);
    expect(await loadToday(NOW)).toMatchObject({ streak: 2 });
  });

  // plan.md:14–15 day complete = every *live* card answered: an archived card and a re-keyed one
  // (no card with that key any more) don't hold a past day open
  it('counts a past day whose only unanswered cards are archived or gone', async () => {
    const past = rec('2026-03-09', ['a', 'x', 'gone'], ['a']);
    await seed([A_TODAY, card('x', { archived: true })], [past, rec(TODAY, ['a'])]);
    expect(await loadToday(NOW)).toMatchObject({ streak: 1 });
  });

  // plan.md:69–70 "an empty-queue day counts"; request.md:69 "A day with nothing due or new counts
  // as complete for the streak" (an old record with no `complete` field)
  it('counts a past day that had nothing due or new', async () => {
    await seed([A_TODAY], [rec('2026-03-09', []), rec(TODAY, ['a'])]);
    expect(await loadToday(NOW)).toMatchObject({ streak: 1 });
  });

  // plan.md:71 "month-boundary run": February 2026 has 28 days
  it('counts a run across a month end', async () => {
    const now = Date.UTC(2026, 2, 2, 3); // 12:00 JST on 2026-03-02
    const past = ['2026-02-27', '2026-02-28', '2026-03-01'].map(finished);
    await seed([due('a', Date.UTC(2026, 2, 2, 5))], [...past, rec('2026-03-02', ['a'])]);
    expect(await loadToday(now)).toMatchObject({ streak: 3 });
  });

  // plan.md:57–60 and 77–78 "with every card archived (no record today, past run still returned)"
  it('returns the past run when every card is archived and no record is built today', async () => {
    const past = ['2026-03-08', '2026-03-09'].map(finished);
    await seed([card('a', { archived: true })], past);
    expect(await loadToday(NOW)).toMatchObject({ status: 'ready', day: undefined, streak: 2 });
    expect(await dayKeys()).toEqual(['2026-03-08', '2026-03-09']);
  });
});

describe('loadToday streak: storing complete', () => {
  // plan.md:70–71 "loadToday persists `complete: true` once today is complete"; plan.md:76 "a
  // stored today record without `complete` that is complete gets it stored"; plan.md:43–44
  it('stores complete: true on a finished today record', async () => {
    await seed([A_TODAY], [rec(TODAY, ['a'], ['a'])]);
    expect(await loadToday(NOW)).toMatchObject({ streak: 1 });
    expect(await storedDays()).toEqual([
      { ...rec(TODAY, ['a'], ['a']), complete: true, games: { a: 'typing' }, stepsAtStart: STEPS },
    ]);
  });

  // plan.md:44–45 "a new record is built with `complete: true` when its queue is empty";
  // request.md:69 nothing due or new counts as complete. Build path (plan.md:77).
  it('builds an empty day as complete and counts it', async () => {
    await seed([due('a', Date.UTC(2026, 2, 12))]); // due in two days, none new
    expect(await loadToday(NOW)).toMatchObject({ status: 'ready', streak: 1 });
    expect(await storedDays()).toEqual([{ ...idle(TODAY), games: {}, stepsAtStart: STEPS }]);
  });

  // plan.md:16–17 "Once observed it is stored … so later archiving, un-archiving or re-keying
  // cards can't change a past day"; plan.md:69–70 test "a stored `complete` day stays counted
  // after its unanswered card is un-archived"
  it('keeps a day counted after its unanswered card is un-archived', async () => {
    const yesterday = Date.UTC(2026, 2, 9, 3); // 12:00 JST on 2026-03-09
    await seed(
      [due('a', yesterday), card('b', { archived: true })],
      [rec('2026-03-09', ['a', 'b'], ['a'])],
    );
    expect(await loadToday(yesterday)).toMatchObject({ streak: 1 });
    await seed([card('b'), A_TODAY], [rec(TODAY, ['a'])]); // un-archive "b"
    expect(await loadToday(NOW)).toMatchObject({ streak: 1 });
    const stored = await storedDays();
    expect(stored.find((d) => d.day === '2026-03-09')).toMatchObject({ complete: true });
  });

  // plan.md:75–76 "a second loadToday the same day returns the same streak and writes no more
  // records" (idle gap 03-07..03-09 after a finished 03-06, so 4 on both opens)
  it('returns the same streak and writes nothing more on a second open', async () => {
    await seed([A_TODAY], [finished('2026-03-06')]);
    expect(await loadToday(NOW)).toMatchObject({ streak: 4 });
    const after = await storedDays();
    expect(await loadToday(NOW + 60_000)).toMatchObject({ streak: 4 });
    expect(await storedDays()).toEqual(after);
  });
});

describe('loadToday streak: days the app was not opened', () => {
  // plan.md:22–26 and 71–72 "idle gap (all cards due after today's start, none new) → gap days
  // counted"; each gap day gets {day, reviews: [], newCards: [], answered: {}, complete: true}
  // (plan.md:50). 03-06 finished + 3 idle days = 4.
  it('fills an idle gap with complete empty days and counts them', async () => {
    await seed([A_TODAY], [finished('2026-03-06')]);
    expect(await loadToday(NOW)).toMatchObject({ status: 'ready', streak: 4 });
    const stored = await storedDays();
    expect(stored.filter((d) => GAP.includes(d.day))).toEqual(GAP.map(idle));
    expect(stored.map((d) => d.day)).toEqual(['2026-03-06', ...GAP, TODAY]);
  });

  // plan.md:72 "gap with a card due on a gap day → breaks" (due 12:00 JST on 03-08); M8 6.4a:
  // gap days are judged one by one, so 03-07 (nothing due yet) is filled and 03-08 is missed
  it('fills the gap only up to the day a card fell due', async () => {
    await seed([due('a', Date.UTC(2026, 2, 8, 3))], [finished('2026-03-06')]);
    expect(await loadToday(NOW)).toMatchObject({ streak: 0 });
    expect(await dayKeys()).toEqual(['2026-03-06', '2026-03-07', TODAY]);
  });

  // plan.md:72–73 "gap with a new card → breaks"
  it('leaves the gap empty when there is a new card', async () => {
    await seed([A_TODAY, card('n')], [finished('2026-03-06')]);
    expect(await loadToday(NOW)).toMatchObject({ streak: 0 });
    expect(await dayKeys()).toEqual(['2026-03-06', TODAY]);
  });

  // plan.md:46–47 back-fill only "if one exists" (an earlier record); plan.md:73 "no earlier
  // record → nothing back-filled"
  it('fills nothing before the first record ever', async () => {
    await seed([A_TODAY]);
    await loadToday(NOW);
    expect(await dayKeys()).toEqual([TODAY]);
  });

  // plan.md:47–49 and 73–74 "a card due exactly at today's start doesn't break, 1 ms earlier does"
  it.each([
    {
      name: 'exactly at the start of today fills the gap',
      at: START_OF_TODAY,
      streak: 4,
      gap: GAP,
    },
    {
      // M8 6.4a: due on the last gap day, so only that day is missed; 6.4b: yesterday's miss is
      // forgivable while today is unfinished, so the streak stands at 3
      name: '1 ms before the start of today misses only yesterday',
      at: START_OF_TODAY - 1,
      streak: 3,
      gap: ['2026-03-07', '2026-03-08'],
    },
  ])('a card due $name', async ({ at, streak, gap }) => {
    await seed([due('a', at)], [finished('2026-03-06')]);
    expect(await loadToday(NOW)).toMatchObject({ streak });
    expect(await dayKeys()).toEqual(['2026-03-06', ...gap, TODAY]);
  });

  // plan.md:77 "a gap after an incomplete last record → 0 for the run before it": 03-07 left "b"
  // unanswered, so "b" is still due from 03-07 and the gap 03-08/09 is not idle
  it('gives 0 when the gap follows an unfinished day', async () => {
    const days = [finished('2026-03-05'), finished('2026-03-06'), rec('2026-03-07', ['b'])];
    await seed([A_TODAY, due('b', Date.UTC(2026, 2, 7, 3))], days);
    expect(await loadToday(NOW)).toMatchObject({ streak: 0 });
    expect(await dayKeys()).toEqual(['2026-03-05', '2026-03-06', '2026-03-07', TODAY]);
  });
});

describe('loadToday streak: London daylight saving', () => {
  // plan.md:48–49 startOfToday from local calendar fields, "never `now − 24h`, so DST days are
  // right"; plan.md:74–75 "back-fill across a DST change in Europe/London (pinned TZ)".
  // London springs forward at 01:00 GMT on 2026-03-29, so that local day is 23 h long.

  // Today 2026-03-30, 12:00 BST; it starts at 00:00 BST = 2026-03-29 23:00 UTC. Gap 03-28 and
  // 03-29 (the DST day) after a finished 03-27 → 3.
  it('fills an idle gap that spans the change', async () => {
    pinZone('Europe/London');
    const now = Date.UTC(2026, 2, 30, 11);
    await seed([due('a', Date.UTC(2026, 2, 29, 23))], [finished('2026-03-27')]);
    expect(await loadToday(now)).toMatchObject({ streak: 3 });
    const stored = await storedDays();
    const keys = ['2026-03-27', '2026-03-28', '2026-03-29', '2026-03-30'];
    expect(stored.map((d) => d.day)).toEqual(keys);
    expect(stored.slice(1, 3)).toEqual([idle('2026-03-28'), idle('2026-03-29')]);
  });

  // Today is the DST day 2026-03-29, 12:00 BST: it started at 00:00 GMT = 2026-03-29 00:00 UTC.
  // A card due 23:30 GMT on 03-28 fell due on a gap day; "now − 24h", or the next midnight
  // (2026-03-29 23:00 UTC) − 24h, would wrongly call the gap idle. Due at 00:00 GMT is idle.
  it.each([
    // M8 6.4a: 03-27 had nothing due, so only 03-28 is missed; 6.4b: forgivable while today is
    // unfinished, so 2
    {
      name: '23:30 on the gap day misses only that day',
      at: Date.UTC(2026, 2, 28, 23, 30),
      streak: 2,
      gap: ['2026-03-27'],
    },
    {
      name: 'exactly at the start of the DST day fills',
      at: Date.UTC(2026, 2, 29),
      streak: 3,
      gap: ['2026-03-27', '2026-03-28'],
    },
  ])('on the DST day, a card due $name', async ({ at, streak, gap }) => {
    pinZone('Europe/London');
    const now = Date.UTC(2026, 2, 29, 11);
    await seed([due('a', at)], [finished('2026-03-26')]);
    expect(await loadToday(now)).toMatchObject({ streak });
    expect(await dayKeys()).toEqual(['2026-03-26', ...gap, '2026-03-29']);
  });
});

describe('loadToday streak: failures', () => {
  // plan.md:78–79 "a failing days store read gives the error state with no unhandled rejection";
  // plan.md:38–39 the walk reads `days`; M7 T2.1a reads every record with getAll
  it('returns the error state when the days read fails', async () => {
    await seed([A_TODAY], [finished('2026-03-09'), rec(TODAY, ['a'])]);
    const db = await getDb();
    const open = db.transaction.bind(db);
    vi.spyOn(db, 'transaction').mockImplementation(((...args: Parameters<typeof open>) => {
      const tx = unwrap(open(...args)); // idb wraps what this returns
      const objectStore = tx.objectStore.bind(tx);
      tx.objectStore = (name: string) => {
        const store = objectStore(name);
        if (name === 'days') {
          store.getAll = () => {
            tx.abort();
            return Promise.reject(new DOMException('forced', 'UnknownError')) as never;
          };
        }
        return store;
      };
      return tx;
    }) as unknown as typeof db.transaction);
    const state = await loadToday(NOW);
    await new Promise((resolve) => setTimeout(resolve, 0)); // let stray rejections surface here
    expect(state).toMatchObject({ status: 'error', message: expect.any(String) });
  });
});
