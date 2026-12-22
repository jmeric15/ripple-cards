import { describe, expect, it } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { todayRounds } from './rounds';

// Acceptance, plan.md step 1 (round floor). request.md:65 "Raise the floor (A round has about 10
// cards or more: under 20 cards = 1 round, 20–29 = 2, 30+ = 3. Only early and light days change.
// No setting, still up to 3.)"; request.md:90 "ROUND_MIN 5 → 10 (under 20 cards one round, 20–29
// two, 30+ three)". N = the day's queue: reviews + new cards (request.md:29). Expected values are
// literals from those lines.

const keys = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
const card = (key: string): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [] },
  ...{ archived: false, createdAt: 1 },
});
const dayOf = (reviews: number, fresh = 0): DayRecord => ({
  ...{ day: '2026-12-22', reviews: keys('r', reviews), newCards: keys('n', fresh) },
  ...{ typing: [], answered: {} },
});
const roundsOf = (reviews: number, fresh = 0) => {
  const day = dayOf(reviews, fresh);
  return todayRounds(day, [...day.reviews, ...day.newCards].map(card));
};
const sizes = (reviews: number, fresh = 0) => roundsOf(reviews, fresh).map((r) => r.cards.length);

describe('todayRounds: rounds of about 10 cards or more (plan step 1)', () => {
  // request.md:65 / :90 "under 20 cards = 1 round, 20–29 = 2, 30+ = 3"
  it.each([
    [10, 1],
    [19, 1],
    [20, 2],
    [29, 2],
    [30, 3],
  ])('a day of %i review cards makes %i round(s)', (n, want) => {
    expect(roundsOf(n)).toHaveLength(want);
  });

  // request.md:65 "Only early and light days change": a light day of 15 cards is one round, not 3
  it('keeps a light day of 15 cards in one round of all 15', () => {
    expect(sizes(15)).toEqual([15]);
  });

  // request.md:65 "still up to 3"
  it.each([45, 60, 120])('a big day of %i cards is still 3 rounds', (n) => {
    expect(roundsOf(n)).toHaveLength(3);
    expect(sizes(n).reduce((a, b) => a + b, 0)).toBe(n);
  });

  // request.md:65 "A round has about 10 cards or more" (reviews only, so the even split shows)
  it.each([
    [20, [10, 10]],
    [29, [15, 14]],
    [30, [10, 10, 10]],
  ])('a day of %i review cards splits into rounds of %j', (n, want) => {
    expect(sizes(n)).toEqual(want);
  });

  // request.md:29 N counts the whole queue, new words included; request.md:65 "under 20 = 1 round"
  it('counts new words in the queue: 10 reviews + 9 new = 19 cards make one round', () => {
    expect(roundsOf(10, 9)).toHaveLength(1);
    expect(sizes(10, 9)).toEqual([19]);
  });

  // request.md:65 "20–29 = 2": 12 reviews + 8 new = 20 cards make two rounds
  it('12 reviews + 8 new = 20 cards make two rounds', () => {
    expect(roundsOf(12, 8)).toHaveLength(2);
  });
});
