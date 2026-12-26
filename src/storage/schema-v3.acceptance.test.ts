import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEYED_STORES, openRippleDb, type StoredPicture } from './db';

// Acceptance, 18.1 plan v4 Step 1 (Version 3); lands with Step 1. Sources, cited below as:
// - request.md:18 "M18 Pictures on cards: add, show and back up a picture per card"; request.md:42
//   "stored data fixed forward"; request.md plan gate → milestone plan 18.1 (lines 246-258).
// - plan:N = plan.md (v4) line N: 34-36 the store and StoredPicture; 47 KEYED_STORES; 68-69 Step 1;
//   125-130 the schema tests.
const CARD = {
  ...{ key: 'front:hola', front: 'hola', back: 'hello', tags: ['a1'], archived: false },
  createdAt: 1_790_000_000_000,
  schedule: { due: 9, stability: 2, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 },
  best: 2,
};
const DAY = {
  ...{ day: '2026-12-20', reviews: ['front:hola'], newCards: [] },
  answered: { 'front:hola': 'right' },
};
const LOG = [
  { cardKey: 'front:hola', day: '2026-12-20', at: 1_790_000_100_000, outcome: 'wrong' },
  { cardKey: 'front:hola', day: '2026-12-20', at: 1_790_000_200_000, outcome: 'right', due: 9 },
];
// The first bytes of a JPEG (SOI, APP0 "JFIF"), then 0 and 255: an independent literal.
const BYTES = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff];
const FOUR_STORES = ['cards', 'days', 'pictures', 'reviewLog'];
const storeNames = (db: { objectStoreNames: DOMStringList }) => [...db.objectStoreNames].sort();
const isArrayBuffer = (value: unknown) =>
  Object.prototype.toString.call(value) === '[object ArrayBuffer]';

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('openRippleDb, version 3', () => {
  // plan:125 "A fresh open is version 3 with four stores, and `pictures` has keyPath `cardKey`";
  // plan:34 "`pictures`, keyPath `cardKey`, no indexes"; milestone plan 18.1 (248) "`DB_VERSION` 3
  // adds a `pictures` store"
  it('creates version 3 with four stores; pictures is keyed by cardKey with no indexes', async () => {
    const db = await openRippleDb();
    expect([db.name, db.version]).toEqual(['ripple', 3]);
    expect(storeNames(db)).toEqual(FOUR_STORES);
    const pictures = db.transaction('pictures').store;
    expect(pictures.keyPath).toBe('cardKey');
    expect(pictures.autoIncrement).toBe(false);
    expect([...pictures.indexNames]).toEqual([]);
    db.close();
  });

  // plan:126-127 "A version-2 database holding a card, a day and two log entries (made with
  // `openDB` at 2) opens as 3, with all of them unchanged and `pictures` empty"; request.md:42
  // "stored data fixed forward"
  it('upgrades a real version-2 database in place, keeping card, day and log exactly', async () => {
    const v2 = await openDB('ripple', 2, {
      // version 2's upgrade, as db.ts at 1b74a47 runs it
      upgrade(db, oldVersion) {
        if (oldVersion < 1) db.createObjectStore('cards', { keyPath: 'key' });
        if (oldVersion < 2) {
          db.createObjectStore('days', { keyPath: 'day' });
          db.createObjectStore('reviewLog', { autoIncrement: true });
        }
      },
    });
    await v2.put('cards', CARD);
    await v2.put('days', DAY);
    for (const entry of LOG) await v2.add('reviewLog', entry);
    v2.close();

    const db = await openRippleDb();
    expect(db.version).toBe(3);
    expect(storeNames(db)).toEqual(FOUR_STORES);
    expect(await db.getAll('cards')).toStrictEqual([CARD]);
    expect(await db.getAll('days')).toStrictEqual([DAY]);
    expect(await db.getAllKeys('reviewLog')).toEqual([1, 2]);
    expect(await db.getAll('reviewLog')).toStrictEqual(LOG);
    expect(await db.count('pictures')).toBe(0);
    db.close();
  });

  // plan:128 "A version-1 database upgrades straight to 3"
  it('upgrades a version-1 database straight to 3, keeping its card', async () => {
    const v1 = await openDB('ripple', 1, {
      upgrade: (db) => db.createObjectStore('cards', { keyPath: 'key' }),
    });
    await v1.put('cards', CARD);
    v1.close();

    const db = await openRippleDb();
    expect(db.version).toBe(3);
    expect(storeNames(db)).toEqual(FOUR_STORES);
    expect(await db.getAll('cards')).toStrictEqual([CARD]);
    expect(await db.count('pictures')).toBe(0);
    db.close();
  });

  // plan:129 "Picture bytes round-trip byte for byte"; plan:35, 44-45 `bytes: ArrayBuffer`, "not
  // `Blob`"
  it('keeps a picture as an ArrayBuffer, byte for byte, across a reopen', async () => {
    const first = await openRippleDb();
    const picture: StoredPicture = { cardKey: 'front:hola', bytes: new Uint8Array(BYTES).buffer };
    await first.put('pictures', picture);
    first.close();

    const db = await openRippleDb();
    const read = await db.get('pictures', 'front:hola');
    expect(read?.cardKey).toBe('front:hola');
    expect(isArrayBuffer(read?.bytes)).toBe(true);
    expect([...new Uint8Array(read?.bytes as ArrayBuffer)]).toEqual(BYTES);
    db.close();
  });

  // request.md:42 "stored data fixed forward"; milestone plan 18.1 (257-258) "After merge, an older
  // build can't open the database, as with every version step (fixed forward)"
  it('is not opened by a version-2 build afterwards (VersionError)', async () => {
    (await openRippleDb()).close();
    await expect(openDB('ripple', 2)).rejects.toMatchObject({ name: 'VersionError' });
  });
});

describe('KEYED_STORES', () => {
  // plan:47 "`['cards', 'days', 'reviewLog', 'pictures'] as const`, every store a card key
  // reaches"; plan:130 "`KEYED_STORES` lists exactly the database's stores"
  it("lists exactly the database's stores", async () => {
    expect(KEYED_STORES).toEqual(['cards', 'days', 'reviewLog', 'pictures']);
    const db = await openRippleDb();
    expect([...KEYED_STORES].sort()).toEqual(storeNames(db));
    db.close();
  });
});
