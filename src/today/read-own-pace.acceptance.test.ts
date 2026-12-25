import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ownPace } from '../schedule/pace';
import type { Schedule } from '../schedule/scheduler';
import type { ReviewGame } from '../schedule/stage';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type ReviewEntry, type StoredCard } from '../storage/db';
import { newWordsWhy, openCards } from './rounds';
import { addNewToday, loadToday, pauseChanged, readOwnPace } from './todayActions';

// Acceptance, 15.8 "Your own pace", plan v2 Step 3 (reading the pace: src/today/todayActions.ts).
// Sources:
// - milestone plan ripple-m13-16-plan.md:148-152 (15.8): "Per stored game, the median gap …, last 14
//   days, once there are 20; else defaults … Rows and the queue read it … No stored data (D6)."
// - plan v2 Step 3 (plan.md:51-70): "readOwnPace(dayKey): Promise<OwnPace>, its own read-only
//   ['days', 'reviewLog'] transaction": the window's day records, and the log by a step-jump read
//   (a newest-first cursor that advance(200)s until an entry's `at` is before the window's first day
//   began, then one getAll, "filtered to the window's days"); "Stops on `at`, not `day` (r1 F5) …
//   `day` can lag (a round open across midnight)". Callers: loadToday ("returns `pace` in the ready
//   state: TodayState gains pace?: OwnPace"), addNewToday, and pauseChanged (→ withPauseChange →
//   both goalCap calls). The plan departs from the outline's "the log is read after first paint":
//   the pace is read in loadToday, before the build (plan.md:65-70).
// - plan "Tests the acceptance agent should cover" (plan.md:113-121): "readOwnPace over
//   fake-indexeddb equals ownPace(wholeLog, days, today), seeded with entries older than the window,
//   today's entries, and a yesterday entry saved after midnight"; wiring 1-4 "each with a slow pace
//   (say choice 15 s: 50 choice reviews = 750 s → one batch, 5 new words on 15 min; the defaults
//   would give 10), so a missed pace adds words and fails".
// Worked by hand: a 15 / 20-minute goal is 900 / 1,200 s; a batch is 5 new words × 20 s = 100 s; at
// most 10 a day; a choice review 8 s by default. Tokyo (UTC+9, no DST): NOW is 12:00 on 2026-03-10
// local, so the window is 2026-02-24 (today − 14) … 2026-03-09 (yesterday).
const DAY_MS = 86_400_000;
const NOW = Date.UTC(2026, 2, 10, 3);
const TODAY = '2026-03-10';
const YESTERDAY = '2026-03-09';
const FIRST = '2026-02-24'; // today − 14, the window's first day
const DUE_TODAY = Date.UTC(2026, 2, 10, 1); // 10:00 local: due today, not overdue
const SP = 'Spanish';
const FR = 'French';
const GOAL_15 = { minutes: 15 } as const;

/** Epoch ms of HH:MM:SS local (Tokyo, UTC+9) on `day`. */
const jst = (day: string, time = '09:00:00') => Date.parse(`${day}T${time}+09:00`);
const pad = (i: number, width = 3) => String(i).padStart(width, '0');
const keys = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
/** One logged answer to each of `cardKeys`, saved to `day`, from `start`, `gapMs` apart. */
const answers = (day: string, cardKeys: string[], gapMs: number, start = jst(day)): ReviewEntry[] =>
  cardKeys.map((cardKey, i) => ({ cardKey, day, at: start + i * gapMs, outcome: 'right' }));
/** A past day's record: `cardKeys` as reviews stored as `game`, all answered, ticked. */
const pastDay = (day: string, cardKeys: string[], game: ReviewGame): DayRecord => ({
  ...{ day, reviews: cardKeys, newCards: [], complete: true },
  games: Object.fromEntries(cardKeys.map((key) => [key, game])),
  answered: Object.fromEntries(cardKeys.map((key) => [key, 'right' as const])),
});

const word = (key: string, createdAt: number, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt, deck: SP },
  ...extra,
});
// A one-day interval: a Recognise review, which plays multiple choice.
const choiceSchedule = (due: number): Schedule => ({
  ...{ due, lastReview: due - DAY_MS },
  ...{ stability: 1, difficulty: 5, reps: 1, lapses: 0 },
});
const choiceReviews = (n: number, prefix = 'r', deck = SP): StoredCard[] =>
  Array.from({ length: n }, (_, i) =>
    word(`${prefix}${pad(i)}`, 1, { schedule: choiceSchedule(DUE_TODAY), deck }),
  );
const reviewKeys = (n: number) => choiceReviews(n).map((card) => card.key);
// Never answered, imported after the reviews, in order n00, n01, …
const UNSEEN = Array.from({ length: 12 }, (_, i) => word(`n${pad(i, 2)}`, 10 + i));
const firstNew = (n: number) => UNSEEN.slice(0, n).map((card) => card.key);
/** Today's record: `reviews` stored as choice, then `newCards`, nothing answered. */
const todayRecord = (reviews: string[], newCards: string[]): DayRecord => ({
  ...{ day: TODAY, reviews, newCards, answered: {} },
  games: Object.fromEntries(reviews.map((key) => [key, 'choice' as const])),
});

// The slow pace (plan.md:115): yesterday's 21 choice reviews h0…h20, 15 s apart → { choice: 15 }.
const SLOW_KEYS = keys('h', 21);
const SLOW_DAY = pastDay(YESTERDAY, SLOW_KEYS, 'choice');
const SLOW_LOG = answers(YESTERDAY, SLOW_KEYS, 15_000);

const seed = async (cards: StoredCard[], days: DayRecord[] = []) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  for (const d of days) await db.put('days', d);
};
/** Appends `entries` to the log in the order given, as answers are saved (A4: key order). */
const seedLog = async (entries: ReviewEntry[]) => {
  const tx = (await getDb()).transaction('reviewLog', 'readwrite');
  for (const entry of entries) void tx.store.add(entry);
  await tx.done;
};
const readAll = async () => {
  const db = await getDb();
  return { log: await db.getAll('reviewLog'), days: await db.getAll('days') };
};
const storedDays = async () => {
  const db = await openRippleDb();
  const days = (await db.getAll('days')) as DayRecord[];
  db.close();
  return days;
};
const storedToday = async () => (await storedDays()).find((day) => day.day === TODAY);
const ready = (state: Awaited<ReturnType<typeof loadToday>>) => {
  if (state.status !== 'ready' || !state.day) throw new Error(`not ready: ${state.status}`);
  return { ...state, day: state.day };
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

describe('readOwnPace: the window read from storage equals ownPace over the whole log (plan Step 3)', () => {
  // plan.md:113-114. 547 entries, appended in time order:
  // - 2026-02-01 … 02-23 (before the window): 23 days × 21 typing answers 30 s apart (483). Read,
  //   they would give typing 30.
  // - 2026-02-24 (today − 14) and 03-05: 11 choice answers 10 s apart each: 10 + 10 = 20 gaps → 10.
  //   Missing the first day leaves 10 gaps: no choice pace.
  // - yesterday: 21 Spell the word (unscramble) answers 12 s apart from 23:56:04; the last, at
  //   00:00:04 on today's date, is still saved to yesterday (a round open across midnight): 20 gaps
  //   → 12. Without it, 19: none.
  // - today: 21 hint answers 40 s apart from 08:00. Read, they would give hint 40.
  // Expected: { choice: 10, unscramble: 12 }. Over 200 entries, so the step-jump read steps.
  it('old days, the first day, a yesterday answer saved after midnight and today → { choice: 10, unscramble: 12 }', async () => {
    const old = Array.from({ length: 23 }, (_, i) => `2026-02-${String(i + 1).padStart(2, '0')}`);
    const oldDays = old.map((day) => ({ day, cardKeys: keys(`o${day}-`, 21) }));
    const first = keys('c', 11);
    const middle = keys('d', 11);
    const late = keys('u', 21);
    const today = keys('t', 21);
    const log = [
      ...oldDays.flatMap(({ day, cardKeys }) => answers(day, cardKeys, 30_000)),
      ...answers(FIRST, first, 10_000),
      ...answers('2026-03-05', middle, 10_000),
      ...answers(YESTERDAY, late, 12_000, jst(YESTERDAY, '23:56:04')),
      ...answers(TODAY, today, 40_000, jst(TODAY, '08:00:00')),
    ];
    expect(log.at(-22)).toMatchObject({ day: YESTERDAY, at: jst(TODAY, '00:00:04') });
    await seed(
      [],
      [
        ...oldDays.map(({ day, cardKeys }) => pastDay(day, cardKeys, 'typing')),
        pastDay(FIRST, first, 'choice'),
        pastDay('2026-03-05', middle, 'choice'),
        pastDay(YESTERDAY, late, 'unscramble'),
        {
          ...{ day: TODAY, reviews: today, newCards: [], answered: {} },
          games: Object.fromEntries(today.map((key) => [key, 'hint' as const])),
        },
      ],
    );
    await seedLog(log);
    const whole = await readAll();
    const read = await readOwnPace(TODAY);
    expect(read).toEqual({ choice: 10, unscramble: 12 });
    expect(read).toEqual(ownPace(whole.log, whole.days, TODAY));
  });

  // plan.md:56-58: the step-jump read when the whole log is inside the window and longer than one
  // step (294 entries): the cursor steps past the oldest entry, so every entry is read. 2026-02-24
  // (today − 14) holds 21 typing answers 30 s apart; the 13 days after it 21 choice answers each,
  // 10 s apart. Missing the first day would lose { typing: 30 }.
  it('a log wholly inside the window, longer than one step → { choice: 10, typing: 30 }', async () => {
    const later = Array.from({ length: 13 }, (_, i) =>
      i < 4 ? `2026-02-${25 + i}` : `2026-03-${String(i - 3).padStart(2, '0')}`,
    );
    expect(later.at(-1)).toBe(YESTERDAY);
    const firstKeys = keys('t', 21);
    const days = [
      pastDay(FIRST, firstKeys, 'typing'),
      ...later.map((day) => pastDay(day, keys(`c${day}-`, 21), 'choice')),
    ];
    await seed([], days);
    await seedLog([
      ...answers(FIRST, firstKeys, 30_000),
      ...later.flatMap((day) => answers(day, keys(`c${day}-`, 21), 10_000)),
    ]);
    const whole = await readAll();
    expect(whole.log).toHaveLength(294);
    const read = await readOwnPace(TODAY);
    expect(read).toEqual({ choice: 10, typing: 30 });
    expect(read).toEqual(ownPace(whole.log, whole.days, TODAY));
  });

  // milestone plan :149 "else defaults": nothing logged → no game measured
  it('an empty log → {}', async () => {
    expect(await readOwnPace(TODAY)).toEqual({});
  });

  // plan.md:56-58: the newest entry is already before the window: nothing in it is read.
  it('a log wholly before the window → {}', async () => {
    const cardKeys = keys('o', 21);
    await seed([], [pastDay('2026-02-20', cardKeys, 'choice')]);
    await seedLog(answers('2026-02-20', cardKeys, 10_000));
    expect(await readOwnPace(TODAY)).toEqual({});
  });
});

describe('loadToday builds the day at the measured pace and returns it (plan Step 3, wiring 1 and 4)', () => {
  // plan.md:117 "loadToday with a seeded slow log builds 5 new words and returns the pace": 50
  // choice reviews due today at 15 s = 750 s of 900 → one batch; the defaults (400 s) give 10.
  it('a slow log (15 s a choice review): 50 reviews and 5 new words, and state.pace is { choice: 15 }', async () => {
    await seed([...choiceReviews(50), ...UNSEEN], [SLOW_DAY]);
    await seedLog(SLOW_LOG);
    const state = ready(await loadToday(NOW, GOAL_15, [], []));
    expect(state.day.reviews).toHaveLength(50);
    expect(state.day.newCards).toEqual(firstNew(5));
    expect(state.pace).toEqual({ choice: 15 });
  });

  // Control (passes before the change too): no log, the defaults give 10.
  it('no log: the defaults give 10 new words over the same 50 reviews', async () => {
    await seed([...choiceReviews(50), ...UNSEEN], [SLOW_DAY]);
    const state = ready(await loadToday(NOW, GOAL_15, [], []));
    expect(state.day.newCards).toEqual(firstNew(10));
  });

  // plan.md:121 "newWordsWhy on the loaded state says 'fits'" (design :51 "5 new words · Fits your
  // 15-min goal"): the row's reason and the queue read one pace. (Before the change neither reads
  // it, so the day's 10 words fit the defaults too: this case passes then as well.)
  it("newWordsWhy on the loaded state, with its pace, says 'fits'", async () => {
    await seed([...choiceReviews(50), ...UNSEEN], [SLOW_DAY]);
    await seedLog(SLOW_LOG);
    const state = ready(await loadToday(NOW, GOAL_15, [], []));
    expect(newWordsWhy(state.day, openCards(state), GOAL_15, state.pace ?? {})).toBe('fits');
  });
});

describe('addNewToday reads the measured pace (plan Step 3, wiring 2)', () => {
  // plan.md:118 "addNewToday with the same goal changes nothing": today built at the slow pace (50
  // reviews, 5 new words); at 15 s the goal still leaves room for 5. (At the defaults, 10: it would
  // add n05…n09.)
  it('the same 15-minute goal over a day built at 15 s a review changes nothing', async () => {
    const built = todayRecord(reviewKeys(50), firstNew(5));
    await seed([...choiceReviews(50), ...UNSEEN], [SLOW_DAY, built]);
    await seedLog(SLOW_LOG);
    expect(await addNewToday(GOAL_15, NOW, [], [])).toEqual({ ok: true });
    expect(await storedToday()).toEqual(built);
  });

  // plan Step 3 (addNewToday reads the pace) with Step 2's goalCap: 70 choice reviews at 15 s are
  // 1,050 s, over 15 min (no new words); raised to 20 min, 150 s are left: one batch. (At the
  // defaults, 560 s leave 640 s: 10.)
  it('raised to 20 minutes over 70 reviews at 15 s (1,050 s): the next 5 join', async () => {
    await seed([...choiceReviews(70), ...UNSEEN], [SLOW_DAY, todayRecord(reviewKeys(70), [])]);
    await seedLog(SLOW_LOG);
    expect(await addNewToday({ minutes: 20 }, NOW, [], [])).toEqual({ ok: true });
    expect((await storedToday())?.newCards).toEqual(firstNew(5));
  });
});

describe('pauseChanged reads the measured pace on both paths (plan Step 3, wiring 3)', () => {
  // plan.md:119-120 "pauseChanged reopening a deck with nothing due changes nothing, on both of
  // withPauseChange's paths (no reviews added; reviews added)". Today was built at the slow pace:
  // 50 Spanish reviews and 5 new words; French is paused.

  // No reviews added: French holds only unseen words. At 15 s the day's 750 s leave room for the 5
  // it has. (At the defaults, 400 s leave room for 10: n05…n09 would join.)
  it('reopening a deck with nothing due: the day stays as it is', async () => {
    const built = todayRecord(reviewKeys(50), firstNew(5));
    const french = Array.from({ length: 12 }, (_, i) =>
      word(`f${pad(i, 2)}`, 100 + i, { deck: FR }),
    );
    await seed([...choiceReviews(50), ...UNSEEN, ...french], [SLOW_DAY, built]);
    await seedLog(SLOW_LOG);
    const result = await pauseChanged(NOW, [FR], [], GOAL_15, []);
    if (!result.ok) throw new Error(result.message);
    expect(result.day).toEqual(built);
    expect(await storedToday()).toEqual(built);
  });

  // Reviews added: French brings 10 choice reviews due today, so the day has 60 = 900 s at 15 s,
  // the whole goal: no new word joins. (At the defaults, 480 s leave room for 10: n05…n09.)
  it('reopening a deck with 10 reviews due: they join, and no new word does', async () => {
    const built = todayRecord(reviewKeys(50), firstNew(5));
    const french = choiceReviews(10, 'f', FR);
    await seed([...choiceReviews(50), ...UNSEEN, ...french], [SLOW_DAY, built]);
    await seedLog(SLOW_LOG);
    const result = await pauseChanged(NOW, [FR], [], GOAL_15, []);
    if (!result.ok || !result.day) throw new Error(result.ok ? 'no record' : result.message);
    const all = [...reviewKeys(50), ...french.map((card) => card.key)];
    expect([...result.day.reviews].sort()).toEqual(all.sort());
    expect(result.day.newCards).toEqual(firstNew(5));
    expect((await storedToday())?.newCards).toEqual(firstNew(5));
  });
});
