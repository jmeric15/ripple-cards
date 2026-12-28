import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { wordsMet } from '../stats/stats';
import { keyDate } from './history';

// Acceptance, plan Step 1 "Progress numbers" (LT1: rightAnswers, bestStreak and metByWeek went with
// Since you started and Today so far). request.md:134 roadmap T2.1 "Words met with a growth
// line by week, right answers, mastered, best streak"; request.md:140-147 milestone step 2.1.
const DAY = 86_400_000;
/** A card; `gapDays` sets due − lastReview (absent = never answered, Meet; 30 = Master). */
const card = (key: string, gapDays?: number): StoredCard => ({
  ...{ key, front: key, back: key, tags: [], archived: false, createdAt: 1 },
  ...(gapDays !== undefined && {
    schedule: {
      ...{ due: gapDays * DAY, lastReview: 0 },
      ...{ stability: 3, difficulty: 5, reps: 1, lapses: 0 },
    },
  }),
});

describe('keyDate', () => {
  afterEach(() => vi.unstubAllEnvs());
  // request.md:160 kicker "SINCE YOU STARTED · 3 OCT": a start of 3 October reads 3 Oct anywhere.
  it('formats a day key as its own date, even west of UTC', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    expect(keyDate('2026-10-03', { day: 'numeric', month: 'short' })).toBe('3 Oct');
  });
});

// request.md:155 Q5 "words met": a word is met once answered, so a Meet (never answered) card isn't.
describe('wordsMet', () => {
  it('counts answered cards, not Meet', () => {
    expect(wordsMet([card('m'), card('r', 1), card('x', 30)])).toBe(2);
  });
});
