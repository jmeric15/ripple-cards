import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from './connection';
import { getAllCards } from './db';

// Sources: plan.md Step 2 (rules and test list). The browser closing the connection (iOS while
// the app is suspended) is simulated with fake-indexeddb's forceCloseDatabase, which fires `close`.
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
});
// plan Step 2: every test using getDb() ends by force-closing it, which drops the cache
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
});

describe('getDb', () => {
  // plan Step 2: "`getDb()` twice → same handle"
  it('returns the same handle twice', async () => {
    expect(await getDb()).toBe(await getDb());
  });

  // plan Step 2: after forceCloseDatabase the next getDb() is a different handle that reads the
  // stored cards
  it('reopens after the browser closes the connection, and still reads the cards', async () => {
    const first = await getDb();
    const card = { key: 'front:hola', front: 'hola', back: 'hello', tags: [], archived: false };
    await first.put('cards', { ...card, createdAt: 1 });
    await closeShared();
    const second = await getDb();
    expect(second).not.toBe(first);
    expect((await getAllCards(second)).map((c) => c.front)).toEqual(['hola']);
  });

  // plan Step 2: "a rejected open is retried on the next call"
  it('retries on the next call after a failed open', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementationOnce(() => {
      throw new Error('open failed');
    });
    await expect(getDb()).rejects.toThrow();
    await expect(getDb()).resolves.toBeDefined();
  });
});
