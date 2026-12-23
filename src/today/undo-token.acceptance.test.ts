import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localDayKey } from '../schedule/day';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import { recordAnswer } from './todayActions';

// Acceptance, plan step 1 ("recordAnswer returns an undo token"): the ok result gains `undo`, "set
// only when it wrote (not for a later answer, nor a re-keyed card)".
// request.md:44-46 "6.3 Undo the last answer. Reverts the schedule, the log entry and the day's
// answer in one transaction. Available until the next answer." A call that saved nothing has no
// answer to revert, so it carries no token.
const NOW = Date.UTC(2026, 11, 22, 3);
const TODAY = localDayKey(NOW);
const NEW: StoredCard = {
  ...{ key: 'new1', front: 'new1', back: 'back new1', tags: [] },
  ...{ archived: false, createdAt: 1 },
};
const RECORD: DayRecord = { day: TODAY, reviews: [], newCards: ['new1'], answered: {} };
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', undefined);
  const db = await getDb();
  await db.put('cards', NEW);
  await db.put('days', RECORD);
});
afterEach(async () => {
  await closeShared();
  vi.unstubAllGlobals();
});

describe('recordAnswer returns an undo token (plan step 1)', () => {
  // request.md:44 "Undo the last answer": a saved answer can be undone, so it carries a token
  it('a saved answer carries a token', async () => {
    const result = await recordAnswer(TODAY, 'new1', 'right', NOW);
    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.undo).toBeTruthy();
  });

  // plan step 1 "not for a later answer": the second answer the same day saves nothing
  it('a second answer the same day carries no token', async () => {
    await recordAnswer(TODAY, 'new1', 'wrong', NOW);
    const second = await recordAnswer(TODAY, 'new1', 'right', NOW + 1000);
    expect(second).toMatchObject({ ok: true });
    expect(second.ok ? second.undo : 'failed').toBeUndefined();
  });

  // plan step 1 "nor a re-keyed card": the existing result, exactly, with no `undo` key
  it('an answer for a card re-keyed away carries no token', async () => {
    const day = { ...RECORD, newCards: ['new1', 'front:gone'] };
    await (await getDb()).put('days', day);
    expect(await recordAnswer(TODAY, 'front:gone', 'right', NOW)).toStrictEqual({ ok: true, day });
  });
});
