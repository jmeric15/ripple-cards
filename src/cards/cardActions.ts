import { DECK_RULE, deckKey, isListedDeck, normaliseDeckName } from '../decks/deck';
import { describeError } from '../import/importActions';
import { readSettings, saveSettings } from '../settings/settings';
import {
  renameDeck,
  saveCard,
  setArchived,
  type CardFields,
  type SaveResult,
} from '../storage/cards';
import { getDb } from '../storage/connection';
import type { StoredCard } from '../storage/db';
import { shrinkPicture } from './shrinkPicture';

export type SaveWordResult =
  { ok: true; card: StoredCard; from?: string } | { ok: false; message: string };

/** What the card form says for each refusal of `saveCard`. */
function refusalMessage(refusal: Exclude<SaveResult, { status: 'saved' }>): string {
  switch (refusal.status) {
    case 'empty':
      return refusal.field === 'front' ? 'Type the word.' : 'Type its meaning.';
    case 'duplicate': {
      const { front, archived } = refusal.card;
      const hint = archived ? " It's archived: bring it back from the Word list." : '';
      return `There's already a card for "${front}".${hint}`;
    }
    case 'missing':
      return 'This word was changed somewhere else. Go back and open it again.';
    case 'bad-deck':
      return DECK_RULE;
    case 'bad-picture':
      return "Ripple can't keep this picture. Choose another.";
  }
}

/** Adds a word (no `key`) or edits the word with `key`, for the card form. Never throws. */
export async function saveWord(
  fields: CardFields,
  now: number,
  key?: string,
): Promise<SaveWordResult> {
  try {
    const result = await saveCard(await getDb(), fields, now, key);
    if (result.status !== 'saved') return { ok: false, message: refusalMessage(result) };
    const { card, from } = result;
    return from ? { ok: true, card, from } : { ok: true, card };
  } catch (error) {
    return { ok: false, message: describeError('save the word', error) };
  }
}

/**
 * The stored picture of the word with `key`, for the edit form; undefined when it has none. A failed
 * read gives undefined too: the form then shows none, and a Save that leaves the picture alone keeps
 * the stored one.
 */
export async function loadPicture(key: string): Promise<ArrayBuffer | undefined> {
  try {
    return (await (await getDb()).get('pictures', key))?.bytes;
  } catch {
    return undefined;
  }
}

/**
 * The pictures stored under `keys` (a round's words), by key; a key with none is left out. Never
 * throws: a failed read gives none, and the round shows its words without pictures.
 */
export async function loadPictures(keys: readonly string[]): Promise<Map<string, ArrayBuffer>> {
  try {
    const store = (await getDb()).transaction('pictures').store;
    const found = await Promise.all(keys.map((key) => store.get(key)));
    const pictures = new Map<string, ArrayBuffer>();
    for (const picture of found) if (picture) pictures.set(picture.cardKey, picture.bytes);
    return pictures;
  } catch {
    return new Map();
  }
}

/** Which words have a picture: their keys, without the bytes. Never throws: none on failure. */
export async function loadPictureKeys(): Promise<ReadonlySet<string>> {
  try {
    return new Set(await (await getDb()).getAllKeys('pictures'));
  } catch {
    return new Set();
  }
}

/** The made-small copy of a chosen picture file for the card form, or why not. Never throws. */
export async function readPicture(
  file: File,
  shrink: (file: File) => Promise<ArrayBuffer> = shrinkPicture,
): Promise<{ ok: true; bytes: ArrayBuffer } | { ok: false; message: string }> {
  try {
    return { ok: true, bytes: await shrink(file) };
  } catch {
    // However the browser fails (decode, canvas, encoder), to the owner the file isn't a picture.
    return { ok: false, message: `Ripple can't open "${file.name}" as a picture.` };
  }
}

/** Archives the word with `key`, or brings it back, for the Word list. Never throws. */
export async function archiveWord(
  key: string,
  archived: boolean,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    await setArchived(await getDb(), [key], archived);
    return { ok: true };
  } catch (error) {
    const doing = archived ? 'archive the word' : 'bring the word back';
    return { ok: false, message: describeError(doing, error) };
  }
}

/** Renames a deck, for the Decks screen: the cards it changed, or why not. Never throws. */
export async function renameDeckAction(
  from: string,
  to: string,
): Promise<{ ok: true; cards: StoredCard[] } | { ok: false; message: string }> {
  try {
    const result = await renameDeck(await getDb(), from, to);
    if (result.status !== 'renamed') return { ok: false, message: result.message };
    keepDeckLists(from, to);
    return { ok: true, cards: result.cards };
  } catch (error) {
    return { ok: false, message: describeError('rename the deck', error) };
  }
}

/** A renamed deck keeps its pause and its back-to-front cards under its new name. */
function keepDeckLists(from: string, to: string): void {
  const settings = readSettings();
  const { pausedDecks, reverseDecks } = settings;
  if (!isListedDeck(pausedDecks, from) && !isListedDeck(reverseDecks, from)) return;
  const renamed = (list: string[]) =>
    list.map((name) => (deckKey(name) === deckKey(from) ? normaliseDeckName(to) : name));
  saveSettings({
    ...settings,
    pausedDecks: renamed(pausedDecks),
    reverseDecks: renamed(reverseDecks),
  });
}
