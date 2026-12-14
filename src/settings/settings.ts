import type { KeyValueStore } from '../backup/lastBackup';
import { NEW_PER_DAY_DEFAULT, NEW_PER_DAY_MAX } from '../schedule/queue';
import { ROUND_SIZE_DEFAULT, ROUND_SIZE_MAX, ROUND_SIZE_MIN } from '../today/rounds';

/** This phone's preferences. Kept out of the backup file: a restore keeps the phone's own. */
export interface Settings {
  /** New cards added to each day's queue, 0…NEW_PER_DAY_MAX. */
  newPerDay: number;
  /** When true, a missing or extra accent in a typed answer counts as a slip, not a match. */
  accentsMustMatch: boolean;
  /** When true, short tones play with each answer's result; off by default. */
  sound: boolean;
  /** Cards per round, ROUND_SIZE_MIN…ROUND_SIZE_MAX. */
  roundSize: number;
}

export const DEFAULT_SETTINGS: Settings = {
  newPerDay: NEW_PER_DAY_DEFAULT,
  accentsMustMatch: false,
  sound: false,
  roundSize: ROUND_SIZE_DEFAULT,
};

// One JSON object in localStorage rather than an IndexedDB store: a database version can only go
// up, and a few preferences don't justify a migration.
const KEY = 'ripple.settings';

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
  const { newPerDay, accentsMustMatch, sound, roundSize } = stored as Record<string, unknown>;
  return {
    // buildDailyQueue throws outside this range, so a bad stored value must not reach it.
    newPerDay: isIntIn(newPerDay, 0, NEW_PER_DAY_MAX) ? newPerDay : DEFAULT_SETTINGS.newPerDay,
    accentsMustMatch:
      typeof accentsMustMatch === 'boolean' ? accentsMustMatch : DEFAULT_SETTINGS.accentsMustMatch,
    sound: typeof sound === 'boolean' ? sound : DEFAULT_SETTINGS.sound,
    roundSize: isIntIn(roundSize, ROUND_SIZE_MIN, ROUND_SIZE_MAX)
      ? roundSize
      : DEFAULT_SETTINGS.roundSize,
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
