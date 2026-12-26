import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import { KEYED_STORES, type RippleDb, type StoredCard, type StoredPicture } from '../storage/db';
import { readBackup, restoreBackup } from './backupActions';
import v1 from './fixtures/v1-backup.json';
import v5 from './fixtures/v5-backup.json';
import v6 from './fixtures/v6-backup.json';
import v7 from './fixtures/v7-backup.json';
import v8 from './fixtures/v8-backup.json';
import { backupFile, parseBackup, type Backup } from './format';

// Acceptance, 18.2a plan v4 Step 3 (Read and restore); lands with Step 3. Sources, cited as:
// - request.md:18 "back up a picture per card"; request.md:42 "stored data fixed forward";
//   request.md:62 "go with all recommendations" (the plan's details).
// - plan:N = plan.md (v4) line N: 26 "`readBackup` always sets `pictures`"; 53-55 Restore; 70-71
//   Step 3; 96-100 the restore and round-trip tests.
// Bytes are compared as number arrays (plan:84-85). The fixture's expected bytes are decoded by
// node's Buffer, not the code (its literal bytes are pinned in backup-v8.acceptance.test.ts).
const { Buffer } = (await import('node:buffer' as string)) as {
  Buffer: { from(text: string, encoding: 'base64'): Uint8Array };
};
const NOW = Date.UTC(2026, 11, 26, 3);
const HOLA_FILE_BYTES = [...Buffer.from(v8.pictures[0].data, 'base64')];
const C2_FILE_BYTES = [...Buffer.from(v8.pictures[1].data, 'base64')];
const V7 = v7 as unknown as Backup;
// What the phone held before a restore: a card the backup lacks and one it also has, each with
// a picture, plus a day and a log entry the backup lacks.
const PERRO: StoredCard = {
  ...{ key: 'front:perro', front: 'perro', back: 'dog', tags: [], archived: false },
  createdAt: 1,
};
const HOLA: StoredCard = { ...PERRO, key: 'front:hola', front: 'hola', back: 'hi' };
const PERRO_BYTES = [0xff, 0xd8, 7, 8, 9];
const HOLA_BYTES = [0xff, 0xd8, 1, 2, 3];
const SEED_DAY = { day: '2026-12-01', reviews: [], newCards: ['front:perro'], answered: {} };
const SEED_LOG = { cardKey: 'front:perro', day: '2026-12-01', at: 1, outcome: 'right' as const };

const picture = (cardKey: string, bytes: ArrayLike<number>): StoredPicture => ({
  cardKey,
  bytes: new Uint8Array(bytes).buffer,
});
/** Every stored picture as [cardKey, its bytes], in key order. */
const pictureList = async (db: RippleDb) =>
  (await db.getAll('pictures')).map((p) => [p.cardKey, [...new Uint8Array(p.bytes)]]);
/** What each keyed store holds, comparably (log entries by `at`: their auto keys keep counting). */
const contents = async (db: RippleDb) => ({
  cards: await db.getAllKeys('cards'),
  days: await db.getAllKeys('days'),
  reviewLog: (await db.getAll('reviewLog')).map((entry) => entry.at),
  pictures: await pictureList(db),
});
const SEEDED = {
  cards: ['front:hola', 'front:perro'],
  days: ['2026-12-01'],
  reviewLog: [1],
  pictures: [
    ['front:hola', HOLA_BYTES],
    ['front:perro', PERRO_BYTES],
  ],
};
/** parseBackup's backup for `text`, which must be accepted. */
const accepted = (text: string) => {
  const result = parseBackup(text);
  if (!result.ok) throw new Error(`refused: ${result.message}`);
  return result.backup;
};
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const db = await getDb();
  await db.put('pictures', picture('front:perro', PERRO_BYTES)); // put before hola: key order wins
  await db.put('pictures', picture('front:hola', HOLA_BYTES));
  for (const card of [PERRO, HOLA]) await db.put('cards', card);
  await db.put('days', SEED_DAY);
  await db.add('reviewLog', SEED_LOG);
});
afterEach(async () => {
  await closeShared();
  vi.unstubAllGlobals();
});

describe('readBackup with pictures (plan step 3)', () => {
  // plan:70 "`readBackup` reads `KEYED_STORES` (`getAll` on pictures)"; plan:16 "in the store's
  // key order"; plan:13 version 8
  it('reads every stored picture in key order as exactly {cardKey, bytes}, at version 8', async () => {
    const backup = await readBackup(NOW);
    expect(backup.version).toBe(8);
    expect(backup.pictures?.map((p) => [p.cardKey, [...new Uint8Array(p.bytes)]])).toEqual([
      ['front:hola', HOLA_BYTES],
      ['front:perro', PERRO_BYTES],
    ]);
    for (const p of backup.pictures ?? []) {
      expect(Object.keys(p).sort()).toEqual(['bytes', 'cardKey']);
    }
  });

  // plan:26 "`readBackup` always sets `pictures` (an array, maybe empty)"
  it('reads an empty pictures store as pictures: []', async () => {
    await (await getDb()).clear('pictures');
    expect((await readBackup(NOW)).pictures).toStrictEqual([]);
  });
});

describe('restoreBackup with pictures (plan step 3)', () => {
  // plan:96 "a v8 restore writes the pictures byte-equal, each stored record exactly `{ cardKey,
  // bytes }`"; plan:99-100 round trip through backupFile: the restored phone saves the fixture
  // again, its pictures text exactly (restore re-adds a card's `deck` last, so whole-text order
  // isn't compared)
  it('restores the v8 fixture byte-equal, and saves it back as the same backup', async () => {
    await restoreBackup(accepted(JSON.stringify(v8)));
    const db = await getDb();
    expect(await pictureList(db)).toEqual([
      ['front:hola', HOLA_FILE_BYTES],
      ['id:c2', C2_FILE_BYTES],
    ]);
    for (const record of await db.getAll('pictures')) {
      expect(Object.keys(record).sort()).toEqual(['bytes', 'cardKey']);
    }
    const saved = await backupFile(await readBackup(v8.exportedAt), NOW).text();
    const fixtureText = JSON.stringify(v8);
    expect(JSON.parse(saved)).toEqual(v8);
    expect(saved.endsWith(fixtureText.slice(fixtureText.indexOf(',"pictures":')))).toBe(true);
  });

  // plan:96-97 "even when the file's entry carries an extra field"; plan:44-46 (r2-2) "a stored
  // picture never carries its base64 as well"
  it("stores exactly {cardKey, bytes} when the file's picture entry has extra fields", async () => {
    const entries = v8.pictures.map((p) => ({ ...p, note: 'x', bytes: 'not these' }));
    await restoreBackup(accepted(JSON.stringify({ ...v8, pictures: entries })));
    const db = await getDb();
    const records = await db.getAll('pictures');
    expect(records.map((record) => Object.keys(record).sort())).toEqual([
      ['bytes', 'cardKey'],
      ['bytes', 'cardKey'],
    ]);
    expect(await pictureList(db)).toEqual([
      ['front:hola', HOLA_FILE_BYTES],
      ['id:c2', C2_FILE_BYTES],
    ]);
  });

  // plan:53 "`restoreBackup` clears every store in `KEYED_STORES` from the list … and puts the
  // backup's pictures in the same transaction"; plan:97 "restore empties every store in
  // `KEYED_STORES`"
  it("replaces every store in KEYED_STORES with exactly the backup's records", async () => {
    await restoreBackup(accepted(JSON.stringify(v8)));
    const after = await contents(await getDb());
    expect(Object.keys(after).sort()).toEqual([...KEYED_STORES].sort());
    expect(after).toEqual({
      cards: ['front:hola', 'id:c2'],
      days: ['2026-12-11', '2026-12-12', '2026-12-13'],
      reviewLog: v8.reviewLog.map((entry) => entry.at),
      pictures: [
        ['front:hola', HOLA_FILE_BYTES],
        ['id:c2', C2_FILE_BYTES],
      ],
    });
  });

  // plan:98 "a failed picture write leaves everything as it was"; plan:53-54 "in the same
  // transaction, all or nothing"
  it('changes nothing in any store when one picture write fails', async () => {
    const uncloneable = (() => 0) as unknown as ArrayBuffer;
    const broken: Backup = {
      ...V7,
      version: 8,
      pictures: [picture('front:hola', [1]), { cardKey: 'id:c2', bytes: uncloneable }],
    };
    await expect(restoreBackup(broken)).rejects.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0)); // let stray rejections surface here
    const db = await getDb();
    expect(await contents(db)).toEqual(SEEDED);
    expect(await db.getAll('cards')).toStrictEqual([HOLA, PERRO]);
  });

  // plan:98 "v1–v7 fixtures restore with an empty store"; plan:26 readBackup then lists
  // `pictures: []`; plan:13 at version 8 (v2–v4 have no fixture)
  it.each([
    ['v1', v1],
    ['v5', v5],
    ['v6', v6],
    ['v7', v7],
  ])('the %s fixture restores with no pictures and reads back at version 8', async (_, fixture) => {
    await restoreBackup(accepted(JSON.stringify(fixture)));
    expect(await (await getDb()).count('pictures')).toBe(0);
    expect(await readBackup(NOW)).toEqual({
      ...fixture,
      version: 8,
      exportedAt: NOW,
      pictures: [],
    });
  });

  // plan:99-100 "Round trip through `backupFile`": the phone's pictures, saved and restored over
  // changed pictures, come back byte-equal (a 30,000-byte one spans several encoding chunks)
  it('restores a saved backup’s pictures byte-equal over changed ones', async () => {
    const big = Uint8Array.from({ length: 30_000 }, (_, i) => (i * 131 + 7) % 256);
    const db = await getDb();
    await db.put('pictures', picture('front:hola', big));
    const saved = await backupFile(await readBackup(NOW), NOW).text();

    await db.delete('pictures', 'front:perro');
    await db.put('pictures', picture('front:hola', [9]));
    await restoreBackup(accepted(saved));
    expect(await pictureList(db)).toEqual([
      ['front:hola', [...big]],
      ['front:perro', PERRO_BYTES],
    ]);
  });
});
