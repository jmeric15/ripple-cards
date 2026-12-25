import 'fake-indexeddb/auto';
import { IDBFactory, IDBObjectStore, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readBackup, restoreBackup } from '../backup/backupActions';
import fixture from '../backup/fixtures/v1-backup.json';
import { parseBackup, type Backup } from '../backup/format';
import { localDayKey } from '../schedule/day';
import { loadStats } from '../stats/statsActions';
import { levelRounds } from '../today/rounds';
import { loadToday, recordAnswer } from '../today/todayActions';
import { saveCard } from './cards';
import { getDb } from './connection';
import type { DayRecord, RippleDb, StoredCard } from './db';

// Acceptance, plan step 4 (plan.md "### 4. `saveCard`, for adding and editing") and "## Testing
// strategy". request.md "This PR": "Editing a card never cuts it off from its history, and old
// backups still restore"; roadmap 5.4 "Editing the front of a card that has no id re-keys its
// review logs and day records in one transaction".
const NOW = 1_800_000_000_000;
const TODAY = localDayKey(NOW);
const D = '2026-12-20';
const SCHEDULE = { due: 9, stability: 2, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 };
// plan.md "### 4": the `newId` seam, so ids are predictable
const ids = () => {
  let n = 0;
  return () => `app-${++n}`;
};
const card = (key: string, front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front, back: 'old back', tags: ['t'], archived: false, createdAt: 5 },
  ...extra,
});
const HOLA = card('front:hola', 'hola', { schedule: SCHEDULE, example: 'Hola, Ana' });
const OTHER = card('id:c2', 'adiós', { id: 'c2' });
const DAY: DayRecord = {
  ...{ day: D, reviews: ['front:hola'], newCards: ['id:c2'], typing: ['front:hola'] },
  answered: { 'front:hola': 'right', 'id:c2': 'wrong' },
};
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
const seed = async (db: RippleDb) => {
  for (const c of [HOLA, OTHER]) await db.put('cards', c);
  await db.put('days', DAY);
  for (const [cardKey, at] of [
    ['front:hola', 1],
    ['id:c2', 2],
    ['front:hola', 3],
    ['front:hola', 4],
  ] as const)
    await db.add('reviewLog', { cardKey, day: D, at, outcome: 'right' });
};
const snapshot = async (db: RippleDb) => ({
  cards: await db.getAll('cards'),
  days: await db.getAll('days'),
  logKeys: await db.getAllKeys('reviewLog'),
  log: await db.getAll('reviewLog'),
});
const ready = (state: Awaited<ReturnType<typeof loadToday>>) => {
  if (state.status !== 'ready' || !state.day)
    throw new Error(`not ready: ${JSON.stringify(state)}`);
  return { day: state.day, cards: state.cards };
};

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
});

describe('saveCard edits that change the key', () => {
  // plan.md testing strategy: "saveCard on a front-keyed card with a day record and 3 log entries,
  // under a new front: the card is under `id:app-1`, the day lists and `answered` point at it, all
  // 3 log entries point at it, and the old key is gone"; step 4.4-4.5; `from` per SaveResult
  it('moves a front-keyed card to an app id with its day record and log', async () => {
    const db = await getDb();
    await seed(db);
    const before = await snapshot(db);
    const fields = { front: 'hola!', back: 'hello', example: 'Hola, Ana' };
    const moved = { ...HOLA, ...fields, key: 'id:app-1', id: 'app-1' };
    expect(await saveCard(db, fields, NOW, 'front:hola', ids())).toEqual({
      ...{ status: 'saved', card: moved, from: 'front:hola' },
    });
    const after = await snapshot(db);
    expect(after.cards).toEqual(expect.arrayContaining([moved, OTHER]));
    expect(after.cards).toHaveLength(2);
    expect(after.days).toEqual([
      {
        ...{ ...DAY, reviews: ['id:app-1'], typing: ['id:app-1'] },
        answered: { 'id:app-1': 'right', 'id:c2': 'wrong' },
      },
    ]);
    expect(after.logKeys).toEqual(before.logKeys);
    expect(after.log.map((e) => e.cardKey)).toEqual(['id:app-1', 'id:c2', 'id:app-1', 'id:app-1']);
    expect(after.log.map((e) => e.at)).toEqual([1, 2, 3, 4]);
  });

  // plan.md testing strategy "Through the readers": "answer card X today under `front:x`; saveCard
  // with a new front; loadToday counts X answered and the round doesn't offer it again; `loadStats`
  // still counts X's answers"
  it("keeps today's answer and the stats log with the edited card", async () => {
    const db = await getDb();
    await db.put('cards', card('front:x', 'x'));
    ready(await loadToday(NOW, { minutes: 15 }));
    expect(await recordAnswer(TODAY, 'front:x', 'right', NOW)).toMatchObject({ ok: true });

    await saveCard(db, { front: 'y', back: 'old back' }, NOW + 1, 'front:x', ids());

    const { day, cards } = ready(await loadToday(NOW + 2, { minutes: 15 }));
    expect(day.answered).toEqual({ 'id:app-1': 'right' });
    expect(levelRounds(day, cards)).toMatchObject([{ done: 1, total: 1, complete: true }]);
    const stats = await loadStats(NOW + 2);
    if (stats.status !== 'ready') throw new Error(stats.message);
    expect(stats.log.map((e) => e.cardKey)).toEqual(['id:app-1']);
  });

  // plan.md testing strategy "Atomicity": "the failing write is issued after the day and log
  // writes ... Days, log and cards are unchanged afterwards"; step 4: "A database failure throws".
  // The re-key issues 5 puts (1 day, 3 log entries, the card); the last one fails.
  it('writes nothing when the last write fails', async () => {
    const db = await getDb();
    await seed(db);
    const before = await snapshot(db);
    const realPut = IDBObjectStore.prototype.put;
    let puts = 0;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      ...args
    ) {
      if (++puts === 5) throw new DOMException('uncloneable', 'DataCloneError');
      return realPut.apply(this, args);
    });
    const fields = { front: 'hola!', back: 'hello' };
    await expect(saveCard(db, fields, NOW, 'front:hola', ids())).rejects.toThrow('uncloneable');
    vi.restoreAllMocks();
    expect(await snapshot(db)).toEqual(before);
  });
});

describe('saveCard edits that keep the key', () => {
  // plan.md step 4.4: "an edit keeps its key, unless the card has no id and the normalised front
  // changed"; testing strategy: "an id card's front change keeps its key; a case-only change keeps
  // its key; back/example/notes-only edits keep the key and touch no history"
  it.each([
    ['an id card with a new front', 'id:c2', { front: 'chau', back: 'bye' }],
    [
      'a case-only front change',
      'front:hola',
      { front: '  HOLA ', back: 'old back', example: 'Hola, Ana' },
    ],
    [
      'a back, example and notes edit',
      'front:hola',
      { front: 'hola', back: 'hi', example: 'Hola, Pepe', notes: 'n' },
    ],
  ])('%s keeps the key, the edit and the history', async (_, key, fields) => {
    const db = await getDb();
    await seed(db);
    const before = await snapshot(db);
    const result = await saveCard(db, fields, NOW, key, ids());
    const was = key === HOLA.key ? HOLA : OTHER;
    const trimmed = { ...fields, front: fields.front.trim() };
    const want: StoredCard = { ...was, ...trimmed };
    expect(result).toEqual({ status: 'saved', card: want });
    expect(await db.get('cards', key)).toEqual(want);
    const after = await snapshot(db);
    expect([after.days, after.logKeys, after.log]).toEqual([
      before.days,
      before.logKeys,
      before.log,
    ]);
  });

  // plan.md Decisions: "Existing duplicates (Anki guids with one front) can still be edited"
  it('edits one of two cards that already share a front', async () => {
    const db = await getDb();
    for (const id of ['g1', 'g2']) await db.put('cards', card(`id:${id}`, 'perro', { id }));
    const result = await saveCard(db, { front: 'perro', back: 'hound' }, NOW, 'id:g1', ids());
    expect(result).toMatchObject({ status: 'saved', card: { key: 'id:g1', back: 'hound' } });
  });
});

describe('saveCard adds', () => {
  // plan.md step 4.4-4.5: "an add gets `id = newId()`"; "An add gets `tags: []`, `archived: false`
  // and `createdAt: now`"; step 4.1 "Trim every field; an empty example or notes is dropped";
  // testing strategy: "then loadToday offers it as new"
  it('adds an app-made card that today offers as new', async () => {
    const db = await getDb();
    const fields = { front: ' perro ', back: ' dog ', example: '  ', notes: ' masc. ' };
    const added = {
      ...{ key: 'id:app-1', id: 'app-1', front: 'perro', back: 'dog', notes: 'masc.' },
      ...{ tags: [], archived: false, createdAt: NOW },
    };
    expect(await saveCard(db, fields, NOW, undefined, ids())).toEqual({
      status: 'saved',
      card: added,
    });
    expect(await db.getAll('cards')).toEqual([added]);
    expect(ready(await loadToday(NOW, { minutes: 15 })).day.newCards).toEqual(['id:app-1']);
  });
});

describe('saveCard refusals write nothing', () => {
  const ARCHIVED = card('front:perro', 'perro', { archived: true });
  // plan.md step 4.1: "An empty front or back → `empty`"; 4.2: "Not there → `missing`"; 4.3:
  // "another card, active or archived, already has it → `duplicate`, and nothing is written";
  // testing strategy "Refusals: a duplicate (including an archived one), on add and on edit; a
  // missing key; an empty front or back. None writes anything."
  it.each([
    ['an empty front', { front: '  ', back: 'b' }, undefined, { status: 'empty', field: 'front' }],
    ['an empty back', { front: 'f', back: '' }, 'front:hola', { status: 'empty', field: 'back' }],
    ['a missing key', { front: 'f', back: 'b' }, 'front:nope', { status: 'missing' }],
    [
      'a duplicate add',
      { front: ' PERRO', back: 'b' },
      undefined,
      { status: 'duplicate', card: ARCHIVED },
    ],
    [
      'a duplicate edit',
      { front: 'Perro', back: 'b' },
      'front:hola',
      { status: 'duplicate', card: ARCHIVED },
    ],
    [
      'a duplicate of an active card',
      { front: 'Adiós', back: 'b' },
      'front:hola',
      { status: 'duplicate', card: OTHER },
    ],
  ])('%s', async (_, fields, key, want) => {
    const db = await getDb();
    await seed(db);
    await db.put('cards', ARCHIVED);
    const before = await snapshot(db);
    expect(await saveCard(db, fields, NOW, key, ids())).toEqual(want);
    expect(await snapshot(db)).toEqual(before);
  });
});

describe('old backups', () => {
  // request.md "This PR": "old backups still restore"; plan.md testing strategy: "restoring a
  // backup made before this PR (fixture from the existing backup tests) still passes parseBackup
  // and restores", and after a re-key "`createBackup` → `parseBackup` passes"
  it('restores a version 1 backup, re-keys its card, and backs up again', async () => {
    const parsed = parseBackup(JSON.stringify(fixture));
    if (!parsed.ok) throw new Error(parsed.message);
    await restoreBackup(parsed.backup);
    const db = await getDb();
    const v1 = fixture as unknown as Backup;
    expect(await db.getAll('cards')).toEqual(expect.arrayContaining(v1.cards));

    const result = await saveCard(db, { front: 'hola!', back: 'hello' }, NOW, 'front:hola', ids());
    expect(result).toMatchObject({
      status: 'saved',
      from: 'front:hola',
      card: { key: 'id:app-1' },
    });

    const again = parseBackup(JSON.stringify(await readBackup(NOW)));
    if (!again.ok) throw new Error(again.message);
    const { days, reviewLog } = again.backup;
    expect(days[0]).toMatchObject({ reviews: ['id:app-1'], answered: { 'id:app-1': 'right' } });
    expect(reviewLog.map((e) => e.cardKey)).toEqual(['id:app-1', 'id:c2', 'id:c2']);
  });
});
