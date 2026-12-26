// What the Import screen's buttons do: read a file, import it into a deck, paste a list, add a
// starter deck (each a state for ImportView that never throws), move words, archive missing ones.
import { parsePaste, pasteJoins } from '../cards/parseCards';
import type { StarterDeck } from '../decks/starterDecks';
import {
  addCards,
  addDeckCards,
  setArchived,
  requestPersistence,
  type Persistence,
} from '../storage/cards';
import { getDb } from '../storage/connection';
import type { StoredCard } from '../storage/db';
import { deckSpelling } from '../decks/deck';
import {
  importInto,
  readCardFile,
  resultOf,
  type ImportResult,
  type ReadCardFile,
} from './runImport';

/** Where the cards came from: a picked file, pasted text or a starter deck. */
export type ImportSource = 'file' | 'paste' | 'deck';

export type ImportState =
  | { status: 'idle' }
  /** A file read, waiting for its deck. */
  | { status: 'deck'; read: ReadCardFile }
  /** A file's report carries its deck and the read file, for Move them into <deck>. */
  | {
      status: 'done';
      result: ImportResult;
      source: ImportSource;
      deck?: string;
      read?: ReadCardFile;
    }
  | { status: 'error'; message: string };

/** A plain sentence for a failed action, e.g. "Couldn't import the file: <reason>". */
export const describeError = (action: string, error: unknown) =>
  `Couldn't ${action}: ${error instanceof Error ? error.message : String(error)}`;

/**
 * Reads a picked file for its deck step, or straight to the report when it has no usable rows.
 * Never throws: failures become the error state.
 */
export async function readFile(file: File): Promise<ImportState> {
  try {
    const read = await readCardFile(await getDb(), file);
    if (read.cards.length > 0) return { status: 'deck', read };
    return { status: 'done', source: 'file', result: resultOf(read, null) };
  } catch (error) {
    return { status: 'error', message: describeError(FAILED.file, error) };
  }
}

/**
 * Imports a read file into `deck`. After the first import that stores cards, asks the browser to
 * keep the data (`persistence` is undefined when it didn't ask). Never throws: failures become the
 * error state.
 */
export async function importFileInto(
  read: ReadCardFile,
  deck: string,
  now: number,
  persistenceAsked: boolean,
  storage: StorageManager | undefined = globalThis.navigator?.storage,
) {
  let stored = deck;
  // Opening the database inside withPersistence: a failed open (iOS closes it when suspended)
  // becomes the error state, never a stuck "Importing…".
  const importAndSpell = async () => {
    const db = await getDb();
    const result = await importInto(db, read, deck, now);
    stored = deckSpelling(await db.getAll('cards'), deck);
    return result;
  };
  const out = await withPersistence(importAndSpell, 'file', persistenceAsked, storage);
  if (out.state.status !== 'done') return out;
  return { ...out, state: { ...out.state, deck: stored, read } };
}

/** Moves the read file's words that are in other decks into `deck`; returns how many moved. */
export async function moveIntoDeck(read: ReadCardFile, deck: string, now: number): Promise<number> {
  const { summary } = await importInto(await getDb(), read, deck, now, { move: true });
  return summary?.updated ?? 0;
}

/** Adds pasted text, one card per line (see `parsePaste`), as `importFileInto` does a file. */
export const pasteCards = (
  text: string,
  now: number,
  deck: string,
  persistenceAsked: boolean,
  storage: StorageManager | undefined = globalThis.navigator?.storage,
) =>
  withPersistence(
    async () => {
      const { cards, skipped, duplicates } = parsePaste(text);
      const summary = cards.length > 0 ? await addCards(await getDb(), cards, now, deck) : null;
      return { summary, skipped, duplicates, fallback: false, joined: pasteJoins(text) };
    },
    'paste',
    persistenceAsked,
    storage,
  );

/** Adds a starter deck into a deck of its name, its cards tagged with it, as `pasteCards` does a
 * paste. */
export const addStarterDeck = (
  deck: StarterDeck,
  now: number,
  persistenceAsked: boolean,
  storage: StorageManager | undefined = globalThis.navigator?.storage,
) =>
  withPersistence(
    async () => {
      const cards = deck.cards.map(([front, back], i) => {
        return { front, back, tags: [deck.name], line: i + 1 };
      });
      const summary = await addDeckCards(await getDb(), cards, now, deck.name);
      return { summary, skipped: [], duplicates: [], fallback: false };
    },
    'deck',
    persistenceAsked,
    storage,
  );

const FAILED: Record<ImportSource, string> = {
  file: 'import the file',
  paste: 'add the cards',
  deck: 'add the deck',
};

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
  await setArchived(
    await getDb(),
    missing.map((card) => card.key),
    true,
  );
  return missing.length;
}
