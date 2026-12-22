import { parsePaste } from '../cards/parseCards';
import { addCards, archiveCards, requestPersistence, type Persistence } from '../storage/cards';
import { getDb } from '../storage/connection';
import type { StoredCard } from '../storage/db';
import { runImport, type ImportResult } from './runImport';

/** Where the cards came from: a picked file or pasted text. */
export type ImportSource = 'file' | 'paste';

export type ImportState =
  | { status: 'idle' }
  | { status: 'done'; result: ImportResult; source: ImportSource }
  | { status: 'error'; message: string };

/** A plain sentence for a failed action, e.g. "Couldn't import the file: <reason>". */
export const describeError = (action: string, error: unknown) =>
  `Couldn't ${action}: ${error instanceof Error ? error.message : String(error)}`;

/**
 * Imports a picked file. After the first import that stores cards, asks the browser to keep the
 * data (`persistence` is undefined when it didn't ask). Never throws: failures become the error
 * state.
 */
export const importFile = (
  file: File,
  now: number,
  persistenceAsked: boolean,
  storage: StorageManager | undefined = globalThis.navigator?.storage,
) =>
  withPersistence(
    async () => runImport(await getDb(), file, now),
    'file',
    persistenceAsked,
    storage,
  );

/** Adds pasted text, one card per line (see `parsePaste`), as `importFile` does a file. */
export const pasteCards = (
  text: string,
  now: number,
  persistenceAsked: boolean,
  storage: StorageManager | undefined = globalThis.navigator?.storage,
) =>
  withPersistence(
    async () => {
      const { cards, skipped, duplicates } = parsePaste(text);
      const summary = cards.length > 0 ? await addCards(await getDb(), cards, now) : null;
      return { summary, skipped, duplicates, fallback: false };
    },
    'paste',
    persistenceAsked,
    storage,
  );

const FAILED: Record<ImportSource, string> = { file: 'import the file', paste: 'add the cards' };

async function withPersistence(
  run: () => Promise<ImportResult>,
  source: ImportSource,
  persistenceAsked: boolean,
  storage: StorageManager | undefined,
): Promise<{ state: ImportState; persistence?: Persistence }> {
  try {
    const result = await run();
    const state: ImportState = { status: 'done', result, source };
    if (persistenceAsked || !result.summary) return { state };
    // The cards are stored by now; a failed request mustn't report the import as failed.
    const persistence = await requestPersistence(storage).catch(() => 'unsupported' as const);
    return { state, persistence };
  } catch (error) {
    return { state: { status: 'error', message: describeError(FAILED[source], error) } };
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
