import 'fake-indexeddb/auto';
import { IDBFactory, IDBObjectStore, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPicture, saveWord } from '../cards/cardActions';
import { saveCard, type CardFields } from './cards';
import { getDb } from './connection';
import type { RippleDb, StoredCard } from './db';

// Acceptance, 18.3 plan v2 Step 2 (Saving a picture with the card); lands with Step 2. Sources:
// - request.md:18 "add, show and back up a picture per card"; request.md:62-64 approved the
//   milestone plan.
// - milestone:N = .git/ripple-m17-20-plan.md line N: 285 "Replace and Remove; saved with the card's
//   Save, never before"; 292-293 "`CardFields.picture?: ArrayBuffer | null` (null removes), written
//   in saveCard's transaction under the card's final key, after the re-key moves"; 254-255 "A
//   re-key moves the picture with the card"; 269 a backup's picture is "at most 400 KB".
// - plan:N = plan.md (v2) line N: 86-92 saveCard, 98 loadPicture (names and signatures only).
const NOW = 1_800_000_000_000;
const stored = (key: string, front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front, back: 'b', tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const buffer = (bytes: number[]) => new Uint8Array(bytes).buffer;
const HOLA = [0xff, 0xd8, 1, 2, 3];
const C2 = [0xff, 0xd8, 4, 5, 6];
const NEW = [0xff, 0xd8, 7, 8, 9];
const HOLA_ROW = ['front:hola', HOLA];
const C2_ROW = ['id:c2', C2];
const SEEDED = [HOLA_ROW, C2_ROW];
/** Every stored picture as [cardKey, its bytes], in key order. */
const pictures = async (db: RippleDb) =>
  (await db.getAll('pictures')).map((p) => [p.cardKey, [...new Uint8Array(p.bytes)]]);
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
type Picture = Pick<CardFields, 'picture'>;

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const db = await getDb();
  await db.put('cards', stored('front:hola', 'hola')); // no id: a front edit re-keys it
  await db.put('cards', stored('id:c2', 'adiós', { id: 'c2' }));
  await db.put('cards', stored('front:gato', 'gato')); // no picture
  await db.put('pictures', { cardKey: 'front:hola', bytes: buffer(HOLA) });
  await db.put('pictures', { cardKey: 'id:c2', bytes: buffer(C2) });
});
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
});

describe('Save keeps the picture with the card (milestone:285, 292-293)', () => {
  it('a new word saved with a picture has it under its own key', async () => {
    const db = await getDb();
    const fields = { front: 'perro', back: 'dog', picture: buffer(NEW) };
    const result = await saveCard(db, fields, NOW, undefined, () => 'a1');
    expect(result).toMatchObject({ status: 'saved', card: { key: 'id:a1' } });
    expect(await pictures(db)).toEqual([HOLA_ROW, ['id:a1', NEW], C2_ROW]);
  });

  it('an older word gets its first picture', async () => {
    const db = await getDb();
    await saveCard(db, { front: 'gato', back: 'cat', picture: buffer(NEW) }, NOW, 'front:gato');
    expect(await pictures(db)).toEqual([['front:gato', NEW], ...SEEDED]);
  });

  // milestone:285 Replace and Remove; 292 "null removes"; left out (or undefined) is the `?` of
  // 292: an edit of the words alone keeps "a picture per card" (request.md:18)
  it.each<[string, Picture, unknown[]]>([
    ['Replace', { picture: buffer(NEW) }, [HOLA_ROW, ['id:c2', NEW]]],
    ['Remove (null)', { picture: null }, [HOLA_ROW]],
    ['an edit that leaves the picture out', {}, SEEDED],
    ['an edit with picture: undefined', { picture: undefined }, SEEDED],
  ])('%s, keeping the key', async (_, picture, expected) => {
    const db = await getDb();
    const result = await saveCard(db, { front: 'adiós', back: 'bye', ...picture }, NOW, 'id:c2');
    expect(result).toMatchObject({ status: 'saved', card: { key: 'id:c2' } });
    expect(result).not.toHaveProperty('from');
    expect(await pictures(db)).toEqual(expected);
  });

  // milestone:292-293 "under the card's final key, after the re-key moves"; 254-255 a re-key moves
  // the picture with the card. Changing an id-less card's front moves its key to id:a1.
  it.each<[string, Picture, unknown[]]>([
    [
      'a new picture: only the new bytes, under the new key',
      { picture: buffer(NEW) },
      [['id:a1', NEW], C2_ROW],
    ],
    ['Remove: no picture under either key', { picture: null }, [C2_ROW]],
    ['the picture left out: the old one moves with the card', {}, [['id:a1', HOLA], C2_ROW]],
  ])('a front edit that moves the key, with %s', async (_, picture, expected) => {
    const db = await getDb();
    const fields = { front: 'hola!', back: 'b', ...picture };
    const result = await saveCard(db, fields, NOW, 'front:hola', () => 'a1');
    expect(result).toMatchObject({ status: 'saved', from: 'front:hola', card: { key: 'id:a1' } });
    expect(await pictures(db)).toEqual(expected);
  });
});

// request.md:18 "back up a picture per card": a picture the backup can't carry (milestone:269 "at
// most 400 KB", read as 400,000 bytes, format.ts:45; no empty data, format.ts:357) isn't stored
describe('a picture no backup could carry is refused, with nothing written', () => {
  const ADD = { key: undefined, front: 'perro', back: 'dog' };
  const EDIT = { key: 'front:hola', front: 'hola!', back: 'new' };
  it.each([
    ['an empty picture on a new word', 0, ADD],
    ['a picture over 400,000 bytes on a new word', 400_001, ADD],
    ['an empty picture on an edit', 0, EDIT],
    ['a picture over 400,000 bytes on an edit', 400_001, EDIT],
  ])('%s', async (_, size, { key, front, back }) => {
    const db = await getDb();
    const cards = await db.getAll('cards');
    const fields = { front, back, picture: new ArrayBuffer(size) };
    expect(await saveCard(db, fields, NOW, key, () => 'a1')).toEqual({ status: 'bad-picture' });
    expect(await db.getAll('cards')).toEqual(cards);
    expect(await pictures(db)).toEqual(SEEDED);
  });

  it('a picture of exactly 400,000 bytes is stored', async () => {
    const db = await getDb();
    const fields = { front: 'perro', back: 'dog', picture: new ArrayBuffer(400_000) };
    const result = await saveCard(db, fields, NOW, undefined, () => 'a1');
    expect(result.status).toBe('saved');
    expect((await db.get('pictures', 'id:a1'))?.bytes.byteLength).toBe(400_000);
  });

  it('the card form is told why, and nothing is saved', async () => {
    const fields = { front: 'perro', back: 'dog', picture: new ArrayBuffer(0) };
    const result = await saveWord(fields, NOW);
    expect(result.ok).toBe(false);
    expect(result.ok ? '' : result.message).toMatch(/picture/i);
    expect(await (await getDb()).count('cards')).toBe(3);
  });
});

// milestone:285 "saved with the card's Save, never before": a Save that's refused stores no picture
describe('every other refusal stores no picture', () => {
  it.each<[string, CardFields, string | undefined, string]>([
    ['an empty word', { front: ' ', back: 'dog' }, undefined, 'empty'],
    ['a word already there', { front: 'gato', back: 'cat' }, undefined, 'duplicate'],
    ['a word changed elsewhere', { front: 'x', back: 'y' }, 'front:nope', 'missing'],
    [
      'a deck name that isn’t one',
      { front: 'perro', back: 'dog', deck: '' },
      undefined,
      'bad-deck',
    ],
  ])('%s', async (_, fields, key, status) => {
    const db = await getDb();
    const result = await saveCard(db, { ...fields, picture: buffer(NEW) }, NOW, key, () => 'a1');
    expect(result.status).toBe(status);
    expect(await pictures(db)).toEqual(SEEDED);
  });
});

// milestone:292 "written in saveCard's transaction": the card and its picture land together or not
// at all, whichever write fails (18.1's spy, picture-rekey.acceptance.test.ts:93-112)
describe('the card and its picture are saved together or not at all', () => {
  const failPutsHolding = (field: 'bytes' | 'front') => {
    const realPut = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      ...args
    ) {
      if (typeof args[0] === 'object' && args[0] !== null && field in args[0])
        throw new DOMException('uncloneable', 'DataCloneError');
      return realPut.apply(this, args);
    });
  };
  it.each<[string, 'bytes' | 'front', string | undefined]>([
    ['a new word whose picture write fails', 'bytes', undefined],
    ['a new word whose card write fails', 'front', undefined],
    ['an edit whose picture write fails', 'bytes', 'id:c2'],
    ['an edit whose card write fails', 'front', 'id:c2'],
  ])('%s leaves every card and picture as it was', async (_, failing, key) => {
    const db = await getDb();
    const cards = await db.getAll('cards');
    failPutsHolding(failing);
    const fields = { front: key ? 'adiós' : 'perro', back: 'new', picture: buffer(NEW) };
    const saving = saveCard(db, fields, NOW, key, () => 'a1');
    await expect(saving).rejects.toThrow('uncloneable');
    vi.restoreAllMocks();
    expect(await db.getAll('cards')).toEqual(cards);
    expect(await pictures(db)).toEqual(SEEDED);
  });
});

// milestone:285 "a preview": the edit form shows the word's stored picture
describe('loadPicture', () => {
  it('gives a word’s stored picture, and nothing for a word without one', async () => {
    const shown = await loadPicture('id:c2');
    expect(shown && [...new Uint8Array(shown)]).toEqual(C2);
    expect(await loadPicture('front:gato')).toBeUndefined();
  });
});
