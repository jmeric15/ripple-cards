import { nextSchedule, type Outcome, type Schedule } from './scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { DAY_MS } from './day';

/** An interval of this many days or more makes a card learnt (the usual "mature" mark). */
export const MATURE_DAYS = 21;
/** A review with an interval of this many days or more is typed; shorter ones are multiple choice. */
export const TYPING_DAYS = 7;
/** An interval of this many days or more lifts a word from Recognise to Build. */
export const BUILD_DAYS = 3;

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

/** Misses after a word's first answer (schedule.lapses) that make it stuck: its miss offers Fix this word. */
export const STUCK_LAPSES = 4;

/** Whether `card` is stuck: missed STUCK_LAPSES or more times after its first answer. */
export const isStuck = ({ schedule }: Pick<StoredCard, 'schedule'>): boolean =>
  (schedule?.lapses ?? 0) >= STUCK_LAPSES;

/** `items` with the stuck words first, each part in its order: a stable split, not a sort. */
export const stuckFirst = <T>(items: T[], cardOf: (item: T) => StoredCard): T[] => [
  ...items.filter((item) => isStuck(cardOf(item))),
  ...items.filter((item) => !isStuck(cardOf(item))),
];

/** A word's level, 1 (Meet) to 5 (Master); LEVEL_NAMES[level − 1] is its name. */
export type Level = 1 | 2 | 3 | 4 | 5;
export const LEVEL_NAMES = ['Meet', 'Recognise', 'Build', 'Recall', 'Master'] as const;

/** The level's CSS name, as in `level-chip--recall`: its name in lower case. */
export const levelCss = (level: Level): string => LEVEL_NAMES[level - 1].toLowerCase();

/**
 * The card's level, from the interval its last answer gave it: never answered is Meet; then the gap
 * climbs through Recognise, Build (BUILD_DAYS), Recall (typed) and Master (learnt).
 */
export function levelOf({ schedule }: Pick<StoredCard, 'schedule'>): Level {
  if (!schedule) return 1;
  if (learntGap(schedule.lastReview, schedule.due)) return 5;
  if (isTypedReview(schedule)) return 4;
  return intervalAtLeast(schedule, BUILD_DAYS) ? 3 : 2;
}

/** What best levels and steps read from a card (the forecast's simulated cards have only these). */
export type LevelFields = Pick<StoredCard, 'schedule' | 'best'>;

/**
 * The best level the card has reached: what its answers stored, or for a card not answered since
 * best levels were kept, its level now.
 */
export const bestLevel = (card: LevelFields): Level => card.best ?? levelOf(card);

/**
 * The card's best level after this answer at `now`. Only a right answer (anything but wrong) can
 * raise it; a wrong one keeps it, so a missed word earns nothing and best never goes down.
 */
export const bestAfter = (card: LevelFields, outcome: Outcome, now: number): Level =>
  bestFrom(card, outcome, nextSchedule(card.schedule, outcome, now));

/** bestAfter for an answer whose next schedule is already worked out, so the two can't differ. */
export function bestFrom(card: LevelFields, outcome: Outcome, next: Schedule): Level {
  const kept = bestLevel(card);
  if (outcome === 'wrong') return kept;
  const reached = levelOf({ schedule: next });
  return reached > kept ? reached : kept;
}

/** A word's best level before and after an answer that raised it. */
export interface LevelRise {
  from: Level;
  to: Level;
}

/**
 * The answer's rise in best level, for the answer panel's chip: before and after an answer of
 * `outcome` at `at`, or undefined when it doesn't rise. `at` must be the time the answer is saved
 * with: the scheduler counts days on UTC dates, so seconds either side of midnight can differ.
 */
export function levelRise(card: LevelFields, outcome: Outcome, at: number): LevelRise | undefined {
  const from = bestLevel(card);
  const to = bestAfter(card, outcome, at);
  return to > from ? { from, to } : undefined;
}

/** Journey steps: one for each level above Meet that every card, archived too, has reached. */
export const stepsOf = (cards: LevelFields[]): number =>
  cards.reduce((steps, card) => steps + bestLevel(card) - 1, 0);

/** The card's stage, read from its level so Today's Master and Stats' Mature always agree. */
export function cardStage(card: StoredCard): Stage {
  const level = levelOf(card);
  if (level === 1) return 'new';
  return level === 5 ? 'learnt' : 'learning';
}

/** The games a review can play, easiest first: the order a round plays them in. A backup names
 * each one (format v4), so this list only grows. */
export const REVIEW_GAMES = ['choice', 'unscramble', 'hint', 'typing'] as const;
export type ReviewGame = (typeof REVIEW_GAMES)[number];

const LEVEL_GAMES: Record<Level, ReviewGame> = {
  1: 'choice', // never a review: new words play their own game
  2: 'choice',
  3: 'unscramble', // Spell the word; rounds play choice for a word that makes no puzzle (suitsUnscramble)
  4: 'hint',
  5: 'typing',
};

/** The game a review of this card plays, by its level: the one table of game per level. */
export const reviewGame = (card: Pick<StoredCard, 'schedule'>): ReviewGame =>
  LEVEL_GAMES[levelOf(card)];

/** Each key's review game (reviewGame); keys with no card, and new cards, are left out. */
export function reviewGames(keys: string[], cards: StoredCard[]): Record<string, ReviewGame> {
  const byKey = new Map(cards.map((card) => [card.key, card]));
  return Object.fromEntries(
    keys.flatMap((key) => {
      const card = byKey.get(key);
      return card?.schedule ? [[key, reviewGame(card)]] : [];
    }),
  );
}

/** A review's stored game; a day without one for it plays multiple choice. */
export const storedGame = (games: Record<string, ReviewGame>, key: string): ReviewGame =>
  games[key] ?? 'choice';

/**
 * The game each of the day's reviews plays: its stored games, or for a day built before they were
 * stored, its typing list (those keys typing, the other reviews choice). A review with neither
 * plays choice.
 */
export function dayGames(day: DayRecord): Record<string, ReviewGame> {
  if (day.games) return day.games;
  const typing = new Set(day.typing ?? []);
  return Object.fromEntries(
    day.reviews.map((key) => [key, typing.has(key) ? 'typing' : 'choice'] as const),
  );
}
