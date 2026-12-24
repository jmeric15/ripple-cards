import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, localDayKey } from '../schedule/day';
import type { Schedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import { addExtraRound, addNewToday, loadToday, pauseChanged } from './todayActions';

// M11 9.1c-1: the open day, Keep going, New per day, the pause and the streak with reverse cards.
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 24, 12);
const TODAY = localDayKey(NOW);
const YESTERDAY = addDays(TODAY, -1);
const LISTED = ['Spanish'];
const NEW_PER_DAY = 10;
const schedule = (due: number, stability: number): Schedule => ({
  ...{ due, stability, lastReview: due - 2 * DAY, difficulty: 5, reps: 3, lapses: 0 },
});
const word = (id: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key: `id:${id}`, id, front: `w${id}`, back: `b${id}`, tags: [], deck: 'Spanish' },
  ...{ archived: false, createdAt: Number(id) },
  ...extra,
});
// Met long ago, not due; its reverse due now at a level-1 gap.
const REV_DUE = word('1', {
  schedule: schedule(NOW + 30 * DAY, 30),
  best: 3,
  reverse: { schedule: schedule(NOW - DAY / 2, 1), best: 1 },
});
// Met, its reverse never answered: a new reverse card.
const REV_NEW = word('2', { schedule: schedule(NOW + 30 * DAY, 30), best: 3 });
const FRESH = word('3');

const seed = async (cards: StoredCard[], days: DayRecord[] = []) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  for (const d of days) await db.put('days', d);
  return db;
};
const ready = async (reverseDecks: string[], paused: string[] = []) => {
  const state = await loadToday(NOW, NEW_PER_DAY, paused, reverseDecks);
  if (state.status !== 'ready') throw new Error(state.message);
  return state;
};

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
afterEach(async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.unstubAllGlobals();
});

describe('loadToday with back-to-front decks', () => {
  it('queues a due reverse review at its own level, and new reverse cards after new words', async () => {
    await seed([REV_DUE, REV_NEW, FRESH]);
    const { day, reverseDecks } = await ready(LISTED);
    expect(reverseDecks).toEqual(LISTED);
    expect(day?.reviews).toEqual(['rev:id:1']);
    // Level 1 plays choice; the word itself, at level 3, would play another game.
    expect(day?.games).toEqual({ 'rev:id:1': 'choice' });
    expect(day?.newCards).toEqual(['id:3', 'rev:id:2']);
  });

  it('with no deck listed queues only words', async () => {
    await seed([REV_DUE, REV_NEW, FRESH]);
    const { day } = await ready([]);
    expect(day?.reviews).toEqual([]);
    expect(day?.newCards).toEqual(['id:3']);
  });

  it('counts a past day for the streak only once both directions were answered', async () => {
    const yesterday: DayRecord = {
      ...{ day: YESTERDAY, reviews: ['id:9', 'rev:id:9'], newCards: [] },
      answered: { 'id:9': 'right' },
    };
    const met = word('9', { schedule: schedule(NOW + 30 * DAY, 30), reverse: { best: 1 } });
    // Today has a word still to do, so only yesterday can count.
    const today: DayRecord = { day: TODAY, reviews: [], newCards: ['id:3'], answered: {} };
    await seed([met, FRESH], [yesterday, today]);
    expect((await ready([])).streak).toBe(1);
    expect((await ready(LISTED)).streak).toBe(0);
  });
});

describe('adding to a day never adds a reverse card', () => {
  const done: DayRecord = {
    ...{ day: TODAY, reviews: ['id:1'], newCards: [], answered: { 'id:1': 'right' } },
    complete: true,
  };

  it('Keep going offers no new reverse card', async () => {
    await seed([REV_NEW], [done]);
    expect(await addExtraRound(TODAY, NOW, [], LISTED)).toEqual({ ok: true, day: done });
  });

  it('raising New per day adds no new reverse card', async () => {
    const db = await seed([REV_NEW], [done]);
    expect(await addNewToday(20, NOW, [], LISTED)).toEqual({ ok: true });
    expect(await db.get('days', TODAY)).toEqual(done);
  });
});

describe('pauseChanged with back-to-front decks', () => {
  it("reopening a deck brings its words' reverse reviews due today", async () => {
    const french = { ...REV_DUE, deck: 'French' };
    const day: DayRecord = { day: TODAY, reviews: [], newCards: [], answered: {}, games: {} };
    await seed([french], [day]);
    const result = await pauseChanged(NOW, ['French'], [], NEW_PER_DAY, ['French']);
    expect(result).toMatchObject({ ok: true, day: { reviews: ['rev:id:1'] } });
  });

  it('pausing a deck adds nothing, though every reverse card is built afresh', async () => {
    const day: DayRecord = {
      ...{ day: TODAY, reviews: ['rev:id:1'], newCards: [], answered: {} },
      games: { 'rev:id:1': 'choice' },
    };
    await seed([REV_DUE, FRESH, { ...FRESH, key: 'id:4', id: '4', deck: 'French' }], [day]);
    expect(await pauseChanged(NOW, [], ['French'], NEW_PER_DAY, LISTED)).toEqual({ ok: true, day });
  });
});
