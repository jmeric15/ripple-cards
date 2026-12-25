import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openCardsOf } from '../cards/reverse';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { aheadCards, isAhead, withNewCap } from './rounds';

// Acceptance, 16.3 plan.md (v3) Step 1: isAhead(day, card) and aheadCards(day, cards) in rounds.ts,
// and withNewCap's untick check.
// Design :74 "**Review ahead** (tomorrow's cards now; counts, so tomorrow is lighter)".
// Milestone plan :161-163 "cards due before tomorrow ends that aren't in today's lists or
// `day.answered` (a miss today is due tomorrow and must not be rated twice)".
// plan.md Step 1: ahead = a schedule due from the start of `day` to the end of the day after
// (key arithmetic, so a clock change can't shift it), not in the day's lists (queue and extra
// rounds), not in `day.answered`; aheadCards also leaves archived cards out, soonest due first,
// ties by key. Held-back overdue cards are not ahead (r1 F5).
//
// Every instant below is a literal worked out by hand for Europe/London, with its local time:
// BST is UTC+1 (2026-03-29 01:00 UTC to 2026-10-25 01:00 UTC), GMT is UTC+0.
const DAY = '2026-07-14'; // BST: the window is 07-14 00:00 BST (07-13 23:00 UTC) to 07-16 00:00 BST
const OLD = Date.UTC(2026, 0, 1);

const card = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const schedule = (due: number): Schedule => ({
  ...{ due, lastReview: OLD, stability: 3, difficulty: 5, reps: 2, lapses: 0 },
});
const dueAt = (key: string, due: number, extra: Partial<StoredCard> = {}): StoredCard =>
  card(key, { schedule: schedule(due), ...extra });
// A day whose lists hold another card only, nothing answered: the window alone decides.
const dayOf = (day: string): DayRecord => ({
  ...{ day, reviews: ['listed'], newCards: [], answered: {} },
});
const keysOf = (cards: StoredCard[]) => cards.map((c) => c.key);

// todayActions.test.ts convention: pin the zone and assert it first.
beforeEach(() => {
  vi.stubEnv('TZ', 'Europe/London');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Europe/London');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('isAhead: the window, from the start of the day to the end of the day after (plan Step 1)', () => {
  // plan.md tests list "Window ... literal epoch boundaries, never recomputed the way the code does"
  it.each([
    // r2 F3: the lower bound is inclusive, the complement of heldBack's `< dayStart`
    ['due exactly at the start of the day (07-14 00:00 BST)', 'in', Date.UTC(2026, 6, 13, 23, 0)],
    // design :74 "tomorrow's cards"; plan A6 a card due today but not in the lists qualifies
    ['due later today, not in the lists (07-14 18:00 BST)', 'in', Date.UTC(2026, 6, 14, 17, 0)],
    // milestone plan :161 "cards due before tomorrow ends"
    ['due tomorrow (07-15 09:00 BST)', 'in', Date.UTC(2026, 6, 15, 8, 0)],
    [
      'due at the last ms of tomorrow (07-15 23:59:59.999 BST)',
      'in',
      Date.UTC(2026, 6, 15, 22, 59, 59, 999),
    ],
    ['due at the instant tomorrow ends (07-16 00:00 BST)', 'out', Date.UTC(2026, 6, 15, 23, 0)],
    ['due the day after tomorrow (07-16 09:00 BST)', 'out', Date.UTC(2026, 6, 16, 8, 0)],
    // r1 F5: overdue cards held back by catch-up (due before the day began) are not ahead
    ['due before the day began, held back (07-13 09:00 BST)', 'out', Date.UTC(2026, 6, 13, 8, 0)],
    [
      'due 1 ms before the day began (07-13 23:59:59.999 BST)',
      'out',
      Date.UTC(2026, 6, 13, 22, 59, 59, 999),
    ],
  ])('%s → %s', (_, want, due) => {
    expect(isAhead(dayOf(DAY), dueAt('c', due))).toBe(want === 'in');
  });

  // plan.md tests list "the same on a day whose next day crosses a clock change (e.g.
  // Europe/London 2026-03-28 → a card due 03-30 00:30 is out; 2026-10-24 → one due 10-25 23:30
  // is in)"; Step 1 "key arithmetic, so a clock change can't shift it". 48 hours after the day's
  // start would end 03-28's window at 03-30 01:00 BST and 10-24's at 10-25 23:00 GMT.
  it.each([
    // 2026-03-28 (GMT); the clocks go forward on 03-29: the window is 47 hours long
    ['2026-03-28', 'at its start (03-28 00:00 GMT)', 'in', Date.UTC(2026, 2, 28, 0, 0)],
    ['2026-03-28', 'before its start (03-27 23:30 GMT)', 'out', Date.UTC(2026, 2, 27, 23, 30)],
    ['2026-03-28', 'late tomorrow (03-29 23:30 BST)', 'in', Date.UTC(2026, 2, 29, 22, 30)],
    ['2026-03-28', 'just past tomorrow (03-30 00:30 BST)', 'out', Date.UTC(2026, 2, 29, 23, 30)],
    // 2026-10-24 (BST); the clocks go back on 10-25: the window is 49 hours long
    ['2026-10-24', 'at its start (10-24 00:00 BST)', 'in', Date.UTC(2026, 9, 23, 23, 0)],
    ['2026-10-24', 'before its start (10-23 23:30 BST)', 'out', Date.UTC(2026, 9, 23, 22, 30)],
    ['2026-10-24', 'late tomorrow (10-25 23:30 GMT)', 'in', Date.UTC(2026, 9, 25, 23, 30)],
    ['2026-10-24', 'as tomorrow ends (10-26 00:00 GMT)', 'out', Date.UTC(2026, 9, 26, 0, 0)],
  ])('on %s, a card due %s → %s', (day, _, want, due) => {
    expect(isAhead(dayOf(day), dueAt('c', due))).toBe(want === 'in');
  });
});

describe('aheadCards: which cards Review ahead can take (plan Step 1)', () => {
  const TOMORROW_9 = Date.UTC(2026, 6, 15, 8, 0); // 07-15 09:00 BST
  const MISSED_DUE = Date.UTC(2026, 6, 15, 19, 0); // 07-15 20:00 BST: a miss at 20:00 today
  // Today's lists: a review (answered with a miss, or not yet), a new word answered with a miss,
  // and a Keep going round (one answered, one not). Plus a card answered ahead earlier today.
  const TODAY: DayRecord = {
    ...{ day: DAY, reviews: ['listed-open', 'listed-missed'], newCards: ['met-missed'] },
    extraRounds: [['extra-missed', 'extra-open']],
    answered: {
      'listed-missed': 'wrong',
      'met-missed': 'wrong',
      'extra-missed': 'wrong',
      'answered-ahead': 'wrong',
    },
  };
  const CONTROL = dueAt('control', TOMORROW_9);

  // Each card below is due inside the window (or is new), so only the named rule leaves it out.
  it.each([
    // plan Step 1 "'Not in the lists' keeps today's own cards (answered or not) out"
    ['in the queue, not answered yet', dueAt('listed-open', Date.UTC(2026, 6, 14, 17, 0))],
    // milestone plan :162 "a miss today is due tomorrow and must not be rated twice"
    ['in the queue, missed today (due tomorrow)', dueAt('listed-missed', MISSED_DUE)],
    ["in today's new words, missed today (due tomorrow)", dueAt('met-missed', MISSED_DUE)],
    ['in an extra round, missed today (due tomorrow)', dueAt('extra-missed', MISSED_DUE)],
    ['in an extra round, not answered yet', dueAt('extra-open', TOMORROW_9)],
    // plan Step 1 "'not answered' keeps a card answered ahead today out"
    ['answered ahead earlier today (due tomorrow)', dueAt('answered-ahead', MISSED_DUE)],
    // plan Step 1 "has a schedule": a new card has none
    ['new (no schedule)', card('unmet')],
    // plan Step 1 "leaves archived cards out" (the offer's check alone, r2 F1)
    ['archived', dueAt('shelved', TOMORROW_9, { archived: true })],
    // r1 F5 held back; and past the window
    ['overdue, held back (07-13 09:00 BST)', dueAt('overdue', Date.UTC(2026, 6, 13, 8, 0))],
    ['due the day after tomorrow (07-16 09:00 BST)', dueAt('far', Date.UTC(2026, 6, 16, 8, 0))],
  ])('leaves out a card %s', (_, excluded) => {
    expect(keysOf(aheadCards(TODAY, [excluded, CONTROL]))).toEqual(['control']);
  });

  // plan Step 1 "soonest due first, ties by key (`byKey`)"; milestone plan 16.4 "soonest first".
  // Key order (aa, jj, kk, mm, zz) and the input order both differ from the expected order.
  it('orders them soonest due first, ties by key', () => {
    const cards = [
      dueAt('kk', Date.UTC(2026, 6, 15, 11, 0)), // 07-15 12:00 BST
      dueAt('aa', Date.UTC(2026, 6, 15, 20, 0)), // 07-15 21:00 BST
      dueAt('mm', TOMORROW_9), // 07-15 09:00 BST
      dueAt('zz', Date.UTC(2026, 6, 14, 17, 0)), // 07-14 18:00 BST (later today)
      dueAt('jj', Date.UTC(2026, 6, 15, 11, 0)), // 07-15 12:00 BST
    ];
    expect(keysOf(aheadCards(TODAY, cards))).toEqual(['zz', 'mm', 'jj', 'kk', 'aa']);
  });

  // plan Step 1 "the open cards: paused decks out, reverses of back-to-front decks in, as every
  // Today reader passes"; milestone plan 16.4 "Both directions". The word is due 07-20, its
  // back-to-front card tomorrow: only the reverse is ahead.
  it('takes a back-to-front card on its own (reverse) due date', () => {
    const word = card('id:1', {
      ...{ id: '1', front: 'perro', back: 'dog', deck: 'Spanish' },
      schedule: schedule(Date.UTC(2026, 6, 20, 8, 0)), // 07-20 09:00 BST
      reverse: { schedule: schedule(TOMORROW_9), best: 2 },
    });
    const open = openCardsOf([word], [], ['Spanish']);
    expect(keysOf(aheadCards(TODAY, open))).toEqual(['rev:id:1']);
  });
});

describe('withNewCap after ahead answers (plan Step 1, r1 F2)', () => {
  // plan Step 1: withNewCap's "a day ticked with nothing answered" check counts only answers to
  // the day's lists, so ahead answers on a nothing-to-do day don't keep a tick its new words
  // should undo. Import order: w1 (1), w2 (2), w3 (3).
  const AFTER_AHEAD = Date.UTC(2026, 6, 23, 19, 0); // 07-23 20:00 BST: due after the ahead answer
  const DECK = [
    dueAt('ahead', AFTER_AHEAD),
    card('w1', { createdAt: 1 }),
    card('w2', { createdAt: 2 }),
    card('w3', { createdAt: 3 }),
  ];

  it('a nothing-to-do ticked day with only ahead answers takes the new words and is unticked', () => {
    const empty: DayRecord = {
      ...{ day: DAY, reviews: [], newCards: [] },
      ...{ answered: { ahead: 'right' }, complete: true },
    };
    expect(withNewCap(empty, DECK, 2)).toEqual({
      ...{ day: DAY, reviews: [], newCards: ['w1', 'w2'] },
      answered: { ahead: 'right' },
    });
  });

  // Control (new-cap.acceptance "a finished day whose cards were archived since takes the words and
  // stays complete"): an answer to the day's own list still keeps the tick it earned, ahead
  // answers or not.
  it('a ticked day with a list answer (its card archived since) keeps its tick', () => {
    const done: DayRecord = {
      ...{ day: DAY, reviews: ['old'], newCards: [] },
      ...{ answered: { old: 'right', ahead: 'right' }, complete: true },
    };
    const cards = [...DECK, dueAt('old', AFTER_AHEAD, { archived: true })];
    expect(withNewCap(done, cards, 2)).toEqual({ ...done, newCards: ['w1', 'w2'] });
  });
});
