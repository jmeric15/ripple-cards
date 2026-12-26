import 'fake-indexeddb/auto';
import { IDBFactory, IDBObjectStore, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ParsedCard } from '../cards/parseCards';
import { importCards, saveCard } from './cards';
import { getDb } from './connection';
import {
  KEYED_STORES,
  commitWrites,
  writeTransaction,
  type RippleDb,
  type StoredCard,
  type StoredPicture,
} from './db';
import { moveKeyedRecords } from './rekey';

// Acceptance, 18.1 plan v4 Step 2 (Pictures follow re-keys); lands with Step 2. Sources, cited as:
// - request.md:18 "add, show and back up a picture per card"; request.md plan gate → milestone plan
//   18.1 (lines 246-258): 251 "Re-keys move it (`moveKeyedRecords`)", 254-255 "A re-key moves the
//   picture with the card".
// - plan:N = plan.md (v4) line N: 37-41 one picture per card, by the card's own key, nothing under
//   `rev:`; 49-53 the rule and moveKeyedRecords; 74-75 Step 2; 132-141 the re-key tests.
// Pictures are seeded with db.put('pictures', …): nothing writes them yet (plan:121-122).
const NOW = 1_800_000_000_000;
const stored = (key: string, front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front, back: 'b', tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const row = (front: string, back: string, id?: string): ParsedCard => ({
  ...{ front, back, tags: [], line: 1 },
  ...(id ? { id } : {}),
});
const HOLA_BYTES = [0xff, 0xd8, 1, 2, 3];
const C2_BYTES = [0xff, 0xd8, 4, 5, 6];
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
// plan:49 "a picture exists only under a stored card's key"; plan:140-141 "After every re-key and
// restore test, every key in `pictures` is a stored card key"; plan:40-41 "nothing is stored under
// a `rev:` key"
const expectTheRule = async (db: RippleDb) => {
  const cardKeys = await db.getAllKeys('cards');
  const pictureKeys = await db.getAllKeys('pictures');
  for (const key of pictureKeys) expect(cardKeys).toContain(key);
  expect(pictureKeys.filter((key) => key.startsWith('rev:'))).toEqual([]);
};

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const db = await getDb();
  await db.put('cards', stored('front:hola', 'hola')); // no id: a front edit re-keys it
  await db.put('cards', stored('id:c2', 'adiós', { id: 'c2' }));
  await db.put('cards', stored('front:gato', 'gato')); // no id, no picture
  await db.put('pictures', picture('front:hola', HOLA_BYTES));
  await db.put('pictures', picture('id:c2', C2_BYTES));
});
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
});

describe('saveCard moves a picture with a re-keyed card', () => {
  // plan:132-133 "Editing the front of an id-less card that has a picture moves the picture to the
  // new key and leaves nothing under the old one"; plan:136 "Other cards' pictures are untouched"
  it('a front edit of an id-less card moves its picture, none left under the old key', async () => {
    const db = await getDb();
    const result = await saveCard(db, { front: 'hola!', back: 'b' }, NOW, 'front:hola', () => 'a1');
    expect(result).toMatchObject({ status: 'saved', from: 'front:hola', card: { key: 'id:a1' } });
    expect(await db.get('pictures', 'front:hola')).toBeUndefined();
    expect(await pictures(db)).toEqual([
      ['id:a1', HOLA_BYTES],
      ['id:c2', C2_BYTES],
    ]);
    await expectTheRule(db);
  });

  // plan:13 "`writeTransaction` plus `commitWrites` make writes all or nothing"; plan:47-48 a
  // re-key's transaction opens KEYED_STORES; plan:51-52 the picture move is returned as writes for
  // that transaction. So a failed picture write leaves the card and its picture under the old key.
  it('a re-key whose picture write fails leaves the card and its picture where they were', async () => {
    const db = await getDb();
    const realPut = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      ...args
    ) {
      if (typeof args[0] === 'object' && args[0] !== null && 'bytes' in args[0])
        throw new DOMException('uncloneable', 'DataCloneError');
      return realPut.apply(this, args);
    });
    const fields = { front: 'hola!', back: 'b' };
    const saving = saveCard(db, fields, NOW, 'front:hola', () => 'a1');
    await expect(saving).rejects.toThrow('uncloneable');
    vi.restoreAllMocks();
    expect((await db.getAllKeys('cards')).sort()).toEqual(['front:gato', 'front:hola', 'id:c2']);
    expect(await pictures(db)).toEqual([
      ['front:hola', HOLA_BYTES],
      ['id:c2', C2_BYTES],
    ]);
    await expectTheRule(db);
  });

  // plan:135 "A re-key of a card with no picture creates none"
  it('a front edit of an id-less card with no picture creates none', async () => {
    const db = await getDb();
    await saveCard(db, { front: 'gatito', back: 'b' }, NOW, 'front:gato', () => 'a2');
    expect(await db.getAllKeys('cards')).toContain('id:a2');
    expect(await pictures(db)).toEqual([
      ['front:hola', HOLA_BYTES],
      ['id:c2', C2_BYTES],
    ]);
    await expectTheRule(db);
  });

  // plan:137-138 "An edit that keeps the key ... leave[s] the picture where it is: both run in
  // transactions that now open `pictures`"; plan:18 only "a front change on a card with no id"
  // re-keys
  it.each<[string, string, { front: string; back: string }]>([
    ['a back edit of an id-less card', 'front:hola', { front: 'hola', back: 'hi there' }],
    ['a front edit of a card with an id', 'id:c2', { front: 'adiós!', back: 'bye' }],
  ])('%s keeps the key and leaves the pictures where they are', async (_, key, fields) => {
    const db = await getDb();
    const result = await saveCard(db, fields, NOW, key, () => 'unused');
    expect(result).toMatchObject({ status: 'saved', card: { key } });
    expect(result).not.toHaveProperty('from');
    expect(await pictures(db)).toEqual([
      ['front:hola', HOLA_BYTES],
      ['id:c2', C2_BYTES],
    ]);
    await expectTheRule(db);
  });
});

describe('importCards moves a picture with a re-keyed card', () => {
  // plan:134 "An import that re-keys a card (an id column added) moves its picture"; plan:136
  // "Other cards' pictures are untouched, and nothing is stored under a `rev:` key"
  it('a file that adds an id column moves the picture to the id key', async () => {
    const db = await getDb();
    await importCards(db, [row('hola', 'b', 'c9'), row('adiós', 'b', 'c2'), row('gato', 'b')], NOW);
    expect((await db.getAllKeys('cards')).sort()).toEqual(['front:gato', 'id:c2', 'id:c9']);
    expect(await db.get('pictures', 'front:hola')).toBeUndefined();
    expect(await pictures(db)).toEqual([
      ['id:c2', C2_BYTES],
      ['id:c9', HOLA_BYTES],
    ]);
    await expectTheRule(db);
  });

  // plan:135 "A re-key of a card with no picture creates none" (through an import)
  it('re-keying a card with no picture creates none', async () => {
    const db = await getDb();
    await importCards(db, [row('hola', 'b'), row('adiós', 'b', 'c2'), row('gato', 'b', 'c7')], NOW);
    expect((await db.getAllKeys('cards')).sort()).toEqual(['front:hola', 'id:c2', 'id:c7']);
    expect(await pictures(db)).toEqual([
      ['front:hola', HOLA_BYTES],
      ['id:c2', C2_BYTES],
    ]);
    await expectTheRule(db);
  });

  // plan:137-138 "... and an import with no re-key leave the picture where it is"
  it('an import with no re-key leaves the pictures where they are', async () => {
    const db = await getDb();
    await importCards(db, [row('hola', 'new back'), row('adiós', 'b', 'c2')], NOW);
    expect((await db.get('cards', 'front:hola'))?.back).toBe('new back');
    expect(await pictures(db)).toEqual([
      ['front:hola', HOLA_BYTES],
      ['id:c2', C2_BYTES],
    ]);
    await expectTheRule(db);
  });
});

describe('moveKeyedRecords', () => {
  // plan:51-52 "`moveHistory` becomes `moveKeyedRecords`: for each forward move whose old key has a
  // picture, it adds `delete(from)` then `put({ ...picture, cardKey: to })`"; plan:47-48 a re-key's
  // transaction opens KEYED_STORES. The seeded cards have no days or log, so only those two writes.
  it('returns the picture move as writes that commitWrites runs in the same transaction', async () => {
    const db = await getDb();
    const tx = writeTransaction(db, KEYED_STORES);
    const writes = await moveKeyedRecords(tx, new Map([['front:hola', 'id:x1']]));
    expect(writes).toHaveLength(2);
    await commitWrites(tx, writes);
    expect(await pictures(db)).toEqual([
      ['id:c2', C2_BYTES],
      ['id:x1', HOLA_BYTES],
    ]);
  });
});
