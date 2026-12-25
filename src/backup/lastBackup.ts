import { DAY_MS, daysBetween, localDayKey } from '../schedule/day';
import type { StoredCard } from '../storage/db';

/** Days without a backup before Today reminds you to save one. */
export const BACKUP_REMINDER_DAYS = 14;
// When this phone last saved a backup. A fact about the phone, not the data, so it lives outside
// IndexedDB and outside the backup file; iOS clears it together with the app's other storage.
const KEY = 'ripple.lastBackupAt';

export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

// `localStorage` is resolved inside each `try`: merely reading it throws when site data is blocked.

/** A phone fact's stored text: null when unset, undefined when storage can't be read. */
export function readKey(key: string, store?: KeyValueStore): string | null | undefined {
  try {
    return (store ?? localStorage).getItem(key);
  } catch {
    return undefined; // storage can throw in private mode
  }
}

/** Stores a phone fact; a storage that refuses (quota, private mode) is ignored. */
export function writeKey(key: string, value: string, store?: KeyValueStore): void {
  try {
    (store ?? localStorage).setItem(key, value);
  } catch {
    // Refused: each caller's fact is one that may harmlessly come back.
  }
}

/** Epoch ms of the last saved backup, or undefined if none (or the value can't be read). */
export function readLastBackupAt(store?: KeyValueStore): number | undefined {
  const at = Number(readKey(KEY, store) ?? NaN);
  return Number.isFinite(at) && at >= 0 ? at : undefined;
}

/** Records a saved backup at `at`; refused, only the reminder comes back early. */
export function recordBackup(at: number, store?: KeyValueStore): void {
  writeKey(KEY, String(at), store);
}

/**
 * Whether Today should remind you to back up: there's an active card and BACKUP_REMINDER_DAYS ×
 * 24 h have passed since the last backup, or, never backed up, since the oldest active card was
 * imported (so a new deck isn't nagged on day one). A last backup in the future isn't due.
 */
export function backupDue(lastBackupAt: number | undefined, cards: StoredCard[], now: number) {
  const active = cards.filter((card) => !card.archived);
  if (active.length === 0) return false;
  const since = lastBackupAt ?? Math.min(...active.map((card) => card.createdAt));
  return now - since >= BACKUP_REMINDER_DAYS * DAY_MS;
}

/**
 * When this phone last saved a backup, in words for the Backup tile: "never saved", "saved today",
 * "saved yesterday" or "saved N days ago", in local calendar days (not 24-hour blocks). A backup
 * "in the future" (the clock moved back) reads as today.
 */
export function savedAgo(lastBackupAt: number | undefined, now: number): string {
  if (lastBackupAt === undefined) return 'never saved';
  const days = daysBetween(localDayKey(lastBackupAt), localDayKey(now));
  if (days <= 0) return 'saved today';
  return days === 1 ? 'saved yesterday' : `saved ${days} days ago`;
}
