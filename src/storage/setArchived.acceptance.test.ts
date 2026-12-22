import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { archiveMissing } from '../import/importActions';
import { setArchived } from './cards';
import { getDb } from './connection';
import type { StoredCard } from './db';

// Acceptance, plan step 1 ("### 1. Archive and unarchive in storage"): `setArchived(db, keys,
// archived)` is the one write for both directions; unknown keys are ignored. request.md "This
// PR": "Archive and unarchive from here."
const SCHEDULE = { due: 9, stability: 2, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 };
const card = (key: string, front: string, archived: boolean): StoredCard => ({
  ...{ key, front, back: 'b', tags: ['t'], archived, createdAt: 5, schedule: SCHEDULE },
});
const PERRO = card('front:perro', 'perro', false);
const GATO = card('id:app-1', 'gato', true);
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
const stored = async () => {
  const db = await getDb();
  return Object.fromEntries((await db.getAll('cards')).map((c) => [c.key, c]));
};

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const db = await getDb();
  for (const c of [PERRO, GATO]) await db.put('cards', c);
});
afterEach(async () => {
  await closeShared();
  vi.unstubAllGlobals();
});

describe('setArchived (plan step 1)', () => {
  it.each([
    ['archives an active card', PERRO.key, true],
    ['unarchives an archived card', GATO.key, false],
  ])('%s, keeping every other field', async (_, key, archived) => {
    const before = await stored();
    await setArchived(await getDb(), [key], archived);
    const after = await stored();
    expect(after[key]).toEqual({ ...before[key], archived });
  });

  it('changes only the cards it is given', async () => {
    await setArchived(await getDb(), [PERRO.key], true);
    expect((await stored())[GATO.key]).toEqual(GATO);
  });

  it('ignores an unknown key and writes no card for it', async () => {
    const before = await stored();
    await setArchived(await getDb(), ['front:nope'], false);
    expect(await stored()).toEqual(before);
  });

  // plan step 1 "The Import caller passes `true`": Import's archive still archives
  it("Import's archive of missing cards still archives them", async () => {
    expect(await archiveMissing([PERRO])).toBe(1);
    expect((await stored())[PERRO.key].archived).toBe(true);
  });
});
