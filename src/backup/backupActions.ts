import { storedDeck } from '../decks/deck';
import { requestPersistence } from '../storage/cards';
import { getDb } from '../storage/connection';
import { commitWrites, writeTransaction, type StoredCard } from '../storage/db';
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
import { readLastBackupAt, recordBackup, type KeyValueStore } from './lastBackup';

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

/** `card` with its deck as the app stores it (a file's "my words" or " Spanish " normalised). */
function withStoredDeck({ deck, ...card }: StoredCard): StoredCard {
  const stored = deck === undefined ? undefined : storedDeck(deck);
  return stored === undefined ? card : { ...card, deck: stored };
}

/** Replaces every card, day and log entry with the backup's, all or nothing. */
export async function restoreBackup({ cards, days, reviewLog }: Backup): Promise<void> {
  const tx = writeTransaction(await getDb(), ['cards', 'days', 'reviewLog']);
  const cardStore = tx.objectStore('cards');
  const dayStore = tx.objectStore('days');
  const logStore = tx.objectStore('reviewLog');
  await commitWrites(tx, [
    () => cardStore.clear(),
    () => dayStore.clear(),
    () => logStore.clear(),
    ...cards.map((card) => () => cardStore.put(withStoredDeck(card))),
    ...days.map((day) => () => dayStore.put(day)),
    ...reviewLog.map((entry) => () => logStore.add(entry)), // in file order
  ]);
}

interface RestoreDeps {
  now: number;
  store?: KeyValueStore;
  storage?: StorageManager;
}

/**
 * Restores `backup`, then counts it as the last backup (a copy of exactly this data exists as of
 * its time, clamped to `now` against a clock that ran ahead) unless a later one is recorded, and
 * asks the browser to keep the data. Rejects, with nothing changed or recorded, if the restore fails.
 */
export async function applyRestore(backup: Backup, { now, store, storage }: RestoreDeps) {
  await restoreBackup(backup);
  const copiedAt = Math.min(backup.exportedAt, now);
  if (copiedAt > (readLastBackupAt(store) ?? -1)) recordBackup(copiedAt, store);
  // The data is restored by now; a failed request mustn't report the restore as failed.
  await requestPersistence(storage).catch(() => undefined);
}
