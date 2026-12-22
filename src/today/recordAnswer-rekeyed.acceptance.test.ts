import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localDayKey } from '../schedule/day';
import { getDb } from '../storage/connection';
import type { DayRecord, RippleDb, StoredCard } from '../storage/db';
import { recordAnswer } from './todayActions';

// Acceptance, plan step 5 (plan.md "### 5. An answer for a re-keyed card isn't an error").
// request.md "This PR": "Editing a card never cuts it off from its history"; the round must not
// show "Couldn't save the answer" for a card re-keyed mid-round (plan.md step 5).
const NOW = 1_800_000_000_000;
const TODAY = localDayKey(NOW);
// The state after a re-key moved front:hola (card and day record) to id:app-1.
const MOVED: StoredCard = {
  ...{ key: 'id:app-1', id: 'app-1', front: 'hola!', back: 'hello', tags: [] },
  ...{ archived: false, createdAt: 1 },
};
const DAY: DayRecord = { day: TODAY, reviews: [], newCards: ['id:app-1'], answered: {} };
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
const snapshot = async (db: RippleDb) => ({
  cards: await db.getAll('cards'),
  days: await db.getAll('days'),
  log: await db.getAll('reviewLog'),
});

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(async () => {
  await closeShared();
  vi.unstubAllGlobals();
});

describe('recordAnswer for a card re-keyed away', () => {
  // plan.md step 5: "a key with no stored card returns `{ ok: true, day }` before the queue check,
  // when the day exists"; "The grade is dropped"; testing strategy: "recordAnswer for a key
  // re-keyed away returns ok and writes nothing"
  it('returns ok with the day and writes nothing', async () => {
    const db = await getDb();
    await db.put('cards', MOVED);
    await db.put('days', DAY);
    const before = await snapshot(db);
    expect(await recordAnswer(TODAY, 'front:hola', 'right', NOW)).toEqual({ ok: true, day: DAY });
    expect(await snapshot(db)).toEqual(before);
  });

  // plan.md step 5: "With no day record it still throws (AnswerResult needs a day)"
  it('still fails with no day record', async () => {
    const db = await getDb();
    await db.put('cards', MOVED);
    expect(await recordAnswer(TODAY, 'front:hola', 'right', NOW)).toMatchObject({ ok: false });
  });
});
