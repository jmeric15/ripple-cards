import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localDayKey } from '../schedule/day';
import type { Schedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import { recordAnswer, undoAnswer, type AnswerResult } from './todayActions';

// M11 9.1c-1: a back-to-front answer is saved in, and undone from, its word's `reverse` field.
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 24, 3);
const TODAY = localDayKey(NOW);
const LISTED = ['Spanish'];
const GAP2: Schedule = {
  ...{ due: NOW, lastReview: NOW - 2 * DAY, stability: 2, difficulty: 5, reps: 3, lapses: 0 },
};
const REV_GAP: Schedule = { ...GAP2, reps: 1, stability: 1 };
const WORD: StoredCard = {
  ...{ key: 'id:1', id: '1', front: 'perro', back: 'dog', tags: [], deck: 'Spanish' },
  ...{ archived: false, createdAt: 1, schedule: GAP2, best: 2 },
};
const REVIEWED: StoredCard = { ...WORD, reverse: { schedule: REV_GAP, best: 1 } };
const OTHER: StoredCard = { ...WORD, key: 'id:2', id: '2', front: 'gato', back: 'cat' };

const seed = async (cards: StoredCard[], day: DayRecord) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  await db.put('days', day);
  return db;
};
const answer = (key: string, reverseDecks = LISTED, paused: string[] = []) =>
  recordAnswer(TODAY, key, 'right', NOW, undefined, paused, reverseDecks);
const undo = async (result: AnswerResult) => {
  if (!result.ok || !result.undo) throw new Error('no undo token');
  return undoAnswer(result.undo);
};

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
afterEach(async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.unstubAllGlobals();
});

describe('recordAnswer for a reverse card', () => {
  it("writes the word's reverse progress and logs the rev: key, leaving the word's own", async () => {
    const day = { day: TODAY, reviews: ['rev:id:1'], newCards: [], answered: {} };
    const db = await seed([REVIEWED], day);
    const result = await answer('rev:id:1');
    expect(result).toMatchObject({ ok: true, day: { answered: { 'rev:id:1': 'right' } } });
    const stored = await db.get('cards', 'id:1');
    expect(stored).toMatchObject({ schedule: GAP2, best: 2 });
    expect(stored?.reverse?.schedule?.reps).toBe(2);
    expect(stored?.reverse?.schedule?.lastReview).toBe(NOW);
    expect(await db.getAll('reviewLog')).toMatchObject([{ cardKey: 'rev:id:1', day: TODAY }]);
    expect(await db.get('cards', 'rev:id:1')).toBeUndefined();
  });

  it('never reports a rise in level: levels are the word’s', async () => {
    // A first reverse answer, right after a 2-day gap, would raise a forward card's level.
    const fresh = { ...WORD, reverse: { schedule: { ...REV_GAP, reps: 3 } } };
    await seed([fresh], { day: TODAY, reviews: ['rev:id:1'], newCards: [], answered: {} });
    const result = await answer('rev:id:1');
    expect(result.ok && result.rise).toBeUndefined();
  });

  it.each([
    ['its deck is no longer listed', [WORD], []],
    ['its word is gone (re-keyed)', [OTHER], LISTED],
  ])('writes nothing when %s', async (_, cards, listed) => {
    const day = { day: TODAY, reviews: ['rev:id:1'], newCards: [], answered: {} };
    const db = await seed(cards, day);
    const before = await db.getAll('cards');
    expect(await answer('rev:id:1', listed)).toEqual({ ok: true, day });
    expect(await db.getAll('cards')).toEqual(before);
    expect(await db.getAll('reviewLog')).toEqual([]);
  });

  it('ticks the day only once both directions are answered', async () => {
    const day = { day: TODAY, reviews: ['id:1', 'rev:id:1'], newCards: [], answered: {} };
    await seed([REVIEWED], day);
    const first = await answer('id:1');
    expect(first.ok && first.day.complete).toBeUndefined();
    expect(await answer('rev:id:1')).toMatchObject({ ok: true, day: { complete: true } });
  });

  it("leaves a paused deck's reverse card out of the tick", async () => {
    const paused = { ...REVIEWED, key: 'id:3', id: '3', deck: 'French' };
    const day = { day: TODAY, reviews: ['id:1', 'rev:id:3'], newCards: [], answered: {} };
    await seed([WORD, paused], day);
    const result = await answer('id:1', [...LISTED, 'French'], ['French']);
    expect(result).toMatchObject({ ok: true, day: { complete: true } });
  });
});

describe('undoAnswer for either direction', () => {
  it("takes a first reverse answer back, dropping the word's reverse field", async () => {
    const met = { ...WORD };
    const db = await seed([met], { day: TODAY, reviews: [], newCards: ['rev:id:1'], answered: {} });
    expect(await undo(await answer('rev:id:1'))).toMatchObject({ ok: true });
    expect(await db.get('cards', 'id:1')).toEqual(met);
    expect(await db.getAll('reviewLog')).toEqual([]);
  });

  it('takes a reverse answer back to the reverse progress it had', async () => {
    const db = await seed([REVIEWED], {
      day: TODAY,
      reviews: ['rev:id:1'],
      newCards: [],
      answered: {},
    });
    expect(await undo(await answer('rev:id:1'))).toMatchObject({ ok: true });
    expect(await db.get('cards', 'id:1')).toEqual(REVIEWED);
  });

  it("takes a forward answer back, keeping the word's reverse progress", async () => {
    const day = { day: TODAY, reviews: ['id:1', 'rev:id:1'], newCards: [], answered: {} };
    const db = await seed([REVIEWED], day);
    const forward = await answer('id:1');
    const reverse = await db.get('cards', 'id:1').then((c) => c?.reverse);
    await answer('rev:id:1');
    const afterReverse = await db.get('cards', 'id:1').then((c) => c?.reverse);
    expect(afterReverse).not.toEqual(reverse);
    // Undoing the forward answer restores the word's schedule only: the reverse answer stays.
    expect(await undo(forward)).toMatchObject({ ok: true });
    expect(await db.get('cards', 'id:1')).toEqual({ ...REVIEWED, reverse: afterReverse });
  });
});
