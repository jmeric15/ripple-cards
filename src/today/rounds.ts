import { newInImportOrder } from '../schedule/queue';
import { dayKeys, type DayRecord, type StoredCard } from '../storage/db';
import { backPool, gameFor } from './choice';
import { MATCH_MIN } from './matching';
import { liveCards, todayProgress } from './session';
import type { TodayState } from './todayActions';

/** Cards per round: the Settings stepper's range and its default. */
export const ROUND_SIZE_MIN = 5;
export const ROUND_SIZE_DEFAULT = 8;
export const ROUND_SIZE_MAX = 12;

/** Splits `items` into `count` rounds, sizes within one, larger first. */
function splitInto<T>(items: T[], count: number): T[][] {
  const base = Math.floor(items.length / count);
  const larger = items.length % count;
  const rounds: T[][] = [];
  let start = 0;
  for (let i = 0; i < count; i++) {
    const length = base + (i < larger ? 1 : 0);
    rounds.push(items.slice(start, start + length));
    start += length;
  }
  return rounds;
}

/** Splits `items` into the fewest rounds of at most `size`, sizes within one, larger first. */
export const cutRounds = <T>(items: T[], size: number): T[][] =>
  splitInto(items, Math.ceil(items.length / size));

/**
 * How many rounds `n` new words make: as for cutRounds, but never so many that a round drops
 * under a matching board's MATCH_MIN, so at small sizes a round can run up to 7.
 */
export const newRoundCount = (n: number, size: number) =>
  Math.max(1, Math.min(Math.ceil(n / size), Math.floor(n / MATCH_MIN)));

export type Game = 'choice' | 'flip' | 'typing' | 'matching';

/** Whether a round reviews known cards or brings in new ones. */
export type RoundKind = 'review' | 'new';

export interface TodayRound {
  kind: RoundKind;
  cards: StoredCard[];
  game: Game;
  done: number;
  total: number;
  complete: boolean;
}

/** One group of the day's queue, played as one kind of round. */
interface Group {
  kind: RoundKind;
  keys: string[];
  /** The game for a round of `cards` live cards. */
  game: (cards: number) => Game;
  /** How many rounds the group's `n` keys make. */
  count: (n: number) => number;
}

/**
 * Today's rounds, a learning path: reviews still on short gaps (multiple choice, or flip cards when
 * the deck has under 4 distinct backs), then reviews on long gaps (typing), then new words
 * (matching, or the multiple-choice game when a round has too few cards for a board). Each group is
 * cut on its own from the stored queue, not from the live cards, so each round keeps its cards all
 * day: a card archived or re-keyed since leaves only its own round, and an empty round is dropped.
 * The typing list is fixed with the queue, so an answer can't move a card to another round.
 */
export function todayRounds(day: DayRecord, cards: StoredCard[], size: number): TodayRound[] {
  const choice = gameFor(backPool(cards));
  const typing = new Set(day.typing ?? []);
  const reviewCount = (n: number) => Math.ceil(n / size);
  const groups: Group[] = [
    {
      kind: 'review',
      keys: day.reviews.filter((key) => !typing.has(key)),
      game: () => choice,
      count: reviewCount,
    },
    {
      kind: 'review',
      keys: day.reviews.filter((key) => typing.has(key)),
      game: () => 'typing',
      count: reviewCount,
    },
    {
      kind: 'new',
      keys: day.newCards,
      game: (n) => (n < MATCH_MIN ? choice : 'matching'),
      count: (n) => newRoundCount(n, size),
    },
  ];
  return groups.flatMap(({ kind, keys, game, count }) =>
    splitInto(keys, count(keys.length))
      .map((round) => liveCards(round, cards))
      .filter((live) => live.length > 0)
      .map((live) => ({ kind, cards: live, game: game(live.length), ...todayProgress(day, live) })),
  );
}

/**
 * Keep going's next words: the first `size` new cards in import order that today hasn't taken
 * (not in the queue or an extra round). The one rule for the button's count and the round added.
 */
export function nextExtraKeys(day: DayRecord, cards: StoredCard[], size: number): string[] {
  const taken = new Set(dayKeys(day));
  return newInImportOrder(cards)
    .filter((card) => !taken.has(card.key))
    .slice(0, size)
    .map((card) => card.key);
}

/** The first extra round with a live card still to answer, or -1: Keep going's one open round. */
export function openExtraRound(day: DayRecord, cards: StoredCard[]): number {
  return (day.extraRounds ?? []).findIndex(
    (keys) => !todayProgress(day, liveCards(keys, cards)).complete,
  );
}

/**
 * Today has cards and every one is answered: the checklist's "Day complete!". Every round is then
 * done whatever the round size, so this doesn't need one.
 */
export function roundsComplete(day: DayRecord, cards: StoredCard[]): boolean {
  const live = liveCards([...day.reviews, ...day.newCards], cards);
  return live.length > 0 && todayProgress(day, live).complete;
}

/**
 * The round to run, its day and the deck's distinct backs (the whole active deck, not the round,
 * so a short round still has distractors), or undefined when the state isn't ready, has no day, or `index`
 * is out of range (a reload landing just after Start can leave fewer rounds).
 */
export function roundAt(state: TodayState | undefined, index: number, size: number) {
  if (state?.status !== 'ready' || !state.day) return undefined;
  const round = todayRounds(state.day, state.cards, size)[index];
  return round && { day: state.day, round, pool: backPool(state.cards) };
}
