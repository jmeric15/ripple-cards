import type { DayRecord, ReviewEntry } from '../storage/db';
import { addDays } from './day';
import { dayGames, type ReviewGame } from './stage';

/**
 * Guessed seconds a card, by game. The rows and the daily goal read them until own pace (ownPace)
 * replaces a stored game's; new words always keep theirs.
 */
export const SECONDS = {
  review: 8,
  unscramble: 12,
  sentence: 15,
  hint: 12,
  gap: 15,
  typing: 15,
  new: 20,
} as const;

/** The user's own seconds a review, by stored game, in whole seconds; an absent game keeps its guess. */
export type OwnPace = Partial<Record<ReviewGame, number>>;

/** Own pace reads the answers of this many days before today. */
export const PACE_DAYS = 14;
/** A game needs this many timed answers in those days before its own pace replaces the guess. */
export const PACE_MIN_GAPS = 20;
/** A gap between two answers longer than this is a break, not an answer's time. */
export const BREAK_SECONDS = 60;

const MS = 1000;

/** Adds `value` to `key`'s list in `map`. */
function addTo<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/** The median of `values`, sorted here; an even count gives the mean of the middle two. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * The user's own pace from `entries` and `days` (their records) as of `today`: for each stored game,
 * the median gap between consecutive answers in a day, credited to the later answer, over the
 * PACE_DAYS days before today. Today is left out so one pace serves the whole day. A gap over
 * BREAK_SECONDS is a break; pairs never cross days. A gap counts only when the later answer's card
 * is one of its day's reviews (new words and Test it first have no stored game), though every
 * answer starts the next gap. A game with fewer than PACE_MIN_GAPS gaps is left out. Never throws:
 * an answer whose day has no record is just not counted.
 */
export function ownPace(entries: ReviewEntry[], days: DayRecord[], today: string): OwnPace {
  const first = addDays(today, -PACE_DAYS);
  const inWindow = (day: string) => day >= first && day < today;
  const records = new Map(days.filter((day) => inWindow(day.day)).map((day) => [day.day, day]));
  const byDay = new Map<string, ReviewEntry[]>();
  for (const entry of entries) {
    if (inWindow(entry.day)) addTo(byDay, entry.day, entry);
  }
  const gaps = new Map<ReviewGame, number[]>();
  for (const [day, answers] of byDay) {
    const record = records.get(day);
    const games = record ? dayGames(record) : {};
    const sorted = [...answers].sort((a, b) => a.at - b.at);
    for (let i = 1; i < sorted.length; i++) {
      const { cardKey, at } = sorted[i];
      const gap = at - sorted[i - 1].at;
      // Own keys only: a card keyed "constructor" isn't a game.
      const game = Object.hasOwn(games, cardKey) ? games[cardKey] : undefined;
      if (game !== undefined && gap <= BREAK_SECONDS * MS) addTo(gaps, game, gap);
    }
  }
  const pace: OwnPace = {};
  for (const [game, list] of gaps) {
    if (list.length >= PACE_MIN_GAPS) pace[game] = Math.max(1, Math.round(median(list) / MS));
  }
  return pace;
}
