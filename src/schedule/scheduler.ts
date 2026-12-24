import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  State,
  type Card,
  type Grade,
} from 'ts-fsrs';
import { assertTime } from './day';

/**
 * A card's spaced-repetition state as stored on it (absent on a new card). Our own type, not
 * ts-fsrs's `Card`, so a later ts-fsrs API change touches only the conversion below.
 */
export interface Schedule {
  /** Epoch ms. */
  due: number;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  /** Epoch ms. Required: without it ts-fsrs treats the next review as the first. */
  lastReview: number;
}

/** How a game round went for one card. */
export type Outcome = 'wrong' | 'slow' | 'typo' | 'recognised' | 'right' | 'alreadyKnown';

// Scoring by game: spotting the answer (a multiple-choice pick, a first-try match) or a typed answer
// with a slip → Hard; recalling it (typed, with or without a hint, Fill the gap, built from tiles,
// or a flip card marked Knew it) → Good; wrong → Again. `alreadyKnown` is only "knew it already":
// a new word typed right before it was taught (Test it first) → Easy. Not "known", which the README
// uses for Good.
// 'slow' (a pick over 10 s) is no longer given but stays valid in stored days and backups.
const RATINGS: Record<Outcome, Grade> = {
  wrong: Rating.Again,
  slow: Rating.Hard,
  typo: Rating.Hard,
  recognised: Rating.Hard,
  right: Rating.Good,
  alreadyKnown: Rating.Easy,
};

/** Whether a card's first answer of the day counts as right: anything answered but wrong. */
export const countsRight = (outcome: Outcome | undefined): boolean =>
  outcome !== undefined && outcome !== 'wrong';

/** Every outcome, e.g. for a backup's error message. */
export const OUTCOMES = Object.keys(RATINGS) as Outcome[];

/** Whether `value` is one of the outcomes, e.g. when reading a backup file. */
export const isOutcome = (value: unknown): value is Outcome =>
  typeof value === 'string' && Object.hasOwn(RATINGS, value);

// 90% retention; short-term steps off so every rating schedules whole days; fuzz off so the same
// answers always give the same dates. ts-fsrs's newer `defineScheduler` API defaults to FSRS-7.
const scheduler = fsrs(
  generatorParameters({ request_retention: 0.9, enable_short_term: false, enable_fuzz: false }),
);

/**
 * The schedule after answering a card at `now`; `schedule` is undefined for a new card. Throws a
 * RangeError if `now` isn't a finite time.
 */
export function nextSchedule(
  schedule: Schedule | undefined,
  outcome: Outcome,
  now: number,
): Schedule {
  assertTime(now);
  // A clock set back before the last review would make ts-fsrs throw; answer as of that review.
  const at = Math.max(now, schedule?.lastReview ?? now);
  const { card } = scheduler.next(toFsrsCard(schedule, at), at, RATINGS[outcome]);
  return {
    due: card.due.getTime(),
    stability: card.stability,
    difficulty: card.difficulty,
    reps: card.reps,
    lapses: card.lapses,
    lastReview: at,
  };
}

// With short-term steps off every reviewed card is in Review state; ts-fsrs derives elapsed days
// from last_review and ignores scheduled_days, so neither needs storing.
function toFsrsCard(schedule: Schedule | undefined, now: number): Card {
  if (!schedule) return createEmptyCard(now);
  return {
    ...schedule,
    due: new Date(schedule.due),
    last_review: new Date(schedule.lastReview),
    state: State.Review,
    learning_steps: 0,
    scheduled_days: 0,
  };
}
