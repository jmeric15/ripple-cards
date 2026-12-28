import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import { levelRounds, withNewCap } from './rounds';
import { addNewToday, loadToday } from './todayActions';

// Acceptance, plan.md step 2 (withNewCap, addNewToday) and plan.md:6 "## Rule".
// request.md:30 "raising 'New cards per day' in Settings adds the extra new words to today
// straight away (lowering it never removes any)". request.md:26 the ring, the streak and Day
// complete keep working. Expected values are literals worked out by hand from the deck below.
// Tokyo (UTC+9, no DST): NOW is 12:00 on 2026-03-10 local.
const NOW = Date.UTC(2026, 2, 10, 3);
const TODAY = '2026-03-10';
const OLD = Date.UTC(2025, 0, 1);
const card = (key: string, createdAt = 1, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt },
  ...extra,
});
const scheduled = (key: string): StoredCard =>
  card(key, 1, {
    schedule: { due: NOW - 1000, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: OLD },
  });
// Import order (createdAt, then key): c (3), a (4), b (4), d (5), e (6), f (7). x is archived,
// so never new; r is a review.
const DECK: StoredCard[] = [
  ...[scheduled('r'), card('x', 1, { archived: true })],
  ...[card('d', 5), card('b', 4), card('f', 7), card('a', 4), card('e', 6), card('c', 3)],
];
const right = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, 'right' as const]));
// An unfinished day: review r answered, new words c and a not yet.
const OPEN: DayRecord = {
  ...{ day: TODAY, reviews: ['r'], newCards: ['c', 'a'], typing: [] },
  answered: right(['r']),
};
// A finished day: every queue card answered and stored complete.
const DONE: DayRecord = { ...OPEN, answered: right(['r', 'c', 'a']), complete: true };
// 15.5a: the cap comes from a goal. One stored review (choice, 8 s) leaves room for 10 new words
// under every goal, so a raise brings in every word left: b, d, e, f.
const GOAL_15 = { minutes: 15 } as const;
const GOAL_20 = { minutes: 20 } as const;
const ALL_NEW = ['c', 'a', 'b', 'd', 'e', 'f'];
// 100 one-day-interval reviews (multiple choice, 8 s each: 800 s): 5 new words fit 15 minutes,
// 10 fit 20 (a batch is 5 × 20 s).
const choiceReview = (i: number): StoredCard =>
  card(`q${String(i).padStart(3, '0')}`, 1, {
    schedule: {
      ...{ due: NOW - 1000, lastReview: NOW - 1000 - 86_400_000 },
      ...{ stability: 1, difficulty: 5, reps: 1, lapses: 0 },
    },
  });
const HEAVY: StoredCard[] = [
  ...Array.from({ length: 100 }, (_, i) => choiceReview(i)),
  ...DECK.filter((c) => c.key !== 'r'),
];

describe('withNewCap (plan step 2, plan.md:6 Rule)', () => {
  // request.md:30 "adds the extra new words to today straight away"; plan.md:6 next new cards in
  // import order that today hasn't taken, appended to newCards on an unfinished day.
  it('a raise from 2 to 4 on an unfinished day appends the next 2 new words in import order', () => {
    expect(withNewCap(OPEN, DECK, 4)).toEqual({
      ...{ day: TODAY, reviews: ['r'], newCards: ['c', 'a', 'b', 'd'], typing: [] },
      answered: { r: 'right' },
    });
  });

  // request.md:30 "(lowering it never removes any)"; plan.md step 2 returns the same object.
  it.each([1, 0])('lowering the cap to %i removes nothing (same record)', (newPerDay) => {
    expect(withNewCap(OPEN, DECK, newPerDay)).toBe(OPEN);
  });

  // plan.md:6 "a raise still under what today already has → nothing"
  it('a cap equal to what today already has changes nothing', () => {
    expect(withNewCap(OPEN, DECK, 2)).toBe(OPEN);
  });

  // plan.md:6 want is capped by the new words left (archived x is never taken).
  it('a raise to 50 takes every new word left, and no more', () => {
    expect(withNewCap(OPEN, DECK, 50).newCards).toEqual(['c', 'a', 'b', 'd', 'e', 'f']);
  });

  // plan.md:6 no new words left → nothing.
  it('with no new word left, a raise changes nothing', () => {
    const all: DayRecord = { ...OPEN, newCards: ['c', 'a', 'b', 'd', 'e', 'f'] };
    expect(withNewCap(all, DECK, 10)).toBe(all);
  });

  // LT2b (U2): a complete day takes the words as today's new words, keeping its stored tick (was one
  // more extra round).
  it('a raise from 2 to 5 on a complete day adds 3 new words, and the day keeps its tick', () => {
    expect(withNewCap(DONE, DECK, 5)).toEqual({
      ...{ day: TODAY, reviews: ['r'], newCards: ['c', 'a', 'b', 'd', 'e'], typing: [] },
      ...{ answered: { r: 'right', c: 'right', a: 'right' }, complete: true },
    });
  });

  // LT2b (U2): a day with every card answered but no stored flag takes them as new words too.
  it('a day with every card answered but no stored flag takes them as new words', () => {
    const answeredAll: DayRecord = { ...OPEN, answered: right(['r', 'c', 'a']) };
    const next = withNewCap(answeredAll, DECK, 3);
    expect(next.newCards).toEqual(['c', 'a', 'b']);
    expect(next.extraRounds).toBeUndefined();
  });

  // plan.md:6 want = newPerDay − (newCards + Keep going extra keys): extras count toward the cap.
  const kept: DayRecord = {
    ...DONE,
    extraRounds: [['b', 'd']],
    answered: right(['r', 'c', 'a', 'b', 'd']),
  };
  it('with Keep going words b and d already added, a cap of 4 changes nothing', () => {
    expect(withNewCap(kept, DECK, 4)).toBe(kept);
  });
  // LT2b (U2): an old extra round still counts toward the cap; the word left joins today's new words.
  it('with Keep going words b and d already added, a cap of 5 adds only e', () => {
    const next = withNewCap(kept, DECK, 5);
    expect([next.newCards, next.extraRounds]).toEqual([['c', 'a', 'e'], [['b', 'd']]]);
  });

  // LT2b (U2): an old extra round still open is left as it is; nothing is written to extraRounds.
  it('a raise on a complete day with an old extra round still open adds the words to newCards', () => {
    const open: DayRecord = { ...DONE, extraRounds: [['b']] };
    const next = withNewCap(open, DECK, 5);
    expect([next.newCards, next.extraRounds]).toEqual([['c', 'a', 'd', 'e'], [['b']]]);
  });

  // 15.5a: no backlog throttle (once reviews > 10 × the cap); the goal's cap already counts them.
  // 21 reviews: a cap of 2 now adds 2, a cap of 3 adds 3.
  const R = Array.from({ length: 21 }, (_, i) => `r${String(i).padStart(2, '0')}`);
  const heavyDeck = [...R.map(scheduled), ...DECK.filter((c) => !c.schedule)];
  const heavy: DayRecord = { day: TODAY, reviews: R, newCards: [], typing: [], answered: {} };
  it('a day with 21 reviews at cap 2 gets 2 new words (no backlog rule)', () => {
    expect(withNewCap(heavy, heavyDeck, 2).newCards).toEqual(['c', 'a']);
  });
  it('the same day at cap 3 gets 3 new words', () => {
    expect(withNewCap(heavy, heavyDeck, 3).newCards).toEqual(['c', 'a', 'b']);
  });
});

// fake-indexeddb harness, as in keep-going-actions.acceptance.test.ts.
const seed = async (cards: StoredCard[], days: DayRecord[] = []) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  for (const d of days) await db.put('days', d);
};
const storedDays = async () => {
  const db = await openRippleDb();
  const days = (await db.getAll('days')) as DayRecord[];
  db.close();
  return days;
};
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
const readyDay = (state: Awaited<ReturnType<typeof loadToday>>) => {
  if (state.status !== 'ready' || !state.day) throw new Error(`not ready: ${state.status}`);
  return state.day;
};
const fresh = () => {
  beforeEach(() => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo');
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('localStorage', undefined);
  });
  afterEach(async () => {
    await closeShared();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
};

describe('addNewToday (plan step 2), fake-indexeddb', () => {
  fresh();

  // request.md:30 a raise adds the extra new words to today straight away.
  it('a raise to a goal with room stores the next new words on today', async () => {
    await seed(DECK, [OPEN]);
    expect(await addNewToday(GOAL_15, NOW)).toEqual({ ok: true });
    expect(await storedDays()).toEqual([
      {
        ...{ day: TODAY, reviews: ['r'], newCards: ALL_NEW, typing: [] },
        answered: { r: 'right' },
      },
    ]);
  });

  // plan.md step 2: a repeat of the same raise adds nothing more.
  it('is idempotent: the same raise twice stores the same record', async () => {
    await seed(DECK, [OPEN]);
    await addNewToday(GOAL_15, NOW);
    expect(await addNewToday(GOAL_15, NOW)).toEqual({ ok: true });
    expect((await storedDays())[0].newCards).toEqual(ALL_NEW);
  });

  // request.md:30 "(lowering it never removes any)": 75 stored choice reviews (600 s) fill a
  // 10-minute goal, a cap of 0, below today's 2 new words.
  it('a goal with less room than today has leaves today as stored', async () => {
    const full: DayRecord = { ...OPEN, reviews: ['r', ...HEAVY.slice(0, 74).map((c) => c.key)] };
    await seed(DECK, [full]);
    expect(await addNewToday({ minutes: 10 }, NOW)).toEqual({ ok: true });
    expect(await storedDays()).toEqual([full]);
  });

  // LT2b (U2): the words join today's new words; the stored tick stays.
  it('a raise on a complete day stores the words as new words and keeps the tick', async () => {
    await seed(DECK, [DONE]);
    expect(await addNewToday(GOAL_15, NOW)).toEqual({ ok: true });
    const [day] = await storedDays();
    expect([day.newCards, day.extraRounds, day.complete]).toEqual([
      ['c', 'a', 'b', 'd', 'e', 'f'],
      undefined,
      true,
    ]);
  });

  // plan.md:6 no record for today yet → nothing (the first load builds with the new cap).
  it('with no record for today, writes nothing', async () => {
    await seed(DECK);
    expect(await addNewToday(GOAL_15, NOW)).toEqual({ ok: true });
    expect(await storedDays()).toEqual([]);
  });
});

describe('end to end: loadToday, raise, loadToday (request.md:30)', () => {
  fresh();

  // request.md:30 "Today it waits until tomorrow" is the bug: today's load must see the words.
  it('today built at 15 minutes (5 new words), raised to 20, loads with the 6th', async () => {
    await seed(HEAVY);
    expect(readyDay(await loadToday(NOW, GOAL_15)).newCards).toEqual(ALL_NEW.slice(0, 5));
    expect(await addNewToday(GOAL_20, NOW)).toEqual({ ok: true });
    expect(readyDay(await loadToday(NOW, GOAL_20)).newCards).toEqual(ALL_NEW);
  });

  // plan.md step 3: Settings fires addNew without waiting and Back goes straight to Today; the
  // load started after it must still see the new words.
  it('a load started right after an unawaited raise sees the new words', async () => {
    await seed(HEAVY);
    readyDay(await loadToday(NOW, GOAL_15));
    const adding = addNewToday(GOAL_20, NOW);
    const loaded = loadToday(NOW, GOAL_20);
    expect(readyDay(await loaded).newCards).toEqual(ALL_NEW);
    expect(await adding).toEqual({ ok: true });
  });

  // LT2b (U2): a finished day raised keeps its stored tick and streak, with the words in newCards.
  it('a finished day raised loads with its tick, the words in its new words', async () => {
    await seed(DECK, [DONE]);
    expect(await addNewToday(GOAL_15, NOW)).toEqual({ ok: true });
    const state = await loadToday(NOW, GOAL_15);
    const day = readyDay(state);
    expect([day.complete, day.newCards, day.extraRounds]).toEqual([
      true,
      ['c', 'a', 'b', 'd', 'e', 'f'],
      undefined,
    ]);
    expect(state.status === 'ready' && state.streak).toBe(1);
  });

  // Review fix (round 1): a day built with nothing to do (before 15.5a, at New cards per day 0) is
  // stored complete; a raise must give it rows Today shows, not an extra round hidden behind
  // "Nothing due today". 15.5a: no goal builds such a day, but one stored earlier still loads.
  it('an empty stored day raised loads with its new words, no longer ticked', async () => {
    const newOnly = DECK.filter((c) => c.key !== 'r');
    const empty: DayRecord = {
      day: TODAY,
      reviews: [],
      newCards: [],
      answered: {},
      complete: true,
    };
    await seed(newOnly, [empty]);
    expect(await addNewToday(GOAL_15, NOW)).toEqual({ ok: true });
    const day = readyDay(await loadToday(NOW, GOAL_15));
    expect([day.newCards, day.extraRounds, day.complete]).toEqual([ALL_NEW, undefined, undefined]);
    const shown = levelRounds(day, newOnly).reduce((sum, round) => sum + round.cards.length, 0);
    expect(shown).toBe(6);
  });

  // Review fix (round 2): a day the user finished keeps its tick when a raise gives it rows
  // because its cards were archived since.
  it('a finished day whose cards were archived since takes the words and stays complete', async () => {
    const archived = DECK.map((c) =>
      ['r', 'c', 'a'].includes(c.key) ? { ...c, archived: true } : c,
    );
    await seed(archived, [DONE]);
    expect(await addNewToday(GOAL_15, NOW)).toEqual({ ok: true });
    const state = await loadToday(NOW, GOAL_15);
    const day = readyDay(state);
    expect([day.newCards, day.extraRounds, day.complete]).toEqual([ALL_NEW, undefined, true]);
    expect(state.status === 'ready' && state.streak).toBe(1);
  });
});
