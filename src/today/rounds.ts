import { backlogged, byKey, newInImportOrder } from '../schedule/queue';
import { dayKeys, queueKeys, type DayRecord, type StoredCard } from '../storage/db';
import { backPool, gameFor } from './choice';
import { MATCH_MIN } from './matching';
import { liveCards, todayProgress, type Stage } from './session';
import { dayComplete } from './streak';
import type { TodayState } from './todayActions';

/** Cards per row on Today, fixed now Settings has no Cards per round; goes when rows become mixed. */
export const ROUND_SIZE = 8;
/** Words in a Keep going round (Learn new words, Practise weak words); stays when ROUND_SIZE goes. */
export const KEEP_GOING_SIZE = 8;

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

/** Each game's name, as rows and the round's Next cards show it. */
export const GAME_NAMES: Record<Game, string> = {
  choice: 'Multiple choice',
  flip: 'Flip cards',
  typing: 'Typing',
  matching: 'Matching pairs',
};

/** Each kind of row's name: today's reviews and new words, and Keep going's new words. */
export const KIND_NAMES = { review: 'Review', new: 'New words', extra: 'More new words' } as const;

/** A stage's name: its game's, or New words for new words shown before their game. */
export const stageName = (stage: Stage): string =>
  stage.intro ? KIND_NAMES.new : GAME_NAMES[stage.game];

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

/** A New words round's game: matching, or the deck's `choice` game when too few for a board. */
const newWordsGame =
  (choice: Game) =>
  (cards: number): Game =>
    cards < MATCH_MIN ? choice : 'matching';

/** One round per key list: its live cards (an empty round is dropped), its game and progress. */
const liveRounds = (
  day: DayRecord,
  cards: StoredCard[],
  kind: RoundKind,
  lists: string[][],
  game: (cards: number) => Game,
): TodayRound[] =>
  lists
    .map((keys) => liveCards(keys, cards))
    .filter((live) => live.length > 0)
    .map((live) => ({ kind, cards: live, game: game(live.length), ...todayProgress(day, live) }));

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
      game: newWordsGame(choice),
      count: (n) => newRoundCount(n, size),
    },
  ];
  return groups.flatMap(({ kind, keys, game, count }) =>
    liveRounds(day, cards, kind, splitInto(keys, count(keys.length)), game),
  );
}

/**
 * Keep going's extra rounds, one per stored list, played as New words rounds. Their own index
 * space: they aren't today's rounds, so the ring, the streak and "Day complete!" never see them.
 */
export function keepGoingRounds(day: DayRecord, cards: StoredCard[]): TodayRound[] {
  const lists = day.extraRounds ?? [];
  return liveRounds(day, cards, 'new', lists, newWordsGame(gameFor(backPool(cards))));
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

/**
 * Today after New cards per day is raised to `newPerDay`: the next new words in import order, up
 * to the cap counting Keep going's, join today's new words, or come as one more extra round on a
 * finished day, so the day stays ticked (a day with nothing in its queue isn't finished: it
 * takes them as its New words). Lowering, a backlogged day (by its stored reviews, as
 * when it was built) or no word left returns `day` itself.
 */
export function withNewCap(day: DayRecord, cards: StoredCard[], newPerDay: number): DayRecord {
  const taken = day.newCards.length + (day.extraRounds ?? []).flat().length;
  if (newPerDay <= taken || backlogged(day.reviews.length, newPerDay)) return day;
  const keys = nextExtraKeys(day, cards, newPerDay - taken);
  if (keys.length === 0) return day;
  // Today shows rows, and so extra rows, only when its queue has a live card.
  if (dayComplete(day, cards) && liveCards(queueKeys(day), cards).length > 0) {
    return { ...day, extraRounds: [...(day.extraRounds ?? []), keys] };
  }
  const open = { ...day, newCards: [...day.newCards, ...keys] };
  // A day ticked with nothing answered was ticked for having nothing to do: these words are its
  // to do. One the user finished (its cards since archived) keeps the tick it earned.
  if (Object.keys(day.answered).length === 0) delete open.complete;
  return open;
}

/** The index (in keepGoingRounds) of the first extra round still to finish, or -1. */
export const openExtraRound = (day: DayRecord, cards: StoredCard[]): number =>
  keepGoingRounds(day, cards).findIndex((round) => !round.complete);

/**
 * New words answered today, from the day's own list and Keep going's, each counted once. Day
 * complete calls them "learnt today" (the user's words); in code, learnt means a 21-day gap.
 */
export const newWordsAnswered = (day: DayRecord): number =>
  new Set([...day.newCards, ...(day.extraRounds ?? []).flat()].filter((key) => key in day.answered))
    .size;

/** Keep going offers something (new words or practice) only while no extra round is open. */
export const keepGoingOpen = (day: DayRecord, cards: StoredCard[]): boolean =>
  openExtraRound(day, cards) === -1;

/**
 * The words Keep going adds now: none while an extra round is still open (finish it first), else
 * nextExtraKeys. The one rule for the card's offer and for what addExtraRound stores.
 */
export const keepGoingPick = (day: DayRecord, cards: StoredCard[], size: number): string[] =>
  keepGoingOpen(day, cards) ? nextExtraKeys(day, cards, size) : [];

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

/**
 * The words to practise: reviewed, not archived, least stable first (ties: most lapses, then
 * key), at most `size`. Words answered today count too; practice saves nothing.
 */
export function weakCards(cards: StoredCard[], size: number): StoredCard[] {
  return cards
    .filter((card) => !card.archived && card.schedule)
    .sort(
      (a, b) =>
        a.schedule!.stability - b.schedule!.stability ||
        b.schedule!.lapses - a.schedule!.lapses ||
        byKey(a, b),
    )
    .slice(0, size);
}

/** A practice round over today's weak words, or undefined before load or with none. */
export function practiceAt(state: TodayState | undefined, size: number) {
  if (state?.status !== 'ready' || !state.day) return undefined;
  const cards = weakCards(state.cards, size);
  return cards.length > 0 ? { day: state.day, cards, pool: backPool(state.cards) } : undefined;
}

/** An extra round to run, as roundAt gives a day's round, or undefined (see roundAt). */
export function extraRoundAt(state: TodayState | undefined, index: number) {
  if (state?.status !== 'ready' || !state.day) return undefined;
  const round = keepGoingRounds(state.day, state.cards)[index];
  return round && { day: state.day, round, pool: backPool(state.cards) };
}
