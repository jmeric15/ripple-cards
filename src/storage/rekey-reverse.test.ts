import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ParsedCard } from '../cards/parseCards';
import type { Schedule } from '../schedule/scheduler';
import { importCards, saveCard } from './cards';
import { getDb } from './connection';
import { commitWrites, writeTransaction, type DayRecord, type ReviewEntry } from './db';
import { moveKeyedRecords, rekeyDay } from './rekey';

// M11 9.1a: a re-keyed word keeps its back-to-front history (rev: keys) and progress (reverse).
const FROM = 'front:hola';
const TO = 'id:app-1';
const day = (extra: Partial<DayRecord>): DayRecord => ({
  ...{ day: '2026-12-20', reviews: [], newCards: [], answered: {} },
  ...extra,
});
const entry = (cardKey: string, at: number): ReviewEntry => ({
  ...{ cardKey, day: '2026-12-20', at, outcome: 'right', due: at + 86_400_000 },
});
const REVERSE = { schedule: { due: 9 } as unknown as Schedule, best: 2 as const };

describe('rekeyDay with back-to-front keys', () => {
  it('moves a day that holds only the reverse key', () => {
    const moved = rekeyDay(
      day({ reviews: [`rev:${FROM}`], games: { [`rev:${FROM}`]: 'hint' } }),
      new Map([[FROM, TO]]),
    );
    expect(moved).toMatchObject({ reviews: [`rev:${TO}`], games: { [`rev:${TO}`]: 'hint' } });
  });

  it("keeps the new key's own reverse answer when both were answered", () => {
    const both = day({
      reviews: [`rev:${FROM}`, `rev:${TO}`],
      answered: { [`rev:${FROM}`]: 'wrong', [`rev:${TO}`]: 'right' },
    });
    const moved = rekeyDay(both, new Map([[FROM, TO]]));
    expect(moved.reviews).toEqual([`rev:${TO}`]);
    expect(moved.answered).toEqual({ [`rev:${TO}`]: 'right' });
  });
});

describe('re-keying through the store', () => {
  const closeShared = async () => {
    const raw = unwrap(await getDb());
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
  };
  beforeEach(async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const db = await getDb();
    await db.put('cards', {
      ...{ key: FROM, front: 'hola', back: 'hello', tags: [], archived: false, createdAt: 1 },
      reverse: REVERSE,
    });
    for (const e of [entry(`rev:${FROM}`, 1), entry('id:other', 2), entry(FROM, 3)]) {
      await db.add('reviewLog', e);
    }
  });
  afterEach(async () => {
    await closeShared();
    vi.unstubAllGlobals();
  });

  it('moveKeyedRecords moves reverse log entries in place, keys and order kept', async () => {
    const db = await getDb();
    const before = await db.getAllKeys('reviewLog');
    const tx = writeTransaction(db, ['days', 'reviewLog', 'pictures']);
    await commitWrites(tx, await moveKeyedRecords(tx, new Map([[FROM, TO]])));
    expect(await db.getAllKeys('reviewLog')).toEqual(before);
    expect(await db.getAll('reviewLog')).toEqual([
      entry(`rev:${TO}`, 1),
      entry('id:other', 2),
      entry(TO, 3),
    ]);
  });

  it('a front edit that re-keys keeps the reverse progress', async () => {
    const db = await getDb();
    const result = await saveCard(db, { front: 'hola!', back: 'hello' }, 5, FROM, () => 'app-1');
    expect(result).toMatchObject({
      status: 'saved',
      from: FROM,
      card: { key: TO, reverse: REVERSE },
    });
    expect((await db.getAll('reviewLog'))[0].cardKey).toBe(`rev:${TO}`);
  });

  it('an import that re-keys keeps the reverse progress', async () => {
    const db = await getDb();
    const row: ParsedCard = { front: 'hola', back: 'hello', tags: [], line: 1, id: 'c9' };
    await importCards(db, [row], 5);
    expect(await db.get('cards', 'id:c9')).toMatchObject({ reverse: REVERSE });
    expect((await db.getAll('reviewLog'))[0].cardKey).toBe('rev:id:c9');
  });
});
