import type { StoredCard } from '../storage/db';
import { nextLocalMidnight } from './day';
import { SECONDS, type OwnPace } from './pace';
import { assertNewPerDay, buildDailyQueue, type DailyQueue } from './queue';
import { storedGame, type ReviewGame } from './stage';

/** The daily goal levels, in minutes, shortest first. */
export const GOAL_MINUTES = [5, 10, 15, 20, 30, 45] as const;
/** A daily goal's minutes: one of GOAL_MINUTES. */
export type GoalMinutes = (typeof GOAL_MINUTES)[number];

/**
 * The goals the first run and Settings offer until feat/goal-levels-screens names all six levels
 * and deletes this.
 */
export const OFFERED_GOAL_MINUTES = [10, 15, 20] as const satisfies readonly GoalMinutes[];

/** A goal level: its name, what it gives a model learner, and the most new words it lets in a day. */
export interface GoalLevel {
  /** As the first run and Settings show it, Ultralight to Hardcore. */
  readonly name: string;
  /** Its typical day's new words: GOAL_ESTIMATES shows it; Today's running-low notice counts by it. */
  readonly newWordsADay: number;
  /** New words in its first 6 months. */
  readonly wordsIn6Months: number;
  /** At most this many new words a day, however much of the goal reviews leave: whole boards. */
  readonly newWordsMax: number;
  /** Reviews a day 3 months in, for the levels heavy enough to warn about them. */
  readonly reviewsIn3Months?: number;
}

/**
 * Each level's estimates and maximum. Estimates from a model learner (default FSRS, guessed seconds
 * per game), not measurements: 5, 30 and 45 minutes from simulateGoal (progress/forecast.ts;
 * goal-simulation.acceptance.test.ts checks this table against it); 10, 15 and 20 are the design's,
 * which ran 6–12% above it and are kept as shown.
 */
export const GOAL_LEVELS: Readonly<Record<GoalMinutes, GoalLevel>> = {
  5: { name: 'Ultralight', newWordsADay: 2, wordsIn6Months: 400, newWordsMax: 5 },
  10: { name: 'Light', newWordsADay: 4, wordsIn6Months: 900, newWordsMax: 10 },
  15: { name: 'Regular', newWordsADay: 6, wordsIn6Months: 1350, newWordsMax: 10 },
  20: { name: 'Keen', newWordsADay: 9, wordsIn6Months: 1700, newWordsMax: 10 },
  30: {
    name: 'Intense',
    newWordsADay: 12,
    wordsIn6Months: 2300,
    newWordsMax: 15,
    reviewsIn3Months: 120,
  },
  45: {
    name: 'Hardcore',
    newWordsADay: 19,
    wordsIn6Months: 3600,
    newWordsMax: 25,
    reviewsIn3Months: 190,
  },
};

// en-GB, not the phone's region: a phone set to Germany would show "1.350".
const estimate = ({ newWordsADay, wordsIn6Months }: GoalLevel): string =>
  `About ${newWordsADay} new words a day · ${wordsIn6Months.toLocaleString('en-GB')} words in 6 months`;

/** What each goal is expected to give, as the first run and Settings show it (GOAL_LEVELS). */
export const GOAL_ESTIMATES = Object.fromEntries(
  GOAL_MINUTES.map((minutes) => [minutes, estimate(GOAL_LEVELS[minutes])]),
) as Readonly<Record<GoalMinutes, string>>;

/** A heavy level's warning, as the first run and Settings show it; none for the lighter levels. */
export const goalReviewsLine = (minutes: GoalMinutes): string | undefined => {
  const reviews = GOAL_LEVELS[minutes].reviewsIn3Months;
  return reviews === undefined
    ? undefined
    : `Reviews grow to about ${reviews} a day within 3 months`;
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
// The old New cards per day setting's mapping (plan gate answer 3): up to 4 → 10 min, up to 10
// (the old default) → 15 min, more → 20 min.
const SHORT_GOAL_UP_TO = 4;
const DEFAULT_GOAL_UP_TO = 10;

/**
 * How many new words fit `goal` after `reviewSeconds` of reviews: whole batches of NEW_WORDS_BATCH
 * (SECONDS.new each) in the time left, at most the goal level's newWordsMax; none when reviews fill
 * the goal. Throws a RangeError unless `reviewSeconds` is a finite number from 0.
 */
export function newWordsFor(reviewSeconds: number, goal: Goal): number {
  if (!Number.isFinite(reviewSeconds) || reviewSeconds < 0) {
    throw new RangeError(`reviewSeconds must be a finite number from 0, got ${reviewSeconds}`);
  }
  const left = goal.minutes * 60 - reviewSeconds;
  const batches = Math.max(0, Math.floor(left / (NEW_WORDS_BATCH * SECONDS.new)));
  return Math.min(batches * NEW_WORDS_BATCH, GOAL_LEVELS[goal.minutes].newWordsMax);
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
