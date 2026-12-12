import type { ParsedCard } from '../cards/parseCards';
import type { RippleDb, StoredCard } from './db';
import { mergeImport } from './merge';

export interface ImportSummary {
  added: number;
  updated: number;
  unchanged: number;
  missing: StoredCard[];
}

const ignore = () => {};

/**
 * Merges a parsed file into the database, all or nothing. The read, the merge and the writes share
 * one transaction with no other await in between: awaiting anything else would let IndexedDB
 * commit early, and a review saved between a separate read and write would be overwritten.
 * Throws (with nothing written) if any card can't be stored.
 */
export async function importCards(
  db: RippleDb,
  parsed: ParsedCard[],
  now: number,
): Promise<ImportSummary> {
  const tx = db.transaction('cards', 'readwrite');
  const plan = mergeImport(await tx.store.getAll(), parsed, now);
  const writes: Promise<unknown>[] = [];
  try {
    for (const key of plan.delete) writes.push(tx.store.delete(key));
    for (const card of plan.put) writes.push(tx.store.put(card));
  } catch (error) {
    // A put can throw synchronously (e.g. DataCloneError) without aborting what came before it.
    tx.abort();
    for (const pending of [...writes, tx.done]) pending.catch(ignore);
    throw error;
  }
  await Promise.all([...writes, tx.done]);
  const { added, updated, unchanged, missing } = plan;
  return { added, updated, unchanged, missing };
}

/** Marks cards archived (kept, but out of practice). Unknown keys are ignored. */
export async function archiveCards(db: RippleDb, keys: string[]): Promise<void> {
  const tx = db.transaction('cards', 'readwrite');
  const archive = async (key: string) => {
    const card = await tx.store.get(key);
    if (card) await tx.store.put({ ...card, archived: true });
  };
  await Promise.all([...keys.map(archive), tx.done]);
}

export type Persistence = 'persisted' | 'denied' | 'unsupported';

/** Asks the browser not to evict the database under storage pressure. Writes nothing. */
export async function requestPersistence(
  storage: StorageManager | undefined = globalThis.navigator?.storage,
): Promise<Persistence> {
  if (!storage?.persisted || !storage.persist) return 'unsupported';
  if (await storage.persisted()) return 'persisted';
  return (await storage.persist()) ? 'persisted' : 'denied';
}
