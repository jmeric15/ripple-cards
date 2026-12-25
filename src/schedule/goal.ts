import { SECONDS } from './pace';
import { assertNewPerDay } from './queue';

/** The daily time goal, in minutes. */
type GoalMinutes = 10 | 15 | 20;

/**
 * How long a day of Ripple should take. A record, not a number, so a caller still passing New
 * cards per day (a number) fails to compile.
 */
export interface Goal {
  readonly minutes: GoalMinutes;
}

/** New words come in batches of one Matching board (BOARD_MAX in today/matching.ts). */
export const NEW_WORDS_BATCH = 5;
/** At most this many new words a day, however much of the goal reviews leave. */
export const NEW_WORDS_A_DAY_MAX = 10;
// The old New cards per day setting's mapping (plan gate answer 3): up to 4 → 10 min, up to 10
// (the old default) → 15 min, more → 20 min.
const SHORT_GOAL_UP_TO = 4;
const DEFAULT_GOAL_UP_TO = 10;

/**
 * How many new words fit `goal` after `reviewSeconds` of reviews: whole batches of NEW_WORDS_BATCH
 * (SECONDS.new each) in the time left, at most NEW_WORDS_A_DAY_MAX; none when reviews fill the goal.
 * Throws a RangeError unless `reviewSeconds` is a finite number from 0.
 */
export function newWordsFor(reviewSeconds: number, goal: Goal): number {
  if (!Number.isFinite(reviewSeconds) || reviewSeconds < 0) {
    throw new RangeError(`reviewSeconds must be a finite number from 0, got ${reviewSeconds}`);
  }
  const left = goal.minutes * 60 - reviewSeconds;
  const batches = Math.max(0, Math.floor(left / (NEW_WORDS_BATCH * SECONDS.new)));
  return Math.min(batches * NEW_WORDS_BATCH, NEW_WORDS_A_DAY_MAX);
}

/**
 * The goal a stored New cards per day setting becomes: 0–4 → 10 min, 5–10 → 15, 11+ → 20. A stored
 * 0 gets new words again: the goal has no "none". Throws a RangeError unless `newPerDay` is a whole
 * number from 0 to NEW_PER_DAY_MAX.
 */
export function goalFromNewPerDay(newPerDay: number): Goal {
  assertNewPerDay(newPerDay);
  if (newPerDay <= SHORT_GOAL_UP_TO) return { minutes: 10 };
  return newPerDay <= DEFAULT_GOAL_UP_TO ? { minutes: 15 } : { minutes: 20 };
}
