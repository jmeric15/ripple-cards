import { readKey, writeKey, type KeyValueStore } from '../storage/keyValue';
import { deckKey, isDeckName, normaliseDeckName } from '../decks/deck';
import { DEFAULT_GOAL, goalFromNewPerDay, isGoal, newPerDayFor, type Goal } from '../schedule/goal';
import { NEW_PER_DAY_MAX } from '../schedule/queue';

/** This phone's preferences. Kept out of the backup file: a restore keeps the phone's own. */
export interface Settings {
  /** How long a day of Ripple should take: new words fill what reviews leave of it. */
  dailyGoal: Goal;
  /** When true, a missing or extra accent in a typed answer counts as a slip, not a match. */
  accentsMustMatch: boolean;
  /** When true, short tones play with each answer's result; off by default. */
  sound: boolean;
  /** When true, a right answer moves on by itself after a pause; on by default. */
  autoAdvance: boolean;
  /** Set once the first run's welcome is finished or skipped, so it shows only once. */
  welcomed: boolean;
  /** Decks whose words stay out of the day (deck names, one per deckKey). */
  pausedDecks: string[];
  /** Decks whose met words are also asked back to front (deck names, one per deckKey). */
  reverseDecks: string[];
}

export const DEFAULT_SETTINGS: Settings = {
  dailyGoal: DEFAULT_GOAL,
  accentsMustMatch: false,
  sound: false,
  autoAdvance: true,
  welcomed: false,
  pausedDecks: [],
  reverseDecks: [],
};

// One JSON object in localStorage rather than an IndexedDB store: a database version can only go
// up, and a few preferences don't justify a migration.
const KEY = 'ripple.settings';

/** The deck names in a stored list, normalised, one per deck; anything else reads as none. */
function deckListFrom(stored: unknown): string[] {
  if (!Array.isArray(stored)) return [];
  const seen = new Set<string>();
  const names: string[] = [];
  for (const name of stored) {
    if (typeof name !== 'string' || !isDeckName(name) || seen.has(deckKey(name))) continue;
    seen.add(deckKey(name));
    names.push(normaliseDeckName(name));
  }
  return names;
}

// The old New cards per day: a whole number 0…NEW_PER_DAY_MAX (goalFromNewPerDay throws outside).
const isNewPerDay = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= NEW_PER_DAY_MAX;

/** The stored settings object; undefined when unset, unreadable, corrupt or not an object. */
function storedFields(store?: KeyValueStore): Record<string, unknown> | undefined {
  let stored: unknown;
  try {
    stored = JSON.parse(readKey(KEY, store) ?? 'null'); // unreadable storage reads as unset
  } catch {
    return undefined; // corrupt JSON
  }
  return typeof stored === 'object' && stored !== null && !Array.isArray(stored)
    ? (stored as Record<string, unknown>)
    : undefined;
}

/** The stored goal: a valid dailyGoal, else the goal an old New cards per day gives, else 15 min. */
function goalFrom(dailyGoal: unknown, newPerDay: unknown): Goal {
  if (isGoal(dailyGoal)) return { minutes: dailyGoal.minutes };
  return isNewPerDay(newPerDay) ? goalFromNewPerDay(newPerDay) : DEFAULT_GOAL;
}

/** The stored settings; a missing, unreadable or invalid field reads as its default. */
export function readSettings(store?: KeyValueStore): Settings {
  const stored = storedFields(store);
  if (!stored) return DEFAULT_SETTINGS;
  // A roundSize left from the removed Cards per round setting is dropped here and on the next save.
  const { dailyGoal, newPerDay, accentsMustMatch, sound, autoAdvance, welcomed } = stored;
  const { pausedDecks, reverseDecks } = stored;
  return {
    dailyGoal: goalFrom(dailyGoal, newPerDay),
    accentsMustMatch:
      typeof accentsMustMatch === 'boolean' ? accentsMustMatch : DEFAULT_SETTINGS.accentsMustMatch,
    sound: typeof sound === 'boolean' ? sound : DEFAULT_SETTINGS.sound,
    // Saved before this setting existed: it reads as on.
    autoAdvance: typeof autoAdvance === 'boolean' ? autoAdvance : DEFAULT_SETTINGS.autoAdvance,
    welcomed: typeof welcomed === 'boolean' ? welcomed : DEFAULT_SETTINGS.welcomed,
    pausedDecks: deckListFrom(pausedDecks),
    reverseDecks: deckListFrom(reverseDecks),
  };
}

/** The daily goal in force, read in this one place. */
export const readGoal = (store?: KeyValueStore): Goal => readSettings(store).dailyGoal;

/**
 * Stores `settings`, with an old New cards per day that gives the same goal: the stored one if it
 * does, else the goal's own (newPerDayFor). An older build reads only that count, so going back to it
 * keeps the goal (kept until M15 ends). A storage that refuses (quota, private mode) is ignored.
 */
export function saveSettings(settings: Settings, store?: KeyValueStore): void {
  const kept = storedFields(store)?.newPerDay;
  const sameGoal =
    isNewPerDay(kept) && goalFromNewPerDay(kept).minutes === settings.dailyGoal.minutes;
  const newPerDay = sameGoal ? kept : newPerDayFor(settings.dailyGoal);
  // If storage refuses, the choice is lost once Settings closes: the rest of the app reads storage.
  writeKey(KEY, JSON.stringify({ ...settings, newPerDay }), store);
}
