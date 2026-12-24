// Decks: each card names its deck, or leaves it out for the default. One place for the name rules,
// which backups of version 5 freeze.
import type { StoredCard } from '../storage/db';

/** The deck of every card that names none: all cards from before decks existed. */
export const DEFAULT_DECK = 'My words';
/** The longest deck name, in characters. */
export const DECK_NAME_MAX = 40;

// File names and share sheets mangle these, and control characters can't be seen.
const BANNED = /[/\\:\p{Cc}]/u;

/** A deck name as stored and shown: NFC, trimmed, each run of whitespace one space. */
export const normaliseDeckName = (raw: string): string =>
  raw.normalize('NFC').trim().replace(/\s+/gu, ' ');

/** How deck names compare: "Spanish" and " spanish " are one deck. */
export const deckKey = (name: string): string => normaliseDeckName(name).toLowerCase();

/** Whether `raw` makes a deck name: 1 to DECK_NAME_MAX characters once normalised, none banned. */
export function isDeckName(raw: string): boolean {
  const name = normaliseDeckName(raw);
  const length = [...name].length;
  return length >= 1 && length <= DECK_NAME_MAX && !BANNED.test(name);
}

/** A card's deck. Stored names are already normalised (storedDeck), so this is a plain read. */
export const deckOf = (card: StoredCard): string => card.deck ?? DEFAULT_DECK;

/** What to store for deck `name`: nothing for the default deck, else the normalised name. */
export const storedDeck = (name: string): string | undefined =>
  deckKey(name) === deckKey(DEFAULT_DECK) ? undefined : normaliseDeckName(name);
