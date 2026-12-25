import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReviewGame } from '../schedule/stage';
import type { Schedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import { addNewToday, loadToday, pauseChanged } from './todayActions';

// Acceptance, 15.5a plan.md Step 2 (:61-81): the goal through today/. Plan gate answer 3
// (request.md:49-51) "New cards per day → Daily goal: 0–4 → 10 min, 5–10 → 15 min, 11+ → 20 min
// (a stored 0 starts getting new words)". Design (.git/ripple-m13-16-design.md) ":46 Reviews always
// come first", ":48 New words fill the time left, 5 at a time …, at most 10 a day", ":50 No new
// words when reviews alone fill the goal". plan.md:17-18 "Every place the cap is worked out follows
// the goal: opening the day, idle gap days, reopening a paused deck, raising the setting".
//
// Worked by hand: a 10 / 15 / 20-minute goal is 600 / 900 / 1,200 s; a batch is 5 × 20 s = 100 s;
// a choice review 8 s, a typing review 15 s (plan.md:42-44). Tokyo (UTC+9, no DST): NOW is 12:00 on
// 2026-03-10 local; DUE_TODAY (10:00 local) is due today, not overdue.
const DAY_MS = 86_400_000;
const NOW = Date.UTC(2026, 2, 10, 3);
const TODAY = '2026-03-10';
const DUE_TODAY = Date.UTC(2026, 2, 10, 1);
const SP = 'Spanish';

const pad = (i: number, width = 3) => String(i).padStart(width, '0');
const word = (key: string, createdAt: number, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt, deck: SP },
  ...extra,
});
// A one-day interval: a Recognise review, which plays multiple choice (plan.md:34-36).
const choiceSchedule = (due: number): Schedule => ({
  ...{ due, lastReview: due - DAY_MS },
  ...{ stability: 1, difficulty: 5, reps: 1, lapses: 0 },
});
const choiceReviews = (n: number): StoredCard[] =>
  Array.from({ length: n }, (_, i) =>
    word(`r${pad(i)}`, 1, { schedule: choiceSchedule(DUE_TODAY) }),
  );
const reviewKeys = (n: number) => choiceReviews(n).map((card) => card.key);
// Never answered, imported after the reviews, in order n00, n01, …
const UNSEEN = Array.from({ length: 12 }, (_, i) => word(`n${pad(i, 2)}`, 10 + i));
const firstNew = (n: number) => UNSEEN.slice(0, n).map((card) => card.key);
const gamesOf = (keys: string[], game: ReviewGame) =>
  Object.fromEntries(keys.map((key) => [key, game]));
const record = (reviews: string[], newCards: string[], game: ReviewGame = 'choice'): DayRecord => ({
  ...{ day: TODAY, reviews, newCards, answered: {} },
  games: gamesOf(reviews, game),
});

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
const readyDay = (state: Awaited<ReturnType<typeof loadToday>>) => {
  if (state.status !== 'ready' || !state.day) throw new Error(`not ready: ${state.status}`);
  return state.day;
};
/** The saved settings hold New cards per day = `newPerDay` (read through localStorage). */
const saved = (newPerDay: number) => {
  const raw = JSON.stringify({ newPerDay, accentsMustMatch: false });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => (key === 'ripple.settings' ? raw : null),
    setItem: () => {},
  });
};
// 15.7 plan v2 Step 4 fold-in (handoff-15.5b, 15.5b-2 Step 2): new here; tests merged code, so
// a regression test that passes on arrival.
// Acceptance, 15.5b plan Step 2: the saved settings hold `settings` as JSON (read through localStorage).
const savedSettings = (settings: Record<string, unknown>) => {
  const raw = JSON.stringify(settings);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => (key === 'ripple.settings' ? raw : null),
    setItem: () => {},
  });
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

describe('loadToday: the saved New cards per day picks the goal by band (plan Step 2)', () => {
  // request.md:49-51 bands; plan.md:62 loadToday's default goal = goalFromNewPerDay(saved), and
  // plan.md:70-71 (r1 F6) "with the 100-review load so a default stuck at 15 fails". 100 choice
  // reviews = 800 s: 10 min → none; 15 min → 100 s left, one batch; 20 min → 400 s left, at most 10.
  it.each([
    [4, 0, '10 min'],
    [5, 5, '15 min'],
    [10, 5, '15 min'],
    [11, 10, '20 min'],
  ])('a saved %i with 100 choice reviews due → %i new words (%s)', async (newPerDay, want) => {
    saved(newPerDay);
    await seed([...choiceReviews(100), ...UNSEEN]);
    const day = readyDay(await loadToday(NOW));
    expect(day.reviews).toHaveLength(100);
    expect(day.newCards).toEqual(firstNew(want));
  });

  // request.md:49-51 "(a stored 0 starts getting new words)"; design :48 at most 10 a day
  it('a saved 0 now gets new words: nothing due and 12 unseen words → 10 new words', async () => {
    saved(0);
    await seed(UNSEEN);
    expect(readyDay(await loadToday(NOW)).newCards).toEqual(firstNew(10));
  });

  // plan.md:71-72 (r1 F2) "the cap-0 gap-day test INVERTED to pin the change: with a stored 0 and
  // unseen words, gap days are missed and the streak ends"; plan.md:62-64 a gap day is idle only
  // when nothing is due and no new word is left. 03-07 done; 03-08 and 03-09 each had a word to
  // learn, so neither is filled: two missed days in a row end the streak (README :254).
  it('a saved 0 with an unseen word: the idle gap days are missed and the streak ends', async () => {
    saved(0);
    const done: DayRecord = {
      day: '2026-03-07',
      reviews: [],
      newCards: [],
      answered: {},
      complete: true,
    };
    await seed([UNSEEN[0]], [done]);
    expect(await loadToday(NOW)).toMatchObject({ status: 'ready', streak: 0 });
    const days = (await storedDays()).map((d) => [d.day, d.newCards, d.complete]);
    expect(days).toEqual([
      ['2026-03-07', [], true],
      ['2026-03-10', ['n00'], undefined],
    ]);
  });
});

// 15.7 plan v2 Step 4 fold-in (handoff-15.5b, 15.5b-2 Step 2): new here; tests merged code, so
// a regression test that passes on arrival.
// Acceptance, 15.5b plan Step 2
describe('loadToday: a stored daily goal picks the new words over the old count (15.5b plan Step 2)', () => {
  // 15.5b plan.md:61-65 "a stored dailyGoal drives loadToday's new words … over the old key, on a
  // load that separates the goals: 90 multiple-choice reviews (720 s) give 0 new words at 10 min, 5
  // at 15, 10 at 20; {dailyGoal:{minutes:20}, newPerDay:0} → 10 new words (the old key alone would
  // give 0)". By hand: 600 s < 720 s → none; 900 s leaves 180 s, one batch; 1,200 s leaves 480 s,
  // at most 10. Each old count gives another number (request.md:49-51): 50 → 20 min → 10 words;
  // 0 → 10 min → none.
  it.each([
    [10, 50, 0],
    [15, 0, 5],
    [20, 0, 10],
  ])(
    'a stored %i-minute goal over an old count of %i, with 90 choice reviews due → %i new words',
    async (minutes, newPerDay, want) => {
      savedSettings({ dailyGoal: { minutes }, newPerDay, accentsMustMatch: false });
      await seed([...choiceReviews(90), ...UNSEEN]);
      const day = readyDay(await loadToday(NOW));
      expect(day.reviews).toHaveLength(90);
      expect(day.newCards).toEqual(firstNew(want));
    },
  );
});

describe('addNewToday(goal): a longer goal adds the words it leaves room for (plan Step 2)', () => {
  // plan.md:65 addNewToday(goal) "cap from the stored day's reviews and dayGames(day)"; request.md
  // :49-51 and plan.md:91-92 raising 10 → 11 is a 15 → 20-minute goal. 100 choice reviews = 800 s:
  // 20 min leaves 400 s, room for 10 in all, so the next 5 join the day's 5.
  it('a day built at 15 minutes (100 choice reviews, 5 new words) raised to 20 minutes gets the next 5', async () => {
    await seed([...choiceReviews(100), ...UNSEEN], [record(reviewKeys(100), firstNew(5))]);
    expect(await addNewToday({ minutes: 20 }, NOW)).toEqual({ ok: true });
    expect((await storedDays())[0].newCards).toEqual(firstNew(10));
  });

  // plan.md:65 the cap reads the day's stored games (dayGames), not the cards' levels now: 50
  // reviews stored as typing = 750 s of 900 → 150 s left, one batch. (Timed by the cards' levels
  // now, choice, they would be 400 s → 10.)
  it("times the day's reviews by their stored games: 50 stored as typing leave room for 5 at 15 minutes", async () => {
    await seed([...choiceReviews(50), ...UNSEEN], [record(reviewKeys(50), [], 'typing')]);
    expect(await addNewToday({ minutes: 15 }, NOW)).toEqual({ ok: true });
    expect((await storedDays())[0].newCards).toEqual(firstNew(5));
  });

  // design :50 "No new words when reviews alone fill the goal"; plan.md:69 "a day whose reviews
  // fill the goal gets nothing". 150 choice reviews = 1,200 s: nothing left of 20 minutes.
  it('a day whose reviews fill the goal gets nothing: 150 choice reviews at 20 minutes', async () => {
    const day = record(reviewKeys(150), []);
    await seed([...choiceReviews(150), ...UNSEEN], [day]);
    expect(await addNewToday({ minutes: 20 }, NOW)).toEqual({ ok: true });
    expect(await storedDays()).toEqual([day]);
  });
});

describe('pauseChanged(…, goal): a reopened deck counts its own reviews (plan Step 2, r1 F1)', () => {
  // plan.md:72-75 "reopening a deck under a 15-min goal: a record with no reviews or new words, the
  // reopened deck brings 100 due choice reviews and unseen words → 5 new words (the cap counts the
  // reopened reviews, not the old record's)". 800 s of 900 → one batch; the old record's 0 reviews
  // would give 10.
  it('a day built with its only deck paused, reopened under 15 minutes: 100 reviews and 5 new words', async () => {
    const empty: DayRecord = {
      day: TODAY,
      reviews: [],
      newCards: [],
      answered: {},
      complete: true,
    };
    await seed([...choiceReviews(100), ...UNSEEN], [empty]);
    const result = await pauseChanged(NOW, [SP], [], { minutes: 15 });
    if (!result.ok || !result.day) throw new Error(result.ok ? 'no record' : result.message);
    expect(result.day.reviews).toHaveLength(100);
    expect(result.day.newCards).toEqual(firstNew(5));
    expect(await storedDays()).toEqual([result.day]);
  });
});
