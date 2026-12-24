import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { cardStage, MATURE_DAYS, reviewGames, TYPING_DAYS } from './stage';

// M9 7.2: typingKeys became reviewGames; these pins read its typed keys (M9 7.3: hint typing
// included), in key order.
const typingKeys = (keys: string[], cards: StoredCard[]) =>
  Object.entries(reviewGames(keys, cards)).flatMap(([key, game]) =>
    game === 'typing' || game === 'hint' ? [key] : [],
  );

// Acceptance, plan.md Step 1 (stage.ts). request.md:16 "the game depends on how well the cards are
// known"; request.md:18 "Learning: multiple choice, then typing as the gaps grow"; request.md:19
// "Learnt (21 days or more): typing". plan.md:7 interval = schedule.due − schedule.lastReview.
const DAY = 86_400_000;
const OLD = Date.UTC(2025, 0, 1);
const card = (key: string, intervalDays?: number): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: OLD },
  ...(intervalDays === undefined
    ? {}
    : {
        schedule: {
          ...{ due: OLD + intervalDays * DAY, lastReview: OLD },
          ...{ stability: 3, difficulty: 5, reps: 1, lapses: 0 },
        },
      }),
});

describe('stage constants', () => {
  // request.md:19 "Learnt (21 days or more)"; plan.md:8 MATURE_DAYS = 21; plan.md:9 TYPING_DAYS = 7
  it('learnt starts at 21 days and typing at 7', () => {
    expect([MATURE_DAYS, TYPING_DAYS]).toEqual([21, 7]);
  });
});

describe('cardStage', () => {
  // plan.md:8 'new' (no schedule); plan.md:17 test "no schedule"
  it('a card with no schedule is new', () => {
    expect(cardStage(card('n'))).toBe('new');
  });

  // plan.md:8 'learning' (interval < 21 d) · 'learnt' (≥ 21 d); request.md:19 "21 days or more";
  // plan.md:17 boundaries 0, 6.99, 7, 20.99, 21 days
  it.each([
    [0, 'learning'],
    [6.99, 'learning'],
    [7, 'learning'],
    [20.99, 'learning'],
    [21, 'learnt'],
  ])('an interval of %s days is %s', (days, stage) => {
    expect(cardStage(card('c', days))).toBe(stage);
  });
});

describe('typingKeys', () => {
  // plan.md:9 "the keys whose card plays typing … per card the rule is interval ≥ TYPING_DAYS = 7 d;
  // every learnt card therefore plays typing"; request.md:18 "typing as the gaps grow".
  // Boundaries from plan.md:17 (0, 6.99, 7, 20.99, 21 days).
  it.each([
    [0, false],
    [6.99, false],
    [7, true],
    [20.99, true],
    [21, true],
  ])('a review with an interval of %s days plays typing: %s', (days, typing) => {
    expect(typingKeys(['c'], [card('c', days)])).toEqual(typing ? ['c'] : []);
  });

  // plan.md:9 "the keys whose card plays typing"; plan.md:11 new words play matching, not typing;
  // plan.md:21 "subset of reviews, same order" (the queue's list is built by this one helper)
  it('keeps the order of the keys and leaves out new cards and keys with no card', () => {
    const cards = [card('t1', 30), card('m', 2), card('t2', 7), card('n')];
    expect(typingKeys(['t2', 'm', 'gone', 't1', 'n'], cards)).toEqual(['t2', 't1']);
  });

  // plan.md:9 keys in, keys out: none given, none returned
  it('returns no keys for none', () => {
    expect(typingKeys([], [card('t', 30)])).toEqual([]);
  });
});
