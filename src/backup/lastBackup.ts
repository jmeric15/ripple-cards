import { localDayKey } from '../schedule/day';
import type { StoredCard } from '../storage/db';

/** Days without a backup before Today reminds you to save one. */
export const BACKUP_REMINDER_DAYS = 14;
const DAY_MS = 86_400_000;
// When this phone last saved a backup. A fact about the phone, not the data, so it lives outside
// IndexedDB and outside the backup file; iOS clears it together with the app's other storage.
const KEY = 'ripple.lastBackupAt';

export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

/** Epoch ms of the last saved backup, or undefined if none (or the value can't be read). */
// `localStorage` is resolved inside each `try`: merely reading it throws when site data is blocked.
export function readLastBackupAt(store?: KeyValueStore): number | undefined {
  try {
    const at = Number((store ?? localStorage).getItem(KEY) ?? NaN);
    return Number.isFinite(at) && at >= 0 ? at : undefined;
  } catch {
    return undefined; // storage can throw in private mode
  }
}

/** Records a saved backup at `at`; a storage that refuses (quota, private mode) is ignored. */
export function recordBackup(at: number, store?: KeyValueStore): void {
  try {
    (store ?? localStorage).setItem(KEY, String(at));
  } catch {
    // The backup itself was saved; only the reminder will come back early.
  }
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
  // Calendar keys compared in UTC, so a 23- or 25-hour DST day still counts as one day.
  const days = Math.round(
    (Date.parse(localDayKey(now)) - Date.parse(localDayKey(lastBackupAt))) / DAY_MS,
  );
  if (days <= 0) return 'saved today';
  return days === 1 ? 'saved yesterday' : `saved ${days} days ago`;
}
