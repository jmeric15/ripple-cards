import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextSchedule, type Outcome, type Schedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard, type WrongPick } from '../storage/db';
import {
  addNewToday,
  recordAheadAnswer,
  recordAnswer,
  undoAnswer,
  type AnswerResult,
} from './todayActions';

// Acceptance, 16.3 plan.md (v3) Step 2: recordAheadAnswer(dayKey, key, outcome, now, picked?,
// paused?, reverseDecks?) in todayActions.ts, and recordAnswer's answered-before-guard order.
// Milestone plan :161-163 "A save route for cards due before tomorrow ends that aren't in today's
// lists or `day.answered` (a miss today is due tomorrow and must not be rated twice): schedule,
// best, log and `day.answered`, outside the lists. No format change."
// Design :74 "**Review ahead** (tomorrow's cards now; counts, so tomorrow is lighter)"; milestone
// plan 16.4 "the day stays ticked".
// plan.md Step 2 order: no record → refuse; re-keyed or reverse no longer offered → ok, nothing
// written; already in `answered` → ok, nothing written; then the guard (isAhead) → refuse naming
// key and day. Only the guard differs from recordAnswer (r1 F3), so the writes, rise and undo
// token are recordAnswer's.
//
// Europe/London, literal instants with their local time (BST = UTC+1 in July).
const DAY_KEY = '2026-07-14'; // window: 07-14 00:00 BST to 07-16 00:00 BST
const NOW = Date.UTC(2026, 6, 14, 19, 0); // 07-14 20:00 BST
const PAST_MIDNIGHT = Date.UTC(2026, 6, 14, 23, 5); // 07-15 00:05 BST: a tab left open
const OLD = Date.UTC(2026, 0, 1);

const card = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const sched = (due: number, lastReview = OLD): Schedule => ({
  ...{ due, lastReview, stability: 3, difficulty: 5, reps: 2, lapses: 0 },
});
// Due tomorrow 07-15 09:00 BST, last answered 07-12 09:00 BST (a 3-day gap: level 3).
const AHEAD_SCHEDULE = sched(Date.UTC(2026, 6, 15, 8, 0), Date.UTC(2026, 6, 12, 8, 0));
const AHEAD = card('ahead', { schedule: AHEAD_SCHEDULE, best: 3 });
// Today's lists: a review due 07-14 08:00 BST (inside the window) and a new word.
const LISTED = card('listed', { schedule: sched(Date.UTC(2026, 6, 14, 7, 0)) });
const MET = card('met');
const FAR = card('far', { schedule: sched(Date.UTC(2026, 6, 16, 8, 0)) }); // 07-16 09:00 BST
const OVERDUE = card('overdue', { schedule: sched(Date.UTC(2026, 6, 13, 8, 0)) }); // 07-13 09:00
const UNMET = card('unmet', { createdAt: 2 }); // a new word today hasn't taken
// A word of a back-to-front deck: its forward card due 07-20, its reverse due tomorrow 09:00.
const REV_SCHEDULE = sched(Date.UTC(2026, 6, 15, 8, 0), Date.UTC(2026, 6, 13, 8, 0));
const WORD = card('id:1', {
  ...{ id: '1', front: 'perro', back: 'dog', deck: 'Spanish', best: 3 },
  schedule: sched(Date.UTC(2026, 6, 20, 8, 0)),
  reverse: { schedule: REV_SCHEDULE, best: 2 },
});
const LISTED_DECKS = ['Spanish'];
const DECK = [AHEAD, LISTED, MET, FAR, OVERDUE, UNMET, WORD];

// Not finished: neither list card is answered.
const OPEN: DayRecord = { day: DAY_KEY, reviews: ['listed'], newCards: ['met'], answered: {} };
// Finished and ticked.
const DONE: DayRecord = { ...OPEN, answered: { listed: 'right', met: 'right' }, complete: true };

const seed = async (cards: StoredCard[], days: DayRecord[]) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  for (const d of days) await db.put('days', d);
};
// Read through a second connection, as todayActions.test.ts does.
const stored = async () => {
  const db = await openRippleDb();
  const [cards, days, log] = await Promise.all(
    (['cards', 'days', 'reviewLog'] as const).map((store) => db.getAll(store)),
  );
  db.close();
  return { cards: cards as StoredCard[], days: days as DayRecord[], log };
};
const cardIn = async (key: string) => (await stored()).cards.find((c) => c.key === key);
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
const ahead = (key: string, outcome: Outcome = 'right', now = NOW, picked?: WrongPick) =>
  recordAheadAnswer(DAY_KEY, key, outcome, now, picked, [], LISTED_DECKS);
/** Asserts `save` refuses, naming `key` and `day`, and writes nothing. */
const refuses = async (save: () => Promise<AnswerResult>, key: string, day = DAY_KEY) => {
  const before = await stored();
  const result = await save();
  expect(result).toMatchObject({ ok: false, message: expect.stringContaining(key) });
  expect(!result.ok && result.message).toContain(day);
  expect(await stored()).toEqual(before);
};
/** Asserts `save` is ok and writes nothing. */
const writesNothing = async (save: () => Promise<AnswerResult>) => {
  const before = await stored();
  expect(await save()).toMatchObject({ ok: true });
  expect(await stored()).toEqual(before);
};

beforeEach(() => {
  vi.stubEnv('TZ', 'Europe/London');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Europe/London');
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', undefined); // the default settings, whatever the host stores
});
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('recordAheadAnswer saves outside the lists (plan Step 2)', () => {
  // milestone plan :162 "schedule, best, log and `day.answered`, outside the lists"; Step 2 "the
  // writes, the rise and the undo token are what an ahead answer needs". Best levels were found by
  // probing nextSchedule in a scratch copy (as recordAnswer-best.acceptance did): AHEAD answered
  // right at NOW gets a 9-day gap (level 4), so best 3 → 4 and a rise; a wrong answer keeps best 3
  // ("a wrong answer never raises it", recordAnswer-best.acceptance). 13.3: `picked` goes into
  // the log entry only when given.
  it.each([
    { outcome: 'right' as const, picked: undefined, best: 4, rise: { from: 3, to: 4 } },
    { outcome: 'wrong' as const, picked: { side: 'back' as const, text: 'cat' }, best: 3 },
  ])(
    'writes schedule, best, log and answered: $outcome',
    async ({ outcome, picked, best, rise }) => {
      await seed(DECK, [OPEN]);
      const result = await ahead('ahead', outcome, NOW, picked);
      const schedule = nextSchedule(AHEAD_SCHEDULE, outcome, NOW);
      const want: DayRecord = { ...OPEN, answered: { ahead: outcome } };
      expect(result).toMatchObject({ ok: true, day: want });
      expect(result.ok && result.rise).toEqual(rise && { word: 'ahead', ...rise });
      const saved = await cardIn('ahead');
      expect(saved?.schedule).toEqual(schedule);
      expect([saved?.schedule?.reps, saved?.schedule?.lastReview]).toEqual([3, NOW]);
      expect(saved?.best).toBe(best);
      const { days, log } = await stored();
      expect(log).toEqual([
        {
          ...{ cardKey: 'ahead', day: DAY_KEY, at: NOW, outcome, due: schedule.due },
          ...(picked && { picked }),
        },
      ]);
      expect(days).toEqual([want]);
    },
  );

  // plan tests list "the lists and `complete` unchanged (a complete day stays complete; an
  // incomplete one stays incomplete)"; milestone plan 16.4 "the day stays ticked". 'alreadyKnown'
  // with a new word waiting (unmet): Step 2 "withKnownReplaced returns the day unless the key is a
  // new word or in an extra round", so no word joins the lists.
  it.each([
    { name: 'an unfinished day stays unfinished', day: OPEN, outcome: 'right' as const },
    { name: 'a ticked day stays ticked', day: DONE, outcome: 'right' as const },
    {
      name: 'a "knew it already" answer adds no new word',
      day: OPEN,
      outcome: 'alreadyKnown' as const,
    },
  ])('leaves the lists and the tick as they were: $name', async ({ day, outcome }) => {
    await seed(DECK, [day]);
    expect(await ahead('ahead', outcome)).toMatchObject({ ok: true });
    expect((await stored()).days).toStrictEqual([
      { ...day, answered: { ...day.answered, ahead: outcome } },
    ]);
  });

  // plan Step 2 r1 F1: "already in `answered` → ok, nothing written ... before the guard, so a
  // second tab answering the same ahead card moves on instead of being stuck on a refusal (an
  // answered ahead card has a later due and would fail the window)". A right answer moves AHEAD
  // to 07-23 (out of the window); a miss leaves it due tomorrow 20:00 (still inside).
  it.each(['right', 'wrong'] as const)(
    'a second answer to the same card (first %s) is ok and writes nothing',
    async (first) => {
      await seed(DECK, [OPEN]);
      expect(await ahead('ahead', first)).toMatchObject({ ok: true });
      await writesNothing(() => ahead('ahead', 'right', NOW + 60_000));
    },
  );

  // plan tests list (r2 F2) "an unanswered card in the lists refuses, an answered one → ok,
  // nothing written"; Step 2 "the guard → refuse with the key and day named"
  it('an unanswered card in the lists (due inside the window) refuses, naming key and day', async () => {
    await seed(DECK, [OPEN]);
    await refuses(() => ahead('listed'), 'listed');
  });
  it('an answered card in the lists is ok and writes nothing', async () => {
    await seed(DECK, [{ ...OPEN, answered: { listed: 'wrong' } }]);
    await writesNothing(() => ahead('listed'));
  });

  // plan tests list (r2 F1) "an archived card that is otherwise ahead saves": a mid-round archive
  // in another tab doesn't leave the round stuck on a refusal
  it('an archived card that is otherwise ahead saves', async () => {
    await seed([...DECK, { ...AHEAD, archived: true }], [OPEN]);
    expect(await ahead('ahead')).toMatchObject({ ok: true, day: { answered: { ahead: 'right' } } });
    const { log } = await stored();
    expect(log).toMatchObject([{ cardKey: 'ahead', day: DAY_KEY }]);
    expect((await cardIn('ahead'))?.schedule?.lastReview).toBe(NOW);
  });

  // plan Step 2 "No paused-deck check at the save (recordAnswer has none; the offer takes open
  // cards)": a deck paused in another tab mid-round still saves. The list cards stay in the default
  // deck, so the day stays unfinished.
  it('a card of a paused deck that is otherwise ahead saves', async () => {
    await seed([...DECK, { ...AHEAD, deck: 'Russian' }], [OPEN]);
    const result = await recordAheadAnswer(DAY_KEY, 'ahead', 'right', NOW, undefined, ['Russian']);
    expect(result).toMatchObject({ ok: true, day: { ...OPEN, answered: { ahead: 'right' } } });
    expect((await stored()).log).toMatchObject([{ cardKey: 'ahead', day: DAY_KEY }]);
  });

  // plan tests list "not ahead (due the day after) refuses"; Step 1: held-back overdue cards
  // (r1 F5) and new cards (no schedule) are not ahead either
  it.each([
    ['due the day after tomorrow', 'far'],
    ['overdue, held back by catch-up', 'overdue'],
    ['new, not in the lists', 'unmet'],
  ])('a card %s refuses, naming key and day', async (_, key) => {
    await seed(DECK, [OPEN]);
    await refuses(() => ahead(key), key);
  });

  // plan Step 2 "no record → refuse" (first in the order)
  it('refuses with no day record, writing nothing', async () => {
    await seed(DECK, []);
    const before = await stored();
    expect(await ahead('ahead')).toMatchObject({ ok: false, message: expect.any(String) });
    expect(await stored()).toEqual(before);
  });

  // plan tests list "the window comes from `dayKey`, not `now` (save to day D at 00:05 on D+1 a
  // card due 09:00 on D+2 → refused)". FAR is due 07-16 09:00 BST: outside 07-14's window, inside
  // 07-15's. r1 F6: a day key that isn't today saves to that day, as recordAnswer does.
  it("past midnight, a card due 09:00 the day after next refuses: the window is the day key's", async () => {
    await seed(DECK, [OPEN]);
    await refuses(() => ahead('far', 'right', PAST_MIDNIGHT), 'far');
  });
  it("past midnight, a card due tomorrow 09:00 still saves to the day key's record", async () => {
    await seed(DECK, [OPEN]);
    expect(await ahead('ahead', 'right', PAST_MIDNIGHT)).toMatchObject({ ok: true });
    const { days, log } = await stored();
    expect(days).toEqual([{ ...OPEN, answered: { ahead: 'right' } }]);
    expect(log).toMatchObject([{ cardKey: 'ahead', day: DAY_KEY, at: PAST_MIDNIGHT }]);
  });

  // plan tests list "a reverse card of a back-to-front deck saves on the word's reverse progress";
  // recordAnswer's doc: no rise for a reverse card (levels are the word's)
  it("a back-to-front card saves on the word's reverse progress", async () => {
    await seed(DECK, [OPEN]);
    const result = await ahead('rev:id:1');
    expect(result).toMatchObject({ ok: true, day: { answered: { 'rev:id:1': 'right' } } });
    expect(result.ok && result.rise).toBeUndefined();
    const word = await cardIn('id:1');
    expect(word?.schedule).toEqual(WORD.schedule);
    expect(word?.best).toBe(3);
    expect(word?.reverse?.schedule).toEqual(nextSchedule(REV_SCHEDULE, 'right', NOW));
    const { cards, log } = await stored();
    expect(cards.some((c) => c.key === 'rev:id:1')).toBe(false);
    expect(log).toMatchObject([{ cardKey: 'rev:id:1', day: DAY_KEY, at: NOW }]);
  });

  // plan Step 2 "a card re-keyed since or a reverse no longer offered → ok, nothing written
  // (:222-223, as now)"; recordAnswer returns the stored day then
  it.each([
    ['a back-to-front card no longer offered (its deck unlisted)', 'rev:id:1'],
    ['a card re-keyed since (no longer stored)', 'gone'],
  ])('%s is ok and writes nothing', async (_, key) => {
    await seed(DECK, [OPEN]);
    const before = await stored();
    const result = await recordAheadAnswer(DAY_KEY, key, 'right', NOW, undefined, [], []);
    expect(result).toMatchObject({ ok: true, day: OPEN });
    expect(await stored()).toEqual(before);
  });

  // plan Step 2 "So 16.4's round, level chip and Undo work unchanged (undoAnswer needs only
  // `answered`, the log entry and the card)"; tests list "the undo token undoes it (undoAnswer),
  // leaving the day as before"
  it.each([
    ['an unfinished day', OPEN],
    ['a ticked day', DONE],
  ])('its undo token takes it back on %s: day, card and log as before', async (_, day) => {
    await seed(DECK, [day]);
    const before = await stored();
    const result = await ahead('ahead', 'wrong');
    if (!result.ok || !result.undo) throw new Error(`no undo token: ${JSON.stringify(result)}`);
    expect(await undoAnswer(result.undo)).toStrictEqual({ ok: true, day });
    expect(await stored()).toStrictEqual(before);
  });
});

describe('recordAnswer reads an ahead answer as answered (plan Step 2)', () => {
  // plan Step 2 "recordAnswer's behaviour is unchanged except that an ahead-answered key (never in
  // its lists) now reads as answered (ok) rather than refused"
  it('a key answered ahead is ok and writes nothing', async () => {
    await seed(DECK, [OPEN]);
    expect(await ahead('ahead')).toMatchObject({ ok: true });
    await writesNothing(() => recordAnswer(DAY_KEY, 'ahead', 'wrong', NOW + 60_000));
  });

  // Control: plan Step 2 "todayActions.test.ts:196-206 ('later', not in the queue, not answered)
  // still refuses"
  it('a key not in the lists and not answered still refuses, naming key and day', async () => {
    await seed(DECK, [OPEN]);
    await refuses(() => recordAnswer(DAY_KEY, 'ahead', 'right', NOW), 'ahead');
  });
});

describe('ahead answers on a nothing-to-do ticked day, then new words (plan Steps 1 and 2, r1 F2)', () => {
  // A day built with nothing due and no new word stored ticked; words imported later wait. Review
  // ahead keeps the tick (milestone plan 16.4 "the day stays ticked"); raising the goal then gives
  // the day the words (addNewToday → withNewCap), and they are its to do: the tick goes (plan
  // Step 1 "ahead answers on a nothing-to-do day don't keep a tick its new words should undo").
  // No reviews leave a 15-minute goal room for every one of the 3 words (todayActions.test.ts:
  // "no reviews leave room for 10").
  it('answering ahead keeps the tick; a goal raise then adds the words and unticks it', async () => {
    const words = ['w1', 'w2', 'w3'].map((key, i) => card(key, { createdAt: 10 + i }));
    const empty: DayRecord = {
      ...{ day: DAY_KEY, reviews: [], newCards: [], answered: {} },
      complete: true,
    };
    await seed([AHEAD, ...words], [empty]);
    expect(await ahead('ahead')).toMatchObject({ ok: true });
    expect((await stored()).days).toStrictEqual([{ ...empty, answered: { ahead: 'right' } }]);
    expect(await addNewToday({ minutes: 15 }, NOW, [], [])).toEqual({ ok: true });
    expect((await stored()).days).toEqual([
      { day: DAY_KEY, reviews: [], newCards: ['w1', 'w2', 'w3'], answered: { ahead: 'right' } },
    ]);
  });
});
