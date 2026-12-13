import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import { loadToday } from './todayActions';

// Sources: plan.md "newPerDay reaches the queue" (27–33), step 2 (64–67); request.md PR 11a note
// "cap 0, one unscheduled card, 2-day idle gap → gap filled, streak kept". Tokyo, 12:00 on 03-10.
const NOW = Date.UTC(2026, 2, 10, 3);
const newCard = (key: string): StoredCard => ({
  ...{ key, front: key, back: key, tags: [], archived: false, createdAt: 1 },
});
const FIVE_NEW = ['n1', 'n2', 'n3', 'n4', 'n5'].map(newCard);
const seed = async (cards: StoredCard[], days: DayRecord[] = []) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  for (const d of days) await db.put('days', d);
};
const newInQueue = async (newPerDay?: number) => {
  const state = await loadToday(NOW, newPerDay);
  if (state.status !== 'ready') throw new Error(state.message);
  return state.day?.newCards.length;
};

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Tokyo');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo');
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('loadToday newPerDay', () => {
  // plan.md:64–65 "cap 3 with 5 new cards → 3 new in the queue; cap 0 → none"
  it.each([
    [3, 3],
    [0, 0],
  ])('cap %i with 5 new cards → %i new', async (cap, want) => {
    await seed(FIVE_NEW);
    expect(await newInQueue(cap)).toBe(want);
  });

  // plan.md:65–66, request.md PR 11a: 03-07 complete, 03-08 and 03-09 idle, today empty under
  // cap 0 → all four stored complete, streak 4 (counted by hand)
  it('fills an idle gap under cap 0 despite an unscheduled card, keeping the streak', async () => {
    const last: DayRecord = {
      day: '2026-03-07',
      reviews: [],
      newCards: [],
      answered: {},
      complete: true,
    };
    await seed([newCard('n')], [last]);
    expect(await loadToday(NOW, 0)).toMatchObject({ status: 'ready', streak: 4 });
    const db = await openRippleDb();
    const days = (await db.getAll('days')).map((d) => [d.day, d.complete]);
    db.close();
    expect(days).toEqual(['07', '08', '09', '10'].map((d) => [`2026-03-${d}`, true]));
  });

  // plan.md:27, 66–67 "the default reads the stored setting (inject via a stubbed localStorage)"
  it('reads the saved setting when no cap is passed', async () => {
    const saved = JSON.stringify({ newPerDay: 2, accentsMustMatch: false });
    vi.stubGlobal('localStorage', { getItem: () => saved, setItem: () => {} });
    await seed(FIVE_NEW);
    expect(await newInQueue()).toBe(2);
  });
});
