import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { deleteDB, openDB, unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from './connection';
import { openRippleDb } from './db';

// Sources: plan.md "Data model" and Step 1 (stores, DB_VERSION = 2, versionchange handling).
const CARD = { key: 'k', front: 'hola', back: 'hi', tags: ['a1'], archived: false, createdAt: 1 };

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

// Version 3 (milestone 18) added `pictures`, so these tests now pin 3 and four stores.
const STORES = ['cards', 'days', 'pictures', 'reviewLog'];

describe('openRippleDb, version 3', () => {
  // plan Step 1 test: "fresh open has `cards`, `days`, `reviewLog`"; Data model: `days` keyPath
  // `day`, `reviewLog` autoIncrement key
  it('creates version 3 with cards, days (keyed by day), an auto-numbered reviewLog and pictures', async () => {
    const db = await openRippleDb();
    expect([db.name, db.version]).toEqual(['ripple', 3]);
    expect([...db.objectStoreNames].sort()).toEqual(STORES);
    expect(db.transaction('days').store.keyPath).toBe('day');
    expect(db.transaction('reviewLog').store.autoIncrement).toBe(true);
    db.close();
  });

  // plan Step 1 test: "a v1 database with a card opened as v2 keeps the card"
  it('upgrades a v1 database in place to 3, keeping its cards', async () => {
    const v1 = await openDB('ripple', 1, {
      upgrade: (db) => db.createObjectStore('cards', { keyPath: 'key' }),
    });
    await v1.put('cards', CARD);
    v1.close();
    const db = await openRippleDb();
    expect(db.version).toBe(3);
    expect(await db.get('cards', CARD.key)).toStrictEqual(CARD);
    expect([...db.objectStoreNames].sort()).toEqual(STORES);
    db.close();
  });
});

describe('getDb on versionchange', () => {
  afterEach(async () => {
    const raw = unwrap(await getDb());
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
  });

  // plan Data model: "on the connection's `versionchange` event, close it ... so an older page
  // left open never blocks a newer version's upgrade"
  it('closes the shared handle so a newer version opens without being blocked', async () => {
    const shared = await getDb();
    const outcome = await new Promise<string>((resolve) => {
      void openDB('ripple', 4, { blocked: () => resolve('blocked') }).then((newer) => {
        newer.close();
        resolve('opened');
      });
    });
    expect(outcome).toBe('opened');
    expect(() => shared.transaction('cards')).toThrow(); // a closed connection
    await deleteDB('ripple'); // so afterEach's getDb() can open version 3 again
  });

  // plan Step 1 test: "versionchange ... closes the shared handle and the next `getDb()` reopens";
  // deleting the database fires versionchange on open connections too
  it('drops the cached handle, so the next getDb() reopens a working connection', async () => {
    const first = await getDb();
    await first.put('cards', CARD);
    const outcome = await new Promise<string>((resolve) => {
      void deleteDB('ripple', { blocked: () => resolve('blocked') }).then(() => resolve('deleted'));
    });
    expect(outcome).toBe('deleted');
    const second = await getDb();
    expect(second).not.toBe(first);
    expect(await second.getAll('cards')).toEqual([]);
  });
});
