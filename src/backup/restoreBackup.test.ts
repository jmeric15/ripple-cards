import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import type { StoredCard } from '../storage/db';
import { applyRestore, readBackup, restoreBackup } from './backupActions';
import fixture from './fixtures/v1-backup.json';
import type { Backup } from './format';
import { readLastBackupAt } from './lastBackup';

// Sources: plan.md "Restore" and "After a restore" (lines 43–51), step 2 (85–91).
const V1 = fixture as unknown as Backup;
const NOW = V1.exportedAt + 86_400_000; // restored a day after the file was saved
const HOUR = 3_600_000;
// What the phone held before the restore.
const SEED: Backup = {
  ...V1,
  cards: [
    { key: 'front:perro', front: 'perro', back: 'dog', tags: [], archived: false, createdAt: 1 },
  ],
  days: [{ day: '2026-12-01', reviews: [], newCards: ['front:perro'], answered: {} }],
  reviewLog: [{ cardKey: 'front:perro', day: '2026-12-01', at: 1, outcome: 'right' }],
};
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
const fakeStore = (entries: Record<string, string> = {}) => {
  const map = new Map(Object.entries(entries));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};
const fakeStorage = (persisted: () => Promise<boolean>) => ({
  persisted: vi.fn(persisted),
  persist: vi.fn(async () => true),
});

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const db = await getDb();
  await db.put('cards', SEED.cards[0]);
  await db.put('days', SEED.days[0]);
  await db.add('reviewLog', SEED.reviewLog[0]);
});
afterEach(async () => {
  await closeShared();
  vi.unstubAllGlobals();
});

describe('restoreBackup', () => {
  // plan.md:43–45, 86–87 "readBackup after restore equals fixture except exportedAt"; the log in
  // file order (the fixture's third entry has an earlier `at` than its second)
  it('replaces everything on the phone with exactly the backup, log in file order', async () => {
    await restoreBackup(V1);
    const after = await readBackup(V1.exportedAt);
    expect(after).toEqual({ ...fixture, version: 8, pictures: [] }); // M9 7.2, M10 8.1a, M11 9.1b, M13 13.2, M18 18.2: read back as a v8 backup
    expect(after.reviewLog.map((e) => e.at)).toEqual([1796958300000, 1796958360000, 1796954760000]);
  });

  // plan.md:89 "a backup with no log entries"
  it('restores a backup with no log entries', async () => {
    await restoreBackup({ ...V1, reviewLog: [] });
    expect(await readBackup(V1.exportedAt)).toEqual({
      ...fixture,
      version: 8,
      reviewLog: [],
      pictures: [],
    }); // M18 18.2
  });

  // plan.md:45, 89–91 all or nothing: one put fails inside the restore → it rejects and the
  // phone still holds the seed
  it('changes nothing when one write fails', async () => {
    const uncloneable: StoredCard = { ...SEED.cards[0], notes: (() => 'x') as unknown as string };
    await expect(restoreBackup({ ...V1, cards: [...V1.cards, uncloneable] })).rejects.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0)); // let stray rejections surface here
    expect(await readBackup(SEED.exportedAt)).toEqual({ ...SEED, version: 8, pictures: [] }); // M18 18.2
  });
});

describe('applyRestore', () => {
  const KEY = 'ripple.lastBackupAt'; // 12a's storage key (src/backup/lastBackup.ts)
  const persisted = async () => true;

  // plan.md:47–50, 87–88 lastBackupAt: none → exportedAt, older → exportedAt, newer → unchanged,
  // future exportedAt → now
  it.each([
    ['none stored', undefined, V1.exportedAt, V1.exportedAt],
    ['an older one stored', V1.exportedAt - HOUR, V1.exportedAt, V1.exportedAt],
    ['a newer one stored', V1.exportedAt + HOUR, V1.exportedAt, V1.exportedAt + HOUR],
    ['a file dated in the future', undefined, NOW + HOUR, NOW],
  ])('with %s records the expected last backup', async (_, stored, exportedAt, want) => {
    const store = fakeStore(stored === undefined ? {} : { [KEY]: String(stored) });
    const storage = fakeStorage(persisted) as unknown as StorageManager;
    await applyRestore({ ...V1, exportedAt }, { now: NOW, store, storage });
    expect(readLastBackupAt(store)).toBe(want);
  });

  // plan.md:51, 88 "persistence requested and its failure ignored"
  it.each([
    ['granted', async () => false, 1],
    ['failing', () => Promise.reject(new Error('storage gone')), 0],
  ])('asks to persist storage, and a %s request still restores', async (_, ask, persists) => {
    const storage = fakeStorage(ask);
    const deps = { now: NOW, store: fakeStore(), storage: storage as unknown as StorageManager };
    await applyRestore(V1, deps); // rejecting would fail the test
    expect(storage.persisted).toHaveBeenCalled();
    expect(storage.persist).toHaveBeenCalledTimes(persists);
  });
});
