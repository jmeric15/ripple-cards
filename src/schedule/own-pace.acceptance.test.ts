import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Outcome } from './scheduler';
import type { ReviewGame } from './stage';
import type { DayRecord, ReviewEntry } from '../storage/db';
import { BREAK_SECONDS, ownPace, PACE_DAYS, PACE_MIN_GAPS } from './pace';

// Acceptance, 15.8 "Your own pace", plan v2 Step 1 (ownPace in src/schedule/pace.ts). Sources:
// - milestone plan ripple-m13-16-plan.md:148-152 (15.8): "Per stored game, the median gap between
//   consecutive logged answers in a day (gaps over 60 s are breaks), last 14 days, once there are
//   20; else defaults; new words keep the default (intros aren't logged). … Tests: synthetic logs
//   with breaks, too few answers, a day boundary. No stored data (D6)."
// - design ripple-m13-16-design.md:46-47: reviews' time "estimated per level (today's per-game
//   seconds; later from the user's own answer times)".
// - plan v2 Step 1 (plan.md:18-41): OwnPace, PACE_DAYS = 14, PACE_MIN_GAPS = 20, BREAK_SECONDS = 60;
//   ownPace(entries, days, today) items 1-5 (window today−14 … today−1; grouped by entry.day,
//   sorted by `at`; a gap credited to the later answer, over 60 s dropped, never across days;
//   counted only when the later answer's card has a stored game in its day's record, but every
//   answer starts the next gap; 20 gaps per game, the median, an even count's middle two averaged
//   with .5 up, whole seconds, at least 1; never throws); plan "Tests the acceptance agent should
//   cover" (plan.md:110-112).
// Every expected value is worked by hand below. Days: TODAY 2026-03-15, so the window is
// 2026-03-01 (today−14, in) … 2026-03-14 (yesterday); 2026-02-28 (today−15) and today are out.
// ownPace reads day keys and time differences only; TZ is pinned to UTC so a reader that grouped
// answers by their clock date (not the day they were saved to) would split at UTC midnight.
const TODAY = '2026-03-15';
const YESTERDAY = '2026-03-14';
const FIRST = '2026-03-01'; // today − 14: the window's first day
const BEFORE = '2026-02-28'; // today − 15: out (2026 is no leap year)

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
});
afterEach(() => vi.unstubAllEnvs());

/** Epoch ms of `time` (HH:MM:SS, UTC) on `day`. */
const clock = (day: string, time = '09:00:00') => Date.parse(`${day}T${time}Z`);
const keys = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
/**
 * One logged answer to each of `cardKeys`, saved to `day`, the first at `start` and each next one
 * `gapMs` later (or gapMs[i − 1] for the i-th).
 */
function answers(
  day: string,
  cardKeys: string[],
  gapMs: number | number[],
  start = clock(day),
  outcome: Outcome = 'right',
): ReviewEntry[] {
  let at = start;
  return cardKeys.map((cardKey, i) => {
    if (i > 0) at += typeof gapMs === 'number' ? gapMs : gapMs[i - 1];
    return { cardKey, day, at, outcome };
  });
}
/** A day record whose reviews are `cardKeys`, each stored as `game`, with `extra` fields. */
const record = (
  day: string,
  cardKeys: string[],
  game: ReviewGame = 'choice',
  extra: Partial<DayRecord> = {},
): DayRecord => ({
  ...{ day, reviews: cardKeys, newCards: [], answered: {} },
  games: Object.fromEntries(cardKeys.map((key) => [key, game])),
  ...extra,
});
/** n answers to n reviews stored as `game` on `day`, `gapMs` apart: n − 1 gaps. */
const steady = (day: string, n: number, gapMs: number, game: ReviewGame = 'choice') => {
  const cardKeys = keys(`${game}-${day}-`, n);
  return { log: answers(day, cardKeys, gapMs), day: record(day, cardKeys, game) };
};
/** Twenty gaps alternating `a`, `b` ms (ten of each), as 21 answers. */
const alternating = (a: number, b: number) => Array.from({ length: 20 }, (_, i) => (i % 2 ? b : a));

describe("the pace's constants (plan Step 1)", () => {
  // milestone plan :148-150 "gaps over 60 s are breaks, last 14 days, once there are 20"
  it('reads 14 days, needs 20 gaps a game, and drops gaps over 60 s', () => {
    expect([PACE_DAYS, PACE_MIN_GAPS, BREAK_SECONDS]).toEqual([14, 20, 60]);
  });
});

describe('ownPace: too few answers keep the defaults (plan Step 1)', () => {
  // milestone plan :149 "once there are 20; else defaults"; plan Step 1 item 5 "(19: none; 20: a
  // pace)". n answers 10 s apart on one day give n − 1 gaps.
  it.each<[number, number, Record<string, number>]>([
    [20, 19, {}],
    [21, 20, { choice: 10 }],
  ])('%i answers (%i gaps) of 10 s → %j', (n, _gaps, pace) => {
    const { log, day } = steady(YESTERDAY, n, 10_000);
    expect(ownPace(log, [day], TODAY)).toEqual(pace);
  });

  // plan Step 1 "a game that's absent keeps its default": nothing logged, no game measured
  it('an empty log → {} (every game keeps its default)', () => {
    expect(ownPace([], [], TODAY)).toEqual({});
  });

  // plan Step 1 item 5 "A game with at least PACE_MIN_GAPS gaps": each game counts its own. 21
  // choice answers (20 gaps) on one day, 20 typing answers (19 gaps) on another.
  it('each game needs its own 20: 20 choice gaps give a pace, 19 typing gaps none', () => {
    const choice = steady('2026-03-10', 21, 10_000, 'choice');
    const typing = steady('2026-03-11', 20, 30_000, 'typing');
    expect(ownPace([...choice.log, ...typing.log], [choice.day, typing.day], TODAY)).toEqual({
      choice: 10,
    });
  });

  // plan Step 1 items 1-2: the window's days count together (14 days, once there are 20). Two days
  // of 11 answers each give 10 + 10 = 20 gaps.
  it('gaps from different days of the window count together: 10 + 10 → a pace', () => {
    const a = steady('2026-03-03', 11, 10_000);
    const b = steady('2026-03-09', 11, 10_000);
    expect(ownPace([...a.log, ...b.log], [a.day, b.day], TODAY)).toEqual({ choice: 10 });
  });
});

describe('ownPace: a gap is credited to the later answer, by its stored game (plan Step 1)', () => {
  // milestone plan :148 "Per stored game"; plan Step 1 item 3 "credited to the later answer". c_i at
  // 23·i s, t_i 15 s after it, i = 0…20: each t_i follows c_i by 15 s (21 typing gaps), each c_i
  // (i ≥ 1) follows t_(i−1) by 8 s (20 choice gaps). Credited to the earlier answer they'd swap.
  it('alternating choice and typing reviews → { choice: 8, typing: 15 }', () => {
    const c = keys('c', 21);
    const t = keys('t', 21);
    const log = c.flatMap((key, i): ReviewEntry[] => [
      { cardKey: key, day: YESTERDAY, at: clock(YESTERDAY) + 23_000 * i, outcome: 'right' },
      {
        cardKey: t[i],
        day: YESTERDAY,
        at: clock(YESTERDAY) + 23_000 * i + 15_000,
        outcome: 'right',
      },
    ]);
    const day: DayRecord = {
      ...record(YESTERDAY, [...c, ...t]),
      games: { ...record(YESTERDAY, c, 'choice').games, ...record(YESTERDAY, t, 'typing').games },
    };
    expect(ownPace(log, [day], TODAY)).toEqual({ choice: 8, typing: 15 });
  });

  // plan Step 1 item 2 "each day sorted by `at`" (A4: restore re-adds in file order). The same
  // answers as above, listed newest first, give the same pace.
  it('reads each day in time order, whatever order the log lists them in', () => {
    const c = keys('c', 21);
    const t = keys('t', 21);
    const log = c.flatMap((key, i): ReviewEntry[] => [
      { cardKey: key, day: YESTERDAY, at: clock(YESTERDAY) + 23_000 * i, outcome: 'right' },
      {
        cardKey: t[i],
        day: YESTERDAY,
        at: clock(YESTERDAY) + 23_000 * i + 15_000,
        outcome: 'right',
      },
    ]);
    const day: DayRecord = {
      ...record(YESTERDAY, [...c, ...t]),
      games: { ...record(YESTERDAY, c, 'choice').games, ...record(YESTERDAY, t, 'typing').games },
    };
    expect(ownPace([...log].reverse(), [day], TODAY)).toEqual({ choice: 8, typing: 15 });
  });

  // plan Step 1 item 4 "its stored game is dayGames(day)[cardKey]": a day built before stored games
  // keeps a typing list (db.ts DayRecord.typing), which dayGames reads. 21 typing answers 15 s apart.
  it('reads a day built before stored games by its typing list → { typing: 15 }', () => {
    const t = keys('t', 21);
    const old: DayRecord = { day: YESTERDAY, reviews: t, newCards: [], typing: t, answered: {} };
    expect(ownPace(answers(YESTERDAY, t, 15_000), [old], TODAY)).toEqual({ typing: 15 });
  });
});

describe('ownPace: gaps over 60 s are breaks (plan Step 1)', () => {
  // milestone plan :149 "gaps over 60 s are breaks"; plan Step 1 item 3 "(60 s kept, 61 s
  // dropped)". 21 answers: 19 gaps of 10 s, then one of 60 s (20 gaps, median 10) or 61 s (19 gaps).
  it.each<[number, Record<string, number>]>([
    [60_000, { choice: 10 }],
    [61_000, {}],
  ])('19 gaps of 10 s and a last one of %i ms → %j', (last, pace) => {
    const cardKeys = keys('r', 21);
    const gaps = [...Array.from({ length: 19 }, () => 10_000), last];
    const log = answers(YESTERDAY, cardKeys, gaps);
    expect(ownPace(log, [record(YESTERDAY, cardKeys)], TODAY)).toEqual(pace);
  });

  // plan Step 1 item 3 "Each consecutive pair in a day gives a gap": the answer after a break starts
  // the next gap. 11 answers 10 s apart (10 gaps), a 300 s break, then 11 more 10 s apart: the
  // first after the break has the dropped gap, the next 10 count → 20. (Measured from the answer
  // before the break, the next gap would be 310 s, a break too: 19.)
  it('the answer after a break starts the next gap: 10 + 10 gaps either side of a 300 s break', () => {
    const cardKeys = keys('r', 22);
    const gaps = [
      ...Array.from({ length: 10 }, () => 10_000),
      300_000,
      ...Array.from({ length: 10 }, () => 10_000),
    ];
    const log = answers(YESTERDAY, cardKeys, gaps);
    expect(ownPace(log, [record(YESTERDAY, cardKeys)], TODAY)).toEqual({ choice: 10 });
  });
});

describe('ownPace: the median, in whole seconds (plan Step 1)', () => {
  // milestone plan :148 "the median gap"; plan Step 1 item 5 "the median (an even count: the mean
  // of the middle two, .5 rounds up), rounded to whole seconds, at least 1 (a 0 s gap → 1)".
  it.each<[string, number[], number]>([
    // 21 gaps: ten of 6 s, ten of 30 s, one of 9 s → the 11th of 21 is 9
    [
      'an odd count: ten of 6 s, ten of 30 s and one of 9 s → 9',
      [...alternating(6_000, 30_000), 9_000],
      9,
    ],
    // 20 gaps: ten of 7 s and ten of 8 s → (7 + 8) / 2 = 7.5 → 8
    ['an even count: ten of 7 s, ten of 8 s → 7.5 → 8', alternating(7_000, 8_000), 8],
    // 20 gaps: ten of 5 s and ten of 60 s (kept) → 32.5 → 33
    ['an even count: ten of 5 s, ten of 60 s → 32.5 → 33', alternating(5_000, 60_000), 33],
    // 20 gaps: ten of 6 s and ten of 10 s → 8 exactly
    ['an even count: ten of 6 s, ten of 10 s → 8', alternating(6_000, 10_000), 8],
    ['20 gaps of 7.4 s → 7', Array.from({ length: 20 }, () => 7_400), 7],
    ['20 gaps of 7.6 s → 8', Array.from({ length: 20 }, () => 7_600), 8],
    // plan Step 1 "a 0 s gap → 1": answers saved in the same millisecond
    ['20 gaps of 0 s → at least 1', Array.from({ length: 20 }, () => 0), 1],
    ['20 gaps of 0.3 s (0 when rounded) → at least 1', Array.from({ length: 20 }, () => 300), 1],
  ])('%s', (_, gaps, seconds) => {
    const cardKeys = keys('r', gaps.length + 1);
    const log = answers(YESTERDAY, cardKeys, gaps);
    expect(ownPace(log, [record(YESTERDAY, cardKeys)], TODAY)).toEqual({ choice: seconds });
  });

  // plan Step 1 "whole seconds" and its 15.3 F1 note (sums of review seconds stay whole): 10.1 s
  // gaps give 10, an integer (pace-goal.acceptance pins the sum it keeps whole).
  it('stores whole seconds: 20 gaps of 10.1 s → 10', () => {
    const { log, day } = steady(YESTERDAY, 21, 10_100);
    const pace = ownPace(log, [day], TODAY);
    expect(pace).toEqual({ choice: 10 });
    expect(Number.isInteger(pace.choice)).toBe(true);
  });
});

describe('ownPace: the last 14 days, never across a day boundary (plan Step 1)', () => {
  // milestone plan :149-150 "last 14 days"; plan Step 1 item 1 "today−14 in; today−15 and today
  // out" (today is left out so one pace serves the whole day). 21 answers 10 s apart on one day.
  it.each<[string, string, Record<string, number>]>([
    ['today − 14 (the first day in)', FIRST, { choice: 10 }],
    ['yesterday', YESTERDAY, { choice: 10 }],
    ['today − 15', BEFORE, {}],
    ['today', TODAY, {}],
  ])('20 gaps on %s (%s) → %j', (_, date, pace) => {
    const { log, day } = steady(date, 21, 10_000);
    expect(ownPace(log, [day], TODAY)).toEqual(pace);
  });

  // milestone plan :148 "consecutive logged answers in a day"; plan Step 1 item 3 "Pairs never
  // cross days". 2026-03-12 has 10 answers 10 s apart ending at 23:59:50 (9 gaps); 2026-03-13 has
  // n answers 10 s apart from 00:00:00 (n − 1 gaps). The pair across midnight is 10 s apart but
  // isn't a gap: 9 + 10 = 19 → none; 9 + 11 = 20 → a pace.
  it.each<[number, Record<string, number>]>([
    [11, {}],
    [12, { choice: 10 }],
  ])("the pair across midnight isn't a gap: 10 answers before, %i after → %j", (n, pace) => {
    const before = keys('a', 10);
    const after = keys('b', n);
    const log = [
      ...answers('2026-03-12', before, 10_000, clock('2026-03-12', '23:58:20')),
      ...answers('2026-03-13', after, 10_000, clock('2026-03-13', '00:00:00')),
    ];
    const days = [record('2026-03-12', before), record('2026-03-13', after)];
    expect(ownPace(log, days, TODAY)).toEqual(pace);
  });

  // plan Step 1 item 2 "Entries grouped by `entry.day`" and Step 3 (r1 F5) "`day` can lag (a round
  // open across midnight)": 21 answers saved to yesterday, the last 11 after midnight by the clock
  // (from 23:58:20, 10 s apart: the 11th is at 00:00:00 on today's date). All 20 gaps count.
  it("groups answers by the day they were saved to: yesterday's round running past midnight → { choice: 10 }", () => {
    const cardKeys = keys('r', 21);
    const log = answers(YESTERDAY, cardKeys, 10_000, clock(YESTERDAY, '23:58:20'));
    expect(new Date(log[20].at).toISOString().slice(0, 10)).toBe(TODAY);
    expect(ownPace(log, [record(YESTERDAY, cardKeys)], TODAY)).toEqual({ choice: 10 });
  });
});

describe('ownPace: only reviews with a stored game count (plan Step 1)', () => {
  // milestone plan :150 "new words keep the default (intros aren't logged)"; plan Step 1 item 4
  // "no stored game (new words, Keep going words, Test it first): not counted, but the answer's
  // time still starts the next gap". The other words are o0…, in newCards or a Keep going round.
  const kinds: [string, (others: string[]) => Partial<DayRecord>, Outcome][] = [
    ['a new word', (others) => ({ newCards: others }), 'right'],
    ['a new word known in Test it first', (others) => ({ newCards: others }), 'alreadyKnown'],
    ['a Keep going word', (others) => ({ extraRounds: [others] }), 'right'],
  ];

  // r0 o0 r1 o1 … o9 r10, 10 s apart: 20 pairs, but only the 10 ending on a review count → none.
  // (Counted as choice, the others' 10 gaps would make 20.)
  it.each(kinds)(
    "%s between reviews: its gaps don't count (10 of 20 → no pace)",
    (_, list, outcome) => {
      const reviews = keys('r', 11);
      const others = keys('o', 10);
      const order = reviews.flatMap((key, i) => (i < 10 ? [key, others[i]] : [key]));
      const log = answers(YESTERDAY, order, 10_000).map((entry) =>
        entry.cardKey.startsWith('o') ? { ...entry, outcome } : entry,
      );
      const day = record(YESTERDAY, reviews, 'choice', list(others));
      expect(ownPace(log, [day], TODAY)).toEqual({});
    },
  );

  // r_i, then o_i 3 s later, then r_(i+1) 7 s after o_i (i = 0…19): each review's gap runs from the
  // word before it, 7 s (20 gaps). Dropping the others first would make them 10 s; counting them
  // as choice would add twenty 3 s gaps (median 5).
  it.each(kinds)(
    '%s still starts the next gap: reviews 7 s after it → { choice: 7 }',
    (_, list, outcome) => {
      const reviews = keys('r', 21);
      const others = keys('o', 20);
      const order = reviews.flatMap((key, i) => (i < 20 ? [key, others[i]] : [key]));
      const gaps = Array.from({ length: order.length - 1 }, (__, i) => (i % 2 ? 7_000 : 3_000));
      const log = answers(YESTERDAY, order, gaps).map((entry) =>
        entry.cardKey.startsWith('o') ? { ...entry, outcome } : entry,
      );
      const day = record(YESTERDAY, reviews, 'choice', list(others));
      expect(ownPace(log, [day], TODAY)).toEqual({ choice: 7 });
    },
  );

  // plan Step 1 item 4 (r1 F4) "No record (a restored or edited backup: format.ts doesn't tie the log
  // to days) …: not counted … ownPace never throws". 21 answers on a day with no record.
  it('answers on a day with no record: not counted, and no throw', () => {
    const log = answers(YESTERDAY, keys('r', 21), 10_000);
    expect(() => ownPace(log, [], TODAY)).not.toThrow();
    expect(ownPace(log, [], TODAY)).toEqual({});
  });

  // The same rule beside a day that has its record: 2026-03-10's 20 gaps of 10 s count; 2026-03-11's
  // 20 gaps of 50 s (no record) don't. (Counted as choice they'd make the median 30.)
  it("a day without a record doesn't change another day's pace", () => {
    const kept = steady('2026-03-10', 21, 10_000);
    const lost = answers('2026-03-11', keys('x', 21), 50_000);
    expect(ownPace([...kept.log, ...lost], [kept.day], TODAY)).toEqual({ choice: 10 });
  });
});
