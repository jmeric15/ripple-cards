import { localDayKey } from '../schedule/day';
import type { DayRecord, ReviewEntry, StoredCard } from '../storage/db';

// The backup file's shape is frozen once a real backup exists: change it only by a new version
// that readers of every older one still accept (src/backup/fixtures/v1-backup.json pins v1).
export const BACKUP_FORMAT = 'ripple-backup';
export const BACKUP_VERSION = 1;

/** Everything Ripple stores, each record exactly as stored; the log in the order it was added. */
export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: number; // epoch ms
  cards: StoredCard[];
  days: DayRecord[];
  reviewLog: ReviewEntry[];
}

/** The backup's file name for the local day of `now`; `.ripple.json` is git-ignored. */
export const backupFileName = (now: number) => `ripple-backup-${localDayKey(now)}.ripple.json`;

/** The backup as a compact JSON file named for the day. */
export const backupFile = (backup: Backup, now: number) =>
  new File([JSON.stringify(backup)], backupFileName(now), { type: 'application/json' });
