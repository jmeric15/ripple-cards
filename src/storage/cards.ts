import type { ParsedCard } from '../cards/parseCards';
import { commitWrites, KEYED_STORES, writeTransaction, type RippleDb, type StoredCard } from './db';
import { cardKey, newAppId } from '../cards/cardKey';
import {
  DEFAULT_DECK,
  deckSpelling,
  isDeckName,
  renamedDeck,
  renameRefusal,
  storedDeck,
} from '../decks/deck';
import {
  frontKey,
  mergeAdd,
  mergeDeck,
  mergeImport,
  withoutUndefined,
  type ImportPlan,
} from './merge';
import { moveKeyedRecords } from './rekey';
import { MAX_PICTURE_BYTES } from '../backup/format';

export type ImportSummary = Omit<ImportPlan, 'put' | 'rekeyed'>;

/**
 * Merges a parsed file into the database, all or nothing. The read, the merge and the writes share
 * one transaction with no other await in between: awaiting anything else would let IndexedDB
 * commit early, and a review saved between a separate read and write would be overwritten.
 * Throws (with nothing written) if any card can't be stored.
 */
export const importCards = (
  db: RippleDb,
  parsed: ParsedCard[],
  now: number,
  deck?: string,
  options?: { move?: boolean },
) => writePlan(db, (existing) => mergeImport(existing, parsed, now, deck, options));

/**
 * Adds pasted rows (see `mergeAdd`): new words become cards made in the app, and nothing is
 * re-keyed or reported missing. All or nothing, in one transaction, as `importCards`.
 */
export const addCards = (db: RippleDb, parsed: ParsedCard[], now: number, deck = DEFAULT_DECK) =>
  writePlan(db, (existing) => mergeAdd(existing, parsed, now, newAppId, deck));

/** Adds a starter deck into `deck` (see `mergeDeck`): cards already there only gain its tag. */
export const addDeckCards = (db: RippleDb, parsed: ParsedCard[], now: number, deck: string) =>
  writePlan(db, (existing) => mergeDeck(existing, parsed, now, newAppId, deck));

async function writePlan(
  db: RippleDb,
  merge: (existing: StoredCard[]) => ImportPlan,
): Promise<ImportSummary> {
  const tx = writeTransaction(db, KEYED_STORES);
  const store = tx.objectStore('cards');
  const plan = merge(await store.getAll());
  const moves = new Map(plan.rekeyed.map(({ from, to }) => [from, to]));
  const history = await moveKeyedRecords(tx, moves);
  await commitWrites(tx, [
    ...plan.rekeyed.map(
      ({ from }) =>
        () =>
          store.delete(from),
    ),
    ...plan.put.map((card) => () => store.put(card)),
    ...history,
  ]);
  const { added, updated, unchanged, missing, inOtherDecks } = plan;
  return withoutUndefined({ added, updated, unchanged, missing, inOtherDecks });
}

/** What the card form sends. An example or notes left out keeps the stored one; a blank one is
 * removed. */
export interface CardFields {
  front: string;
  back: string;
  example?: string;
  notes?: string;
  /** The deck to keep the word in (moving it, keyed as before); left out, it stays where it is. */
  deck?: string;
  /** The card's picture (made small already): left out keeps the stored one, `null` removes it. */
  picture?: ArrayBuffer | null;
}

export type SaveResult =
  /** `from` is the card's old key when the edit moved it. */
  | { status: 'saved'; card: StoredCard; from?: string }
  | { status: 'empty'; field: 'front' | 'back' }
  /** The edited card isn't stored any more (e.g. re-keyed or restored away in another tab). */
  | { status: 'missing' }
  /** Another card, active or archived, already has this front. */
  | { status: 'duplicate'; card: StoredCard }
  /** `deck` isn't a deck name (see isDeckName). */
  | { status: 'bad-deck' }
  /** The picture is empty or bigger than a backup carries (MAX_PICTURE_BYTES). */
  | { status: 'bad-picture' };

/**
 * Adds a card (no `key`) or edits the card with `key`, all or nothing, refusing what the form must
 * show. An edit keeps the card's key, tags, progress and archived state, except that a card with no
 * id whose front changes gets an app id: its key moves, once, with its day records and review log,
 * so the edit never cuts it off from its history. A new deck name makes the deck; a deck change
 * never moves the key. A picture is written in the same transaction, under the card's final key.
 * Throws only if the database fails.
 */
export async function saveCard(
  db: RippleDb,
  fields: CardFields,
  now: number,
  key?: string,
  newId = newAppId,
): Promise<SaveResult> {
  const front = fields.front.trim();
  const back = fields.back.trim();
  if (!front) return { status: 'empty', field: 'front' };
  if (!back) return { status: 'empty', field: 'back' };
  if (fields.deck !== undefined && !isDeckName(fields.deck)) return { status: 'bad-deck' };
  const { picture } = fields;
  // Never stored if a backup couldn't carry it back.
  if (picture && !(picture.byteLength > 0 && picture.byteLength <= MAX_PICTURE_BYTES)) {
    return { status: 'bad-picture' };
  }

  const tx = writeTransaction(db, KEYED_STORES);
  const store = tx.objectStore('cards');
  const cards = await store.getAll();
  const stored = key === undefined ? undefined : cards.find((card) => card.key === key);
  if (key !== undefined && !stored) return { status: 'missing' };

  const sameFront = (card: StoredCard) => frontKey(card) === frontKey({ front });
  const frontChanged = !stored || !sameFront(stored);
  const duplicate = cards.find((card) => card !== stored && sameFront(card));
  if (frontChanged && duplicate) return { status: 'duplicate', card: duplicate };

  const id = stored?.id ?? (frontChanged ? newId() : undefined);
  const base = stored ?? { tags: [], archived: false, createdAt: now };
  const optional = (value: string | undefined, kept: string | undefined) =>
    value === undefined ? kept : value.trim() || undefined;
  const card = withoutUndefined({
    ...base,
    key: cardKey({ id, front }),
    front,
    back,
    example: optional(fields.example, stored?.example),
    notes: optional(fields.notes, stored?.notes),
    // An existing deck's spelling wins, so "spanish" files the word under Spanish.
    deck: fields.deck === undefined ? stored?.deck : storedDeck(deckSpelling(cards, fields.deck)),
    id,
  });
  const from = stored && stored.key !== card.key ? stored.key : undefined;
  const history = from ? await moveKeyedRecords(tx, new Map([[from, card.key]])) : [];
  const pictures = tx.objectStore('pictures');
  // After `history`, so a new picture (or its removal) wins over the one a re-key moves.
  const pictureWrites =
    picture === undefined
      ? []
      : [
          picture
            ? () => pictures.put({ cardKey: card.key, bytes: picture })
            : () => pictures.delete(card.key),
        ];
  await commitWrites(tx, [
    ...(from ? [() => store.delete(from)] : []),
    () => store.put(card),
    ...history,
    ...pictureWrites,
  ]);
  return from ? { status: 'saved', card, from } : { status: 'saved', card };
}

/** Archives cards (kept, but out of practice) or brings them back. Unknown keys are ignored. */
export async function setArchived(db: RippleDb, keys: string[], archived: boolean): Promise<void> {
  const tx = db.transaction('cards', 'readwrite');
  const set = async (key: string) => {
    const card = await tx.store.get(key);
    if (card) await tx.store.put({ ...card, archived });
  };
  await Promise.all([...keys.map(set), tx.done]);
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

export type RenameResult =
  { status: 'renamed'; cards: StoredCard[] } | { status: 'refused'; message: string };

/** Renames deck `from` to `to` in one transaction, unless `renameRefusal` refuses it. */
export async function renameDeck(db: RippleDb, from: string, to: string): Promise<RenameResult> {
  const tx = db.transaction('cards', 'readwrite');
  const cards = await tx.store.getAll();
  const message = renameRefusal(cards, from, to);
  if (message) {
    await tx.done;
    return { status: 'refused', message };
  }
  const renamed = renamedDeck(cards, from, to);
  await Promise.all([...renamed.map((card) => tx.store.put(card)), tx.done]);
  return { status: 'renamed', cards: renamed };
}
