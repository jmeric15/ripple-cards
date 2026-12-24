import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { buildDailyQueue } from './queue';

// Acceptance, plan.md Step 2: "buildDailyQueue returns `typing` too (subset of reviews, same
// order)"; plan.md:9 a review plays typing when its interval (due − lastReview) is ≥ 7 days.
// request.md:18 "Learning: multiple choice, then typing as the gaps grow"; request.md:19 "Learnt
// (21 days or more): typing".
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 0, 15, 12); // 2026-01-15 12:00 in the pinned UTC zone
const OLD = Date.UTC(2025, 0, 1);

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('UTC');
});
afterEach(() => vi.unstubAllEnvs());

const fresh = (key: string, createdAt = OLD): StoredCard => ({
  ...{ key, front: key, back: key, tags: [], archived: false, createdAt },
});
/** A review due at `due` whose interval is `days` days. */
const review = (key: string, due: number, days: number): StoredCard => ({
  ...fresh(key),
  schedule: { due, lastReview: due - days * DAY, stability: 3, difficulty: 5, reps: 1, lapses: 0 },
});

describe('buildDailyQueue typing', () => {
  // plan.md:20–21 typing = "review keys that play typing … subset of reviews, same order". Reviews
  // run oldest due first (existing rule), so the order is z, y, x, w, not key order. Intervals: z 30 d
  // (learnt), y 2 d, x 7 d (the boundary), w 6.99 d. "later" isn't due today; n1 is new.
  it('lists the due reviews with an interval of 7 days or more, in review order', () => {
    const cards = [
      review('x', NOW - 2 * DAY, 7),
      review('w', NOW - 1 * DAY, 6.99),
      review('z', NOW - 4 * DAY, 30),
      review('y', NOW - 3 * DAY, 2),
      review('later', NOW + 3 * DAY, 30),
      fresh('n1'),
    ];
    expect(buildDailyQueue(cards, NOW, 10)).toEqual({
      reviews: ['z', 'y', 'x', 'w'],
      newCards: ['n1'],
      games: { z: 'typing', y: 'choice', x: 'hint', w: 'unscramble' }, // M9 7.2 games; 7.3 hint; 7.4 unscramble
    });
  });

  // plan.md:21 typing is a subset of reviews: no reviews, no typing
  it('is empty when there are no reviews', () => {
    expect(buildDailyQueue([fresh('n1')], NOW, 10)).toEqual({
      reviews: [],
      newCards: ['n1'],
      games: {},
    });
  });

  // plan.md:10 "Reviews under 7 d play multiple choice"
  // M9 7.4: Build (3 days or more) stores unscramble.
  it('is empty when every review is under 7 days', () => {
    const cards = [review('a', NOW - DAY, 1), review('b', NOW - DAY, 6.99)];
    expect(buildDailyQueue(cards, NOW, 10).games).toEqual({ a: 'choice', b: 'unscramble' });
  });
});
