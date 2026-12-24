import type { KeyValueStore } from '../backup/lastBackup';
import { deckKey, isDeckName, normaliseDeckName } from '../decks/deck';
import { NEW_PER_DAY_DEFAULT, NEW_PER_DAY_MAX } from '../schedule/queue';

/** This phone's preferences. Kept out of the backup file: a restore keeps the phone's own. */
export interface Settings {
  /** New cards added to each day's queue, 0…NEW_PER_DAY_MAX. */
  newPerDay: number;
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
}

export const DEFAULT_SETTINGS: Settings = {
  newPerDay: NEW_PER_DAY_DEFAULT,
  accentsMustMatch: false,
  sound: false,
  autoAdvance: true,
  welcomed: false,
  pausedDecks: [],
};

// One JSON object in localStorage rather than an IndexedDB store: a database version can only go
// up, and a few preferences don't justify a migration.
const KEY = 'ripple.settings';

/** The deck names in a stored list, normalised, one per deck; anything else reads as none. */
function pausedFrom(stored: unknown): string[] {
  if (!Array.isArray(stored)) return [];
  const names = stored.filter(
    (name): name is string => typeof name === 'string' && isDeckName(name),
  );
  const byKey = new Map(
    names.map((name): [string, string] => [deckKey(name), normaliseDeckName(name)]).reverse(),
  );
  return [...byKey.values()].reverse();
}

const isIntIn = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

/** The stored settings; a missing, unreadable or invalid field reads as its default. */
export function readSettings(store?: KeyValueStore): Settings {
  let stored: unknown;
  try {
    stored = JSON.parse((store ?? localStorage).getItem(KEY) ?? 'null');
  } catch {
    return DEFAULT_SETTINGS; // unreadable storage or corrupt JSON
  }
  if (typeof stored !== 'object' || stored === null) return DEFAULT_SETTINGS;
  // A roundSize left from the removed Cards per round setting is dropped here and on the next save.
  const { newPerDay, accentsMustMatch, sound, autoAdvance, welcomed, pausedDecks } =
    stored as Record<string, unknown>;
  return {
    // buildDailyQueue throws outside this range, so a bad stored value must not reach it.
    newPerDay: isIntIn(newPerDay, 0, NEW_PER_DAY_MAX) ? newPerDay : DEFAULT_SETTINGS.newPerDay,
    accentsMustMatch:
      typeof accentsMustMatch === 'boolean' ? accentsMustMatch : DEFAULT_SETTINGS.accentsMustMatch,
    sound: typeof sound === 'boolean' ? sound : DEFAULT_SETTINGS.sound,
    // Saved before this setting existed: it reads as on.
    autoAdvance: typeof autoAdvance === 'boolean' ? autoAdvance : DEFAULT_SETTINGS.autoAdvance,
    welcomed: typeof welcomed === 'boolean' ? welcomed : DEFAULT_SETTINGS.welcomed,
    pausedDecks: pausedFrom(pausedDecks),
  };
}

/** Stores `settings`; a storage that refuses (quota, private mode) is ignored. */
export function saveSettings(settings: Settings, store?: KeyValueStore): void {
  try {
    (store ?? localStorage).setItem(KEY, JSON.stringify(settings));
  } catch {
    // Not saved: the rest of the app reads storage, so the choice is lost once Settings closes.
  }
}
