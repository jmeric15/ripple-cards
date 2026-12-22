import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localDayKey } from '../schedule/day';
import type { Schedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import { recordAnswer } from './todayActions';

// Acceptance, plan.md step 2 ("recordAnswer writes best in the same put"). request.md:72–73 best
// is "written in recordAnswer's existing transaction by one pure bestAfter(card, outcome, now): a
// wrong answer never raises it"; request.md:80 C6 "a missed new word earns no step"; plan.md
// Definitions: best is 1–5 and "recordAnswer writes it on every saved answer".
// Step 2 tests: "wrong first answer stores 1; right on stored best 5 keeps 5; second answer same
// day writes nothing; re-keyed card writes nothing; a failed transaction stores neither schedule
// nor best".
//
// Levels after an answer were found by probing nextSchedule in a scratch copy at base fb05ee5
// (answer at NOW on a schedule due at NOW): a new card answered right → 3 d gap (level 3);
// GAP1 (1 d gap, stability 1) + right → level 3; GAP2 (2 d, stability 2) + right → level 4;
// MASTER (30 d, stability 30) + wrong → level 2.
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 22, 3);
const TODAY = localDayKey(NOW);
const sched = (days: number, stability: number): Schedule => ({
  ...{ due: NOW, lastReview: NOW - days * DAY, stability, difficulty: 5, reps: 3, lapses: 0 },
});
const GAP1 = sched(1, 1);
const GAP2 = sched(2, 2);
const MASTER = sched(30, 30);
const card = (key: string, extra: Partial<StoredCard> & { best?: number } = {}): StoredCard =>
  ({
    ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
    ...extra,
  }) as StoredCard;
const DECK = [
  card('new1'),
  card('five', { schedule: GAP1, best: 5 }),
  card('two', { schedule: GAP2, best: 2 }),
  card('master', { schedule: MASTER }),
];
const RECORD: DayRecord = {
  ...{ day: TODAY, reviews: ['five', 'two', 'master'], newCards: ['new1'] },
  answered: {},
};

const seed = async (cards: StoredCard[], days: DayRecord[]) => {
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
  return { cards: cards as (StoredCard & { best?: number })[], days, log };
};
const bestOf = async (key: string) => (await stored()).cards.find((c) => c.key === key)?.best;
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', undefined);
  await seed(DECK, [RECORD]);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
});

describe('recordAnswer stores best (plan step 2)', () => {
  // C6: a missed new word earns no step, so it stores 1 (not absent, which would read lazily as 2)
  it('a wrong first answer to a new word stores best 1', async () => {
    expect(await recordAnswer(TODAY, 'new1', 'wrong', NOW)).toMatchObject({ ok: true });
    expect(await bestOf('new1')).toBe(1);
  });

  it('a right first answer to a new word stores best 3', async () => {
    expect(await recordAnswer(TODAY, 'new1', 'right', NOW)).toMatchObject({ ok: true });
    expect(await bestOf('new1')).toBe(3);
  });

  // "right on stored best 5 keeps 5": GAP1 + right gives level 3
  it('a right answer on stored best 5 keeps 5', async () => {
    await recordAnswer(TODAY, 'five', 'right', NOW);
    expect(await bestOf('five')).toBe(5);
  });

  // plan step 1 (R1 F1) through the store: GAP2 + right gives level 4
  it('a right answer raises stored best 2 to 4', async () => {
    await recordAnswer(TODAY, 'two', 'right', NOW);
    expect(await bestOf('two')).toBe(4);
  });

  // plan.md Definitions: "a wrong answer writes `kept` to freeze the lazy value (steps never go down)"
  it('a wrong answer on a Master card with no best stores 5', async () => {
    await recordAnswer(TODAY, 'master', 'wrong', NOW);
    expect(await bestOf('master')).toBe(5);
  });

  it('writes best in the same card record as the new schedule', async () => {
    await recordAnswer(TODAY, 'two', 'right', NOW);
    const saved = (await stored()).cards.find((c) => c.key === 'two');
    expect(saved).toMatchObject({ best: 4, schedule: { lastReview: NOW } });
  });

  // "second answer same day writes nothing": the first (wrong → 1) stands
  it('a second answer the same day writes nothing, best included', async () => {
    await recordAnswer(TODAY, 'new1', 'wrong', NOW);
    const after = await stored();
    expect(await recordAnswer(TODAY, 'new1', 'right', NOW + 1000)).toMatchObject({ ok: true });
    expect(await stored()).toEqual(after);
    expect(await bestOf('new1')).toBe(1);
  });

  // "re-keyed card writes nothing": the round still holds the old key, the card moved away
  it('an answer for a card re-keyed away writes nothing', async () => {
    const db = await getDb();
    const day = { ...RECORD, newCards: ['new1', 'front:gone'] };
    await db.put('days', day);
    const before = await stored();
    expect(await recordAnswer(TODAY, 'front:gone', 'right', NOW)).toEqual({ ok: true, day });
    expect(await stored()).toEqual(before);
  });

  // "a failed transaction stores neither schedule nor best": the day write (issued after the card
  // put) fails as a quota or clone failure would, so the card must be left as it was.
  it('a failed transaction stores neither schedule nor best', async () => {
    const before = await stored();
    const db = await getDb();
    const open = db.transaction.bind(db);
    vi.spyOn(db, 'transaction').mockImplementation(((...args: Parameters<typeof open>) => {
      const tx = unwrap(open(...args));
      const objectStore = tx.objectStore.bind(tx);
      tx.objectStore = (name: string) => {
        const store = objectStore(name);
        if (name === 'days') {
          store.put = () => {
            throw new DOMException('forced', 'DataCloneError');
          };
        }
        return store;
      };
      return tx;
    }) as unknown as typeof db.transaction);
    const result = await recordAnswer(TODAY, 'two', 'right', NOW);
    await new Promise((resolve) => setTimeout(resolve, 0)); // let stray rejections surface here
    expect(result).toMatchObject({ ok: false });
    expect(await stored()).toEqual(before);
    expect(await bestOf('two')).toBe(2);
  });
});
