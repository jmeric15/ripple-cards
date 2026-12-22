import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ParsedCard } from '../cards/parseCards';
import { setArchived, importCards, requestPersistence } from './cards';
import { getAllCards, openRippleDb, type RippleDb, type StoredCard } from './db';
import { mergeImport } from './merge';

// Pins the Gate 1 decisions (request.md) and the review round 1 fixes.
const row = (front: string, extra: Partial<ParsedCard> = {}): ParsedCard => ({
  front,
  back: 'b',
  tags: [],
  line: 1,
  ...extra,
});
const stored = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  key,
  front: 'hola',
  back: 'b',
  tags: [],
  archived: false,
  createdAt: 1,
  ...extra,
});

let db: RippleDb;
beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  db = await openRippleDb();
});
afterEach(() => {
  db.close();
  vi.unstubAllGlobals();
});

it('lets the first row in the file claim a card by its front', () => {
  const plan = mergeImport(
    [stored('front:hola')],
    [row('hola', { id: '8' }), row('hola', { id: '7' })],
    2,
  );
  expect(plan.put.find((c) => c.key === 'id:8')?.createdAt).toBe(1);
});

it('prefers an active card over an archived one when matching by front', () => {
  const archived = stored('id:7', { id: '7', archived: true });
  const active = stored('id:9', { id: '9', createdAt: 9 });
  const plan = mergeImport([archived, active], [row('hola')], 2);
  expect(plan.rekeyed).toEqual([{ from: 'id:9', to: 'front:hola' }]);
  expect(plan.missing).toEqual([]);
});

it('counts a change in tag order as an update', () => {
  const plan = mergeImport(
    [stored('front:hola', { tags: ['a', 'b'] })],
    [row('hola', { tags: ['b', 'a'] })],
    2,
  );
  expect(plan.updated).toBe(1);
});

it('lists the missing cards themselves', async () => {
  await importCards(db, [row('hola'), row('adiós')], 1);
  const { missing } = await importCards(db, [row('hola')], 2);
  expect(missing.map((card) => card.key)).toEqual(['front:adiós']);
});

it('keeps an archived card archived when archived again', async () => {
  await importCards(db, [row('hola')], 1);
  await setArchived(db, ['front:hola'], true);
  await setArchived(db, ['front:hola'], true);
  expect((await getAllCards(db))[0].archived).toBe(true);
});

it('reports unsupported when storage has no persist', async () => {
  expect(await requestPersistence({} as StorageManager)).toBe('unsupported');
});

it('rejects without stray unhandled rejections when the read fails', async () => {
  const open = db.transaction.bind(db);
  vi.spyOn(db, 'transaction').mockImplementation(((...args: Parameters<typeof open>) => {
    const tx = unwrap(open(...args)); // idb wraps what this returns
    tx.abort(); // as when WebKit drops the connection mid-import
    return tx;
  }) as unknown as typeof db.transaction);
  await expect(importCards(db, [row('hola')], 1)).rejects.toThrow();
  await new Promise((resolve) => setTimeout(resolve, 0));
});
