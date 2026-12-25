import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Goal } from '../schedule/goal';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import {
  addExtraRound,
  addNewToday,
  loadToday,
  pauseChanged,
  recordAnswer,
  undoAnswer,
} from './todayActions';

// Acceptance, plan.md step 2 (8.2b-1): loadToday, recordAnswer, addExtraRound, addNewToday and
// pauseChanged with paused decks. Tokyo (UTC+9, no DST): NOW is 12:00 on 2026-03-10 local; the
// day starts at 2026-03-09 15:00 UTC, so DUE_TODAY (10:00 local) is due today, not overdue.
// CATCH_UP_PER_DAY is 50 (queue.ts). Expected values are worked by hand from plan.md's rules.
const NOW = Date.UTC(2026, 2, 10, 3);
const NEXT_DAY = NOW + 86_400_000;
const TODAY = '2026-03-10';
const OLD = Date.UTC(2025, 0, 1);
const DUE_TODAY = Date.UTC(2026, 2, 10, 1);
const LATER = NOW + 9e8; // about 10 days on
const noonJst = (day: number) => Date.UTC(2026, 2, day, 3);
const SP = 'Spanish';
const FR = 'French';
const fresh = (key: string, deck: string, createdAt = 1): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt, deck },
});
const due = (key: string, deck: string, at: number): StoredCard => ({
  ...fresh(key, deck),
  schedule: { due: at, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: OLD },
});
const overdue = (n: number, prefix: string, deck: string) =>
  Array.from({ length: n }, (_, i) => due(prefix + String(i).padStart(3, '0'), deck, OLD + i));
const keysOf = (cards: StoredCard[]) => cards.map((c) => c.key);
const dayOf = (reviews: string[], answered: string[] = []): DayRecord => ({
  ...{ day: TODAY, reviews, newCards: [] },
  answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
});

const seed = async (cards: StoredCard[], days: DayRecord[] = []) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  for (const d of days) await db.put('days', d);
};
const storedDays = async () => {
  const db = await openRippleDb();
  const days = await db.getAll('days');
  db.close();
  return days;
};
// 15.5a: the cap comes from a goal; these days' light loads leave room for 10 new words.
const GOAL_15 = { minutes: 15 } as const;
const load = async (now: number, goal: Goal, paused: string[]) => {
  const state = await loadToday(now, goal, paused);
  if (state.status !== 'ready' || !state.day) throw new Error(`not ready: ${state.status}`);
  return { ...state, day: state.day };
};
const answer = async (keys: string[], paused: string[]) => {
  for (const key of keys) await recordAnswer(TODAY, key, 'right', NOW, undefined, paused);
};
const changed = async (before: string[], after: string[], goal: Goal = GOAL_15) => {
  const result = await pauseChanged(NOW, before, after, goal);
  if (!result.ok) throw new Error(result.message);
  // Gate 1: no record gives day undefined; every case here has today's record.
  if (!result.day) throw new Error('no record for today');
  expect((await storedDays()).find((d) => d.day === TODAY)).toEqual(result.day);
  return result.day;
};

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Tokyo');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo');
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', undefined);
});
afterEach(async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('loadToday with paused decks (plan step 2)', () => {
  it("never puts a paused deck's cards in a new day, and returns the paused list", async () => {
    await seed([due('s0', SP, DUE_TODAY), due('f0', FR, DUE_TODAY), fresh('n0', SP)]);
    const state = await load(NOW, GOAL_15, [FR]);
    expect([state.day.reviews, state.day.newCards, state.paused]).toEqual([['s0'], ['n0'], [FR]]);
    expect(state.cards).toHaveLength(3);
  });

  // N4: a gap day whose only due card is in a paused deck is idle. Finished 03-08 + idle 03-09
  // = 2 (today unfinished); judged over every card, 03-09 is a miss and the streak is 1 (pending).
  it('judges an idle gap day by the open cards', async () => {
    const finished = { ...dayOf(['x'], ['x']), day: '2026-03-08' };
    await seed([due('f0', FR, noonJst(9)), due('s0', SP, DUE_TODAY)], [finished]);
    expect((await load(NOW, GOAL_15, [FR])).streak).toBe(2);
    const stored = (await storedDays()).map((d) => `${d.day} ${d.complete}`);
    expect(stored).toEqual(['2026-03-08 undefined', '2026-03-09 true', `${TODAY} undefined`]);
  });

  // r1 B1: everything paused on 03-06..03-09, opened each day: each gets an empty, complete record.
  it('keeps the streak through days with every deck paused, then unpaused', async () => {
    await seed([due('s0', SP, OLD), fresh('n0', SP)]);
    for (const [i, day] of [6, 7, 8, 9].entries()) {
      const state = await load(noonJst(day), GOAL_15, [SP]);
      expect([state.day.reviews, state.day.newCards, state.day.complete]).toEqual([[], [], true]);
      expect(state.streak).toBe(i + 1);
    }
    const state = await load(NOW, GOAL_15, []);
    expect([state.day.reviews, state.day.newCards, state.streak]).toEqual([['s0'], ['n0'], 4]);
  });
});

describe('recordAnswer stores complete when seen (plan step 2, F1/N1)', () => {
  it('stores complete on the last open answer, and undo takes it back', async () => {
    await seed([due('s0', SP, DUE_TODAY), due('s1', SP, DUE_TODAY), due('f0', FR, OLD)]);
    expect((await load(NOW, GOAL_15, [])).day.reviews).toEqual(['f0', 's0', 's1']);
    const first = await recordAnswer(TODAY, 's0', 'right', NOW, undefined, [FR]);
    expect(first.ok && first.day.complete).toBeUndefined();
    const last = await recordAnswer(TODAY, 's1', 'right', NOW, undefined, [FR]);
    if (!last.ok || !last.undo) throw new Error('not saved');
    expect(last.day.complete).toBe(true);
    expect((await storedDays())[0].complete).toBe(true);
    const undone = await undoAnswer(last.undo);
    expect(undone.ok && undone.day.complete).toBeUndefined();
  });
});

describe("Keep going and addNewToday skip a paused deck's words (plan step 2)", () => {
  const CARDS = [due('s0', SP, LATER), fresh('m0', FR, 1), fresh('n0', SP, 2)];

  it('addExtraRound adds only open new words', async () => {
    await seed(CARDS, [dayOf(['s0'], ['s0'])]);
    const result = await addExtraRound(TODAY, NOW, [FR]);
    expect(result.ok && result.day.extraRounds).toEqual([['n0']]);
  });

  it('addNewToday adds only open new words', async () => {
    await seed(CARDS, [dayOf(['s0'])]);
    expect(await addNewToday(GOAL_15, NOW, [FR])).toEqual({ ok: true });
    expect((await storedDays())[0].newCards).toEqual(['n0']);
  });
});

describe('pauseChanged reads the goal from the saved setting (15.5a, local check 1)', () => {
  // The Decks screen calls pauseChanged without a goal: the default is the goal the saved New cards
  // per day maps to (4 → 10 min, 11 → 20 min). French reopens with 100 one-day-interval reviews
  // (multiple choice, 8 s: 800 s) and 12 new words: none fit 10 minutes, 10 fit 20.
  it.each([
    [4, 0],
    [11, 10],
  ])('a saved %i gives the reopened deck %i new words', async (saved, want) => {
    const setting = JSON.stringify({ newPerDay: saved });
    vi.stubGlobal('localStorage', { getItem: () => setting, setItem: () => {} });
    const reviews = Array.from({ length: 100 }, (_, i) => ({
      ...fresh(`f${String(i).padStart(3, '0')}`, FR),
      schedule: {
        ...{ due: DUE_TODAY, lastReview: DUE_TODAY - 86_400_000 },
        ...{ stability: 1, difficulty: 5, reps: 1, lapses: 0 },
      },
    }));
    const words = Array.from({ length: 12 }, (_, i) =>
      fresh(`m${String(i).padStart(2, '0')}`, FR, 2 + i),
    );
    await seed([...reviews, ...words], [dayOf([])]);
    const result = await pauseChanged(NOW, [FR], []);
    if (!result.ok || !result.day) throw new Error('no day');
    expect(result.day.reviews).toHaveLength(100);
    expect(result.day.newCards).toEqual(keysOf(words.slice(0, want)));
  });
});

describe('pauseChanged (plan step 2, R3-2)', () => {
  // F1: 6 of 10 answered, pause the deck holding the other 4. Next day, unpaused: 03-11 holds the
  // 4 unanswered, so only a stored complete on 03-10 gives streak 1 (re-checked: 0).
  it('pausing the deck holding the rest completes the day, and the streak holds next day', async () => {
    const S = Array.from({ length: 6 }, (_, i) => due(`s${i}`, SP, DUE_TODAY + i));
    const F = Array.from({ length: 4 }, (_, i) => due(`f${i}`, FR, DUE_TODAY + 10 + i));
    await seed([...S, ...F]);
    expect((await load(NOW, GOAL_15, [])).day.reviews).toHaveLength(10);
    await answer(keysOf(S), []);
    const day = await changed([], [FR]);
    expect([day.reviews.length, day.complete]).toEqual([10, true]);
    expect((await load(NEXT_DAY, GOAL_15, [])).streak).toBe(1);
  });

  // r1 B2: room = 50 − 1 stored review = 49 of the 300, most overdue first
  it('unpausing a deck with 300 overdue adds at most the catch-up room', async () => {
    const F = overdue(300, 'f', FR);
    await seed([due('s0', SP, DUE_TODAY), ...F]);
    expect((await load(NOW, GOAL_15, [FR])).day.reviews).toEqual(['s0']);
    const day = await changed([FR], []);
    expect(day.reviews).toEqual(['s0', ...keysOf(F.slice(0, 49))]);
  });

  // r1 B2, r2-1: a pause never adds reviews; 60 overdue: 50 taken, 10 held back
  it('pausing an unrelated deck during catch-up adds nothing held back', async () => {
    await seed([...overdue(60, 's', SP), due('f0', FR, DUE_TODAY)]);
    const loaded = (await load(NOW, GOAL_15, [])).day.reviews;
    expect(loaded).toHaveLength(51);
    expect((await changed([], [FR])).reviews).toEqual(loaded);
  });

  // r1 C2: a tick already stored stays, though an open queued card is unanswered
  it('keeps an earned tick through an unrelated pause', async () => {
    const ticked: DayRecord = { ...dayOf(['s0', 's1'], ['s0']), complete: true };
    await seed(
      [due('s0', SP, LATER), due('s1', SP, DUE_TODAY), due('f0', FR, DUE_TODAY)],
      [ticked],
    );
    expect(await changed([], [FR])).toEqual(ticked);
  });

  // "answer all 50 catch-up cards then pause an unrelated deck" and r3-3 (pause the backlog's deck)
  it.each([FR, SP])(
    'after the 50 catch-up answers, pausing %s adds nothing and keeps the tick',
    async (deck) => {
      await seed([...overdue(60, 's', SP), due('f0', FR, LATER)]);
      const loaded = (await load(NOW, GOAL_15, [])).day.reviews;
      expect(loaded).toHaveLength(50);
      await answer(loaded, []);
      expect((await storedDays())[0].complete).toBe(true);
      const day = await changed([], [deck]);
      expect([day.reviews, day.complete]).toEqual([loaded, true]);
    },
  );

  // r2-1, r3-1, r3-2: room = 50 − 50 = 0, so f-old stays due; f-today is due today, so it joins
  it('unpausing on a catching-up day adds the reopened deck due-today reviews only', async () => {
    const S = overdue(60, 's', SP);
    await seed([...S, due('f-old', FR, OLD - 1000), due('f-today', FR, DUE_TODAY)]);
    expect((await load(NOW, GOAL_15, [FR])).day.reviews).toEqual(keysOf(S.slice(0, 50)));
    expect((await changed([FR], [])).reviews).toEqual([...keysOf(S.slice(0, 50)), 'f-today']);
  });

  // r1 C1 + R3-2: n0 taken, the goal's cap (10) has room, so m0 and m1 join the day's new words,
  // not an extra round; f0 unanswered un-completes the day
  it('unpausing mid-day adds due reviews and new words within the cap, and un-completes', async () => {
    const cards = [due('s0', SP, DUE_TODAY), fresh('n0', SP, 1), due('f0', FR, DUE_TODAY)];
    await seed([...cards, fresh('m0', FR, 2), fresh('m1', FR, 3)]);
    const loaded = (await load(NOW, GOAL_15, [FR])).day;
    expect([loaded.reviews, loaded.newCards]).toEqual([['s0'], ['n0']]);
    await answer(['s0', 'n0'], [FR]);
    expect((await storedDays())[0].complete).toBe(true);
    const day = await changed([FR], []);
    expect(day).toMatchObject({ reviews: ['s0', 'f0'], newCards: ['n0', 'm0', 'm1'] });
    expect([day.complete, day.extraRounds]).toEqual([undefined, undefined]);
    expect(Object.keys(day.games ?? {})).toContain('f0');
  });

  // Review r1-1: the day's only word answered (tick stored), then archived from the Word list;
  // unpausing a deck with only a new word keeps the tick (withNewCap's own rule).
  it('unpausing a deck of new words keeps a tick earned on since-archived words', async () => {
    await seed([due('s1', SP, DUE_TODAY), fresh('f1', FR)]);
    expect((await load(NOW, GOAL_15, [FR])).day.reviews).toEqual(['s1']);
    await answer(['s1'], [FR]);
    const db = await getDb();
    await db.put('cards', { ...due('s1', SP, DUE_TODAY), archived: true });
    const day = await changed([FR], []);
    expect([day.newCards, day.complete]).toEqual([['f1'], true]);
  });
});
