import { isReverseKey } from '../cards/reverse';
import type { StoredCard } from '../storage/db';
import { assertTime, localDayStart, nextLocalMidnight } from './day';
import { reviewGames, type ReviewGame } from './stage';

export const NEW_PER_DAY_DEFAULT = 10;
export const NEW_PER_DAY_MAX = 50;
// Project plan: no new cards on a day when due reviews exceed this many times the cap.
const BACKLOG_FACTOR = 10;
/** After time away, at most this many overdue cards (due before the day's start) join a day. */
export const CATCH_UP_PER_DAY = 50;

export interface DailyQueue {
  /** Keys of cards due before the next local midnight, oldest due first: every card due today,
   * and at most CATCH_UP_PER_DAY overdue ones. */
  reviews: string[];
  /** Keys of new cards to introduce today, in the order they were imported. */
  newCards: string[];
  /** Each review's game (reviewGames). */
  games: Record<string, ReviewGame>;
}

export const byKey = (a: StoredCard, b: StoredCard) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/** Active cards never answered, in the order they were imported (then by key): the order new
 * cards join, in the daily queue and in Keep going. New reverse cards come after every new word. */
export const newInImportOrder = (cards: StoredCard[]): StoredCard[] =>
  cards
    .filter((card) => !card.archived && !card.schedule)
    .sort(
      (a, b) =>
        Number(isReverseKey(a.key)) - Number(isReverseKey(b.key)) ||
        a.createdAt - b.createdAt ||
        byKey(a, b),
    );

/** Whether `reviews` due reviews are too many for new cards today (the project plan's backlog). */
export const backlogged = (reviews: number, newPerDay: number) =>
  reviews > BACKLOG_FACTOR * newPerDay;

/** Throws a RangeError unless `newPerDay` is a whole number from 0 to NEW_PER_DAY_MAX. */
export function assertNewPerDay(newPerDay: number): void {
  if (!Number.isInteger(newPerDay) || newPerDay < 0 || newPerDay > NEW_PER_DAY_MAX) {
    throw new RangeError(
      `newPerDay must be a whole number from 0 to ${NEW_PER_DAY_MAX}, got ${newPerDay}`,
    );
  }
}

/**
 * Active cards due before `dayStart` that `taken` (a stored day's keys) doesn't hold: the overdue
 * cards a catch-up left for later days. While any wait, no new words join.
 */
export const heldBack = (cards: StoredCard[], dayStart: number, taken: Set<string>): number =>
  cards.filter(
    (card) =>
      !card.archived && card.schedule && card.schedule.due < dayStart && !taken.has(card.key),
  ).length;

/**
 * Today's cards: due reviews first (every card due today, and at most CATCH_UP_PER_DAY overdue
 * ones, most overdue first), then up to `newPerDay` new cards, or none while overdue cards wait or
 * the review backlog is high. Throws a RangeError if `now` isn't a finite time or `newPerDay` isn't a whole
 * number from 0 to NEW_PER_DAY_MAX.
 */
export function buildDailyQueue(cards: StoredCard[], now: number, newPerDay: number): DailyQueue {
  assertTime(now);
  assertNewPerDay(newPerDay);
  const active = cards.filter((card) => !card.archived);
  const endOfToday = nextLocalMidnight(now);
  const startOfToday = localDayStart(now);
  const due = active
    .filter((card) => card.schedule && card.schedule.due < endOfToday)
    .sort((a, b) => a.schedule!.due - b.schedule!.due || byKey(a, b));
  const overdue = due.filter((card) => card.schedule!.due < startOfToday).length;
  // Sorted by due, so the overdue cards come first: drop those past the day's share.
  const reviews = due.filter((_, i) => i < CATCH_UP_PER_DAY || i >= overdue);
  const catchingUp = overdue > CATCH_UP_PER_DAY;
  const newCards =
    catchingUp || backlogged(reviews.length, newPerDay)
      ? []
      : newInImportOrder(active).slice(0, newPerDay);
  const reviewKeys = reviews.map((card) => card.key);
  return {
    reviews: reviewKeys,
    newCards: newCards.map((card) => card.key),
    games: reviewGames(reviewKeys, cards),
  };
}

/**
 * How many cards tomorrow's queue would hold as the cards stand now: its reviews (overdue ones
 * included) plus its new cards. Throws the same RangeErrors as buildDailyQueue.
 */
export function tomorrowCount(cards: StoredCard[], now: number, newPerDay: number): number {
  const queue = buildDailyQueue(cards, nextLocalMidnight(now), newPerDay);
  return queue.reviews.length + queue.newCards.length;
}
