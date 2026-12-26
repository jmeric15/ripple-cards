import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import type { RippleDb, StoredCard, StoredPicture } from '../storage/db';
import { restoreBackup } from './backupActions';
import v7 from './fixtures/v7-backup.json';
import type { Backup } from './format';

// Acceptance, 18.1 plan v4 Step 3 (Restore replaces pictures); lands with Step 3. Sources, cited as:
// - request.md:18 "back up a picture per card"; request.md:42 "stored data fixed forward";
//   request.md plan gate → milestone plan 18.1 (lines 246-258): 256 "Restore clears `pictures` too
//   (a backup without pictures leaves none behind)".
// - plan:N = plan.md (v4) line N: 55-56 "Restore clears `pictures` too. A v1–v7 backup leaves no
//   pictures"; 79 Step 3; 140-144 the restore tests.
// Pictures are seeded with db.put('pictures', …): nothing writes them yet (plan:121-122).
const V7 = v7 as unknown as Backup;
// What the phone held before the restore: one card the backup lacks, one it also has.
const PERRO: StoredCard = {
  ...{ key: 'front:perro', front: 'perro', back: 'dog', tags: [], archived: false },
  createdAt: 1,
};
const HOLA: StoredCard = { ...PERRO, key: 'front:hola', front: 'hola', back: 'hi' };
const PERRO_BYTES = [0xff, 0xd8, 7, 8, 9];
const HOLA_BYTES = [0xff, 0xd8, 1, 2, 3];
const picture = (cardKey: string, bytes: number[]): StoredPicture => ({
  cardKey,
  bytes: new Uint8Array(bytes).buffer,
});
/** Every stored picture as [cardKey, its bytes], in key order. */
const pictures = async (db: RippleDb) =>
  (await db.getAll('pictures')).map((p) => [p.cardKey, [...new Uint8Array(p.bytes)]]);
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const db = await getDb();
  for (const card of [PERRO, HOLA]) await db.put('cards', card);
  await db.put('pictures', picture('front:perro', PERRO_BYTES));
  await db.put('pictures', picture('front:hola', HOLA_BYTES));
});
afterEach(async () => {
  await closeShared();
  vi.unstubAllGlobals();
});

describe('restoreBackup and pictures', () => {
  // plan:143 "A v7 restore leaves `pictures` empty"; plan:55-56; milestone plan 18.1 (256) "a
  // backup without pictures leaves none behind", including the picture of front:hola, a card the
  // v7 fixture also holds; plan:140-141 every key in `pictures` is a stored card key
  it('a v7 restore leaves pictures empty, even under a key the backup also has', async () => {
    await restoreBackup(V7);
    const db = await getDb();
    expect((await db.getAllKeys('cards')).sort()).toEqual(['front:hola', 'id:c2']);
    expect(await db.count('pictures')).toBe(0);
    expect(await db.getAllKeys('pictures')).toEqual([]);
  });

  // plan:144 "A restore that fails (one write throws) leaves the pictures as they were"; plan:13
  // "writes all or nothing"
  it('a restore whose write fails leaves the pictures and cards as they were', async () => {
    const uncloneable = { ...PERRO, key: 'front:x', notes: (() => 'x') as unknown as string };
    const broken: Backup = { ...V7, cards: [...V7.cards, uncloneable] };
    await expect(restoreBackup(broken)).rejects.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0)); // let stray rejections surface here
    const db = await getDb();
    expect(await pictures(db)).toEqual([
      ['front:hola', HOLA_BYTES],
      ['front:perro', PERRO_BYTES],
    ]);
    expect(await db.getAll('cards')).toStrictEqual([HOLA, PERRO]);
    const cardKeys = await db.getAllKeys('cards');
    for (const key of await db.getAllKeys('pictures')) expect(cardKeys).toContain(key);
  });
});
