import { describe, expect, it } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { keepGoingRounds, roundAt, todayRounds, withNewCap } from './rounds';
import type { Stage } from './session';

// Acceptance, plan.md "The split rule", step 1 and the "Amendments after plan review r1" (C1
// estimate, N1, N4: expected splits are literal tables worked by hand, never recomputed).
// request.md:19 "Today's cards are shared evenly across up to 3 rounds ... at least about 5 cards a
// round, so a light day gets 1 or 2 rounds"; :21 "multiple choice → typing → new words (intro, then
// matching)"; :23 "Matching needs at least 4 new words ... (10 new words → 5 + 5 in two of the
// rounds)"; :25 "Fixed at 3 rounds"; :28 "prefer deriving the rounds from what's already stored".
//
// Keys: m* multiple-choice reviews, t* typing reviews (day.typing), n* new words, x* Keep going.

const keys = (prefix: string, n: number, from = 0) =>
  Array.from({ length: n }, (_, i) => `${prefix}${from + i}`);
const card = (key: string, sameBack = false, archived = false): StoredCard => ({
  ...{ key, front: key, back: sameBack ? 'same' : `back ${key}`, tags: [] },
  ...{ archived, createdAt: 1 },
});
interface DaySpec {
  mc?: number;
  typing?: number;
  fresh?: number;
  answered?: string[];
  reviews?: string[];
}
const dayOf = ({ mc = 0, typing = 0, fresh = 0, answered = [], reviews }: DaySpec): DayRecord => ({
  ...{ day: '2026-12-15', reviews: reviews ?? [...keys('m', mc), ...keys('t', typing)] },
  ...{ typing: keys('t', typing), newCards: keys('n', fresh) },
  answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
});
interface DeckSpec {
  sameBack?: boolean;
  archived?: string[];
  /** Unscheduled new words beyond the day's, for a Settings raise. */
  spare?: number;
}
const cardsOf = (day: DayRecord, { sameBack = false, archived = [], spare = 0 }: DeckSpec = {}) =>
  [...day.reviews, ...day.newCards, ...keys('n', spare, day.newCards.length)].map((key) =>
    card(key, sameBack, archived.includes(key)),
  );

type Round = ReturnType<typeof todayRounds>[number];
const stagesOf = (round: Round): Stage[] => {
  const { stages } = round as unknown as { stages?: Stage[] };
  expect(stages, 'TodayRound.stages').toBeDefined();
  return stages!;
};
const estimateOf = (round: Round) => (round as unknown as { estimate?: number }).estimate;
const label = (stage: Stage) => `${stage.intro ? 'new:' : ''}${stage.game}`;
/** Each round as its stages, "game count", joined by " + ". */
const summary = (rounds: Round[]) =>
  rounds.map((r) =>
    stagesOf(r)
      .map((s) => `${label(s)} ${s.cards.length}`)
      .join(' + '),
  );
/** Each round as its stages, "game: keys". */
const detail = (rounds: Round[]) =>
  rounds.map((r) => stagesOf(r).map((s) => `${label(s)}: ${s.cards.map((c) => c.key).join(' ')}`));
const split = (day: DayRecord, deck: DeckSpec = {}) => todayRounds(day, cardsOf(day, deck));

// plan "Worked cases": seed 3 MC + 4 typing + 10 new (N 17, R 3, k 2). The reviews are interleaved
// in the queue: the multiple-choice list still goes before the typing list.
const SEED_REVIEWS = ['t0', 'm0', 't1', 'm1', 'm2', 't2', 't3'];
const seed = (answered: string[] = []) =>
  dayOf({ typing: 4, fresh: 10, reviews: SEED_REVIEWS, answered });
const SEED = seed();
const SEED_DETAIL = [
  ['choice: m0 m1 m2', 'typing: t0 t1 t2'],
  ['typing: t3', 'new:matching: n0 n1 n2 n3 n4'],
  ['new:matching: n5 n6 n7 n8 n9'],
];

describe('todayRounds: the split rule (plan "The split rule", step 1)', () => {
  // request.md:19, :21, :23; plan worked case "R1 3 MC + 3 typing (6), R2 1 typing + 5 new (6),
  // R3 5 new (5)"
  it('splits the seed day 6 / 6 / 5, stages in order, new words 5 + 5 in the last two', () => {
    const rounds = split(SEED);
    expect(detail(rounds)).toEqual(SEED_DETAIL);
    expect(rounds.map((r) => r.total)).toEqual([6, 6, 5]);
  });

  // request.md:19 "at least about 5 cards a round ... a light day gets 1 or 2 rounds", :23 new
  // words only in rounds that can take 4 or more, :25 "Fixed at 3 rounds"; plan worked cases, N1.
  // Columns: multiple-choice reviews, typing reviews, new words, then the rounds (" / ").
  it.each([
    [1, 0, 0, 'flip 1'],
    [2, 0, 0, 'flip 2'],
    [4, 0, 0, 'choice 4'],
    [9, 0, 0, 'choice 9'],
    [10, 0, 0, 'choice 5 / choice 5'],
    [14, 0, 0, 'choice 7 / choice 7'],
    [15, 0, 0, 'choice 5 / choice 5 / choice 5'],
    [31, 0, 0, 'choice 11 / choice 10 / choice 10'],
    [4, 0, 7, 'choice 4 / new:matching 7'],
    [10, 0, 5, 'choice 5 / choice 5 / new:matching 5'],
    [3, 0, 7, 'choice 3 / new:matching 7'],
    [1, 0, 9, 'new:matching 5 / choice 1 + new:matching 4'],
    [0, 0, 3, 'new:flip 3'],
    [7, 0, 3, 'choice 5 / choice 2 + new:choice 3'],
    [6, 0, 4, 'choice 5 / choice 1 + new:matching 4'],
    [7, 0, 8, 'choice 5 / choice 1 + new:matching 4 / choice 1 + new:matching 4'],
    [6, 0, 9, 'choice 5 / new:matching 5 / choice 1 + new:matching 4'],
    [0, 0, 12, 'new:matching 6 / new:matching 6'],
    [3, 0, 12, 'choice 1 + new:matching 4 / choice 1 + new:matching 4 / choice 1 + new:matching 4'],
    [
      20,
      5,
      10,
      'choice 10 + typing 2 / choice 5 + typing 2 + new:matching 5 / choice 5 + typing 1 + new:matching 5',
    ],
  ])('%i MC + %i typing + %i new → %s', (mc, typing, fresh, want) => {
    expect(summary(split(dayOf({ mc, typing, fresh }))).join(' / ')).toBe(want);
  });

  // plan: reviews "handed one at a time to the round with the smallest total so far (ties: the
  // earliest)", each list in queue order
  it('deals 10 reviews in turn between the first two rounds when the third has the new words', () => {
    expect(detail(split(dayOf({ mc: 10, fresh: 5 })))).toEqual([
      ['choice: m0 m2 m4 m6 m8'],
      ['choice: m1 m3 m5 m7 m9'],
      ['new:matching: n0 n1 n2 n3 n4'],
    ]);
  });
});

describe('todayRounds: stage games (plan step 1)', () => {
  // plan "multiple choice (gameFor(backPool): choice, or flip under 4 backs)"; new words "matching,
  // or the choice game when the round's live new words < MATCH_MIN"
  it.each([
    ['3 rev + 4 new', { mc: 3, fresh: 4 }, ['flip 3 + new:matching 4']],
    ['2 rev + 3 new', { mc: 2, fresh: 3 }, ['flip 2 + new:flip 3']],
  ])('with under 4 distinct backs, %s play flip cards', (_, spec, want) => {
    expect(summary(split(dayOf(spec), { sameBack: true }))).toEqual(want);
  });
});

describe('todayRounds: cut from the stored queue (plan step 1; request.md:28)', () => {
  // plan "A round with no live card is dropped ... Cut from the stored queue, so rounds keep their
  // cards all day"; amendment "an archived card leaves the other rounds unchanged"
  it('an archived card leaves only its own stage', () => {
    expect(detail(split(SEED, { archived: ['m1'] }))).toEqual([
      ['choice: m0 m2', 'typing: t0 t1 t2'],
      SEED_DETAIL[1],
      SEED_DETAIL[2],
    ]);
  });

  it('a round whose cards are all archived drops; the others stay', () => {
    expect(detail(split(SEED, { archived: keys('n', 5, 5) }))).toEqual(SEED_DETAIL.slice(0, 2));
  });

  it('a round left with 3 live new words plays them as multiple choice', () => {
    expect(summary(split(dayOf({ mc: 1, fresh: 9 }), { archived: ['n5'] }))).toEqual([
      'new:matching 5',
      'choice 1 + new:choice 3',
    ]);
  });

  // plan "rounds keep their cards all day"; request.md:26 the ring and Day complete still count
  it('keeps every card in its round after answers, counting them done', () => {
    const rounds = split(seed(['m0', 't3', 'n0', 'n5']));
    expect(detail(rounds)).toEqual(SEED_DETAIL);
    expect(rounds.map((r) => [r.done, r.total, r.complete])).toEqual([
      [1, 6, false],
      [2, 6, false],
      [1, 5, false],
    ]);
  });
});

describe('TodayRound.estimate (amendment C1)', () => {
  // C1 "seconds for its live cards not yet answered: choice/flip 8 s, typing 15 s, new word 20 s"
  it('gives the seed rounds 69, 115 and 100 seconds', () => {
    expect(split(SEED).map(estimateOf)).toEqual([69, 115, 100]);
  });

  it('counts only the cards not yet answered', () => {
    const rounds = split(seed(['m0', 't3', 'n0', ...keys('n', 5, 5)]));
    expect(rounds.map(estimateOf)).toEqual([61, 80, 0]);
  });

  it('counts a flip card as 8 seconds', () => {
    expect(split(dayOf({ mc: 3, fresh: 4 }), { sameBack: true }).map(estimateOf)).toEqual([104]);
  });

  // amendment "estimate at 299/300/329/330 s": each round gets a third of each list
  it.each([
    [84, 15, 299],
    [90, 12, 300],
    [84, 21, 329],
    [90, 18, 330],
  ])('%i MC + %i typing give each round %i seconds', (mc, typing, seconds) => {
    expect(split(dayOf({ mc, typing })).map(estimateOf)).toEqual([seconds, seconds, seconds]);
  });
});

describe('roundAt, keepGoingRounds and a Settings raise (plan step 1)', () => {
  const state = (day: DayRecord) =>
    ({ status: 'ready', day, cards: cardsOf(day), streak: 0 }) as const;

  // plan step 1 "roundAt(state, index) loses size"
  it('roundAt(state, index) runs the round at that index, or nothing past the last', () => {
    const found = roundAt(state(SEED), 1);
    expect(found && detail([found.round])).toEqual([SEED_DETAIL[1]]);
    expect(found?.day).toBe(SEED);
    expect(roundAt(state(SEED), 3)).toBeUndefined();
  });

  // plan step 1 "keepGoingRounds returns one-stage rounds [{ game: matching|choice, cards, intro:
  // true }]"; request.md:26 Keep going keeps working
  it('keepGoingRounds gives one New words stage per extra round', () => {
    const day = { ...dayOf({ mc: 2 }), extraRounds: [keys('x', 5), keys('x', 2, 5)] };
    const rounds = keepGoingRounds(day, cardsOf({ ...day, newCards: keys('x', 7) }));
    expect(detail(rounds)).toEqual([['new:matching: x0 x1 x2 x3 x4'], ['new:choice: x5 x6']]);
  });

  // amendment "a Settings raise taking N 9 → 10 regroups"; request.md:30 the raise adds words today
  it('a raise from 4 to 5 new words takes N 9 → 10: one round becomes two', () => {
    const day = dayOf({ mc: 5, fresh: 4, answered: keys('m', 5) });
    const cards = cardsOf(day, { spare: 1 });
    expect(summary(todayRounds(day, cards))).toEqual(['choice 5 + new:matching 4']);
    const rounds = todayRounds(withNewCap(day, cards, 5), cards);
    expect(detail(rounds)).toEqual([['choice: m0 m1 m2 m3 m4'], ['new:matching: n0 n1 n2 n3 n4']]);
    expect(rounds.map((r) => r.complete)).toEqual([true, false]);
  });

  // amendment "regroups and reopens a finished row": from n 12, new words reach round 1 too
  it('a raise from 8 to 12 new words reopens a finished round 1', () => {
    const day = dayOf({ mc: 7, fresh: 8, answered: keys('m', 5) });
    const cards = cardsOf(day, { spare: 4 });
    const before = todayRounds(day, cards);
    expect([summary(before)[0], before[0]?.complete]).toEqual(['choice 5', true]);
    const after = todayRounds(withNewCap(day, cards, 12), cards);
    expect(summary(after)).toEqual([
      'choice 3 + new:matching 4',
      'choice 2 + new:matching 4',
      'choice 2 + new:matching 4',
    ]);
    expect(after[0].complete).toBe(false);
  });
});
