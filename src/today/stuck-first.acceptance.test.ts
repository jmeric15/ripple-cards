import { describe, expect, it } from 'vitest';
import { isStuck, STUCK_LAPSES, type ReviewGame } from '../schedule/stage';
import type { DayRecord, StoredCard } from '../storage/db';
import { seededRandom } from './choice';
import { levelRounds, roundAt, type LevelRound } from './rounds';
import { stagedSession } from './session';
import { startSwipes } from './swipe';
import type { TodayState } from './todayActions';

// Acceptance, 16.1 plan v3 Step 1 (stuck words: the rule, and first in their stage).
// Sources (abbreviations used below):
// - request.md:25 "but what if you get stuck on words at maybe like a master stage or something";
//   :26-27 the solution and its mock-up, written up in design.md:61-64 ("Stuck words"): "After a
//   word's **4th miss** … Stuck words come first in their level's round."
// - ms = ripple-m13-16-plan.md: :155-158 (16.1) "`STUCK_LAPSES` = 4 in `schedule/` replaces
//   `LEECH_LAPSES` 6 … stuck words lead their stage in each level round"; :263 D7 "Stuck = 4+
//   misses (one constant)".
// - plan = pr-cycle/feat__fix-word/plan.md (v3): Step 1 (:20-38), "Tests" (:79-89).
// Expected orders are worked by hand from those rules (a stable partition: stuck first, each part
// in today's order), never recomputed.

const NOW = Date.UTC(2026, 9, 5, 12);
const DAY_MS = 86_400_000;
const DAY = '2026-10-05';
/** Key prefix → stored game (a review's level): r Recognise, b Build, c Recall, m Master. */
const STORED: Record<string, ReviewGame> = { r: 'choice', b: 'unscramble', c: 'hint', m: 'typing' };
type Prefix = keyof typeof STORED;

/**
 * A reviewed word with `lapses` misses after its first answer. The back "back <key>; shared" gives
 * no word a false meaning, so none swipes (level-rounds.acceptance's trick); `swipe` gives each a
 * meaning of its own. No example, so none plays Pick the word or a sentence game.
 */
const word = (key: string, lapses: number, swipe = false): StoredCard => ({
  ...{ key, front: key, tags: [], archived: false, createdAt: 1 },
  back: swipe ? `meaning ${key}` : `back ${key}; shared`,
  schedule: {
    ...{ due: NOW, stability: 2, difficulty: 6, reps: lapses + 2, lapses },
    lastReview: NOW - 2 * DAY_MS,
  },
});

/** A day whose reviews are these words in this order (today's order), by prefix, with lapses. */
function dayOf(
  lapsesBy: Partial<Record<Prefix, number[]>>,
  { answered = [] as string[], swipe = false } = {},
) {
  const cards = (Object.entries(lapsesBy) as [Prefix, number[]][]).flatMap(([prefix, lapses]) =>
    lapses.map((n, i) => word(`${prefix}${i}`, n, swipe)),
  );
  const reviews = cards.map((card) => card.key);
  const day: DayRecord = {
    ...{ day: DAY, reviews, newCards: [] },
    games: Object.fromEntries(reviews.map((key) => [key, STORED[key[0]]])),
    answered: Object.fromEntries(answered.map((key) => [key, 'wrong' as const])),
  };
  return { day, cards };
}
const keysOf = (cards: StoredCard[]) => cards.map((card) => card.key);
/** Each round's stages as [game, keys in asking order]. */
const stagesOf = (round: LevelRound) =>
  round.stages.map((stage) => [stage.game, keysOf(stage.cards)] as const);

describe('the stuck rule (plan Step 1)', () => {
  // ms:155 "`STUCK_LAPSES` = 4 in `schedule/`"; ms:263 D7 "one constant"
  it('STUCK_LAPSES is 4, in schedule/stage', () => {
    expect(STUCK_LAPSES).toBe(4);
  });

  // design.md:62 "After a word's 4th miss"; ms:263 D7 "Stuck = 4+ misses"; plan Step 1 isStuck =
  // lapses ≥ STUCK_LAPSES, and no schedule (a new word) has no lapses
  it.each([
    ['no schedule (a new word)', undefined, false],
    ['0 lapses', 0, false],
    ['3 lapses', 3, false],
    ['4 lapses', 4, true],
    ['9 lapses', 9, true],
  ] as const)('isStuck: %s (lapses %s) → %s', (_, lapses, stuck) => {
    const card: StoredCard =
      lapses === undefined
        ? { key: 'w', front: 'w', back: 'meaning w', tags: [], archived: false, createdAt: 1 }
        : word('w', lapses);
    expect(isStuck(card)).toBe(stuck);
  });
});

describe('stuck words lead their stage in each level round (plan Step 1)', () => {
  // design.md:64 "Stuck words come first in their level's round"; ms:158 "lead their stage";
  // plan "Tests" (:82-84): lapses [2, 4, 0, 6, 3] in today's order ask [4, 6, 2, 0, 3] — pins the
  // threshold at 4 (the 3 stays put) and a stable partition (not a sort by lapses: 6 would lead;
  // nor stuck words sorted among themselves)
  it('Recognise words with lapses [2, 4, 0, 6, 3] are asked [4, 6, 2, 0, 3]', () => {
    const { day, cards } = dayOf({ r: [2, 4, 0, 6, 3] });
    const [recognise] = levelRounds(day, cards);
    expect(recognise.level).toBe('recognise');
    expect(stagesOf(recognise)).toEqual([['choice', ['r1', 'r3', 'r0', 'r2', 'r4']]]);
    expect(keysOf(recognise.cards)).toEqual(['r1', 'r3', 'r0', 'r2', 'r4']);
  });

  // plan "Tests" (:85) "a round with none keeps today's order" (3 lapses is not stuck: D7 "4+")
  it("a round with no stuck word keeps today's order", () => {
    const { day, cards } = dayOf({ r: [3, 0, 3, 1, 2] });
    const [recognise] = levelRounds(day, cards);
    expect(stagesOf(recognise)).toEqual([['choice', ['r0', 'r1', 'r2', 'r3', 'r4']]]);
  });

  // ms:158 "in each level round"; request.md:25 "stuck on words at maybe like a master stage";
  // plan "Not here" F7 (a once-stuck word leads its stage even at Master)
  it.each([
    ['r', 'recognise', 'choice'],
    ['b', 'build', 'unscramble'],
    ['c', 'recall', 'hint'],
    ['m', 'master', 'typing'],
  ] as const)(
    '%s: the %s round asks its stuck word first in its %s stage',
    (prefix, level, game) => {
      const { day, cards } = dayOf({ [prefix]: [0, 1, 0, 5] });
      const [round] = levelRounds(day, cards);
      expect(round.level).toBe(level);
      expect(stagesOf(round)).toEqual([[game, [3, 0, 1, 2].map((i) => `${prefix}${i}`)]]);
    },
  );

  // plan "Tests" (:85-86) "a merged round's stages each lead with theirs": 2 Build words join the
  // 4 Recognise words (a round under 4 joins the one before, design.md:27-28); the stuck Build word
  // leads the Spell the word stage, not the round ("lead their stage", ms:158)
  it("a merged round's stages each lead with their own stuck words", () => {
    const { day, cards } = dayOf({ r: [0, 0, 5, 0], b: [0, 4] });
    const rounds = levelRounds(day, cards);
    expect(rounds).toHaveLength(1);
    expect(stagesOf(rounds[0])).toEqual([
      ['choice', ['r2', 'r0', 'r1', 'r3']],
      ['unscramble', ['b1', 'b0']],
    ]);
  });

  // plan "Tests" (:86) "answered stuck words don't count towards the order of those left (they're
  // filtered)": the round Today runs (roundAt) and the session Round builds from it
  // (stagedSession) ask the stuck word left first, then the rest in today's order
  it('on a resumed round, the stuck words left come first among the words left', () => {
    const { day, cards } = dayOf({ r: [4, 0, 6, 0, 0] }, { answered: ['r0'] });
    const state: TodayState = { status: 'ready', day, cards, streak: 0 };
    const running = roundAt(state, 0);
    expect(running?.title).toBe('Recognise');
    const session = stagedSession(running!.round.stages, day.answered);
    expect(session.pending.map((item) => item.card.key)).toEqual(['r2', 'r1', 'r3', 'r4']);
  });

  // plan Step 1 (:36-37) "Only order changes: which rounds exist, their sizes, estimates and
  // indexes don't" (control: passes at base, guards the change)
  it('stuck words change only the order: the rounds, their stages, sizes and estimates stay', () => {
    const lapses = {
      r: [0, 5, 0, 4, 0, 9, 0, 0, 6, 0, 0, 0, 7, 0, 0, 4],
      b: [4, 0, 0],
      m: [0, 8, 0, 0],
    };
    const none = { r: Array(16).fill(0), b: [0, 0, 0], m: [0, 0, 0, 0] };
    const shape = (spec: typeof lapses) => {
      const { day, cards } = dayOf(spec, { swipe: true });
      return levelRounds(day, cards).map((round) => ({
        level: round.level,
        stages: round.stages.map((stage) => [stage.game, stage.cards.length]),
        total: round.total,
        estimate: round.estimate,
      }));
    };
    expect(shape(lapses)).toEqual(shape(none));
  });
});

describe("Swipe's deal puts stuck words first (plan Step 1)", () => {
  // Swipe deals its own order (plan Step 1 :31-35, r1 F1): each word's two questions, firsts then
  // seconds. Round seeds the deal `${day}|swipe` (Round.tsx), as here.
  const items = (cards: StoredCard[]) =>
    cards.map((card) => ({ card, reask: false, game: 'swipe' as const, stage: 0 }));
  const deal = (cards: StoredCard[], seed: string) =>
    startSwipes(items(cards), cards, seededRandom(seed)).firstPass;

  // plan "Tests" (:87-88) "every stuck word's first question before any other word's first
  // question, and stuck seconds before other seconds (twins still apart)"; design.md:64. Today's
  // order mixes them, and o2's 3 lapses pin the threshold (D7 "4+").
  const cards = [
    word('o0', 0, true),
    word('s0', 4, true),
    word('o1', 1, true),
    word('s1', 5, true),
    word('o2', 3, true),
    word('s2', 9, true),
  ];
  const stuck = (key: string) => key.startsWith('s');
  it.each(['2026-10-05|swipe', '2026-12-25|swipe', '2027-01-01|swipe'])(
    'seed %s: stuck firsts, other firsts, stuck seconds, other seconds; no word twice running',
    (seed) => {
      const order = deal(cards, seed).map((question) => question.card.key);
      expect(order).toHaveLength(12);
      const [sFirst, oFirst, sSecond, oSecond] = [0, 3, 6, 9].map((at) => order.slice(at, at + 3));
      expect(sFirst.every(stuck), `stuck firsts lead: ${order}`).toBe(true);
      expect(oFirst.some(stuck), `then the others' firsts: ${order}`).toBe(false);
      expect(sSecond.every(stuck), `then stuck seconds: ${order}`).toBe(true);
      expect(oSecond.some(stuck), `then the others' seconds: ${order}`).toBe(false);
      expect(new Set(order.slice(0, 6)).size).toBe(6);
      expect(new Set(order.slice(6)).size).toBe(6);
      expect(order.every((key, i) => i === 0 || key !== order[i - 1])).toBe(true);
    },
  );

  // plan "Tests" (:88-89) "with no stuck word the deal is unchanged for a seed (compared with
  // today's deal)"; plan Step 1 (:33-35) "an empty shuffle draws nothing". The literal is base
  // 3b78056's deal for this seed (captured once from the unchanged code), so it passes at base
  // on purpose: a control. Lapses [0, 1, 2, 3, 0, 3]: none stuck.
  it("with no stuck word the deal is today's, question for question", () => {
    const plain = [0, 1, 2, 3, 0, 3].map((lapses, i) => word(`w${i}`, lapses, true));
    const dealt = deal(plain, '2026-10-05|swipe').map((q) => [q.card.key, q.truth, q.wrong]);
    expect(dealt).toEqual([
      ['w0', false, 'meaning w4'],
      ['w3', true, 'meaning w1'],
      ['w2', false, 'meaning w1'],
      ['w4', true, 'meaning w1'],
      ['w5', true, 'meaning w2'],
      ['w1', true, 'meaning w4'],
      ['w2', true, 'meaning w1'],
      ['w5', false, 'meaning w2'],
      ['w4', false, 'meaning w1'],
      ['w0', true, 'meaning w4'],
      ['w3', false, 'meaning w1'],
      ['w1', false, 'meaning w4'],
    ]);
  });
});
