import { describe, expect, it } from 'vitest';
import { openCardsOf } from '../cards/reverse';
import type { Goal } from '../schedule/goal';
import type { Outcome } from '../schedule/scheduler';
import type { ReviewGame } from '../schedule/stage';
import type { OwnPace } from '../schedule/pace';
import type { DayRecord, StoredCard } from '../storage/db';
import type { MixUp } from './mixUps';
import type { TodayState } from './todayActions';
// 15.7 plan v2 Step 1: goalCap (moved from todayActions), waitingNew, newWordsWhy, NEW_WORDS_WAIT.
import { goalCap, mixUpRound, NEW_WORDS_WAIT, newWordsWhy, roundAt, waitingNew } from './rounds';
import { liveCards } from './session';

// Sources: plan.md Step 1 (liveCards and roundAt; M14 14.3a-2: Today's rounds are by level, tested
// in level-rounds.acceptance).
// 15.8 (feat/own-pace plan v2): every goalCap and newWordsWhy call passes NO_PACE, as `pace` is now
// required (Step 2; pass-only, marked per case), and branch 1 gains the two goalWords cases of Step 6.
// Notation: 'a b' = cards a, b in order; 'x!' = archived.
const words = (list: string) => list.split(' ').filter(Boolean);
// M13 13.7c-2: every back holds the meaning "shared", so no word has a false meaning (no Swipe)
// nor another word to offer (no Pick the word): these tests pin the split, not the Recognise game.
const cards = (list: string): StoredCard[] =>
  words(list).map((w) => {
    const key = w.replace('!', '');
    const back = `${key}; shared`;
    return { key, front: key, back, tags: [], archived: w.endsWith('!'), createdAt: 1 };
  });
// The first n letters, 'a b c …'.
const letters = (n: number) =>
  Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i)).join(' ');
const day = (queue: string, answered: Record<string, Outcome> = {}, newCards = ''): DayRecord => ({
  ...{ day: '2026-03-10', reviews: words(queue), newCards: words(newCards) },
  answered,
});
const keys = (list: StoredCard[]) => list.map((c) => c.key).join(' ');

describe('liveCards', () => {
  // plan Step 1: "drop missing or archived keys, keep order" (the rule liveQueue had)
  it.each([
    ['no keys', '', 'a', ''],
    ['one card', 'a', 'a', 'a'],
    ['keeps the order of the keys', 'c a b', 'a b c', 'c a b'],
    ['a stale key', 'gone a', 'a', 'a'],
    ['an archived card', 'a b', 'a b!', 'a'],
  ])('%s', (_, keyList, stored, live) => {
    expect(keys(liveCards(words(keyList), cards(stored)))).toBe(live);
  });
});

describe('roundAt', () => {
  const TWENTY = day(letters(20));
  const READY: TodayState = { status: 'ready', day: TWENTY, cards: cards(letters(20)), streak: 0 };

  // M14 14.3a-2: one Recognise round (was two rounds of 10); level-rows.acceptance pins the rest
  it('returns the day and the round at the index', () => {
    const found = roundAt(READY, 0);
    expect(found?.day).toEqual(TWENTY);
    expect(found && keys(found.round.cards)).toBe(letters(20));
  });

  // undefined when the state isn't ready, has no day, or the index is out of range
  it.each([
    ['still loading', undefined, 0],
    ['an error', { status: 'error', message: 'boom' } as TodayState, 0],
    ['ready with no day', { ...READY, day: undefined }, 0],
    ['past the last round', READY, 1],
    ['a negative index', READY, -1],
  ])('%s → undefined', (_, state, index) => {
    expect(roundAt(state, index)).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------------------------
// Acceptance, 15.7 "The New words row says why" (plan v2 Step 1: why the day has the new words it
// has). Every case below is new. Sources:
// - design ripple-m13-16-design.md:50-52: "No new words when reviews alone fill the goal, or while
//   catching up after a break (as now). The New words row always says why: "5 new words · Fits your
//   15-min goal", "No new words today · Reviews fill your 15-min goal", "New words wait until you've
//   caught up"".
// - milestone plan ripple-m13-16-plan.md:145-147 (15.7, the same three lines).
// - plan v2 Step 1: goalCap moves to rounds.ts (r1 F4); waitingNew, reverse cards included (r1 F2,
//   F4); newWordsWhy's branches 1-6 in order (r1 F1, F3); NEW_WORDS_WAIT (r1 F9); the tests it lists
//   (r1 F6 ii, iii).
// Seconds are worked by hand from REVIEW_SECONDS (goal.ts) as literals: a choice review 8 s, an
// unscramble review 12 s, a typing review 15 s. New words come 5 at a time at 20 s each (100 s a
// batch), at most 10 a day. A 10 / 15 / 20-min goal is 600 / 900 / 1,200 s.
const DAY_KEY = '2026-03-10';
const LONG_AGO = Date.UTC(2025, 0, 1); // before DAY_KEY began in any zone: overdue
const LATER = Date.UTC(2027, 0, 1); // after DAY_KEY in any zone: not due
const SHORT: Goal = { minutes: 10 };
const STANDARD: Goal = { minutes: 15 };
const LONG: Goal = { minutes: 20 };
// 15.8 plan v2 Step 2 (plan.md:45-48): `pace` is a required last parameter on goalCap and
// newWordsWhy; test callers pass `{}`, no measured pace, so every game keeps its default.
const NO_PACE: OwnPace = {};
const PREFIX: Record<ReviewGame, string> = { choice: 'c', unscramble: 'u', hint: 'h', typing: 't' };
const word = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const met = (key: string, due = LATER): StoredCard =>
  word(key, { schedule: { due, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 } });
/** n unseen words n<from>, n<from+1>, … imported in that order. */
const unseen = (n: number, from = 0): StoredCard[] =>
  Array.from({ length: n }, (_, i) => word(`n${from + i}`, { createdAt: 10 + from + i }));
const nKeys = (n: number, from = 0) => unseen(n, from).map((card) => card.key);
type Mix = Partial<Record<ReviewGame, number>>;
/** A day of reviews by stored game ({ choice: 2 } → c0, c1), with `extra` fields. */
function reviewDay(mix: Mix, extra: Partial<DayRecord> = {}): DayRecord {
  const games = (Object.entries(mix) as [ReviewGame, number][]).flatMap(([game, n]) =>
    Array.from({ length: n }, (_, i): [string, ReviewGame] => [`${PREFIX[game]}${i}`, game]),
  );
  return {
    ...{ day: DAY_KEY, reviews: games.map(([key]) => key), newCards: [], answered: {} },
    games: Object.fromEntries(games),
    ...extra,
  };
}
/** The day's review cards, met and not overdue (none waits for a catch-up). */
const reviewCards = (day: DayRecord) => day.reviews.map((key) => met(key));
/** An overdue card outside the day: a catch-up share waits for it (catchUpLeft 1). */
const HELD_BACK = met('o0', LONG_AGO);
/** The day's cards: its reviews, `others`, and `n` unseen words n0… (some may be the day's own). */
const cardsOf = (day: DayRecord, n: number, others: StoredCard[] = []) => [
  ...reviewCards(day),
  ...others,
  ...unseen(n),
];

// 10 choice reviews (80 s) leave room for 10 new words on any goal.
const LIGHT: Mix = { choice: 10 };
// 120 choice reviews (960 s) fill a 10 or a 15-min goal.
const FULL: Mix = { choice: 120 };
// 100 choice reviews (800 s) leave exactly 100 s of 15 min: one batch of 5 (r1 F6 iii).
const EDGE: Mix = { choice: 100 };
// 93 choice + 1 unscramble + 3 typing = 744 + 12 + 45 = 801 s: 99 s left, no batch (r1 F6 iii).
const PAST_EDGE: Mix = { choice: 93, unscramble: 1, typing: 3 };

// Acceptance, 15.7 plan v2 Step 1 (r1 F4): "goalCap(day, goal) moves here … the one rule for how
// many new words the day's reviews leave room for".
describe('goalCap (15.7 plan v2 Step 1, r1 F4)', () => {
  // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
  it.each<[string, Mix, Goal, number]>([
    ['no reviews: 900 s is 9 batches, at most 10 → 10', {}, STANDARD, 10],
    ['100 choice reviews (800 s): 100 s left, one batch → 5', EDGE, STANDARD, 5],
    ['801 s of reviews: 99 s left, no batch → 0', PAST_EDGE, STANDARD, 0],
    ['90 choice reviews (720 s) on a 10-min goal (600 s) → 0', { choice: 90 }, SHORT, 0],
    ['90 choice reviews on a 15-min goal: 180 s left → 5', { choice: 90 }, STANDARD, 5],
    ['90 choice reviews on a 20-min goal: 480 s left, at most 10 → 10', { choice: 90 }, LONG, 10],
  ])('%s', (_, mix, goal, cap) => {
    expect(goalCap(reviewDay(mix), goal, NO_PACE)).toBe(cap);
  });

  // plan v2 Assumptions: goalCap is newCapFor(day.reviews, dayGames(day), goal); day.games is
  // optional, so a day built before stored games is timed by its typing list.
  // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
  it('times a day built before stored games by its typing list: 60 typing reviews (900 s) → 0', () => {
    const keys = reviewDay({ choice: 60 }).reviews;
    const old: DayRecord = {
      day: DAY_KEY,
      reviews: keys,
      newCards: [],
      typing: keys,
      answered: {},
    };
    expect(goalCap(old, STANDARD, NO_PACE)).toBe(0);
    // The same keys as choice reviews (480 s) leave 420 s: 4 batches, at most 10.
    expect(goalCap({ ...old, typing: [] }, STANDARD, NO_PACE)).toBe(10);
  });
});

// Acceptance, 15.7 plan v2 Step 1 (r1 F2, F4): "waitingNew(day, cards): the new cards in import
// order that today hasn't taken (newInImportOrder minus dayKeys(day)), reverse cards included, as
// the day's queue would take them".
describe('waitingNew (15.7 plan v2 Step 1, r1 F2 and F4)', () => {
  it("lists unseen cards in import order, less the day's reviews, new words and Keep going rounds", () => {
    const day = reviewDay({ choice: 2 }, { newCards: ['n0', 'n1'], extraRounds: [['n2']] });
    const cards = [...reviewCards(day), ...unseen(5).reverse()];
    expect(waitingNew(day, cards).map((card) => card.key)).toEqual(['n3', 'n4']);
  });

  it('leaves out archived and met cards, and lists new reverse cards after every new word', () => {
    const stored = [
      met('m0'),
      word('late', { createdAt: 50 }),
      word('early', { createdAt: 5 }),
      word('gone', { archived: true }),
      met('m1'),
    ];
    // The met words are in the default deck, listed for Back to front: their reverse cards are new.
    const cards = openCardsOf(stored, [], ['My words']);
    expect(waitingNew(reviewDay({}), cards).map((card) => card.key)).toEqual([
      'early',
      'late',
      'rev:m0',
      'rev:m1',
    ]);
  });

  it('is empty when the day took every new card', () => {
    const day = reviewDay(LIGHT, { newCards: nKeys(3) });
    expect(waitingNew(day, cardsOf(day, 3))).toEqual([]);
  });
});

// Acceptance, 15.7 plan v2 Step 1 (r1 F9): "NEW_WORDS_WAIT = "New words wait until you've caught
// up" exported, read by the off row and KeepGoing's note"; the line is design :52's.
describe('NEW_WORDS_WAIT (15.7 plan v2 Step 1, r1 F9)', () => {
  it("is the design's line", () => {
    expect(NEW_WORDS_WAIT).toBe("New words wait until you've caught up");
  });
});

// Acceptance, 15.7 plan v2 Step 1: "newWordsWhy(day, cards, goal): NewWordsWhy | undefined …, one
// decision both rows read", branches 1-6 in this order.
describe('newWordsWhy (15.7 plan v2 Step 1)', () => {
  // Branch 1: "the day has new words: 'fits' while goalCap(day, goal) > 0, else undefined (a
  // shorter goal or a reopened deck kept words the goal no longer leaves room for: no claim, r1 F1)".
  describe('branch 1: the day has new words', () => {
    // design :51 "5 new words · Fits your 15-min goal"
    // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
    it("'fits' while the goal leaves room for more", () => {
      const day = reviewDay(LIGHT, { newCards: nKeys(5) });
      expect(newWordsWhy(day, cardsOf(day, 9), STANDARD, NO_PACE)).toBe('fits');
    });

    // Plan order: branch 1 comes before branch 3 (nothing waits).
    // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
    it("'fits' with no new word left waiting", () => {
      const day = reviewDay(LIGHT, { newCards: nKeys(5) });
      expect(newWordsWhy(day, cardsOf(day, 5), STANDARD, NO_PACE)).toBe('fits');
    });

    // Plan order: branch 1 comes before branch 4 (an overdue card unarchived since the day began).
    // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
    it("'fits' with an overdue card waiting", () => {
      const day = reviewDay(LIGHT, { newCards: nKeys(5) });
      expect(newWordsWhy(day, cardsOf(day, 9, [HELD_BACK]), STANDARD, NO_PACE)).toBe('fits');
    });

    // r1 F6 iii: reviews leaving exactly 100 s give words (goalCap 5, so 'fits').
    // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
    it("'fits' when reviews leave exactly one batch's 100 s (800 s of 900)", () => {
      const day = reviewDay(EDGE, { newCards: nKeys(5) });
      expect(newWordsWhy(day, cardsOf(day, 9), STANDARD, NO_PACE)).toBe('fits');
    });

    // r1 F1: "a lowered goal over kept words → undefined"
    // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
    it.each<[string, Mix, Goal]>([
      ['a goal lowered to 10 min over 90 choice reviews (720 s)', { choice: 90 }, SHORT],
      ["a reopened deck's reviews filling the 15-min goal (960 s)", FULL, STANDARD],
      ['801 s of reviews on the 15-min goal', PAST_EDGE, STANDARD],
    ])('%s, its words kept → undefined (r1 F1)', (_, mix, goal) => {
      const day = reviewDay(mix, { newCards: nKeys(5) });
      expect(newWordsWhy(day, cardsOf(day, 9), goal, NO_PACE)).toBeUndefined();
    });

    // Code review r1 F2: README "while the goal leaves room for them". A day built on 20 min over
    // 90 choice reviews (720 s) took 10 words; lowered to 15 min, 720 + 200 = 920 s is past 900 s
    // (room for 5), so the 10 don't fit.
    // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
    it('10 words kept from a 20-min day, the goal lowered to 15 min (room for 5) → undefined', () => {
      const day = reviewDay({ choice: 90 }, { newCards: nKeys(10) });
      expect(newWordsWhy(day, cardsOf(day, 12), LONG, NO_PACE)).toBe('fits');
      expect(newWordsWhy(day, cardsOf(day, 12), STANDARD, NO_PACE)).toBeUndefined();
    });

    // Code review r1 F2: a known word's replacement isn't one more word the goal took (800 s of
    // reviews leave room for 5; n0 knew it already, n5 took its place).
    // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
    it("'fits' when Test it first's replacement makes 6 words over room for 5", () => {
      const answered = { n0: 'alreadyKnown' as const };
      const day = reviewDay(EDGE, { newCards: nKeys(6), answered });
      expect(newWordsWhy(day, cardsOf(day, 9), STANDARD, NO_PACE)).toBe('fits');
    });

    // 15.8 new (feat/own-pace plan v2 Step 6, plan.md:103-105, the 15.7 r2 F1 fold-in): "goalWords =
    // live keys of day.newCards less the known words among them (capped at KNOWN_REPLACED_MAX) (r1
    // F6), with two rounds.test cases". 15.7 handoff: "archived or paused day words keep counting
    // after a lowered goal and a true 'Fits your N-min goal' stays hidden". Worked by hand: 90
    // choice reviews are 720 s; 15 min leaves 180 s, room for 5.
    const archive = (cards: StoredCard[], gone: string[]) =>
      cards.map((card) => (gone.includes(card.key) ? { ...card, archived: true } : card));

    // n0–n9 taken on a 20-min day; n5–n9 archived since; the goal lowered to 15: n0–n4, 5 live
    // words, fit the room for 5. (Counting the stored 10 hides the reason.)
    it("n5–n9 archived after a goal lowered from 20 to 15 minutes: the 5 live words fit → 'fits'", () => {
      const day = reviewDay({ choice: 90 }, { newCards: nKeys(10) });
      const cards = archive(cardsOf(day, 10), nKeys(5, 5));
      expect(newWordsWhy(day, cards, STANDARD, NO_PACE)).toBe('fits');
    });

    // n0 knew it already (n10 took its place), then n0 and n6–n9 were archived: n1–n5 and n10, 6
    // live words, over room for 5. n0 isn't live, so it frees no place among them (r1 F6: subtract
    // only the known words among the live keys). (Subtracting it would make 5: 'fits'.) Before
    // this part it gives undefined too (11 stored less 1 known = 10).
    it('n0 known and archived with n6–n9, n10 its replacement: 6 live words over room for 5 → undefined', () => {
      const answered = { n0: 'alreadyKnown' as const };
      const day = reviewDay({ choice: 90 }, { newCards: nKeys(11), answered });
      const cards = archive(cardsOf(day, 11), ['n0', ...nKeys(4, 6)]);
      expect(newWordsWhy(day, cards, STANDARD, NO_PACE)).toBeUndefined();
    });
  });

  // Branch 2: "the day has a Keep going round (day.extraRounds non-empty) → undefined (r1 F3:
  // "More new words" shows below, so "No new words today" would contradict it)".
  describe('branch 2: a Keep going round (r1 F3)', () => {
    // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
    it('reviews filling the goal, words waiting, and a Keep going round → undefined', () => {
      const day = reviewDay(FULL, { extraRounds: [nKeys(5)] });
      expect(newWordsWhy(day, cardsOf(day, 9), STANDARD, NO_PACE)).toBeUndefined();
    });

    // Code review r1 F3: a Keep going round whose words were all archived shows no row, so it
    // doesn't hide the reason ("x" words aren't among the open cards).
    // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
    it("a Keep going round with no live card left doesn't count → 'reviewsFill'", () => {
      const day = reviewDay(FULL, { extraRounds: [['x0', 'x1', 'x2', 'x3', 'x4']] });
      expect(newWordsWhy(day, cardsOf(day, 9), STANDARD, NO_PACE)).toBe('reviewsFill');
    });

    // Plan order: branch 2 comes before branch 4.
    // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
    it('a Keep going round with an overdue card waiting → undefined', () => {
      const day = reviewDay(LIGHT, { extraRounds: [nKeys(5)] });
      expect(newWordsWhy(day, cardsOf(day, 9, [HELD_BACK]), STANDARD, NO_PACE)).toBeUndefined();
    });
  });

  // Branch 3: "nothing waits (waitingNew empty) → undefined (running out is M16's)".
  describe('branch 3: nothing waits', () => {
    // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
    it('reviews filling the goal with no new card left → undefined', () => {
      const day = reviewDay(FULL);
      expect(newWordsWhy(day, cardsOf(day, 0), STANDARD, NO_PACE)).toBeUndefined();
    });

    // Plan order: branch 3 comes before branch 4.
    // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
    it('no new card left while an overdue card waits → undefined', () => {
      const day = reviewDay(FULL);
      expect(newWordsWhy(day, cardsOf(day, 0, [HELD_BACK]), STANDARD, NO_PACE)).toBeUndefined();
    });
  });

  // Branch 4: "overdue cards wait for a catch-up share (catchUpLeft > 0) → 'catchingUp' (wins over 5)".
  // design :52 "New words wait until you've caught up".
  describe('branch 4: catching up', () => {
    // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
    it("words waiting while an overdue card waits for a later day → 'catchingUp'", () => {
      const day = reviewDay(LIGHT);
      expect(newWordsWhy(day, cardsOf(day, 5, [HELD_BACK]), STANDARD, NO_PACE)).toBe('catchingUp');
    });

    // r1 F6 ii: "catch-up winning over reviews-fill"
    // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
    it("reviews that fill the goal while catching up → 'catchingUp', not 'reviewsFill'", () => {
      const day = reviewDay(FULL);
      expect(newWordsWhy(day, cardsOf(day, 5, [HELD_BACK]), STANDARD, NO_PACE)).toBe('catchingUp');
    });
  });

  // Branch 5: "goalCap(day, goal) === 0 → 'reviewsFill'". design :51 "No new words today · Reviews
  // fill your 15-min goal".
  describe('branch 5: reviews fill the goal', () => {
    // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
    it("120 choice reviews (960 s of 900) with words waiting → 'reviewsFill'", () => {
      const day = reviewDay(FULL);
      expect(newWordsWhy(day, cardsOf(day, 5), STANDARD, NO_PACE)).toBe('reviewsFill');
    });

    // r1 F6 iii: "1 s more gives 'reviewsFill'"
    // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
    it("801 s of reviews (99 s left, under one batch) with words waiting → 'reviewsFill'", () => {
      const day = reviewDay(PAST_EDGE);
      expect(newWordsWhy(day, cardsOf(day, 5), STANDARD, NO_PACE)).toBe('reviewsFill');
    });

    // plan v2 Step 1 tests: "only reverse cards waiting with reviews filling the goal → 'reviewsFill'"
    // (r1 F2: waitingNew includes reverse cards).
    // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
    it("only new reverse cards waiting, reviews filling the goal → 'reviewsFill'", () => {
      const day = reviewDay(FULL);
      const cards = openCardsOf([...reviewCards(day), met('m0')], [], ['My words']);
      expect(waitingNew(day, cards).every((card) => card.key.startsWith('rev:'))).toBe(true);
      expect(newWordsWhy(day, cards, STANDARD, NO_PACE)).toBe('reviewsFill');
    });
  });

  // Branch 6: "otherwise (cards imported after the day was built wait for tomorrow) → undefined".
  // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
  it('branch 6: room in the goal, no new words in the day, words imported since → undefined', () => {
    const day = reviewDay(LIGHT);
    expect(newWordsWhy(day, cardsOf(day, 5), STANDARD, NO_PACE)).toBeUndefined();
  });

  // plan v2 Step 1 tests: "10 vs 20 min over the same reviews". 90 choice reviews are 720 s: over
  // 600 s, under 1,200 s (480 s left, room for 10).
  // 15.8 pass-only (plan v2 Step 2: `pace` is required): NO_PACE, the defaults
  it.each<[string, Goal, string[], ReturnType<typeof newWordsWhy>]>([
    ["10 min, no new words in the day → 'reviewsFill'", SHORT, [], 'reviewsFill'],
    ['20 min, no new words in the day → undefined (branch 6)', LONG, [], undefined],
    ["20 min, the 5 new words it gave → 'fits'", LONG, nKeys(5), 'fits'],
    ['10 min, 5 new words kept from a longer goal → undefined', SHORT, nKeys(5), undefined],
  ])('90 choice reviews on %s', (_, goal, newCards, why) => {
    const day = reviewDay({ choice: 90 }, { newCards });
    expect(newWordsWhy(day, cardsOf(day, 9), goal, NO_PACE)).toBe(why);
  });
});

// 16.6a code review c1-F1: Today keeps the pairs it read until a re-read lands, and open cards
// still include archived words, so a word archived since the read is still in a held pair.
describe('mixUpRound and archived words', () => {
  const word = (key: string, back: string, archived = false): StoredCard => ({
    ...{ key, front: key, back, tags: [], archived, createdAt: 1 },
  });
  const [kit, kot, dom, dym] = [
    word('kit', 'whale'),
    word('kot', 'cat'),
    word('dom', 'house'),
    word('dym', 'smoke'),
  ];
  const pairs: MixUp[] = [
    { words: [kit, kot], picks: 2 },
    { words: [dom, dym], picks: 2 },
  ];

  it('leaves out a pair whose word has been archived since the pairs were read', () => {
    const round = mixUpRound(pairs, [{ ...kit, archived: true }, kot, dom, dym]);
    expect(keys(round.cards)).toBe('dom dym');
    expect(round.partners).toEqual({ dom: ['smoke'], dym: ['house'] });
  });
});
