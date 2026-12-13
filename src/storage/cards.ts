import type { ParsedCard } from '../cards/parseCards';
import { commitWrites, writeTransaction, type RippleDb } from './db';
import { mergeImport, type ImportPlan } from './merge';

export type ImportSummary = Omit<ImportPlan, 'put' | 'delete'>;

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
  const tx = writeTransaction(db, ['cards']);
  const store = tx.objectStore('cards');
  const plan = mergeImport(await store.getAll(), parsed, now);
  await commitWrites(tx, [
    ...plan.delete.map((key) => () => store.delete(key)),
    ...plan.put.map((card) => () => store.put(card)),
  ]);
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
