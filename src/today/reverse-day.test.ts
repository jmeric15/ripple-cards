import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, localDayKey } from '../schedule/day';
import type { Schedule } from '../schedule/scheduler';
import { DEFAULT_SETTINGS, readSettings, saveSettings } from '../settings/settings';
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
const GOAL = { minutes: 15 } as const; // the goal New cards per day 10 maps to
// A card's level, so its game, follows its gap: 4 days plays unscramble, 30 is learnt (typing).
const schedule = (due: number, gapDays: number): Schedule => ({
  ...{
    due,
    stability: gapDays,
    lastReview: due - gapDays * DAY,
    difficulty: 5,
    reps: 3,
    lapses: 0,
  },
});
const word = (id: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key: `id:${id}`, id, front: `w${id}`, back: `b${id}`, tags: [], deck: 'Spanish' },
  ...{ archived: false, createdAt: Number(id) },
  ...extra,
});
// Learnt, not due; its reverse due now after a 4-day gap.
const REV_DUE = word('1', {
  schedule: schedule(NOW + 30 * DAY, 30),
  best: 5,
  reverse: { schedule: schedule(NOW - DAY / 2, 4), best: 3 },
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
  const state = await loadToday(NOW, GOAL, paused, reverseDecks);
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
    // Its own 4-day gap plays unscramble; the word itself, learnt, would play typing.
    expect(day?.games).toEqual({ 'rev:id:1': 'unscramble' });
    expect(day?.newCards).toEqual(['id:3', 'rev:id:2']);
  });

  it("reads the decks switched on from Settings when Today loads (9.1e's switch)", async () => {
    const map = new Map([['ripple.settings', JSON.stringify({ ...DEFAULT_SETTINGS })]]);
    const getItem = (key: string) => map.get(key) ?? null;
    vi.stubGlobal('localStorage', { getItem, setItem: (k: string, v: string) => map.set(k, v) });
    saveSettings({ ...readSettings(), newPerDay: NEW_PER_DAY, reverseDecks: LISTED });
    await seed([REV_DUE, REV_NEW, FRESH]);
    const state = await loadToday(NOW);
    if (state.status !== 'ready') throw new Error(state.message);
    expect(state.day?.reviews).toEqual(['rev:id:1']);
    expect(state.day?.newCards).toEqual(['id:3', 'rev:id:2']);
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

describe('idle days before today with back-to-front decks', () => {
  // The last record two days ago; yesterday only the reverse of a learnt word was due.
  const before: DayRecord = { day: addDays(TODAY, -2), reviews: [], newCards: [], answered: {} };
  const dueYesterday = word('5', {
    schedule: schedule(NOW + 30 * DAY, 30),
    reverse: { schedule: schedule(NOW - DAY, 4) },
  });
  const days = async (reverseDecks: string[]) =>
    (await ready(reverseDecks)).days?.map((d) => d.day);

  it('back-fill a day with only a reverse review due as idle when its deck is not listed', async () => {
    await seed([dueYesterday], [before]);
    expect(await days([])).toEqual([before.day, YESTERDAY, TODAY]);
  });

  it('leave that day missed when its deck is listed: the reverse review was the day’s work', async () => {
    await seed([dueYesterday], [before]);
    expect(await days(LISTED)).toEqual([before.day, TODAY]);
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
    expect(await addNewToday({ minutes: 20 }, NOW, [], LISTED)).toEqual({ ok: true });
    expect(await db.get('days', TODAY)).toEqual(done);
  });
});

describe('pauseChanged with back-to-front decks', () => {
  it("reopening a deck brings its words' reverse reviews due today", async () => {
    const french = { ...REV_DUE, deck: 'French' };
    const day: DayRecord = { day: TODAY, reviews: [], newCards: [], answered: {}, games: {} };
    await seed([french], [day]);
    const result = await pauseChanged(NOW, ['French'], [], GOAL, ['French']);
    expect(result).toMatchObject({
      ok: true,
      day: { reviews: ['rev:id:1'], games: { 'rev:id:1': 'unscramble' } },
    });
  });

  it('pausing a deck adds nothing, though every reverse card is built afresh', async () => {
    const day: DayRecord = {
      ...{ day: TODAY, reviews: ['rev:id:1'], newCards: [], answered: {} },
      games: { 'rev:id:1': 'unscramble' },
    };
    await seed([REV_DUE, FRESH, { ...FRESH, key: 'id:4', id: '4', deck: 'French' }], [day]);
    expect(await pauseChanged(NOW, [], ['French'], GOAL, LISTED)).toEqual({ ok: true, day });
  });
});
