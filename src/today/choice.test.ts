import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { backPool, CHOICE_COUNT, gameFor, questionFor, seededRandom } from './choice';

// Sources: plan.md Step 3 (the property list) and the 8b outline's choice.ts bullet (signatures,
// pool rules, per-deck fallback, seed `${dayKey}|${cardKey}`, re-ask reshuffles); request.md
// "distractors taken from other cards. It needs at least 4 cards in total; with fewer, the round
// falls back to a flip card".
const card = (back: string, i: number, archived = false): StoredCard => ({
  ...{ key: `k${i}`, front: `front ${i}`, back },
  ...{ tags: [], archived, createdAt: 1 },
});
const deck = (...backs: string[]) => backs.map((b, i) => card(b, i));
// The pool's sameness rule as the outline states it: trim, NFC, case-fold.
const same = (s: string) => s.trim().normalize('NFC').toLowerCase();
const SEEDS = Array.from({ length: 30 }, (_, i) => `2026-03-${String(i + 1).padStart(2, '0')}|k0`);
// 'café' with a combining accent: the same text as 'café' once NFC-normalised.
const CAFE_NFD = 'café'.normalize('NFD');
const SIX = deck('cat', 'dog', 'fox', 'owl', 'bee', 'elk');

type Choice = { kind: 'choice'; options: string[]; answer: unknown };
const choice = (c: StoredCard, cards: StoredCard[], seed: string, reask = false): Choice => {
  const q = questionFor(c, backPool(cards), seed, reask);
  if (q.kind !== 'choice') throw new Error(`expected a choice question, got ${q.kind}`);
  return q as Choice;
};
// `answer` may be the right option's text or its index; the plan leaves that open.
const rightText = (q: Choice) =>
  typeof q.answer === 'number' ? q.options[q.answer] : String(q.answer);

describe('backPool and gameFor', () => {
  // outline: "distinct backs of active cards (trim, NFC, case-fold; first original text kept)"
  it.each([
    ['distinct backs', [card('cat', 0), card('dog', 1)], ['cat', 'dog']],
    ['skips archived cards', [card('cat', 0), card('dog', 1, true)], ['cat']],
    ['trim and case: first kept', deck('Cat', ' CAT ', 'dog', 'cat'), ['Cat', 'dog']],
    ['NFC: composed and decomposed é are one', deck('café', CAFE_NFD), ['café']],
  ])('%s', (_, cards, want) => {
    expect([...backPool(cards)]).toEqual(want);
  });

  // outline: "per deck: fewer than 4 distinct backs → flip"
  it.each([
    ['3 distinct backs', deck('cat', 'dog', 'fox'), 'flip'],
    ['4 distinct backs', deck('cat', 'dog', 'fox', 'owl'), 'choice'],
    ['4 cards, a duplicate back', deck('cat', 'dog', 'fox', 'dog'), 'flip'],
    ['4 cards, backs differing only in case', deck('cat', 'dog', 'fox', 'Fox '), 'flip'],
    ['4 backs, one archived', [...deck('cat', 'dog', 'fox'), card('owl', 3, true)], 'flip'],
  ])('%s → %s', (_, cards, game) => {
    expect(gameFor(backPool(cards))).toBe(game);
  });

  // request.md: "with fewer [than 4 cards], the round falls back to a flip card", for every card
  it('gives every card of a 3-back deck a flip question', () => {
    const cards = deck('cat', 'dog', 'fox');
    const kinds = cards.map((c) => questionFor(c, backPool(cards), SEEDS[0], false).kind);
    expect(kinds).toEqual(['flip', 'flip', 'flip']);
  });
});

describe('questionFor', () => {
  // M13 13.6a (Pick the word shares its dealing): the options a seed gives, as main 584e75a dealt
  // them, so a refactor can't reshuffle the questions open on the day it ships.
  it.each([
    ['2026-12-24|k-cat', false, ['bee', 'fox', 'cat', 'dog'], 2],
    ['2026-12-25|k-cat', false, ['bee', 'cat', 'dog', 'owl'], 1],
    ['2026-12-24|k-cat', true, ['dog', 'fox', 'cat', 'bee'], 2],
  ])('seed %s, re-ask %s: deals %j', (seed, reask, options, answer) => {
    const cat: StoredCard = { ...card('cat', 0), key: 'k-cat' };
    const pool = ['dog', 'cat', 'owl', 'fox', 'bee', 'cow'];
    expect(questionFor(cat, pool, seed, reask)).toEqual({ kind: 'choice', options, answer });
  });

  // Step 3: 4 options, exactly one correct, all distinct, never a duplicate of the right back
  // (duplicate, case-only and NFC-only different backs); request.md: distractors come from other
  // cards. Every card of a plain deck, and a card among its own variants, over 30 seeds.
  const DUPS = deck('cat', 'CAT', ' Cat', 'dog', 'fox', 'owl', CAFE_NFD, 'café');
  it.each([
    ...SIX.map((c) => [c.back, c, SIX] as const),
    ['cat among variants', DUPS[0], DUPS] as const,
    ['" Cat", not the spelling the pool kept', DUPS[2], DUPS] as const,
  ])('%s: well-formed over many seeds', (_, c, cards) => {
    for (const seed of SEEDS) {
      const q = choice(c, cards, seed);
      expect(q.options).toHaveLength(4);
      expect(new Set(q.options.map(same)).size).toBe(4);
      expect(same(rightText(q))).toBe(same(c.back));
      expect(q.options.filter((o) => same(o) === same(c.back))).toHaveLength(1);
      expect(q.options.every((o) => cards.some((other) => other.back === o))).toBe(true);
    }
  });

  // outline: "CHOICE_COUNT = 4"; worked example: exactly 4 distinct backs → the options are those 4
  it('uses all four backs of a 4-back deck', () => {
    const cards = deck('cat', 'dog', 'fox', 'owl');
    expect(CHOICE_COUNT).toBe(4);
    expect([...choice(cards[1], cards, SEEDS[0]).options].sort().join(' ')).toBe('cat dog fox owl');
  });

  // outline: seeded "so options survive re-renders, Stop and restart"; Step 3: "different seeds
  // differ over a sample"; a shuffle doesn't pin the right option's slot
  it('repeats for a seed and varies the options and the right slot across seeds', () => {
    expect(choice(SIX[0], SIX, SEEDS[3])).toEqual(choice(SIX[0], SIX, SEEDS[3]));
    const questions = SEEDS.map((seed) => choice(SIX[0], SIX, seed));
    expect(new Set(questions.map((q) => q.options.join('|'))).size).toBeGreaterThan(1);
    expect(new Set(questions.map((q) => q.options.indexOf(rightText(q)))).size).toBeGreaterThan(1);
  });

  // outline: "a re-ask shows the same options reshuffled"; Step 3: "a different order for at
  // least one seed"
  it('re-asks with the same options, reordered for some seed', () => {
    const pairs = SEEDS.map((seed) => [choice(SIX[0], SIX, seed), choice(SIX[0], SIX, seed, true)]);
    for (const [first, again] of pairs) {
      expect([...again.options].sort()).toEqual([...first.options].sort());
      expect(rightText(again)).toBe(rightText(first));
    }
    expect(pairs.some(([f, a]) => f.options.join('|') !== a.options.join('|'))).toBe(true);
  });
});

// outline: a seeded source (seed `${dayKey}|${cardKey}`), so the same seed gives the same numbers
it('seededRandom repeats for a seed, stays in [0, 1) and differs between seeds', () => {
  const draw = (seed: string, next = seededRandom(seed)) => [next(), next(), next(), next()];
  expect(draw('2026-03-10|a')).toEqual(draw('2026-03-10|a'));
  expect(draw('2026-03-10|a').every((x) => x >= 0 && x < 1)).toBe(true);
  expect(draw('2026-03-10|a')).not.toEqual(draw('2026-03-10|b'));
});
