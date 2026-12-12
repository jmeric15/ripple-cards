import { archiveCards, requestPersistence, type Persistence } from '../storage/cards';
import { getDb } from '../storage/connection';
import { getAllCards, type StoredCard } from '../storage/db';
import { runImport, type ImportResult } from './runImport';

export type ImportState =
  | { status: 'idle' }
  | { status: 'done'; result: ImportResult }
  | { status: 'error'; message: string };

/** A plain sentence for a failed action, e.g. "Couldn't import the file: <reason>". */
export const describeError = (action: string, error: unknown) =>
  `Couldn't ${action}: ${error instanceof Error ? error.message : String(error)}`;

/**
 * Imports a picked file. After the first import that stores cards, asks the browser to keep the
 * data (`persistence` is undefined when it didn't ask). Never throws: failures become the error
 * state.
 */
export async function importFile(
  file: File,
  now: number,
  persistenceAsked: boolean,
  storage: StorageManager | undefined = globalThis.navigator?.storage,
): Promise<{ state: ImportState; persistence?: Persistence }> {
  try {
    const result = await runImport(await getDb(), file, now);
    const state: ImportState = { status: 'done', result };
    if (persistenceAsked || !result.summary) return { state };
    // The cards are stored by now; a failed request mustn't report the import as failed.
    const persistence = await requestPersistence(storage).catch(() => 'unsupported' as const);
    return { state, persistence };
  } catch (error) {
    return { state: { status: 'error', message: describeError('import the file', error) } };
  }
}

/** Archives the cards an import found missing; returns how many. */
export async function archiveMissing(missing: StoredCard[]): Promise<number> {
  await archiveCards(
    await getDb(),
    missing.map((card) => card.key),
  );
  return missing.length;
}

/** How many cards are in practice, or null if the database can't be opened. */
export async function countCards(): Promise<number | null> {
  try {
    return (await getAllCards(await getDb())).filter((card) => !card.archived).length;
  } catch {
    return null;
  }
}
