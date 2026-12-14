import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import { recordAnswer } from './todayActions';

// Acceptance, plan.md step 3: "recordAnswer's reviewLog entry gets `due: schedule.due`" and
// "Tests: entry has due = the saved schedule's due"; plan Goal "ReviewEntry gets optional `due`".
const NOW = Date.UTC(2026, 11, 14, 3);
const TODAY = '2026-12-14';
const OLD = Date.UTC(2026, 11, 1);
const BASE = { tags: [], archived: false, createdAt: OLD };
const DECK: StoredCard[] = [
  {
    ...{ ...BASE, key: 'rev', front: 'rev', back: 'rev' },
    schedule: { due: OLD, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: OLD },
  },
  { ...BASE, key: 'new', front: 'new', back: 'new' },
];
const DAY: DayRecord = { day: TODAY, reviews: ['rev'], newCards: ['new'], answered: {} };

const stored = async () => {
  const db = await openRippleDb();
  const [cards, log] = await Promise.all([db.getAll('cards'), db.getAll('reviewLog')]);
  db.close();
  return { cards: cards as StoredCard[], log: log as unknown as Record<string, unknown>[] };
};
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const db = await getDb();
  for (const c of DECK) await db.put('cards', c);
  await db.put('days', DAY);
});
afterEach(async () => {
  await closeShared();
  vi.unstubAllGlobals();
});

describe("recordAnswer's log entry carries the next due date (plan.md step 3)", () => {
  it.each<[string, Outcome]>([
    ['rev', 'recognised' as Outcome],
    ['rev', 'right'],
    ['new', 'wrong'],
  ])('%s answered %s: the entry has due = the saved card’s schedule.due', async (key, outcome) => {
    expect(await recordAnswer(TODAY, key, outcome, NOW)).toMatchObject({ ok: true });
    const { cards, log } = await stored();
    const due = cards.find((c) => c.key === key)?.schedule?.due;
    expect(due, 'the saved schedule').toBeGreaterThan(NOW);
    expect(log).toEqual([{ cardKey: key, day: TODAY, at: NOW, outcome, due }]);
  });
});
