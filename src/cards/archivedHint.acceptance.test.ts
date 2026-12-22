import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import type { StoredCard } from '../storage/db';
import { saveWord } from './cardActions';

// Acceptance, plan step 6 ("### 6. The archived-duplicate hint"). The new wording is the plan's;
// request.md "This PR": unarchiving happens from the Word list.
const NOW = 1_800_000_000_000;
const card = (key: string, front: string, archived: boolean): StoredCard => ({
  ...{ key, front, back: 'b', tags: [], archived, createdAt: 5 },
});
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const db = await getDb();
  await db.put('cards', card('front:perro', 'perro', false));
  await db.put('cards', card('front:gato', 'gato', true));
});
afterEach(async () => {
  await closeShared();
  vi.unstubAllGlobals();
});

describe('the duplicate refusal (plan step 6)', () => {
  it.each([
    [
      'an archived card points at the Word list',
      'gato',
      'There\'s already a card for "gato". It\'s archived: bring it back from the Word list.',
    ],
    ['an active card has no hint', 'perro', 'There\'s already a card for "perro".'],
  ])('%s', async (_, front, message) => {
    expect(await saveWord({ front, back: 'x' }, NOW)).toEqual({ ok: false, message });
  });
});
