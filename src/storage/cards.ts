import type { ParsedCard } from '../cards/parseCards';
import { commitWrites, writeTransaction, type RippleDb, type StoredCard } from './db';
import { mergeAdd, mergeDeck, mergeImport, type ImportPlan } from './merge';
import { moveHistory } from './rekey';

export type ImportSummary = Omit<ImportPlan, 'put' | 'rekeyed'>;

/**
 * Merges a parsed file into the database, all or nothing. The read, the merge and the writes share
 * one transaction with no other await in between: awaiting anything else would let IndexedDB
 * commit early, and a review saved between a separate read and write would be overwritten.
 * Throws (with nothing written) if any card can't be stored.
 */
export const importCards = (db: RippleDb, parsed: ParsedCard[], now: number) =>
  writePlan(db, (existing) => mergeImport(existing, parsed, now));

/**
 * Adds pasted rows (see `mergeAdd`): new words become cards made in the app, and nothing is
 * re-keyed or reported missing. All or nothing, in one transaction, as `importCards`.
 */
export const addCards = (db: RippleDb, parsed: ParsedCard[], now: number) =>
  writePlan(db, (existing) => mergeAdd(existing, parsed, now));

/** Adds a starter deck (see `mergeDeck`): cards already there only gain the deck's tag. */
export const addDeckCards = (db: RippleDb, parsed: ParsedCard[], now: number) =>
  writePlan(db, (existing) => mergeDeck(existing, parsed, now));

async function writePlan(
  db: RippleDb,
  merge: (existing: StoredCard[]) => ImportPlan,
): Promise<ImportSummary> {
  const tx = writeTransaction(db, ['cards', 'days', 'reviewLog']);
  const store = tx.objectStore('cards');
  const plan = merge(await store.getAll());
  const moves = new Map(plan.rekeyed.map(({ from, to }) => [from, to]));
  const history = await moveHistory(tx, moves);
  await commitWrites(tx, [
    ...plan.rekeyed.map(
      ({ from }) =>
        () =>
          store.delete(from),
    ),
    ...plan.put.map((card) => () => store.put(card)),
    ...history,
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
