import { queueKeys, type DayRecord, type StoredCard } from '../storage/db';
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

/** The games a deck plays, in turn round by round; multiple choice needs 4 distinct backs. */
export function deckGames(pool: string[]): Game[] {
  return [gameFor(pool), 'typing', 'matching'];
}

/** The round's game: a round too small to make a board plays the deck's first game instead. */
const gameOfRound = (games: Game[], i: number, cards: number): Game => {
  const game = games[i % games.length];
  return game === 'matching' && cards < MATCH_MIN ? games[0] : game;
};

const DAY_MS = 86_400_000;

export interface TodayRound {
  cards: StoredCard[];
  game: Game;
  done: number;
  total: number;
  complete: boolean;
}

/**
 * Today's rounds. Cut from the stored queue, not from the live cards, so each round keeps its
 * cards all day: a card archived or re-keyed since leaves only its own round, and a round left
 * with no cards is dropped. Each round's game comes from its place in the cut, so dropping a
 * round doesn't change the others'.
 */
export function todayRounds(day: DayRecord, cards: StoredCard[]): TodayRound[] {
  const games = deckGames(backPool(cards));
  // Shifted by the day, so a one-round day doesn't always play the same game.
  const dayNumber = Math.round(Date.parse(`${day.day}T00:00:00Z`) / DAY_MS);
  return cutRounds(queueKeys(day))
    .map((keys, i) => ({ live: liveCards(keys, cards), i: i + dayNumber }))
    .filter(({ live }) => live.length > 0)
    .map(({ live, i }) => ({
      cards: live,
      game: gameOfRound(games, i, live.length),
      ...todayProgress(day, live),
    }));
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
