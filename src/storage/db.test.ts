// The implementer may move this import into vitest `setupFiles` (plan Step 1).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAllCards, openRippleDb, type StoredCard } from './db';

// plan Step 1: a fresh IDBFactory per test, undone after each test.
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

// plan Step 1: StoredCard = { key, front, back, example?, notes?, tags, id?, archived, createdAt }
const full: StoredCard = {
  key: 'id:7',
  front: 'Hola',
  back: 'hello',
  example: 'Hola, ¿qué tal?',
  notes: 'greeting',
  tags: ['greetings', 'a1'],
  id: '7',
  archived: false,
  createdAt: 1_700_000_000_000,
};
const minimal: StoredCard = {
  key: 'front:adiós',
  front: 'adiós',
  back: 'goodbye',
  tags: [],
  archived: true,
  createdAt: 1_700_000_000_001,
};

describe('openRippleDb', () => {
  // plan Step 1: "opens database `ripple`, version 1, with one object store `cards` (keyPath `key`)"
  it('creates the ripple database, version 1, with a cards store keyed by key', async () => {
    const db = await openRippleDb();
    expect([db.name, db.version]).toEqual(['ripple', 1]);
    expect([...db.objectStoreNames]).toEqual(['cards']);
    expect(db.transaction('cards').store.keyPath).toBe('key');
    db.close();
  });

  // plan Step 1 test: "reopening keeps data"; `getAllCards(db)` lists every card
  it('keeps data when reopened', async () => {
    const first = await openRippleDb();
    expect(await getAllCards(first)).toEqual([]);
    await first.put('cards', full);
    await first.put('cards', minimal);
    first.close();
    const second = await openRippleDb();
    const keys = (await getAllCards(second)).map((c) => c.key).sort();
    expect(keys).toEqual(['front:adiós', 'id:7']);
    expect(await second.get('cards', 'id:7')).toStrictEqual(full);
    second.close();
  });

  // plan Step 1 test: "a card round-trips" (with and without the optional fields)
  it.each([
    { name: 'every field', card: full },
    { name: 'no optional fields', card: minimal },
  ])('round-trips a card with $name', async ({ card }) => {
    const db = await openRippleDb();
    await db.put('cards', card);
    expect(await db.get('cards', card.key)).toStrictEqual(card);
    db.close();
  });
});
