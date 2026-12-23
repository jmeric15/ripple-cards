import type { StoredCard } from '../storage/db';
import { assertTime, nextLocalMidnight } from './day';
import { typingKeys } from './stage';

export const NEW_PER_DAY_DEFAULT = 10;
export const NEW_PER_DAY_MAX = 50;
// Project plan: no new cards on a day when due reviews exceed this many times the cap.
const BACKLOG_FACTOR = 10;

export interface DailyQueue {
  /** Keys of cards due before the next local midnight, oldest due first. Uncapped. */
  reviews: string[];
  /** Keys of new cards to introduce today, in the order they were imported. */
  newCards: string[];
  /** The reviews that play typing (typingKeys), in review order. */
  typing: string[];
}

export const byKey = (a: StoredCard, b: StoredCard) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/** Active cards never answered, in the order they were imported (then by key): the order new
 * cards join, in the daily queue and in Keep going. */
export const newInImportOrder = (cards: StoredCard[]): StoredCard[] =>
  cards
    .filter((card) => !card.archived && !card.schedule)
    .sort((a, b) => a.createdAt - b.createdAt || byKey(a, b));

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
 * Today's cards: due reviews first, then up to `newPerDay` new cards, or none when the review
 * backlog is high. Throws a RangeError if `now` isn't a finite time or `newPerDay` isn't a whole
 * number from 0 to NEW_PER_DAY_MAX.
 */
export function buildDailyQueue(cards: StoredCard[], now: number, newPerDay: number): DailyQueue {
  assertTime(now);
  assertNewPerDay(newPerDay);
  const active = cards.filter((card) => !card.archived);
  const endOfToday = nextLocalMidnight(now);
  const reviews = active
    .filter((card) => card.schedule && card.schedule.due < endOfToday)
    .sort((a, b) => a.schedule!.due - b.schedule!.due || byKey(a, b));
  const newCards = backlogged(reviews.length, newPerDay)
    ? []
    : newInImportOrder(active).slice(0, newPerDay);
  const reviewKeys = reviews.map((card) => card.key);
  return {
    reviews: reviewKeys,
    newCards: newCards.map((card) => card.key),
    typing: typingKeys(reviewKeys, cards),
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
