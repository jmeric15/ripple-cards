import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { baseKeyOf, isReverseKey, reverseKey, reverseOf } from '../cards/reverse';
import type { ReviewGame } from '../schedule/stage';
import type { DayRecord, StoredCard } from '../storage/db';
import { levelRounds, type LevelRound } from './rounds';

// Acceptance, M14 14.2 "Rounds by level, engine (inert)" (plan.md v3 "Tests"; each test's source
// line is in acceptance/index.md). request.md:20 "Do again but each round corresponds to each
// level"; :18 "why not different level sections?"; :55-57 (Q5) "the swipe words still swipe as the
// last part of the Recognise round". Design "Rounds: one per level, easiest first" (design.md:24-28);
// milestone plan :87-93. Expected tables are worked by hand from those rules, never recomputed.
//
// Keys: r* Recognise (stored choice), b* Build (unscramble), c* Recall (hint) and m* Master (typing)
// reviews; n* new words. No card has an example, so none plays Pick the word or a sentence game; a
// back "back <key>; shared" gives no word a false meaning, so none swipes (the 13.7c-2 trick), and
// `swipe` gives each word a meaning of its own instead.

const DAY = '2026-10-05'; // literal, under TZ=UTC (beforeEach): the Swipe draw is seeded by the day
const STORED: Record<string, ReviewGame> = { r: 'choice', b: 'unscramble', c: 'hint', m: 'typing' };
const keys = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);

interface Spec {
  r?: number;
  b?: number;
  c?: number;
  m?: number;
  fresh?: number;
  /** Forward keys whose back-to-front card is a review too, at the forward key's level. */
  rev?: string[];
  answered?: string[];
  archived?: string[];
  /** Each word a meaning of its own, so Recognise words can swipe. */
  swipe?: boolean;
  day?: string;
  /** A front by key: an edit. */
  fronts?: Record<string, string>;
}

function dayOf(s: Spec): { day: DayRecord; cards: StoredCard[] } {
  const forward = [
    ...keys('r', s.r ?? 0),
    ...keys('b', s.b ?? 0),
    ...keys('c', s.c ?? 0),
    ...keys('m', s.m ?? 0),
  ];
  const rev = s.rev ?? [];
  const reviews = [...forward, ...rev.map(reverseKey)];
  const newCards = keys('n', s.fresh ?? 0);
  const day: DayRecord = {
    ...{ day: s.day ?? DAY, reviews, newCards },
    games: Object.fromEntries(reviews.map((key) => [key, STORED[baseKeyOf(key)[0]]])),
    answered: Object.fromEntries((s.answered ?? []).map((key) => [key, 'right' as const])),
  };
  const words = [...new Set([...forward, ...newCards, ...rev])].map((key): StoredCard => ({
    ...{ key, front: s.fronts?.[key] ?? key, tags: [], createdAt: 1 },
    back: s.swipe ? `meaning ${key}` : `back ${key}; shared`,
    archived: s.archived?.includes(key) ?? false,
  }));
  return { day, cards: [...words, ...words.filter((w) => rev.includes(w.key)).map(reverseOf)] };
}

const keysOf = (cards: StoredCard[]) => cards.map((card) => card.key);

/**
 * levelRounds, checked on every row (plan r1 c-1): every live review and new word sits in exactly
 * one stage of one round and archived cards in none ("Day complete" counts live keys on its own);
 * a round's cards are its stages' in order, and no stage is empty ("No cards, no round").
 */
function rounds(day: DayRecord, cards: StoredCard[]): LevelRound[] {
  const list = levelRounds(day, cards);
  const live = new Set(keysOf(cards.filter((card) => !card.archived)));
  const placed = list.flatMap((r) => r.stages.flatMap((stage) => keysOf(stage.cards)));
  const expected = [...day.reviews, ...day.newCards].filter((key) => live.has(key));
  const sorted = (list: string[]) => [...list].sort((a, b) => a.localeCompare(b));
  expect(sorted(placed), 'every live card in exactly one stage').toEqual(sorted(expected));
  for (const r of list) {
    expect(keysOf(r.cards)).toEqual(r.stages.flatMap((stage) => keysOf(stage.cards)));
    expect(r.stages.every((stage) => stage.cards.length > 0)).toBe(true);
  }
  return list;
}

const play = (s: Spec) => {
  const { day, cards } = dayOf(s);
  return rounds(day, cards);
};
/** Each round as `level[game n, …]`, joined by " | ". */
const summary = (list: LevelRound[]) =>
  list
    .map((r) => `${r.level}[${r.stages.map((s) => `${s.game} ${s.cards.length}`).join(', ')}]`)
    .join(' | ');
const levelsOf = (list: LevelRound[]) => list.map((r) => r.level);

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('levelRounds: a round per level, easiest first (plan step 1)', () => {
  // request.md:20; design.md:24-25 "New words · Recognise · Sort · Build · Recall · Master";
  // milestone plan :88 "Reviews dealt by stored game"
  it('plays New words, Recognise, Build, Recall and Master in that order, whatever the queue order', () => {
    const { day, cards } = dayOf({ r: 10, b: 10, c: 10, m: 10, fresh: 5 });
    const list = rounds({ ...day, reviews: [...day.reviews].reverse() }, cards);
    expect(summary(list)).toBe(
      'new[matching 5] | recognise[choice 10] | build[unscramble 10] | recall[hint 10] | master[typing 10]',
    );
    expect(list.map((r) => r.stages.map((stage) => stage.intro ?? false))).toEqual([
      [true],
      [false],
      [false],
      [false],
      [false],
    ]);
  });

  // design.md:28 "A level with nothing due has no round"; milestone plan :91 "No cards, no round"
  // Columns: Recognise, Build, Recall, Master reviews, new words, then the rounds.
  it.each([
    [0, 0, 0, 0, 0, ''],
    [0, 0, 0, 0, 5, 'new[matching 5]'],
    [10, 0, 10, 0, 0, 'recognise[choice 10] | recall[hint 10]'],
    [0, 5, 0, 0, 0, 'build[unscramble 5]'],
    [0, 0, 0, 7, 4, 'new[matching 4] | master[typing 7]'],
  ])('%i R + %i B + %i C + %i M + %i new → "%s"', (r, b, c, m, fresh, want) => {
    expect(summary(play({ r, b, c, m, fresh }))).toBe(want);
  });

  // design.md:28; milestone plan :91. The archived cards sit in no stage (rounds()).
  it('gives a level whose cards are all archived no round, and drops archived cards', () => {
    const archived = ['r0', 'b0', 'b1', 'b2'];
    expect(summary(play({ r: 10, b: 3, archived }))).toBe('recognise[choice 9]');
  });

  // milestone plan :92 "Both directions": a back-to-front review keeps its level, and plays no
  // Spell the word or sentence game (playedGame), so Build asks it as Multiple choice
  it('deals back-to-front reviews to their level too', () => {
    const list = play({ r: 10, b: 5, c: 4, rev: ['b0', 'c0'] });
    expect(summary(list)).toBe(
      'recognise[choice 10] | build[choice 1, unscramble 5] | recall[hint 5]',
    );
  });
});

describe('levelRounds: Recognise and Sort (design.md:25-27, Q5)', () => {
  // design.md:26-27 "when Recognise has more than 15 cards it splits by game, Recognise (Choice, Pick
  // the word) then Sort (swipe); with 15 or fewer, Recognise is one round"; request.md:55-57 (Q5)
  it('splits 16 Recognise cards into Recognise then Sort; 15 are one round ending with Swipe', () => {
    const sixteen = play({ r: 16, b: 5, swipe: true });
    expect(levelsOf(sixteen)).toEqual(['recognise', 'sort', 'build']);
    const [recognise, sort, build] = sixteen;
    expect(recognise.cards.length).toBeGreaterThanOrEqual(4);
    expect(sort.cards.length).toBeGreaterThanOrEqual(4);
    expect(recognise.cards.length + sort.cards.length).toBe(16);
    expect(sort.stages.map((stage) => stage.game)).toEqual(['swipe']);
    expect(recognise.stages.map((stage) => stage.game)).not.toContain('swipe');
    expect(summary([build])).toBe('build[unscramble 5]');

    const fifteen = play({ r: 15, b: 5, swipe: true });
    expect(levelsOf(fifteen)).toEqual(['recognise', 'build']);
    expect(fifteen[0].stages.map((stage) => stage.game)).toEqual(['choice', 'swipe']);
    expect(fifteen[0].cards).toHaveLength(15);
  });

  // PLAN PICK (plan step 1.3 "Sort", r1 a-1, r2 c-1): split only when both parts have 4 or more,
  // so Sort never holds Multiple choice. Probed key: on 2026-10-01, 14 of these 16 words swipe; the
  // outline's letter gave sort[choice 2, swipe 14].
  it('keeps 16 Recognise cards one round when the non-swipe part is under 4', () => {
    expect(summary(play({ r: 16, swipe: true, day: '2026-10-01' }))).toBe(
      'recognise[choice 2, swipe 14]',
    );
  });

  // milestone plan :92 "Both directions"; plan step 1.3 "Back-to-front cards never swipe, so they
  // stay in Recognise"
  it('keeps back-to-front cards in Recognise, never in Sort', () => {
    const list = play({ r: 16, rev: keys('r', 4), swipe: true });
    expect(levelsOf(list)).toEqual(['recognise', 'sort']);
    const [recognise, sort] = list;
    expect(keysOf(recognise.stages[0].cards)).toEqual(
      expect.arrayContaining(keys('r', 4).map(reverseKey)),
    );
    expect(keysOf(sort.cards).some(isReverseKey)).toBe(false);
  });

  // Small-Sort row (plan "Tests", optional), PLAN PICK both parts ≥ 4: 16 Recognise cards of which
  // only 3 are forward, so at most 3 swipe and there is no Sort round
  it('keeps Recognise whole when at most 3 of its 16 cards could swipe', () => {
    const list = play({ r: 3, rev: keys('r', 13), swipe: true });
    expect(levelsOf(list)).toEqual(['recognise']);
    expect(keysOf(list[0].stages[0].cards)).toEqual(
      expect.arrayContaining(keys('r', 13).map(reverseKey)),
    );
  });
});

describe('levelRounds: small rounds merge (design.md:27-28)', () => {
  // design.md:27-28 "A round of fewer than 4 cards joins the round before it"; milestone plan :90-91
  // "(the first joins the next); New words never merges". A merged round is staged by game (one
  // stage per game, PLAYED_STAGES order) and keeps the receiving round's level: PLAN PICK.
  // Columns: Recognise, Build, Recall, Master reviews, new words, then the rounds.
  it.each([
    // 3 cards join the round before
    [10, 3, 0, 0, 0, 'recognise[choice 10, unscramble 3]'],
    // 4 cards stay their own round (the boundary)
    [10, 4, 0, 0, 0, 'recognise[choice 10] | build[unscramble 4]'],
    [0, 4, 3, 0, 0, 'build[unscramble 4, hint 3]'],
    // a first round of 3 joins the next
    [3, 10, 0, 0, 0, 'build[choice 3, unscramble 10]'],
    [2, 0, 0, 10, 0, 'master[choice 2, typing 10]'],
    // two small rounds in a row join the same round
    [10, 3, 3, 0, 0, 'recognise[choice 10, unscramble 3, hint 3]'],
    [10, 3, 10, 3, 0, 'recognise[choice 10, unscramble 3] | recall[hint 10, typing 3]'],
    // PLAN PICK merge order: easiest first, then a first round still small joins the next
    [2, 2, 0, 10, 0, 'recognise[choice 2, unscramble 2] | master[typing 10]'],
    [3, 3, 3, 3, 0, 'recognise[choice 3, unscramble 3, hint 3, typing 3]'],
    // New words of 3 stays separate (its game: Multiple choice, under a matching board's 4)
    [10, 0, 0, 0, 3, 'new[choice 3] | recognise[choice 10]'],
    // a lone review round of 3 stays, beside New words or alone
    [3, 0, 0, 0, 10, 'new[matching 10] | recognise[choice 3]'],
    [0, 0, 0, 3, 0, 'master[typing 3]'],
    // 14.3a-2 (from mixed-rounds): a deck of 3 distinct backs flips, reviews and new words alike
    [2, 0, 0, 0, 1, 'new[flip 1] | recognise[flip 2]'],
  ])('%i R + %i B + %i C + %i M + %i new → "%s"', (r, b, c, m, fresh, want) => {
    expect(summary(play({ r, b, c, m, fresh }))).toBe(want);
  });

  // Gate 1 answer (request.md:84-86): a small round after Sort skips it and joins Recognise, so
  // Sort stays "the swipe round inside the Recognise level". The swipe split is seeded by the day.
  it('passes a small round after Sort on to Recognise, so Sort holds only Swipe', () => {
    const list = play({ r: 16, b: 3, swipe: true });
    expect(levelsOf(list)).toEqual(['recognise', 'sort']);
    const [recognise, sort] = list;
    expect(sort.stages.map((stage) => stage.game)).toEqual(['swipe']);
    expect(recognise.stages.map((stage) => stage.game)).toEqual(['choice', 'unscramble']);
    expect(new Set(keysOf(recognise.stages[1].cards))).toEqual(new Set(keys('b', 3)));
    expect(recognise.stages[0].cards.length).toBeGreaterThanOrEqual(4);
    expect(sort.cards.length).toBeGreaterThanOrEqual(4);
    expect(recognise.stages[0].cards.length + sort.cards.length).toBe(16);
  });
});

describe('levelRounds: answers and edits (milestone plan :93)', () => {
  // PLAN PICK (plan step 1.3 "sizes count answered cards"; 13.7c-2 handoff: the Swipe draw covers
  // the whole level, answered words included, so Stop and Continue don't regroup)
  it('counts answered cards towards sizes, so answering never regroups', () => {
    const build = play({ r: 10, b: 4, answered: keys('b', 4) });
    expect(summary(build)).toBe('recognise[choice 10] | build[unscramble 4]');
    expect(build[1]).toMatchObject({ done: 4, total: 4, right: 4, complete: true });

    const before = play({ r: 16, swipe: true });
    expect(levelsOf(before)).toEqual(['recognise', 'sort']);
    expect(summary(play({ r: 16, swipe: true, answered: keys('r', 10) }))).toBe(summary(before));
  });

  // milestone plan :88 "Reviews dealt by stored game, staged by played game", :93 "edits": a Build
  // word edited to "aa" makes no puzzle (one letter twice), so it plays Multiple choice, in Build
  it('keeps an edited card in its round, staged by the game it plays now', () => {
    expect(summary(play({ r: 10, b: 5, fronts: { b0: 'aa' } }))).toBe(
      'recognise[choice 10] | build[choice 1, unscramble 4]',
    );
  });
});

describe('levelRounds: estimates (milestone plan :92 "Each round carries its level and estimate")', () => {
  // Seconds a card not yet answered (rounds.ts SECONDS): new words 20, Multiple choice 8, Spell the
  // word 12, hint 12, typing 15. Worked by hand.
  it('estimates each round from its unanswered cards', () => {
    const list = play({ r: 10, b: 5, c: 4, m: 4, fresh: 5, answered: ['r0', 'r1', 'b0'] });
    expect(list.map((r) => [r.level, r.estimate])).toEqual([
      ['new', 100], // 5 × 20
      ['recognise', 64], // 8 × 8
      ['build', 48], // 4 × 12
      ['recall', 48], // 4 × 12
      ['master', 60], // 4 × 15
    ]);
    // a merged round adds its stages': 10 × 8 + 3 × 12
    expect(play({ r: 10, b: 3 })[0].estimate).toBe(116);
  });
});
