import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from './connection';
import { commitWrites, writeTransaction, type DayRecord, type ReviewEntry } from './db';
import { moveKeyedRecords } from './rekey';

// Acceptance, plan step 2 (plan.md "### 2. Move the history") and "## Testing strategy" ("The log
// is rewritten in place", "Atomicity"). request.md "This PR": "Editing a card never cuts it off
// from its history"; roadmap 5.4 "re-keys its review logs and day records in one transaction".
const FROM = 'front:hola';
const TO = 'id:app-1';
const D1: DayRecord = {
  ...{ day: '2026-12-20', reviews: [FROM], newCards: ['id:other'], typing: [FROM] },
  answered: { [FROM]: 'right', 'id:other': 'wrong' },
};
const D2: DayRecord = { day: '2026-12-21', reviews: [], newCards: ['id:other'], answered: {} };
const entry = (cardKey: string, at: number): ReviewEntry => ({
  ...{ cardKey, day: '2026-12-20', at, outcome: 'right', due: at + 86_400_000 },
});
const LOG = [entry(FROM, 1), entry('id:other', 2), entry(FROM, 3), entry(FROM, 4)];
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
const history = async () => {
  const db = await getDb();
  return {
    days: await db.getAll('days'),
    logKeys: await db.getAllKeys('reviewLog'),
    log: await db.getAll('reviewLog'),
  };
};
const openTx = async () => writeTransaction(await getDb(), ['days', 'reviewLog', 'pictures']);

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const db = await getDb();
  for (const d of [D1, D2]) await db.put('days', d);
  for (const e of LOG) await db.add('reviewLog', e);
});
afterEach(async () => {
  await closeShared();
  vi.unstubAllGlobals();
});

describe('moveKeyedRecords', () => {
  // plan.md testing strategy: "same primary keys, same count, only the moved card's entries
  // changed, another card's entries untouched"; plan.md step 2: "returns the writes for changed
  // days (`put`) and for log entries whose `cardKey` moves (`put(entry, key)`)"
  it('rewrites the log in place and moves the day record', async () => {
    const before = await history();
    const tx = await openTx();
    const writes = await moveKeyedRecords(tx, new Map([[FROM, TO]]));
    expect(writes).toHaveLength(1 + 3); // D1, and FROM's three log entries
    await commitWrites(tx, writes);
    const after = await history();
    expect(after.logKeys).toEqual(before.logKeys);
    expect(after.log).toEqual([entry(TO, 1), entry('id:other', 2), entry(TO, 3), entry(TO, 4)]);
    expect(after.days).toEqual([
      { ...D1, reviews: [TO], typing: [TO], answered: { [TO]: 'right', 'id:other': 'wrong' } },
      D2,
    ]);
  });

  // plan.md step 2: "With no moves it reads nothing and returns []"
  it('returns no writes for no moves', async () => {
    const tx = await openTx();
    expect(await moveKeyedRecords(tx, new Map())).toEqual([]);
    await commitWrites(tx, []);
  });

  // plan.md step 2: "The caller runs them with `commitWrites`, so it all stays one transaction";
  // plan.md testing strategy: "the failing write is issued after the day and log writes"
  it('writes nothing itself: a failing last write leaves days and log unchanged', async () => {
    const before = await history();
    const tx = await openTx();
    const writes = await moveKeyedRecords(tx, new Map([[FROM, TO]]));
    const fail = () => {
      throw new DOMException('uncloneable', 'DataCloneError');
    };
    await expect(commitWrites(tx, [...writes, fail])).rejects.toThrow('uncloneable');
    expect(await history()).toEqual(before);
  });
});
