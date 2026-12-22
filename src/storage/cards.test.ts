// The implementer may move this import into vitest `setupFiles` (plan Step 1).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ParsedCard } from '../cards/parseCards';
import { setArchived, importCards, requestPersistence } from './cards';
import { getAllCards, openRippleDb } from './db';

// Sources: plan.md Step 3 (rules and test list); project-plan "Merge on re-import".
const NOW = 1_800_000_000_000;
const LATER = NOW + 86_400_000;
const row = (front: string, back: string): ParsedCard => ({ front, back, tags: [], line: 2 });
const FILE = [row('hola', 'hello'), row('adiós', 'goodbye')];

// [added, updated, unchanged, missing]; ImportSummary.missing's type (count or list) is not
// settled, so compare its size only.
type Summary = Awaited<ReturnType<typeof importCards>>;
const counts = ({ added, updated, unchanged, missing }: Summary) => [
  added,
  updated,
  unchanged,
  Array.isArray(missing) ? missing.length : missing,
];

// The order getAllCards returns is not settled: sort by key.
const all = async () => (await getAllCards(db)).sort((a, b) => (a.key < b.key ? -1 : 1));

let db: Awaited<ReturnType<typeof openRippleDb>>;
beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  db = await openRippleDb();
});
afterEach(() => {
  db.close();
  vi.unstubAllGlobals();
});

describe('importCards', () => {
  // plan Step 3 test: "import into an empty DB, then the same file again → all unchanged and
  // stored cards identical"
  it('adds a file to an empty DB, then finds the same file unchanged', async () => {
    expect(counts(await importCards(db, FILE, NOW))).toEqual([2, 0, 0, 0]);
    const before = await all();
    expect(before.map((c) => [c.key, c.createdAt, c.archived])).toEqual([
      ['front:adiós', NOW + 1, false],
      ['front:hola', NOW, false],
    ]);
    expect(counts(await importCards(db, FILE, LATER))).toEqual([0, 0, 2, 0]);
    expect(await all()).toEqual(before);
  });

  // plan Step 3 test: "one edited back and one removed row → updated 1, missing 1";
  // project-plan: cards missing from the file are kept
  it('updates an edited card and keeps a card missing from the file', async () => {
    await importCards(db, FILE, NOW);
    expect(counts(await importCards(db, [row('hola', 'hi')], LATER))).toEqual([0, 1, 0, 1]);
    const cards = await all();
    expect(cards.map((c) => [c.key, c.back, c.archived, c.createdAt])).toEqual([
      ['front:adiós', 'goodbye', false, NOW + 1],
      ['front:hola', 'hi', false, NOW],
    ]);
  });

  // plan Step 3 test: "an import containing a card that can't be cloned (a function in a field,
  // forced in the test) throws and leaves the store exactly as before, with no unhandled
  // rejection" (Vitest fails the run on any unhandled rejection)
  it('rolls back the whole import when a card cannot be stored', async () => {
    await importCards(db, FILE, NOW);
    const before = await all();
    const uncloneable = { ...row('nuevo', 'new'), notes: (() => 'x') as unknown as string };
    const bad = [row('hola', 'hi'), uncloneable];
    await expect(importCards(db, bad, LATER)).rejects.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0)); // let stray rejections surface here
    expect(await all()).toEqual(before);
  });
});

describe('setArchived', () => {
  // plan Step 3 test: "archive then re-import brings it back"
  it('archives a card, and re-importing it brings it back', async () => {
    await importCards(db, FILE, NOW);
    await setArchived(db, ['front:hola'], true);
    const archivedFlags = async () => (await all()).map((c) => [c.key, c.archived]);
    expect(await archivedFlags()).toEqual([
      ['front:adiós', false],
      ['front:hola', true],
    ]);
    await importCards(db, FILE, LATER);
    expect(await archivedFlags()).toEqual([
      ['front:adiós', false],
      ['front:hola', false],
    ]);
  });

  // plan Step 3: "unknown keys are ignored"; test: "archiving an unknown key changes nothing"
  it('ignores an unknown key', async () => {
    await importCards(db, FILE, NOW);
    const before = await all();
    await setArchived(db, ['front:nope'], true);
    expect(await all()).toEqual(before);
  });
});

describe('requestPersistence', () => {
  // plan Step 3: "storage.persisted() then, if false, storage.persist()"
  it.each([
    { persisted: true, granted: false, result: 'persisted', asked: 0 },
    { persisted: false, granted: true, result: 'persisted', asked: 1 },
    { persisted: false, granted: false, result: 'denied', asked: 1 },
  ])(
    'persisted() $persisted, persist() $granted → $result',
    async ({ persisted, granted, result, asked }) => {
      const storage = {
        persisted: vi.fn(async () => persisted),
        persist: vi.fn(async () => granted),
      };
      expect(await requestPersistence(storage as unknown as StorageManager)).toBe(result);
      expect(storage.persist).toHaveBeenCalledTimes(asked);
    },
  );

  // plan Step 3: "`unsupported` when the API is missing" (default argument is navigator.storage)
  it('reports unsupported when navigator.storage is missing', async () => {
    vi.stubGlobal('navigator', {});
    expect(await requestPersistence()).toBe('unsupported');
  });
});
