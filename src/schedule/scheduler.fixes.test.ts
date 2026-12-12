import { describe, expect, it } from 'vitest';
import { buildDailyQueue } from './queue';
import { nextSchedule } from './scheduler';

// Review round 1: a clock set back, and a non-finite clock reading.
const T = Date.UTC(2026, 0, 15, 12);
const DAY = 86_400_000;

describe('nextSchedule with a clock that went backwards', () => {
  it('rates a card reviewed "in the future" as if answered at its last review', () => {
    const reviewed = nextSchedule(undefined, 'right', T);
    const answered = nextSchedule(reviewed, 'wrong', T - DAY);
    expect(answered.lapses).toBe(1);
    expect(answered.lastReview).toBe(T);
  });
});

describe('a clock reading that is not a finite number', () => {
  it.each([NaN, Infinity])('is refused by nextSchedule and buildDailyQueue (%s)', (now) => {
    expect(() => nextSchedule(undefined, 'right', now)).toThrow(RangeError);
    expect(() => buildDailyQueue([], now, 10)).toThrow(RangeError);
  });
});
