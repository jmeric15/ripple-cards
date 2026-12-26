import { deckKey, storedDeck } from '../decks/deck';
import { requestPersistence } from '../storage/cards';
import { getDb } from '../storage/connection';
import { commitWrites, KEYED_STORES, writeTransaction, type StoredCard } from '../storage/db';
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
import type { KeyValueStore } from '../storage/keyValue';
import { readLastBackupAt, recordBackup } from './lastBackup';

/**
 * A snapshot of every card, day, review-log entry and picture, read in one transaction so it's
 * consistent. A full backup has to read everything; at one person's scale that's small.
 */
export async function readBackup(now: number): Promise<Backup> {
  const tx = (await getDb()).transaction(KEYED_STORES);
  const [cards, days, reviewLog, pictures] = await Promise.all([
    tx.objectStore('cards').getAll(),
    tx.objectStore('days').getAll(),
    tx.objectStore('reviewLog').getAll(), // key order = the order entries were added
    tx.objectStore('pictures').getAll(),
  ]);
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now,
    cards,
    days,
    reviewLog,
    pictures,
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

/**
 * The cards with their decks as the app stores them: normalised ("my words" as none), and one
 * spelling per deck (the first card's), so later code can compare stored names directly.
 */
function withStoredDecks(cards: StoredCard[]): StoredCard[] {
  const spellings = new Map<string, string>();
  return cards.map(({ deck, ...card }) => {
    const stored = deck === undefined ? undefined : storedDeck(deck);
    if (stored === undefined) return card;
    const key = deckKey(stored);
    if (!spellings.has(key)) spellings.set(key, stored);
    return { ...card, deck: spellings.get(key) };
  });
}

/**
 * Replaces every card, day, log entry and picture with the backup's, all or nothing: a backup
 * without pictures leaves none behind.
 */
export async function restoreBackup({ cards, days, reviewLog, pictures = [] }: Backup) {
  const tx = writeTransaction(await getDb(), KEYED_STORES);
  const cardStore = tx.objectStore('cards');
  const dayStore = tx.objectStore('days');
  const logStore = tx.objectStore('reviewLog');
  const pictureStore = tx.objectStore('pictures');
  await commitWrites(tx, [
    ...KEYED_STORES.map((name) => () => tx.objectStore(name).clear()),
    ...withStoredDecks(cards).map((card) => () => cardStore.put(card)),
    ...days.map((day) => () => dayStore.put(day)),
    ...reviewLog.map((entry) => () => logStore.add(entry)), // in file order
    ...pictures.map((picture) => () => pictureStore.put(picture)),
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
