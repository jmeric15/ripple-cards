import 'fake-indexeddb/auto';
import { IDBFactory, IDBObjectStore, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import type { StoredCard } from '../storage/db';
import { archiveWord } from './cardActions';

// Acceptance, plan step 3 ("### 3. Archive with undo"): `archiveWord(key, archived)` →
// `{ ok: true } | { ok: false, message }`, wraps errors with `describeError`, never throws.
// request.md "This PR": "Delete = archive, with an undo toast. Ripple never deletes outright."
const PERRO: StoredCard = {
  ...{ key: 'front:perro', front: 'perro', back: 'dog', tags: [], archived: false },
  createdAt: 5,
};
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  await (await getDb()).put('cards', PERRO);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
});

describe('archiveWord (plan step 3)', () => {
  // request.md "Archive ... comes with an undo toast": archive, then Undo sets it back
  it('archives the word, and Undo (archived false) brings it back, never deleting it', async () => {
    expect(await archiveWord(PERRO.key, true)).toEqual({ ok: true });
    expect(await (await getDb()).get('cards', PERRO.key)).toEqual({ ...PERRO, archived: true });
    expect(await archiveWord(PERRO.key, false)).toEqual({ ok: true });
    expect(await (await getDb()).get('cards', PERRO.key)).toEqual(PERRO);
  });

  // plan step 3 "never throws"; describeError's shape is "Couldn't <action>: <message>"
  it('turns a database failure into a message instead of throwing', async () => {
    await getDb();
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new Error('disk full');
    });
    const result = await archiveWord(PERRO.key, true);
    expect(result.ok).toBe(false);
    expect((result as { message: string }).message).toMatch(/^Couldn't .+: disk full$/);
  });
  // request.md Gate 1, answer 3: the failure message for each direction
  it.each([
    [true, "Couldn't archive the word: disk full"],
    [false, "Couldn't bring the word back: disk full"],
  ])('archived %s fails with %j', async (archived, message) => {
    await getDb();
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new Error('disk full');
    });
    expect(await archiveWord(PERRO.key, archived)).toEqual({ ok: false, message });
  });
});
