import { getDb } from '../storage/connection';
import { describeError } from '../import/importActions';
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  MAX_BACKUP_BYTES,
  parseBackup,
  TOO_BIG,
  type Backup,
  type ParsedBackup,
} from './format';

/**
 * A snapshot of every card, day and review-log entry, read in one transaction so it's
 * consistent. A full backup has to read everything; at one person's scale that's small.
 */
export async function readBackup(now: number): Promise<Backup> {
  const tx = (await getDb()).transaction(['cards', 'days', 'reviewLog']);
  const [cards, days, reviewLog] = await Promise.all([
    tx.objectStore('cards').getAll(),
    tx.objectStore('days').getAll(),
    tx.objectStore('reviewLog').getAll(), // key order = the order entries were added
  ]);
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now,
    cards,
    days,
    reviewLog,
  };
}

/** Reads and checks a picked backup file; never throws. Too-big files aren't read at all. */
export async function readBackupFile(file: File): Promise<ParsedBackup> {
  if (file.size > MAX_BACKUP_BYTES) return { ok: false, message: TOO_BIG };
  try {
    return parseBackup(await file.text());
  } catch (error) {
    return { ok: false, message: describeError('read the file', error) };
  }
}
