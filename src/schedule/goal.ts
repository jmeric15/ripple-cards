import type { StoredCard } from '../storage/db';
import { nextLocalMidnight } from './day';
import { SECONDS, type OwnPace } from './pace';
import { assertNewPerDay, buildDailyQueue, type DailyQueue } from './queue';
import { storedGame, type ReviewGame } from './stage';

/** The daily goals Ripple offers, in minutes, shortest first. */
export const GOAL_MINUTES = [10, 15, 20] as const;
/** A daily goal's minutes: one of GOAL_MINUTES. */
export type GoalMinutes = (typeof GOAL_MINUTES)[number];

/**
 * The new words a day each goal is expected to give: its typical day, as GOAL_ESTIMATES shows it and
 * Today's running-low notice counts days by. From the design's simulation, not measurements.
 */
export const GOAL_NEW_WORDS_A_DAY: Readonly<Record<GoalMinutes, number>> = { 10: 4, 15: 6, 20: 9 };

/**
 * What each goal is expected to give, as the first run and Settings show it. Estimates from the
 * design's simulation of a model learner (default FSRS, guessed seconds per game), not measurements.
 */
export const GOAL_ESTIMATES: Readonly<Record<GoalMinutes, string>> = {
  10: `About ${GOAL_NEW_WORDS_A_DAY[10]} new words a day · 900 words in 6 months`,
  15: `About ${GOAL_NEW_WORDS_A_DAY[15]} new words a day · 1,350 words in 6 months`,
  20: `About ${GOAL_NEW_WORDS_A_DAY[20]} new words a day · 1,700 words in 6 months`,
};

/**
 * How long a day of Ripple should take. A record, not a number, so a caller still passing New
 * cards per day (a number) fails to compile.
 */
export interface Goal {
  readonly minutes: GoalMinutes;
}

/** The goal before one is chosen: the one the old default of 10 new cards a day gave. */
export const DEFAULT_GOAL: Goal = { minutes: 15 };

/** Whether `value` is a goal: an object whose `minutes` is one of GOAL_MINUTES (stored data). */
export const isGoal = (value: unknown): value is Goal =>
  typeof value === 'object' &&
  value !== null &&
  (GOAL_MINUTES as readonly unknown[]).includes((value as { minutes?: unknown }).minutes);

/** New words come in batches of one Matching board: BOARD_MAX in today/matching.ts reads this. */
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
  return newPerDay <= DEFAULT_GOAL_UP_TO ? DEFAULT_GOAL : { minutes: 20 };
}

/**
 * A review's seconds by its stored game. A hint review counts as the slowest Recall game (Recall
 * plays Fill the gap or Sentence builder when they fit), so the goal never runs below the rows.
 */
export const REVIEW_SECONDS: Readonly<Record<ReviewGame, number>> = {
  choice: SECONDS.review,
  unscramble: SECONDS.unscramble,
  hint: Math.max(SECONDS.gap, SECONDS.sentence, SECONDS.hint),
  typing: SECONDS.typing,
};

/** A review's seconds by its stored game: the user's own pace where measured, else the guess. */
export const reviewSeconds = (game: ReviewGame, pace: OwnPace): number =>
  pace[game] ?? REVIEW_SECONDS[game];

/**
 * How many new words fit `goal` after `reviews`, each timed by its game in `games` (storedGame) at
 * `pace` (required: a forgotten pace would change the day's words).
 */
export function newCapFor(
  reviews: string[],
  games: Record<string, ReviewGame>,
  goal: Goal,
  pace: OwnPace,
): number {
  const seconds = reviews.reduce(
    (sum, key) => sum + reviewSeconds(storedGame(games, key), pace),
    0,
  );
  return newWordsFor(seconds, goal);
}

/**
 * The day's queue under `goal` at `pace`: every review buildDailyQueue takes, then the new words
 * that fit what they leave of it. Throws buildDailyQueue's RangeError if `now` isn't a finite time.
 */
export function queueFor(cards: StoredCard[], now: number, goal: Goal, pace: OwnPace): DailyQueue {
  const reviewsOnly = buildDailyQueue(cards, now, 0);
  const cap = newCapFor(reviewsOnly.reviews, reviewsOnly.games, goal, pace);
  return cap === 0 ? reviewsOnly : buildDailyQueue(cards, now, cap);
}

/**
 * How many cards tomorrow's queue would hold under `goal` at `pace` as the cards stand now: its
 * reviews (overdue ones included) plus its new words. Throws queueFor's RangeError.
 */
export function tomorrowCount(cards: StoredCard[], now: number, goal: Goal, pace: OwnPace): number {
  const queue = queueFor(cards, nextLocalMidnight(now), goal, pace);
  return queue.reviews.length + queue.newCards.length;
}
