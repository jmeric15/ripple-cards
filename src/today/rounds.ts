import type { DayRecord, StoredCard } from '../storage/db';
import { backPool, gameFor } from './choice';
import { MATCH_MIN } from './matching';
import { liveCards, todayProgress } from './session';
import type { TodayState } from './todayActions';

/** The most cards in one round; the project plan asks for rounds of about 5–8. */
export const ROUND_MAX = 8;

/** Splits `items` into the fewest rounds of at most ROUND_MAX, sizes within one, larger first. */
export function cutRounds<T>(items: T[]): T[][] {
  const count = Math.ceil(items.length / ROUND_MAX);
  const base = Math.floor(items.length / count);
  const larger = items.length % count;
  const rounds: T[][] = [];
  let start = 0;
  for (let i = 0; i < count; i++) {
    const size = base + (i < larger ? 1 : 0);
    rounds.push(items.slice(start, start + size));
    start += size;
  }
  return rounds;
}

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
}

/**
 * Today's rounds, a learning path: reviews still on short gaps (multiple choice, or flip cards when
 * the deck has under 4 distinct backs), then reviews on long gaps (typing), then new words
 * (matching, or the multiple-choice game when a round has too few cards for a board). Each group is
 * cut on its own from the stored queue, not from the live cards, so each round keeps its cards all
 * day: a card archived or re-keyed since leaves only its own round, and an empty round is dropped.
 * The typing list is fixed with the queue, so an answer can't move a card to another round.
 */
export function todayRounds(day: DayRecord, cards: StoredCard[]): TodayRound[] {
  const choice = gameFor(backPool(cards));
  const typing = new Set(day.typing ?? []);
  const groups: Group[] = [
    { kind: 'review', keys: day.reviews.filter((key) => !typing.has(key)), game: () => choice },
    { kind: 'review', keys: day.reviews.filter((key) => typing.has(key)), game: () => 'typing' },
    { kind: 'new', keys: day.newCards, game: (n) => (n < MATCH_MIN ? choice : 'matching') },
  ];
  return groups.flatMap(({ kind, keys, game }) =>
    cutRounds(keys)
      .map((round) => liveCards(round, cards))
      .filter((live) => live.length > 0)
      .map((live) => ({ kind, cards: live, game: game(live.length), ...todayProgress(day, live) })),
  );
}

/** Today has rounds and every one is done: the checklist's "Day complete!". */
export function roundsComplete(day: DayRecord, cards: StoredCard[]): boolean {
  const rounds = todayRounds(day, cards);
  return rounds.length > 0 && rounds.every((round) => round.complete);
}

/**
 * The round to run, its day and the deck's distinct backs (the whole active deck, not the round,
 * so a short round still has distractors), or undefined when the state isn't ready, has no day, or `index`
 * is out of range (a reload landing just after Start can leave fewer rounds).
 */
export function roundAt(state: TodayState | undefined, index: number) {
  if (state?.status !== 'ready' || !state.day) return undefined;
  const round = todayRounds(state.day, state.cards)[index];
  return round && { day: state.day, round, pool: backPool(state.cards) };
}
