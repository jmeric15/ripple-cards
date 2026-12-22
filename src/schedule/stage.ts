import type { Schedule } from './scheduler';
import type { StoredCard } from '../storage/db';

const DAY_MS = 86_400_000;
/** An interval of this many days or more makes a card learnt (the usual "mature" mark). */
export const MATURE_DAYS = 21;
/** A review with an interval of this many days or more is typed; shorter ones are multiple choice. */
export const TYPING_DAYS = 7;

/** How well a card is known: never answered, still being learnt, or learnt. */
export type Stage = 'new' | 'learning' | 'learnt';

const gapAtLeast = (from: number, due: number, days: number) => due - from >= days * DAY_MS;
const intervalAtLeast = (schedule: Schedule, days: number) =>
  gapAtLeast(schedule.lastReview, schedule.due, days);

/** Whether a review of this schedule is typed (an interval of TYPING_DAYS or more) rather than picked. */
export const isTypedReview = (schedule: Schedule): boolean =>
  intervalAtLeast(schedule, TYPING_DAYS);

/** An answer at `from` that set the card due at `due` left it learnt: a gap of MATURE_DAYS or more. */
export const learntGap = (from: number, due: number): boolean => gapAtLeast(from, due, MATURE_DAYS);

/** The card's stage, from the interval its last answer gave it. */
export function cardStage({ schedule }: StoredCard): Stage {
  if (!schedule) return 'new';
  return learntGap(schedule.lastReview, schedule.due) ? 'learnt' : 'learning';
}

/**
 * The keys, in order, whose card plays typing: reviewed with an interval of TYPING_DAYS or more.
 * Keys with no card, and new cards, are left out.
 */
export function typingKeys(keys: string[], cards: StoredCard[]): string[] {
  const byKey = new Map(cards.map((card) => [card.key, card]));
  return keys.filter((key) => {
    const schedule = byKey.get(key)?.schedule;
    return schedule !== undefined && isTypedReview(schedule);
  });
}
